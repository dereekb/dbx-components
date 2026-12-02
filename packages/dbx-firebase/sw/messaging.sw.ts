/// <reference lib="webworker" />
/**
 * The dbx-firebase messaging service worker.
 *
 * Bundled by `npx nx build-messaging-sw dbx-firebase` into `src/assets/dbx-firebase-messaging-sw.js`, which apps serve at their site root.
 *
 * - Handles clicks on Firebase push notifications itself (before the SDK's own handler): it focuses an open app window and posts the link so the
 *   page navigates in-app, or opens the link when no app window exists. The SDK alone only focuses an open window without navigating.
 * - Forwards background messages to every app window so hidden tabs can run handlers and acknowledge delivery-check probes.
 * - Reads its Firebase config from its own script URL's query string (see `dbxFirebaseMessagingServiceWorkerUrl()`).
 */
import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import { DBX_FIREBASE_FCM_MSG_NOTIFICATION_DATA_KEY, type DbxFirebasePushPayload, type DbxFirebasePushWorkerMessage, dbxFirebaseMessagingServiceWorkerConfigFromSearch, dbxFirebasePushLinkForPayload, dbxFirebasePushPayloadFromFcmMessageData } from '../src/lib/modules/notification/push/push.worker';

declare const self: ServiceWorkerGlobalScope;

function appWindowClients(): Promise<readonly WindowClient[]> {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => clients.filter((client) => new URL(client.url).origin === self.location.origin));
}

async function openPushNotificationClick(payload: DbxFirebasePushPayload, link: string | undefined): Promise<void> {
  const windows = await appWindowClients();
  const target = windows.find((x) => x.focused) ?? windows.find((x) => x.visibilityState === 'visible') ?? windows[0];

  if (target) {
    const focused = await target.focus().catch(() => target);
    const message: DbxFirebasePushWorkerMessage = { dbxFirebasePush: 1, type: 'click', payload, link };
    focused.postMessage(message);
  } else if (link) {
    await self.clients.openWindow(link);
  }
}

// 1. Click handling. Registered before getMessaging() so it runs before the SDK's own notificationclick listener.
self.addEventListener('notificationclick', (event) => {
  const fcmMsg = (event.notification?.data as { readonly [DBX_FIREBASE_FCM_MSG_NOTIFICATION_DATA_KEY]?: unknown } | undefined)?.[DBX_FIREBASE_FCM_MSG_NOTIFICATION_DATA_KEY];
  const payload = fcmMsg != null && !event.action ? dbxFirebasePushPayloadFromFcmMessageData(fcmMsg) : undefined;

  if (payload) {
    event.stopImmediatePropagation();
    event.notification.close();
    const link = dbxFirebasePushLinkForPayload({ ...payload, notification: (fcmMsg as { readonly notification?: { readonly click_action?: string } }).notification }, self.location.origin) ?? undefined;
    event.waitUntil(openPushNotificationClick(payload, link));
  }
});

// 2. Activate updated workers promptly. The worker's scope controls no pages, so there is nothing to claim.
self.addEventListener('install', () => {
  void self.skipWaiting();
});

// 3. Messaging. Skipped when the config is missing; the click handler above still works.
const config = dbxFirebaseMessagingServiceWorkerConfigFromSearch(self.location.search);

if (config) {
  const messaging = getMessaging(initializeApp(config));

  // 4. Background messages: the OS notification is shown by the SDK. Forward the payload to every app window.
  onBackgroundMessage(messaging, (payload) => {
    const message: DbxFirebasePushWorkerMessage = { dbxFirebasePush: 1, type: 'received', payload: payload as DbxFirebasePushPayload };
    void appWindowClients().then((windows) => windows.forEach((x) => x.postMessage(message)));
  });
}
