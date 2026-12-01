# Push notifications (FCM web push) — Setup

This folder is the server half of the `PUSH` notification delivery method: one Firebase Cloud
Messaging (FCM) web push per registered browser, sent through the FCM HTTP v1 API with the Firebase
Admin app's credential.

The full reference ships with the package as the `dbx-push-notifications` agent doc
([`refs/dbx-push-notifications/REF.md`](../../../../../refs/dbx-push-notifications/REF.md)). This page
is the short path through it; the console checklist is kept in one place,
[`references/setup.md`](../../../../../refs/dbx-push-notifications/references/setup.md).

## 1. What you get

- **`notificationPushSendService`** — the `pushSendService` of your `NotificationSendService`. It
  sends one push per device, prunes devices FCM reports gone, records per-device counters, and brings
  its own delivery check.
- **The device registry** — the server-only `npd` (`NotificationPushDevice`) collection, summarised on
  `NotificationUser.pd` / `pdc` without the push target.
- **Device actions** — `registerNotificationUserPushDevice` (self-only, opts the user in),
  `updateNotificationUserPushDevice`, `removeNotificationUserPushDevice`, and
  `cleanupStaleNotificationPushDevices`.
- **`fcmHttpV1SenderForFirebaseAdminApp`** (`@dereekb/firebase-server`) and **`memoryFcmSender`**
  (`@dereekb/firebase-server/test`).

## 2. Firebase console and IAM

Per Firebase project: enable the Cloud Messaging API and the FCM Registration API, generate the Web
Push certificate (its public key is the client `vapidKey`), and give the runtime service account FCM
send rights. Follow [the setup checklist](../../../../../refs/dbx-push-notifications/references/setup.md).

## 3. Server wiring

```ts
const pushSendService = notificationPushSendService({
  context: firebaseServerActionsContext,
  sender: fcmHttpV1SenderForFirebaseAdminApp(firebaseApp),
  baseUrl: envService.appUrl
});
```

Add it to your `NotificationSendService`, add the `registerPushDevice` / `updatePushDevice` /
`removePushDevice` handlers on the NotificationUser model, and run
`notificationActions.cleanupStaleNotificationPushDevices()` from your notification schedule. The demo
(`apps/demo-api/src/app/common/model/notification/notification.send.service.ts`) shows the
test / disabled / dry-run / live switch. Details:
[`references/server.md`](../../../../../refs/dbx-push-notifications/references/server.md).

## 4. Template types

A notification pushes only when its template type lists `PUSH` in `userConfigurableDeliveryMethods`
or `forcedDeliveryMethods`. Opt types in one by one; the default list leaves PUSH out.

## 5. Verify with the delivery check

Run "Check Delivery" for a user with a registered device and send a PUSH test: FCM accepts it, the
browser acknowledges it, and the check reports `PROBE_DELIVERED`. See
[`references/delivery-check.md`](../../../../../refs/dbx-push-notifications/references/delivery-check.md).

The browser half (registering a device, the service worker, the delivery-check UI) ships in a later
release.
