---
name: dbx-push-notifications
description: "FCM web push as the PUSH notification delivery method of the dbx-components notification system (`@dereekb/firebase-server` + `@dereekb/firebase`; this doc ships with `@dereekb/firebase-server`). Covers the server lever: wiring `pushSendService` into an app's `NotificationSendService` with `notificationPushSendService({ context, sender, baseUrl })` (or `ignoreSendNotificationPushSendService()`), the FCM HTTP v1 sender `fcmHttpV1SenderForFirebaseAdminApp` / `fcmHttpV1Sender` and its `FcmErrorCode`s, `memoryFcmSender` for tests, the rule that only template types listing PUSH push (`NOT_SENT_BY_TEMPLATE_TYPE`), the server-only `NotificationPushDevice` (`npd`) registry and the `NotificationUser.pd` / `pdc` summary, the `registerPushDevice` / `updatePushDevice` / `removePushDevice` actions (self-only register, `NOTIFICATION_USER_PUSH_DEVICE_NOT_SELF`, `NOTIFICATION_PUSH_NOT_CONFIGURED`, opt-in via `optInTemplateTypes`), `cleanupStaleNotificationPushDevices`, the FCM error → action table (prune on UNREGISTERED / SENDER_ID_MISMATCH, CONFIG_ERROR on THIRD_PARTY_AUTH_ERROR), counts (`notificationUsersWithPushDevicesQuery`, `sc` / `fc`, `ps` / `psr`), Firebase console + IAM setup (Cloud Messaging API, FCM Registration API, Web Push certificate / VAPID key, `NOTIFICATION_PUSH_DISABLED`, `NOTIFICATION_PUSH_DRY_RUN`), and the PUSH delivery check: `probeTargets`, `acknowledgedProbeIds`, the probe → ack → timeout flow and the `fcm*` issue codes (`fcmDeviceUnregistered`, `fcmSenderMismatch`, `fcmDeviceFailing`, `fcmCredentialError`, `fcmQuotaExceeded`, `fcmProbeNotAcknowledged`, `fcmProbeTargetNotFound`, `fcmRecentDeliverySuccess`). Also the browser client in `@dereekb/dbx-firebase`: `DbxFirebasePushDeviceService`, `DbxFirebasePushNotificationService`, `DbxFirebaseMessagingService`, `provideDbxFirebaseNotifications({ push })`, the `dbx-firebase-messaging-sw.js` service worker, `vapidKey`, the `dbx-firebase-push-notification-*` components (enable button, prompt, device status, device list, item view), the before-logout hook, and PUSH in the settings and delivery-check UI."
---

# Push notifications (FCM web push)

`PUSH` is the fourth notification delivery method, beside email, text and the in-app notification
summary. The server sends one Firebase Cloud Messaging (FCM) web push per registered browser, using
the FCM HTTP v1 API and the Firebase Admin app's own credential.

**Docs:** this file ships inside `@dereekb/firebase-server` (`refs/dbx-push-notifications/REF.md`), so it
matches the installed version. The human entry point is
`packages/firebase-server/model/src/lib/notification/push/SETUP.md` in dbx-components; it links here.

## The lever

An app turns push on by giving its `NotificationSendService` a `pushSendService`:

```ts
import { fcmHttpV1SenderForFirebaseAdminApp } from '@dereekb/firebase-server';
import { notificationPushSendService } from '@dereekb/firebase-server/model';

const pushSendService = notificationPushSendService({
  context: firebaseServerActionsContext, // its firestoreContext + notificationUserCollection
  sender: fcmHttpV1SenderForFirebaseAdminApp(firebaseApp),
  baseUrl: 'https://app.example.com' // push links resolve against it
});

const notificationSendService: NotificationSendService = { emailSendService, textSendService, notificationSummarySendService, pushSendService };
```

With no `pushSendService`, behaviour is unchanged: every notification records `ps` as `NO_TRY` and
device registration is refused. `ignoreSendNotificationPushSendService()` accepts registrations but
sends nothing (useful for local runs without credentials).

## Which template types push

PUSH is sent only for a template type that **lists PUSH** in its `userConfigurableDeliveryMethods` or
`forcedDeliveryMethods`. `DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS` leaves PUSH out, so
each app opts types in one by one. A type that does not list it resolves PUSH as off with the decision
source `NOT_SENT_BY_TEMPLATE_TYPE`, in the shared decision engine
(`resolveNotificationUidRecipientDelivery`), so the send pipeline and the delivery check agree. For a
listed type PUSH is on by default (like email), turned off per user with `gc.c[T].sp: false` or
globally with PUSH in `gc.dm`.

## The device model

- **`npd` (`NotificationPushDevice`)** — a server-only root collection in `@dereekb/firebase-server/model`
  (no Firestore rules match, no client collection). The doc id is `sha256Hex(target)`
  (`notificationPushDeviceIdForTarget`), so one browser install is one document, and registering it
  under another user transfers it. It holds the target (`tg`, a Firebase Installation ID by default),
  its kind `k`, platform `p`, origin `o`, label `n`, the owner `uid`, `cat` (registered), `rat` (last
  refreshed), and the delivery diagnostics `sc` / `fc` / `lsat` / `lfat` / `lfc` / `lpat`.
- **`NotificationUser.pd`** — the client-visible summary `{ i, n?, p, o?, cat, rat }` with **no target**,
  plus `pdc` = `pd.length` (queryable with `count()`). Only the device helpers write it, always in the
  same transaction as `npd`.
- **`Notification.psr`** — device ids already pushed for that notification, so a retry only pushes the
  devices that failed.

## The lifecycle

1. **Register** (`registerPushDevice`): self-only — the caller must be the NotificationUser, admins
   included (`NOTIFICATION_USER_PUSH_DEVICE_NOT_SELF`). Refused with `NOTIFICATION_PUSH_NOT_CONFIGURED`
   when the app has no `pushSendService`. It removes PUSH from `gc.dm` and sets `sp: true` for each
   `optInTemplateTypes` entry that lists PUSH. `previousDeviceId` replaces the browser's old device: a
   browser that reconfigures, or turns push on again, starts over with a new FID and so a new device id.
   At most `NOTIFICATION_USER_PUSH_DEVICE_MAX` (10) devices per user; the 11th evicts the least
   recently refreshed.
2. **Update** (`updatePushDevice`): self-only; refreshes `rat` when the app opens (at most daily).
3. **Remove** (`removePushDevice`): owner or admin; idempotent (`removed: false` when already gone).
4. **Prune**: FCM `UNREGISTERED` / `NOT_FOUND` / `SENDER_ID_MISMATCH` removes the device at once and logs
   the code and the device's age, never the target. The browser finds out on its next load or test push.
   `cleanupStaleNotificationPushDevices` removes devices not refreshed for 270 days (500 per run);
   schedule it with the app's other notification maintenance.
   A dropped subscription may never be reported by FCM, so its device can stay until the browser repairs it.

## Sub-docs

Fetch one with `dbx-claude-ref { ref: 'dbx-push-notifications', doc: '<key>' }`.

| Key | Covers |
|---|---|
| `setup` | Firebase console + IAM setup per project, the Web Push certificate (VAPID key), env vars, quotas, testing without an FCM emulator |
| `server` | Wiring, content mapping, the template-type rule, the FCM error → action table, counters and counts, cleanup scheduling, the REST transport |
| `delivery-check` | The PUSH delivery check: issue codes, `probeTargets`, the probe → ack → timeout flow, the verify-window bypass |
| `client` | The browser half in `@dereekb/dbx-firebase`: the app checklist (`vapidKey`, `push` config, the worker asset and header), the three services and device states, enable from a click, starting over, time limits, the silent paths, the logout hook, received-push handlers, placements, settings and delivery-check integration, iOS, the worker, testing, troubleshooting |

The browser half (registering a device, the service worker, the PUSH settings and delivery-check UI)
ships in `@dereekb/dbx-firebase`; see `client`.
