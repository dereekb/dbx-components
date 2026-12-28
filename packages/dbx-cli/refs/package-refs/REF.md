---
name: package-refs
description: "How a package ships its own agent docs (dbx-claude refs) inside its npm package, so the doc an agent reads matches the installed version. Covers the layout (`refs/<name>/REF.md` plus flat `references/<doc>.md` sub-docs), the `package.json` `dbxClaude.refs` declaration (only `name` + `triggers`; packages can only suggest), the rollup / `ng-package.json` asset line, writing text that is public and names docs instead of tool calls, embedding the same files in a CLI bundle with `?raw` imports and an esbuild `.md` text loader, the shared `<cli> docs [topic]` command (`createPackageRefsDocsCommand`, renamable with `commandName` because `runCli` app CLIs reserve `docs` for the app API's docs), the `validatePackageRefs` spec, how dbx-claude discovers and resolves package refs (`references.packages`, precedence, ids, shadowing), how the dbx-components MCP server serves them as guides (`dbx_search`, `dbx_get`, the `guides` config), and moving a bundled dbx-claude ref into its package. Also package services: the names-only service definitions (`services/<id>.json` + `dbxClaude.services`) of the external services and config a package's code reads, their field reference, the rollup / `ng-package.json` asset lines, and verifying them with `dbx-claude services check`. Also the release migration notes `@dereekb/util` ships (`migration-notes/<version>.json` + `dbxClaude.migrationNotes`): editing a record, writing a `detect` check, and dropping a note. Ships with `@dereekb/dbx-cli`."
---

# Package-shipped refs

A package can ship its own agent docs ("refs") inside its npm package. dbx-claude reads them from the
project's installed dependencies, so the doc an agent reads always matches the installed version. A
package with a CLI also embeds the same files in its bundle and prints them with `<cli> docs`. The
same mechanism ships *service definitions*: names-only descriptions of the external services and env
config the package's code reads (see "Package services"), and *release migration notes* (see "Release
migration notes").

This is for authors of `@dereekb/*` packages, and of any package a dbx-claude project consumes. The
first adopters are `@dereekb/microsoft` (`msgraph-cli`) and `@dereekb/dbx-cli` (this doc).

There is exactly one copy of each doc: the files under `refs/`. The published package, the CLI bundle,
dbx-claude and the dbx-components MCP server all read them. Never hand-maintain a second copy.

## Layout

```
packages/<pkg>/
  package.json              # "dbxClaude": { "refs": [ ... ], "services": [ ... ] }
  rollup.config.cjs         # or ng-package.json: copies refs/ and services/ into the published package
  services/                 # optional: dbx-claude service definitions
    <id>.json               # one service; "id" = <id>
  refs/
    <name>/
      REF.md                # frontmatter: name (= <name>), description
      references/           # optional
        <doc>.md            # sub-doc; key = file name without .md; flat, no subfolders
```

- Published as `node_modules/<pkg>/refs/<name>/REF.md` (plus `references/`).
- `<name>` and `<doc>` match `^[a-z0-9][a-z0-9-]*$`.
- REF.md frontmatter is `name` + `description`, like a bundled dbx-claude ref. The `description` is what
  an agent sees before it fetches the doc, so name the commands, options and error codes it covers.
- REF.md lists every sub-doc key (the hub convention). Only `.md` files ship.
- Cross-link other refs by name ("the `cli-handoff` ref"), never by path, id or tool call.

## Declaration: `package.json` → `dbxClaude.refs`

```json
"dbxClaude": {
  "refs": [
    {
      "name": "msgraph-cli",
      "triggers": [
        { "words": ["msgraph-cli", "Microsoft Graph"] },
        { "pathContains": ["/microsoft/cli/"], "capabilities": ["dbx-components"], "every": 8 }
      ]
    }
  ]
}
```

- **Allowed keys:** `name` (required) and `triggers` (optional). A trigger is the same object as a
  dbx-claude marker `references.project[].triggers` entry: `words`, `fuzzyWords`, `pathContains`,
  `suffixes`, `toolNames`, `capabilities`, `every`, … Keys in one trigger are ANDed; triggers are ORed.
- **Rejected keys:** `id`, `path`, `source`, `delivery`, `tone`, `reReadOnRefire`, `maxFires`,
  `maxDenies`. A package can only *suggest*: dbx-claude always delivers a package ref as a read hint,
  and coerces a per-trigger `tone` / `delivery` to `hint` / `read`. A consuming project that wants
  more escalates through its own `hints.refs.<name>` override.
- Pick trigger words an agent would only say about this package. Bare generic words (`REF.md`,
  `Graph`, `docs`) fire in every session.
- The key rides into `dist` untouched: the build copies the source `package.json` keys.

## Build wiring

Add one entry to the package's root `rollup.config.cjs` `assets`:

```js
{ glob: '**/*.md', input: 'packages/<pkg>/refs', output: 'refs' }
```

Nx moves a glob's literal prefix into `input`, so `{ glob: 'packages/<pkg>/refs/**', input: '.', output: '.' }`
would drop the `refs/` folder name. Use the form above. Nothing else is needed: there is no `files`
whitelist.

A package built with ng-packagr has no rollup config. Add the entry to the `assets` of its root
`ng-package.json`, with paths relative to that file:

```json
{ "glob": "**/*.md", "input": "refs", "output": "refs" }
```

`tools/scripts/finalize-esm-exports.mjs` runs after each package build and fails when a declared ref has
no `refs/<name>/REF.md` in `dist`.

## Writing for every reader

The text ships on npm, and more than one tool serves it. An app may read it without dbx-claude.

- **It is public.** No names of private apps, people or customers, no local paths, no session or queue ids.
- **Name a doc, not a tool call.** Write "see the `dbx-new-model` ref, sub-doc `api-steps`", never
  `dbx-claude-ref { ... }`. The reader's tool may be a different one.
- **Do not link to files of this repo.** An app cannot open them. Put a short sample in the text.
- **Keep sections small.** At most 12,000 characters per section and 30,000 per doc.

## Embedding in a CLI bundle

A package CLI embeds the same files, so a single-file CLI download carries its docs too.

1. Import every file with `?raw` in one module, e.g. `src/lib/docs/<cli>.docs.ts`:

   ```ts
   import { type EmbeddedPackageRefs } from '@dereekb/dbx-cli';
   import msgraphCliRef from '../../../../refs/msgraph-cli/REF.md?raw';

   export const MSGRAPH_CLI_PACKAGE_REFS: EmbeddedPackageRefs = {
     packageName: '@dereekb/microsoft',
     refs: [{ name: 'msgraph-cli', content: msgraphCliRef /* , docs: { mail: mailDoc } */ }]
   };
   ```

2. Tell esbuild to load `.md` as text. In the CLI's `build-base` target (`@nx/esbuild:esbuild`), set
   `options.esbuildOptions.loader` to `{ ".md": "text" }`. esbuild strips `?raw` and inlines the text.
3. Type the import. Add `src/markdown-raw.d.ts`:

   ```ts
   declare module '*.md?raw' {
     const content: string;
     export default content;
   }
   ```

   Specs already get `*?raw` from `vite/client`, and Vitest loads `?raw` natively.
4. Register the shared command with the CLI's *config* commands (no auth, no output filtering):

   ```ts
   const configCommands = [AUTH_COMMAND, CONFIG_COMMAND, outputCommand, createPackageRefsDocsCommand({ cliName: MSGRAPH_CLI_NAME, refs: MSGRAPH_CLI_PACKAGE_REFS })];
   ```

   `commandName` (default `docs`, `DEFAULT_PACKAGE_REFS_DOCS_COMMAND_NAME`) renames the command; the index heading
   and the `Run:` hints follow it.

`<cli> docs` prints a markdown index; `<cli> docs <ref>` prints REF.md verbatim (frontmatter
included, byte-identical to what dbx-claude serves); `<cli> docs <ref>/<doc>` prints a sub-doc, and a
bare `<doc>` works when exactly one ref has it. `--json` wraps either in the `{ ok, data }` envelope.
Errors: `DOCS_TOPIC_NOT_FOUND` (unknown topic) and `DOCS_TOPIC_AMBIGUOUS` (a bare doc two refs share);
both list the topics in `suggestion`.

In an app CLI built with `runCli` / `createCli`, `docs` is the built-in, authenticated group that reads the app
API's docs (`docs list | search | read`). Register package refs there as `createPackageRefsDocsCommand({ cliName,
refs, commandName: 'refs' })` to keep both. An app command named `docs` still works: the built-in steps aside (or
rename it with `runCli({ docsCommandName })`). Standalone yargs CLIs such as msgraph-cli and trello-cli keep `docs`.

Nx's `^production` input already invalidates the CLI bundle and its tests when a REF.md changes, so
the embedded copy cannot go stale.

## Validate it in a spec

`validatePackageRefs` checks the declaration, that each REF.md exists with a matching frontmatter
`name` and a `description`, that every `refs/` folder is declared and every sub-doc is flat and listed
in REF.md, that the asset entry is present, and (given `embedded`) that the CLI embeds exactly the files
on disk. The asset entry is looked for in `ng-package.json` when the package has one, otherwise in
`rollup.config.cjs`. Both report the code `ROLLUP_ASSET_MISSING`; the finding's `path` names the file.

```ts
import { validatePackageRefs } from '@dereekb/dbx-cli';
import { resolve } from 'node:path';
import { MSGRAPH_CLI_PACKAGE_REFS } from './msgraph.docs';

describe('msgraph-cli package refs', () => {
  it('should ship and embed every declared ref', () => {
    expect(validatePackageRefs({ packageRoot: resolve(import.meta.dirname, '../../../..'), embedded: MSGRAPH_CLI_PACKAGE_REFS })).toEqual([]);
  });
});
```

A package without a CLI drops `embedded`. Trigger contents are not checked here; dbx-claude's doctor
owns the trigger schema.

`@dereekb/dbx-web`, `@dereekb/dbx-form` and `@dereekb/firebase` have no such spec. The first two cannot
load `@dereekb/dbx-cli` under the Angular test preset, and `@dereekb/dbx-cli` depends on the third. They
are validated by path in `packages/dbx-cli/src/lib/package-refs/dbx-cli.package-refs.spec.ts`; add a
package with the same problem to the list there.

## How dbx-claude finds them

- **Discovery.** dbx-claude reads the direct `dependencies`, `devDependencies` and
  `optionalDependencies` of the project's nearest `package.json`, resolves each through
  `node_modules` (Node's walk-up lookup), and reads its `dbxClaude.refs`. Content is read live from
  the installed package and never deployed.
- **Trust.** Only `@dereekb/*` packages are read by default: a dependency's refs are text an agent
  acts on. Other scopes opt in through the marker's `references.packages.allow`.
- **Workspace sources.** A repo that authors packages lists their folders in
  `references.packages.workspace` (dbx-components: `["packages/*"]`); a workspace source wins over
  `node_modules`.
- **Precedence by name.** A project's declared ref (or `.cloud` skill) beats a package ref, which
  beats a bundled dbx-claude ref. Two packages declaring one name: the first package name wins and
  the doctor warns.
- **Ids.** Package refs are fetched by name (`dbx-claude-ref { ref: 'msgraph-cli' }`). A package ref
  that shadows a bundled ref also answers that bundled id, and the bundled ref's triggers are dropped
  in that project.
- **Config.** `references.packages` takes `enabled`, `allow`, `exclude` and `workspace`; see the
  `dbx-claude-config` ref (id 17). `dbx-claude doctor` lists the discovered refs as `name ← pkg@version`.

## How the MCP server serves them

`@dereekb/dbx-components-mcp` serves the same files as its `guide` catalog, so an app without dbx-claude can
read them too. The files are read once, when the server starts.

- **Discovery.** Every `@dereekb/*` package in the first `node_modules/@dereekb` above the working
  directory, also one that is only installed because another package needs it. Other scopes are not read.
- **Workspace sources.** `"guides": { "workspace": ["packages/*"] }` in `dbx-mcp.config.json`, relative to that
  file. A workspace package wins over the installed one. Two packages with one ref name: the first package
  name wins, with a warning on stderr.
- **Ids.** `guide/<name>`, `guide/<name>/<sub-doc>`, and either with `#<section>`. A section id is the slug of
  its H2 or H3 heading; a repeated heading gets `-2`, `-3`.
- **Search.** `dbx_search` ranks the sections and shows the best one of each doc. The headings weigh most, so
  write the heading a reader would search for. Next come the frontmatter `search` words, which count for
  the doc that has them (`search: [npm, release]`), and then the `description`. A word of the
  text itself counts least.
- **Reading.** `dbx_get` returns a doc of up to 8,000 characters whole. A longer one returns the text above its
  first section and a list of the sections, so say there what the guide is for.
- **Check.** `packages/dbx-components-mcp/src/tools/guides.workspace.spec.ts` reads every ref of this repo and
  fails on a `dbx_…` tool or argument that does not exist.

The code is `loadPackageRefs` in `@dereekb/dbx-cli`.

## Package services

A package also ships **service definitions**: names-only descriptions of the external services and
config its code reads (env vars, and fields of an app's `environment*.ts`). dbx-claude merges them
with the project's `.dbx-claude/services.json` (consumers, project services, `extends: true`
extensions) and answers `dbx-claude services key <KEY>` / the `dbx-claude-services` tool: who reads
the key, its level per environment, where the value lives, and which refs to read. A definition
never holds a value.

**Layout and declaration.** `packages/<pkg>/services/<id>.json`, plus `"services": ["<id>"]` beside
`refs` in `dbxClaude`. Ids match `^[a-z0-9][a-z0-9-]*$` and the file's `id` equals its name. The npm
package root declares for all its subpath entry points (`@dereekb/nestjs/stripe` ships from
`packages/nestjs/services/`); a sub-entry `package.json` is never read.

```json
{
  "id": "stripe", "title": "Stripe", "kind": "external",
  "purpose": "Payments: the Stripe API client and the Stripe webhook receiver.",
  "configure": "Import StripeWebhookModule from @dereekb/nestjs/stripe ...",
  "refs": ["dbx-api-backend"], "keywords": ["stripe", "payments"],
  "items": [{ "key": "STRIPE_SECRET", "description": "Stripe secret API key.", "secret": true,
    "required": { "dev": "optional", "prod": "required" },
    "readBy": [{ "entry": "@dereekb/nestjs/stripe", "symbol": "stripeServiceConfigFactory", "file": "stripe/src/lib/stripe.module.ts", "module": "StripeWebhookModule" }],
    "whenMissing": { "unset": "boot", "placeholder": "feature" } }]
}
```

**Definition fields.** Required: `id`, `title`, `kind` (`external | internal | platform`), `purpose`,
`items`. Optional: `links` (`docs | console | status`, https only), `configure`, `refs`, `keywords`,
`tags`, `dependsOn` (service ids implied when this one is used), `requirements`, `alsoReads`,
`feature`, `notes`.
An unknown field is dropped with an `unknown-field` finding.

**Item fields.** Required: `key`, `description`, `required`. `key` is `^[A-Z_][A-Z0-9_]*$` on the
`env` surface (default), or a dot path with no `*` on `surface: "environment"` (`mapbox.token`).
Optional: `secret`, `default`, `fallback` (a key of the same surface), `format` (`string | url |
boolean | number | hex64 | enum | list | json`; `values` only with `enum`), `providedBy`
(`developer | platform`), `status` (`active | unread | deprecated`; `replacedBy` only with
`deprecated`), `readBy` (`[{ entry?, symbol?, file?, module? }]`, `file` package-relative, no line
number), `whenMissing`, `standIn`, `feature`, `source`, `logs`, `tags`, `refs`, `notes`.

- **`required`** is `required | optional | unused`, or a map of `dev | test | staging | prod | *`.
  A map falls back `test → dev`, `staging → prod`, then `*`, then `unused`; write `test` only when it
  differs from dev.
- **`secret`**: set it explicitly on every env item (the name heuristic mislabels SIDs and write
  keys). Never on an `environment` item; never with a `default`.
- **`requirements`**: `[{ id, oneOf: [[keys], [keys]], in?, description }]`, only where the code
  accepts either alternative (an auth token or an API key pair). `oneOf` needs at least two
  alternatives of this service's own keys; the members are individually `optional`.
- **`alsoReads`**: every key has exactly one owning service. Another service whose code reads it
  lists it in `alsoReads`; declaring it twice raises `key-collision`, across surfaces too.
- **`whenMissing`**: what the reading code does without a usable value, per state (`unset`, `empty`,
  `placeholder`): `boot` (the app does not start), `feature` (only the feature fails) or `none`, or a
  map like `required`'s. `empty` defaults to `unset`; `placeholder` also covers a malformed value. It
  is separate from `required`: a key can be `optional` in dev and still stop the app when it is unset.
  Start the module in each state to find out. A `requirements` group takes one effect, and its first
  alternative must start every app that uses the service, because the suggested fix uses it.
- **`readBy[].module`**: the module class or `app…ModuleMetadata` helper whose import makes an app
  read the key. Name one on every NestJS and web reader, and add a reader for each module that imports
  the reading one. If one is missing, `services status` can report a needed key as unused.
- **`standIn`**: a non-secret value that starts the app where `placeholder` does not (`sandbox`).
  Never a value that can be right in prod: status treats a stand-in as missing there.
- **`feature`**: what the real value turns on ("calling Stripe"). **`source`**: where it comes from,
  `{ kind, url?, note? }`; `kind` is `generate | console | oauth-app | project | deploy`.
- **`logs`**: exact fragments of the startup error (12+ characters, with a space), only when the
  message does not name the key.

**Conventions.**
- `required` means the consumer fails unless a real value is set; the `.env` template placeholder
  does not count. A key boot checks only for presence is `{ "dev": "optional", "prod": "required" }`;
  a key the code rejects as a placeholder outside tests is `{ "dev": "required", "test": "optional",
  "prod": "required" }`; a spec-only switch is `{ "test": "optional" }`.
- `refs` must resolve in every downstream project: bundled dbx-claude refs or `@dereekb` package
  refs. A project-only ref goes in that project's `extends: true` entry.
- `links` and `source.url` only where the package's own docs already cite the URL. `default` only for
  stable code literals.

**Names only.** Never a value: no example key, token or id. A key-shaped literal in any text field
rejects the whole file (`secret-literal`).

**Build wiring.** Rollup packages add, next to the refs line:

```js
{ glob: '*.json', input: 'packages/<pkg>/services', output: 'services' }
```

ng-packagr resolves `input` from the `ng-package.json` folder, so Angular packages add
`{ "glob": "*.json", "input": "services", "output": "services" }` to `ng-package.json` `assets`.

**Verify.** `dbx-claude services check` shows no `undeclared-key` for the package's keys and no
`invalid-definition`, `id-mismatch`, `missing-service-file` or `key-collision`;
`dbx-claude services show <id>` reads right, and `dbx-claude services status` marks none of the
package's keys as "not declared". After a build, `dist/packages/<pkg>/services/<id>.json`
exists and the dist `package.json` keeps `dbxClaude.services`.

## Release migration notes

`@dereekb/util` ships what each release asks of an app: `packages/util/migration-notes/<version>.json`,
declared with `"dbxClaude": { "migrationNotes": "migration-notes" }`. One package carries the notes of
all `@dereekb/*` packages, and `util` is the one every app installs. An app lists what it still has to do
with `dbx-claude migration-notes check` or the `dbx-claude-migration-notes` tool.

**Where notes come from.** Sessions declare them with `dbx-claude-log` `migrationNotes`. The release
train's prep commit writes the record of the new version and the matching block of `VERSION_MIGRATION.md`.
Do not edit that block: the next write replaces it. `migrationNotes` in `.dbx-claude/dbx-claude.json`
sets the folder, the doc, and which commits must declare notes.

**Editing a record.** The file is the source of truth once it exists, so fix a note there:

- Reword a note freely, but never change its `id`: apps store their decisions under it.
- Add a missing note with `"source": "manual"` and its `commits`. A commit a note names leaves
  `undeclared`.
- Move a note that does not belong in the release (its change was reverted) to `dropped`, with a
  `reason`. In the record of the next release, a deleted note comes back with the next write.
- Set `"every": true` on a step that repeats on every upgrade, such as regenerating manifests.
- The records are public on npm. Never name an app, its files or its open problems.

Then run `dbx-claude migration-notes write`, which refreshes the doc and must not change the record.

**`detect`** lets the check decide for an app instead of asking someone to look. Prefer one on every
`required` and `check` note. It holds lists of probes, `{ "files": <globs>, "match"?: <regex>, "absent"?: true }`:

- `applies`: the note concerns the app only when all of these match.
- `needed`: work is left while any of these matches.
- `done`: done when all of these match. Read only without `needed`.

```json
"detect": {
  "applies": [{ "files": "apps/*-cli/project.json" }],
  "needed": [{ "files": "apps/*-cli/project.json", "match": "\"thirdParty\":\\s*false" }]
}
```

Test for the old state in `needed` rather than for one new form in `done`, and run the check against a
real app that has the change and one that does not. `{version}` in a `match` is the version the app
moves to. For a scaffolded file `detect` is the only way to decide, because apps do not install
`@dereekb/dbx-components-cli`.

**Build wiring.** `packages/util/rollup.config.cjs` copies the folder:
`{ glob: '*.json', input: 'packages/util/migration-notes', output: 'migration-notes' }`.

## Moving a bundled dbx-claude ref into its package

1. Copy `capability/hint/refs/<name>/REF.md` (and `references/`) to `packages/<pkg>/refs/<name>/`,
   correct it against the code, and keep the same name so the bundled id keeps answering.
2. Port its `config.ts` triggers into the `dbxClaude.refs` entry (drop `delivery` / `tone`).
3. Wire the asset line, the CLI embedding and the spec as above.
4. In dbx-claude, replace the bundled REF.md with a short pointer and keep its id slot and triggers
   (bundled ids must stay contiguous). The pointer only shows in projects whose installed package
   predates the shipped ref, so it tells them to upgrade.

**When the name changes.** A package ref replaces a bundled one only when the names are equal, and a ref
name allows no underscore, so `dbx__guide__firestore-rules` has to become `dbx-firestore-rules`. Until
dbx-claude maps the old name to the new one, both are suggested. File that mapping as a follow-up in
dbx-claude, and search this repo for the old name: tool texts and rule catalogs name guides too.

## Checklist

- [ ] `refs/<name>/REF.md` with frontmatter `name` + `description`; sub-docs flat under `references/` and listed in REF.md
- [ ] `package.json` `dbxClaude.refs` entry: `name` + specific `triggers`, nothing else
- [ ] `rollup.config.cjs` asset `{ glob: '**/*.md', input: 'packages/<pkg>/refs', output: 'refs' }` (ng-packagr: `{ "glob": "**/*.md", "input": "refs", "output": "refs" }` in `ng-package.json`)
- [ ] The text is public and names docs, not tool calls
- [ ] CLI only: `?raw` imports, esbuild `.md` text loader, `markdown-raw.d.ts`, `createPackageRefsDocsCommand` in the config commands
- [ ] A spec asserting `validatePackageRefs(...)` returns `[]`
- [ ] After a build: `dist/packages/<pkg>/refs/<name>/REF.md` exists and `<cli> docs` lists it
- [ ] Services: `services/<id>.json` per service the code reads, ids in `dbxClaude.services`
- [ ] Services: the rollup asset `{ glob: '*.json', input: 'packages/<pkg>/services', output: 'services' }` (ng-packagr: `input: "services"` in `ng-package.json`)
- [ ] Services: `whenMissing` on every item and `readBy[].module` on every NestJS / web reader; `dbx-claude services status` marks none of the package's keys as "not declared"
- [ ] Services: a clean `dbx-claude services check`, and after a build `dist/packages/<pkg>/services/<id>.json` exists
