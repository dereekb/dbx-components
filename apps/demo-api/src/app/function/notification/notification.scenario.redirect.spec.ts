import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { demoApiFunctionContextFactory, demoAuthorizedUserContext, demoNotificationBoxContext, demoNotificationUserContext, demoProfileContext } from '../../../test/fixture';
import { type MemoryNotificationEmailSendService, type MemoryNotificationTextSendService, memoryNotificationEmailSendService, memoryNotificationTextSendService } from '@dereekb/firebase-server/test';
import { assertSnapshotData } from '@dereekb/firebase-server';
import { type NotificationEmailSendService, type NotificationTextSendService } from '@dereekb/firebase-server/model';
import { createNotificationDocument, createNotificationTemplate, firestoreModelKey, isNotificationRedirectEntryId, type NotificationMessage, type NotificationRecipientWithConfig, notificationRedirectEntryIdPrefix } from '@dereekb/firebase';
import { type E164PhoneNumber, type Maybe } from '@dereekb/util';
import { DEMO_TEST_NOTIFICATION_REDIRECT_ENTRY_PREFIX, profileIdentity, TEST_NOTIFICATIONS_TEMPLATE_TYPE } from 'demo-firebase';

const BOX_RECIPIENT_PHONE = '+12025550181' as E164PhoneNumber;
const LISTED_RECIPIENT_PHONE = '+12025550182' as E164PhoneNumber;
const CONTACT_ONLY_PHONE = '+12025550183' as E164PhoneNumber;

/**
 * Sends the demo's TEST notification through the real `sendNotification` action and checks the owner of the short link each
 * text carries. The TEST message function makes its link with `uid: inputContext.recipient.uid`, so the owner is only set
 * when the sender passes the recipient's uid to the message function.
 */
demoApiFunctionContextFactory((f) => {
  describe('notification.scenario.redirect', () => {
    interface MutableNotificationSendService {
      emailSendService?: Maybe<NotificationEmailSendService>;
      textSendService?: Maybe<NotificationTextSendService>;
    }

    let texts: MemoryNotificationTextSendService;
    let emails: MemoryNotificationEmailSendService;
    let originalTextSendService: Maybe<NotificationTextSendService>;
    let originalEmailSendService: Maybe<NotificationEmailSendService>;

    function notificationSendService() {
      return f.notificationSendService as MutableNotificationSendService;
    }

    beforeEach(() => {
      texts = memoryNotificationTextSendService();
      emails = memoryNotificationEmailSendService();
      originalTextSendService = notificationSendService().textSendService;
      originalEmailSendService = notificationSendService().emailSendService;
      notificationSendService().textSendService = texts.service;
      notificationSendService().emailSendService = emails.service;
    });

    afterEach(() => {
      notificationSendService().textSendService = originalTextSendService;
      notificationSendService().emailSendService = originalEmailSendService;
    });

    function textSentTo(phone: E164PhoneNumber): NotificationMessage {
      const message = texts.messages.find((x) => x.inputContext.recipient.t === phone);
      expect(message).toBeDefined();
      return message as NotificationMessage;
    }

    async function shortLinkEntryInText(message: NotificationMessage) {
      const actionUrl = message.textContent?.actionUrl as string;
      expect(actionUrl).toBeDefined();

      const id = actionUrl.split('/').pop() as string;
      expect(isNotificationRedirectEntryId(id)).toBe(true);
      expect(notificationRedirectEntryIdPrefix(id)).toBe(DEMO_TEST_NOTIFICATION_REDIRECT_ENTRY_PREFIX);

      return assertSnapshotData(f.demoFirestoreCollections.notificationRedirectEntryCollection.documentAccessor().loadDocumentForId(id));
    }

    demoAuthorizedUserContext({ f, addContactInfo: true }, (u) => {
      demoProfileContext({ f, u }, (p) => {
        demoNotificationUserContext({ f, u }, (nu) => {
          demoNotificationBoxContext({ f, for: p, createIfNeeded: true, initIfNeeded: true }, (nb) => {
            beforeEach(async () => {
              // texts are opt-in: the box recipient turns them on for the TEST type at their texting number
              await nu.updateNotificationUser({ gc: { t: BOX_RECIPIENT_PHONE, configs: [{ type: TEST_NOTIFICATIONS_TEMPLATE_TYPE, st: true }] } });
            });

            async function sendTestNotification(recipients?: NotificationRecipientWithConfig[]) {
              const { notificationDocument } = await createNotificationDocument({
                template: createNotificationTemplate({ type: TEST_NOTIFICATIONS_TEMPLATE_TYPE, notificationModel: p.document, recipients }),
                accessor: f.demoFirestoreCollections.notificationCollectionFactory(nb.document).documentAccessor()
              });

              const sendNotification = await f.notificationServerActions.sendNotification({ key: notificationDocument.key });
              return sendNotification(notificationDocument);
            }

            it('should make the box recipient the owner of the short link in their text', async () => {
              await sendTestNotification();

              const message = textSentTo(BOX_RECIPIENT_PHONE);
              expect(message.inputContext.recipient.uid).toBe(u.uid);

              const entry = await shortLinkEntryInText(message);
              expect(entry.o).toBe(firestoreModelKey(profileIdentity, u.uid));
            });

            it("should pass the recipient's uid to the email message", async () => {
              await sendTestNotification();

              expect(emails.messages.length).toBeGreaterThan(0);
              const message = emails.messages[0];
              expect(message.inputContext.recipient.e).toBeDefined();
              expect(message.inputContext.recipient.uid).toBe(u.uid);
            });

            describe('a listed recipient who is not in the box', () => {
              demoAuthorizedUserContext({ f }, (u2) => {
                demoNotificationUserContext({ f, u: u2 }, (nu2) => {
                  beforeEach(async () => {
                    await nu2.updateNotificationUser({ gc: { t: LISTED_RECIPIENT_PHONE, configs: [{ type: TEST_NOTIFICATIONS_TEMPLATE_TYPE, st: true }] } });
                  });

                  it('should make the listed recipient the owner of the short link in their text', async () => {
                    await sendTestNotification([{ uid: u2.uid }]);

                    const message = textSentTo(LISTED_RECIPIENT_PHONE);
                    expect(message.inputContext.recipient.uid).toBe(u2.uid);

                    const entry = await shortLinkEntryInText(message);
                    expect(entry.o).toBe(firestoreModelKey(profileIdentity, u2.uid));
                  });
                });
              });
            });

            describe('a contact-only text recipient', () => {
              it('should create an unowned short link', async () => {
                await sendTestNotification([{ t: CONTACT_ONLY_PHONE, st: true }]);

                const message = textSentTo(CONTACT_ONLY_PHONE);
                expect(message.inputContext.recipient.uid).toBeFalsy();

                const entry = await shortLinkEntryInText(message);
                expect(entry.o).toBeFalsy();
              });
            });
          });
        });
      });
    });
  });
});
