# Push notifications: delivery check

`notificationPushSendService` carries its own `healthCheckService`
(`notificationPushSendServiceHealthCheckService`), so the PUSH method joins the NotificationUser
delivery check ("Check Delivery") as soon as the app configures push. With no `pushSendService`, PUSH
reports as not configured, as before. `NOTIFICATION_HEALTH_CHECK_VERSION` is 2, so checks stored before
this release read as out of date until re-run.

## The target

The PUSH target is the user's `pd` device ids. With none, the check reports `NO_DELIVERY_TARGET`
(ERROR): "Push notifications aren't turned on for any of your devices." — fix: "Turn them on from the
device you want them on."

## Issue codes

The FCM-specific codes are `FcmNotificationHealthCheckIssueCode` in `@dereekb/firebase`, so a browser
can present them without re-declaring the strings.

| Code | Status | When |
|---|---|---|
| `fcmDeviceUnregistered` | ERROR | A probe or push found the device unregistered (`UNREGISTERED` / `NOT_FOUND`); it was removed. |
| `fcmSenderMismatch` | ERROR | The device was registered under another Firebase project (e.g. a preview build); it was removed. |
| `fcmCredentialError` | ERROR | FCM rejected the server's or the web push credentials (`THIRD_PARTY_AUTH_ERROR`, `UNAUTHENTICATED`, `PERMISSION_DENIED`). Pushes fail for everyone until fixed. |
| `fcmQuotaExceeded` | WARNING | The FCM sending quota was exceeded. |
| `fcmDeviceFailing` | WARNING | A device's last push failed after its last success (`lfat` newer than `lsat`). |
| `fcmProbeNotAcknowledged` | UNKNOWN | FCM accepted the test push but the browser did not confirm it showed it within the timeout. |
| `fcmProbeTargetNotFound` | WARNING | `probeTargets` named none of the user's devices; nothing was sent. |
| `fcmRecentDeliverySuccess` | OK | FCM accepted a push to one of the user's devices within the last 30 days. |

The shared codes also apply: `PROBE_DELIVERED` (OK once acknowledged; UNKNOWN when the service runs in
dry-run mode) and `PROBE_DISPATCH_FAILED` (ERROR when every probe send failed).

## Probe → ack → timeout

1. **Send.** `healthCheck({ sendProbe: true, methods: [PUSH], probeTargets?: [deviceId] })` sends one
   visible test push to `probeTargets ∩ pd`, or to every device when `probeTargets` is unset. Its
   `data.dbxProbe` is a freshly minted probe id. Any accepted send stores a PENDING probe
   `{ id, at, s, tg: the probed device ids joined by ",", d: the first FCM message name }`. If every
   send failed, the probe is stored untrackable with ERROR plus the cause issue, and gone devices are
   pruned and logged as in the send table. When the test went to this browser alone and found its device
   gone, the browser turns its push state off as well (`applyTestResult`, see `client`).
2. **Ack.** The page that receives the push (foreground `onMessage`, or the service worker forwarding
   to an open tab) calls
   `healthCheck({ verifyPendingProbesOnly: true, methods: [PUSH], acknowledgedProbeIds: [probeId] })`.
   An ack naming a pending probe of a requested method **skips the 15-second verify throttle**, since
   the dispatch run just stamped `vat`. The service settles it: OK + `PROBE_DELIVERED`, and `lpat` on
   the probed devices.
3. **Timeout.** With no ack within `probe.timeoutMinutes` (default 3,
   `DEFAULT_NOTIFICATION_PUSH_PROBE_TIMEOUT_MINUTES`) the probe resolves to UNKNOWN +
   `fcmProbeNotAcknowledged` — never ERROR, because FCM did accept it. Before then it stays PENDING.
   An ack of a different probe id is ignored.
   A dead subscription FCM still accepts ends here (see **Known limit** in `server`); the fix is to turn push
   notifications off and on again from that device.

**How the browser acks** (`@dereekb/dbx-firebase`, see `client`): `DbxFirebasePushNotificationService` acks
every received push carrying `dbxProbe` once per tab, whether it arrived in the foreground or was
forwarded by the service worker from the background, swallowing errors; a foreground probe shows "Test
notification received". It keeps the received ids for 10 minutes, and the delivery-check store's PUSH
verification polls send them again as `acknowledgedProbeIds`, so an ack that a racing poll overwrote
(the stored check is not written in a transaction) is re-applied. Unknown ids are ignored.

`resolveNotificationPushHealthCheckProbe({ pendingProbe, acknowledgedProbeIds, now, timeoutMinutes })`
is the pure resolver behind steps 2 and 3. The per-method probe throttle (5 minutes by default) is
unchanged.

## `probeTargets` is self only

Device ids are only meaningful to their owner. A `probeTargets` entry that is not one of the user's own
`pd` ids is dropped; when none remain, nothing is sent and the check reports `fcmProbeTargetNotFound`.
This keeps "send a test to this browser" from reaching another user's device.
