# Push lab

Tests browser push end to end against a real Firebase project: a local page registers the browser, and a local server sends to it through FCM. The demo app and API are not involved, so a failure here is in the browser, FCM or how the SDK is used.

It uses the real parts: the bundled `dbx-firebase-messaging-sw.js`, the Firebase SDK calls `DbxFirebaseMessagingService` makes, and `fcmHttpV1Sender`.

```bash
node tools/push-lab/push-lab.mjs             # open http://localhost:9019 in any browser on this machine
node tools/push-lab/push-lab.mjs --chrome    # run every case in a disposable Chrome profile, then exit
```

- Sign in first with `gcloud auth login`, using an account that can send with the project's FCM API.
- Uses the demo's Firebase project. For another one pass `--config=<file.json>` with `{ "firebase": { "apiKey", "projectId", "appId", "messagingSenderId" }, "vapidKey" }`. Do not use a production project.
- Use `localhost`, not an IP address: push needs a secure origin.
- Keep the tab visible while it runs. Running the cases replaces that browser's registration for `localhost:9019`.

Each case sends at 0, 5, 15, 30 and 70 seconds (add `--long`, or use the second button, for up to 15 minutes) and stops after two deliveries in a row, except for the app's earlier reconfigure flow and the dead subscription cases, which always run to the end. The second dead subscription case checks that the browser recovers: it starts over the way Reconfigure does, and its pushes must arrive. The report shows FCM's full answer to each rejected push and is saved in `.tmp/push-lab/`.

"The browser never created a push subscription" means `pushManager.subscribe()` hung. In Chrome, open `chrome://gcm-internals` and look at "GCM Client State".
