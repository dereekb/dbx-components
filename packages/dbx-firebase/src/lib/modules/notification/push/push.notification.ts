import { type NotificationId, type NotificationItem, type NotificationTemplateType } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { type DbxFirebasePushPayload } from './push.worker';

/**
 * Where a {@link DbxFirebasePushNotification} came from.
 *
 * - `foreground`: received by a visible tab through the SDK's `onMessage`. The OS shows no notification.
 * - `background`: received by the service worker, which showed the OS notification and forwarded the payload to the open tabs.
 * - `click`: the user clicked the OS notification.
 */
export type DbxFirebasePushNotificationSource = 'foreground' | 'background' | 'click';

/**
 * Data key the server sets to the id of the Notification that was sent.
 */
export const DBX_FIREBASE_PUSH_NOTIFICATION_ID_DATA_KEY = 'dbxNid';

/**
 * Data key the server sets to the template type of the Notification that was sent.
 */
export const DBX_FIREBASE_PUSH_NOTIFICATION_TEMPLATE_TYPE_DATA_KEY = 'dbxType';

/**
 * Data key the server sets to the probe id on a delivery-check test push.
 */
export const DBX_FIREBASE_PUSH_NOTIFICATION_PROBE_ID_DATA_KEY = 'dbxProbe';

/**
 * A push notification that reached this browser, normalized from the foreground, background-forwarded and click paths.
 */
export interface DbxFirebasePushNotification {
  readonly source: DbxFirebasePushNotificationSource;
  readonly receivedAt: Date;
  readonly messageId?: Maybe<string>;
  /**
   * The id of the Notification that was sent (`dbxNid`), which is also the NotificationItem id.
   */
  readonly notificationId?: Maybe<NotificationId>;
  /**
   * The template type of the Notification that was sent (`dbxType`).
   */
  readonly templateType?: Maybe<NotificationTemplateType>;
  /**
   * The delivery-check probe id (`dbxProbe`) when this is a test push.
   */
  readonly probeId?: Maybe<string>;
  readonly title?: Maybe<string>;
  readonly body?: Maybe<string>;
  readonly icon?: Maybe<string>;
  readonly image?: Maybe<string>;
  /**
   * The link to open when the notification is clicked.
   */
  readonly link?: Maybe<string>;
  /**
   * All string data sent with the push.
   */
  readonly data: Readonly<Record<string, string>>;
}

/**
 * Builds a {@link DbxFirebasePushNotification} from a push payload.
 *
 * @param payload - The payload from the SDK or the service worker.
 * @param source - Where the payload came from.
 * @param now - The time it was received.
 * @param link - The resolved link, when already known (clicks). Defaults to the payload's `fcmOptions.link`.
 * @returns The normalized push notification.
 */
export function dbxFirebasePushNotificationFromPayload(payload: DbxFirebasePushPayload, source: DbxFirebasePushNotificationSource, now: Date = new Date(), link?: Maybe<string>): DbxFirebasePushNotification {
  const data = payload.data ?? {};
  const notification = payload.notification;

  return {
    source,
    receivedAt: now,
    messageId: payload.messageId,
    notificationId: data[DBX_FIREBASE_PUSH_NOTIFICATION_ID_DATA_KEY],
    templateType: data[DBX_FIREBASE_PUSH_NOTIFICATION_TEMPLATE_TYPE_DATA_KEY],
    probeId: data[DBX_FIREBASE_PUSH_NOTIFICATION_PROBE_ID_DATA_KEY],
    title: notification?.title,
    body: notification?.body,
    icon: notification?.icon,
    image: notification?.image,
    link: link ?? payload.fcmOptions?.link,
    data
  };
}

/**
 * Maps a received push to a {@link NotificationItem} so it can be rendered by the notification item widgets.
 *
 * No `d` is set: push data is all strings, while a type's widget may expect typed metadata. A handler's `toNotificationItem` can build `d` from `push.data`.
 *
 * @param push - The received push.
 * @returns The NotificationItem to render.
 */
export function notificationItemForDbxFirebasePushNotification(push: DbxFirebasePushNotification): NotificationItem {
  return {
    id: push.notificationId ?? push.messageId ?? `push_${push.receivedAt.getTime()}`,
    t: push.templateType ?? '',
    s: push.title,
    g: push.body,
    cat: push.receivedAt
  };
}
