# Push notifications: the browser client

The client half lives in `@dereekb/dbx-firebase` (`src/lib/modules/notification/push/`). It registers
the current browser as a push device, receives pushes in the foreground and from the service worker,
and adds PUSH to the notification settings and the delivery check. It talks to the server only through
the NotificationUser actions described in `server` (`registerPushDevice` / `updatePushDevice` /
`removePushDevice`, `healthCheck`).

The client uses the Firebase Installations (FID) APIs of `firebase/messaging` (`register` /
`onRegistered` / `unregister` / `onUnregistered`), never `getToken`. The FID is the device target; the
device id is `sha256Hex(FID)`.

## App checklist

1. **VAPID key per environment.** Generate the Web Push certificate in each Firebase project (see
   `setup` § 2) and set its public key on the environment's Firebase options:
   `firebase: { ..., vapidKey: '<public key>' }` (`DbxFirebaseAppOptions.vapidKey`). Staging and prod
   keys differ. `push.vapidKey` overrides it. Without a key the device state is `disabled`
   (`missingVapidKey`) and the UI says push is not set up for this build; settings still list devices.
2. **Provide push.** Pass `push` to the notifications config:

   ```ts
   provideDbxFirebase({
     notifications: {
       ...,
       push: {
         optInTemplateTypes: [JOB_ALERT_TEMPLATE_TYPE], // turned on by the enable button
         handlers: [{ notificationTemplateType: JOB_ALERT_TEMPLATE_TYPE, onReceived: (push) => jobStore.refresh() }]
       }
     }
   });
   ```

   Preview builds that run against another Firebase project set `push: { enabled: false }`, which
   provides no push services at all (a preview registering against the prod sender fails with
   `SENDER_ID_MISMATCH`).
3. **Serve the worker from the site root.** Add the asset entry to the app's `project.json`:

   ```json
   { "glob": "dbx-firebase-messaging-sw.js", "input": "node_modules/@dereekb/dbx-firebase/assets", "output": "/" }
   ```

   If the app already copies `@dereekb/dbx-firebase/assets` elsewhere, add
   `"ignore": ["dbx-firebase-messaging-sw.js"]` to that entry.
4. **No-cache header** in `firebase.json` hosting, so a new worker is picked up on the next visit:

   ```json
   { "source": "/dbx-firebase-messaging-sw.js", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] }
   ```

5. **Place the asks** at the app's high-intent moments: `dbx-firebase-push-notification-enable-button`
   (e.g. "Get job alerts" in Settings › Notifications) and `dbx-firebase-push-notification-prompt`
   (a dismissible soft ask after an action that makes alerts useful).

The server half (`pushSendService`, see `server`) must already be wired, or registration fails with
`NOTIFICATION_PUSH_NOT_CONFIGURED`.

## The three services

All are provided only when `push` is configured and `enabled !== false`.

| Service | Role |
|---|---|
| `DbxFirebaseMessagingService` | The SDK and worker seam. Loads `firebase/messaging` lazily through `DBX_FIREBASE_MESSAGING_API_LOADER`, registers the worker (`updateViaCache: 'none'`), and wraps `register` / `unregister` with a timeout. Errors are `DbxFirebasePushError` (`missing-app-config-values`, `missing-vapid-key`, `failed-service-worker-registration`, `unsupported-browser`, `registration-timeout`). |
| `DbxFirebasePushDeviceService` | Registers this browser for the signed-in user. `state$` / `stateSignal` / `currentDeviceId$`; `enable()`, `reconfigure()`, `disable()`, `requestPermission()`. |
| `DbxFirebasePushNotificationService` | Pushes reaching the browser: the `notifications$` stream, the per-template-type handler registry (`registerHandler`, `registerDefaultHandler`), the foreground snackbar, click navigation and probe acknowledgement. |

### Device states

`disabled` (no VAPID key) · `unsupported` (no Push API) · `installRequired` (iOS Safari tab; push only
works from the Home Screen app) · `default` (permission not asked) · `denied` · `grantedNotRegistered`
· `registered` · `error`. `dbxFirebasePushErrorMessage()` turns an error into user-facing text, and
`dbxFirebasePushReadableError()` wraps it as a `ReadableError` for an action's error handler.

### Enable from a click

Safari only shows the permission prompt from a user gesture, so `Notification.requestPermission()` is
the first statement of the click handler. The enable button and the prompt do this inside a `dbxAction`
handler, which runs in the click's call stack (`dbxActionButton` → `trigger()` → `dbxActionValue` →
handler are all synchronous), and report failures with `dbxActionSnackbarError` through
`dbxFirebasePushReadableError()`, so a failure shows once, for the button that was clicked. A custom
button does the same: `deviceService.enable({ placement, optInTemplateTypes, permission:
deviceService.requestPermission() })` with the permission promise started synchronously. Do not put a
confirm dialog (`dbxActionConfirm`), a value getter that waits, or anything else asynchronous in front
of it. Enable creates the NotificationUser if needed, then registers the device with its label, origin,
platform `WEB` and `optInTemplateTypes`.

### The silent paths

Per-browser memory (`dbxpush` storage, falling back to in-memory) remembers the registration. On load
the service refreshes it with `updatePushDevice` at most once per `refreshIntervalHours` (24). It never
re-registers on its own when:

- the device is missing from `pd` or the server says `NOT_FOUND` (removed elsewhere, by an admin or by
  eviction): the state becomes `grantedNotRegistered`;
- PUSH is in the user's `gc.dm` (push off account-wide), since registering always turns it back on.

An FID rotation (`onRegistered` with a new FID) re-registers with `previousDeviceId` and carries the
label over. Permission revoked in the browser removes the device.

### The logout hook

`DbxFirebaseAuthService.registerBeforeLogOutHook(hook)` runs hooks in parallel before sign-out (5 s cap,
errors swallowed). Push uses it to remove the device and unregister, and marks it to restore: the same
user's next login registers silently (without `optInTemplateTypes`). Another user signing in while the
browser is still registered calls `unregister()` so the previous user's pushes stop.

## Received pushes

A push maps to `DbxFirebasePushNotification` (`notificationId`, `notificationTemplateType`, `probeId`,
title, body, link, `data`). `dbx-firebase-push-notification-item-view` renders it as a
`NotificationItem` through `dbx-firebase-notificationitem-view`, so each type's registered item widget
shows pushes too. The item's `d` is not filled from push data (it is strings only); a handler's
`toNotificationItem` can build it.

- **Foreground** (visible tab): a snackbar with the item view plus View/Dismiss. `foreground: 'none'`
  globally or per handler turns it off; a function takes over.
- **Background**: the service worker shows the system notification and forwards the message to every
  open window, which calls `onReceived`.
- **Click**: a handler's `onClick` returning true skips navigation. Otherwise a same-origin link
  navigates in-app (`DbxUIRouterService` URL routing or `DbxRouterService`), another origin uses
  `location.assign`. `push.navigate` replaces the default.

## Placements and integration

- `dbx-firebase-push-notification-enable-button` — `placement`, `optInTemplateTypes`, `text`,
  `reconfigureText`. Shows install steps for `installRequired`.
- `dbx-firebase-push-notification-prompt` — the soft ask, keyed by uid + `placement`. Hidden for 14 days
  after the first dismissal, 60 days after the second, never after 3 (`push.prompt`).
- `dbx-firebase-push-notification-device-status` / `-device-list` — this browser's state, and the user's
  registered devices with remove.
- **Settings:** with push configured, the notification settings add a PUSH column and switch for types
  listing PUSH (an app's explicit `deliveryMethods` / `switchableDeliveryMethods` win). Like TEXT, the
  switch needs at least one device; without one, a device panel offers "Turn on for this device".
- **Delivery check:** PUSH targets are device ids, shown as device labels with "(this browser)". The
  test goes only to this browser (`probeTargets`) when the viewer is the user and this browser is
  registered, otherwise to every device. The device list renders below the report.
- **Analytics** (through `DbxAnalyticsService` when provided, with `placement` and os/browser/device/
  standalone): `Push Prompt Shown`, `Push Prompt Accepted`, `Push Prompt Dismissed`,
  `Push Permission Denied`, `Push Enabled`, `Push Disabled`.

## iOS

Web push on iOS/iPadOS works only from a Home Screen web app (iOS 16.4+). In a Safari tab the state is
`installRequired`, and the enable button, prompt and device status show Add to Home Screen steps. The
app needs a web manifest with `display: standalone`.

## The worker

`dbx-firebase-messaging-sw.js` is built from `packages/dbx-firebase/sw/messaging.sw.ts` with esbuild and
committed to `packages/dbx-firebase/src/assets/`; the `build-messaging-sw` target regenerates it before
every library build. Its banner records the `firebase` version it bundles, and a spec fails when that
drifts from the installed SDK. The worker:

1. handles `notificationclick` itself (registered before `getMessaging()`): it focuses an open app
   window and posts the link for in-app navigation, else opens the link;
2. reads the Firebase config from its URL query (`dbxFirebaseMessagingServiceWorkerUrl`);
3. forwards background messages to every window client.

Regenerate by hand with:

```sh
npx tsc -p packages/dbx-firebase/sw/tsconfig.json && node packages/dbx-firebase/sw/build-messaging-sw.mjs
```

## Testing

Provide a fake `DBX_FIREBASE_MESSAGING_API_LOADER` returning an object with the
`DbxFirebaseMessagingApi` functions; nothing touches FCM. The worker protocol, prompt backoff, logout
hooks and delivery-check params are pure functions with their own specs.

## Troubleshooting

| Symptom | Cause |
|---|---|
| `failed-service-worker-registration`, the worker URL returns HTML | The asset entry is missing, so the SPA fallback serves `index.html`. |
| `missing-app-config-values` | The Firebase options lack `projectId` / `apiKey` / `appId` / `messagingSenderId`. |
| Device pruned at once with `SENDER_ID_MISMATCH` | The browser registered against another Firebase project (a preview build); use `enabled: false` there. |
| State `denied` | The user blocked notifications; only the browser's site settings can undo it. |
| `NOTIFICATION_PUSH_NOT_CONFIGURED` | The server has no `pushSendService`. |
