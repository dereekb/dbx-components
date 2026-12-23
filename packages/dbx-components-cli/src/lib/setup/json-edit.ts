/**
 * In-process replacements for the `npx json -I -f … -e "this.x = {…}"` edits in
 * `setup-project.sh`. Done as pure transforms over parsed JSON (plus a small I/O
 * helper) so the edits are deterministic and unit-testable without the `json`
 * CLI dependency.
 *
 * Covered edits:
 * - nx.json: `workspaceLayout`, `targetDefaults` (build-base / build / vitest / lint), `plugins` (`@nx/eslint/plugin`),
 *   `cacheDirectory`, `migrate`, `tui`, `release`
 * - firebase.json: `functions`, `firestore`, `emulators`
 * - tsconfig.base.json: `compilerOptions`
 * - api tsconfig.json: `compilerOptions.esModuleInterop = false`, `references` += `tsconfig.spec.json`
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { type Maybe } from '@dereekb/util';
import { type SetupNaming } from './naming.js';
import { DEFAULT_SETUP_CORE_VERSIONS } from './versions.js';

/**
 * A parsed JSON object.
 */
export type JsonObject = Record<string, unknown>;

const FIREBASE_IGNORE = ['firebase.json', '**/.*', '**/node_modules/**'];

/**
 * Returns a shallow copy of `obj` with the given keys removed (pure; never mutates the input).
 *
 * @param obj - The source object.
 * @param keys - The keys to drop.
 * @returns A new object without those keys.
 */
function withoutKeys(obj: JsonObject, keys: readonly string[]): JsonObject {
  return Object.fromEntries(Object.entries(obj).filter(([key]) => !keys.includes(key)));
}

/**
 * The nx `release` config `tools/scripts/release.mjs` runs against, mirroring the
 * dbx-components workspace. `version.git.commit` / `tag` / `stageChanges` stay
 * false because the script makes its own release commit and tag from the `-dev`
 * tag anchor; letting nx do it too would produce a second commit and tag.
 */
export const SETUP_NX_RELEASE_CONFIG: JsonObject = {
  projects: ['*'],
  projectsRelationship: 'fixed',
  version: {
    conventionalCommits: true,
    git: { commit: false, tag: false, stageChanges: false }
  },
  releaseTag: { requireSemver: true, pattern: 'v{version}' },
  changelog: {
    workspaceChangelog: {
      createRelease: false,
      file: '{workspaceRoot}/CHANGELOG.md',
      renderOptions: { authors: false, applyUsernameToAuthors: false, commitReferences: true, versionTitleDate: true }
    },
    projectChangelogs: {
      createRelease: false,
      file: '{projectRoot}/CHANGELOG.md',
      renderOptions: { authors: false, applyUsernameToAuthors: false, commitReferences: true, versionTitleDate: true }
    },
    automaticFromRef: true,
    git: {
      commit: true,
      commitMessage: 'release($workspace): v{version} release',
      commitArgs: '--no-verify',
      tag: false,
      tagMessage: 'v{version}',
      stageChanges: true
    }
  }
};

/**
 * The plugin that infers every project's `lint` target. Nx 24 removed the `@nx/eslint:lint` executor, and Nx silently
 * drops a project.json `lint` key that no plugin covers.
 */
const ESLINT_NX_PLUGIN = '@nx/eslint/plugin';

/**
 * An nx.json `plugins` entry: a bare plugin name, or an object with its options.
 */
type NxPluginEntry = string | JsonObject;

/**
 * Registers {@link ESLINT_NX_PLUGIN} for the whole apps and components folders. The generators add their own registration,
 * so an existing entry is replaced rather than kept.
 *
 * `cwd: 'workspaceRoot'` runs ESLint from the root, because the lint-cache in `@dereekb/dbx-cli` passes a
 * workspace-relative `--output-file`.
 *
 * @param plugins - The current nx.json `plugins`.
 * @param naming - Derived naming (for the workspace layout dirs).
 * @returns The plugins with exactly one ESLint registration, placed last.
 */
function withEslintPluginRegistration(plugins: Maybe<readonly NxPluginEntry[]>, naming: SetupNaming): readonly NxPluginEntry[] {
  const isEslintPlugin = (entry: NxPluginEntry): boolean => (typeof entry === 'string' ? entry : entry['plugin']) === ESLINT_NX_PLUGIN;
  const current = plugins ?? [];
  const existing = current.find(isEslintPlugin);
  const registration: JsonObject = {
    ...(typeof existing === 'object' ? existing : undefined), // keeps a host's own `exclude`
    plugin: ESLINT_NX_PLUGIN,
    options: { cwd: 'workspaceRoot', targetName: 'lint' },
    include: [`${naming.appsFolder}/**/*`, `${naming.componentsFolder}/**/*`]
  };
  return [...current.filter((entry) => !isEslintPlugin(entry)), registration];
}

/**
 * Applies the nx.json edits (script lines 244, 495-504), including the `release`
 * config `tools/scripts/release.mjs` needs. Also strips any `nxCloudId` left by
 * `create-nx-workspace` — the workspace is created with `--nxCloud=skip`, so the
 * project never connects to Nx Cloud.
 *
 * `cacheDirectory` is pinned because Nx 23.2+ otherwise keeps the cache and task DB in `~/.nx`, outside the checkout. The
 * dev container only shares the checkout, so it would start with a cold cache on every launch.
 *
 * `migrate.createCommits` is off so `nx migrate` never commits by itself.
 *
 * @param nxJson - The parsed nx.json.
 * @param naming - Derived naming (for the workspace layout dirs).
 * @returns A new nx.json object with the edits applied.
 */
export function applyNxJsonEdits(nxJson: JsonObject, naming: SetupNaming): JsonObject {
  const targetDefaults = { ...(nxJson['targetDefaults'] as JsonObject) };
  targetDefaults['build-base'] = { cache: true };
  targetDefaults['build'] = { dependsOn: ['^build'], inputs: ['production', '^production'], cache: true };
  // Keyed by target name rather than by the `@nx/vitest:test` executor, which Nx
  // 24 removed. The scaffolded projects run vitest through
  // `nx:run-commands` targets named `test` (and `run-tests` for emulator-wrapped
  // projects), so the defaults attach by name.
  const vitestTargetDefault = {
    cache: true,
    dependsOn: ['^build'],
    inputs: ['default', '^production', '{workspaceRoot}/vitest.preset.config.mts', '{workspaceRoot}/vitest.setup.*.ts']
  };
  targetDefaults['test'] = { ...vitestTargetDefault };
  targetDefaults['run-tests'] = { ...vitestTargetDefault };
  // ESLint keeps its own cache, so Nx does not cache the target. The location is set per project here because the
  // generated e2e project has no project.json template: without one, ESLint writes an unignored `.eslintcache` at the root.
  targetDefaults['lint'] = { cache: false, options: { cache: true, 'cache-strategy': 'content', 'cache-location': '.cache/eslint/{projectName}' } };
  return {
    ...withoutKeys(nxJson, ['nxCloudId']),
    workspaceLayout: { appsDir: naming.appsFolder, libsDir: naming.componentsFolder },
    targetDefaults,
    plugins: withEslintPluginRegistration(nxJson['plugins'] as Maybe<readonly NxPluginEntry[]>, naming),
    cacheDirectory: '.nx/cache',
    migrate: { ...(nxJson['migrate'] as JsonObject), createCommits: false },
    tui: { enabled: false },
    release: SETUP_NX_RELEASE_CONFIG
  };
}

/**
 * The Angular framework packages that take {@link DEFAULT_SETUP_CORE_VERSIONS}.`angular` verbatim.
 */
const DBX_PEER_ALIGNED_ANGULAR_PACKAGES: readonly string[] = [
  '@angular/animations',
  '@angular/common',
  '@angular/compiler',
  '@angular/compiler-cli',
  '@angular/core',
  '@angular/forms',
  '@angular/language-service',
  '@angular/material-date-fns-adapter',
  '@angular/platform-browser',
  '@angular/platform-server',
  '@angular/router'
];

/**
 * Dependency versions pinned to align a scaffolded project with the `@dereekb/*` peer ranges of the
 * {@link DEFAULT_SETUP_CORE_VERSIONS}.`dbxComponents` release, so the reconcile `npm install`
 * resolves.
 *
 * The `@dereekb` Angular peers are exact versions rather than ranges (`"@angular/core": "22.3.3"`),
 * while `create-nx-workspace` scaffolds the framework packages as `~22.2.0` — a range that resolves
 * to a 22.2.x no `@dereekb` package accepts. So every framework package is pinned onto the one patch
 * the install phases use. That pin must not be on an older minor than the generated `@angular/build`:
 * analogjs picks the build API it calls from the framework version, so a 22.1 framework beside a 22.2
 * `@angular/build` fails every Angular suite on `Hash utility must be initialized`. The rest follow their own
 * exact peers: express 5 (`@dereekb/calcom` / `@dereekb/firebase-server`), typescript and
 * `@typescript-eslint` (the `@dereekb` eslint config packages the root `eslint.config.mjs` imports),
 * and analogjs (`@dereekb/vitest`).
 *
 * The Angular build/devkit/CLI packages are intentionally absent: they peer the framework by caret
 * range, so they stay on whichever line the generator scaffolded.
 */
export const DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(DBX_PEER_ALIGNED_ANGULAR_PACKAGES.map((name) => [name, DEFAULT_SETUP_CORE_VERSIONS.angular])),
  // cdk / material ship their own patch line inside the framework minor, so they take the caret form
  // their `@dereekb` peers declare rather than the exact framework version.
  '@angular/cdk': `^${DEFAULT_SETUP_CORE_VERSIONS.angular}`,
  '@angular/material': `^${DEFAULT_SETUP_CORE_VERSIONS.angular}`,
  express: '^5.2.1',
  '@types/express': '^5.0.0',
  typescript: '6.0.3',
  'typescript-eslint': '8.76.0',
  '@typescript-eslint/parser': '8.76.0',
  '@typescript-eslint/utils': '8.76.0',
  '@analogjs/vite-plugin-angular': '~3.2.0',
  '@analogjs/vitest-angular': '~3.2.0'
};

/**
 * Aligned packages that a workspace needs in its own package.json even though the generators leave them out.
 *
 * `@dereekb/firebase` peers one exact `@typescript-eslint/parser`, but Nx 24 only declares `typescript-eslint`, by caret range.
 * Without a pin, npm hoists the parser of whichever release is newest, `--force` keeps it, and a plain `npm ci` then rejects
 * the lockfile.
 */
const DBX_PEER_ALIGNED_TYPESCRIPT_ESLINT_PACKAGES: readonly string[] = ['@typescript-eslint/parser'];

/**
 * Pins the dependency versions in {@link DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS} on
 * whichever `dependencies` / `devDependencies` section already declares them. A package that is not
 * present is not added, except the {@link DBX_PEER_ALIGNED_TYPESCRIPT_ESLINT_PACKAGES} in the section that
 * declares `typescript-eslint`. Pure. This replaces the `overrides`
 * block / `.npmrc legacy-peer-deps` workarounds — aligning the declared versions
 * with the `@dereekb` peers is the real fix.
 *
 * @param pkg - The parsed package.json.
 * @returns A new package.json with the aligned versions.
 */
export function alignDbxPeerDependencies(pkg: JsonObject): JsonObject {
  const next: JsonObject = { ...pkg };
  const isDeclared = (name: string): boolean => ['dependencies', 'devDependencies'].some((section) => (pkg[section] as Maybe<JsonObject>)?.[name] !== undefined);
  for (const section of ['dependencies', 'devDependencies']) {
    const deps = next[section];
    if (deps != null && typeof deps === 'object') {
      const updated: JsonObject = { ...(deps as JsonObject) };
      const missing = updated['typescript-eslint'] === undefined ? [] : DBX_PEER_ALIGNED_TYPESCRIPT_ESLINT_PACKAGES.filter((name) => !isDeclared(name));
      for (const name of [...Object.keys(updated), ...missing]) {
        const pinned = DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS[name];
        if (pinned !== undefined) {
          updated[name] = pinned;
        }
      }
      next[section] = updated;
    }
  }
  return next;
}

/**
 * Removes the verdaccio local-registry config that `create-nx-workspace`
 * scaffolds for publishable libraries: the `verdaccio` dependency (in either
 * `dependencies` or `devDependencies`) and the `local-registry` script. Pure;
 * the `.verdaccio/` directory itself is removed by the workspace module.
 *
 * @param pkg - The parsed package.json.
 * @returns A new package.json object without the verdaccio config.
 */
export function removeVerdaccioFromPackageJson(pkg: JsonObject): JsonObject {
  const next: JsonObject = { ...pkg };
  for (const depKey of ['dependencies', 'devDependencies']) {
    const deps = next[depKey];
    if (deps != null && typeof deps === 'object') {
      next[depKey] = withoutKeys(deps as JsonObject, ['verdaccio']);
    }
  }
  const scripts = next['scripts'];
  if (scripts != null && typeof scripts === 'object') {
    next['scripts'] = withoutKeys(scripts as JsonObject, ['local-registry']);
  }
  return next;
}

/**
 * The `format` / `format-check` npm scripts that front the oxfmt formatter.
 * They run oxfmt over the whole workspace, while `nx format:write` / `nx format:check`
 * (which support oxfmt as of Nx 24) only cover the changed files by default. Mirrors
 * the `format` / `format-check` nx targets in the root `project.template.json`.
 */
export const OXFMT_PACKAGE_JSON_SCRIPTS: Readonly<Record<string, string>> = {
  format: 'oxfmt --write .',
  'format-check': 'oxfmt --check .'
};

/**
 * Adds the oxfmt `format` / `format-check` scripts to the root package.json,
 * replacing any pre-existing entries under the same names. Pure.
 *
 * @param pkg - The parsed package.json.
 * @returns A new package.json object with the format scripts declared.
 */
export function addOxfmtScriptsToPackageJson(pkg: JsonObject): JsonObject {
  const scripts = pkg['scripts'];
  const current: JsonObject = scripts != null && typeof scripts === 'object' ? (scripts as JsonObject) : {};
  return { ...pkg, scripts: { ...current, ...OXFMT_PACKAGE_JSON_SCRIPTS } };
}

/**
 * Applies the firebase.json `functions`/`firestore`/`emulators` edits (script
 * lines 340-346). The project-id + dist-folder placeholders are handled
 * separately by the per-file token pass.
 *
 * @param firebaseJson - The parsed firebase.json (after token substitution).
 * @param naming - Derived naming (ports, dist folders, localhost).
 * @param nodeVersion - Functions runtime node version (e.g. `24`).
 * @returns A new firebase.json object with the edits applied.
 */
export function applyFirebaseJsonEdits(firebaseJson: JsonObject, naming: SetupNaming, nodeVersion: string): JsonObject {
  return {
    ...firebaseJson,
    functions: {
      source: naming.apiAppDistFolder,
      runtime: `nodejs${nodeVersion}`,
      engines: { node: nodeVersion },
      ignore: [...FIREBASE_IGNORE]
    },
    firestore: { rules: 'firestore.rules', indexes: 'firestore.indexes.json' },
    emulators: {
      singleProjectMode: false,
      ui: { host: naming.localhost, enabled: true, port: naming.emulatorUiPort },
      hosting: { host: naming.localhost, port: naming.emulatorHostingPort },
      functions: { host: naming.localhost, port: naming.emulatorFunctionsPort },
      auth: { host: naming.localhost, port: naming.emulatorAuthPort },
      firestore: { host: naming.localhost, port: naming.emulatorFirestorePort, websocketPort: naming.emulatorFirestoreWebsocketPort },
      pubsub: { host: naming.localhost, port: naming.emulatorPubsubPort },
      storage: { host: naming.localhost, port: naming.emulatorStoragePort }
    }
  };
}

/**
 * Applies the tsconfig.base.json `compilerOptions` merge (script line 609).
 *
 * @param tsconfig - The parsed tsconfig.base.json.
 * @returns A new tsconfig object with merged compiler options.
 */
export function applyTsconfigBaseEdits(tsconfig: JsonObject): JsonObject {
  return {
    ...tsconfig,
    compilerOptions: {
      ...(tsconfig['compilerOptions'] as JsonObject),
      moduleResolution: 'bundler',
      experimentalDecorators: true,
      importHelpers: true,
      target: 'es2022',
      module: 'ES2022',
      lib: ['es2022', 'dom'],
      useDefineForClassFields: true,
      skipLibCheck: true,
      skipDefaultLibCheck: true,
      allowSyntheticDefaultImports: true,
      resolveJsonModule: true,
      noUnusedLocals: false,
      noImplicitOverride: true,
      strict: true
    }
  };
}

/**
 * The api spec tsconfig, referenced from the generated solution-style `tsconfig.json`.
 */
const API_SPEC_TSCONFIG_REFERENCE_PATH = './tsconfig.spec.json';

/**
 * Applies the api tsconfig.json `esModuleInterop: false` edit (script line 610) and adds the
 * `tsconfig.spec.json` project reference.
 *
 * @param tsconfig - The parsed api tsconfig.json.
 * @returns A new tsconfig object with `esModuleInterop` disabled and the spec project referenced.
 */
export function applyApiTsconfigEdits(tsconfig: JsonObject): JsonObject {
  const references = (tsconfig['references'] as Maybe<readonly JsonObject[]>) ?? [];
  const hasSpecReference = references.some((reference) => reference['path'] === API_SPEC_TSCONFIG_REFERENCE_PATH);

  return {
    ...tsconfig,
    // The api app is generated with `--unitTestRunner=none`, so nothing adds the spec project to
    // the solution-style tsconfig's `references` — but vite resolves a file's compiler options by
    // walking those references and matching the file against each referenced project's
    // `include`/`exclude`. `tsconfig.app.json` excludes `src/test/**` and `**/*.spec.ts`, so
    // without this every spec file and test fixture resolved to NO tsconfig at all, dropping
    // `experimentalDecorators` — vitest then emitted the fixture's `@Module(…)` untransformed and
    // every api suite died on `SyntaxError: Invalid or unexpected token`. Matches `apps/demo-api`.
    references: hasSpecReference ? references : [...references, { path: API_SPEC_TSCONFIG_REFERENCE_PATH }],
    // TypeScript 6 reports `esModuleInterop: false` as a deprecation *error* (TS5107) unless the
    // opt-out is declared, which fails the api build outright. `ignoreDeprecations` keeps the
    // existing behaviour; the option itself stops functioning in TypeScript 7 and has to go then —
    // dbx-components' own api app no longer sets it at all.
    compilerOptions: { ...(tsconfig['compilerOptions'] as JsonObject), esModuleInterop: false, ignoreDeprecations: '6.0' }
  };
}

/**
 * Reads a JSON file, applies a pure transform, and writes the result back
 * (2-space indent + trailing newline). Honors `dryRun` and skips silently when
 * the file is absent.
 *
 * @param path - Absolute path to the JSON file.
 * @param transform - Pure transform over the parsed object.
 * @param options - When `dryRun` is set, the transform runs but no write occurs.
 * @returns The transformed object, or `undefined` when the file was absent.
 */
export function editJsonFile(path: string, transform: (current: JsonObject) => JsonObject, options?: Maybe<{ readonly dryRun?: Maybe<boolean> }>): Maybe<JsonObject> {
  let result: Maybe<JsonObject>;
  if (existsSync(path)) {
    const current = JSON.parse(readFileSync(path, 'utf8')) as JsonObject;
    const next = transform(current);
    if (!options?.dryRun) {
      writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
    }
    result = next;
  }
  return result;
}

// MARK: Add-on JSON edits (idempotent)
/**
 * The default Firebase Cloud Functions region the dev proxy + MCP URLs target.
 */
export const DEFAULT_FIREBASE_REGION = 'us-central1';

/**
 * The outcome of a tracked JSON edit.
 */
export type JsonFileEditStatus = 'edited' | 'unchanged' | 'file-missing';

/**
 * The result of a tracked JSON edit.
 */
export interface JsonFileEditResult {
  readonly status: JsonFileEditStatus;
  readonly result?: Maybe<JsonObject>;
}

/**
 * Like {@link editJsonFile}, but reports whether the file actually changed and
 * only writes when it did — so re-running an add-on is a true no-op (idempotency).
 *
 * @param path - Absolute path to the JSON file.
 * @param transform - Pure transform over the parsed object.
 * @param options - When `dryRun` is set, the transform runs but no write occurs.
 * @returns The edit status (`edited` / `unchanged` / `file-missing`) and the next object.
 */
export function editJsonFileStatus(path: string, transform: (current: JsonObject) => JsonObject, options?: Maybe<{ readonly dryRun?: Maybe<boolean> }>): JsonFileEditResult {
  let outcome: JsonFileEditResult;
  if (existsSync(path)) {
    const before = readFileSync(path, 'utf8');
    const next = transform(JSON.parse(before) as JsonObject);
    const serialized = `${JSON.stringify(next, null, 2)}\n`;
    const changed = serialized !== before;
    if (changed && !options?.dryRun) {
      writeFileSync(path, serialized);
    }
    outcome = { status: changed ? 'edited' : 'unchanged', result: next };
  } else {
    outcome = { status: 'file-missing' };
  }
  return outcome;
}

/**
 * Whether a firebase.json hosting target only redirects: it has `redirects` but no `public` folder, no framework `source` and no
 * `rewrites`. A custom short-link domain (see `notificationShortLinkBaseUrl` in `@dereekb/firebase-server/model`) is such a target.
 *
 * @param target - A firebase.json hosting target object.
 * @returns True when the target only redirects.
 */
export function isRedirectOnlyHostingTarget(target: JsonObject): boolean {
  const rewrites = target['rewrites'];
  return Array.isArray(target['redirects']) && target['public'] == null && target['source'] == null && !(Array.isArray(rewrites) && rewrites.length > 0);
}

/**
 * Ensures each `source` has a `{ source, function: 'api' }` rewrite in a single
 * hosting target, inserted before the `**` catch-all. Existing sources are kept.
 *
 * Redirect-only targets (see {@link isRedirectOnlyHostingTarget}) are returned unchanged: they serve no app, so API rewrites there would
 * expose the API on the short-link domain and shadow its redirects.
 *
 * @param target - A firebase.json hosting target object.
 * @param sources - Rewrite source globs to ensure.
 * @returns The target with the rewrites ensured.
 */
function ensureHostingRewrites(target: JsonObject, sources: readonly string[]): JsonObject {
  if (isRedirectOnlyHostingTarget(target)) {
    return target;
  }

  const rewrites = Array.isArray(target['rewrites']) ? [...(target['rewrites'] as JsonObject[])] : [];
  const existing = new Set(rewrites.map((rewrite) => rewrite['source']));
  const catchAllIndex = rewrites.findIndex((rewrite) => rewrite['source'] === '**');
  const insertAt = catchAllIndex < 0 ? rewrites.length : catchAllIndex;
  const toAdd = sources.filter((source) => !existing.has(source)).map((source) => ({ source, function: 'api' }));
  return { ...target, rewrites: [...rewrites.slice(0, insertAt), ...toAdd, ...rewrites.slice(insertAt)] };
}

/**
 * Ensures the given rewrite sources exist in every hosting target (handles the
 * array-of-targets and single-object hosting shapes), skipping redirect-only targets. Idempotent.
 *
 * @param firebaseJson - The parsed firebase.json.
 * @param sources - Rewrite source globs to ensure on each target.
 * @returns A new firebase.json with the rewrites ensured.
 */
export function applyHostingRewrites(firebaseJson: JsonObject, sources: readonly string[]): JsonObject {
  const hosting = firebaseJson['hosting'];
  let nextHosting: unknown;
  if (Array.isArray(hosting)) {
    nextHosting = hosting.map((target) => ensureHostingRewrites(target as JsonObject, sources));
  } else if (hosting != null && typeof hosting === 'object') {
    nextHosting = ensureHostingRewrites(hosting as JsonObject, sources);
  } else {
    nextHosting = hosting;
  }
  return { ...firebaseJson, hosting: nextHosting };
}

/**
 * Adds the OIDC discovery/authorize/interaction rewrites to every hosting target.
 *
 * @param firebaseJson - The parsed firebase.json.
 * @returns The updated firebase.json.
 */
export function applyOidcFirebaseJsonRewrites(firebaseJson: JsonObject): JsonObject {
  return applyHostingRewrites(firebaseJson, ['/.well-known/**', '/oidc/**', '/interaction/**']);
}

/**
 * Adds the MCP endpoint rewrites to every hosting target.
 *
 * @param firebaseJson - The parsed firebase.json.
 * @returns The updated firebase.json.
 */
export function applyMcpFirebaseJsonRewrites(firebaseJson: JsonObject): JsonObject {
  return applyHostingRewrites(firebaseJson, ['/mcp/**', '/mcp']);
}

/**
 * Builds the dev proxy / MCP target origin: the Firebase Functions emulator
 * origin for the project (`http://0.0.0.0:<functionsPort>/<projectId>/<region>/api`).
 *
 * @param input - The origin parts.
 * @param input.functionsPort - The functions emulator port (base + 2).
 * @param input.projectId - The project id used by the emulator (the `.firebaserc` default — staging).
 * @param input.region - The Cloud Functions region (default `us-central1`).
 * @returns The proxy target origin URL.
 */
export function buildProxyTarget(input: { readonly functionsPort: number; readonly projectId: string; readonly region?: Maybe<string> }): string {
  return `http://0.0.0.0:${input.functionsPort}/${input.projectId}/${input.region ?? DEFAULT_FIREBASE_REGION}/api`;
}

const PROXY_ENTRY_DEFAULTS = { secure: false, logLevel: 'debug' } as const;

/**
 * Rewrites every proxy entry's `target` to the canonical origin and ensures the
 * given route keys exist. The base proxy template ships the OIDC/MCP route keys
 * but targets the wrong (auth) emulator port + demo project id, so normalizing
 * the origin is required, not optional.
 *
 * @param input - The proxy edit inputs.
 * @param input.proxyJson - The parsed proxy.conf.dev.json.
 * @param input.target - The canonical proxy target origin (see {@link buildProxyTarget}).
 * @param input.ensureKeys - Route keys that must be present.
 * @returns The updated proxy object.
 */
export function applyProxyEdits(input: { readonly proxyJson: JsonObject; readonly target: string; readonly ensureKeys: readonly string[] }): JsonObject {
  const next: JsonObject = {};
  for (const [key, value] of Object.entries(input.proxyJson)) {
    next[key] = value != null && typeof value === 'object' ? { ...(value as JsonObject), target: input.target } : value;
  }
  for (const key of input.ensureKeys) {
    if (!(key in next)) {
      next[key] = { target: input.target, ...PROXY_ENTRY_DEFAULTS };
    }
  }
  return next;
}

/**
 * Ensures the OIDC dev-proxy routes exist and every entry targets the functions emulator origin.
 *
 * @param proxyJson - The parsed proxy.conf.dev.json.
 * @param target - The canonical proxy target origin.
 * @returns The updated proxy object.
 */
export function applyOidcProxyEdits(proxyJson: JsonObject, target: string): JsonObject {
  return applyProxyEdits({ proxyJson, target, ensureKeys: ['/.well-known/**', '/oidc/.well-known/**', '/oidc/**', '/interaction/**', '/reg/**'] });
}

/**
 * Ensures the MCP dev-proxy routes exist and every entry targets the functions emulator origin.
 *
 * @param proxyJson - The parsed proxy.conf.dev.json.
 * @param target - The canonical proxy target origin.
 * @returns The updated proxy object.
 */
export function applyMcpProxyEdits(proxyJson: JsonObject, target: string): JsonObject {
  return applyProxyEdits({ proxyJson, target, ensureKeys: ['/mcp/**', '/mcp'] });
}

/**
 * Ensures an http MCP server entry exists in a `.mcp.json` object (create-or-merge).
 *
 * @param mcpJson - The parsed `.mcp.json` (or `{}` when the file is absent).
 * @param input - The server entry to ensure.
 * @param input.name - The MCP server key (e.g. `<project>-mcp-dev`).
 * @param input.url - The MCP endpoint URL.
 * @returns The updated `.mcp.json` object.
 */
export function ensureMcpServerEntry(mcpJson: JsonObject, input: { readonly name: string; readonly url: string }): JsonObject {
  const servers: JsonObject = { ...(mcpJson['mcpServers'] as JsonObject) };
  if (!(input.name in servers)) {
    servers[input.name] = { type: 'http', url: input.url };
  }
  return { ...mcpJson, mcpServers: servers };
}
