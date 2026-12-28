@dereekb/dbx-cli
=======

The sources for this package are in the main [@dereekb/dbx-components](https://github.com/dereekb/dbx-components) repo. Please file issues and pull requests against that repo.

License: MIT

---

## `auth login`

`auth login` runs the OIDC authorization-code + PKCE flow. By default it **opens the authorization
URL in your browser** and **captures the redirect itself**, so nothing has to be copy/pasted:

```bash
demo-cli auth login --env local
# Authorization URL:
#   http://localhost:9010/oidc/auth?response_type=code&...
# Waiting for the redirect to http://127.0.0.1:8976/callback ... (Ctrl-C to cancel)
```

The URL is always printed (on stderr, so JSON stdout stays parseable) — it is the fallback whenever
the browser cannot be launched, e.g. over SSH.

### Enabling redirect capture

Capture requires a redirect URI the CLI can actually bind: an `http:` **loopback** URI
(`127.0.0.1`, `localhost`, `[::1]`) with a **concrete, non-zero port**. The default
`http://127.0.0.1:0/callback` is a placeholder, not a bindable port, so it falls back to the paste
prompt and prints how to fix that. Two steps, once per env:

1. Add `http://127.0.0.1:8976/callback` to the OAuth client's registered redirect URIs.
2. Point the CLI at it:

```bash
demo-cli auth setup --env local --redirect-uri http://127.0.0.1:8976/callback
```

The bound port is **not** negotiable at runtime — the `redirect_uri` sent in the authorization
request has to match a registered one exactly, so the CLI sends the URI you configured rather than
grabbing an ephemeral port. (An OAuth client registered as a *native* app is compared
port-insensitively for loopback URIs, but the client registration surface here does not set
`application_type`.)

### Flags

| Flag | Default | Effect |
| --- | --- | --- |
| `--no-open` | opens | Print the authorization URL instead of launching a browser |
| `--no-listen` | listens | Skip the loopback listener and always prompt for a pasted redirect URL |
| `--listen-for <duration>` | `5m` | How long to wait for the redirect before falling back to the paste prompt |
| `--redirect-port <port>` | from the redirect URI | Bind a different port (the resulting URI must also be registered) |
| `--code <url-or-code>` | — | Non-interactive: skip the browser, the listener, and the prompt entirely |

Whenever capture is unavailable or times out, the command falls back to the original
`Paste redirect URL or code:` prompt rather than failing.

---

## Direct Firestore reads

A `dbx-cli`-built CLI can read Firestore two ways:

- **the model API** — `GET/POST <apiBaseUrl>/model/<modelType>/get`, authorized by the app's
  `roleMapForModel` under the Admin SDK;
- **a direct Firestore connection** — the CLI signs in as the authenticated user via
  `GET /session/firestore` and reads through the app's `firestore.rules`, exactly as the web app does.

The two paths do **not** authorize identically: the model API never consults `firestore.rules`, and the
rules never consult `roleMapForModel`. See [Rules vs roleMap](#rules-vs-rolemap) below.

### Wiring

`dbx-cli` cannot import an app's collections factory, so the direct path needs one opt-in hook.
Register it ONCE with `cliFirestoreAccessorFactory`, then wire the CLI with its `.binding`:

```ts
// src/lib/firestore.ts — the one place the app names its <X>FirestoreCollections
export const demoCliFirestore = cliFirestoreAccessorFactory({
  collections: makeDemoFirestoreCollections,
  models: demoFirebaseModelServices
});

// src/index.ts
runCli({
  cliName: 'demo-cli',
  modelManifest: DEMO_CLI_MODEL_MANIFEST,
  // one hook wires `firestore-get` / `firestore-query` for EVERY registered model
  firestore: demoCliFirestore.binding,
  firestoreQueryManifest: DEMO_CLI_FIRESTORE_QUERY_MANIFEST
});
```

- `firestore` enables `firestore-get`, `firestore-query`, and `--via firestore|auto` on the routed reads.
- `firestoreQueryManifest` enables the auth-bypassed `firestore-queries` catalog on its own; paired
  with `firestore` it also enables `firestore-query`.
- `disableFirestoreGet` / `disableFirestoreQuery` suppress either command.

Pass the SAME `demoCliFirestore.binding` object to `runCli`, to `createFirestoreSessionDoctorCheck`,
and to `buildTestCliContext`. The accessor reuses the context's memoized collections only when it
recognizes its own binding by identity, so calling `cliFirestoreBinding` a second time with the same
arguments would quietly build the collections twice.

### Typed reads in your own actions

`cliFirestoreBinding` erases `C` on purpose — that erasure is what keeps generics out of `CliContext`
and `runCli`. The accessor is how an action gets the types back:

```ts
export async function queryPublishedEntriesDirect(input: { readonly context: CliContext }) {
  // collections: DemoFirestoreCollections — NOT `object`
  const { collections, serviceFor, session } = await demoCliFirestore(input.context);
  const docs = await collections.guestbookCollection.queryDocument(limit(10)).getDocs();

  // loadModelForKey returns GuestbookDocument — NOT FirestoreDocument<unknown>
  const guestbook = await serviceFor('guestbook').loadModelForKey(key).snapshotData();
}
```

Reads always go through the collection's own `documentAccessor()`, and always through
`snapshotData()` — never a raw `getWithConverter(null)`. The converter is what applies declared
defaults, strips undeclared fields, and decodes `firestoreEncodedArray` / `firestoreBitwiseSet`
fields; skipping it is what would make `--via firestore` and `--via api` disagree.

### Commands

#### `firestore-queries [query]`

Browse the generated per-model query catalog. A **config** command — it never demands a login,
because browsing a catalog is a documentation read.

```bash
demo-cli firestore-queries                                 # table: SLUG · MODEL · SCOPE · CATEGORY · PARAMS · INVOCABLE · MODE
demo-cli firestore-queries --model guestbookEntry          # also --category, --tag
demo-cli firestore-queries --invocable-only                # hide what this CLI cannot run
demo-cli firestore-queries --json
demo-cli firestore-queries published-guestbook-entries     # one entry in detail
```

`INVOCABLE = no` means the catalogued factory is not exported from its package barrel, so the CLI
cannot call it. The `manual` / `skip` / `excluded` flags govern **index emission** only — those
entries are still invocable. A `dispatcher` entry is invocable but has an empty constraint sequence
by design; follow its `relatedSlugs`.

`MODE` is the separate question of **how the query must be invoked**, resolved from
`firestore.rules`. The factory can bind perfectly and the query still be a guaranteed
`permission-denied`, or still be unrunnable without a `--parent`:

| `MODE` | Meaning |
| --- | --- |
| `model` | Run it directly against the collection or collection group. |
| `parent-child` | It addresses ONE parent document's subcollection — pass `--parent`. Either it is `COLLECTION`-scope over a subcollection, or its `COLLECTION_GROUP` shape has no `match /{path=**}/<collection>/{id}` block while the path-scoped read IS granted. |
| `unavailable` | No client can run it at any scope. `firestore-query` refuses it locally. |
| `unknown` | The query manifest was generated without `--rules`, so nothing was resolved. |

The mode is stamped at generation time by passing `--rules=<firestore.rules>` to
`dbx-cli-generate-firestore-query-manifest`, alongside a sibling `rules` object carrying the
evidence (`list`, `collectionGroup`, `reason`, `parentPaths`) — the answer and the why, kept apart.
**Absence of the flag reads as `unknown`, not `model`** — a CLI generated without it behaves exactly
as it did before the field existed.

A downstream workspace also passes `--packages` to catalog the query factories the installed
`@dereekb/*` packages declare — `notifications-newest-first-query`, for one, which is how an admin
lists a NotificationBox's notifications (`firestore-query notifications-newest-first-query --parent
nb/<boxId>`). A published package ships `.d.ts` only, so these come from the pre-built manifests
bundled in `@dereekb/dbx-components-mcp` — the same source `dbx-cli-generate-firestore-indexes
--packages` merges — and each entry binds against its installed package's barrel. A package the
workspace also scans with `--component` keeps its source-scanned entries.

Note that `MODE` classifies on how you *invoke* the query, not purely on what the rules permit. A
`COLLECTION`-scope entry over a subcollection is fully permitted and still cannot run unscoped, so
it is `parent-child` rather than `model`; a pure permission verdict would call it runnable and be
wrong about how to run it.

A collection group query is authorized by the `/{path=**}/…` block **alone**; a path-scoped `match`
does not cover it, however permissive. That is what makes the collection-group half of
`parent-child` a real distinction rather than a warning — the same collection is readable under its
parent and dead as a group. The claim is cross-checked against the real rules engine by
`apps/demo-api/src/test/tests/firestore.rules.spec.ts`.

#### `firestore-query <query>`

Run a catalogued query over the direct connection, through security rules.

```bash
demo-cli firestore-query published-guestbook-entries --params '{"published":true}'
demo-cli firestore-query published-guestbook-entries --params '{"published":true}' --parent gb/abc
demo-cli firestore-query published-guestbooks --params '[true]' --limit 25
demo-cli firestore-query published-guestbooks --params '{"published":true}' --count
```

**Params are positional-first.** The catalog records only *positional* parameters, with `type` as
source **text** — there is no runtime validator:

| `--params` | Behaviour |
| --- | --- |
| omitted | called with no args; valid only when every parameter is optional |
| JSON array | spread positionally — works for every factory shape |
| JSON object | for a single-parameter factory, passed as arg 0; otherwise mapped by parameter name into positional order |

**Date coercion** is deliberately narrow. At the top level a string is coerced whenever the
parameter's type text mentions `Date` (covering `Maybe<Date>`, `Date \| undefined`, `Date = new Date()`).
*Inside* an object parameter the catalog is blind to field types, so only a strict ISO-8601 datetime
carrying **both** a time and a zone is coerced — a bare `YYYY-MM-DD` is left alone, because
`firestoreDate` persists an ISO string and coercing one would silently break an equality match.
`--raw-params` disables all coercion.

`--limit` **replaces** a factory-baked `limit()` rather than appending a second one. `--count` returns
the count with no rows.

With `runCli({ dataCache })` on, every run **records** its result and `--cache` reads it back — see
[The dataset cache](#the-dataset-cache).

**`--parent` rules:**

| entry | `--parent` |
| --- | --- |
| `COLLECTION_GROUP` + nested | optional — narrows the group to one parent |
| `MODE = parent-child` | **required** — the entry addresses one parent's subcollection, so this is the only way to run it |
| `COLLECTION` + nested | **required** — the COLLECTION-scope composite index may not exist at group scope, so silently widening would turn a working query into a `FAILED_PRECONDITION` |
| not nested | rejected |

`--parent` is a **document** key at any depth — collection/id pairs all the way down to the parent
document (`gb/abc`, `jl/abc/jlj/def`). It is validated before Firestore is touched: an odd-segment
(collection) path is rejected, and when the rules declare the collection's ancestor chain a key
naming a *different* chain is rejected too, rather than returning an empty result set that reads
exactly like "no matching documents". `firestore-queries <query>` prints the required shape.

Narrowing a `COLLECTION_GROUP` entry to one parent changes which index serves it: the factory emits
a `COLLECTION_GROUP`-scope composite index, and Firestore does not use that for a path-scoped query.
A multi-field factory may therefore need a `COLLECTION`-scope index as well.

#### `firestore-get <modelOrKey> [key]`

Read one document over the direct connection. Positional parsing is the same `parseGetArgs` the
API-backed `get` uses, so inferred-model resolution behaves identically, and the emitted `{ key, data }`
is byte-identical to `GetModelOverHttpResult`.

```bash
demo-cli firestore-get gb/abc123
demo-cli firestore-get guestbookEntry gb/abc123/gbe/def456
```

### `--via auto|firestore|api`

`get`, `get-many`, and every per-model `model <name> get` accept `--via`:

| value | Behaviour |
| --- | --- |
| `auto` (default) | direct when the whole chain resolves, otherwise the model API |
| `firestore` | direct only — **errors** rather than falling back |
| `api` | the model API only; no session is opened |

Under `auto` the fallback fires only on a **capability** failure — `INVALID_ARGUMENT` (no or
incomplete `firebase` client config), `AUTH_FORBIDDEN` (not an admin, or missing the
`session.firestore` scope), `NOT_FOUND` (the API never registered the session module). One
`verboseLog` line is written per fallback; stdout stays clean.

A per-document `permission-denied` is **never** retried on the API. That is a real answer about that
document, and retrying it against a path that authorizes via `roleMapForModel` under the Admin SDK
would launder a rules refusal into a successful read.

Both transports emit the identical envelope, so `--via` is observable only through `meta`:

```jsonc
{ "ok": true, "data": { "key": "gb/abc", "data": { … } },
  "meta": { "source": "firestore", "via": "auto", "reason": "session-available", "sessionFromCache": true } }
```

### Server-only models

A model tagged `@dbxModelServerOnly` is refused on **every** `--via` value, before a transport is
chosen, with code `MODEL_IS_SERVER_ONLY`. Such a model has no client read grant in `firestore.rules`
at all, so the direct path would be rejected by the rules and the API path is refused by
`ModelApiGetService` — answering locally makes the reason legible instead of surfacing as whichever
permission error the chosen transport happened to produce.

The declaration has three halves that must agree, and
`dbx_model_server_only_validate_app` asserts they do:

1. `@dbxModelServerOnly` on the model interface → `CliModelManifestEntry.serverOnly` (the CLI's local refusal);
2. `serverOnly: true` on the `firebaseModelServiceFactory` config (the server's actual refusal);
3. the rules-derived verdict from `firestore.rules` (`dbx_firestore_rules_scan`).

### The one-hour session cache

Opening a direct session costs a `GET /session/firestore` round-trip plus a `signInWithCustomToken`.
When the runner supplies a session cache, the **minted credential envelope** is written to
`~/.<cliName>/.firestore-sessions.json` and reused across invocations for up to an hour, so repeat
reads pay only the sign-in. The cache is cleared on `auth logout`, and a cached custom token the Auth
backend rejects is dropped and re-minted **once** rather than requiring a manual cache clear.

`doctor`'s `firestore-session` check reports `sessionFromCache` alongside the resolved read
preference, the invocable query-entry count, and the server-only model count.

### The dataset cache

Separate from the session cache, and solving a different problem: the session cache saves the
*handshake*, this saves the *download*.

`runCli({ dataCache: true })` turns on a per-user store under `~/.<cliName>/cache/` holding one
recorded build per dataset + filter. Every run **records** what it built; **reading** a recorded build
back is opt-in:

| flag | behaviour |
| --- | --- |
| *(none)* | build and record. "When was this last built" is always accurate, and a plain command never returns data that is not live |
| `--cache` | read a build recorded within the last 24 hours |
| `--cache=<hours>` | same, with an explicit window. `--cache=0` accepts any age |
| `--refresh` | ignore any recorded build, rebuild, overwrite. Beats `--cache`, so a wrapper script that always passes `--cache` can still be forced fresh |
| `--no-cache` | neither read nor record |

An app's actions record their own **pipeline stages** with `loadOrBuildCliCachedData`, which is what
makes a second export cheap:

```ts
// nested, so a hit on the LATE stage never runs the early one — and never opens Firestore at all
const lineDetails = await loadOrBuildCliCachedData({
  cache, dataset: 'worker.lineDetails', datasetVersion: 1, env: context.envName,
  filter, options: cliDataCacheOptions(),
  build: async () => {
    const source = await loadOrBuildCliCachedData({
      cache, dataset: 'worker.source', datasetVersion: 1, env: context.envName,
      filter, options: cliDataCacheOptions(),
      build: () => loadWorkersForExportFilter({ collections, filter })
    });
    return buildLineDetails(source.data);
  }
});
```

Two rules make this correct rather than merely fast:

1. **`filter` names only what the stage depends on.** Output format, export flavour, destination file,
   and any row filter the pipeline applies *downstream* must be left out — those are exactly the
   things you want to change for free. Filters are normalized before hashing (empty values dropped,
   keys sorted, arrays sorted, dates rendered as ISO), so every spelling of "no filter" is one entry.
2. **Bump `datasetVersion` when the stage's output shape *or the code that builds it* changes.** A
   recorded build produced by older code is a wrong-answer bug, not just a slow one.

Values are stored through a tagged structured codec, so `Date`, `Map`, `Set`, an explicitly-`undefined`
field, a non-finite number and a `bigint` all survive the disk round trip — a plain `JSON.stringify`
loses every one of those, and a `Date` that comes back as an ISO string is indistinguishable from the
strings `firestoreDate` actually persists. A cached value holding a live function is refused rather
than silently dropped.

Everything is written mode `0600`: a recorded export holds production rows.

`cache list` / `cache show` / `cache clear` / `cache prune` manage the store. They are **config**
commands, so they bypass auth — inspecting a local cache has to work offline, which is when it matters
most. Any reason a recorded build cannot be used — absent, past its window, wrong `datasetVersion`,
payload deleted or unparsable — is reported the same way: a miss, so the caller rebuilds. A cache is
never allowed to turn into a failure.

### Rules vs roleMap

The two read paths authorize independently, and this is by design:

- **Model-level** divergence is reconciled. A model the rules refuse outright is server-only, and
  both paths refuse it.
- **Document-level** divergence is **not** reconciled and is out of scope. For example, `gb` grants
  `allow read: if resourceIsPublished()` in the rules while `roleMapForModel` also grants the creator
  and admins read on an *unpublished* guestbook. Both are real per-document policies. The direct path
  returning `permission-denied` for an unpublished document is a correct answer about that document;
  `--via api` is the way to read it as an admin.

So `--via api` and `--via firestore` can legitimately disagree about a specific document while
agreeing about every model.

## Notifications

A `dbx-cli`-built CLI can show an app's notification catalog, a user's notification settings and the
notification tasks in a NotificationBox:

| Command | Auth | Reads |
|---|---|---|
| `notification types [type]` | none | the runtime template type info record |
| `notification task-types [type]` | none | the generated notification manifest |
| `model notificationUser settings [uid-or-key]` | login | `nu/<uid>` (`--via auto\|firestore\|api`) |
| `model notification tasks [box]` | login, direct Firestore (sys admin) | `nb/<box>/nbn` |
| `model notification task <key>` | login | `nb/<box>/nbn/<id>` (`--via auto\|firestore\|api`) |

### Wiring

There are two wiring points, both fed by one `CliNotificationConfig`:

```ts
// src/lib/notification.ts
export const DEMO_CLI_NOTIFICATION_CONFIG: CliNotificationConfig = {
  // the same record the settings page renders
  templateTypeInfoRecord: DEMO_FIREBASE_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD,
  // emitted by `dbx-cli-generate-notification-manifest --cli-output`
  manifest: DEMO_CLI_NOTIFICATION_MANIFEST,
  // match the app's notification settings config
  hiddenDeliveryMethods: []
};

// src/index.ts
runCli({
  cliName: 'demo-cli',
  // 1. the auth-free `notification` catalog group
  notification: DEMO_CLI_NOTIFICATION_CONFIG,
  // 2. the model-tree leaves
  apiCommands: buildManifestCommands(DEMO_CLI_API_MANIFEST, {
    modelManifest: DEMO_CLI_MODEL_MANIFEST,
    modelCommands: buildNotificationModelCommands(DEMO_CLI_NOTIFICATION_CONFIG)
  })
});
```

- `notification` registers the `notification` group with the auth-free config commands, like
  `model-info`. `disableNotificationCommands` suppresses it.
- The app builds the `model` tree itself, so the leaves go through `buildManifestCommands`'
  `modelCommands` option. `modelCommands` is the general hook for app-specific per-model leaves: a
  record of model type to extra `CommandModule`s, registered next to the model's API actions under
  `model <model>`. A model with no API actions still gets its own `model <model>` group.
- The display options mirror the front-end's notification settings config: `hiddenTemplateTypes`,
  `deliveryMethods`, `hiddenDeliveryMethods`, `fallbackGroupBy` and `defaultGroup`. `commandName`
  (default `notification`) and `modelCommandName` (default `model`) rename the commands.
- `manifest` is optional. Without it `notification task-types` fails with `NOTIFICATION_MANIFEST_MISSING`,
  and tasks show their completed checkpoints but not the remaining ones.

Generate the manifest with the [build-time wiring check](#build-time-notification-wiring-check)'s
`--cli-output=<file.ts> --project=<name>` flags. They emit `<NS>_NOTIFICATION_MANIFEST` and
`<NS>_NOTIFICATION_MANIFEST_STAMP` (`<NS>` is the project name in SCREAMING_SNAKE_CASE), the same way
the API and query manifests are emitted. Unlike `--output`, it is meant to be committed. See `apps/demo-cli/project.json`'s
`generate-notification-manifest` target.

### Commands

```sh
# the template types the settings page shows, with each delivery method's default
demo-cli notification types
demo-cli notification types GBE_C --expanded
# include the types marked hideFromUserSettings
demo-cli notification types --all

# the task types and their checkpoint flows
demo-cli notification task-types
demo-cli notification task-types E --expanded

# the logged-in user's settings: each type × delivery method, resolved to on/off
demo-cli model notificationUser settings
demo-cli model notificationUser settings <uid> --expanded
demo-cli model notificationUser settings nu/<uid> --json

# the tasks in a NotificationBox, newest first
demo-cli model notification tasks
demo-cli model notification tasks pr/<uid> --state pending --type E
demo-cli model notification tasks nb/pr_<uid> --limit 50

# one task: its state, attempts and checkpoint progress
demo-cli model notification task nb/pr_<uid>/nbn/<id> --expanded
```

`model notificationUser settings` defaults to the logged-in user, read from the OIDC userinfo `sub`. Each
cell shows whether the type is on for that method, and why: an explicit `gc` value, the type's `sd`
(all methods) value, the type's default, a method turned off account-wide in `gc.dm`, or a method the
type forces on (`forcedDeliveryMethods`, shown as `always`, which the user's cells cannot change). A method
column only shows when a shown type lists the method, so an app with no SMS-ready type (one that lists TEXT) shows
no text column. `--expanded`
adds the direct (`dc`) and NotificationBox (`bc`) configs, excluded boxes (`x`), box memberships (`b`),
the sync flag (`ns`), the last health check (`hc`), and ready-to-run `model notificationUser update`
payloads for changing a setting.

`model notification task` shows whether a task is `done`, `ready` (its send time has passed) or
`scheduled`, its attempts out of `NOTIFICATION_TASK_TYPE_MAX_SEND_ATTEMPTS`, its send time, and its
completed checkpoints (`tpr`) against the manifest's flow, including the next one. A task type the
manifest doesn't know and a notification that isn't a task are both flagged.

`model notification tasks` filters by `--type` and `--state pending|done|all` (`pending` is `ready` and
`scheduled`) client-side, after reading `--limit` notifications (default 200).

### Output modes

Every command supports three output modes:

- **Compact** (the default): a one-line header and a table.
- **`--expanded`**: the full human-readable detail.
- **`--json`**: the `outputResult` envelope with the compact view model. Add `--expanded` to get the
  expanded view model instead.

### Auth and the per-box limitation

- `notification types` and `notification task-types` read only what the CLI was built with, so they
  run without a login.
- `model notificationUser settings` and `model notification task` read like `get`: `--via auto` goes
  direct to Firestore when a session is available, else the model API (see
  [`--via auto|firestore|api`](#--via-autofirestoreapi)).
- `model notification tasks` lists a subcollection, which the model API can't do, so it always reads
  Firestore directly. It needs the `session.firestore` scope and a login whose rules allow reading
  `nb/<box>/nbn`, which is usually a sys admin.
- Tasks are listed one NotificationBox at a time. Framework tasks (and tasks created without a model)
  live in the framework task box, `nb/not_not`, which is the default. A task created for a model
  lives in that model's box, so pass the model key: `pr/<uid>` lists `nb/pr_<uid>`. The `[box]`
  argument also takes a box key (`nb/<id>`) or a bare box id.

## External connection tokens

A `dbx-cli`-built CLI can mint a short-lived access token for one of the signed-in user's external
connections (for example, the Zoho account they connected in the app) and hand it to another CLI. That
lets `zoho-cli` work without its own OAuth login, and it never holds the OAuth client secret or a
refresh token. Only the access token leaves the server, and only for the caller's own connection.

### Wiring

Turn the command on in `runCli`, then give it a dedicated env preset:

```ts
// src/index.ts
runCli({
  cliName: 'demo-cli',
  defaultEnvs: DEFAULT_DEMO_CLI_ENVS,
  // the `external-token <providerType>` command
  externalConnectionToken: true
});

// src/lib/env.defaults.ts: a separate login whose grant can mint and do nothing else
export const DEMO_CLI_EXTERNAL_TOKEN_SCOPES = `${OPENID_OIDC_SCOPE} ${OFFLINE_ACCESS_OIDC_SCOPE} ${EXTERNAL_CONNECTION_TOKEN_OIDC_SCOPE}`;

export const DEFAULT_DEMO_LOCAL_EXTERNAL_TOKEN_ENV: CliEnvDefault = {
  names: ['external-token', 'dev-external-token'],
  env: {
    apiBaseUrl: DEMO_LOCAL_API_BASE_URL,
    oidcIssuer: DEMO_LOCAL_OIDC_ISSUER,
    scopes: DEMO_CLI_EXTERNAL_TOKEN_SCOPES,
    // static, non-secret values the consuming CLI needs, keyed by provider type
    externalConnectionHints: { zoho_admin: { zohoDeskOrgId: '<org id>', zohoAnalyticsOrgId: '<org id>' } }
  }
};
```

Keep `token.external` out of the CLI's default scopes. If an everyday login carried it, any agent
holding that login could mint third-party tokens.

`externalConnectionHints` are emitted next to the token as `hints`. A stored env's hints merge over
the preset's, one provider and one key at a time. `env show` prints them unmasked, so never put a
secret in a hint.

On the server, the API mounts `userExternalConnectionTokenApiModuleMetadata` from
`@dereekb/firebase-server/model` (`GET /api/session/external/:providerType`). Minting then needs
three things: an app-supplied `USER_EXTERNAL_CONNECTION_TOKEN_PREDICATE` (with none, nobody can mint;
`userExternalConnectionTokenAuthRolePredicate({ authService, canMint })` builds the standard one),
`tokenExport: true` in that provider's policy, and an OIDC login that carries the `token.external`
scope (`EXTERNAL_CONNECTION_TOKEN_OIDC_SCOPE`), made through a client that `allowedClientIds` accepts
when that option is set. In the demo, an admin-only OIDC provider profile unlocks the scope and caps
the grant at 8 hours.

### Commands

```sh
# once: log in with the dedicated env (a client an admin assigned the external-token profile to)
demo-cli auth setup --env external-token --client-id <id>
demo-cli auth login --env external-token

# check that minting works; the token comes back redacted
demo-cli external-token zoho_admin --env external-token
```

| Status | `code` | What it means |
|---|---|---|
| 401 | `AUTH_UNAUTHORIZED` | The login expired. Run `auth login` again. |
| 403 | `AUTH_FORBIDDEN` | Several causes: the login lacks `token.external`, the client is not allowed, the user is not permitted, or the provider is not exported. |
| 404 / 409 | `NOT_FOUND` / `API_ERROR` | The user has not connected that provider in the app. |

`code` stays the generic one above, so scripts keyed on `AUTH_FORBIDDEN` keep working. The server's own
code (for example `USER_EXTERNAL_CONNECTION_TOKEN_SCOPE_FORBIDDEN_ERROR`) is in `serverCode`, and still
in the message, so a script can branch on it. The 401 / 403 suggestions depend on the credential: a
handoff credential (`auth handoff`) is told to re-mint through the app's MCP CLI token tool, never to run
`auth login`.

### Output modes

- **Run directly**, the command prints the normal `{ ok: true, data, meta }` envelope.
  `data.accessToken` is masked with `maskSecret` (the first four characters, then `***`), and
  `meta.redacted` is `true`.
- **As a credential process** (`DBX_CLI_CREDENTIAL_PROCESS=1` or `true`), the command writes exactly
  one raw JSON line, the `CliExternalConnectionTokenBundle`: the minted token, its `scopes`,
  `expiresAt` and `extra`, plus the env's `hints`. It writes that line with `process.stdout.write`,
  never through `outputResult`, so `--dump-dir`, `--pick` and `--pretty` never see the raw token. The
  command also never touches the dataset cache.
- **Errors** print the `{ ok: false, error, code, serverCode?, suggestion? }` envelope on stdout in both modes.

### Consuming the token from another CLI

`zoho-cli` supports this out of the box:

```sh
zoho-cli auth token-source set "demo-cli external-token zoho_admin --env external-token"
zoho-cli auth check
```

Every Zoho product that the token's scopes cover uses the minted token and its datacenter. The other
products keep `zoho-cli`'s own credentials. `zoho-cli auth token-source clear` puts things back.

When the active source cannot produce a token, a token-source CLI's `auth show` (and `zoho-cli auth
check`) fails: it prints `{ ok: false, error, code, serverCode?, suggestion, data }` and exits 1. `code`
and `serverCode` are the source command's own (for example `AUTH_FORBIDDEN` from a refused mint), and
the full report stays under `data`.

When the app CLI's own credential cannot be refreshed (a bearer `auth handoff` credential), `external-token`
adds `credentialExpiresAt` (and, for a handoff, `credentialRenewal`: how to re-mint it) to its bundle. The
token-source CLI caches both with the token, reports them under `auth show`'s `tokenSource.credential`
(`{ expiresAt, refreshable: false, minutesLeft, lapsed, renewal }`), and — when it passes
`credentialWarning: { cliName }` to `createCliTokenSource` (msgraph-cli, zoho-cli and trello-cli do) — prints
one stderr line per run once the credential is within `CLI_TOKEN_SOURCE_CREDENTIAL_WARNING_MS` (10 minutes) of
lapsing, so the user renews it between steps and then runs `<consumer> auth token-source refresh`. How long the
handoff lives is the server's `CliTokenApiModuleConfig.maxTtlSeconds` (one hour by default, at most
`HARD_MAX_CLI_TOKEN_TTL_SECONDS`, four hours).

When you mint from more than one env of the app, save one source per env by name and pick one per run.
A source can also send its calls to the Zoho sandboxes:

```sh
zoho-cli auth token-source set "demo-cli external-token zoho_admin --env prod-external-token" --name prod
zoho-cli auth token-source set "demo-cli external-token zoho_admin --env external-token" --name dev --api-mode sandbox
zoho-cli auth token-source use prod       # the default when a run selects none
zoho-cli --token-source dev crm …         # or ZOHO_CLI_TOKEN_SOURCE=dev for a whole shell
```

To consume the token from any other tool, use `runCliCredentialProcess`:

```ts
const bundle = await runCliCredentialProcess<CliExternalConnectionTokenBundle>({
  command: 'demo-cli external-token zoho_admin --env external-token'
});
```

It runs the command through the shell with `DBX_CLI_CREDENTIAL_PROCESS=1` set. Stdin is ignored,
stderr goes straight to your terminal, and stdout is captured in-process. Stdout can be a bare JSON
object or a `{ ok: true, data }` envelope; if the whole output doesn't parse, the last non-empty line
is tried. An `{ ok: false, error, code }` envelope is thrown as the child's own `CliError`, including its
`serverCode`, and this is checked before the exit code.

Anything else throws `CREDENTIAL_PROCESS_FAILED` (the process could not start, or exited non-zero),
`CREDENTIAL_PROCESS_TIMEOUT` (it ran past `timeoutMs`: 60s by default, `0` disables it) or
`CREDENTIAL_PROCESS_INVALID_OUTPUT` (stdout held no usable JSON object). These errors never echo
stdout. A command that hands out a secret should check `isCliCredentialProcess()` and print a
redacted value whenever it is false.

### Connection defaults (`?include=data`, `settings`, `connection-data`)

An app can store per-user, per-connection defaults on the server (`UserExternalConnectionData`, `/uecd`), for example the
signature msgraph-cli appends to mail sent from a mailbox. The data is encrypted at rest and never readable from a client
SDK. The app CLI writes it through the model API and hands it to a consuming CLI on the token mint, so the consumer gets
its defaults in every environment with no per-machine setup.

Wire it with `externalConnectionData` next to `externalConnectionToken`:

```ts
runCli({
  cliName: 'demo-cli',
  externalConnectionToken: true,
  externalConnectionData: {
    // the same registry the API's UserExternalConnectionModule validates against (`dataTypes`)
    dataTypes: DEMO_USER_EXTERNAL_CONNECTION_DATA_TYPES,
    // only providers with an adapter request ?include=data, and only the adapter's output leaves the app CLI
    adapters: {
      [DEMO_MICROSOFT_EXTERNAL_CONNECTION_PROVIDER_TYPE]: passthroughCliExternalConnectionDataAdapter({ dataTypes: [MICROSOFT_MAIL_SIGNATURE_USER_EXTERNAL_CONNECTION_DATA_TYPE] })
    }
  }
});
```

- **The mint.** For a provider with an adapter, `external-token` calls the token API with `?include=data`
  (`userExternalConnectionTokenApiPath(providerType, { includeData: true })`). The server attaches the caller's stored
  data for that provider only, and only after every mint gate passed; a refused mint never returns data, and a data
  failure returns the token without it. The adapter's `unpack` turns the data into the bundle's `settings`. The raw
  `data` is never forwarded, and an `unpack` that throws prints a warning and returns the token without `settings`.
- **The bundle.** `CliExternalConnectionTokenBundle.settings` is consumer-defined JSON that the consumer applies as
  defaults below its own config and flags. Redacted output (a direct run) shows its keys only
  (`summarizeCliExternalConnectionSettings`).
- **Token sources.** A token-source CLI caches `settings` inside its 0600 token entry with the token's `expiresAt`, and
  its report and `auth show` list keys only. After changing the stored data, run `<consumer> auth token-source refresh`
  to drop the cached entry so the next call re-mints and re-reads it.
- **Adapters.** `passthroughCliExternalConnectionDataAdapter({ dataTypes })` keeps the settings keys equal to the data
  type keys, the shape msgraph-cli reads. Write your own `CliExternalConnectionDataAdapter` (`unpack`, and optionally
  `pack` for `connection-data import`) when the consumer's settings differ from the stored shape.

`connection-data` manages the stored data on the everyday login (it calls `read:data` / `update:data` on
`userExternalConnection`, so it needs `model.read` / `model.update`, not `token.external`):

```sh
demo-cli connection-data list                       # data types you may store, and your items (keys and sizes only)
demo-cli connection-data get microsoft mail_signature me
demo-cli connection-data set microsoft mail_signature me --file signature.html   # packed by the data type (.html → { html })
demo-cli connection-data set microsoft mail_signature support@example.com --json '{"text":"Support team"}'
demo-cli connection-data unset microsoft mail_signature support@example.com
demo-cli connection-data import microsoft --file msgraph-settings.json --replace  # e.g. `msgraph-cli config export` output
msgraph-cli auth token-source refresh               # pick the change up now rather than at the token's expiry
```

The server validates every value against its registered data type, refuses unknown data types and invalid item keys,
and never echoes a value in an error. See `UserExternalConnectionData` in `@dereekb/firebase-server/model` for the
model, and the msgraph-cli REF for the signature precedence.

## Enum values

Persisted model fields store enum values raw (`s: 2`, `ps: 4`). With `--emit-models`, the API manifest generator also
writes `<NAMESPACE>_ENUM_MANIFEST`: the value table of every enum a model field references. Pass it to `runCli`:

```ts
runCli({
  cliName: 'demo-cli',
  modelManifest: DEMO_CLI_MODEL_MANIFEST,
  enumManifest: DEMO_CLI_ENUM_MANIFEST
});
```

```bash
demo-cli enum-info                                 # every enum: ENUM · VALUES · DESCRIPTION
demo-cli enum-info StorageFileProcessingState      # VALUE · NAME · DESCRIPTION
demo-cli enum-info StorageFileState Ghost --json   # {"ok":true,"data":{"enums":[…],"notFound":["Ghost"],"hint":"…"}}
demo-cli model-info storageFile                    # an ENUM column, then the value tables
```

- `enum-info` runs without a login, like `model-info`.
- A name must match the enum's declaration name exactly. A miss is not an error: it comes back in `notFound` with a
  `hint`. `--json` returns the same shapes as the MCP `enum-info` tool (`{ names, total }` when no name is given).
- With `enumManifest`, `model-info <model>` ends with the tables of the enums its fields use (`--json`: an `enums`
  array). `disableEnumInfo` drops the `enum-info` command but keeps those tables.
- The tables are bundled only when passed: about 47 KB minified for 75 enums.

### Data-model catalog (`info`)

With `modelManifest` or `enumManifest`, `runCli` also registers the auth-free `info [query..]` command, the CLI
counterpart of the MCP `<prefix>_api_info` tool. It describes the data model: models, their stored fields, and enum
value tables with the fields that use them. It returns catalog details only and decodes no values.

```bash
demo-cli info                                      # overview: GROUP · MODELS, then the enum names
demo-cli info created at --kind field              # KIND · NAME · MODEL · SUMMARY hits; page with --offset
demo-cli info --model notification --model gb      # full entries plus the enum tables their fields use
demo-cli info --enum NotificationSendState         # the value table, then Used by: MODEL · FIELD · LONG NAME
```

- Pass at most one of a query, `--model`, or `--enum`. `--model` / `--enum` repeat. An invalid combination exits 1
  with `MODEL_MANIFEST_INFO_INVALID_INPUT`; a lookup miss comes back in `notFound` with a `hint`.
- `--json` `data` is exactly the MCP tool's output (`mode`: `overview` / `search` / `model` / `enum`). Both surfaces
  share `resolveModelManifestInfoOutput` from `@dereekb/firebase/manifest`.
- `disableInfo: true` drops the command, e.g. when the app registers its own `info`.

## App docs (`docs`)

Every app CLI built with `runCli` / `createCli` gets an authenticated `docs` group. It reads the app API's
audience-gated docs (the `@dereekb/firebase-server` docs API at `/api/docs`) over the logged-in session. It is the CLI
twin of the MCP `search_<prefix>_documentation` tool and the `docs-read` built-in method, and it shares their results:
REST and MCP both call `DocsApiService`, so the ranking and the scope and audience checks are the same.

```bash
demo-cli docs list                                 # the docs you can read: id, title, description, tags
demo-cli docs list --sections                      # ...plus each doc's section ids
demo-cli docs search guestbook signing --limit 3   # keyword search; titles, tags, descriptions and section headings
demo-cli docs read getting-started                 # the raw markdown on stdout, frontmatter removed
demo-cli docs read guestbook/signing writing-an-entry   # one section
demo-cli docs read guestbook/signing --json        # {"ok":true,"data":{"id":…,"title":…,"content":…}}
```

- `search` sends `q` and `limit` only. `--limit` defaults to 8 and is capped at 50. When no doc matches every word, the
  server falls back to any word and marks the result `partial`.
- `read` prints `content` plus a newline and nothing else, so it pipes cleanly. When the server cut the doc at its
  maximum read length, one stderr line suggests reading it by section.
- A bare `docs` exits with "Specify a docs subcommand".

### Wiring

Nothing to wire: `createCli` registers the group as an API command, so the auth middleware always runs first.

- `disableDocs: true` drops it, for an app whose API does not mount `docsApiModuleMetadata()`.
- `docsCommandName` renames it (default `docs`).
- **The app wins a name clash.** If `configCommands` or `apiCommands` already holds a top-level command with the
  group's name (for example `createPackageRefsDocsCommand(...)`), the built-in is not registered. To keep both, rename
  one: `runCli({ docsCommandName: 'app-docs' })`, or `createPackageRefsDocsCommand({ cliName, refs, commandName: 'refs' })`.

### Output modes

- Markdown by default for all three subcommands.
- `--json` prints `{ ok: true, data }`, where `data` is the server's `DocsListResult` / `DocsSearchResult` /
  `DocsReadResult` (from `@dereekb/firebase`). `--pick` applies to each doc (`list`), each hit (`search`) or the top
  level (`read`), and `--dump-dir` writes the envelope too.
- An explicit `--pick`, `--dump-dir`, `--set-pick` or `--set-dump-dir` switches the command to JSON rather than being
  ignored.
- The dataset cache never applies (`--cache` / `--refresh` do nothing here). The responses are `private, no-store` and
  differ per user, the cache key carries no user identity, and every call is one cheap GET.

### Access: scope and audience

Every request needs a login. When the app sets the docs API's `requiredScope` (hellosubs sets `hellosubs` in dev and
staging), the login must also carry that scope. Each doc is then shown only to callers holding one of its audiences.

| Case | HTTP | `code` | `serverCode` | Suggestion |
|---|---|---|---|---|
| Login expired or revoked | 401 | `AUTH_UNAUTHORIZED` | — | Log in again (re-mint for a handoff credential). |
| The login lacks the docs scope | 403 | `AUTH_FORBIDDEN` | `MISSING_ENDPOINT_OIDC_SCOPE_ERROR` | Use an env whose scopes include it, or `auth setup --scopes` then `auth login`. The message names the scope. |
| Any other 403 | 403 | `AUTH_FORBIDDEN` | the server's | The generic role / permission text. |
| Doc missing, **or outside your audiences** | 404 | `NOT_FOUND` | `DOCS_NOT_FOUND` | Hidden docs read as not found, so ids cannot be probed. Use `docs list` / `docs search`. |
| Unknown section | 404 | `NOT_FOUND` | `DOCS_SECTION_NOT_FOUND` | Use a section id the error lists, or read the whole doc. |
| The API serves no docs route | 404 | `DOCS_API_NOT_AVAILABLE` | — | Check the env's `apiBaseUrl`, or that the API imports `docsApiModuleMetadata()`. |

An audience miss is never a 403: `list` and `search` leave the doc out, and `read` answers `DOCS_NOT_FOUND`.

An env with narrowed scopes does not carry the app scope. For example, hellosubs-cli's `external-token` and `msgraph-*`
envs answer `docs` with the 403 above; run it on the main env instead (`hellosubs-cli docs list --env dev`).

## Open editor pages (`editor-tab`)

An agent can look into the document editor pages that the signed-in person has open: what is open, what is selected, and
what is not saved yet. It asks the app's own server, the server asks the pages, and the question and its answer are deleted
again. Page and command have to be signed in as the same person, and a page answers only while its switch is on. Nothing
here edits a page.

```bash
demo-cli editor-tab read                     # what is open, selected and not saved
demo-cli editor-tab select <address..>       # select these, the main one last. With none, nothing is selected
demo-cli editor-tab show [proposal]          # draw the page with a proposal. With none, the document again
```

| Flag | Effect |
|---|---|
| `--document <id>` | The document it is about. Without it, the one used last |
| `--tab <name>` | The page to ask. Without it, the one used last |
| `--json` | The whole answer as JSON (`DbxEditorTabReply` of `@dereekb/util/editor-tab`), with no envelope around it |
| `--full` | Cuts no list and no line of the text |
| `--time` | Prints to stderr how long the question took, and how long the whole command took |

### Wiring

```ts
runCli({ cliName: 'demo-cli', editorTab: true });
```

- The API serves the EditorTab functions: `editorTabFunctionMap` of `@dereekb/firebase`, and `appEditorTabModuleMetadata()`
  of `@dereekb/firebase-server/model`.
- The web app links its pages to them with `dbxFirebaseEditorTabLink()` of `@dereekb/dbx-firebase/editor`.
- The login needs the scope `model.invoke`. Add it to the `scopes` of the env presets. A login from before that has to log
  in again. `auth login --read-only-scopes` drops the scope, so such a login cannot look.

### Output and exit codes

What a page answers can hold text that nobody has saved, so it goes to stdout only. `--dump-dir` never writes it to the
disk, also when one is saved in the config, and `--pick` does nothing. The generated `model editorTabUser` commands and `call`
print like any other API command and do follow a saved `--dump-dir`, so use `editor-tab` instead.

A refusal goes to stderr as a sentence with its code, and with `--json` to stdout.

| Exit code | Means |
|---|---|
| 0 | Done |
| 1 | Refused (somebody is typing, no such address, ...), or the call failed. A failed call prints the usual `{ ok: false, error, code }` envelope on stdout |
| 3 | No open page lets an agent look into it, or the one that was named is gone |
| 4 | The sign-in failed, as everywhere |
| 5 | A page did not answer in time. It may be closed, or asleep |

## Bulk downloads (for CLI authors)

`src/lib/download` is a shared engine for commands that copy many remote files into a local folder and can be
re-run to resume. It has three parts:

- **Opener + `downloadCliFile`** — streams one file to disk. The body goes to a partial file that is renamed
  into place only once complete, so an interrupted run never leaves a truncated file under the real name. A
  body that stops sending bytes for `idleTimeout` (60 s by default; the timer starts once `open` resolves, so the
  wait for headers is not counted) throws `CliDownloadStalledError`. A short body throws
  `CliDownloadIncompleteError`, and cancelling throws `CliDownloadAbortedError`.
- **Manifest store (`cliDownloadManifestStore`)** — reads and writes the JSON file that records what was written.
  Writes are atomic (mode 0600) and serialized. Call `saveSoon` after each file and `flush` before exiting.
- **Runner (`runCliBulkDownload`)** — runs tasks `concurrency` at a time through `runCliTaskWithRetry`: 4 attempts
  with 1–60 s equal-jitter backoff, and a classifier `retryAfter` honored for up to 5 minutes. It also enforces
  `maxTasks` / `maxBytes` budgets and a consecutive-failure breaker (`TOO_MANY_FAILURES`). On a fatal failure or
  an abort, it cancels the in-flight tasks and awaits them before rethrowing.

```ts
await ensureCliPrivateDir(dir); // 0700
const store = cliDownloadManifestStore<MyManifest>({ dir, fileName: '.my-cli-download.json', empty: () => ({ version: 1, files: {} }), accept: acceptMyManifest });
const manifest = await store.read();
const classify = composeCliDownloadFailureClassifiers(myApiFailureClassifier, defaultCliDownloadFailureClassifier);

await withCliInterruptSignal(async (signal) => {
  try {
    return await runCliBulkDownload({
      tasks: items.filter((x) => !manifest.files[x.id]).map((x) => ({
        key: x.id,
        bytes: x.size,
        run: (taskSignal) => downloadCliFile({ open: (s) => openMyItem(x.id, s), out: resolveCliDirChildPath(dir, x.name), signal: taskSignal, mtime: x.modified }).then((r) => r.bytes)
      })),
      concurrency: cliConcurrencyValue(argv.concurrency, { default: 4, max: 8 }),
      classify,
      signal,
      onTaskDone: (task) => { manifest.files[task.key] = { at: new Date().toISOString() }; store.saveSoon(manifest); }
    });
  } finally {
    await store.flush(); // an interrupted run keeps what it finished
  }
});
```

- `resolveCliDirChildPath` refuses a name that escapes the folder; `cliAvailableBytes` supports a free-space
  pre-check, and `isCliDirEmptyOrMissing` a "refuse a non-empty folder without a manifest" check.
- `cliIdleTimeoutOption` / `cliConcurrencyOption` add the shared `--idle-timeout` / `--concurrency` flags.
- The first Ctrl+C aborts the signal from `withCliInterruptSignal`, which lets the run save its manifest. A second
  Ctrl+C exits immediately.
- Keep output to counts, bytes and failure codes (`failedCodes`). Task `key`s are never printed.

## Bundling an app CLI

Set `thirdParty: true` on the CLI's `@nx/esbuild:esbuild` target, so its npm dependencies are inlined:

```json
"build": {
  "executor": "@nx/esbuild:esbuild",
  "options": { "bundle": true, "thirdParty": true, "format": ["esm"], "platform": "node", "external": ["class-validator", "class-transformer"] }
}
```

With `thirdParty: false`, every command starts by importing them from `node_modules`, and `date-fns` (which
`@dereekb/date` and `@dereekb/firebase` import) costs about 2 s of CPU by itself. Node 24 re-parses the owning
package's `exports` map on each ESM resolve; `date-fns` 4 has a 138 KB map and a 304-module barrel. A CLI whose
bundle has no bare `date-fns` import does not pay this.

If esbuild then reports unresolved optional plugins of `oxfmt` (`@prettier/plugin-oxc`, `prettier-plugin-astro`, ...),
add them to `external`. They are reached only through lazy `import()` for languages the CLI never formats.
`apps/demo-cli/project.json` has the full list.

`tools/scripts/check-cli-startup.mjs` in the dbx-components workspace is the guard: it runs `<cli> --version` and
fails on a package with a very large `exports` map loaded from `node_modules`, or on startup CPU over 20x a bare
`node -e 0`.

## Build-time API manifest

`dbx-cli-firebase-api-manifest` writes the app's `api.manifest.generated.ts` during the build. It
reads the `*Functions` groups in the app's `<APP>_FIREBASE_FUNCTIONS_CONFIG`, walks each group's
`.api.ts`, and emits one entry per callModel call (model, verb, specifier, params validator, docs).
`buildManifestCommands()` turns each entry into a `<cli> model <model> <verb>[-<specifier>]` command,
and `generate-mcp-manifest` turns the same manifest into `mcp.manifest.json`.

**Without `--api-dir` it lists what the `*Functions` groups declare, not what the app serves.** A
library group such as `NotificationFunctions` or `StorageFileFunctions` declares every call the
library offers, and an app usually wires only some of them. The CLI then shows commands the server
answers with `Invalid type to …` / `Invalid/unknown specifier for this function.`. With `--api-dir`,
the generator scans the app's callModel handler map (`<api-dir>/src/app/function/model/crud.functions.ts`,
the same scan `dbx_model_api_validate_app` runs) and drops every declared call it never wires. Each drop
is logged as `[unregistered]`.

### Flags

| Flag | |
|---|---|
| `--functions-config=<path>` | required; the app's `functions.ts` (workspace-relative or absolute) |
| `--output=<path>` | required; the manifest TS file to write |
| `--project=<name>` | the CLI project name; shown in the banner and used for the namespace (`demo-cli` → `DEMO_CLI_API_MANIFEST`) |
| `--api-dir=<path>` | the API app root; only calls its handler map wires are emitted |
| `--only=<model[,model]>` | emit only these models |
| `--strict` | exit 1 when a params validator is missing |
| `--emit-models` | also emit `<NAMESPACE>_MODEL_MANIFEST` (needed by `model-info`) and `<NAMESPACE>_ENUM_MANIFEST` (needed by `enum-info`) |
| `--emit-model-converters` | include each model field's converter expression text |

### Rules

- A bare (non-`onCallSpecifierHandler`) handler serves the default `_` specifier only. This matches
  how the MCP server wraps it.
- Constructs the scan can't read (a spread or computed key in a verb map, a non-literal verb map or
  `onCallSpecifierHandler(...)` config, a wrapped handler such as `inAuthContext(fn)`) keep every entry
  of that verb / model and print `[handler-map-opaque]`.
- A missing handler map, or one with no `<APP>_<VERB>_MODEL_MAP` / `<app><Verb>ModelMap` consts, exits 1.
- Dropped entries are skipped before validator binding, so they never print `[no-validator]` or count
  toward `--strict`.
- The MCP server already lists only the handlers registered at runtime, so its tool list is
  unaffected; `mcp.manifest.json` just carries fewer unused entries.

### Adopting it in an app

```json
"generate-api-manifest": {
  "inputs": ["...", "{workspaceRoot}/apps/demo-api/src/app/function/model/crud.functions.ts"],
  "options": {
    "command": "node dist/packages/dbx-cli/firebase-api-manifest/main.js --project=demo-cli --functions-config=components/demo-firebase/src/lib/functions.ts --output=apps/demo-cli/src/lib/manifest/api.manifest.generated.ts --emit-models --api-dir=apps/demo-api"
  }
}
```

Add the handler map to the target's `inputs`. Every API's `generate-mcp-manifest` depends on
`<cli>:generate-api-manifest`, so this input is what regenerates both manifests when a handler is
wired. Without it Nx serves the cached manifest and the newly wired call stays hidden. Don't add the
API project to the CLI's `implicitDependencies` instead: the API already depends on the CLI, so the
reverse edge would be a cycle.

## Build-time notification wiring check

`dbx-cli-generate-notification-manifest` checks an app's notification wiring during the build and
writes `notification.manifest.json`. A notification template or task type has to be registered in
two places that must agree: the `-firebase` component (type constants, `NotificationTemplateTypeInfo`
objects, the info record, `ALL_*_NOTIFICATION_TASK_TYPES`) and the API (the template configs-array
factory, `notificationTaskService({ validate, handlers })`). The server checks this at startup; this
generator catches the same problems before deploy.

It runs the same rules as the `dbx_notification_m_validate_app` MCP tool, over the same extraction as
`dbx_notification_m_list_app`, so the manifest and both tools always agree.

### What it checks

| Problem | Rule code(s) | Severity |
|---|---|---|
| A template type has a message factory but no info (or the info isn't in the info record) | `NOTIF_TEMPLATE_FACTORY_ORPHAN`, `NOTIF_TEMPLATE_INFO_MISSING`, `NOTIF_TEMPLATE_INFO_NOT_IN_RECORD`, `NOTIF_TEMPLATE_RECORD_MISSING` / `_NOT_WIRED` | error |
| A template type has an info but no message factory | `NOTIF_TEMPLATE_FACTORY_MISSING`, `NOTIF_TEMPLATE_FACTORY_ARRAY_MISSING`, `NOTIF_TEMPLATE_FACTORY_NOT_WIRED` | error |
| A task type in `validate` (directly or inside the app's own `ALL_*_NOTIFICATION_TASK_TYPES` arrays it spreads or names, at any depth) has no handler | `NOTIF_TASK_IN_VALIDATE_WITHOUT_HANDLER`, `NOTIF_TASK_NOT_REGISTERED_IN_SERVICE`, `NOTIF_TASK_HANDLER_NAME_MISMATCH` | error |
| An upstream task-type aggregate in `validate` (`...ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES`, `...ALL_FORM_SPACE_NOTIFICATION_TASK_TYPES`, or one of them as `validate` itself), directly or inside one of the app's own `ALL_*_NOTIFICATION_TASK_TYPES` arrays it spreads or names (`validate: ALL_NOTIFICATION_TASK_TYPES`, also under an alias, as a namespace member or through a local `const`), has no reachable upstream handler (`storageFileProcessingNotificationTaskHandler(...)`, `formSpaceSubmissionNotificationTaskHandler(...)`) | `NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED` | error |
| An upstream handler is reachable from `handlers`, but that service's `validate` doesn't list its aggregate, so startup no longer fails if the handler is removed (skipped when the scan can't read every value of `validate`) | `NOTIF_TASK_UPSTREAM_TASK_TYPES_NOT_IN_VALIDATE` | warning |
| A factory returns `emailContent` / `textContent` / `notificationSummaryContent` for a delivery method the info's `userConfigurableDeliveryMethods` (the defaults list email and the in-app summary; TEXT must be listed) and `forcedDeliveryMethods` leave out (an info that only forces methods is only sent by them) | `NOTIF_TEMPLATE_FACTORY_UNLISTED_DELIVERY_METHOD` | warning |
| An info forces texts, or forces a method while `onlySendToExplicitlyEnabledRecipients` is `true` | `NOTIF_TEMPLATE_FORCED_TEXT_DELIVERY_METHOD`, `NOTIF_TEMPLATE_FORCED_DELIVERY_METHOD_EXPLICIT_OPT_IN` | error |
| An info sets `onlyTextExplicitlyEnabledRecipients: false` without listing TEXT in `userConfigurableDeliveryMethods` | `NOTIF_TEMPLATE_TEXT_DEFAULT_WITHOUT_TEXT_DELIVERY_METHOD` | error |
| A NotificationTaskBot wiring gap: the script registry, the NTBR handler, scripts vs. processors, the repair cron, the `ntb` rule, the `nat` index (only checked for apps that use bots) | `NOTIF_TASK_BOT_*` | error / warning |

…plus the rest of the `dbx_notification_m_validate_app` rule set (`dbx_explain_rule <CODE>` describes any
code). The delivery-method check is a heuristic: it scans the factory's own source plus the function
its `factory:` names, so content built in a shared helper is missed.

The runtime startup checks in `@dereekb/firebase-server/model` stay in place as the backstop. They
also cover what a static scan can't see: upstream task types other than the StorageFile, FormSpace and
NotificationTaskBot ones, task services whose `handlers` the tracer can't follow completely, a `validate` that is
neither an array literal nor an aggregate the scan can pin (one of the app's component aggregates or an upstream one, named directly, under an alias, as a namespace member or through a local `const`), factories registered through `NOTIFICATION_TEMPLATE_SERVICE_DEFAULTS_OVERRIDE_TOKEN`, and wiring built through
indirection the tracer can't follow.

### What it scans

- component: `<component-dir>/src/lib/model/notification/**`
- API: `<api-dir>/src/app/common/model/notification/**`, `<api-dir>/src/app/common/firebase/**` and
  `<api-dir>/src/app/function/notification/**` (where the notification schedule runs the
  NotificationTaskBot repair sweep)
- workspace: `firestore.rules` and `firestore.indexes.json`, for the NotificationTaskBot `ntb` rule
  and `ntb.nat` index checks (see `--rules-file` / `--indexes-file`)

Only non-spec `.ts` files are read.

### Flags and exit codes

| Flag | |
|---|---|
| `--component-dir=<path>` | required; the app's `-firebase` component root (workspace-relative or absolute) |
| `--api-dir=<path>` | required; the API app root |
| `--output=<path>` | manifest JSON path; required unless `--cli-output` is given |
| `--cli-output=<file.ts>` | optional; also emit the TypeScript notification manifest the CLI's [notification commands](#notifications) read |
| `--project=<name>` | optional, for `--cli-output`; names the emitted constants (`demo-cli` → `DEMO_CLI_NOTIFICATION_MANIFEST`, default `CLI_`) |
| `--app=<name>` | optional; stamped as `app.name`, defaults to the basename of `--api-dir` |
| `--rules-file=<path>` | optional; the Firestore rules read for the NotificationTaskBot `ntb` rule check, default `firestore.rules` |
| `--indexes-file=<path>` | optional; the Firestore indexes read for the NotificationTaskBot `ntb.nat` index check, default `firestore.indexes.json` |
| `--strict` | treat every warning as blocking |
| `--allow-warning=<CODE>` | repeatable; never block on that warning code (error codes can't be allowed) |
| `--max-warnings=<N>` | block when the non-allowed warnings exceed N |

- **Exit 0**: no blocking findings. The manifest is written (atomically, via `<output>.tmp`), with
  any warnings in its `findings`.
- **Exit 1**: a validator error (or a blocking warning under `--strict` / `--max-warnings`), a wrong
  `--component-dir` / `--api-dir`, or a missing flag. Each finding is printed to stderr, errors with
  a `fix:` line. The manifest is **not** written, and any manifest an earlier, passing run left at
  `--output` is deleted.

### The manifest

`notification.manifest.json` holds `version`, `generatedAt`, `app`, then the
`dbx_notification_m_list_app` report (`componentDir`, `apiDir`, the info-record / configs-array
factory wiring flags, `taskServiceCallCount`, and one entry per template and task with its
registration state), then `errorCount`, `warningCount` and `findings`
(`{ code, severity, message, side, file }`). Template entries include
`notificationModelIdentity`, `targetModelIdentity`, `userConfigurableDeliveryMethods` (with a
`default` / `declared` / `unresolved` source), `forcedDeliveryMethods` (with the same kind of source) and
`factoryContentDeliveryMethods`. The `taskBot` section lists the NotificationTaskBot wiring: the
script registries (with `wired`), the `appNotificationTaskBotScriptConfigService(...)` calls, the NTBR
handlers (with `reachable`, their processors and `validate`), `taskTypesInTaskServiceValidate`,
`repairCalls`, and one entry per script type with its config, `dataTypeSource`, `inRegistry`,
`inHandlerValidate` and processors; apps without bots get `inUse: false` and empty lists. The
`--cli-output` module does not include it. Type it with
`notificationManifest.NotificationManifest` from `@dereekb/dbx-cli/validate`. Nothing reads it at
runtime.

### Adopting it in an app

Add an nx target to the API project and list it in `build.dependsOn`:

```json
"generate-notification-manifest": {
  "executor": "nx:run-commands",
  "outputs": ["{workspaceRoot}/dist/apps/<app>-api/notification.manifest.json"],
  "inputs": [
    "{workspaceRoot}/components/<app>-firebase/src/lib/model/notification/**/*.ts",
    "{workspaceRoot}/apps/<app>-api/src/app/common/model/notification/**/*.ts",
    "{workspaceRoot}/apps/<app>-api/src/app/common/firebase/**/*.ts",
    "{workspaceRoot}/apps/<app>-api/src/app/function/notification/**/*.ts",
    "{workspaceRoot}/firestore.rules",
    "{workspaceRoot}/firestore.indexes.json"
  ],
  "options": {
    "command": "npx dbx-cli-generate-notification-manifest --component-dir=components/<app>-firebase --api-dir=apps/<app>-api --output=dist/apps/<app>-api/notification.manifest.json",
    "cwd": "{workspaceRoot}"
  }
}
```

```json
"build": {
  "dependsOn": ["build-base", "generate-notification-manifest"]
}
```

A failing check then fails `build`, and with it anything that depends on `build` (CI, deploy). Don't
add it to `serve`: nothing reads the manifest at runtime, and the server's startup checks already
cover `serve`. The dbx-components workspace itself runs the locally built bundle
(`node dist/packages/dbx-cli/generate-notification-manifest/main.js`) with a `dependsOn` on
`dbx-cli:build`; see `apps/demo-api/project.json`. `dbx_artifact_file_convention` for
`notification-template` / `notification-task` shows the same target with your directories filled in.

## Build-time docs manifest

`dbx-cli-generate-docs-manifest` builds `docs.manifest.json` for an API app's audience-gated docs: the markdown under
`apps/<app>-api/src/assets/docs/` that the `@dereekb/firebase-server` docs API (`/api/docs`) and the MCP documentation
tools serve. The server only serves docs listed in the manifest, refuses any whose bytes no longer match it, and shows
each doc only to callers holding one of its audiences. App CLIs read them with `<cli> docs` (see
[App docs](#app-docs-docs)).

Each doc declares its audience in frontmatter. `any` means any authenticated caller; every other audience must be in
`--audiences`:

```md
---
title: Rotating keys
description: How to rotate the signing keys.
tags: [ops, security]
audience: [admin]
---
# Rotating keys
## Before you start
```

The frontmatter is read by `@dereekb/util` `parseMarkdownFrontmatter` with `typedScalars: false`, so every value stays a
string. Lists are `[a, b]` or indented `- item` rows, and a ` #` starts a comment.

Sections are the H2/H3 headings (outside code fences), with slugged ids a client can read one at a time.

### Flags and exit codes

| Flag | |
|---|---|
| `--docs-dir=<path>` | (required) the docs folder |
| `--output=<path>` | (required) the manifest to write. Put it next to `mcp.manifest.json`, never under `dist/.../assets/` |
| `--audiences=<a,b>` | (required) the audience allow-list, recorded in the manifest |
| `--app=<name>` | app name stamped onto the manifest |
| `--default-audience=<a,b>` | audience for docs without one (there is no implicit default) |
| `--strict` | treat warnings (unknown frontmatter keys, a missing title) as errors |
| `--allow-empty` | allow a folder with no docs yet (the docs tools stay hidden) |

A doc without an audience, an unknown audience, a non-`.md` file, a dotfile (Firebase drops `**/.*` at deploy) or a
symlink that leaves the folder is an error: the generator exits 1 and deletes any stale manifest.

### Adopting it in an app

```json
"generate-docs-manifest": {
  "executor": "nx:run-commands",
  "outputs": ["{workspaceRoot}/dist/apps/<app>-api/docs.manifest.json"],
  "inputs": ["{workspaceRoot}/apps/<app>-api/src/assets/docs/**/*"],
  "options": {
    "command": "npx dbx-cli-generate-docs-manifest --docs-dir=apps/<app>-api/src/assets/docs --output=dist/apps/<app>-api/docs.manifest.json --app=<app>-api --audiences=admin,user",
    "cwd": "{workspaceRoot}"
  }
}
```

List it in both `build.dependsOn` and `serve.dependsOn`: unlike the notification manifest, the server reads this one at
runtime. Never point `docsRoot` at (or under) the download module's `secureAssetsRoot`, or every doc could be minted as a
signed download regardless of its audience.

---

## Publishing to npm from CircleCI

`dbx-cli-publish-npm` publishes every package that has a `ci-publish-npmjs` target through npm trusted publishing. It asks npm
about all of them before it publishes the first one, publishes dependencies first, and can be rerun. Options and setup:
[refs/npm-publish/REF.md](./refs/npm-publish/REF.md).
