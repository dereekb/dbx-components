import { describeCallableRequestTest } from '@dereekb/firebase-server/test';
import { demoApiFunctionContextFactory, demoAuthorizedUserContext, demoGuestbookContext, demoGuestbookEntryContext, demoNotificationBoxContext, demoNotificationContext, demoNotificationSummaryContext, demoNotificationUserContext, demoProfileContext } from '../../../test/fixture';
import { demoCallModel } from '../model/crud.functions';
import {
  type DocumentDataWithIdAndKey,
  type Notification,
  type NotificationBox,
  type NotificationBoxRecipient,
  NotificationBoxRecipientFlag,
  type NotificationBoxRecipientTemplateConfigArrayEntryParam,
  NotificationDeliveryMethod,
  NotificationRecipientSendFlag,
  NotificationSendState,
  NotificationSendType,
  type UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams,
  firestoreDummyKey,
  firestoreModelKey,
  notificationTemplateTypeInfoDeliveryMethods,
  twoWayFlatFirestoreModelKey
} from '@dereekb/firebase';
import {
  CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE,
  CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE_INFO,
  DEMO_API_NOTIFICATION_SUMMARY_ID_FOR_UID,
  EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
  GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
  GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE_INFO,
  profileIdentity
} from 'demo-firebase';
import { expandNotificationRecipients } from '@dereekb/firebase-server/model';
import { assertSnapshotData, assertSnapshotDataWithKey } from '@dereekb/firebase-server';

/**
 * The delivery methods of an SMS-ready template type (one that lists TEXT), passed as `templateTypeDeliveryMethods` by the direct
 * expansion cases where the template type is incidental to what they test.
 */
const SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS = [NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.TEXT, NotificationDeliveryMethod.NOTIFICATION_SUMMARY];

/**
 * The delivery methods of a template type that is not SMS-ready (the default delivery methods).
 */
const NOT_SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS = [NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.NOTIFICATION_SUMMARY];

demoApiFunctionContextFactory((f) => {
  describeCallableRequestTest('notification.util', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
    demoAuthorizedUserContext({ f, addContactInfo: true }, (u) => {
      demoProfileContext({ f, u }, (p) => {
        describe('expandNotificationRecipients()', () => {
          let baseNotification: Notification;

          beforeEach(async () => {
            baseNotification = {
              cat: new Date(),
              st: NotificationSendType.INIT_BOX_AND_SEND,
              n: {
                id: '0',
                cat: new Date(),
                t: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE
              },
              r: [],
              rf: NotificationRecipientSendFlag.NORMAL,
              sat: new Date(),
              a: 0,
              d: false,
              tsr: [],
              esr: [],
              tpr: [],
              ts: NotificationSendState.QUEUED,
              es: NotificationSendState.QUEUED,
              ps: NotificationSendState.QUEUED,
              ns: NotificationSendState.QUEUED
            };
          });

          describe('with NotificationBox', () => {
            const baseNotificationBox: NotificationBox = {
              cat: new Date(),
              m: firestoreDummyKey(),
              o: firestoreDummyKey(),
              r: [],
              w: 0
            };

            describe('notification summaries', () => {
              it('should not expand notification summaries for recipients with uids if notificationSummaryKeyForUid is not defined', async () => {
                const uid = 'a';
                const notificationSummaryId = twoWayFlatFirestoreModelKey(firestoreDummyKey());

                const notification: Notification = {
                  ...baseNotification
                };

                const r: NotificationBoxRecipient[] = [
                  {
                    uid,
                    i: 0,
                    c: {}
                  },
                  {
                    s: notificationSummaryId,
                    i: 0,
                    c: {}
                  }
                ];

                const notificationBox: DocumentDataWithIdAndKey<NotificationBox> = {
                  ...baseNotificationBox,
                  r,
                  id: firestoreDummyKey(),
                  key: firestoreDummyKey()
                };

                const result = await expandNotificationRecipients({
                  notification,
                  notificationBox,
                  authService: f.authService,
                  notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor(),
                  notificationSummaryIdForUid: undefined
                });

                expect(result.notificationSummaries).toHaveLength(1);
                expect(result.notificationSummaries[0].boxRecipient).toBeDefined();
                expect(result.notificationSummaries[0].notificationSummaryId).toBe(notificationSummaryId);
              });

              it('should expand notification summaries for recipients with uids if notificationSummaryKeyForUid is defined', async () => {
                const uid = 'a';
                const notificationSummaryId = twoWayFlatFirestoreModelKey(firestoreDummyKey());

                const notification: Notification = {
                  ...baseNotification
                };

                const r: NotificationBoxRecipient[] = [
                  {
                    uid,
                    i: 0,
                    c: {}
                  },
                  {
                    s: notificationSummaryId,
                    i: 0,
                    c: {}
                  }
                ];

                const notificationBox: DocumentDataWithIdAndKey<NotificationBox> = {
                  ...baseNotificationBox,
                  r,
                  id: firestoreDummyKey(),
                  key: firestoreDummyKey()
                };

                const result = await expandNotificationRecipients({
                  notification,
                  notificationBox,
                  authService: f.authService,
                  notificationSummaryIdForUid: (x) => twoWayFlatFirestoreModelKey(firestoreModelKey(profileIdentity, x)),
                  notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor()
                });

                expect(result.notificationSummaries).toHaveLength(2);

                const uidSummary = result.notificationSummaries[0];
                const summaryIdSummary = result.notificationSummaries[1];

                expect(uidSummary.boxRecipient).toBeDefined();
                expect(uidSummary.notificationSummaryId).toBe(DEMO_API_NOTIFICATION_SUMMARY_ID_FOR_UID(uid));

                expect(summaryIdSummary.boxRecipient).toBeDefined();
                expect(summaryIdSummary.notificationSummaryId).toBe(notificationSummaryId);
              });
            });

            describe('box recipient config', () => {
              it('should still email and summarize a box recipient whose config only disables texts', async () => {
                const r: NotificationBoxRecipient[] = [
                  {
                    uid: u.uid,
                    i: 0,
                    c: {
                      [EXAMPLE_NOTIFICATION_TEMPLATE_TYPE]: { st: false }
                    }
                  }
                ];

                const notificationBox: DocumentDataWithIdAndKey<NotificationBox> = {
                  ...baseNotificationBox,
                  r,
                  id: firestoreDummyKey(),
                  key: firestoreDummyKey()
                };

                const result = await expandNotificationRecipients({
                  notification: baseNotification,
                  notificationBox,
                  authService: f.authService,
                  notificationSummaryIdForUid: f.notificationSendService.notificationSummaryIdForUidFunction,
                  notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor()
                });

                expect(result.emails).toHaveLength(1);
                expect(result.texts).toHaveLength(0);
                expect(result.notificationSummaries).toHaveLength(1);
              });
            });
          });

          describe('forced delivery methods', () => {
            demoNotificationUserContext({ f, u, init: true }, (nu) => {
              async function expandCalendarInviteForBoxRecipient(boxRecipient: Omit<NotificationBoxRecipient, 'uid' | 'i'> = {}) {
                const notification: Notification = {
                  ...baseNotification,
                  n: { ...baseNotification.n, t: CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE }
                };

                const notificationBox: DocumentDataWithIdAndKey<NotificationBox> = {
                  cat: new Date(),
                  m: firestoreDummyKey(),
                  o: firestoreDummyKey(),
                  r: [{ ...boxRecipient, uid: u.uid, i: 0 }],
                  w: 0,
                  id: firestoreDummyKey(),
                  key: firestoreDummyKey()
                };

                return expandNotificationRecipients({
                  notification,
                  notificationBox,
                  authService: f.authService,
                  notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor(),
                  forcedDeliveryMethods: CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE_INFO.forcedDeliveryMethods,
                  templateTypeDeliveryMethods: notificationTemplateTypeInfoDeliveryMethods(CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE_INFO)
                });
              }

              it('should never text, even when the user opts in to texts for the type in gc', async () => {
                await nu.updateNotificationUser({ gc: { t: '+12025550197', configs: [{ type: CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE, st: true }] } });

                const result = await expandCalendarInviteForBoxRecipient();
                expect(result.emails).toHaveLength(1);
                expect(result.texts).toHaveLength(0);
              });

              it('should still email when the user turned the type off in gc', async () => {
                await nu.updateNotificationUser({ gc: { configs: [{ type: CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE, se: false }] } });

                const result = await expandCalendarInviteForBoxRecipient();
                expect(result.emails).toHaveLength(1);
              });

              it('should still email when the box entry turned the type off', async () => {
                const result = await expandCalendarInviteForBoxRecipient({ c: { [CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE]: { se: false } } });
                expect(result.emails).toHaveLength(1);
              });

              it('should not email when email is turned off account-wide (gc.dm)', async () => {
                await nu.updateNotificationUser({ gc: { dm: [NotificationDeliveryMethod.EMAIL] } });

                const result = await expandCalendarInviteForBoxRecipient();
                expect(result.emails).toHaveLength(0);
              });

              it('should not email when the user opted out of the profile box', async () => {
                const result = await expandCalendarInviteForBoxRecipient({ f: NotificationBoxRecipientFlag.OPT_OUT });
                expect(result.emails).toHaveLength(0);
              });
            });
          });

          describe('NotificationUser contact overrides', () => {
            demoNotificationUserContext({ f, u, init: true }, (nu) => {
              const overrideEmail = 'override@example.com';
              const overridePhone = '+12025550199';

              async function expandListedRecipient(templateTypeDeliveryMethods: NotificationDeliveryMethod[] = SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS) {
                const notification: Notification = {
                  ...baseNotification,
                  r: [{ uid: u.uid, se: true, st: true }]
                };

                return expandNotificationRecipients({
                  notification,
                  authService: f.authService,
                  notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor(),
                  templateTypeDeliveryMethods // as an SMS-ready type, unless given
                });
              }

              describe('template type that is not SMS-ready', () => {
                it('should not text a uid recipient that opted in to texts in gc', async () => {
                  await nu.updateNotificationUser({ gc: { t: overridePhone, configs: [{ type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE, st: true }] } });

                  const result = await expandListedRecipient(NOT_SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS);
                  expect(result.emails).toHaveLength(1);
                  expect(result.texts).toHaveLength(0);
                });

                it('should not text a listed recipient without a uid that sets st', async () => {
                  const notification: Notification = { ...baseNotification, r: [{ t: overridePhone, st: true }] };

                  const result = await expandNotificationRecipients({
                    notification,
                    authService: f.authService,
                    notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor(),
                    templateTypeDeliveryMethods: NOT_SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS
                  });

                  expect(result.texts).toHaveLength(0);
                });

                it('should not text a box entry without a uid that sets st', async () => {
                  const notificationBox: DocumentDataWithIdAndKey<NotificationBox> = {
                    cat: new Date(),
                    m: firestoreDummyKey(),
                    o: firestoreDummyKey(),
                    r: [{ i: 0, t: overridePhone, c: { [EXAMPLE_NOTIFICATION_TEMPLATE_TYPE]: { st: true } } }],
                    w: 0,
                    id: firestoreDummyKey(),
                    key: firestoreDummyKey()
                  };

                  const notification: Notification = { ...baseNotification, r: [] };
                  const args = { notification, notificationBox, authService: f.authService, notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor() };

                  const notSmsReadyResult = await expandNotificationRecipients({ ...args, templateTypeDeliveryMethods: NOT_SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS });
                  expect(notSmsReadyResult.texts).toHaveLength(0);

                  const smsReadyResult = await expandNotificationRecipients({ ...args, templateTypeDeliveryMethods: SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS });
                  expect(smsReadyResult.texts).toHaveLength(1);
                });
              });

              it('should send a single email and text to the default config overrides', async () => {
                await nu.updateNotificationUser({ dc: { e: overrideEmail, t: overridePhone } });

                const result = await expandListedRecipient();

                expect(result.emails).toHaveLength(1);
                expect(result.emails[0].emailAddress).toBe(overrideEmail);
                expect(result.texts).toHaveLength(1);
                expect(result.texts[0].phoneNumber).toBe(overridePhone);
              });

              it('should send a single email and text to the global config overrides', async () => {
                await nu.updateNotificationUser({ dc: { e: 'dc@example.com', t: '+12025550100' }, gc: { e: overrideEmail, t: overridePhone } });

                const result = await expandListedRecipient();

                expect(result.emails).toHaveLength(1);
                expect(result.emails[0].emailAddress).toBe(overrideEmail);
                expect(result.texts).toHaveLength(1);
                expect(result.texts[0].phoneNumber).toBe(overridePhone);
              });

              it('should not text the auth phone number', async () => {
                const authDetails = await f.authService.userContext(u.uid).loadDetails();
                expect(authDetails.phoneNumber).toBeDefined();

                const result = await expandListedRecipient();
                expect(result.texts).toHaveLength(0);
              });

              describe('stopped texting number', () => {
                beforeEach(async () => {
                  await nu.updateNotificationUser({ gc: { t: overridePhone } });
                  await nu.document.arrayUpdate({ union: { tso: [overridePhone] } });
                });

                it('should not text a number that replied STOP', async () => {
                  const result = await expandListedRecipient();

                  expect(result.emails).toHaveLength(1);
                  expect(result.texts).toHaveLength(0);
                });

                it('should not text a non-uid recipient that shares the stopped number', async () => {
                  const notification: Notification = {
                    ...baseNotification,
                    r: [
                      { uid: u.uid, st: true },
                      { t: overridePhone, st: true }
                    ]
                  };

                  const result = await expandNotificationRecipients({
                    notification,
                    authService: f.authService,
                    notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor(),
                    templateTypeDeliveryMethods: SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS // as an SMS-ready type
                  });

                  expect(result.texts).toHaveLength(0);
                });

                it('should still text a different number', async () => {
                  const otherPhone = '+12025550198';
                  await nu.updateNotificationUser({ gc: { t: otherPhone } });

                  const result = await expandListedRecipient();

                  expect(result.texts).toHaveLength(1);
                  expect(result.texts[0].phoneNumber).toBe(otherPhone);
                });
              });
            });
          });

          describe('expanded entry uid', () => {
            demoNotificationUserContext({ f, u, init: true }, (nu) => {
              const textingPhone = '+12025550188';

              beforeEach(async () => {
                await nu.updateNotificationUser({ gc: { t: textingPhone } });
              });

              async function expandWith(input: { readonly r?: Notification['r']; readonly boxRecipients?: NotificationBoxRecipient[] }) {
                const notification: Notification = { ...baseNotification, r: input.r ?? [] };
                const notificationBox: DocumentDataWithIdAndKey<NotificationBox> | undefined = input.boxRecipients
                  ? {
                      cat: new Date(),
                      m: firestoreDummyKey(),
                      o: firestoreDummyKey(),
                      r: input.boxRecipients,
                      w: 0,
                      id: firestoreDummyKey(),
                      key: firestoreDummyKey()
                    }
                  : undefined;

                return expandNotificationRecipients({
                  notification,
                  notificationBox,
                  authService: f.authService,
                  notificationSummaryIdForUid: f.notificationSendService.notificationSummaryIdForUidFunction,
                  notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor(),
                  templateTypeDeliveryMethods: SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS // as an SMS-ready type
                });
              }

              it('should set the uid on the email, text and notification summary entries of a box recipient', async () => {
                const result = await expandWith({ boxRecipients: [{ uid: u.uid, i: 0, c: { [EXAMPLE_NOTIFICATION_TEMPLATE_TYPE]: { se: true, st: true, sn: true } } }] });

                expect(result.emails).toHaveLength(1);
                expect(result.emails[0].uid).toBe(u.uid);
                expect(result.texts).toHaveLength(1);
                expect(result.texts[0].uid).toBe(u.uid);
                expect(result.notificationSummaries).toHaveLength(1);
                expect(result.notificationSummaries[0].uid).toBe(u.uid);
              });

              it('should set the uid on the email, text and notification summary entries of a listed recipient', async () => {
                const result = await expandWith({ r: [{ uid: u.uid, se: true, st: true, sn: true }] });

                expect(result.emails).toHaveLength(1);
                expect(result.emails[0].uid).toBe(u.uid);
                expect(result.texts).toHaveLength(1);
                expect(result.texts[0].uid).toBe(u.uid);
                expect(result.notificationSummaries).toHaveLength(1);
                expect(result.notificationSummaries[0].uid).toBe(u.uid);
              });

              it('should not set a uid on the entries of a contact-only listed recipient', async () => {
                const notificationSummaryId = twoWayFlatFirestoreModelKey(firestoreDummyKey());
                const result = await expandWith({ r: [{ e: 'contact-only@example.com', t: '+12025550177', s: notificationSummaryId, se: true, st: true, sn: true }] });

                expect(result.emails).toHaveLength(1);
                expect(result.emails[0].uid).toBeUndefined();
                expect(result.texts).toHaveLength(1);
                expect(result.texts[0].uid).toBeUndefined();
                expect(result.notificationSummaries).toHaveLength(1);
                expect(result.notificationSummaries[0].uid).toBeUndefined();
              });
            });
          });

          describe('scenarios', () => {
            describe('Example Notification', () => {
              demoNotificationBoxContext({ f, for: p, createIfNeeded: true, initIfNeeded: true }, (nb_p) => {
                describe('Expedite Send', () => {
                  it('should send immediately if expediteSend is true', async () => {
                    let notifications = await nb_p.loadAllNotificationsForNotificationBox();
                    expect(notifications).toHaveLength(0);

                    const createInstance = await f.profileServerActions.createTestNotification({ expediteSend: true });
                    await createInstance(p.document);

                    notifications = await nb_p.loadAllNotificationsForNotificationBox();
                    expect(notifications).toHaveLength(1);

                    const notification = notifications[0];
                    expect(notification.data?.ns).toBe(NotificationSendState.SENT);
                  });
                });

                describe('Notification Message Send Test', () => {
                  beforeEach(async () => {
                    const createInstance = await f.profileServerActions.createTestNotification({});
                    await createInstance(p.document);
                  });

                  demoNotificationContext(
                    {
                      f,
                      doc: async () => {
                        const notifications = await nb_p.loadAllNotificationsForNotificationBox();
                        return notifications[0].document;
                      }
                    },
                    (nbn) => {
                      it('should send a notifications', async () => {
                        const notifications = await nb_p.loadAllNotificationsForNotificationBox();
                        expect(notifications).toHaveLength(1);

                        const notification = notifications[0];
                        expect(notification.data?.ps).toBe(NotificationSendState.QUEUED); // show it is queued after test notification was created

                        const result = await nbn.sendNotification({});

                        expect(result.success).toBe(true);
                        expect(result.sendNotificationSummaryResult).toBeDefined();
                        expect(result.sendNotificationSummaryResult?.success).toHaveLength(1);
                      });
                    }
                  );
                });

                describe('Notification Message Dont Send Test', () => {
                  beforeEach(async () => {
                    const createInstance = await f.profileServerActions.createTestNotification({ skipSend: true });
                    await createInstance(p.document);
                  });

                  demoNotificationContext(
                    {
                      f,
                      doc: async () => {
                        const notifications = await nb_p.loadAllNotificationsForNotificationBox();
                        return notifications[0].document;
                      }
                    },
                    (nbn) => {
                      it('should not send any notifications', async () => {
                        const result = await nbn.sendNotification({});
                        expect(result.success).toBe(true);
                        expect(result.sendNotificationSummaryResult).toBeUndefined();
                      });
                    }
                  );
                });
              });
            });

            describe('Guestbook Scenario', () => {
              demoGuestbookContext({ f }, (g) => {
                demoNotificationBoxContext(
                  {
                    f,
                    for: g, // NotificationBox is for the guestbook
                    createIfNeeded: true,
                    initIfNeeded: true
                  },
                  (nb) => {
                    describe('Guestbook Entry', () => {
                      /**
                       * The guestbookEntryLikedNotificationTemplate() adds the recipient of the GuestbookEntry that only recieves notification summaries by default
                       */
                      describe('Guestbook Entry Likes Notifications', () => {
                        demoGuestbookEntryContext({ f, u, g, init: true }, (ge) => {
                          beforeEach(async () => {
                            await nb.deleteAllNotificationsForNotificationBox(); // delete all non-like notifications
                            await ge.like();
                          });

                          describe('notification user exists', () => {
                            demoNotificationUserContext({ f, u, init: true }, (nu) => {
                              demoNotificationSummaryContext({ f, for: p, createIfNeeded: true, initIfNeeded: true }, (ns_p) => {
                                demoNotificationContext(
                                  {
                                    f,
                                    doc: async () => {
                                      const notifications = await nb.loadAllNotificationsForNotificationBox();
                                      return notifications[0].document;
                                    }
                                  },
                                  (nbn) => {
                                    interface LikeNotificationShouldBeSentExpectation {
                                      readonly email: boolean;
                                      readonly text: boolean; // no text provider is configured for demo-api, but will still check expandNotificationRecipients()
                                      /**
                                       * The user's stored config opts in to texts for likes. Likes are not SMS-ready (GBE_L does not list TEXT), so none are sent.
                                       */
                                      readonly storedTextOptIn?: boolean;
                                      readonly notificationSummary: boolean;
                                      readonly checkGlobalConfig?: boolean;
                                      readonly checkDefaultConfig?: boolean;
                                      readonly checkOptOutFromFlag?: boolean;
                                      readonly checkSendExclusionFlag?: boolean;
                                      readonly isAssociatedWithNotificationBox?: boolean;
                                      /**
                                       * Skips checking the user's merged config against the expectation, for cases decided outside the per-type config (such as a disabled delivery method).
                                       */
                                      readonly skipConfigCheck?: boolean;
                                    }

                                    function describeNotificationShouldBeSentToUser(expectation: LikeNotificationShouldBeSentExpectation) {
                                      it('should send the expected notifications to the user', async () => {
                                        // eslint-disable-next-line prefer-const
                                        let [notificationBox, notification] = await Promise.all([assertSnapshotData(nb.document), assertSnapshotData(nbn.document)]);

                                        expect(notification.es).toBe(NotificationSendState.QUEUED);
                                        expect(notification.ts).toBe(NotificationSendState.QUEUED);
                                        expect(notification.ps).toBe(NotificationSendState.QUEUED);
                                        expect(notification.ns).toBe(NotificationSendState.QUEUED);

                                        if (expectation.isAssociatedWithNotificationBox) {
                                          expect(notificationBox.r).toHaveLength(1); // should have the recipient in the box
                                          expect(notification.r).toHaveLength(1); // the person who created the guestbook entry
                                        } else {
                                          expect(notificationBox.r).toHaveLength(0); // no recipients in the box
                                          expect(notification.r).toHaveLength(1); // should have one recipient, the person who created the guestbook entry
                                        }

                                        expect(notification.r[0].uid).toBe(u.uid);
                                        expect(notification.r[0].s).toBeUndefined();

                                        const result = await nbn.sendNotification({});

                                        expect(result.tryRun).toBe(true);

                                        expect(result.sendEmailsResult?.failed.length).toBeFalsy();
                                        expect(result.sendTextsResult?.failed.length).toBeFalsy();
                                        expect(result.sendNotificationSummaryResult?.failed.length).toBeFalsy();

                                        expect(result.sendEmailsResult?.success.length).toBe(expectation.email ? 1 : undefined);
                                        expect(result.sendTextsResult?.ignored.length).toBe(expectation.text ? 1 : undefined); // no text provider is configured for demo-api, so we check ignored
                                        expect(result.sendNotificationSummaryResult?.success.length).toBe(expectation.notificationSummary ? 1 : undefined);

                                        expect(result.success).toBe(true);

                                        if (expectation.notificationSummary) {
                                          const notificationSummary = await assertSnapshotData(ns_p.document);

                                          expect(notificationSummary.lat).toBeDefined();
                                          expect(notificationSummary.lat).toBeBefore(new Date());
                                          expect(notificationSummary.n).toHaveLength(1);
                                        }

                                        notification = await assertSnapshotData(nbn.document);
                                        expect(notification.d).toBe(true);

                                        expect(notification.ts).toBe(NotificationSendState.NO_TRY); // likes are not SMS-ready, so texts are never tried
                                        expect(notification.es).toBe(NotificationSendState.SENT);
                                        // expect(notification.ps).toBe(NotificationSendState.QUEUED);
                                        expect(notification.ns).toBe(NotificationSendState.SENT);
                                      });

                                      describe('expandNotificationRecipients()', () => {
                                        it('should expand the user recipient', async () => {
                                          const [notificationBox, notification] = await Promise.all([assertSnapshotDataWithKey(nb.document), assertSnapshotData(nbn.document)]);

                                          if (expectation.isAssociatedWithNotificationBox) {
                                            expect(notificationBox.r).toHaveLength(1); // should have the recipient in the box
                                            expect(notification.r).toHaveLength(1); // the person who created the guestbook entry
                                          } else {
                                            expect(notificationBox.r).toHaveLength(0); // no recipients in the box
                                            expect(notification.r).toHaveLength(1); // should have one recipient, the person who created the guestbook entry
                                          }

                                          expect(notification.r[0].uid).toBe(u.uid);

                                          const result = await expandNotificationRecipients({
                                            notification,
                                            notificationBox,
                                            authService: f.authService,
                                            notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor(),
                                            notificationSummaryIdForUid: f.notificationSendService.notificationSummaryIdForUidFunction,
                                            onlySendToExplicitlyEnabledRecipients: notification.ois,
                                            onlyTextExplicitlyEnabledRecipients: notification.ots,
                                            templateTypeDeliveryMethods: notificationTemplateTypeInfoDeliveryMethods(GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE_INFO) // likes do not list TEXT
                                          });

                                          expect(result._internal.globalRecipients).toHaveLength(0);
                                          expect(result._internal.explicitRecipients).toHaveLength(1);

                                          if (expectation.isAssociatedWithNotificationBox) {
                                            expect(result._internal.allBoxRecipientConfigs).toHaveLength(1);
                                          } else {
                                            expect(result._internal.allBoxRecipientConfigs).toHaveLength(0);
                                          }

                                          const explicitRecipient = result._internal.explicitRecipients[0];
                                          expect(explicitRecipient.uid).toBeDefined();
                                          expect(explicitRecipient.n).toBeUndefined();
                                          expect(explicitRecipient.s).toBeUndefined();
                                          expect(explicitRecipient.e).toBeUndefined();

                                          if (!expectation.isAssociatedWithNotificationBox) {
                                            expect(Array.from(result._internal.nonNotificationBoxUidRecipientConfigs.keys())).toHaveLength(1);
                                            expect(Array.from(result._internal.notificationUserRecipientConfigs.entries())).toHaveLength(1);
                                          }

                                          const notificationUser = await nu.document.snapshotData();
                                          expect(notificationUser).toBeDefined();

                                          const userNotificationUserRecipientConfig = result._internal.notificationUserRecipientConfigs.get(u.uid);

                                          if (!expectation.isAssociatedWithNotificationBox) {
                                            expect(userNotificationUserRecipientConfig).toBeDefined();
                                          }

                                          if (expectation.checkOptOutFromFlag) {
                                            expect(result._internal.otherNotificationUserUidOptOuts).toContain(u.uid);
                                          } else if (expectation.checkSendExclusionFlag) {
                                            expect(result._internal.otherNotificationUserUidSendExclusions).toContain(u.uid);
                                          } else {
                                            if (!expectation.isAssociatedWithNotificationBox) {
                                              // when not opt-out from all, the user details should be made available
                                              const authUser = result._internal.userDetailsMap.get(u.uid);
                                              expect(authUser).toBeDefined();
                                              expect(authUser?.email).toBeDefined();
                                              expect(authUser?.phoneNumber).toBeDefined();
                                            }
                                          }

                                          if (userNotificationUserRecipientConfig && !expectation.skipConfigCheck) {
                                            const userGlobalConfig = notificationUser?.gc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE];
                                            const userDefaultConfig = notificationUser?.dc.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE];
                                            const userNotificationUserRecipientConfigForTemplateType = userNotificationUserRecipientConfig.c[GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE];

                                            // email is opt-in, so it should appear in the configuration
                                            if (expectation.email) {
                                              if (expectation.checkGlobalConfig) {
                                                expect(userGlobalConfig?.se).toBe(true);
                                              } else if (expectation.checkDefaultConfig) {
                                                expect(userDefaultConfig?.se).toBe(true);
                                              }

                                              expect(userNotificationUserRecipientConfigForTemplateType?.se).toBe(true);
                                            } else {
                                              if (expectation.checkGlobalConfig) {
                                                expect(userGlobalConfig?.se).toBeFalsy();
                                              } else if (expectation.checkDefaultConfig) {
                                                expect(userDefaultConfig?.se).toBeFalsy();
                                              }

                                              expect(userNotificationUserRecipientConfigForTemplateType?.se).toBeFalsy();
                                            }

                                            // text is opt-in, so it should appear in the configuration
                                            if (expectation.text) {
                                              if (expectation.checkGlobalConfig) {
                                                expect(userGlobalConfig?.st).toBe(true);
                                              } else if (expectation.checkDefaultConfig) {
                                                expect(userDefaultConfig?.st).toBe(true);
                                              }

                                              expect(userNotificationUserRecipientConfigForTemplateType?.st).toBe(true);
                                            } else {
                                              // a stored opt-in is kept, but does nothing while the type is not SMS-ready
                                              if (expectation.checkGlobalConfig) {
                                                expect(Boolean(userGlobalConfig?.st)).toBe(expectation.storedTextOptIn === true);
                                              } else if (expectation.checkDefaultConfig) {
                                                expect(Boolean(userDefaultConfig?.st)).toBe(expectation.storedTextOptIn === true);
                                              }

                                              // the merged recipient config carries the stored opt-in too; the template type allowlist is what keeps it from texting
                                              expect(Boolean(userNotificationUserRecipientConfigForTemplateType?.st)).toBe(expectation.storedTextOptIn === true);
                                            }
                                          }

                                          expect(result.emails).toHaveLength(expectation.email ? 1 : 0);
                                          expect(result.texts).toHaveLength(expectation.text ? 1 : 0);
                                          expect(result.notificationSummaries).toHaveLength(expectation.notificationSummary ? 1 : 0);

                                          if (expectation.notificationSummary) {
                                            expect(result.notificationSummaries[0].notificationSummaryId).toBe(DEMO_API_NOTIFICATION_SUMMARY_ID_FOR_UID(u.uid));
                                          }
                                        });
                                      });
                                    }

                                    // Not associated with NotificationBox
                                    describe('user not associated with guestbook notification box', () => {
                                      describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: true });

                                      describe('exclusion list', () => {
                                        describe('attempts to be excluded from guestbook', () => {
                                          beforeEach(async () => {
                                            // since the user is not associated with the notification box, adding the exclusion does nothing
                                            await nb.updateRecipient({
                                              uid: u.uid,
                                              setExclusion: true
                                            });
                                          });

                                          describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: true });

                                          /*
                                          describe('synced', () => {

                                            beforeEach(async () => {
                                              await nu.resyncNotificationUser();
                                            });

                                            describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: false });
                                          });
                                          */
                                        });
                                      });

                                      describe('global configuration', () => {
                                        function beforeEachUpdateNotificationUserGlobalConfig(gc: UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams) {
                                          beforeEach(async () => {
                                            await nu.updateNotificationUser({
                                              gc
                                            });
                                          });
                                        }

                                        function beforeEachUpdateNotificationUserGlobalConfigForTemplateType(config: Omit<NotificationBoxRecipientTemplateConfigArrayEntryParam, 'type'>) {
                                          beforeEachUpdateNotificationUserGlobalConfig({
                                            configs: [
                                              {
                                                type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
                                                ...config
                                              }
                                            ]
                                          });
                                        }

                                        describe('user opt in tests', () => {
                                          describe('user opts into sms (likes are not sent by text)', () => {
                                            // GBE_L does not list TEXT, so the opt-in is kept but no text is sent
                                            beforeEachUpdateNotificationUserGlobalConfig({ t: '+12025550124', configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: true }] });
                                            describeNotificationShouldBeSentToUser({ email: false, text: false, storedTextOptIn: true, notificationSummary: true, checkGlobalConfig: true });
                                          });

                                          describe('user opts into sms without a texting number', () => {
                                            beforeEachUpdateNotificationUserGlobalConfigForTemplateType({ st: true });
                                            describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: true, skipConfigCheck: true });
                                          });

                                          describe('user opts into emails', () => {
                                            beforeEachUpdateNotificationUserGlobalConfigForTemplateType({ se: true });
                                            describeNotificationShouldBeSentToUser({ email: true, text: false, notificationSummary: true, checkGlobalConfig: true });
                                          });
                                        });

                                        describe('user opts out tests', () => {
                                          describe('partial opt-out', () => {
                                            // NOTE: effectively no effect since emails are disabled by default
                                            describe('user disables sending emails for Like notifications', () => {
                                              beforeEachUpdateNotificationUserGlobalConfigForTemplateType({ se: false });
                                              describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: true, checkGlobalConfig: true });
                                            });

                                            describe('user disables sending notification summaries for Like notifications', () => {
                                              beforeEachUpdateNotificationUserGlobalConfigForTemplateType({ sn: false });
                                              describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: false, checkGlobalConfig: true });
                                            });
                                          });

                                          describe('full opt-out', () => {
                                            describe('user has disabled sending for all Like notifications', () => {
                                              beforeEachUpdateNotificationUserGlobalConfigForTemplateType({ sd: false });
                                              describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: false, checkGlobalConfig: true });
                                            });

                                            describe('user has opted out of all notifications', () => {
                                              beforeEachUpdateNotificationUserGlobalConfig({
                                                f: NotificationBoxRecipientFlag.OPT_OUT
                                              });

                                              describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: false, checkOptOutFromFlag: true });
                                            });
                                          });
                                        });
                                      });

                                      describe('default configuration', () => {
                                        function beforeEachUpdateNotificationUserDefaultConfig(dc: UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams) {
                                          beforeEach(async () => {
                                            await nu.updateNotificationUser({
                                              dc
                                            });
                                          });
                                        }

                                        function beforeEachUpdateNotificationUserDefaultConfigForTemplateType(config: Omit<NotificationBoxRecipientTemplateConfigArrayEntryParam, 'type'>) {
                                          beforeEachUpdateNotificationUserDefaultConfig({
                                            configs: [
                                              {
                                                type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
                                                ...config
                                              }
                                            ]
                                          });
                                        }

                                        describe('user opt in tests', () => {
                                          describe('user opts into sms (likes are not sent by text)', () => {
                                            beforeEachUpdateNotificationUserDefaultConfig({ t: '+12025550124', configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: true }] });
                                            describeNotificationShouldBeSentToUser({ email: false, text: false, storedTextOptIn: true, notificationSummary: true, checkDefaultConfig: true });
                                          });

                                          describe('user opts into emails', () => {
                                            beforeEachUpdateNotificationUserDefaultConfigForTemplateType({ se: true });
                                            describeNotificationShouldBeSentToUser({ email: true, text: false, notificationSummary: true, checkDefaultConfig: true });
                                          });

                                          describe('Notification opt-in', () => {
                                            // Opt-in send only
                                            describe('ois=true', () => {
                                              beforeEach(async () => {
                                                await nbn.document.update({ ois: true });
                                              });

                                              /**
                                               * This notification in particular opts-in the target user by default for notification summary
                                               */
                                              describe('user not opted in but is directly referenced as Notification recipient with notification summary enabled', () => {
                                                beforeEachUpdateNotificationUserDefaultConfigForTemplateType({ sd: null, se: null, st: null, sp: null, sn: null });
                                                describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: true, checkDefaultConfig: true });
                                              });
                                            });
                                          });
                                        });

                                        describe('user opts out tests', () => {
                                          describe('partial opt-out', () => {
                                            // NOTE: effectively no effect since emails are disabled by default
                                            describe('user disables sending emails for Like notifications', () => {
                                              beforeEachUpdateNotificationUserDefaultConfigForTemplateType({ se: false });
                                              describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: true, checkDefaultConfig: true });
                                            });

                                            describe('user disables sending notification summaries for Like notifications', () => {
                                              beforeEachUpdateNotificationUserDefaultConfigForTemplateType({ sn: false });
                                              describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: false, checkDefaultConfig: true });
                                            });
                                          });

                                          describe('full opt-out', () => {
                                            describe('user has disabled sending for all Like notifications', () => {
                                              beforeEachUpdateNotificationUserDefaultConfigForTemplateType({ sd: false });
                                              describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: false, checkDefaultConfig: true });
                                            });

                                            describe('user has opted out of all notifications', () => {
                                              beforeEachUpdateNotificationUserDefaultConfig({
                                                f: NotificationBoxRecipientFlag.OPT_OUT
                                              });

                                              describeNotificationShouldBeSentToUser({ email: false, text: false, notificationSummary: false, checkOptOutFromFlag: true });
                                            });
                                          });
                                        });
                                      });
                                    });

                                    describe('user is associated with guestbook notification box', () => {
                                      beforeEach(async () => {
                                        await nb.updateRecipient({
                                          uid: u.uid,
                                          insert: true
                                        });
                                      });

                                      describe('exclusion list', () => {
                                        describe('excluded from guestbook', () => {
                                          beforeEach(async () => {
                                            await nb.updateRecipient({
                                              uid: u.uid,
                                              setExclusion: true
                                            });
                                          });

                                          // exclusions are applied live at send time
                                          describe('not synced', () => {
                                            describeNotificationShouldBeSentToUser({ isAssociatedWithNotificationBox: true, email: false, text: false, notificationSummary: false, checkSendExclusionFlag: true });
                                          });

                                          describe('exclusion synced', () => {
                                            beforeEach(async () => {
                                              await nu.resyncNotificationUser();
                                            });

                                            describeNotificationShouldBeSentToUser({ isAssociatedWithNotificationBox: true, email: false, text: false, notificationSummary: false });
                                          });
                                        });
                                      });

                                      describe('global configuration (live, no resync)', () => {
                                        function beforeEachUpdateNotificationUserGlobalConfig(gc: UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams) {
                                          beforeEach(async () => {
                                            await nu.updateNotificationUser({
                                              gc
                                            });
                                          });
                                        }

                                        describe('user opts into sms (likes are not sent by text)', () => {
                                          beforeEachUpdateNotificationUserGlobalConfig({ t: '+12025550124', configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: true }] });
                                          describeNotificationShouldBeSentToUser({ isAssociatedWithNotificationBox: true, email: false, text: false, storedTextOptIn: true, notificationSummary: true, checkGlobalConfig: true });
                                        });

                                        describe('user has disabled sending for all Like notifications', () => {
                                          beforeEachUpdateNotificationUserGlobalConfig({ configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, sd: false }] });
                                          describeNotificationShouldBeSentToUser({ isAssociatedWithNotificationBox: true, email: false, text: false, notificationSummary: false, checkGlobalConfig: true });
                                        });

                                        describe('user has opted out of all notifications', () => {
                                          beforeEachUpdateNotificationUserGlobalConfig({ f: NotificationBoxRecipientFlag.OPT_OUT });
                                          describeNotificationShouldBeSentToUser({ isAssociatedWithNotificationBox: true, email: false, text: false, notificationSummary: false, checkOptOutFromFlag: true });
                                        });

                                        describe('user disabled texts while opted into sms', () => {
                                          beforeEachUpdateNotificationUserGlobalConfig({ configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: true }], dm: [NotificationDeliveryMethod.TEXT] });
                                          describeNotificationShouldBeSentToUser({ isAssociatedWithNotificationBox: true, email: false, text: false, notificationSummary: true, skipConfigCheck: true });
                                        });

                                        describe('user resets sms to the default', () => {
                                          beforeEachUpdateNotificationUserGlobalConfig({ configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: true }] });
                                          beforeEachUpdateNotificationUserGlobalConfig({ configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: null }] });
                                          describeNotificationShouldBeSentToUser({ isAssociatedWithNotificationBox: true, email: false, text: false, notificationSummary: true, checkGlobalConfig: true });
                                        });

                                        describe('user sets a text number override', () => {
                                          const overridePhone = '+12025550123';

                                          beforeEachUpdateNotificationUserGlobalConfig({ t: overridePhone, configs: [{ type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, st: true }] });

                                          it('should text the override number', async () => {
                                            const [notificationBox, notification] = await Promise.all([assertSnapshotDataWithKey(nb.document), assertSnapshotData(nbn.document)]);

                                            const result = await expandNotificationRecipients({
                                              notification,
                                              notificationBox,
                                              authService: f.authService,
                                              notificationUserAccessor: f.demoFirestoreCollections.notificationUserCollection.documentAccessor(),
                                              notificationSummaryIdForUid: f.notificationSendService.notificationSummaryIdForUidFunction,
                                              onlySendToExplicitlyEnabledRecipients: notification.ois,
                                              onlyTextExplicitlyEnabledRecipients: notification.ots,
                                              templateTypeDeliveryMethods: SMS_READY_TEMPLATE_TYPE_DELIVERY_METHODS // as an SMS-ready type; likes themselves are not
                                            });

                                            expect(result.texts).toHaveLength(1);
                                            expect(result.texts[0].phoneNumber).toBe(overridePhone);
                                            expect(result.texts[0].boxRecipient).toBeDefined();
                                          });
                                        });
                                      });
                                    });
                                  }
                                );
                              });
                            });
                          });
                        });
                      });
                    });
                  }
                );
              });
            });
          });
        });
      });
    });
  });
});
