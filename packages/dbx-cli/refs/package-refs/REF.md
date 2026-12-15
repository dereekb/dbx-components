---
name: package-refs
description: "How a package ships its own agent docs (dbx-claude refs) inside its npm package, so the doc an agent reads matches the installed version. Covers the layout (`refs/<name>/REF.md` plus flat `references/<doc>.md` sub-docs), the `package.json` `dbxClaude.refs` declaration (only `name` + `triggers`; packages can only suggest), the rollup asset line, embedding the same files in a CLI bundle with `?raw` imports and an esbuild `.md` text loader, the shared `<cli> docs [topic]` command (`createPackageRefsDocsCommand`, renamable with `commandName` because `runCli` app CLIs reserve `docs` for the app API's docs), the `validatePackageRefs` spec (rollup or `ng-package.json` asset form), how dbx-claude discovers and resolves package refs (`references.packages`, precedence, ids, shadowing), and moving a bundled dbx-claude ref into its package. Also package services: the names-only service definitions (`services/<id>.json` + `dbxClaude.services`) of the external services and config a package's code reads, their field reference, the rollup / `ng-package.json` asset lines, the `validatePackageServices` spec (declaration, files, shape, asset line, and every exported `*_ENV_VAR` / `*_CONFIG_KEY` / `*_ENV_KEY` constant declared; `ignoreConstants`; the `!dbx-cli` implicit-dependency negation), and verifying them with `dbx-claude services check`. Ships with `@dereekb/dbx-cli`."
---

# Package-shipped refs

A package can ship its own agent docs ("refs") inside its npm package. dbx-claude reads them from the
project's installed dependencies, so the doc an agent reads always matches the installed version. A
package with a CLI also embeds the same files in its bundle and prints them with `<cli> docs`. The
same mechanism ships *service definitions*: names-only descriptions of the external services and env
config the package's code reads (see "Package services").

This is for authors of `@dereekb/*` packages, and of any package a dbx-claude project consumes. The
first adopters are `@dereekb/microsoft` (`msgraph-cli`) and `@dereekb/dbx-cli` (this doc).

There is exactly one copy of each doc: the files under `refs/`. The published package, the CLI bundle
and dbx-claude all read them. Never hand-maintain a second copy.

## Layout

```
packages/<pkg>/
  package.json              # "dbxClaude": { "refs": [ ... ], "services": [ ... ] }
  rollup.config.cjs         # copies refs/ and services/ into the published package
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
- Cross-link other refs by name (`dbx-claude-ref { ref: 'cli-handoff' }`), never by path or id.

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
in REF.md, that the rollup asset entry is present, and (given `embedded`) that the CLI embeds exactly
the files on disk.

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
    "readBy": [{ "entry": "@dereekb/nestjs/stripe", "symbol": "stripeServiceConfigFactory", "file": "stripe/src/lib/stripe.module.ts" }] }]
}
```

**Definition fields.** Required: `id`, `title`, `kind` (`external | internal | platform`), `purpose`,
`items`. Optional: `links` (`docs | console | status`, https only), `configure`, `refs`, `keywords`,
`tags`, `dependsOn` (service ids implied when this one is used), `requirements`, `alsoReads`, `notes`.
An unknown field is dropped with an `unknown-field` finding.

**Item fields.** Required: `key`, `description`, `required`. `key` is `^[A-Z_][A-Z0-9_]*$` on the
`env` surface (default), or a dot path with no `*` on `surface: "environment"` (`mapbox.token`).
Optional: `secret`, `default`, `fallback` (a key of the same surface), `format` (`string | url |
boolean | number | hex64 | enum | list | json`; `values` only with `enum`), `providedBy`
(`developer | platform`), `status` (`active | unread | deprecated`; `replacedBy` only with
`deprecated`), `readBy` (`[{ entry?, symbol?, file? }]`, `file` package-relative, no line number),
`tags`, `refs`, `notes`.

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

**Conventions.**
- `required` means the consumer fails unless a real value is set; the `.env` template placeholder
  does not count. A key boot checks only for presence is `{ "dev": "optional", "prod": "required" }`;
  a key the code rejects as a placeholder outside tests is `{ "dev": "required", "test": "optional",
  "prod": "required" }`; a spec-only switch is `{ "test": "optional" }`.
- `refs` must resolve in every downstream project: bundled dbx-claude refs or `@dereekb` package
  refs. A project-only ref goes in that project's `extends: true` entry.
- `links` only where the package's own docs already cite the URL. `default` only for stable code
  literals.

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
`dbx-claude services show <id>` reads right. After a build, `dist/packages/<pkg>/services/<id>.json`
exists and the dist `package.json` keeps `dbxClaude.services`.

### Validate services in a spec

`validatePackageServices` (the twin of `validatePackageRefs`) fails a project's own test run when the
shipped definitions drift from the package or its code. Checks, in report order: `package.json`
reads; `dbxClaude.services` is an array of valid, unique ids; each `services/<id>.json` exists,
parses and has the matching `id`; the load-bearing shape dbx-claude rejects a file over (`title`,
`purpose`, `kind`, `items[].surface` / `key` / `description` / `required`, the two names-only
refusals, `alsoReads`); no item key twice in a file or across the package's files; every entry
under `services/` is a flat, declared `<id>.json`; the asset line is in `rollup.config.cjs` or
`ng-package.json` (glob `*.json` / `**/*.json`); and, given `modules`, every exported string
constant named `*_ENV_VAR` / `*_CONFIG_KEY` / `*_ENV_KEY` is an `env` item key or an `alsoReads`
entry of one of the package's services.

```ts
import { validatePackageServices } from '@dereekb/dbx-cli';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as entry from '../index';

describe('@dereekb/nestjs/twilio package services', () => {
  it('should declare every env-key constant it exports', () => {
    expect(validatePackageServices({ packageRoot: resolve(import.meta.dirname, '../../..'), modules: [entry] })).toEqual([]);
  });
});
```

- **Placement.** One spec per Nx project that exports env-key constants, at
  `src/lib/<project>.package-services.spec.ts`. A declaring package with no such project gets one
  root spec without `modules` (`'should ship every declared service'`). `packageRoot` is always the
  npm package root (`packages/<pkg>`), never a sub-entry folder.
- **`modules`.** The entry barrel, plus any module holding constants the barrel omits (nestjs-vapiai
  passes `./webhook/webhook.vapi.config`). A CLI whose `src/index.ts` is the bin (it runs `main()`
  on import) passes `./cli.config` from a spec in `src/lib/config/`.
- **`ignoreConstants`.** `{ NAME: 'reason' }` for a constant whose value is not a whole env-var name:
  zoho's `ZOHO_API_URL_CONFIG_KEY` / `ZOHO_ORG_ID_CONFIG_KEY` / `ZOHO_ANALYTICS_ORG_ID_CONFIG_KEY`
  suffix fragments, the zenmux management-key label. An entry without a reason, or naming no matched
  constant, is reported. `constantNameRegex` overrides the name pattern.
- **Negate the spec-only edge.** Add `"!dbx-cli"` to the project's `implicitDependencies` unless its
  production code imports `@dereekb/dbx-cli` (the CLIs). `nestjs` must: dbx-cli depends on it, so the
  edge is a project-graph and `^build` cycle; on any root project the edge makes its build wait on
  dbx-cli's closure. Like `!util-test`, a helper-only change then does not re-run consumers' cached
  specs; the helper's own fixture spec covers it. Never add `@dereekb/dbx-cli` to `package.json`.
- **Angular packages are checked from dbx-cli.** The `@dereekb/dbx-cli` barrel does not load under
  the Angular preset (it reaches `@dereekb/nestjs` → `@nestjs/config` → `dotenv`, whose shebanged
  `index.cjs` the vm module executor rejects with `SyntaxError: Invalid or unexpected token`). So an
  Angular package gets no spec of its own: add it to `ANGULAR_PACKAGES_WITH_SERVICES` in
  `packages/dbx-cli/src/lib/package-refs/angular.package-services.spec.ts` and add its
  `services/**/*`, `package.json` and `ng-package.json` to the `inputs` of dbx-cli's `test` target in
  `project.json` (a path adds no graph edge, so without them its edits would not re-run the check).
  No `!dbx-cli` negation is needed there.
- **dbx-claude owns the rest** (links, refs, requirements, format, readBy, the secret-literal scan):
  run `dbx-claude services check`.

## Moving a bundled dbx-claude ref into its package

1. Copy `capability/hint/refs/<name>/REF.md` (and `references/`) to `packages/<pkg>/refs/<name>/`,
   correct it against the code, and keep the same name so the bundled id keeps answering.
2. Port its `config.ts` triggers into the `dbxClaude.refs` entry (drop `delivery` / `tone`).
3. Wire the rollup line, the CLI embedding and the spec as above.
4. In dbx-claude, replace the bundled REF.md with a short pointer and keep its id slot and triggers
   (bundled ids must stay contiguous). The pointer only shows in projects whose installed package
   predates the shipped ref, so it tells them to upgrade.

## Checklist

- [ ] `refs/<name>/REF.md` with frontmatter `name` + `description`; sub-docs flat under `references/` and listed in REF.md
- [ ] `package.json` `dbxClaude.refs` entry: `name` + specific `triggers`, nothing else
- [ ] `rollup.config.cjs` asset `{ glob: '**/*.md', input: 'packages/<pkg>/refs', output: 'refs' }`
- [ ] CLI only: `?raw` imports, esbuild `.md` text loader, `markdown-raw.d.ts`, `createPackageRefsDocsCommand` in the config commands
- [ ] A spec asserting `validatePackageRefs(...)` returns `[]`
- [ ] After a build: `dist/packages/<pkg>/refs/<name>/REF.md` exists and `<cli> docs` lists it
- [ ] Services: `services/<id>.json` per service the code reads, ids in `dbxClaude.services`
- [ ] Services: the rollup asset `{ glob: '*.json', input: 'packages/<pkg>/services', output: 'services' }` (ng-packagr: `input: "services"` in `ng-package.json`)
- [ ] Services: a spec per constant-exporting project asserting `validatePackageServices(...)` returns `[]`, with `"!dbx-cli"` in its `implicitDependencies`
- [ ] Services: a clean `dbx-claude services check`, and after a build `dist/packages/<pkg>/services/<id>.json` exists
