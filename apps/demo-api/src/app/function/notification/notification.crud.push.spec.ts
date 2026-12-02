import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { demoCallModel } from '../model/crud.functions';
import { demoApiFunctionContextFactory, demoAuthorizedUserAdminContext, demoAuthorizedUserContext, demoNotificationUserContext } from '../../../test/fixture';
import { describeCallableRequestTest, expectFailAssertHttpErrorServerErrorCode, memoryFcmSender } from '@dereekb/firebase-server/test';
import { assertSnapshotData } from '@dereekb/firebase-server';
import { type NotificationPushSendService, notificationPushDeviceFirestoreCollection, notificationPushSendService } from '@dereekb/firebase-server/model';
import {
  NOTIFICATION_PUSH_NOT_CONFIGURED_ERROR_CODE,
  NOTIFICATION_USER_PUSH_DEVICE_MAX,
  NOTIFICATION_USER_PUSH_DEVICE_NOT_FOUND_ERROR_CODE,
  NOTIFICATION_USER_PUSH_DEVICE_NOT_SELF_ERROR_CODE,
  NotificationDeliveryMethod,
  notificationPushDeviceIdForTarget,
  notificationUserIdentity,
  onCallUpdateModelParams,
  type RegisterNotificationUserPushDeviceParams,
  type RegisterNotificationUserPushDeviceResult,
  type RemoveNotificationUserPushDeviceResult,
  type UpdateNotificationUserPushDeviceResult
} from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { DemoFirebaseServerActionsContext } from '../../common';
import { expectFail, itShouldFail } from '@dereekb/util/test';
import { EXAMPLE_NOTIFICATION_TEMPLATE_TYPE, GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE } from 'demo-firebase';

function randomTarget(): string {
  return `fid-${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

demoApiFunctionContextFactory((f) => {
  describeCallableRequestTest('notificationUser push devices', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
    let originalPushSendService: Maybe<NotificationPushSendService>;

    function notificationSendService() {
      return f.notificationSendService as { pushSendService?: Maybe<NotificationPushSendService> };
    }

    function actionContext() {
      return f.nest.get(DemoFirebaseServerActionsContext);
    }

    function npdCollection() {
      return notificationPushDeviceFirestoreCollection(actionContext().firestoreContext);
    }

    beforeEach(() => {
      originalPushSendService = notificationSendService().pushSendService;
      notificationSendService().pushSendService = notificationPushSendService({ context: actionContext(), sender: memoryFcmSender(), baseUrl: 'https://push.test' });
    });

    afterEach(() => {
      notificationSendService().pushSendService = originalPushSendService;
    });

    demoAuthorizedUserContext({ f }, (u) => {
      demoNotificationUserContext({ f, u }, (nu) => {
        async function register(params: Omit<RegisterNotificationUserPushDeviceParams, 'key'>, key = nu.documentKey, caller = u): Promise<RegisterNotificationUserPushDeviceResult> {
          return (await caller.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key, ...params }, 'registerPushDevice'))) as RegisterNotificationUserPushDeviceResult;
        }

        async function updateDevice(deviceId: string, key = nu.documentKey): Promise<UpdateNotificationUserPushDeviceResult> {
          return (await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key, deviceId }, 'updatePushDevice'))) as UpdateNotificationUserPushDeviceResult;
        }

        async function removeDevice(deviceId: string, key = nu.documentKey, caller = u): Promise<RemoveNotificationUserPushDeviceResult> {
          return (await caller.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key, deviceId }, 'removePushDevice'))) as RemoveNotificationUserPushDeviceResult;
        }

        describe('registerPushDevice', () => {
          it('should create the server-only device and a target-free summary', async () => {
            const target = randomTarget();
            const result = await register({ target, label: 'Chrome on macOS', origin: 'https://push.test', optInTemplateTypes: [GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, EXAMPLE_NOTIFICATION_TEMPLATE_TYPE] });

            expect(result.deviceId).toBe(notificationPushDeviceIdForTarget(target));
            expect(result.transferred).toBe(false);

            const device = await assertSnapshotData(npdCollection().documentAccessor().loadDocumentForId(result.deviceId));
            expect(device.uid).toBe(u.uid);
            expect(device.tg).toBe(target);
            expect(device.rat).toBeDefined();

            const notificationUser = await assertSnapshotData(nu.document);
            expect(notificationUser.pdc).toBe(1);
            expect(notificationUser.pd?.[0].i).toBe(result.deviceId);
            expect(JSON.stringify(notificationUser.pd)).not.toContain(target);
            expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]?.sp).toBe(true);
            expect(notificationUser.gc.c[EXAMPLE_NOTIFICATION_TEMPLATE_TYPE]?.sp).toBeUndefined(); // E does not send push
            expect(notificationUser.cuat).toBeDefined();
          });

          it('should remove PUSH from the disabled methods', async () => {
            await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, gc: { dm: [NotificationDeliveryMethod.PUSH, NotificationDeliveryMethod.TEXT] } }));
            await register({ target: randomTarget() });

            const notificationUser = await assertSnapshotData(nu.document);
            expect(notificationUser.gc.dm).toEqual([NotificationDeliveryMethod.TEXT]);
          });

          it('should replace the previous device', async () => {
            const first = await register({ target: randomTarget() });
            const second = await register({ target: randomTarget(), previousDeviceId: first.deviceId });

            const notificationUser = await assertSnapshotData(nu.document);
            expect(notificationUser.pd?.map((x) => x.i)).toEqual([second.deviceId]);
            expect(await npdCollection().documentAccessor().loadDocumentForId(first.deviceId).exists()).toBe(false);
          });

          it('should evict the least recently refreshed device past the cap', async () => {
            const results: RegisterNotificationUserPushDeviceResult[] = [];

            for (let i = 0; i <= NOTIFICATION_USER_PUSH_DEVICE_MAX; i += 1) {
              results.push(await register({ target: randomTarget() }));
            }

            const last = results[results.length - 1];
            expect(last.evictedDeviceIds).toEqual([results[0].deviceId]);

            const notificationUser = await assertSnapshotData(nu.document);
            expect(notificationUser.pdc).toBe(NOTIFICATION_USER_PUSH_DEVICE_MAX);
            expect(await npdCollection().documentAccessor().loadDocumentForId(results[0].deviceId).exists()).toBe(false);
          });

          itShouldFail('when no push send service is configured', async () => {
            notificationSendService().pushSendService = undefined;
            await expectFail(() => register({ target: randomTarget() }), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_PUSH_NOT_CONFIGURED_ERROR_CODE));
          });

          describe('another user', () => {
            demoAuthorizedUserContext({ f }, (u2) => {
              demoNotificationUserContext({ f, u: u2 }, (nu2) => {
                it('should transfer a device registered by another user', async () => {
                  const target = randomTarget();
                  const first = await register({ target });
                  const second = await register({ target }, nu2.documentKey, u2);

                  expect(second.deviceId).toBe(first.deviceId);
                  expect(second.transferred).toBe(true);

                  const device = await assertSnapshotData(npdCollection().documentAccessor().loadDocumentForId(first.deviceId));
                  expect(device.uid).toBe(u2.uid);

                  const previousOwner = await assertSnapshotData(nu.document);
                  expect(previousOwner.pd).toEqual([]);
                  expect(previousOwner.pdc).toBe(0);
                });
              });
            });
          });
        });

        describe('updatePushDevice', () => {
          it('should refresh the device', async () => {
            const { deviceId } = await register({ target: randomTarget() });
            const before = await assertSnapshotData(npdCollection().documentAccessor().loadDocumentForId(deviceId));

            await updateDevice(deviceId);

            const after = await assertSnapshotData(npdCollection().documentAccessor().loadDocumentForId(deviceId));
            expect(after.rat.getTime()).toBeGreaterThanOrEqual(before.rat.getTime());
          });

          itShouldFail('for a device that does not exist', async () => {
            await expectFail(() => updateDevice(notificationPushDeviceIdForTarget(randomTarget())), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_PUSH_DEVICE_NOT_FOUND_ERROR_CODE));
          });
        });

        describe('removePushDevice', () => {
          it('should remove the device', async () => {
            const { deviceId } = await register({ target: randomTarget() });
            const result = await removeDevice(deviceId);

            expect(result.removed).toBe(true);
            expect(await npdCollection().documentAccessor().loadDocumentForId(deviceId).exists()).toBe(false);

            const notificationUser = await assertSnapshotData(nu.document);
            expect(notificationUser.pd).toEqual([]);
            expect(notificationUser.pdc).toBe(0);
          });

          it('should report a device that is already gone', async () => {
            const result = await removeDevice(notificationPushDeviceIdForTarget(randomTarget()));
            expect(result.removed).toBe(false);
          });
        });

        describe('admin', () => {
          demoAuthorizedUserAdminContext({ f }, (admin) => {
            itShouldFail('to register a device for another user', async () => {
              await expectFail(() => register({ target: randomTarget() }, nu.documentKey, admin), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_PUSH_DEVICE_NOT_SELF_ERROR_CODE));
            });

            it('should remove a device of another user', async () => {
              const { deviceId } = await register({ target: randomTarget() });
              const result = await removeDevice(deviceId, nu.documentKey, admin);
              expect(result.removed).toBe(true);
            });
          });
        });
      });
    });
  });
});
