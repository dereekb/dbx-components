import { demoCallModel } from './../model/crud.functions';
import { addMinutes, isFuture } from 'date-fns';
import { demoApiFunctionContextFactory, demoAuthorizedUserAdminContext, demoAuthorizedUserContext, demoCalendarContext, demoGuestbookContext, demoNotificationBoxContext, demoNotificationContext, demoNotificationSummaryContext, demoNotificationUserContext, demoProfileContext } from '../../../test/fixture';
import { describeCallableRequestTest, expectFailAssertHttpErrorServerErrorCode } from '@dereekb/firebase-server/test';
import { assertSnapshotData } from '@dereekb/firebase-server';
import {
  NotificationDeliveryMethod,
  type DocumentDataWithIdAndKey,
  type NotificationBox,
  type Notification,
  type NotificationDocument,
  type NotificationItem,
  type NotificationMessage,
  type NotificationMessageFunctionFactoryConfig,
  type NotificationMessageInputContext,
  NotificationSendState,
  NotificationSendType,
  NOTIFICATION_BOX_RECIPIENT_DOES_NOT_EXIST_ERROR_CODE,
  NOTIFICATION_USER_INVALID_UID_FOR_CREATE_ERROR_CODE,
  FORBIDDEN_ERROR_CODE,
  type CreateNotificationUserParams,
  type OnCallCreateModelResult,
  onCallCreateModelParams,
  type UpdateNotificationUserParams,
  notificationUserIdentity,
  onCallUpdateModelParams,
  type NotificationUserNotificationBoxRecipientConfig,
  inferKeyFromTwoWayFlatFirestoreModelKey,
  type ResyncNotificationUserParams,
  type ResyncNotificationUserResult,
  type UpdateNotificationBoxRecipientParams,
  notificationBoxIdentity,
  NOTIFICATION_USER_BLOCKED_FROM_BEING_ADD_TO_RECIPIENTS_ERROR_CODE,
  NOTIFICATION_USER_LOCKED_CONFIG_FROM_BEING_UPDATED_ERROR_CODE,
  createNotificationDocument,
  type CreateNotificationTemplate,
  NotificationBoxRecipientFlag,
  NOTIFICATION_BOX_DOES_NOT_EXIST_ERROR_CODE,
  notificationLoggedEventDayId
} from '@dereekb/firebase';
import { demoNotificationTestFactory } from '../../common/model/notification/notification.factory';
import {
  EXAMPLE_NOTIFICATION_TEMPLATE_ON_SEND_ATTEMPTED_RESULT,
  EXAMPLE_NOTIFICATION_TEMPLATE_ON_SEND_SUCCESS_RESULT,
  EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
  GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE,
  GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
  TEST_NOTIFICATIONS_TEMPLATE_TYPE,
  CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE,
  calendarEventInviteNotificationTemplate,
  exampleNotificationTemplate,
  profileIdentity
} from 'demo-firebase';
import { MutableNotificationExpediteService, UNKNOWN_NOTIFICATION_TEMPLATE_TYPE_DELETE_AFTER_RETRY_ATTEMPTS } from '@dereekb/firebase-server/model';
import { demoNotificationMailgunSendService } from '../../common/model/notification/notification.send.mailgun.service';
import { expectFail, itShouldFail } from '@dereekb/util/test';
import { UNSET_INDEX_NUMBER } from '@dereekb/util';

demoApiFunctionContextFactory((f) => {
  describeCallableRequestTest('notification.crud', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
    // TODO: Before each, replace the notification sender config, or reference a specific test type that can "test send" things.

    afterEach(() => {
      // f.mailgunService.mailgunApi.config.messages.sendTestEmails = false; // reset to prevent sending test emails by accident
    });

    describe('utils', () => {
      describe('buildNotificationMailgunTemplateEmailRequest()', () => {
        it('should build a template request for a known/registered template type', async () => {
          const testNotificationFactory = demoNotificationTestFactory(f.serverActionsContext);

          const item: NotificationItem = {
            id: 'test',
            cat: new Date(),
            t: TEST_NOTIFICATIONS_TEMPLATE_TYPE
          };

          // the test factory does not use these, but they are required for the config usually
          const notificationBox: DocumentDataWithIdAndKey<NotificationBox> = {} as any;
          const notification: DocumentDataWithIdAndKey<Notification> = {} as any;

          const config: NotificationMessageFunctionFactoryConfig = {
            item,
            notification,
            notificationBox
          };

          const inputContext: NotificationMessageInputContext = {
            recipient: {
              n: 'tester',
              e: 'test.sender@dereekb.com'
            }
          };

          const testFactory = await testNotificationFactory.factory(config);
          const notificationMessage = await testFactory(inputContext);

          const mailgunService = f.mailgunService;
          expect(mailgunService).toBeDefined();
          expect(mailgunService.mailgunApi).toBeDefined();

          const messages: NotificationMessage<{}>[] = [notificationMessage];

          const sendService = demoNotificationMailgunSendService(f.mailgunService);
          const send = await sendService.buildSendInstanceForEmailNotificationMessages(messages);

          expect(send).toBeDefined();
        });

        // TODO: it should fail
      });
    });

    describe('appNotificationModuleMetadata()', () => {
      describe('MutableNotificationExpediteService', () => {
        it('the notification module should have configured the MutableNotificationExpediteService', () => {
          const service = f.nest.get(MutableNotificationExpediteService);
          expect(service).toBeDefined();

          expect(service.getNotificationServerActions()).toBeDefined();
        });
      });
    });

    describe('model', () => {
      describe('Notification User create', () => {
        function loadNotificationUserDocument(uid: string) {
          return f.demoFirestoreCollections.notificationUserCollection.documentAccessor().loadDocumentForId(uid);
        }

        demoAuthorizedUserContext({ f }, (u) => {
          function callCreate(uid: string) {
            const params: CreateNotificationUserParams = { uid };
            return u.callWrappedFunction(demoCallModelWrappedFn, onCallCreateModelParams(notificationUserIdentity, params));
          }

          it('should create the NotificationUser for the calling user', async () => {
            const notificationUserDocument = loadNotificationUserDocument(u.uid);
            expect(await notificationUserDocument.exists()).toBe(false);

            const result = (await callCreate(u.uid)) as OnCallCreateModelResult;
            expect(result.modelKeys).toEqual([notificationUserDocument.key]);

            const notificationUser = await assertSnapshotData(notificationUserDocument);
            expect(notificationUser.uid).toBe(u.uid);
            expect(notificationUser.bc).toEqual([]);
            expect(notificationUser.gc.c).toEqual({});
          });

          it('should return the existing NotificationUser unchanged when it already exists', async () => {
            await callCreate(u.uid);

            const notificationUserDocument = loadNotificationUserDocument(u.uid);
            await notificationUserDocument.update({ gc: { c: { [GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]: { st: true } } } });

            const result = (await callCreate(u.uid)) as OnCallCreateModelResult;
            expect(result.modelKeys).toEqual([notificationUserDocument.key]);

            const notificationUser = await assertSnapshotData(notificationUserDocument);
            expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]?.st).toBe(true);
          });

          demoAuthorizedUserContext({ f }, (u2) => {
            itShouldFail('with FORBIDDEN when a non-admin creates a NotificationUser for another user', async () => {
              await expectFail(() => callCreate(u2.uid), expectFailAssertHttpErrorServerErrorCode(FORBIDDEN_ERROR_CODE));
              expect(await loadNotificationUserDocument(u2.uid).exists()).toBe(false);
            });
          });
        });

        demoAuthorizedUserAdminContext({ f }, (au) => {
          function callCreate(uid: string) {
            const params: CreateNotificationUserParams = { uid };
            return au.callWrappedFunction(demoCallModelWrappedFn, onCallCreateModelParams(notificationUserIdentity, params));
          }

          demoAuthorizedUserContext({ f }, (u2) => {
            it('should allow an admin to create a NotificationUser for another user', async () => {
              await callCreate(u2.uid);

              const notificationUser = await assertSnapshotData(loadNotificationUserDocument(u2.uid));
              expect(notificationUser.uid).toBe(u2.uid);
            });
          });

          itShouldFail('if the uid does not exist in auth', async () => {
            await expectFail(() => callCreate('does_not_exist'), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_INVALID_UID_FOR_CREATE_ERROR_CODE));
          });
        });
      });

      demoAuthorizedUserAdminContext({ f }, (u) => {
        // use profile as the primary notification model target
        demoProfileContext({ f, u }, (p) => {
          describe('Notification User', () => {
            demoNotificationUserContext({ f, u }, (nu) => {
              describe('updates', () => {
                const e = 'test@components.dereekb.com';
                const t = '+1208888888';

                describe('global config', () => {
                  it('should update the global config', async () => {
                    const params: UpdateNotificationUserParams = {
                      key: nu.documentKey,
                      gc: {
                        bk: true,
                        lk: true,
                        e,
                        t,
                        configs: [
                          {
                            type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE,
                            se: true,
                            st: false // no text
                          }
                        ]
                      }
                    };

                    await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                    const notificationUser = await assertSnapshotData(nu.document);

                    expect(notificationUser.ns).toBeFalsy(); // not associated with any NotificationBoxes to sync

                    expect(notificationUser.gc.bk).toBe(true);
                    expect(notificationUser.gc.lk).toBe(true);
                    expect(notificationUser.gc.e).toBe(e);
                    expect(notificationUser.gc.t).toBe(t);
                    expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toBeDefined();
                    expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE].se).toBe(true);
                    expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE].st).toBe(false);
                  });

                  it('should only change the template config values that are passed', async () => {
                    await nu.document.update({ gc: { c: { [GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]: { se: true }, [GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]: { sn: false } }, dm: [NotificationDeliveryMethod.EMAIL] } });

                    // a settings view that only shows the created type changes one of its cells
                    await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, gc: { configs: [{ type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, st: true }] } } as UpdateNotificationUserParams));

                    let notificationUser = await assertSnapshotData(nu.document);
                    expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ se: true, st: true });
                    expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ sn: false });
                    expect(notificationUser.gc.dm).toEqual([NotificationDeliveryMethod.EMAIL]);

                    // clearing the last set value of a type removes it, and leaves the other type alone
                    await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, gc: { configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, sn: null }] } } as UpdateNotificationUserParams));

                    notificationUser = await assertSnapshotData(nu.document);
                    expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toBeUndefined();
                    expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ se: true, st: true });
                  });
                });

                describe('settings change time', () => {
                  function updateNotificationUser(params: Omit<UpdateNotificationUserParams, 'key'>) {
                    return u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, ...params } as UpdateNotificationUserParams));
                  }

                  const textOn = { configs: [{ type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, st: true }] };

                  it('should set cuat when the global config changes', async () => {
                    expect((await assertSnapshotData(nu.document)).cuat).toBeFalsy();

                    await updateNotificationUser({ gc: textOn });

                    expect((await assertSnapshotData(nu.document)).cuat).toBeInstanceOf(Date);
                  });

                  it('should set cuat when the default config changes', async () => {
                    await updateNotificationUser({ dc: textOn });
                    expect((await assertSnapshotData(nu.document)).cuat).toBeInstanceOf(Date);
                  });

                  it('should not change cuat when the same values are sent again', async () => {
                    await updateNotificationUser({ gc: textOn, dc: textOn });
                    const { cuat } = await assertSnapshotData(nu.document);
                    expect(cuat).toBeInstanceOf(Date);

                    await updateNotificationUser({ gc: textOn, dc: textOn });

                    expect((await assertSnapshotData(nu.document)).cuat?.getTime()).toBe(cuat?.getTime());
                  });

                  it('should not set cuat when nothing changes', async () => {
                    await updateNotificationUser({});
                    expect((await assertSnapshotData(nu.document)).cuat).toBeFalsy();
                  });
                });

                describe('default config', () => {
                  it('should update the default config', async () => {
                    const params: UpdateNotificationUserParams = {
                      key: nu.documentKey,
                      dc: {
                        bk: true,
                        lk: true,
                        e,
                        t,
                        configs: [
                          {
                            type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE,
                            se: true,
                            st: false // texting turned off
                          }
                        ]
                      }
                    };

                    await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                    const notificationUser = await assertSnapshotData(nu.document);

                    expect(notificationUser.ns).toBeFalsy(); // should not have changed sync

                    expect(notificationUser.dc.bk).toBe(true);
                    expect(notificationUser.dc.lk).toBe(true);
                    expect(notificationUser.dc.e).toBe(e);
                    expect(notificationUser.dc.t).toBe(t);
                    expect(notificationUser.dc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toBeDefined();
                    expect(notificationUser.dc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE].se).toBe(true);
                    expect(notificationUser.dc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE].st).toBe(false);
                  });
                });

                describe('notification box config', () => {
                  it('should ignore any updates to NotificationBox configs that do not exist on the NotificationUser', async () => {
                    const params: UpdateNotificationUserParams = {
                      key: nu.documentKey,
                      bc: [{ nb: 'test', configs: [{ type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE, se: true, st: false }] }]
                    };

                    await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                    const notificationUser = await assertSnapshotData(nu.document);

                    expect(notificationUser.ns).toBeFalsy(); // should not have changed sync
                    expect(notificationUser.bc).toHaveLength(0);
                  });
                });
              });

              describe('associated with NotificationBox', () => {
                demoNotificationBoxContext(
                  {
                    f,
                    for: p, // NotificationBox is for the profile
                    createIfNeeded: true,
                    initIfNeeded: true
                  },
                  (nb_p) => {
                    demoGuestbookContext({ f }, (g) => {
                      demoNotificationBoxContext(
                        {
                          f,
                          for: g, // NotificationBox is for the guestbook too
                          createIfNeeded: true,
                          initIfNeeded: true
                        },
                        (nb_g) => {
                          beforeEach(async () => {
                            // associate with both notification boxes

                            const updateProfileNotificationBoxRecipient = await f.notificationServerActions.updateNotificationBoxRecipient({
                              key: nb_p.documentKey,
                              uid: u.uid,
                              insert: true,
                              configs: [
                                {
                                  type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
                                  se: true,
                                  st: false // no text
                                }
                              ]
                            });

                            await updateProfileNotificationBoxRecipient(nb_p.document);

                            const updateGuestbookNotificationBoxRecipient = await f.notificationServerActions.updateNotificationBoxRecipient({
                              key: g.documentKey,
                              uid: u.uid,
                              insert: true,
                              configs: []
                            });

                            await updateGuestbookNotificationBoxRecipient(nb_g.document);
                          });

                          describe('updates', () => {
                            describe('global config', () => {
                              it('should update the global config for a specific configuration but ignore unknown types', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);

                                const UNKNOWN_TYPE = 'UNKNOWN_TYPE';
                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  gc: {
                                    configs: [
                                      {
                                        type: UNKNOWN_TYPE,
                                        se: false, // opt-out of emails
                                        st: true // opt-into texts
                                      },
                                      {
                                        type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
                                        se: false, // opt-out of emails
                                        st: true // opt-into texts
                                      }
                                    ]
                                  }
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.gc.c[UNKNOWN_TYPE]).toBeUndefined();
                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toBeDefined();
                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE].se).toBe(false);
                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE].st).toBe(true);
                              });

                              it('should update the global config for a specific configuration', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  gc: {
                                    configs: [
                                      {
                                        type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
                                        se: false, // opt-out of emails
                                        st: true // opt-into texts
                                      }
                                    ]
                                  }
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toBeDefined();
                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE].se).toBe(false);
                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE].st).toBe(true);
                              });

                              it('should update the default config for a specific configuration', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  dc: {
                                    configs: [
                                      {
                                        type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
                                        se: false, // opt-out of emails
                                        st: true // opt-into texts
                                      }
                                    ]
                                  }
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.dc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toBeDefined();
                                expect(notificationUser.dc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE].se).toBe(false);
                                expect(notificationUser.dc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE].st).toBe(true);
                              });

                              it('should update the default config to opt-out by default', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  dc: {
                                    f: NotificationBoxRecipientFlag.OPT_OUT
                                  }
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.dc.f).toBe(NotificationBoxRecipientFlag.OPT_OUT);
                              });

                              it('should update the global config for a specific configuration to opt out of all notifications for a specific type', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  gc: {
                                    configs: [
                                      {
                                        type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
                                        sd: false // opt out of all
                                      }
                                    ]
                                  }
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toBeDefined();
                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE].sd).toBe(false);
                              });

                              it('updating the text or email on the global config should not flag the notification box configs for sync', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);

                                const e = 'test@example.com';
                                const t = '+1208888888';

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  gc: {
                                    e,
                                    t
                                  }
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.ns).toBeFalsy(); // the global config is applied live at send time
                                expect(notificationUser.bc.every((x) => !x.ns)).toBe(true);
                                expect(notificationUser.gc.e).toBe(e);
                                expect(notificationUser.gc.t).toBe(t);
                              });

                              it('updating the template configs on the global config should not flag the notification box configs for sync', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  gc: {
                                    configs: [
                                      {
                                        type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE,
                                        se: true,
                                        st: false // no text
                                      }
                                    ]
                                  }
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.ns).toBeFalsy();
                                expect(notificationUser.bc.every((x) => !x.ns)).toBe(true);

                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toBeDefined();
                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE].se).toBe(true);
                                expect(notificationUser.gc.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE].st).toBe(false);
                              });

                              it('updating the lock on the global config should flag all notification box configs for sync', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  gc: {
                                    lk: true
                                  }
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.ns).toBe(true);

                                const profileNotificationBoxConfig = notificationUser.bc.find((x) => x.nb === nb_p.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                expect(profileNotificationBoxConfig.ns).toBe(true);

                                const guestbookNotificationBoxConfig = notificationUser.bc.find((x) => x.nb === nb_g.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                expect(guestbookNotificationBoxConfig.ns).toBe(true);

                                // the lock syncs
                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey } as ResyncNotificationUserParams, 'resync'));

                                notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();
                                expect(notificationUser.bc.every((x) => !x.ns)).toBe(true);
                              });

                              describe('global config updated', () => {
                                beforeEach(async () => {
                                  const params: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    gc: {
                                      configs: [
                                        {
                                          type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE,
                                          se: true,
                                          st: false // no text
                                        }
                                      ]
                                    }
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                                });

                                it('should not copy the global config into the NotificationBoxes on resync', async () => {
                                  let notificationBox = await assertSnapshotData(nb_g.document);
                                  expect(notificationBox.r[0].c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).not.toBeDefined();

                                  const params: ResyncNotificationUserParams = {
                                    key: nu.documentKey
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params, 'resync'));

                                  notificationBox = await assertSnapshotData(nb_g.document);
                                  expect(notificationBox.r[0].c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).not.toBeDefined();
                                });
                              });

                              describe('text message consent', () => {
                                function updateGlobalConfig(gc: UpdateNotificationUserParams['gc']) {
                                  return u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, gc } as UpdateNotificationUserParams));
                                }

                                const textOptIn = { configs: [{ type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, st: true }] };

                                it('should set tcat on the first text opt-in', async () => {
                                  let notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.gc.tcat).toBeFalsy();

                                  await updateGlobalConfig(textOptIn);

                                  notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.gc.tcat).toBeInstanceOf(Date);
                                });

                                it('should not set tcat on a first text opt-in only to a template type that is not SMS-ready', async () => {
                                  await updateGlobalConfig({ configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: true }] });

                                  const notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]?.st).toBe(true); // kept, but not consent
                                  expect(notificationUser.gc.tcat).toBeFalsy();
                                });

                                it('should not change tcat on a second opt-in or an opt-out', async () => {
                                  await updateGlobalConfig(textOptIn);
                                  const { tcat } = (await assertSnapshotData(nu.document)).gc;
                                  expect(tcat).toBeInstanceOf(Date);

                                  await updateGlobalConfig({ configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: true }] });
                                  expect((await assertSnapshotData(nu.document)).gc.tcat?.getTime()).toBe(tcat?.getTime());

                                  await updateGlobalConfig({
                                    configs: [
                                      { type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, st: false },
                                      { type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: false }
                                    ]
                                  });
                                  expect((await assertSnapshotData(nu.document)).gc.tcat?.getTime()).toBe(tcat?.getTime());
                                });

                                it('should set tcat when texts are re-enabled while a text config is on', async () => {
                                  await updateGlobalConfig({ ...textOptIn, dm: [NotificationDeliveryMethod.TEXT] });
                                  expect((await assertSnapshotData(nu.document)).gc.tcat).toBeFalsy();

                                  await updateGlobalConfig({ dm: null });
                                  expect((await assertSnapshotData(nu.document)).gc.tcat).toBeInstanceOf(Date);
                                });

                                it('should not set tcat from the default config', async () => {
                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, dc: textOptIn } as UpdateNotificationUserParams));

                                  const notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.gc.tcat).toBeFalsy();
                                  expect(notificationUser.dc.tcat).toBeFalsy();
                                });

                                it('should ignore a forged tcat value', async () => {
                                  await updateGlobalConfig({ tcat: new Date(0) } as UpdateNotificationUserParams['gc']);
                                  expect((await assertSnapshotData(nu.document)).gc.tcat).toBeFalsy();
                                });
                              });
                            });

                            describe('notification box config', () => {
                              it('should set cuat when a box config changes', async () => {
                                const { cuat: previousCuat } = await assertSnapshotData(nu.document);

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, { key: nu.documentKey, bc: [{ nb: nb_p.documentId, configs: [{ type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE, se: false }] }] } as UpdateNotificationUserParams));

                                const { cuat } = await assertSnapshotData(nu.document);
                                expect(cuat).toBeInstanceOf(Date);
                                expect(cuat?.getTime()).not.toBe(previousCuat?.getTime());
                              });

                              it('should update the config on the NotificationUser and flag for sync if the config values change', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  bc: [
                                    {
                                      nb: nb_p.documentId,
                                      configs: [
                                        {
                                          type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
                                          se: false,
                                          st: false,
                                          sn: false,
                                          sp: false
                                        }
                                      ]
                                    }
                                  ]
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBe(true);

                                const relatedNotificationBoxConfig = notificationUser.bc.find((x) => x.nb === nb_p.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                expect(relatedNotificationBoxConfig.ns).toBe(true);

                                const exampleTemplateConfig = relatedNotificationBoxConfig.c[EXAMPLE_NOTIFICATION_TEMPLATE_TYPE];

                                expect(exampleTemplateConfig.se).toBe(false);
                                expect(exampleTemplateConfig.st).toBe(false);
                                expect(exampleTemplateConfig.sn).toBe(false);
                                expect(exampleTemplateConfig.sp).toBe(false);
                              });

                              it('should update the config on the NotificationUser and flag for sync if the email value changes', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();

                                const e = 'test@components.dereekb.com';

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  bc: [
                                    {
                                      nb: nb_p.documentId,
                                      e
                                    }
                                  ]
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBe(true);

                                const relatedNotificationBoxConfig = notificationUser.bc.find((x) => x.nb === nb_p.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                expect(relatedNotificationBoxConfig.ns).toBe(true);
                                expect(relatedNotificationBoxConfig.e).toBe(e);
                              });

                              it('should update the config on the NotificationUser and flag for sync if rm is set true', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  bc: [
                                    {
                                      nb: nb_p.documentId,
                                      rm: true
                                    }
                                  ]
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBe(true);

                                const relatedNotificationBoxConfig = notificationUser.bc.find((x) => x.nb === nb_p.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                expect(relatedNotificationBoxConfig.ns).toBe(true); // flagged for resync
                                expect(relatedNotificationBoxConfig.rm).toBe(true);
                                expect(relatedNotificationBoxConfig.i).not.toBe(UNSET_INDEX_NUMBER); // i is retained until resync occurs
                              });

                              it('should not flag for sync if the config has no changes', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();

                                const notificationBoxConfig = notificationUser.bc[0];

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  bc: [
                                    {
                                      nb: notificationBoxConfig.nb
                                    }
                                  ]
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();
                              });

                              it('should filter out any notification types that are not known from changes', async () => {
                                const type = 'UNKNOWN_TYPE';

                                let notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();

                                const allKnownTemplateTypesForProfileModel = f.serverActionsContext.appNotificationTemplateTypeInfoRecordService.getTemplateTypesForNotificationModel(inferKeyFromTwoWayFlatFirestoreModelKey(nb_p.documentId));
                                expect(allKnownTemplateTypesForProfileModel.findIndex((x) => x === type)).toBe(-1);

                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  bc: [
                                    {
                                      nb: nb_p.documentId,
                                      configs: [
                                        {
                                          type: 'UNKNOWN_TYPE',
                                          se: true,
                                          st: false
                                        }
                                      ]
                                    }
                                  ]
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                notificationUser = await assertSnapshotData(nu.document);

                                expect(notificationUser.ns).toBeFalsy(); // nothing to sync since no new types should have been added
                                expect(notificationUser.bc).toHaveLength(2); // still associated with two notification boxes

                                const relatedNotificationBoxConfig = notificationUser.bc.find((x) => x.nb === nb_p.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                expect(relatedNotificationBoxConfig.ns).toBeFalsy(); // nothing to sync as no changes occured

                                expect(relatedNotificationBoxConfig.c['UNKNOWN_TYPE']).toBeUndefined();
                              });

                              describe('box-scoped settings save', () => {
                                beforeEach(async () => {
                                  const params: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    gc: {
                                      configs: [{ type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, se: false }]
                                    },
                                    bc: [
                                      {
                                        nb: nb_g.documentId,
                                        configs: [
                                          { type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, se: true },
                                          { type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, sn: false }
                                        ]
                                      }
                                    ]
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                                });

                                it("should only change the box's cells it sends, and leave gc and the other boxes untouched.", async () => {
                                  const before = await assertSnapshotData(nu.document);
                                  const beforeProfileConfig = before.bc.find((x) => x.nb === nb_p.documentId);

                                  const params: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    bc: [
                                      {
                                        nb: nb_g.documentId,
                                        configs: [{ type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, st: true }]
                                      }
                                    ]
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                  let after = await assertSnapshotData(nu.document);
                                  expect(after.gc).toEqual(before.gc);
                                  expect(after.bc.find((x) => x.nb === nb_p.documentId)).toEqual(beforeProfileConfig);

                                  let guestbookConfig = after.bc.find((x) => x.nb === nb_g.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                  expect(guestbookConfig.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ se: true, st: true });
                                  expect(guestbookConfig.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ sn: false });
                                  expect(guestbookConfig.ns).toBe(true);

                                  // clearing the last value of a type removes the type
                                  const clearParams: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    bc: [
                                      {
                                        nb: nb_g.documentId,
                                        configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, sn: null }]
                                      }
                                    ]
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, clearParams));

                                  after = await assertSnapshotData(nu.document);
                                  expect(after.gc).toEqual(before.gc);

                                  guestbookConfig = after.bc.find((x) => x.nb === nb_g.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                  expect(guestbookConfig.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toBeUndefined();
                                  expect(guestbookConfig.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ se: true, st: true });
                                });

                                it("should keep the box config's opt-out flag.", async () => {
                                  const before = await assertSnapshotData(nu.document);
                                  await nu.document.update({ bc: before.bc.map((x) => (x.nb === nb_g.documentId ? { ...x, f: NotificationBoxRecipientFlag.OPT_OUT } : x)) });

                                  const params: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    bc: [
                                      {
                                        nb: nb_g.documentId,
                                        configs: [{ type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, st: true }]
                                      }
                                    ]
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                  const after = await assertSnapshotData(nu.document);
                                  const guestbookConfig = after.bc.find((x) => x.nb === nb_g.documentId) as NotificationUserNotificationBoxRecipientConfig;

                                  expect(guestbookConfig.f).toBe(NotificationBoxRecipientFlag.OPT_OUT);
                                  expect(guestbookConfig.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ se: true, st: true });
                                  expect(guestbookConfig.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ sn: false });
                                });

                                it('should sync the box config to its NotificationBox right away when resync is set.', async () => {
                                  const beforeProfileBox = await assertSnapshotData(nb_p.document);

                                  const params: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    bc: [
                                      {
                                        nb: nb_g.documentId,
                                        configs: [{ type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, st: true }]
                                      }
                                    ],
                                    resync: true
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                  const notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.ns).toBeFalsy();

                                  const guestbookConfig = notificationUser.bc.find((x) => x.nb === nb_g.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                  expect(guestbookConfig.ns).toBeFalsy();

                                  const guestbookBox = await assertSnapshotData(nb_g.document);
                                  const recipient = guestbookBox.r.find((x) => x.uid === u.uid);
                                  expect(recipient).toBeDefined();
                                  expect(recipient?.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]?.st).toBe(true);

                                  const afterProfileBox = await assertSnapshotData(nb_p.document);
                                  expect(afterProfileBox.r).toEqual(beforeProfileBox.r);
                                });

                                it('should opt out of the box and back in, and sync each change to the NotificationBox.', async () => {
                                  const optOutParams: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    bc: [{ nb: nb_g.documentId, f: NotificationBoxRecipientFlag.OPT_OUT }],
                                    resync: true
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, optOutParams));

                                  let guestbookConfig = (await assertSnapshotData(nu.document)).bc.find((x) => x.nb === nb_g.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                  expect(guestbookConfig.f).toBe(NotificationBoxRecipientFlag.OPT_OUT);
                                  expect(guestbookConfig.c[GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE]).toEqual({ se: true });

                                  let recipient = (await assertSnapshotData(nb_g.document)).r.find((x) => x.uid === u.uid);
                                  expect(recipient?.f).toBe(NotificationBoxRecipientFlag.OPT_OUT);

                                  const optInParams: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    bc: [{ nb: nb_g.documentId, f: NotificationBoxRecipientFlag.ENABLED }],
                                    resync: true
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, optInParams));

                                  guestbookConfig = (await assertSnapshotData(nu.document)).bc.find((x) => x.nb === nb_g.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                  expect(guestbookConfig.f).toBeFalsy();

                                  recipient = (await assertSnapshotData(nb_g.document)).r.find((x) => x.uid === u.uid);
                                  expect(recipient).toBeDefined();
                                  expect(recipient?.f).toBeFalsy();
                                });
                              });
                            });

                            describe('updating NotificationBox recipient', () => {
                              it('should allow the NotificationBox to update the user', async () => {
                                let notificationBox = await assertSnapshotData(nb_p.document);
                                expect(notificationBox.r).toHaveLength(1);

                                const params: UpdateNotificationBoxRecipientParams = {
                                  key: nb_p.documentKey,
                                  uid: u.uid,
                                  configs: [
                                    {
                                      type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
                                      se: true,
                                      sn: true,
                                      sp: false
                                    }
                                  ]
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationBoxIdentity, params, 'recipient'));

                                notificationBox = await assertSnapshotData(nb_p.document);
                                expect(notificationBox.r).toHaveLength(1);

                                const notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.bc[0].nb).toBe(nb_p.documentId);
                                expect(notificationUser.bc[0].i).toBe(0);
                                expect(notificationUser.bc[0].c[EXAMPLE_NOTIFICATION_TEMPLATE_TYPE].se).toBe(true);
                                expect(notificationUser.bc[0].c[EXAMPLE_NOTIFICATION_TEMPLATE_TYPE].sn).toBe(true);
                                expect(notificationUser.bc[0].c[EXAMPLE_NOTIFICATION_TEMPLATE_TYPE].sp).toBe(false);
                                expect(notificationUser.bc[0].c[EXAMPLE_NOTIFICATION_TEMPLATE_TYPE].st).toBeUndefined();
                              });

                              describe('NotificationUser locks themselves from additional updates via global config', () => {
                                beforeEach(async () => {
                                  const params: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    gc: {
                                      lk: true
                                    }
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                                });

                                itShouldFail('to update the user', async () => {
                                  const notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.gc.lk).toBe(true);

                                  const params: UpdateNotificationBoxRecipientParams = {
                                    key: nb_p.documentKey,
                                    uid: u.uid,
                                    configs: [
                                      {
                                        type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
                                        se: true,
                                        st: true
                                      }
                                    ]
                                  };

                                  await expectFail(() => u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationBoxIdentity, params, 'recipient')), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_LOCKED_CONFIG_FROM_BEING_UPDATED_ERROR_CODE));
                                });
                              });

                              describe('NotificationUser locks themselves from additional updates via box config', () => {
                                beforeEach(async () => {
                                  const params: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    bc: [
                                      {
                                        nb: nb_p.documentId,
                                        lk: true
                                      }
                                    ]
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                                });

                                itShouldFail('to update the user', async () => {
                                  const notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.bc[0].lk).toBe(true);

                                  const params: UpdateNotificationBoxRecipientParams = {
                                    key: nb_p.documentKey,
                                    uid: u.uid,
                                    configs: [
                                      {
                                        type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
                                        se: true,
                                        st: true
                                      }
                                    ]
                                  };

                                  await expectFail(() => u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationBoxIdentity, params, 'recipient')), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_LOCKED_CONFIG_FROM_BEING_UPDATED_ERROR_CODE));
                                });
                              });
                            });
                          });

                          describe('resync', () => {
                            describe('nothing to resync', () => {
                              it('should not be resynced when resyncAllNotificationUsers() is called', async () => {
                                const notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();

                                const result = await f.notificationServerActions.resyncAllNotificationUsers();
                                expect(result.notificationUsersResynced).toBe(0);
                              });
                            });

                            describe('flagged for resync', () => {
                              beforeEach(async () => {
                                const params: UpdateNotificationUserParams = {
                                  key: nu.documentKey,
                                  bc: [
                                    {
                                      nb: nb_p.documentId,
                                      configs: [
                                        {
                                          type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
                                          se: false,
                                          st: false,
                                          sn: false,
                                          sp: false
                                        }
                                      ]
                                    }
                                  ]
                                };

                                await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                              });

                              it('should resync the user when resync is called by an admin', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBe(true);

                                const params: ResyncNotificationUserParams = {
                                  key: nu.documentKey
                                };

                                const result = (await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params, 'resync'))) as ResyncNotificationUserResult;
                                expect(result.notificationBoxesUpdated).toBe(1);

                                // notification user should now be marked synced
                                notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();

                                const relatedNotificationBoxConfig = notificationUser.bc.find((x) => x.nb === nb_p.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                expect(relatedNotificationBoxConfig.ns).toBeFalsy(); // should by synced now
                                expect(relatedNotificationBoxConfig.i).toBe(0); // index should still be set
                                expect(relatedNotificationBoxConfig.rm).toBeFalsy(); // was not marked for removal

                                const notificationBox = await assertSnapshotData(nb_p.document);
                                const relatedRecipient = notificationBox.r[0];

                                expect(relatedRecipient.uid).toBe(u.uid);

                                // check was synced to the notification box
                                const exampleTemplateConfig = relatedRecipient.c[EXAMPLE_NOTIFICATION_TEMPLATE_TYPE];

                                expect(exampleTemplateConfig.se).toBe(false);
                                expect(exampleTemplateConfig.st).toBe(false);
                                expect(exampleTemplateConfig.sn).toBe(false);
                                expect(exampleTemplateConfig.sp).toBe(false);
                              });

                              it('should be resynced when resyncAllNotificationUsers() is called', async () => {
                                let notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBe(true);

                                const result = await f.notificationServerActions.resyncAllNotificationUsers();
                                expect(result.notificationUsersResynced).toBe(1);
                                expect(result.notificationBoxesUpdated).toBe(1);

                                // notification user should now be marked synced
                                notificationUser = await assertSnapshotData(nu.document);
                                expect(notificationUser.ns).toBeFalsy();

                                const relatedNotificationBoxConfig = notificationUser.bc.find((x) => x.nb === nb_p.documentId) as NotificationUserNotificationBoxRecipientConfig;
                                expect(relatedNotificationBoxConfig.ns).toBeFalsy(); // should by synced now
                                expect(relatedNotificationBoxConfig.i).toBe(0); // index should still be set
                                expect(relatedNotificationBoxConfig.rm).toBeFalsy(); // was not marked for removal

                                const notificationBox = await assertSnapshotData(nb_p.document);
                                const relatedRecipient = notificationBox.r[0];

                                expect(relatedRecipient.uid).toBe(u.uid);

                                // check was synced to the notification box
                                const exampleTemplateConfig = relatedRecipient.c[EXAMPLE_NOTIFICATION_TEMPLATE_TYPE];

                                expect(exampleTemplateConfig.se).toBe(false);
                                expect(exampleTemplateConfig.st).toBe(false);
                                expect(exampleTemplateConfig.sn).toBe(false);
                                expect(exampleTemplateConfig.sp).toBe(false);
                              });

                              describe('flagged for remove from NotificationBox', () => {
                                beforeEach(async () => {
                                  const params: UpdateNotificationUserParams = {
                                    key: nu.documentKey,
                                    bc: [
                                      {
                                        nb: nb_p.documentId,
                                        rm: true
                                      }
                                    ]
                                  };

                                  await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                                });

                                it('should remove the user from the NotificationBox on the next resync', async () => {
                                  let notificationBox = await assertSnapshotData(nb_p.document);
                                  expect(notificationBox.r).toHaveLength(1);

                                  let notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.bc[0].nb).toBe(nb_p.documentId);
                                  expect(notificationUser.bc[0].rm).toBe(true);
                                  expect(notificationUser.bc[0].i).toBe(0);

                                  const result = await f.notificationServerActions.resyncAllNotificationUsers();
                                  expect(result.notificationUsersResynced).toBe(1);
                                  expect(result.notificationBoxesUpdated).toBe(1);

                                  notificationBox = await assertSnapshotData(nb_p.document);
                                  expect(notificationBox.r).toHaveLength(0);

                                  notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.bc[0].nb).toBe(nb_p.documentId);
                                  expect(notificationUser.bc[0].rm).toBe(true);
                                  expect(notificationUser.bc[0].i).toBe(UNSET_INDEX_NUMBER);
                                });

                                describe('user removed from NotificationBox', () => {
                                  beforeEach(async () => {
                                    await f.notificationServerActions.resyncAllNotificationUsers();
                                  });

                                  it('should allow the user to remove the NotificationBox config from the NotificationUser', async () => {
                                    const params: UpdateNotificationUserParams = {
                                      key: nu.documentKey,
                                      bc: [
                                        {
                                          nb: nb_p.documentId,
                                          deleteRemovedConfig: true
                                        }
                                      ]
                                    };

                                    await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));

                                    const notificationUser = await assertSnapshotData(nu.document);
                                    expect(notificationUser.bc).toHaveLength(0);
                                  });

                                  it('should allow the NotificationBox restore the user', async () => {
                                    let notificationBox = await assertSnapshotData(nb_p.document);
                                    expect(notificationBox.r).toHaveLength(0);

                                    let notificationUser = await assertSnapshotData(nu.document);
                                    expect(notificationUser.bc[0].nb).toBe(nb_p.documentId);
                                    expect(notificationUser.bc[0].rm).toBe(true);
                                    expect(notificationUser.bc[0].i).toBe(UNSET_INDEX_NUMBER);

                                    const params: UpdateNotificationBoxRecipientParams = {
                                      key: nb_p.documentKey,
                                      uid: u.uid,
                                      insert: true
                                    };

                                    await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationBoxIdentity, params, 'recipient'));

                                    notificationBox = await assertSnapshotData(nb_p.document);
                                    expect(notificationBox.r).toHaveLength(1);

                                    notificationUser = await assertSnapshotData(nu.document);
                                    expect(notificationUser.bc[0].nb).toBe(nb_p.documentId);
                                    expect(notificationUser.bc[0].rm).toBeFalsy();
                                    expect(notificationUser.bc[0].i).toBe(0);
                                  });

                                  describe('user blocks self from being added by specific NotificationBox', () => {
                                    beforeEach(async () => {
                                      const params: UpdateNotificationUserParams = {
                                        key: nu.documentKey,
                                        bc: [
                                          {
                                            nb: nb_p.documentId,
                                            bk: true
                                          }
                                        ]
                                      };

                                      await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                                    });

                                    itShouldFail('to allow the user to be added to the NotificationBox', async () => {
                                      const notificationUser = await assertSnapshotData(nu.document);
                                      expect(notificationUser.bc[0].bk).toBe(true);

                                      const params: UpdateNotificationBoxRecipientParams = {
                                        key: nb_p.documentKey,
                                        uid: u.uid,
                                        insert: true
                                      };

                                      await expectFail(() => u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationBoxIdentity, params, 'recipient')), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_BLOCKED_FROM_BEING_ADD_TO_RECIPIENTS_ERROR_CODE));
                                    });
                                  });

                                  describe('user blocks self from being added by specific NotificationBox', () => {
                                    beforeEach(async () => {
                                      const params: UpdateNotificationUserParams = {
                                        key: nu.documentKey,
                                        bc: [
                                          {
                                            nb: nb_p.documentId,
                                            bk: true
                                          }
                                        ]
                                      };

                                      await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                                    });

                                    itShouldFail('to allow the user to be added to the NotificationBox', async () => {
                                      const notificationUser = await assertSnapshotData(nu.document);
                                      expect(notificationUser.bc[0].bk).toBe(true);

                                      const params: UpdateNotificationBoxRecipientParams = {
                                        key: nb_p.documentKey,
                                        uid: u.uid,
                                        insert: true
                                      };

                                      await expectFail(() => u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationBoxIdentity, params, 'recipient')), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_BLOCKED_FROM_BEING_ADD_TO_RECIPIENTS_ERROR_CODE));
                                    });
                                  });

                                  describe('user blocks self from being added by all NotificationBoxes', () => {
                                    beforeEach(async () => {
                                      const params: UpdateNotificationUserParams = {
                                        key: nu.documentKey,
                                        gc: {
                                          bk: true // blocked from being added by anything
                                        }
                                      };

                                      await u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationUserIdentity, params));
                                    });

                                    itShouldFail('to allow the user to be added to the NotificationBox', async () => {
                                      const notificationUser = await assertSnapshotData(nu.document);
                                      expect(notificationUser.gc.bk).toBe(true);

                                      const params: UpdateNotificationBoxRecipientParams = {
                                        key: nb_p.documentKey,
                                        uid: u.uid,
                                        insert: true
                                      };

                                      await expectFail(() => u.callWrappedFunction(demoCallModelWrappedFn, onCallUpdateModelParams(notificationBoxIdentity, params, 'recipient')), expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_BLOCKED_FROM_BEING_ADD_TO_RECIPIENTS_ERROR_CODE));
                                    });
                                  });
                                });
                              });
                            });
                          });
                        }
                      );
                    });
                  }
                );
              });
            });
          });

          describe('Notification Summary', () => {
            demoNotificationSummaryContext({ f, for: p }, (ns) => {
              demoNotificationBoxContext({ f, for: p, createIfNeeded: false }, (nb) => {
                describe('initialization', () => {
                  describe('firestoreNotificationSummarySendService()', () => {
                    describe('configured to create notification summaries', () => {
                      function describeCreateNotificationSummary(expectation: 'create' | 'delay') {
                        it(`should ${expectation === 'create' ? 'create a new uninitiailized NotificationSummary' : 'delay the sending of the Notification'}`, async () => {
                          const createTestNotification = await f.profileServerActions.createTestNotification({
                            key: p.documentKey
                          });

                          await createTestNotification(p.document);

                          let exists = await ns.document.exists();
                          expect(exists).toBe(false);

                          const sendAllQueuedNotifications = await f.notificationServerActions.sendQueuedNotifications({});
                          const sendResult = await sendAllQueuedNotifications();

                          switch (expectation) {
                            case 'create':
                              expect(sendResult.sendNotificationSummaryResult?.success).toHaveLength(1);

                              exists = await ns.document.exists();
                              expect(exists).toBe(true);

                              break;
                            case 'delay':
                              expect(sendResult.notificationsDelayed).toBe(1);
                              expect(sendResult.sendNotificationSummaryResult?.success).toHaveLength(0);
                              expect(sendResult.sendNotificationSummaryResult?.ignored).toHaveLength(0);
                              expect(sendResult.sendNotificationSummaryResult?.failed).toHaveLength(0);

                              exists = await ns.document.exists();
                              expect(exists).toBe(false);

                              break;
                          }
                        });
                      }

                      describe('notification box exists', () => {
                        describe('uninitialized', () => {
                          demoNotificationBoxContext({ f, for: p, createIfNeeded: true }, (nb) => {
                            describeCreateNotificationSummary('delay');
                          });
                        });

                        describe('initialized', () => {
                          demoNotificationBoxContext({ f, for: p, createIfNeeded: true, initIfNeeded: true }, (nb) => {
                            describeCreateNotificationSummary('create');
                          });
                        });
                      });

                      describe('notification does not exist', () => {
                        describeCreateNotificationSummary('delay');
                      });
                    });
                  });
                });
              });
            });
          });

          describe('Notification Box', () => {
            describe('does not exist', () => {
              demoNotificationBoxContext(
                {
                  f,
                  for: p, // NotificationBox is for the profile
                  createIfNeeded: false
                },
                (nb) => {
                  describe('updateNotificationBoxRecipient()', () => {
                    itShouldFail('to add a recipient to a notification box that does not exist', async () => {
                      await expectFail(
                        () =>
                          nb.updateRecipient({
                            uid: u.uid,
                            insert: true
                          }),
                        expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_BOX_DOES_NOT_EXIST_ERROR_CODE)
                      );
                    });
                  });
                }
              );
            });

            describe('exists', () => {
              demoNotificationBoxContext(
                {
                  f,
                  for: p, // NotificationBox is for the profile
                  createIfNeeded: true
                },
                (nb) => {
                  describe('updateNotificationBoxRecipient()', () => {
                    demoAuthorizedUserContext({ f }, (u2) => {
                      describe('recipient with uid', () => {
                        demoNotificationUserContext({ f, u: u2, init: false }, (nu2) => {
                          it('should add a user recipient via uid of a user that exists', async () => {
                            let notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(0);

                            await nb.updateRecipient({
                              uid: u2.uid,
                              insert: true
                            });

                            notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].uid).toBe(u2.uid);
                          });

                          it('should create a NotificationUser of a user via uid for a user that exists', async () => {
                            const notificationUserExists = await nu2.document.exists();
                            expect(notificationUserExists).toBe(false);

                            let notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(0);

                            await nb.updateRecipient({
                              uid: u2.uid,
                              insert: true
                            });

                            notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].uid).toBe(u2.uid);

                            // created the NotificationUser and sync'd configuration
                            const notificationUser = await assertSnapshotData(nu2.document);
                            expect(notificationUser.bc).toHaveLength(1);
                            expect(notificationUser.ns).toBe(false);
                            expect(notificationUser.bc[0].nb).toBe(nb.documentId);
                          });

                          itShouldFail('if the recipient does not exist in the NotificationBox and insert is not true', async () => {
                            await expectFail(
                              () =>
                                nb.updateRecipient({
                                  uid: u2.uid,
                                  insert: false
                                }),
                              expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_BOX_RECIPIENT_DOES_NOT_EXIST_ERROR_CODE)
                            );
                          });

                          itShouldFail('if the recipient with the target uid does not exist', async () => {
                            await expectFail(
                              () =>
                                nb.updateRecipient({
                                  uid: 'does_not_exist',
                                  insert: true
                                }),
                              expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_INVALID_UID_FOR_CREATE_ERROR_CODE)
                            );
                          });

                          describe('recipient exists in NotificationBox', () => {
                            beforeEach(async () => {
                              await nb.updateRecipient({
                                uid: u2.uid,
                                insert: true
                              });
                            });

                            describe('exclusion list', () => {
                              demoNotificationUserContext({ f, u: u2, init: true }, (nu) => {
                                it('should add the user to the exclusion list', async () => {
                                  let notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.x).toHaveLength(0);
                                  expect(notificationUser.bc).toHaveLength(1);

                                  await nb.updateRecipient({
                                    uid: u2.uid,
                                    setExclusion: true
                                  });

                                  notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.x).toHaveLength(1);
                                  expect(notificationUser.bc).toHaveLength(1);
                                  expect(notificationUser.bc[0].x).toBe(true);
                                  expect(notificationUser.bc[0].ns).toBe(true);

                                  let notificationBox = await assertSnapshotData(nb.document);
                                  expect(notificationBox.r).toHaveLength(1);
                                  expect(notificationBox.r[0].x).toBeUndefined();

                                  await nu.resyncNotificationUser();

                                  notificationUser = await assertSnapshotData(nu.document);
                                  expect(notificationUser.x).toHaveLength(1);
                                  expect(notificationUser.bc).toHaveLength(1);
                                  expect(notificationUser.bc[0].x).toBe(true);
                                  expect(notificationUser.bc[0].ns).toBeUndefined();

                                  notificationBox = await assertSnapshotData(nb.document);
                                  expect(notificationBox.r).toHaveLength(1);
                                  expect(notificationBox.r[0].x).toBe(true);
                                });

                                describe('on exclusion list', () => {
                                  beforeEach(async () => {
                                    await nb.updateRecipient({
                                      uid: u2.uid,
                                      setExclusion: true
                                    });
                                  });

                                  describe('synced', () => {
                                    beforeEach(async () => {
                                      await nu.resyncNotificationUser();
                                    });

                                    it('should remove the exclusion from the NotificationUser', async () => {
                                      let notificationUser = await assertSnapshotData(nu.document);
                                      expect(notificationUser.x).toHaveLength(1);
                                      expect(notificationUser.bc).toHaveLength(1);
                                      expect(notificationUser.bc[0].x).toBe(true);
                                      expect(notificationUser.bc[0].ns).toBeUndefined();

                                      let notificationBox = await assertSnapshotData(nb.document);
                                      expect(notificationBox.r).toHaveLength(1);
                                      expect(notificationBox.r[0].x).toBe(true);

                                      await nb.updateRecipient({
                                        uid: u2.uid,
                                        setExclusion: false
                                      });

                                      notificationUser = await assertSnapshotData(nu.document);
                                      expect(notificationUser.x).toHaveLength(0);
                                      expect(notificationUser.bc).toHaveLength(1);
                                      expect(notificationUser.bc[0].x).toBeUndefined();
                                      expect(notificationUser.bc[0].ns).toBe(true); // needs to be sync'd

                                      notificationBox = await assertSnapshotData(nb.document);
                                      expect(notificationBox.r).toHaveLength(1);
                                      expect(notificationBox.r[0].x).toBe(true);

                                      await nu.resyncNotificationUser();

                                      notificationUser = await assertSnapshotData(nu.document);
                                      expect(notificationUser.x).toHaveLength(0);
                                      expect(notificationUser.bc).toHaveLength(1);
                                      expect(notificationUser.bc[0].x).toBeUndefined();
                                      expect(notificationUser.bc[0].ns).toBeUndefined();

                                      notificationBox = await assertSnapshotData(nb.document);
                                      expect(notificationBox.r).toHaveLength(1);
                                      expect(notificationBox.r[0].x).toBeUndefined();
                                    });
                                  });
                                });

                                describe('adding new notification boxes that are excluded', () => {
                                  demoAuthorizedUserAdminContext({ f }, (u3) => {
                                    demoProfileContext({ f, u: u3 }, (p3) => {
                                      demoNotificationBoxContext(
                                        {
                                          f,
                                          for: p3, // NotificationBox is for the profile
                                          createIfNeeded: true
                                        },
                                        (nb2) => {
                                          beforeEach(async () => {
                                            // For this test, we ignore all pr values. This x value is used properly when updating the NotificationUser via the associations.
                                            await nu.document.update({
                                              x: [`${profileIdentity.collectionName}`]
                                            });
                                          });

                                          it('should mark the configs for newly added notification boxes that are excluded as excluded', async () => {
                                            let notificationUser = await assertSnapshotData(nu.document);
                                            expect(notificationUser.x).toHaveLength(1);
                                            expect(notificationUser.bc).toHaveLength(1);
                                            expect(notificationUser.bc[0].x).toBeUndefined(); // is undefined since we did not update properly here.
                                            expect(notificationUser.bc[0].ns).toBeUndefined();

                                            // add the first user as a recipient of the new notification box
                                            await nb2.updateRecipient({
                                              uid: u2.uid,
                                              insert: true
                                            });

                                            notificationUser = await assertSnapshotData(nu.document);

                                            expect(notificationUser.x).toHaveLength(1);
                                            expect(notificationUser.b).toHaveLength(2);
                                            expect(notificationUser.bc).toHaveLength(2);
                                            expect(notificationUser.bc[0].x).toBe(true); // should be fixed now
                                            expect(notificationUser.bc[0].ns).toBe(true); // needs sync since the inconsistent state from our edit was repaired
                                            expect(notificationUser.bc[1].x).toBe(true);
                                            expect(notificationUser.bc[1].ns).toBe(true); // since the exclusion was applied ns is set true anways
                                          });
                                        }
                                      );
                                    });
                                  });
                                });
                              });
                            });

                            it('should remove the recipient from the NotificationBox and retain the config on the NotificationUser', async () => {
                              await nb.updateRecipient({
                                uid: u2.uid,
                                remove: true
                              });

                              const notificationBox = await assertSnapshotData(nb.document);
                              expect(notificationBox.r).toHaveLength(0);

                              const notificationUser = await assertSnapshotData(nu2.document);
                              expect(notificationUser.bc).toHaveLength(1);

                              const relatedConfig = notificationUser.bc[0];

                              expect(relatedConfig.rm).toBe(true);
                              expect(relatedConfig.i).toBe(UNSET_INDEX_NUMBER);
                            });
                          });
                        });
                      });

                      describe('recipient with email address', () => {
                        const e = 'tester@dereekb.com';

                        it('should add an email recipient', async () => {
                          let notificationBox = await assertSnapshotData(nb.document);
                          expect(notificationBox.r).toHaveLength(0);

                          await nb.updateRecipient({
                            e,
                            insert: true
                          });

                          notificationBox = await assertSnapshotData(nb.document);
                          expect(notificationBox.r).toHaveLength(1);
                          expect(notificationBox.r[0].e).toBe(e);
                        });

                        describe('one exists', () => {
                          const i = 0;

                          beforeEach(async () => {
                            await nb.updateRecipient({
                              e,
                              insert: true
                            });
                          });

                          it('should add two of the same email recipient if insert is true and no index is passed', async () => {
                            let notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].e).toBe(e);

                            // NOTE: Does not check for duplicate recipients. This is an intended effect.
                            await nb.updateRecipient({
                              e,
                              insert: true
                            });

                            notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(2);
                            expect(notificationBox.r[0].e).toBe(e);
                            expect(notificationBox.r[1].e).toBe(e);
                          });

                          it('should update the email of the target recipient', async () => {
                            let notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].e).toBe(e);
                            expect(notificationBox.r[0].i).toBe(i);

                            const expectedE = 'second@components.dereekb.com';

                            await nb.updateRecipient({
                              i,
                              e: expectedE
                            });

                            notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].e).toBe(expectedE);
                            expect(notificationBox.r[0].i).toBe(i);
                          });

                          it('should add a valid uid to the target recipient', async () => {
                            let notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].e).toBe(e);
                            expect(notificationBox.r[0].i).toBe(i);
                            expect(notificationBox.r[0].uid).toBeUndefined();

                            const expectedE = 'second@components.dereekb.com';

                            await nb.updateRecipient({
                              i,
                              e: expectedE,
                              uid: u2.uid // set uid too
                            });

                            notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].e).toBe(expectedE);
                            expect(notificationBox.r[0].uid).toBe(u2.uid);
                            expect(notificationBox.r[0].i).toBe(i);
                          });

                          itShouldFail('to add a uid to the recipient if the target uid does not exist', async () => {
                            await expectFail(
                              () =>
                                nb.updateRecipient({
                                  uid: 'does_not_exist',
                                  insert: true
                                }),
                              expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_INVALID_UID_FOR_CREATE_ERROR_CODE)
                            );
                          });

                          it('should remove the recipient', async () => {
                            await nb.updateRecipient({
                              i,
                              remove: true
                            });

                            const notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(0);
                          });
                        });
                      });

                      describe('recipient with phone number for sms', () => {
                        const t = '+1208888888';

                        it('should add a sms recipient', async () => {
                          let notificationBox = await assertSnapshotData(nb.document);
                          expect(notificationBox.r).toHaveLength(0);

                          await nb.updateRecipient({
                            t,
                            insert: true
                          });

                          notificationBox = await assertSnapshotData(nb.document);
                          expect(notificationBox.r).toHaveLength(1);
                          expect(notificationBox.r[0].t).toBe(t);
                        });

                        describe('one exists', () => {
                          const i = 0;

                          beforeEach(async () => {
                            await nb.updateRecipient({
                              t,
                              insert: true
                            });
                          });

                          it('should add two of the same sms recipients if insert is true and no index is passed', async () => {
                            let notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].t).toBe(t);

                            // NOTE: Does not check for duplicate recipients. This is an intended effect.
                            await nb.updateRecipient({
                              t,
                              insert: true
                            });

                            notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(2);
                            expect(notificationBox.r[0].t).toBe(t);
                            expect(notificationBox.r[1].t).toBe(t);
                          });

                          it('should update the email of the target recipient', async () => {
                            let notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].t).toBe(t);
                            expect(notificationBox.r[0].i).toBe(i);

                            const expectedT = '+12109999999';

                            await nb.updateRecipient({
                              i,
                              t: expectedT
                            });

                            notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].t).toBe(expectedT);
                            expect(notificationBox.r[0].i).toBe(i);
                          });

                          it('should add a valid uid to the target recipient', async () => {
                            let notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].t).toBe(t);
                            expect(notificationBox.r[0].i).toBe(i);
                            expect(notificationBox.r[0].uid).toBeUndefined();

                            const expectedT = '+12109999999';

                            await nb.updateRecipient({
                              i,
                              t: expectedT,
                              uid: u2.uid // set uid too
                            });

                            notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(1);
                            expect(notificationBox.r[0].t).toBe(expectedT);
                            expect(notificationBox.r[0].uid).toBe(u2.uid);
                            expect(notificationBox.r[0].i).toBe(i);
                          });

                          itShouldFail('to add a uid to the recipient if the target uid does not exist', async () => {
                            await expectFail(
                              () =>
                                nb.updateRecipient({
                                  uid: 'does_not_exist',
                                  insert: true
                                }),
                              expectFailAssertHttpErrorServerErrorCode(NOTIFICATION_USER_INVALID_UID_FOR_CREATE_ERROR_CODE)
                            );
                          });

                          it('should remove the recipient from the notification box', async () => {
                            await nb.updateRecipient({
                              i,
                              remove: true
                            });

                            const notificationBox = await assertSnapshotData(nb.document);
                            expect(notificationBox.r).toHaveLength(0);
                          });
                        });
                      });
                    });
                  });

                  // TODO: describe sending notifications with set settings
                }
              );
            });
          });

          describe('Notification', () => {
            function describeNotificationCreateAndSendTestsWithNotificationBox(initialNotificationBoxExists: boolean, initialNotificationBoxInitialized: boolean) {
              demoNotificationBoxContext({ f, for: p, createIfNeeded: initialNotificationBoxExists, initIfNeeded: initialNotificationBoxInitialized }, (nb) => {
                describe('notification created', () => {
                  let notificationDocument: NotificationDocument;

                  function initNotification(sendType: NotificationSendType, loadParams?: () => Partial<CreateNotificationTemplate>) {
                    beforeEach(async () => {
                      const partialParams = loadParams?.();

                      const baseTemplate = exampleNotificationTemplate({
                        profileDocument: p.document
                      });

                      const template: CreateNotificationTemplate = {
                        ...baseTemplate,
                        ...partialParams,
                        st: sendType
                      };

                      const result = await createNotificationDocument({
                        template,
                        accessor: f.demoFirestoreCollections.notificationCollectionFactory(nb.document).documentAccessor()
                      });

                      notificationDocument = result.notificationDocument;
                    });
                  }

                  describe('unknown notification type', () => {
                    describe('sendType=INIT_BOX_AND_SEND', () => {
                      initNotification(NotificationSendType.INIT_BOX_AND_SEND, () => {
                        const template = exampleNotificationTemplate({
                          profileDocument: p.document
                        });

                        template.n.t = 'UNKNOWN_TYPE';

                        return template;
                      });

                      demoNotificationContext({ f, doc: () => notificationDocument }, (nbn) => {
                        describe('via sendQueuedNotifications()', () => {
                          it('should have tried but not sent the queued notification.', async () => {
                            const result = await nbn.sendAllQueuedNotifications();
                            expect(result.notificationsVisited).toBe(1);
                            expect(result.notificationsFailed).toBe(1);
                            expect(result.notificationsDeleted).toBe(0);
                          });
                        });

                        describe('via sendNotification()', () => {
                          it('should not have created a NotificationBox and increased the try send count by one', async () => {
                            let notificationBoxExists = await nb.document.exists();
                            expect(notificationBoxExists).toBe(initialNotificationBoxExists);

                            const result = await nbn.sendNotification();

                            expect(result.tryRun).toBe(false);
                            expect(result.success).toBe(false);
                            expect(result.deletedNotification).toBe(false);

                            // check still does not exist
                            notificationBoxExists = await nb.document.exists();
                            expect(notificationBoxExists).toBe(initialNotificationBoxExists);

                            // check notification changes
                            const notification = await assertSnapshotData(nbn.document);

                            expect(notification.a).toBe(1); // send count increases by one
                            expect(isFuture(notification.sat)).toBe(true);
                          });

                          describe('send count is at maximum tries', () => {
                            beforeEach(async () => {
                              await nbn.document.update({ a: UNKNOWN_NOTIFICATION_TEMPLATE_TYPE_DELETE_AFTER_RETRY_ATTEMPTS });
                            });

                            it('should have tried but and deleted the queued notification.', async () => {
                              const result = await nbn.sendAllQueuedNotifications();
                              expect(result.notificationsVisited).toBe(1);
                              expect(result.notificationsFailed).toBe(1);
                              expect(result.notificationsDeleted).toBe(1);
                            });

                            it('should not have created a NotificationBox and deleted the notification', async () => {
                              let notificationBoxExists = await nb.document.exists();
                              expect(notificationBoxExists).toBe(initialNotificationBoxExists);

                              const result = await nbn.sendNotification();

                              expect(result.tryRun).toBe(false);
                              expect(result.success).toBe(false);
                              expect(result.deletedNotification).toBe(true);

                              // check still does not exist
                              notificationBoxExists = await nb.document.exists();
                              expect(notificationBoxExists).toBe(initialNotificationBoxExists);

                              // check notification changes
                              const notificationExists = await nbn.document.exists();
                              expect(notificationExists).toBe(false); // send count increases by one
                            });
                          });
                        });
                      });
                    });
                  });

                  describe('known notification type', () => {
                    describe('sendType', () => {
                      describe('SEND_IF_BOX_EXISTS', () => {
                        initNotification(NotificationSendType.SEND_IF_BOX_EXISTS);
                        demoNotificationContext({ f, doc: () => notificationDocument }, (nbn) => {
                          describe('send', () => {
                            if (initialNotificationBoxExists) {
                              describe('notification box exists', () => {
                                if (initialNotificationBoxInitialized) {
                                  describe('notification box initialized', () => {
                                    it('should have sent the notification', async () => {
                                      let notificationBoxExists = await nb.document.exists();
                                      expect(notificationBoxExists).toBe(true);

                                      const result = await nbn.sendNotification();

                                      expect(result.tryRun).toBe(true);
                                      expect(result.success).toBe(true);
                                      expect(result.deletedNotification).toBe(false);

                                      // check still does not exist
                                      notificationBoxExists = await nb.document.exists();
                                      expect(notificationBoxExists).toBe(true);

                                      // check the send callback for this type was called
                                      expect(result.onSendAttemptedResult).toBeDefined();
                                      expect(result.onSendAttemptedResult?.value).toBe(EXAMPLE_NOTIFICATION_TEMPLATE_ON_SEND_ATTEMPTED_RESULT);

                                      expect(result.onSendSuccessResult).toBeDefined();
                                      expect(result.onSendSuccessResult?.value).toBe(EXAMPLE_NOTIFICATION_TEMPLATE_ON_SEND_SUCCESS_RESULT);
                                    });
                                  });
                                } else {
                                  describe('notification box not initialized', () => {
                                    it('should not have sent the notification but also not deleted the notification', async () => {
                                      let notificationBoxExists = await nb.document.exists();
                                      expect(notificationBoxExists).toBe(true);

                                      const result = await nbn.sendNotification();

                                      expect(result.tryRun).toBe(false);
                                      expect(result.success).toBe(false);
                                      expect(result.deletedNotification).toBe(false);

                                      // check still does not exist
                                      notificationBoxExists = await nb.document.exists();
                                      expect(notificationBoxExists).toBe(true);
                                    });
                                  });
                                }
                              });
                            } else {
                              describe('notification box does not exist', () => {
                                it('should not have sent and should have deleted the notification', async () => {
                                  let notificationBoxExists = await nb.document.exists();
                                  expect(notificationBoxExists).toBe(false);

                                  const result = await nbn.sendNotification();

                                  expect(result.tryRun).toBe(false);
                                  expect(result.success).toBe(true);
                                  expect(result.deletedNotification).toBe(true);

                                  // check the send callback for this type was not called
                                  expect(result.onSendAttemptedResult).toBeUndefined();

                                  // check still does not exist
                                  notificationBoxExists = await nb.document.exists();
                                  expect(notificationBoxExists).toBe(false);
                                });
                              });
                            }
                          });
                        });
                      });

                      describe('INIT_BOX_AND_SEND', () => {
                        initNotification(NotificationSendType.INIT_BOX_AND_SEND);

                        demoNotificationContext({ f, doc: () => notificationDocument }, (nbn) => {
                          describe('send', () => {
                            if (initialNotificationBoxExists) {
                              describe('notification box exists', () => {
                                if (initialNotificationBoxInitialized) {
                                  describe('NotificationBox is flagged initialized', () => {
                                    demoNotificationBoxContext({ f, for: p, initIfNeeded: true }, () => {
                                      it('should have sent the notification', async () => {
                                        const notificationBox = await assertSnapshotData(nb.document);
                                        expect(notificationBox.s).toBeUndefined(); // initialized

                                        const result = await nbn.sendNotification();

                                        expect(result.tryRun).toBe(true);
                                        expect(result.success).toBe(true);
                                        expect(result.deletedNotification).toBe(false);

                                        // no email recipients for the notification
                                        expect(result.sendEmailsResult).toBeUndefined();

                                        // check update
                                        const notification = await assertSnapshotData(nbn.document);
                                        expect(notification.d).toBe(true); // complete and marked for deletion
                                      });
                                    });
                                  });
                                } else {
                                  describe('NotificationBox is not flagged as initialized', () => {
                                    demoNotificationBoxContext({ f, for: p, createIfNeeded: true }, () => {
                                      it('should not have sent the notification since the box is not initialized', async () => {
                                        let notificationBox = await assertSnapshotData(nb.document);
                                        expect(notificationBox.s).toBe(true); // needs to be sync'd

                                        const result = await nbn.sendNotification();

                                        expect(result.tryRun).toBe(false);
                                        expect(result.success).toBe(false);
                                        expect(result.deletedNotification).toBe(false);
                                        expect(result.sendEmailsResult).toBeUndefined();

                                        // check not sent
                                        const notification = await assertSnapshotData(nbn.document);
                                        expect(notification.d).toBe(false);

                                        notificationBox = await assertSnapshotData(nb.document);
                                        expect(notificationBox.s).toBe(true); // still needs to be sync'd
                                      });
                                    });
                                  });
                                }
                              });
                            } else {
                              describe('notification box does not exist', () => {
                                it('should have created the NotificationBox', async () => {
                                  let notificationBoxExists = await nb.document.exists();
                                  expect(notificationBoxExists).toBe(initialNotificationBoxExists);

                                  const result = await nbn.sendNotification();

                                  expect(result.tryRun).toBe(false);
                                  expect(result.success).toBe(false);
                                  expect(result.deletedNotification).toBe(false);
                                  expect(result.createdBox).toBe(true);

                                  // check exists
                                  notificationBoxExists = await nb.document.exists();
                                  expect(notificationBoxExists).toBe(true);

                                  const notificationBox = await assertSnapshotData(nb.document);
                                  expect(notificationBox.s).toBe(true); // needs to be sync'd
                                });

                                it('should not have sent the notification since the box is not initialized', async () => {
                                  const result = await nbn.sendNotification();

                                  expect(result.tryRun).toBe(false);
                                  expect(result.success).toBe(false);
                                  expect(result.deletedNotification).toBe(false);
                                  expect(result.sendEmailsResult).toBeUndefined();

                                  // check update
                                  const notification = await assertSnapshotData(nbn.document);
                                  expect(notification.d).toBe(false);
                                });
                              });
                            }
                          });
                        });
                      });

                      describe('SEND_WITHOUT_CREATING_BOX', () => {
                        initNotification(NotificationSendType.SEND_WITHOUT_CREATING_BOX);

                        demoNotificationContext({ f, doc: () => notificationDocument }, (nbn) => {
                          describe('send', () => {
                            if (initialNotificationBoxExists) {
                              describe('notification box exists', () => {
                                if (initialNotificationBoxInitialized) {
                                  it('should have sent the notification', async () => {
                                    let notificationBoxExists = await nb.document.exists();
                                    expect(notificationBoxExists).toBe(initialNotificationBoxExists);

                                    const result = await nbn.sendNotification();

                                    expect(result.tryRun).toBe(true);
                                    expect(result.success).toBe(true);
                                    expect(result.deletedNotification).toBe(false);

                                    // check still does not exist
                                    notificationBoxExists = await nb.document.exists();
                                    expect(notificationBoxExists).toBe(initialNotificationBoxExists);
                                  });
                                } else {
                                  it('should not send the notification until the notification box is initialized', async () => {
                                    let notificationBoxExists = await nb.document.exists();
                                    expect(notificationBoxExists).toBe(initialNotificationBoxExists);

                                    const result = await nbn.sendNotification();

                                    expect(result.tryRun).toBe(false);
                                    expect(result.success).toBe(false);
                                    expect(result.deletedNotification).toBe(false);

                                    // check still does not exist
                                    notificationBoxExists = await nb.document.exists();
                                    expect(notificationBoxExists).toBe(initialNotificationBoxExists);
                                  });
                                }
                              });
                            } else {
                              describe('notification box does not exist', () => {
                                it('should have sent without creating the NotificationBox', async () => {
                                  let notificationBoxExists = await nb.document.exists();
                                  expect(notificationBoxExists).toBe(initialNotificationBoxExists);

                                  const result = await nbn.sendNotification();

                                  expect(result.tryRun).toBe(true);
                                  expect(result.success).toBe(true);
                                  expect(result.deletedNotification).toBe(false);

                                  // check still does not exist
                                  notificationBoxExists = await nb.document.exists();
                                  expect(notificationBoxExists).toBe(initialNotificationBoxExists);
                                });
                              });
                            }
                          });
                        });
                      });
                    });

                    describe('multiple notifications', () => {
                      initNotification(NotificationSendType.INIT_BOX_AND_SEND);
                      initNotification(NotificationSendType.INIT_BOX_AND_SEND);
                      initNotification(NotificationSendType.INIT_BOX_AND_SEND);

                      demoNotificationBoxContext({ f, for: p, initIfNeeded: true }, () => {
                        it('should queue up multiple notifications', async () => {
                          const result = await nb.loadAllNotificationsForNotificationBox();
                          expect(result.length).toBe(3);
                        });
                      });
                    });

                    describe('Notifications partially sent (email success)', () => {
                      initNotification(NotificationSendType.INIT_BOX_AND_SEND);
                      demoNotificationContext({ f, doc: () => notificationDocument }, (nbn) => {
                        demoNotificationBoxContext({ f, for: p, initIfNeeded: true }, () => {
                          beforeEach(async () => {
                            await nbn.sendNotification();
                          });

                          describe('attempting to send too early', () => {
                            beforeEach(async () => {
                              // mark as not done and queued
                              await nbn.document.update({
                                d: false,
                                ts: NotificationSendState.QUEUED,
                                sat: addMinutes(new Date(), 1) // cannot send for another minute
                              });
                            });

                            it('should not attempt to be sent via send all', async () => {
                              const result = await nbn.sendAllQueuedNotifications();
                              expect(result.notificationsVisited).toBe(0);
                            });

                            it('should not attempt to send again (send throttling)', async () => {
                              const result = await nbn.sendNotification();

                              expect(result.sendEmailsResult).toBeUndefined(); // not attempted
                              expect(result.tryRun).toBe(false);
                              expect(result.success).toBe(false);
                            });
                          });

                          describe('texts not sent', () => {
                            beforeEach(async () => {
                              // mark as not done and queued
                              await nbn.document.update({ sat: new Date(), d: false, ts: NotificationSendState.QUEUED });
                            });

                            it('should attempt to send the text notifications again', async () => {
                              const result = await nbn.sendNotification();

                              expect(result.sendEmailsResult).toBeUndefined(); // not attempted
                              expect(result.tryRun).toBe(true);
                              expect(result.success).toBe(true);
                            });
                          });
                        });
                      });
                    });

                    describe('Notification Sent', () => {
                      initNotification(NotificationSendType.INIT_BOX_AND_SEND);
                      demoNotificationContext({ f, doc: () => notificationDocument }, (nbn) => {
                        demoNotificationBoxContext({ f, for: p, initIfNeeded: true }, () => {
                          describe('cleanupSentNotificationsFactory()', () => {
                            it('should not clean up the unsent notification', async () => {
                              let allExistingNotifications = await nb.loadAllNotificationsForNotificationBox();
                              expect(allExistingNotifications.length).toBe(1);

                              await nbn.cleanupAllSentNotifications();

                              allExistingNotifications = await nb.loadAllNotificationsForNotificationBox();
                              expect(allExistingNotifications.length).toBe(1);
                            });

                            describe('notification sent/done', () => {
                              beforeEach(async () => {
                                // mark as sent/done
                                await nbn.document.update({ d: true });
                              });

                              it('should clean up the sent notification', async () => {
                                let allExistingNotifications = await nb.loadAllNotificationsForNotificationBox();
                                expect(allExistingNotifications.length).toBe(1);

                                let allExistingNotificationWeeks = await nb.loadAllNotificationWeeksForNotificationBox();
                                expect(allExistingNotificationWeeks.length).toBe(0);

                                const result = await nbn.cleanupAllSentNotifications();
                                expect(result.notificationBoxesUpdatesCount).toBe(1);
                                expect(result.notificationsDeleted).toBe(1);
                                expect(result.notificationWeeksCreated).toBe(1);
                                expect(result.notificationWeeksUpdated).toBe(0);

                                allExistingNotifications = await nb.loadAllNotificationsForNotificationBox();
                                expect(allExistingNotifications.length).toBe(0);

                                allExistingNotificationWeeks = await nb.loadAllNotificationWeeksForNotificationBox();
                                expect(allExistingNotificationWeeks.length).toBe(1);
                              });
                            });
                          });
                        });
                      });
                    });
                  });
                });
              });
            }

            describe('notification box exists', () => {
              describe('is initialized', () => {
                describeNotificationCreateAndSendTestsWithNotificationBox(true, true);
              });

              describe('is not initialized', () => {
                describeNotificationCreateAndSendTestsWithNotificationBox(true, false);
              });
            });

            describe('notification box does not exist', () => {
              describeNotificationCreateAndSendTestsWithNotificationBox(false, false);
            });
          });

          describe('forced delivery methods', () => {
            demoAuthorizedUserContext({ f, addContactInfo: true }, (u3) => {
              demoProfileContext({ f, u: u3 }, (p3) => {
                demoNotificationUserContext({ f, u: u3, init: true }, (nu3) => {
                  demoCalendarContext({ f, profile: p3, createTestCalendarEvent: true }, (cal) => {
                    demoNotificationBoxContext({ f, for: p3, createIfNeeded: true, initIfNeeded: true }, (nb3) => {
                      let notificationDocument: NotificationDocument;

                      beforeEach(async () => {
                        await nu3.updateNotificationUser({ gc: { configs: [{ type: CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE, se: false }] } });

                        const calendar = await assertSnapshotData(cal.document);
                        const eventId = calendar.e?.[0]?.id as string;
                        expect(eventId).toBeDefined();

                        const template: CreateNotificationTemplate = { ...calendarEventInviteNotificationTemplate({ profileDocument: p3.document, eventId }), st: NotificationSendType.SEND_IF_BOX_EXISTS };
                        const result = await createNotificationDocument({ template, accessor: f.demoFirestoreCollections.notificationCollectionFactory(nb3.document).documentAccessor() });
                        notificationDocument = result.notificationDocument;
                      });

                      demoNotificationContext({ f, doc: () => notificationDocument }, (nbn) => {
                        it('should email the calendar invite even though the user turned the type off', async () => {
                          const result = await nbn.sendNotification();

                          expect(result.success).toBe(true);
                          expect(result.sendEmailsResult?.success.length).toBe(1);
                        });
                      });
                    });
                  });
                });
              });
            });
          });

          describe('Notification Logged Event', () => {
            demoNotificationBoxContext({ f, for: p, createIfNeeded: true, initIfNeeded: true }, (nb) => {
              const exampleData = { workerId: 'w_001', delta: 1 };

              async function createLoggedEventNotification(at?: Date) {
                const baseTemplate = exampleNotificationTemplate({
                  profileDocument: p.document
                });

                const template: CreateNotificationTemplate = {
                  ...baseTemplate,
                  st: NotificationSendType.LOGGED_EVENT,
                  sat: at,
                  n: {
                    ...baseTemplate.n,
                    d: exampleData
                  }
                };

                const result = await createNotificationDocument({
                  template,
                  accessor: f.demoFirestoreCollections.notificationCollectionFactory(nb.document).documentAccessor()
                });

                return result.notificationDocument;
              }

              async function loadAllLoggedEventDays() {
                const dayCollection = f.demoFirestoreCollections.notificationLoggedEventDayCollectionFactory(nb.document);
                const dayDocs = await dayCollection.queryDocument().getDocs();
                return dayDocs;
              }

              async function loadAllLoggedEventItemsForDay(dayId: string) {
                const dayCollection = f.demoFirestoreCollections.notificationLoggedEventDayCollectionFactory(nb.document);
                const dayDocument = dayCollection.documentAccessor().loadDocumentForId(dayId);
                const pagedItems = f.demoFirestoreCollections.notificationLoggedEventDayPagedItemsCollectionFactory(dayDocument);
                return pagedItems.loadAllItems();
              }

              describe('createNotificationDocument()', () => {
                it('should persist the document with d=true and NO_TRY channel states', async () => {
                  const document = await createLoggedEventNotification();
                  const data = await assertSnapshotData(document);

                  expect(data.st).toBe(NotificationSendType.LOGGED_EVENT);
                  expect(data.d).toBe(true);
                  expect(data.ts).toBe(NotificationSendState.NO_TRY);
                  expect(data.es).toBe(NotificationSendState.NO_TRY);
                  expect(data.ps).toBe(NotificationSendState.NO_TRY);
                  expect(data.ns).toBe(NotificationSendState.NO_TRY);
                  expect(data.r).toEqual([]);
                });
              });

              describe('sendQueuedNotifications()', () => {
                it('should not visit logged event notifications', async () => {
                  await createLoggedEventNotification();

                  const sendQueuedNotifications = await f.notificationServerActions.sendQueuedNotifications({});
                  const result = await sendQueuedNotifications();

                  // logged events have d=true at creation, so the past-send-at-time query (which filters d==false) skips them entirely.
                  expect(result.notificationsVisited).toBe(0);
                  expect(result.notificationTasksVisited).toBe(0);
                });
              });

              describe('sendNotificationFactory() defensive short-circuit', () => {
                it('should return early without dispatching when invoked directly on a logged-event document', async () => {
                  const document = await createLoggedEventNotification();

                  const sendNotification = await f.notificationServerActions.sendNotification({ key: document.key });
                  const result = await sendNotification(document);

                  expect(result.isLoggedEvent).toBe(true);
                  expect(result.success).toBe(true);
                  expect(result.tryRun).toBe(false);
                  expect(result.createdBox).toBe(false);
                  expect(result.deletedNotification).toBe(false);
                  expect(result.notificationMarkedDone).toBe(true);
                  expect(result.sendEmailsResult).toBeUndefined();
                  expect(result.sendTextsResult).toBeUndefined();
                  expect(result.sendNotificationSummaryResult).toBeUndefined();

                  // confirm the doc was not mutated
                  const data = await assertSnapshotData(document);
                  expect(data.d).toBe(true);
                  expect(data.a).toBe(0);
                });
              });

              describe('cleanupSentNotificationsFactory()', () => {
                it('should archive logged events to NotificationLoggedEventDay and delete the source notifications', async () => {
                  const document = await createLoggedEventNotification();
                  const sourceData = await assertSnapshotData(document);
                  const dayId = notificationLoggedEventDayId(sourceData.sat);

                  const cleanupSentNotifications = await f.notificationServerActions.cleanupSentNotifications({});
                  const result = await cleanupSentNotifications();

                  expect(result.notificationLoggedEventsCleanedUp).toBe(1);
                  expect(result.notificationsDeleted).toBe(1);
                  // logged events do not contribute to NotificationWeek archives
                  expect(result.notificationWeeksCreated).toBe(0);
                  expect(result.notificationWeeksUpdated).toBe(0);

                  // source notification was deleted
                  const allRemaining = await nb.loadAllNotificationsForNotificationBox();
                  expect(allRemaining.length).toBe(0);

                  // day wrapper exists
                  const days = await loadAllLoggedEventDays();
                  expect(days.length).toBe(1);
                  expect(days[0].id).toBe(dayId);

                  // archived item is in the paged subcollection
                  const items = await loadAllLoggedEventItemsForDay(dayId);
                  expect(items.length).toBe(1);
                  expect(items[0].t).toBe(sourceData.n.t);
                });

                it('should append to an existing day on a second cleanup pass', async () => {
                  await createLoggedEventNotification();

                  const cleanupSentNotifications = await f.notificationServerActions.cleanupSentNotifications({});
                  await cleanupSentNotifications();

                  // second logged event same day
                  await createLoggedEventNotification();
                  const result = await cleanupSentNotifications();

                  expect(result.notificationLoggedEventsCleanedUp).toBe(1);

                  const days = await loadAllLoggedEventDays();
                  expect(days.length).toBe(1);

                  const items = await loadAllLoggedEventItemsForDay(days[0].id);
                  expect(items.length).toBe(2);
                });
              });

              describe('cleanupOldNotificationLoggedEventDaysFactory()', () => {
                it('should delete day documents older than the retention cutoff', async () => {
                  const oldDate = new Date();
                  oldDate.setUTCDate(oldDate.getUTCDate() - 100);
                  await createLoggedEventNotification(oldDate);

                  const cleanupSentNotifications = await f.notificationServerActions.cleanupSentNotifications({});
                  await cleanupSentNotifications();

                  let days = await loadAllLoggedEventDays();
                  expect(days.length).toBe(1);
                  const oldDayId = days[0].id;

                  const cleanupOldDays = await f.notificationServerActions.cleanupOldNotificationLoggedEventDays({ retentionDays: 30 });
                  const result = await cleanupOldDays();

                  expect(result.daysDeleted).toBe(1);
                  expect(result.pagesDeleted).toBeGreaterThanOrEqual(1);

                  days = await loadAllLoggedEventDays();
                  expect(days.length).toBe(0);

                  // The day's paged items should also be gone
                  const items = await loadAllLoggedEventItemsForDay(oldDayId);
                  expect(items.length).toBe(0);
                });
              });
            });
          });
        });
      });
    });
  });
});
