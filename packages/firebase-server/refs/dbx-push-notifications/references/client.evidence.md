# Push notifications: browser client evidence

## Push recovery in Safari (push lab, "Run only the dead subscription cases")

- Date: 2026-12-29 local (2026-12-30T03:23Z)
- Browser and machine: Safari 26.5, macOS 26.5.1
- Firebase project: `hellosubs-staging` (non-production)
- Build commit: `80471111a` (includes `adb62e636`, the recovery fix)
- Command: `node tools/push-lab/push-lab.mjs --config=<config file>`, then one click at http://localhost:9019
- Captures (local, not committed): `.tmp/push-lab/2026-12-30T03-23-38-876Z.json`, `.tmp/push-lab/evidence-run.log`
- Permission: `granted`

The times below are the measured seconds since registration. A send that does not arrive is waited on
before the next one, so the dead case ran at 0, 12, 22, 33 and 70 s instead of 0, 5, 15, 30 and 70 s.

| Check | Verdict | Result |
|---|---|---|
| A. A dead device receives pushes after starting over | PASS | All 5 sends arrived (0, 5, 15, 30, 70 s; 299 to 547 ms). |
| B. FCM answers `UNREGISTERED` or `NOT_FOUND` for a dropped subscription | **FAIL** | All 5 sends answered `200 OK` (0 to 70 s) and none arrived. |
| C. Deleting the old registration | accepted | `DELETE fcmregistrations 200` after the dead subscription answered `200 OK`; no refusal. |
| D. The new subscription survives starting over | PASS | The sends at 15, 30 and 70 s after starting over arrived. |

Limits of this run:

- B was observed for 70 s only. Whether FCM answers `UNREGISTERED` later was not tested. No longer run
  would settle it: Apple does not guarantee a `410` for a dropped subscription, and delays it on purpose
  when there is one ([WebKit bug 249766](https://bugs.webkit.org/show_bug.cgi?id=249766), comment 2). No
  bound exists, so B is not a check a fix can pass.
- The lab makes the subscription dead with the page's own `unsubscribe()`. A subscription dropped by
  Safari or Apple itself was not tested.
- C: FCM had not marked the registration gone (it still answered `200 OK`), so deleting a registration
  FCM already removed was not exercised.
- D rests on arrivals; `getSubscription()` was not read directly.
- The tab was logged `hidden` from +12 s of the dead case on, which covers every send of the
  started-over case. Those pushes still arrived.
