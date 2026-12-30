import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoCallModel } from '../model/crud.functions';
import { demoApiFunctionContextFactory, demoAuthorizedUserContext, demoNotificationBoxContext, demoNotificationUserContext, demoProfileContext } from '../../../test/fixture';
import { describeCallableRequestTest, type MemoryFcmSender, memoryFcmSender } from '@dereekb/firebase-server/test';
import { assertSnapshotData, FcmErrorCode } from '@dereekb/firebase-server';
import { type NotificationPushSendService, notificationPushDeviceFirestoreCollection, notificationPushSendService } from '@dereekb/firebase-server/model';
import {
  createNotificationDocument,
  createNotificationTemplate,
  FcmNotificationHealthCheckIssueCode,
  KnownNotificationHealthCheckIssueCode,
  NOTIFICATION_PUSH_DATA_NOTIFICATION_ID_KEY,
  NOTIFICATION_PUSH_DATA_PROBE_ID_KEY,
  NOTIFICATION_PUSH_DATA_TEMPLATE_TYPE_KEY,
  NotificationDeliveryMethod,
  notificationDeliveryHealthCheckResultForMethod,
  NotificationHealthCheckStatus,
  NotificationSendState,
  type NotificationTemplateType,
  type NotificationUserHealthCheckParams,
  type NotificationUserHealthCheckResult,
  notificationUserIdentity,
  onCallInvokeModelParams,
  onCallUpdateModelParams,
  type RegisterNotificationUserPushDeviceResult
} from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { addDays } from 'date-fns';
import { EXAMPLE_NOTIFICATION_TEMPLATE_TYPE, GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE } from 'demo-firebase';
import { DemoFirebaseServerActionsContext } from '../../common';

const BASE_URL = 'https://push.test';

function randomTarget(): string {
  return `fid-${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

demoApiFunctionContextFactory((f) => {
  describeCallableRequestTest('notification push', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
    let originalPushSendService: Maybe<NotificationPushSendService>;
    let sender: MemoryFcmSender;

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
      sender = memoryFcmSender();
      originalPushSendService = notificationSendService().pushSendService;
      notificationSendService().pushSendService = notificationPushSendService({ context: actionContext(), sender, baseUrl: BASE_URL });
    });

    afterEach(() => {
      notificationSendService().pushSendService = originalPushSendService;
    });

    demoAuthorizedUserContext({ f }, (u) => {
      demoProfileContext({ f, u }, (p) => {
        demoNotificationUserContext({ f, u }, (nu) => {
          demoNotificationBoxContext({ f, for: p, createIfNeeded: true, initIfNeeded: true }, (nb) => {
            async function register(target = randomTarget()): Promise<RegisterNotificationUserPushDeviceResult> {
              return (await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, target }, 'registerPushDevice'))) as RegisterNotificationUserPushDeviceResult;
            }

            async function createAndSend(type: NotificationTemplateType = GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE) {
              const { notificationDocument } = await createNotificationDocument({
                // the guestbook entry message factory reads the target model (m) to build its link
                template: createNotificationTemplate({ type, notificationModel: p.document, targetModel: p.document, recipients: [{ uid: u.uid }] }),
                accessor: f.demoFirestoreCollections.notificationCollectionFactory(nb.document).documentAccessor()
              });

              return { notificationDocument, ...(await send(notificationDocument)) };
            }

            async function send(notificationDocument: Parameters<Awaited<ReturnType<typeof f.notificationServerActions.sendNotification>>>[0], ignoreSendAtThrottle?: boolean) {
              const sendNotification = await f.notificationServerActions.sendNotification({ key: notificationDocument.key, ignoreSendAtThrottle });
              const result = await sendNotification(notificationDocument);
              const notification = await assertSnapshotData(notificationDocument);
              return { result, notification };
            }

            /**
             * Runs the function and returns the lines the server logged for the devices FCM's answers removed.
             */
            async function removedDeviceLogLines(fn: () => Promise<unknown>): Promise<string[]> {
              const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

              try {
                await fn();
                return warn.mock.calls.map((x) => String(x[0])).filter((x) => x.includes('removing its device'));
              } finally {
                warn.mockRestore();
              }
            }

            function sentToUser() {
              return sender.sent.filter((x) => x.message.data?.[NOTIFICATION_PUSH_DATA_PROBE_ID_KEY] == null);
            }

            describe('send', () => {
              it('should push to each device of a type that lists PUSH', async () => {
                const a = await register();
                const b = await register();

                const { notificationDocument, notification, result } = await createAndSend();

                expect(sentToUser()).toHaveLength(2);
                const message = sentToUser()[0].message;
                expect(message.fid).toBeDefined();
                expect(message.webpush?.notification?.title).toBeDefined();
                expect(message.webpush?.fcmOptions?.link?.startsWith(BASE_URL)).toBe(true);
                expect(message.data?.[NOTIFICATION_PUSH_DATA_NOTIFICATION_ID_KEY]).toBe(notificationDocument.id);
                expect(message.data?.[NOTIFICATION_PUSH_DATA_TEMPLATE_TYPE_KEY]).toBe(GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE);

                expect(notification.ps).toBe(NotificationSendState.SENT);
                expect([...notification.psr].sort()).toEqual([a.deviceId, b.deviceId].sort());
                expect(result.sendPushNotificationsResult?.success).toHaveLength(2);

                const device = await assertSnapshotData(npdCollection().documentAccessor().loadDocumentForId(a.deviceId));
                expect(device.sc).toBe(1);
                expect(device.lsat).toBeDefined();
              });

              it('should not push a type that does not list PUSH', async () => {
                await register();
                const { notification } = await createAndSend(EXAMPLE_NOTIFICATION_TEMPLATE_TYPE);

                expect(sentToUser()).toHaveLength(0);
                expect(notification.ps).toBe(NotificationSendState.NO_TRY);
              });

              it('should not push when push is disabled for the account', async () => {
                await register();
                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, gc: { dm: [NotificationDeliveryMethod.PUSH] } }));

                const { notification } = await createAndSend();
                expect(sentToUser()).toHaveLength(0);
                expect(notification.ps).toBe(NotificationSendState.SENT);
              });

              it('should not push when sp is false for the type', async () => {
                await register();
                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, gc: { configs: [{ type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, sp: false }] } }));

                await createAndSend();
                expect(sentToUser()).toHaveLength(0);
              });

              it('should leave ps NO_TRY with no push send service', async () => {
                await register();
                notificationSendService().pushSendService = undefined;

                const { notification } = await createAndSend();
                expect(notification.ps).toBe(NotificationSendState.NO_TRY);
              });

              it('should retry only the device that failed temporarily', async () => {
                const a = await register();
                const b = await register();
                const failingTarget = (await assertSnapshotData(npdCollection().documentAccessor().loadDocumentForId(b.deviceId))).tg;

                sender.respondWith((message) => (message.fid === failingTarget ? { success: false, error: { code: FcmErrorCode.UNAVAILABLE, message: 'unavailable' } } : { success: true, messageId: 'ok' }));

                const first = await createAndSend();
                expect(first.notification.ps).toBe(NotificationSendState.SENT_PARTIAL);
                expect(first.notification.psr).toEqual([a.deviceId]);

                const failedDevice = await assertSnapshotData(npdCollection().documentAccessor().loadDocumentForId(b.deviceId));
                expect(failedDevice.fc).toBe(1);
                expect(failedDevice.lfc).toBe(FcmErrorCode.UNAVAILABLE);

                sender.reset();
                // the first attempt pushed sat out by 10 minutes, so retry past the send-at throttle
                const second = await send(first.notificationDocument, true);

                expect(sentToUser().map((x) => x.message.fid)).toEqual([failingTarget]);
                expect(second.notification.ps).toBe(NotificationSendState.SENT);
              });

              it.each([FcmErrorCode.UNREGISTERED, FcmErrorCode.SENDER_ID_MISMATCH])('should prune a device FCM reports %s', async (code) => {
                const target = randomTarget();
                const { deviceId } = await register(target);
                sender.respondWith(() => ({ success: false, error: { code, message: code } }));

                const logLines = await removedDeviceLogLines(async () => {
                  const { notification } = await createAndSend();
                  expect(notification.ps).toBe(NotificationSendState.SENT);
                });

                expect(logLines).toHaveLength(1);
                expect(logLines[0]).toContain(`"code":"${code}","source":"notification","deviceId":"${deviceId}","uid":"${u.uid}","label":`);
                expect(logLines[0]).not.toContain(target);
                expect(await npdCollection().documentAccessor().loadDocumentForId(deviceId).exists()).toBe(false);

                const notificationUser = await assertSnapshotData(nu.document);
                expect(notificationUser.pd).toEqual([]);
                expect(notificationUser.pdc).toBe(0);
              });

              it('should report a credentials error and keep the device', async () => {
                const { deviceId } = await register();
                sender.respondWith(() => ({ success: false, error: { code: FcmErrorCode.THIRD_PARTY_AUTH_ERROR, message: 'auth' } }));

                const { notification } = await createAndSend();
                expect(notification.ps).toBe(NotificationSendState.CONFIG_ERROR);
                expect(await npdCollection().documentAccessor().loadDocumentForId(deviceId).exists()).toBe(true);
              });
            });

            describe('cleanup', () => {
              it('should remove devices not refreshed for the stale window', async () => {
                const stale = await register();
                const fresh = await register();

                await npdCollection()
                  .documentAccessor()
                  .loadDocumentForId(stale.deviceId)
                  .update({ rat: addDays(new Date(), -271) });
                await npdCollection()
                  .documentAccessor()
                  .loadDocumentForId(fresh.deviceId)
                  .update({ rat: addDays(new Date(), -269) });

                const cleanup = f.notificationServerActions.cleanupStaleNotificationPushDevices();
                const result = await cleanup();

                expect(result.devicesRemoved).toBeGreaterThanOrEqual(1);
                expect(await npdCollection().documentAccessor().loadDocumentForId(stale.deviceId).exists()).toBe(false);
                expect(await npdCollection().documentAccessor().loadDocumentForId(fresh.deviceId).exists()).toBe(true);

                const notificationUser = await assertSnapshotData(nu.document);
                expect(notificationUser.pd?.map((x) => x.i)).toEqual([fresh.deviceId]);
              });
            });

            describe('delivery check', () => {
              async function runHealthCheck(params: Omit<NotificationUserHealthCheckParams, 'key'> = {}): Promise<NotificationUserHealthCheckResult> {
                return (await u.callWrappedFunction(demoCallModelWrappedFn, onCallInvokeModelParams(notificationUserIdentity, { key: nu.documentKey, methods: [NotificationDeliveryMethod.PUSH], ...params }, 'healthCheck'))) as NotificationUserHealthCheckResult;
              }

              function pushResult(result: NotificationUserHealthCheckResult) {
                return notificationDeliveryHealthCheckResultForMethod(result.healthCheck, NotificationDeliveryMethod.PUSH);
              }

              it('should report no delivery target without devices', async () => {
                const result = await runHealthCheck();
                const issueCodes = pushResult(result)?.is.map((x) => x.c);
                expect(issueCodes).toContain(KnownNotificationHealthCheckIssueCode.NO_DELIVERY_TARGET);
              });

              it('should send a probe to the given device and settle it on acknowledgement', async () => {
                const a = await register();
                await register();

                const dispatched = await runHealthCheck({ sendProbe: true, probeTargets: [a.deviceId] });
                const probe = pushResult(dispatched)?.pr;

                expect(probe?.s).toBe(NotificationHealthCheckStatus.PENDING);
                expect(probe?.tg).toBe(a.deviceId);

                const probeMessages = sender.sent.filter((x) => x.message.data?.[NOTIFICATION_PUSH_DATA_PROBE_ID_KEY] != null);
                expect(probeMessages).toHaveLength(1);

                // acknowledged right away: not throttled by the verify window the dispatch just used
                const acknowledged = await runHealthCheck({ verifyPendingProbesOnly: true, acknowledgedProbeIds: [probe?.id as string] });
                expect(pushResult(acknowledged)?.pr?.s).toBe(NotificationHealthCheckStatus.OK);

                const device = await assertSnapshotData(npdCollection().documentAccessor().loadDocumentForId(a.deviceId));
                expect(device.lpat).toBeDefined();
              });

              it('should not send a probe to a device that is not the user', async () => {
                await register();

                const result = await runHealthCheck({ sendProbe: true, probeTargets: ['not-a-device'] });
                expect(pushResult(result)?.is.map((x) => x.c)).toContain(FcmNotificationHealthCheckIssueCode.PROBE_TARGET_NOT_FOUND);
                expect(sender.sent).toHaveLength(0);
              });

              it('should prune a device the probe finds unregistered', async () => {
                const target = randomTarget();
                const { deviceId } = await register(target);
                sender.respondWith(() => ({ success: false, error: { code: FcmErrorCode.UNREGISTERED, message: 'gone' } }));

                const logLines = await removedDeviceLogLines(async () => {
                  const result = await runHealthCheck({ sendProbe: true });
                  expect(pushResult(result)?.is.map((x) => x.c)).toContain(FcmNotificationHealthCheckIssueCode.DEVICE_UNREGISTERED);
                });

                expect(logLines).toHaveLength(1);
                expect(logLines[0]).toContain(`"code":"${FcmErrorCode.UNREGISTERED}","source":"test","deviceId":"${deviceId}","uid":"${u.uid}","label":`);
                expect(logLines[0]).not.toContain(target);
                expect(await npdCollection().documentAccessor().loadDocumentForId(deviceId).exists()).toBe(false);
              });
            });
          });
        });
      });
    });
  });
});
