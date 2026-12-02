# Push notifications: setup

The single canonical setup checklist for FCM web push. Do it **once per Firebase project**: staging,
preview and production are separate FCM senders, and a device registered under one project is rejected
by another (`SENDER_ID_MISMATCH`, which prunes it).

## 1. Google Cloud APIs

In the Google Cloud console for the Firebase project, enable:

- **Firebase Cloud Messaging API** (`fcm.googleapis.com`) — the HTTP v1 send API the server calls.
- **FCM Registration API** (`fcmregistrations.googleapis.com`) — the browser SDK uses it to register.
- **Firebase Installations API** (`firebaseinstallations.googleapis.com`) — usually on already; the
  device target is the browser's Firebase Installation ID (FID).

## 2. Web Push certificate (VAPID key)

Firebase console → Project settings → Cloud Messaging → **Web configuration** → Web Push certificates →
*Generate key pair*. The **public** key is the client's `vapidKey` (client half). The private half
stays with Firebase; the server never needs it.

## 3. IAM

The runtime service account (the one the Admin app runs as, e.g. the default Cloud Functions / Cloud
Run account) needs permission to send: `cloudmessaging.messages.create`, granted by the
**Firebase Cloud Messaging API Admin** role (`roles/firebasecloudmessaging.admin`) or a broader
Firebase admin role. The sender authenticates with the Admin app's credential
(`app.options.credential.getAccessToken()`). With local gcloud user credentials, also set the
quota project (the `quotaProjectId` option, sent as `x-goog-user-project`).

Missing rights surface as `UNAUTHENTICATED` / `PERMISSION_DENIED` → the notification records
`ps = CONFIG_ERROR` and the delivery check reports `fcmCredentialError`.

## 4. Environment

| Variable | Effect |
|---|---|
| `NOTIFICATION_PUSH_DISABLED=true` | Use `ignoreSendNotificationPushSendService()`: registrations are accepted, nothing is sent. Good for local runs without credentials. (Demo convention; read it in your app's send-service factory.) |
| `NOTIFICATION_PUSH_DRY_RUN=true` | Pass `dryRun: true`: FCM validates every push (`validate_only`) without delivering. (Demo convention.) |
| `GOOGLE_CLOUD_PROJECT` / `GCLOUD_PROJECT` | Fallback project id for `fcmHttpV1SenderForFirebaseAdminApp` when neither its `projectId` option nor `app.options.projectId` is set. |
| `baseUrl` (service config) | The app origin (e.g. the server env's `appUrl`). Relative push links resolve against it; links on another origin fall back to it, because the browser SDK only opens same-origin links. |

## 5. Service worker and hosting (client half)

The browser half ships in `@dereekb/dbx-firebase` (full detail in `client`). Per app:

1. Set the Web Push certificate's public key (§ 2) as `firebase.vapidKey` in each environment; each
   Firebase project has its own.
2. Pass `push: { optInTemplateTypes, handlers? }` to `provideDbxFirebaseNotifications` (or
   `provideDbxFirebase({ notifications })`); `enabled: false` on preview builds.
3. Serve the worker at the site root with the asset entry
   `{ glob: 'dbx-firebase-messaging-sw.js', input: 'node_modules/@dereekb/dbx-firebase/assets', output: '/' }`.
4. Add a `firebase.json` hosting header `Cache-Control: no-cache` for `/dbx-firebase-messaging-sw.js`.
5. Place `dbx-firebase-push-notification-enable-button` / `-prompt`; permission is requested from that click.

## 6. Quotas

FCM HTTP v1 allows roughly 600,000 messages per minute per project. Exceeding it returns
`QUOTA_EXCEEDED`: the push is recorded as failed (`SENT_PARTIAL`), the send loop retries it, and the
delivery check reports `fcmQuotaExceeded`. The sender caps parallel requests (50 by default) and
retries a 500 / 503 / network failure once.

## 7. Testing — there is no FCM emulator

The Firebase emulator suite has no messaging emulator. Instead:

- **Specs:** `memoryFcmSender()` from `@dereekb/firebase-server/test` records every message and lets a
  test script per-target errors. Install it per test with
  `notificationPushSendService({ context, sender: memoryFcmSender(), baseUrl })`.
- **Against real FCM without delivering:** `dryRun: true` (or `NOTIFICATION_PUSH_DRY_RUN=true`).
- **Smoke test the credential:** `fcm.http.smoke.spec.ts` in `@dereekb/firebase-server` runs only with
  `FCM_SMOKE_PROJECT_ID` set and Application Default Credentials available; it dry-runs a send to a
  bogus FID and expects an FCM error, not an auth error.
