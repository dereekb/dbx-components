# Push notifications: server

## Wiring

1. **List PUSH on the template types that should push** (`userConfigurableDeliveryMethods` or
   `forcedDeliveryMethods` in the app's `NotificationTemplateTypeInfo` record).
2. **Give the send service a `pushSendService`:**

   ```ts
   const pushSendService = notificationPushSendService({
     context: firebaseServerActionsContext,
     sender: fcmHttpV1SenderForFirebaseAdminApp(firebaseApp),
     baseUrl: envService.appUrl,
     dryRun: process.env['NOTIFICATION_PUSH_DRY_RUN'] === 'true',
     defaults: { icon: 'https://app.example.com/assets/icon-192.png' }, // optional: icon, ttl, urgency
     probe: { title: 'Test notification', timeoutMinutes: 3 } // optional delivery check probe copy
   });
   ```

   Use `ignoreSendNotificationPushSendService()` to accept registrations without sending, and leave it
   unset in the test environment (specs install one with `memoryFcmSender()`).
3. **Add the three device handlers** on the NotificationUser model (`registerPushDevice`,
   `updatePushDevice`, `removePushDevice`), each loading the document with `roles: 'update'` and
   calling `notificationActions.registerNotificationUserPushDevice(data)` /
   `updateNotificationUserPushDevice(data)` / `removeNotificationUserPushDevice(data)`. Register and
   update take `(notificationUserDocument, request.auth?.uid)` — the action enforces self-only.
4. **Schedule the cleanup:** `notificationActions.cleanupStaleNotificationPushDevices()` in the
   notification schedule (the demo runs it hourly; 500 devices per run by default).
5. **Complete the console setup** (`dbx-claude-ref { ref: 'dbx-push-notifications', doc: 'setup' }`).

The `npd` collection is server-only and built from the context's `firestoreContext`: it needs no
Firestore rules block, no client collection and no extra DI provider.

## Content

Every push is a visible notification (`webpush.notification`); there are no silent pushes.

| Field | Source |
|---|---|
| title | `pushContent.title`, else `(textContent ?? content).title` |
| body | `pushContent.body`, else `(textContent ?? content).openingMessage` |
| link | `pushContent.link`, else `(textContent ?? content).actionUrl`, else `content.actionUrl` |
| data | `{ dbxNid, dbxType }` plus `pushContent.data`; probes add `dbxProbe` |
| TTL / urgency | 86400 s / `normal` by default (`defaults`); probes use 300 s / `high` |

A relative link resolves against `baseUrl`; a link on another origin falls back to `baseUrl`. A
template sets push-specific copy with `pushContent` on its `NotificationMessage`;
`notificationMessageUnlistedDeliveryMethods` reports PUSH when a message carries `pushContent` for a type that
does not list PUSH.

TEXT is allowlisted the same way: a type texts only when it lists TEXT (see
[Which notification types send texts](../../../../nestjs/twilio/SETUP.md#which-notification-types-send-texts)).

## The decision rule

`resolveNotificationUidRecipientDelivery` receives the type's delivery methods
(`templateTypeDeliveryMethods`). PUSH is off with source `NOT_SENT_BY_TEMPLATE_TYPE` when the type
does not list it (or the input is unset), after suppression. A listed type is on by default unless the
type sets `onlySendToExplicitlyEnabledRecipients`; the user turns it off per type with `sp: false` or
everywhere with PUSH in `gc.dm`. Exhaustive switches over `NotificationDeliveryMethodDecisionSource`
must handle the new source.

## Send

For each notification the send loop collects the recipients' `pd` device ids (minus `psr`), and the
service loads their `npd` docs. A missing device, or one now owned by another user, is ignored and
dropped from the recipient's `pd`. It sends one FCM message per device in chunks of 500 and classifies
the answers (`classifyNotificationPushSendResults`):

| FCM result | Device | Notification |
|---|---|---|
| success | `sc` +1, `lsat` | device id added to `psr` |
| `UNREGISTERED`, `NOT_FOUND`, `SENDER_ID_MISMATCH` | **removed** (`npd` + `pd` entry) | ignored |
| `INVALID_ARGUMENT`, when the same recipient's push succeeded on another device | **removed** | ignored |
| `INVALID_ARGUMENT`, otherwise (a payload problem) | kept; `fc` +1, `lfat`, `lfc` | ignored; `ps = BUILD_ERROR` when every push failed this way |
| `THIRD_PARTY_AUTH_ERROR`, `UNAUTHENTICATED`, `PERMISSION_DENIED` | kept | `ps = CONFIG_ERROR` (terminal) |
| `QUOTA_EXCEEDED`, `UNAVAILABLE`, `INTERNAL`, timeout, network | kept; `fc` +1, `lfat`, `lfc` | failed → `SENT_PARTIAL`, retried by the send loop; `psr` skips devices already pushed |

`ps = NO_TRY` when there is no `pushSendService`, the type does not send PUSH, or `maxRecipients` is
exceeded; `ps = SENT` when nothing is left to push. Counter and timestamp writes are best effort
(batched, logged, never failing the send). Targets never appear in `pd`, health checks, the
notification, results or logs.

**Known limit:** a `200` means FCM accepted the push, not that it arrived. For Safari and iOS, Apple does
not guarantee an error for a dropped subscription, and delays the error on purpose when there is one
([WebKit bug 249766](https://bugs.webkit.org/show_bug.cgi?id=249766), comment 2). No send result, count or
waiting time shows such a device, so do not add a prune rule for it. The browser repairs it when the app is
next opened or shown (see `client`); until then its pushes are lost and `sc` / `lsat` keep counting them.

### What is logged

Every push FCM does not accept is logged with `console.warn`, for notifications (`"source":"notification"`)
and delivery-check tests (`"source":"test"`) alike (`logNotificationPushRejections`):

- **Device removed:** one line per device, because its record is deleted with its history.

  ```
  notificationPushSendService(): FCM rejected a push, removing its device: {"code":"UNREGISTERED","source":"test","deviceId":"…","uid":"…","label":"Safari on iPadOS","platform":"w","registeredSecondsAgo":27,"refreshedSecondsAgo":27,"lastSuccessSecondsAgo":null}
  ```

  `lastSuccessSecondsAgo: null` means FCM never accepted a push to it. A device removed seconds after it
  registered points at the browser's registration; one removed after weeks is usually an uninstall.
- **Device kept** (quota, outage, credentials, payload): one line per send with a count per code. Each kept
  device records its own `lfc` / `lfat`.

  ```
  notificationPushSendService(): FCM did not accept 3 push(es), keeping their devices: {"source":"notification","codes":{"QUOTA_EXCEEDED":2,"UNAVAILABLE":1}}
  ```

## Counts

The library records the data; the app picks the view.

- **Opt-ins:** `notificationUsersWithPushDevicesQuery()` (`pdc > 0`) with `count()`; device `cat` for
  new opt-ins per period; subtract users with PUSH in `gc.dm` for "reachable".
- **Deliveries:** per device `sc` / `fc`, `lsat` / `lfat` / `lfc`, `lpat`; per notification `ps` /
  `psr`, and `sendPushNotificationsResult` in `onSendAttempted` / `onSendSuccess`.
- FCM accepting a push is not proof it was shown. Only an acknowledged delivery-check probe proves that.
  A "reached" number built on `lsat` counts accepted pushes, so it includes dead devices.

## Cleanup

`cleanupStaleNotificationPushDevices({ staleAfterDays?, maxDevices? })` removes devices whose `rat`
is older than `NOTIFICATION_PUSH_DEVICE_STALE_DAYS` (270, FCM's documented Android expiry; web has none
documented), at most 500 per run, keeping each owner's `pd` / `pdc` in step. `rat` tracks app opens
(the client refreshes at most daily), not FCM reachability.

## Transport: FCM HTTP v1 over REST

`fcmHttpV1SenderForFirebaseAdminApp(app, config?)` posts
`{ message: { fid | token, webpush, data }, validate_only }` to
`https://fcm.googleapis.com/v1/projects/<id>/messages:send` with the Admin app's access token (cached,
refreshed 5 minutes before expiry). It parses FCM's own `FcmError` detail into `FcmErrorCode`, falls
back to the API status and then the HTTP status, honours `Retry-After`, retries a network error or a
500 / 503 once, and keeps results in input order with at most 50 requests in flight.

**Why REST, not `firebase-admin` messaging:** sending to a Firebase Installation ID (`message.fid`)
needs `firebase-admin` ≥ 14.1, which `firebase-functions-test` cannot install alongside yet and which
would force a dbx-components major. The REST sender sends the same body to the same endpoint with the
same credential, and reads FCM's error codes itself. Putting the FID in admin 13's `token` field was
rejected: if FCM ends that transition, every send would come back unregistered and the prune rules
would delete every device. `FcmSender` is an interface, so an admin-14 `sendEach()` implementation can
replace the REST one later without changing stored data.

For tests, `memoryFcmSender()` (`@dereekb/firebase-server/test`) implements `FcmSender` in memory.
