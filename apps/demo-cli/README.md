demo-cli
=======

The reference `@dereekb/dbx-cli` consumer. Every built-in surface is wired here, so this app doubles
as the worked example a downstream CLI is copied from.

See [`packages/dbx-cli/README.md`](../../packages/dbx-cli/README.md) for the framework-level reference
on direct Firestore reads, `--via` routing, and the server-only gate. This file covers what is
demo-specific.

## Build

```bash
npx nx build demo-cli
```

`build` depends on three codegen targets, so a stale manifest can never ship:

| Target | Output |
| --- | --- |
| `generate-api-manifest` | `src/lib/manifest/api.manifest.generated.ts` — the API command tree + the model and enum manifests (`--emit-models`) |
| `generate-firestore-query-manifest` | `src/lib/manifest/query.manifest.generated.ts` — the per-model Firestore query catalog |
| `generate-notification-manifest` | `src/lib/manifest/notification.manifest.generated.ts` — the notification template + task type catalog (task checkpoints) for the [notification commands](#notifications) |

Run any of them by hand after touching a `*.api.ts`, a `*.query.ts` or the notification wiring:

```bash
npx nx run demo-cli:generate-api-manifest              # prints [unchanged] when nothing moved
npx nx run demo-cli:generate-firestore-query-manifest
npx nx run demo-cli:generate-notification-manifest     # after touching the notification wiring
```

### Startup budget

```bash
npx nx run demo-cli:check-startup
```

Builds the CLI, then fails when `demo-cli --version` costs more than 20x the CPU of a bare `node -e 0`,
or when a package with a very large `exports` map is loaded from `node_modules`. `--version` needs no
auth, network or manifest, so its cost is the floor under every other command. CI runs it in the
`test-all-cli` job.

The bundle sets `thirdParty: true` for this reason. With third-party packages left external the same
command cost 47.7x a bare start (4.0 s of CPU) instead of 13.9x (1.1 s). See
[Bundling an app CLI](../../packages/dbx-cli/README.md#bundling-an-app-cli).

## Wiring (`src/lib/firestore.ts` + `src/index.ts`)

`DemoFirestoreCollections` is named in exactly one place:

```ts
// src/lib/firestore.ts
export const demoCliFirestore = cliFirestoreAccessorFactory({
  collections: makeDemoFirestoreCollections,
  models: demoFirebaseModelServices
});
```

```ts
// src/index.ts
void runCli({
  cliName: 'demo-cli',
  doctorChecks: DEMO_DOCTOR_CHECKS,
  defaultEnvs: DEFAULT_DEMO_CLI_ENVS,
  modelManifest: DEMO_CLI_MODEL_MANIFEST,
  enumManifest: DEMO_CLI_ENUM_MANIFEST,
  firestore: demoCliFirestore.binding,
  firestoreQueryManifest: DEMO_CLI_FIRESTORE_QUERY_MANIFEST,
  apiCommands: buildManifestCommands(DEMO_CLI_API_MANIFEST, { modelManifest: DEMO_CLI_MODEL_MANIFEST }),
  actionCommands: DEMO_CLI_ACTION_COMMANDS
});
```

The `firestore` binding is the one hook that makes the generic direct-read commands possible — it
hands the CLI the same `makeDemoFirestoreCollections` factory the Angular app uses, so both read the
same collections through the same `firestore.rules`.

`src/index.ts`, `src/lib/doctor.checks.ts`, and `src/test/fixture.ts` all pass the SAME
`demoCliFirestore.binding` object. That shared identity is what lets `await demoCliFirestore(context)`
inside an action reuse the collections the CLI already built, instead of building a second copy —
which is what `guestbook.firestore.actions.ts` used to do just to recover the
`DemoFirestoreCollections` type the CLI boundary erased.

### Enum values

`enumManifest: DEMO_CLI_ENUM_MANIFEST` wires the auth-free `enum-info` command, which decodes the raw
values enum-typed fields store (`demo-cli enum-info StorageFileProcessingState` shows `2  PROCESSING`), and
makes `model-info <model>` end with the value tables of the enums its fields use. No login is needed. See
the dbx-cli README's [Enum values](../../packages/dbx-cli/README.md#enum-values) section.

The two manifests also wire the auth-free `info [query..]` command: `demo-cli info NotificationSendState` finds the
enum, and `demo-cli info --enum NotificationSendState` shows its table plus the `notification` fields that store it
(`ts` / `es` / `ps` / `ns`). `--json` returns the same output as the MCP `demo_api_info` tool. See the dbx-cli README's
[Data-model catalog](../../packages/dbx-cli/README.md#data-model-catalog-info) section.

## Direct Firestore reads

### The query catalog

Three `@dbxModelFirebaseIndex`-tagged factories in `components/demo-firebase` are catalogued:

```bash
demo-cli firestore-queries
# SLUG                             MODEL                  SCOPE             CATEGORY  PARAMS  INVOCABLE  MODE
# profile-with-username-query      Profile (pr)           COLLECTION        lookup    params  yes        model
# published-guestbook-entries-query GuestbookEntry (gbe)  COLLECTION_GROUP  listing   params  yes        model
# published-guestbooks-query       Guestbook (gb)         COLLECTION        listing   params  yes        model

demo-cli firestore-queries published-guestbook-entries-query   # signature, params, index flags, query mode
demo-cli firestore-queries --json
```

`firestore-queries` never asks for a login.

`MODE` is how the query must be invoked, resolved from `firestore.rules` at generation time by the
`--rules=firestore.rules` flag on `generate-firestore-query-manifest`. The demo's own entries are
`model` — run them directly. The catalog also scans `packages/firebase`, so the framework queries are
listed too: `notifications-newest-first-query` is `parent-child` (a box's notifications, run under
`--parent nb/<boxId>`), and framework queries over collections the demo rules keep closed are
`unavailable`. `gbe` is queried at `COLLECTION_GROUP` scope and the rules declare
`match /{path=**}/gbe/{guestbookEntry}` for exactly that reason; drop that block and the entry turns
`parent-child`, meaning it runs only under `--parent gb/<guestbookId>`.

### Running one

```bash
demo-cli firestore-query published-guestbook-entries-query --params '{"published":true}'
demo-cli firestore-query published-guestbook-entries-query --params '{"published":true}' --parent gb/<guestbookId>
demo-cli firestore-query published-guestbooks-query --params '{"published":true}' --count
demo-cli firestore-get gb/<guestbookId>
```

`published-guestbook-entries-query` is declared at `COLLECTION_GROUP` scope, so `--parent` is
optional: omit it to sweep every guestbook's entries, pass it to narrow to one.

### `--via`

```bash
demo-cli get gb/<id>                    # auto — direct when a session is available
demo-cli get gb/<id> --via firestore    # direct only; errors rather than falling back
demo-cli get gb/<id> --via api          # the model API only
demo-cli get-many gb/<a> gb/<b> --via firestore
demo-cli model guestbook get <id> --via api
```

`meta.source` on every read reports which path actually ran.

### Where the two paths disagree

The demo is deliberately set up so the divergence is visible:

- **Model-level — reconciled.** `sys` and `prp` have no client read grant in `firestore.rules`.
  They are tagged `@dbxModelServerOnly` with `serverOnly: true` on their service configs, so
  `demo-cli get sys/<id>` now fails `MODEL_IS_SERVER_ONLY` on **every** `--via` value. This is a
  **breaking change**: those reads succeeded for a sysadmin before, by way of the model API
  bypassing the rules entirely.
- **`orp` / `orpv` are readable by a system admin**, and are the counter-example. They are operational
  configuration rather than plumbing, and an admin who can edit a prompt has to be able to read back
  what they wrote — so the rules grant the read and neither model is tagged. Prefer
  `demo-cli model openRouterPrompt read` over `get orp/<key>`: the prompt document holds only version
  pointers, while the read resolves the version actually being served and reports whether it came from
  the store or from a code definition.
- **`nbn`, `nbnw`, `nbnle` and `nbnlep` are admin-readable, but `read`-only.** A box's notifications
  (send states, attempt count) and its archived weeks and logged events are what an operator reads to
  find out why a message was or was not delivered, so the rules grant a system admin the read and
  each model is tagged `@dbxModelRead admin-only`. List a box's notifications with
  `demo-cli firestore-query notifications-newest-first-query --parent nb/<boxId> --limit 10`.
- **`orrt` is admin-readable, but `read`-only.** It is the execution record an operator reaches for
  when a run fails. Both the rules and its role map grant `read` alone: the sweep owns every write
  (claim, lease, state transition), so a client write would move a task out from under the sweep
  executing it.
- **Document-level — not reconciled.** `/gb` is `allow read: if resourceIsPublished()`, while
  `roleMapForModel` also grants the creator and admins read on an *unpublished* guestbook. So
  `demo-cli get gb/<unpublishedId> --via firestore` is correctly refused while `--via api` succeeds for
  an admin. That is two real per-document policies, not a bug.

Reconcile the model-level halves with the MCP validators:

```bash
# per-collection client read posture, straight out of firestore.rules
dbx_firestore_rules_scan { rulesFile: 'firestore.rules' }

# the three-way check: interface tag ⇔ runtime flag ⇔ rules verdict
dbx_model_server_only_validate_app {
  componentDir: 'components/demo-firebase',
  # openRouterPrompt / openRouterPromptVersion declare their identities outside the component and
  # outside `packages/firebase`, so the rules leg needs their package in the scan surface
  modelDirs: ['packages/openrouter/firebase/src/lib'],
  manifestFile: 'apps/demo-cli/src/lib/manifest/api.manifest.generated.ts'
}
```

Expected today: **0 errors, 0 warnings** — every model's tag, runtime flag, and rules verdict agree.

`apps/demo-api/src/test/tests/firestore.rules.spec.ts` is the dynamic oracle for the same semantics —
it drives the real rules engine via `@firebase/rules-unit-testing`.

## Notifications

`src/lib/notification.ts` holds `DEMO_CLI_NOTIFICATION_CONFIG`: the demo's template type info record,
the committed `src/lib/manifest/notification.manifest.generated.ts`, and `hiddenDeliveryMethods: []`
to match the demo app's settings page (demo-api sends texts through Twilio). `src/index.ts` passes it to
`runCli` as `notification` and to `buildManifestCommands` through
`modelCommands: buildNotificationModelCommands(...)`. Refresh the manifest with
`npx nx run demo-cli:generate-notification-manifest` (`build` and `typecheck` depend on it).

```bash
# no login needed
demo-cli notification types
demo-cli notification types --all --json   # includes TEST
demo-cli notification task-types E --expanded

# after `auth login`
demo-cli model notificationUser settings
demo-cli model notificationUser settings <uid> --json --expanded
demo-cli model notification tasks pr/<uid>    # sys admin; lists nb/pr_<uid>
demo-cli model notification task nb/pr_<uid>/nbn/<id> --expanded
```

The example task types are `E` (checkpoints `part_a` → `part_b` → `part_c`), `EU` (unique; `part_a` →
`part_b`) and `EH` (one step). See [Notifications](../../packages/dbx-cli/README.md#notifications) for
every flag and output mode.

## The one-hour session cache

The minted `GET /session/firestore` envelope is cached at `~/.demo-cli/.firestore-sessions.json` and
reused across invocations for up to an hour, so only the `signInWithCustomToken` is repaid. It is
cleared by `demo-cli auth logout`. `demo-cli doctor` reports `sessionFromCache` on the
`firestore-session` check, next to the resolved read preference, the invocable query-entry count, and
the server-only model count.

## Docs

`runCli` registers the built-in `docs` group, which reads demo-api's audience-gated docs (`/api/docs`) after
`auth login`. Nothing in `src/index.ts` wires it.

```bash
demo-cli docs list --sections
demo-cli docs search guestbook
demo-cli docs read getting-started
demo-cli docs read notification/types --json
```

The file docs (`apps/demo-api/src/assets/docs/`) need a built `docs.manifest.json`; the dynamic
`notification/types` doc is always served. See [App docs](../../packages/dbx-cli/README.md#app-docs-docs) for the
flags, output modes and errors.

## Open editor pages

`editorTab: true` in `src/index.ts` adds the `editor-tab` group, which looks into the editor pages you have open:

```bash
demo-cli editor-tab read
demo-cli editor-tab select <address>
demo-cli editor-tab show <proposal>
```

It needs the scope `model.invoke`, so a login from before `DEFAULT_DEMO_CLI_SCOPES` had it has to `auth login` again. See
[Open editor pages](../../packages/dbx-cli/README.md#open-editor-pages-editor-tab) for the flags and exit codes.

## Tests

```bash
npx nx run-tests demo-cli
```

The suite runs under the Firebase emulator wrapper and shares `demo-api/test` fixtures.

**Emulator constraint worth knowing before writing one.** The Auth emulator resolves a client
`signInWithCustomToken` against its own default project while the Admin SDK stores custom claims under
the per-run `firebase-test-<epoch>` project, so a direct session is **authenticated but claimless** no
matter which user opened it. Every direct-read assertion therefore has to use a rules-permitted path
(published `gb` / `gbe`); `pr`-list refusals are the negative tests; and anything needing admin claims
must go `--via api`. `src/test/tests/firestore-session.spec.ts` documents this in full.

Specs that open a session must also drop the client app between tests:

```ts
afterEach(async () => {
  await Promise.all(getApps().map((app) => deleteApp(app)));
});
```

`createCliFirestoreSessionContext` registers one Firebase app per `<cliName>::<envName>::<uid>`, so
its `Firestore` instance would otherwise outlive the fixture's per-test emulator reset and answer from
a cache still holding the previous test's deleted documents.
