import {
  type NotificationTemplateType,
  type CreateNotificationTemplate,
  createNotificationTemplate,
  type FirebaseAuthUserId,
  type NotificationTemplateTypeInfo,
  notificationTemplateTypeInfoRecord,
  type NotificationSummaryIdForUidFunction,
  notificationSummaryIdForUidFunctionForRootFirestoreModelIdentity,
  firestoreModelId,
  firestoreModelKey,
  firestoreModelKeyParentKey,
  readFirestoreModelKey,
  type ReadFirestoreModelKeyInput,
  type CalendarEventId,
  calendarIdentity,
  type NotificationTemplateTypeInfoGroup,
  type NotificationRedirectEntryPrefix,
  NotificationDeliveryMethod,
  DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS
} from '@dereekb/firebase';
import { openRouterTemplateTextNotificationTemplateTypeInfo } from '@dereekb/openrouter/firebase';
import { type ProfileDocument, profileIdentity } from '../profile';
import { demoProfileCalendarId } from '../calendar';
import { type Guestbook, type GuestbookEntry, type GuestbookEntryKey, type GuestbookKey, guestbookEntryIdentity, guestbookIdentity } from '../guestbook';
import { type Maybe, type Minutes, type Seconds } from '@dereekb/util';

// MARK: Delivery Health Check
/**
 * How long a demo user must wait between delivery health check test messages on a single method.
 *
 * Declared here rather than on either side alone because BOTH need it: demo-api passes it to
 * `notificationServerActions` (which enforces the window) and the demo app passes it to
 * `provideDbxFirebaseNotifications` (which counts down to it to disable the button). Writing the number
 * down twice is how the UI ends up offering a test message the server rejects.
 */
export const DEMO_NOTIFICATION_HEALTH_CHECK_PROBE_THROTTLE_MINUTES: Minutes = 5;

/**
 * How long a demo user must wait between delivery health check runs.
 *
 * Shared by both sides for the same reason as
 * {@link DEMO_NOTIFICATION_HEALTH_CHECK_PROBE_THROTTLE_MINUTES}.
 */
export const DEMO_NOTIFICATION_HEALTH_CHECK_RUN_THROTTLE_MINUTES: Minutes = 2;

/**
 * How long a demo client must wait between verifications of an in-flight delivery health check test
 * message.
 *
 * Shared by both sides for the same reason as
 * {@link DEMO_NOTIFICATION_HEALTH_CHECK_PROBE_THROTTLE_MINUTES}, and more sharply here: this is also
 * the cadence the client polls at, so a client pacing faster than the server allows would have every
 * other poll rejected.
 */
export const DEMO_NOTIFICATION_HEALTH_CHECK_VERIFY_THROTTLE_SECONDS: Seconds = 15;

// MARK: User Settings
/**
 * Settings group for the notifications about the user's own profile.
 */
export const DEMO_NOTIFICATION_PROFILE_SETTINGS_GROUP: NotificationTemplateTypeInfoGroup = {
  key: 'profile',
  name: 'Your Profile',
  sortOrder: 0
};

/**
 * Settings group for the notifications about the guestbooks a user takes part in.
 */
export const DEMO_NOTIFICATION_GUESTBOOK_SETTINGS_GROUP: NotificationTemplateTypeInfoGroup = {
  key: 'guestbook',
  name: 'Guestbooks',
  sortOrder: 1
};

/**
 * Disclosure shown to a demo user where they turn on text message notifications.
 */
export const DEMO_NOTIFICATION_TEXT_MESSAGE_DISCLOSURE = 'By turning on text messages you agree to receive notification texts from the dbx-components demo. Message and data rates may apply. Message frequency varies. Reply STOP to opt out, HELP for help.';

// MARK: Test Notification
export const TEST_NOTIFICATIONS_TEMPLATE_TYPE: NotificationTemplateType = 'TEST';

export const TEST_NOTIFICATIONS_TEMPLATE_TYPE_INFO: NotificationTemplateTypeInfo = {
  type: TEST_NOTIFICATIONS_TEMPLATE_TYPE,
  name: 'Test Type',
  description: 'A test notification for profiles.',
  notificationModelIdentity: profileIdentity,
  group: DEMO_NOTIFICATION_PROFILE_SETTINGS_GROUP,
  hideFromUserSettings: true, // internal test notifications are not user-configurable
  // SMS-ready: hidden, it exercises every channel in the specs
  userConfigurableDeliveryMethods: [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, NotificationDeliveryMethod.TEXT]
};

// MARK: Example Notification
export const EXAMPLE_NOTIFICATION_TEMPLATE_TYPE: NotificationTemplateType = 'E';

export const EXAMPLE_NOTIFICATION_TEMPLATE_ON_SEND_ATTEMPTED_RESULT = 1;
export const EXAMPLE_NOTIFICATION_TEMPLATE_ON_SEND_SUCCESS_RESULT = 2;

export const EXAMPLE_NOTIFICATION_TEMPLATE_TYPE_INFO: NotificationTemplateTypeInfo = {
  type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
  name: 'Example Notification',
  description: 'An example notification.',
  notificationModelIdentity: profileIdentity,
  // not SMS-ready: the recurring ping taskbot sends it repeatedly, so it keeps the default delivery methods (no texts)
  group: DEMO_NOTIFICATION_PROFILE_SETTINGS_GROUP
};

export interface ExampleNotificationData {
  readonly uid: FirebaseAuthUserId; // user id to store in the notification
  readonly skipSend?: Maybe<boolean>;
}

export interface ExampleNotificationInput extends Omit<ExampleNotificationData, 'uid'> {
  readonly profileDocument: ProfileDocument;
}

/**
 * Creates a notification template for the example notification type.
 *
 * The template targets the given profile for both the notification model
 * (where the notification box is resolved) and the target model.
 *
 * @param input - Configuration containing the profile document and optional skipSend flag.
 * @returns A CreateNotificationTemplate ready for submission to the notification service.
 */
export function exampleNotificationTemplate(input: ExampleNotificationInput): CreateNotificationTemplate {
  const { profileDocument, skipSend } = input;
  const uid = profileDocument.id;

  return createNotificationTemplate({
    type: EXAMPLE_NOTIFICATION_TEMPLATE_TYPE,
    /**
     * The notification model is the model to which this notification should be created on/delivered to when looking for a NotificationBox.
     */
    notificationModel: profileDocument,
    /**
     * The target model is the used to populate the "m" value of a Notification.
     */
    targetModel: profileDocument,
    data: {
      uid,
      skipSend
    }
  });
}

// MARK: Short Links
/**
 * Path of the demo app's short link page, relative to the client url. A short link is `<clientUrl><path>/<id>`.
 */
export const DEMO_NOTIFICATION_SHORT_LINK_PATH = '/demo/app/s';

/**
 * Short link prefix for guestbook notifications. An expired link falls back to the guestbook list.
 */
export const DEMO_GUESTBOOK_NOTIFICATION_REDIRECT_ENTRY_PREFIX: NotificationRedirectEntryPrefix = 'gb';

/**
 * Short link prefix for guestbook entry notifications. An expired link falls back to the guestbook list.
 */
export const DEMO_GUESTBOOK_ENTRY_NOTIFICATION_REDIRECT_ENTRY_PREFIX: NotificationRedirectEntryPrefix = 'gbe';

/**
 * Short link prefix for test notification texts. Each recipient's text carries a link they own. The entry has no target,
 * so the link opens the redirect config's `defaultFallback` (the notification list), the page the old long link opened.
 */
export const DEMO_TEST_NOTIFICATION_REDIRECT_ENTRY_PREFIX: NotificationRedirectEntryPrefix = 'tn';

// MARK: Guestbook Notifications
export const GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE: NotificationTemplateType = 'GBE_C';

export const GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE_INFO: NotificationTemplateTypeInfo = {
  type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE,
  name: 'Guestbook Entry Created',
  description: 'A new guestbook entry has been created.',
  notificationModelIdentity: guestbookIdentity,
  group: DEMO_NOTIFICATION_GUESTBOOK_SETTINGS_GROUP,
  // SMS-ready: a new entry is an occasional alert worth a text. Also sent by push.
  userConfigurableDeliveryMethods: [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, NotificationDeliveryMethod.TEXT, NotificationDeliveryMethod.PUSH]
};

export interface GuestbookEntryCreatedNotificationData {}

export interface GuestbookEntryCreatedNotificationInput {
  readonly guestbookKey: ReadFirestoreModelKeyInput<Guestbook>;
}

/**
 * Creates a notification template for when a new guestbook entry is created.
 *
 * The notification is scoped to the parent guestbook, so all users
 * subscribed to that guestbook's notification box will be notified.
 *
 * @param input - Configuration containing the guestbook key.
 * @returns A CreateNotificationTemplate for the guestbook entry creation event.
 */
export function guestbookEntryCreatedNotificationTemplate(input: GuestbookEntryCreatedNotificationInput): CreateNotificationTemplate {
  const { guestbookKey } = input;

  return createNotificationTemplate({
    type: GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE,
    notificationModel: guestbookKey,
    targetModel: guestbookKey,
    // one short link shared by every subscriber, so it has no owner. It opens the guestbook (the target model).
    redirectEntry: { prefix: DEMO_GUESTBOOK_NOTIFICATION_REDIRECT_ENTRY_PREFIX }
  });
}

// MARK: Guestbook Entry Notifications
export const GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE: NotificationTemplateType = 'GBE_L';

export const GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE_INFO: NotificationTemplateTypeInfo = {
  type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
  name: 'Guestbook Entry Liked',
  description: 'A guestbook entry has been liked.',
  notificationModelIdentity: guestbookIdentity, // occurs in guestbooks
  targetModelIdentity: guestbookEntryIdentity, // targets guestbook entries
  group: DEMO_NOTIFICATION_GUESTBOOK_SETTINGS_GROUP,
  // not SMS-ready: likes are frequent, so they are deliberately not sent by text. Also sent by push.
  userConfigurableDeliveryMethods: [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, NotificationDeliveryMethod.PUSH]
};

export interface GuestbookEntryLikedNotificationData {}

export interface GuestbookEntryLikedNotificationInput {
  readonly guestbookEntryKey: ReadFirestoreModelKeyInput<GuestbookEntry>;
}

/**
 * Creates a notification template for when a guestbook entry is liked.
 *
 * Derives the parent guestbook key and entry creator UID from the entry key.
 * The notification is scoped to the parent guestbook, targets the liked entry,
 * and opts the entry creator into summary notifications by default.
 *
 * @param input - Configuration containing the guestbook entry key.
 * @returns A CreateNotificationTemplate for the guestbook entry liked event.
 */
export function guestbookEntryLikedNotificationTemplate(input: GuestbookEntryLikedNotificationInput): CreateNotificationTemplate {
  const { guestbookEntryKey } = input;
  const guestbookEntryModelKey = readFirestoreModelKey(guestbookEntryKey) as GuestbookEntryKey;
  const guestbookKey = firestoreModelKeyParentKey(guestbookEntryModelKey, 1) as GuestbookKey;
  const creatorUid = firestoreModelId(guestbookEntryModelKey);

  return createNotificationTemplate({
    type: GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE,
    notificationModel: guestbookKey,
    targetModel: guestbookEntryModelKey,
    r: [
      {
        uid: creatorUid,
        // opt-in to send to notification summary by default
        sn: true,
        // by default, don't send to email/text
        se: false,
        st: false
      }
    ],
    // the notification only goes to the entry's creator, so the short link is theirs alone
    redirectEntry: { prefix: DEMO_GUESTBOOK_ENTRY_NOTIFICATION_REDIRECT_ENTRY_PREFIX, o: firestoreModelKey(profileIdentity, creatorUid) }
  });
}

// MARK: Calendar Event Invite
/**
 * An iTIP calendar invite for a single event on a profile's calendar.
 *
 * Exercises the invite path end to end: the message factory renders a `METHOD:REQUEST` (or `METHOD:CANCEL`)
 * VEVENT under the SAME UID the profile's published ICS feed uses, and the app's Mailgun builder bundles it
 * as a `text/calendar` MIME part on the outgoing email.
 */
export const CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE: NotificationTemplateType = 'CAL_INV';

export const CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE_INFO: NotificationTemplateTypeInfo = {
  type: CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE,
  name: 'Calendar Event Invite',
  description: 'An invitation to an event on a profile calendar, delivered as an iTIP calendar attachment.',
  notificationModelIdentity: profileIdentity, // delivered to the profile's notification box
  targetModelIdentity: calendarIdentity, // targets the profile's calendar
  group: DEMO_NOTIFICATION_PROFILE_SETTINGS_GROUP,
  forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] // invites are always emailed, whatever the user's settings for the type, and only emailed, since the iTIP calendar attachment only works by email
};

/**
 * Stored invite data.
 *
 * IDENTIFIERS ONLY, and deliberately so: a NotificationItem's `d` is re-embedded verbatim into
 * `NotificationSummary.n[]` (capped at 1000) and `NotificationWeek.n[]`, which each share a single 1 MiB
 * document. The ICS is rendered at send time by the message factory, which holds the notification document
 * and can read the calendar.
 */
export interface CalendarEventInviteNotificationData {
  /**
   * Id of the event within the target calendar.
   */
  readonly eventId: CalendarEventId;
  /**
   * When true, the invite is a `METHOD:CANCEL` withdrawing the event rather than a `METHOD:REQUEST`.
   *
   * Sent alongside creation rather than bolted on later: without a cancel path a dropped event lingers on
   * the recipient's calendar, which is worse than never having added it.
   */
  readonly cancel?: Maybe<boolean>;
}

export interface CalendarEventInviteNotificationInput extends CalendarEventInviteNotificationData {
  /**
   * The profile whose calendar holds the event. Also the notification model.
   */
  readonly profileDocument: ProfileDocument;
}

/**
 * Creates a notification template for a calendar event invite.
 *
 * @param input - The profile, the event id, and whether this is a cancellation.
 * @returns A CreateNotificationTemplate for the calendar event invite.
 */
export function calendarEventInviteNotificationTemplate(input: CalendarEventInviteNotificationInput): CreateNotificationTemplate {
  const { profileDocument, eventId, cancel } = input;

  return createNotificationTemplate({
    type: CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE,
    notificationModel: profileDocument,
    targetModel: firestoreModelKey(calendarIdentity, demoProfileCalendarId(profileDocument.id)),
    data: {
      eventId,
      cancel
    }
  });
}

// MARK: Template Text Notification
/**
 * The library's template-text notification type, delivered to profile notification boxes.
 *
 * Every recipient of a template-text notification gets the identical body. A template of a type without
 * `allowMultipleRecipients` sends nothing when the notification would reach more than one person; create one
 * notification per recipient when the content differs.
 */
export const DEMO_OPENROUTER_TEMPLATE_TEXT_NOTIFICATION_TEMPLATE_TYPE_INFO: NotificationTemplateTypeInfo = openRouterTemplateTextNotificationTemplateTypeInfo({
  notificationModelIdentity: profileIdentity,
  group: DEMO_NOTIFICATION_PROFILE_SETTINGS_GROUP
});

// MARK: All Notifications
export const DEMO_FIREBASE_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD = notificationTemplateTypeInfoRecord([
  TEST_NOTIFICATIONS_TEMPLATE_TYPE_INFO,
  EXAMPLE_NOTIFICATION_TEMPLATE_TYPE_INFO,
  GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE_INFO,
  GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE_INFO,
  CALENDAR_EVENT_INVITE_NOTIFICATION_TEMPLATE_TYPE_INFO,
  DEMO_OPENROUTER_TEMPLATE_TEXT_NOTIFICATION_TEMPLATE_TYPE_INFO
]);

export const DEMO_API_NOTIFICATION_SUMMARY_ID_FOR_UID: NotificationSummaryIdForUidFunction = notificationSummaryIdForUidFunctionForRootFirestoreModelIdentity(profileIdentity);
