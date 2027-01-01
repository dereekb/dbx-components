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

All, and the `DbxFirebasePushNotificationPopupService` (see "Popups"), are provided only when `push` is configured and `enabled !== false`.

| Service | Role |
|---|---|
| `DbxFirebaseMessagingService` | The SDK and worker seam. Loads `firebase/messaging` and `firebase/installations` lazily through `DBX_FIREBASE_MESSAGING_API_LOADER`, registers the worker (`updateViaCache: 'none'`), creates the browser's push subscription itself, and limits how long it waits for each answer. `register()`; `unregister()` (FCM only); `stop()` (also drops the subscription); `reset()` (also replaces the FID); `hasPushSubscription()`. Errors are `DbxFirebasePushError` (`missing-app-config-values`, `missing-vapid-key`, `failed-service-worker-registration`, `unsupported-browser`, `registration-timeout`, `registration-reset-failed`, `permission-timeout`). |
| `DbxFirebasePushDeviceService` | Registers this browser for the signed-in user. `state$` / `stateSignal` / `currentDeviceId$`; `enable()`, `reconfigure()`, `disable()`, `sendTest()`, `requestPermission()`. |
| `DbxFirebasePushNotificationService` | Pushes reaching the browser: the `notifications$` stream, the per-template-type handler registry (`registerHandler`, `registerDefaultHandler`), the foreground popups, click navigation and probe acknowledgement. |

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

### Callables and the FID

An installation is registered with FCM by FID **or** by legacy token, never both; the last one wins. Once `firebase/messaging`
is loaded and notifications are allowed, `firebase/functions` calls the legacy `getToken()` before **every callable**, to send
the `Firebase-Instance-ID-Token` header. That makes FCM answer `UNREGISTERED` for the FID
([firebase-js-sdk#10135](https://github.com/firebase/firebase-js-sdk/issues/10135), open as of `firebase` 13.5.1). Registering the
device and Send test are callables too, so a new device was removed by its first test.

The default loader stops this with `disableFirebaseFunctionsMessagingToken(app)`: callables then send no such header. A custom
`DBX_FIREBASE_MESSAGING_API_LOADER` that loads the real SDK must call it right after importing `firebase/messaging`, and nothing in
the app may call `getToken()`. `push.messaging.spec.ts` checks it against the real SDKs. The push lab makes no callables, so it
cannot show this problem.

A browser that was already hit has a row in `firebase-messaging-store` and none in `firebase-messaging-fid-registration-store`
(IndexedDB `firebase-messaging-database`). If its device is still listed, the next page load registers the FID again.

### Starting over

A registration can stop working without the browser noticing: the push service drops the subscription, or
FCM answers `UNREGISTERED` for the FID. The SDK's own `unregister()` + `register()` does not repair that. It
never calls `PushSubscription.unsubscribe()`, and `register()` does not contact FCM at all while its local
record has the same FID and is under 7 days old. So the client **starts over**
(`DbxFirebaseMessagingService.reset()`), in this order: delete the FCM registration, unsubscribe the browser,
delete the Firebase installation. The next registration has a new subscription and a new FID, and therefore
**a new device id**; `previousDeviceId` makes the server replace the old device.

| Path | What happens |
|---|---|
| `reconfigure()` | Always starts over |
| `enable()` while not `registered` (also after an error) | Starts over if anything is left: the stored memory or a push subscription |
| `enable()` on a browser that never had push | Registers directly |
| `enable()` while `registered` (to opt in more types) | Keeps the registration |
| Page load, or the app becomes visible again, registered, but the subscription is gone | Starts over silently |
| `disable()` | Unregisters **and unsubscribes**; remembers `{ uid, deviceId, registered: false }`, so the next `enable()` starts over |
| Log out, user switch, device removed elsewhere | `unregister()` only; the subscription and FID survive |

FCM and the installations service may each refuse their part, since either one alone makes the SDK contact
FCM again. When both refuse, `reset()` rejects with `registration-reset-failed` instead of reusing the old
registration. Only the subscription of push's own worker scope is dropped, never one held by another worker
of the app.

The FID belongs to the whole Firebase app, not to messaging alone. An app that uses Remote Config,
Performance Monitoring or In-App Messaging gets a new FID there too when push starts over.

### Time limits

Enabling always ends, in success or in a readable error, and never blocks the operations queued behind it:

- each answer from the browser or the SDK: 20 s (`DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT`), then
  `registration-timeout`;
- the permission prompt: 60 s (`DBX_FIREBASE_PUSH_PERMISSION_TIMEOUT`), then `permission-timeout`.

A call that ran out of time is not cancelled and may still finish. Calls that change the registration
therefore run one at a time, and each waits for the one before it even after we gave up on that one. While an
SDK call hangs, every retry ends in the same error until the call settles or the page is reloaded. A hung
`subscribe()` does not block retries, because it runs outside the SDK's own queue. An FID that is reported
late never replaces a newer device.

### The silent paths

Per-browser memory (`dbxpush` storage, falling back to in-memory) remembers the registration. On load
the service refreshes it with `updatePushDevice` at most once per `refreshIntervalHours` (24). It never
re-registers on its own when:

- the device is missing from `pd` or the server says `NOT_FOUND` (removed elsewhere, by an admin or by
  eviction): the state becomes `grantedNotRegistered`;
- PUSH is in the user's `gc.dm` (push off account-wide), since registering always turns it back on.

An FID rotation (`onRegistered` with a new FID) re-registers with `previousDeviceId` and carries the
label over. A browser that is still registered but lost its push subscription starts over and takes the same
path. Permission revoked in the browser removes the device.

That subscription check also runs each time the app becomes visible (`visibilitychange`), because a resumed
Home Screen app does not load again. It is local and does nothing while a subscription exists. It cannot see
a subscription the push service dropped while the browser still reports one: a test push then never arrives,
and Reconfigure is the way out.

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

- **Foreground** (visible tab): a snackbar with the item view plus View/Dismiss, unless `foreground` says otherwise
  (see "Popups" below).
- **Background**: the service worker shows the system notification and forwards the message to every
  open window, which calls `onReceived`.
- **Click**: a handler's `onClick` returning true skips navigation. Otherwise a same-origin link
  navigates in-app (`DbxUIRouterService` URL routing or `DbxRouterService`), another origin uses
  `location.assign`. `push.navigate` replaces the default.

### Popups

`foreground` picks how a push is shown while the app is open. Set it per type on a handler, or for every type on the push config:

| `foreground` | Shows |
|---|---|
| `'snackbar'` (default) | A snackbar. A new one replaces the current one. |
| `'dialog'` | A dialog, for a push the user should not miss. Dialogs are shown one at a time; later ones wait. |
| `'none'` | Nothing |
| `{ type: 'snackbar' \| 'dialog', component?, config? }` | That popup with its own component or Material config |
| `(push) => …` | What the function returns, so one push can differ from others of its type. Return nothing to show none. |

```ts
push: {
  popup: { snackbar: { config: { verticalPosition: 'top' } } }, // defaults for every snackbar; `dialog` works the same
  handlers: [
    { notificationTemplateType: SHIFT_CANCELLED_TYPE, foreground: 'dialog' },
    { notificationTemplateType: PAYDAY_TYPE, foreground: { type: 'snackbar', component: PaydaySnackbarComponent } }
  ]
}
```

The popup's own values win over `push.popup`, which wins over the defaults. A custom component reads a
`DbxFirebasePushNotificationPopupData` (`push`, `item`, `open()`) from `MAT_SNACK_BAR_DATA` or `MAT_DIALOG_DATA`; `open()` does not
close the popup. The default dialog can be closed with Escape or a click outside it; set `config: { disableClose: true }` to require
one of its buttons. It stays open when the app navigates.

`DbxFirebasePushNotificationPopupService` shows the popups, and an app can provide its own subclass. To show a push yourself, call
`DbxFirebasePushNotificationService.showPopup(push, popup?)`.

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
- **Test outcomes:** `sendTest()` resolves with the health check result whether or not the test was sent.
  `dbxFirebasePushTestOutcome(result)` reads it as `sent`, `removed` (the device is gone) or `failed`, with a
  message to show. On `removed`, `applyTestResult(deviceId, result)` turns this browser's state into
  `grantedNotRegistered`, so the UI offers to turn push on again. `sendTest()` and the delivery check's own
  single-device test both call it.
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
`DbxFirebaseMessagingApi` functions, `deleteInstallation` included; nothing touches FCM. A fake
`navigator.serviceWorker` needs `register()` and `getRegistrations()`, both giving a registration with
`scope` (the full URL of the push scope), `active`, `update()` and a `pushManager` with `getSubscription()` and
`subscribe()`. `push.messaging.service.spec.ts` has a fake that also models what the SDK remembers. The worker
protocol, prompt backoff, logout hooks and delivery-check params are pure functions with their own specs.

To check a real browser against a non-production Firebase project, use `tools/push-lab` in dbx-components (see
its README).

## Troubleshooting

| Symptom | Cause |
|---|---|
| `failed-service-worker-registration`, the worker URL returns HTML | The asset entry is missing, so the SPA fallback serves `index.html`. |
| `missing-app-config-values` | The Firebase options lack `projectId` / `apiKey` / `appId` / `messagingSenderId`. |
| Device pruned at once with `SENDER_ID_MISMATCH` | The browser registered against another Firebase project (a preview build); use `enabled: false` there. |
| Device pruned seconds after registering with `UNREGISTERED` | Something created a legacy token for the same installation. See "Callables and the FID". |
| State `denied` | The user blocked notifications; only the browser's site settings can undo it. |
| `NOTIFICATION_PUSH_NOT_CONFIGURED` | The server has no `pushSendService`. |
| `registration-timeout` | The browser or the SDK did not answer within 20 s. Reload the page, then restart the browser. In Chrome, "GCM Client State" stuck at LOADING on `chrome://gcm-internals` means `subscribe()` cannot finish. |
| `permission-timeout` | The permission prompt was not answered within 60 s. It may be only an icon next to the address bar. |
| `registration-reset-failed` | Neither FCM nor the installations service accepted the delete, usually because the browser is offline. |
| Pushes stop although the state is `registered` | Send a test. If the device is gone the state changes and the button turns push on again; otherwise, including when the test is sent but never arrives, Reconfigure. The server log has the FCM code (see `server`). |

## Run evidence

Real-browser runs of push recovery are recorded in `client.evidence.md`.
