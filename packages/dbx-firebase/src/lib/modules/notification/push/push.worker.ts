import type { Maybe } from '@dereekb/util';

/*
 * Pure helpers shared by the dbx-firebase messaging service worker (packages/dbx-firebase/sw/messaging.sw.ts) and the page.
 *
 * This file must stay DOM- and worker-neutral and may only import types, since it is bundled into the service worker.
 */

// MARK: Payload
/**
 * The `notification` part of a received push payload.
 *
 * Structurally compatible with the firebase/messaging `NotificationPayload`.
 */
export interface DbxFirebasePushPayloadNotification {
  readonly title?: Maybe<string>;
  readonly body?: Maybe<string>;
  readonly image?: Maybe<string>;
  readonly icon?: Maybe<string>;
}

/**
 * The `fcmOptions` part of a received push payload.
 */
export interface DbxFirebasePushPayloadFcmOptions {
  readonly link?: Maybe<string>;
  readonly analyticsLabel?: Maybe<string>;
}

/**
 * A received push payload.
 *
 * Structurally compatible with the firebase/messaging `MessagePayload`, so the payload passed to `onMessage()` / `onBackgroundMessage()` is accepted as-is.
 */
export interface DbxFirebasePushPayload {
  readonly from?: Maybe<string>;
  readonly collapseKey?: Maybe<string>;
  readonly messageId?: Maybe<string>;
  readonly notification?: Maybe<DbxFirebasePushPayloadNotification>;
  readonly data?: Maybe<Readonly<Record<string, string>>>;
  readonly fcmOptions?: Maybe<DbxFirebasePushPayloadFcmOptions>;
}

/**
 * Key the Firebase SDK stores its internal message under on a displayed notification's `data`.
 *
 * This is an SDK internal. It is pinned at bundle time; a mismatch degrades to the SDK's own click handling.
 */
export const DBX_FIREBASE_FCM_MSG_NOTIFICATION_DATA_KEY = 'FCM_MSG';

/**
 * Maps the Firebase SDK's internal message (stored on a displayed notification's `data.FCM_MSG`) to a {@link DbxFirebasePushPayload}.
 *
 * Mirrors the SDK's own `externalizePayload()`: `fcmMessageId` becomes `messageId`, `collapse_key` becomes `collapseKey`, and `notification.click_action` is used as the `fcmOptions.link` fallback.
 *
 * @param fcmMsg - The value of `notification.data.FCM_MSG`.
 * @returns The payload, or undefined when the value is not an object.
 */
export function dbxFirebasePushPayloadFromFcmMessageData(fcmMsg: unknown): Maybe<DbxFirebasePushPayload> {
  let result: Maybe<DbxFirebasePushPayload>;

  if (fcmMsg != null && typeof fcmMsg === 'object') {
    const internal = fcmMsg as {
      readonly from?: Maybe<string>;
      readonly collapse_key?: Maybe<string>;
      readonly fcmMessageId?: Maybe<string>;
      readonly notification?: Maybe<DbxFirebasePushPayloadNotification & { readonly click_action?: Maybe<string> }>;
      readonly data?: Maybe<Record<string, string>>;
      readonly fcmOptions?: Maybe<{ readonly link?: Maybe<string>; readonly analytics_label?: Maybe<string> }>;
    };

    const link = internal.fcmOptions?.link ?? internal.notification?.click_action;
    const analyticsLabel = internal.fcmOptions?.analytics_label;
    const notification = internal.notification ? { title: internal.notification.title, body: internal.notification.body, image: internal.notification.image, icon: internal.notification.icon } : undefined;

    result = {
      from: internal.from,
      collapseKey: internal.collapse_key,
      messageId: internal.fcmMessageId,
      notification,
      data: internal.data,
      fcmOptions: link || analyticsLabel ? { link, analyticsLabel } : undefined
    };
  }

  return result;
}

// MARK: Link
/**
 * Resolves the same-origin link a push should open when clicked.
 *
 * Uses `fcmOptions.link`, then the legacy `notification.click_action`. Relative links are resolved against the origin.
 *
 * @param payload - The push payload.
 * @param origin - The origin of the app, e.g. `https://app.example.com`.
 * @returns The absolute link, or undefined when the payload has no link or the link points to another origin.
 */
export function dbxFirebasePushLinkForPayload(payload: Pick<DbxFirebasePushPayload, 'fcmOptions'> & { readonly notification?: Maybe<{ readonly click_action?: Maybe<string> }> }, origin: string): Maybe<string> {
  const rawLink = payload.fcmOptions?.link ?? payload.notification?.click_action;
  let link: Maybe<string>;

  if (rawLink) {
    try {
      const url = new URL(rawLink, origin);

      if (url.origin === new URL(origin).origin) {
        link = url.href;
      }
    } catch {
      link = undefined;
    }
  }

  return link;
}

// MARK: Worker Protocol
/**
 * Key that marks a message posted by the dbx-firebase messaging service worker to a window.
 */
export const DBX_FIREBASE_PUSH_WORKER_MESSAGE_KEY = 'dbxFirebasePush';

/**
 * The kind of message the dbx-firebase messaging service worker posts to windows.
 *
 * - `received`: a push arrived while no app window was visible; the OS notification was already shown.
 * - `click`: the person clicked a push notification and the worker focused an existing app window, which should navigate in-app to `link`.
 */
export type DbxFirebasePushWorkerMessageType = 'received' | 'click';

/**
 * A message posted by the dbx-firebase messaging service worker to a window.
 */
export interface DbxFirebasePushWorkerMessage {
  readonly dbxFirebasePush: 1;
  readonly type: DbxFirebasePushWorkerMessageType;
  readonly payload: DbxFirebasePushPayload;
  /**
   * The resolved same-origin link, for `click` messages.
   */
  readonly link?: Maybe<string>;
}

/**
 * Whether or not the input is a {@link DbxFirebasePushWorkerMessage}. Messages posted by the Firebase SDK itself (`isFirebaseMessaging`) are rejected.
 *
 * @param input - The `data` of a `message` event from `navigator.serviceWorker`.
 * @returns True when the input is a dbx-firebase push worker message.
 */
export function isDbxFirebasePushWorkerMessage(input: unknown): input is DbxFirebasePushWorkerMessage {
  let result = false;

  if (input != null && typeof input === 'object') {
    const message = input as Partial<DbxFirebasePushWorkerMessage>;
    result = message[DBX_FIREBASE_PUSH_WORKER_MESSAGE_KEY] === 1 && (message.type === 'received' || message.type === 'click') && message.payload != null && typeof message.payload === 'object';
  }

  return result;
}

// MARK: Worker Config
/**
 * The Firebase config values the messaging service worker needs, passed to it on its script URL's query string.
 */
export interface DbxFirebaseMessagingServiceWorkerConfig {
  readonly apiKey: string;
  readonly projectId: string;
  readonly messagingSenderId: string;
  readonly appId: string;
}

/**
 * Names of the {@link DbxFirebaseMessagingServiceWorkerConfig} values, in query-string order.
 */
export const DBX_FIREBASE_MESSAGING_SERVICE_WORKER_CONFIG_KEYS: readonly (keyof DbxFirebaseMessagingServiceWorkerConfig)[] = ['apiKey', 'projectId', 'messagingSenderId', 'appId'];

/**
 * Builds the URL the messaging service worker is registered with: the script URL plus its config on the query string.
 *
 * @param scriptUrl - The worker script URL, e.g. `/dbx-firebase-messaging-sw.js`.
 * @param config - The Firebase config values.
 * @returns The URL to pass to `navigator.serviceWorker.register()`.
 */
export function dbxFirebaseMessagingServiceWorkerUrl(scriptUrl: string, config: DbxFirebaseMessagingServiceWorkerConfig): string {
  const params = new URLSearchParams();
  DBX_FIREBASE_MESSAGING_SERVICE_WORKER_CONFIG_KEYS.forEach((key) => params.set(key, config[key]));
  return `${scriptUrl}?${params.toString()}`;
}

/**
 * Reads the {@link DbxFirebaseMessagingServiceWorkerConfig} from the worker's `self.location.search`.
 *
 * @param search - The query string, with or without the leading `?`.
 * @returns The config, or undefined when any value is missing.
 */
export function dbxFirebaseMessagingServiceWorkerConfigFromSearch(search: string): Maybe<DbxFirebaseMessagingServiceWorkerConfig> {
  const params = new URLSearchParams(search);
  const values = DBX_FIREBASE_MESSAGING_SERVICE_WORKER_CONFIG_KEYS.map((key) => [key, params.get(key)] as const);
  const complete = values.every(([, value]) => Boolean(value));
  return complete ? (Object.fromEntries(values) as unknown as DbxFirebaseMessagingServiceWorkerConfig) : undefined;
}
