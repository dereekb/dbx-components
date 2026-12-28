/**
 * MCP server for dbx-components.
 *
 * Mirrors the structure of @ng-forge/dynamic-form-mcp — a thin factory that
 * wires registered resources and tools to a stdio transport.
 */

import { unique, type Maybe } from '@dereekb/util';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { McpServer } from '@modelcontextprotocol/server';
import { dirname, isAbsolute, resolve as resolvePath } from 'node:path';
import {
  findAndLoadConfig,
  loadActionRegistry,
  type LoadActionRegistryResult,
  loadFilterRegistry,
  type LoadFilterRegistryResult,
  loadForgeFieldRegistry,
  type LoadForgeFieldRegistryResult,
  loadPipeRegistry,
  type LoadPipeRegistryResult,
  loadUtilRegistry,
  type LoadUtilRegistryResult,
  loadModelSnapshotFieldRegistry,
  type LoadModelSnapshotFieldRegistryResult,
  loadModelFirebaseIndexRegistry,
  type LoadModelFirebaseIndexRegistryResult,
  loadSemanticTypeRegistry,
  type LoadSemanticTypeRegistryResult,
  loadTokenRegistry,
  type LoadTokenRegistryResult,
  loadCssUtilityRegistry,
  type LoadCssUtilityRegistryResult,
  loadUiComponentRegistry,
  type LoadUiComponentRegistryResult,
  loadDbxDocsUiExamplesRegistry,
  type LoadDbxDocsUiExamplesRegistryResult,
  type ActionRegistry,
  type FilterRegistry,
  type ForgeFieldRegistry,
  type PipeRegistry,
  type UtilRegistry,
  type ModelSnapshotFieldRegistry,
  type SemanticTypeRegistry,
  type TokenRegistry,
  type CssUtilityRegistry,
  type UiComponentRegistry,
  type DbxDocsUiExamplesRegistry,
  FIREBASE_MODELS,
  type AuthRegistry,
  loadAuthRegistry,
  type LoadAuthRegistryResult,
  discoverDownstreamPackages,
  DOWNSTREAM_CLUSTERS,
  type DownstreamCluster,
  type DownstreamPackage,
  type LoadedPackageRef,
  loadPackageRefs,
  type LoadPackageRefsResult
} from '@dereekb/dbx-cli';
import type { ModelFirebaseIndexRegistry } from '@dereekb/dbx-cli/firestore-indexes';
import type { fixtureValidate, modelValidate } from '@dereekb/dbx-cli/validate';
import { registerResources, type RegisterResourcesOptions } from './resources/index.js';
import { registerTools, type RegisterToolsOptions } from './tools/index.js';
import type { LogSearchConfig } from './tools/log-search.tool.js';
import packageJson from '../package.json' with { type: 'json' };

export const SERVER_NAME = 'dbx-components-mcp';
export const SERVER_VERSION = packageJson.version;

/**
 * Characters of the server instructions Claude Code passes on before it cuts
 * them (https://code.claude.com/docs/en/mcp).
 */
export const MAX_CLIENT_INSTRUCTIONS_LENGTH = 4096;

/**
 * Server-level instructions surfaced to MCP clients (e.g. Claude Code) on
 * connection. Tells the client what the server is authoritative for and
 * which tool/cluster maps to which task — so the client can route work to
 * MCP tools instead of grepping the codebase or relying on prose skills
 * for catalog content.
 *
 * Claude Code shows the model the first {@link MAX_CLIENT_INSTRUCTIONS_LENGTH}
 * characters only, so the text must fit in them, and what an agent must act on
 * comes first. Clients can list the resources, so their URIs are not here.
 *
 * Keep in sync with `dbx__ai__use-mcp` skill content.
 */
export const SERVER_INSTRUCTIONS = `dbx-components-mcp is the authoritative source for dbx-components form, model, UI, action, route, filter, pipe, and semantic-type lookup, scaffolding, and end-to-end wiring validation. Prefer these tools over manual codebase searches when the task matches a cluster.

Start here when you do not know which tool to ask:
- dbx_search — one query over every catalog: "encoded array field", "--dbx-primary-color", "confirm before delete". Returns ids. \`areas\` narrows it, e.g. ["css"] or ["model"].
- dbx_get    — the full entry behind an id, e.g. \`form/text\` or \`css-utility/dbx-flex-fill-0\`.
- The how-to guides of the installed packages (model design, new model, security rules, forms, styling, …) are in both: \`areas: ["guide"]\`, \`guide/<name>\`.

UI styling reverse/forward lookup:
- dbx_css_token_lookup — forward: intent/value/role/component → recommended \`var(--…)\` + utility class + dbx-web primitive.
- dbx_css_class_lookup — forward + reverse: name/intent/declarations → canonical dbx-web utility class (e.g. \`.dbx-flex-fill-0\`) with file:line + match diff. **Run this before authoring new SCSS rules** so existing utilities are reused instead of re-implemented.
- dbx_ui_smell_check   — reverse: paste component HTML/SCSS, get smells + canonical fix. **Run this after writing component SCSS** so hardcoded paddings/radii/shadows/colors get caught before they ship.

From a shell (scripts, and sub-agents without these MCP tools): \`npx dbx-components-mcp search encoded array field\`, \`get form/text\`, \`css token "muted text"\`, \`css class dbx-flex-bar\`, \`ui smell-check <files>\`, \`color smell-check <files>\`. Every other tool: \`tools list\`, then \`tools call <tool> --help\`.

Tool clusters (each exposes lookup, search, examples, and/or scaffold/validate):
- form         — @dereekb/dbx-form field catalog (forge), examples, scaffold new fields
- ui           — @dereekb/dbx-web building blocks: layouts, sections, buttons, cards, examples
- model        — Firestore model catalog, wiring validation, Angular store scaffold
- action       — dbx-action directives, store, states; lookup/search/examples/scaffold
- route        — UIRouter state-tree extraction and lookup for an app
- filter       — filter directive/preset catalog and scaffold
- pipe         — Angular value-pipe catalog; lookup/search
- util         — utility functions, classes and constants (search by intent: "expiration", "throttle", "memoize")
- model_snapshot_field — Firestore snapshot-field factories (firestoreString, firestoreObjectArray, …); list_app shows which fields a component+app uses
- semantic_type — semantic type aliases (string/number aliases) lookup and search
- artifact     — body templates for storagefile-purpose, notification-template, notification-task, notification-task-bot-script; file-convention reporting
- asset        — \`AssetPathRef\` constants + \`provideDbxAssetLoader()\` wiring; list/scaffold/validate
- color        — \`DbxColorConfigTemplate\` registry: list an app's templates, find inline \`DbxColorConfig\` literals that should be templates
- auth         — Firebase Auth claims, roles and OIDC scopes: lookups, token_explain (decode a JWT or claims object), list_app
- log          — \`dbx_log_search\` searches the per-change markdown logs (by default this project, last 3 days)

Model-extension validators (walk a downstream app to verify wiring):
- storagefile_m, notification_m, system_m — *_validate_app, *_list_app, *_validate_folder
- model_fixture — list/lookup/validate/scaffold/forward an app's \`src/test/fixture.ts\` (TestContextFixture/Instance triplets)
- model_test — \`dbx_model_test_list_app\` lists an API's crud / scenario specs and the path for a new one ("where do I add this test?"); \`dbx_model_test_tree\` / \`dbx_model_test_search\` read one spec file

Fall back to dbx-components prose skills only for what no guide here covers.

The catalogs are also resources: list them for the URIs, e.g. \`dbx://form/fields/{slug}\` or \`dbx://token/css-var/{cssVariable}\`.`;

/**
 * Optional bootstrap inputs for {@link createServer}. The defaults match the
 * production wiring — `cwd` defaults to `process.cwd()` so the loader picks
 * up the workspace's `dbx-mcp.config.json` automatically. Tests pass an
 * explicit `cwd` (or a pre-built registry) to drive the bootstrap without
 * touching disk.
 */
export interface CreateServerOptions {
  readonly cwd?: string;
  /**
   * Keeps stderr to what stops a registry from loading: the default reporters
   * print config warnings, loader warnings and load failures, without their
   * summaries and without notes on the app's own auth claims. No
   * downstream-package hints are looked up. Observers passed below still get
   * their full result.
   */
  readonly quiet?: boolean;
  readonly semanticTypeRegistry?: SemanticTypeRegistry;
  readonly uiComponentRegistry?: UiComponentRegistry;
  readonly dbxDocsUiExamplesRegistry?: DbxDocsUiExamplesRegistry;
  readonly forgeFieldRegistry?: ForgeFieldRegistry;
  readonly pipeRegistry?: PipeRegistry;
  readonly utilRegistry?: UtilRegistry;
  readonly modelSnapshotFieldRegistry?: ModelSnapshotFieldRegistry;
  readonly modelFirebaseIndexRegistry?: ModelFirebaseIndexRegistry;
  readonly actionRegistry?: ActionRegistry;
  readonly filterRegistry?: FilterRegistry;
  readonly tokenRegistry?: TokenRegistry;
  readonly cssUtilityRegistry?: CssUtilityRegistry;
  /**
   * Optional pre-built auth registry. When omitted the server scans the
   * workspace for downstream `claims.ts` files tagged with
   * `@dbxAuthClaimsApp`, runs the auth extractor, and merges the
   * resulting entries with the bundled built-ins (`@dereekb/util` roles,
   * `fr` claim, `model.*` scopes).
   */
  readonly authRegistry?: AuthRegistry;
  /**
   * Optional observer for the auth registry loader result. When omitted,
   * the loader writes a one-line summary plus per-warning lines to stderr.
   */
  readonly onAuthLoaderResult?: (result: LoadAuthRegistryResult) => void;
  readonly onLoaderResult?: (result: LoadSemanticTypeRegistryResult) => void;
  readonly onUiLoaderResult?: (result: LoadUiComponentRegistryResult) => void;
  readonly onDbxDocsUiExamplesLoaderResult?: (result: LoadDbxDocsUiExamplesRegistryResult) => void;
  readonly onForgeLoaderResult?: (result: LoadForgeFieldRegistryResult) => void;
  readonly onPipeLoaderResult?: (result: LoadPipeRegistryResult) => void;
  readonly onUtilLoaderResult?: (result: LoadUtilRegistryResult) => void;
  readonly onModelSnapshotFieldLoaderResult?: (result: LoadModelSnapshotFieldRegistryResult) => void;
  readonly onModelFirebaseIndexLoaderResult?: (result: LoadModelFirebaseIndexRegistryResult) => void;
  readonly onActionLoaderResult?: (result: LoadActionRegistryResult) => void;
  readonly onFilterLoaderResult?: (result: LoadFilterRegistryResult) => void;
  readonly onTokenLoaderResult?: (result: LoadTokenRegistryResult) => void;
  readonly onCssUtilityLoaderResult?: (result: LoadCssUtilityRegistryResult) => void;
  readonly onDownstreamHints?: (hints: readonly DownstreamHint[]) => void;
  /**
   * Optional pre-read docs of packages. When omitted the server reads those of
   * the installed `@dereekb/*` packages, and of the workspace packages named in
   * the `guides` block of `dbx-mcp.config.json`.
   */
  readonly packageRefs?: readonly LoadedPackageRef[];
  readonly onPackageRefsLoaderResult?: (result: LoadPackageRefsResult) => void;
}

/**
 * One hint emitted at startup when a downstream package looks like it
 * provides entries for a cluster but no external manifest is registered.
 * Hints are calculated once after every loader completes; the default
 * observer prints them to stderr alongside the per-cluster summary lines.
 */
export interface DownstreamHint {
  readonly cluster: DownstreamCluster;
  readonly packages: readonly DownstreamPackage[];
}

/**
 * Everything {@link buildServer} needs, already loaded from disk.
 *
 * Exists so the expensive half of bootstrapping — config discovery and the
 * registry loaders — runs once, while server construction stays cheap and
 * repeatable. {@link runStdioServer} depends on that split: `serveStdio`
 * invokes its factory once per connection *plus* once for a discarded
 * `server/discover` probe, so a factory that loaded registries itself would
 * walk the filesystem twice on every startup.
 */
export interface DbxComponentsMcpServerContext {
  /**
   * Registries consumed by {@link registerResources}.
   */
  readonly resources: RegisterResourcesOptions;
  /**
   * Registries and config consumed by {@link registerTools}.
   */
  readonly tools: RegisterToolsOptions;
}

/**
 * Loads the config and every registry the server exposes.
 *
 * Side effects: loads the merged semantic-types registry from the bundled
 * `@dereekb/*` manifests plus any external sources declared in
 * `dbx-mcp.config.json`. Loader and config warnings are streamed to stderr
 * (or to `options.onLoaderResult` when supplied) so test harnesses can
 * assert on them.
 *
 * @param options - Bootstrap inputs (cwd, pre-built registry, observer hook)
 * @returns The loaded context, ready to hand to {@link buildServer}.
 */
export async function loadServerContext(options: CreateServerOptions = {}): Promise<DbxComponentsMcpServerContext> {
  const externalCounts: Partial<Record<DownstreamCluster, number>> = {};
  const cwd = options.cwd ?? process.cwd();
  const quiet = options.quiet ?? false;

  const configResult = await findAndLoadConfig({ cwd });
  for (const warning of configResult.warnings) {
    process.stderr.write(`[dbx-components-mcp] config-warning: ${warning.kind} ${warning.path}\n`);
  }
  const modelValidateRuleOptions = resolveModelValidateRuleOptions(configResult.config);
  const configBaseDir = configResult.configPath !== null && configResult.configPath !== undefined ? dirname(configResult.configPath) : cwd;
  const logSearchConfig = resolveLogSearchConfig(configResult.config, configBaseDir);

  const registry = await resolveOptionalRegistry({
    injected: options.semanticTypeRegistry,
    cwd,
    load: loadSemanticTypeRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'semantic-types', warningPrefix: '', result: r, quiet }),
    failureLabel: 'semantic-types',
    catchErrors: false,
    onSuccess: (r) => {
      externalCounts.semanticTypes = r.externalSourceCount;
    }
  });

  const uiRegistry = await resolveOptionalRegistry({
    injected: options.uiComponentRegistry,
    cwd,
    load: loadUiComponentRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onUiLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'ui-components', warningPrefix: 'ui-', result: r, quiet }),
    failureLabel: 'ui-components',
    catchErrors: true,
    onSuccess: (r) => {
      externalCounts.uiComponents = r.externalSourceCount;
    }
  });

  const dbxDocsUiExamplesRegistry = await resolveOptionalRegistry({
    injected: options.dbxDocsUiExamplesRegistry,
    cwd,
    load: loadDbxDocsUiExamplesRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onDbxDocsUiExamplesLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'dbx-docs-ui-examples', warningPrefix: 'dbx-docs-ui-examples-', result: r, quiet }),
    failureLabel: 'dbx-docs-ui-examples',
    catchErrors: true
  });

  const forgeRegistry = await resolveOptionalRegistry({
    injected: options.forgeFieldRegistry,
    cwd,
    load: loadForgeFieldRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onForgeLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'forge-fields', warningPrefix: 'forge-', result: r, quiet }),
    failureLabel: 'forge-fields',
    catchErrors: true,
    onSuccess: (r) => {
      externalCounts.forgeFields = r.externalSourceCount;
    }
  });

  const pipeRegistry = await resolveOptionalRegistry({
    injected: options.pipeRegistry,
    cwd,
    load: loadPipeRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onPipeLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'pipes', warningPrefix: 'pipes-', result: r, quiet }),
    failureLabel: 'pipes',
    catchErrors: true,
    onSuccess: (r) => {
      externalCounts.pipes = r.externalSourceCount;
    }
  });

  const utilRegistry = await resolveOptionalRegistry({
    injected: options.utilRegistry,
    cwd,
    load: loadUtilRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onUtilLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'utils', warningPrefix: 'utils-', result: r, quiet }),
    failureLabel: 'utils',
    catchErrors: true
  });

  const modelSnapshotFieldRegistry = await resolveOptionalRegistry({
    injected: options.modelSnapshotFieldRegistry,
    cwd,
    load: loadModelSnapshotFieldRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onModelSnapshotFieldLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'model-snapshot-fields', warningPrefix: 'model-snapshot-fields-', result: r, quiet }),
    failureLabel: 'model-snapshot-fields',
    catchErrors: true
  });

  const modelFirebaseIndexRegistry = await resolveOptionalRegistry({
    injected: options.modelFirebaseIndexRegistry,
    cwd,
    load: loadModelFirebaseIndexRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onModelFirebaseIndexLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'model-firebase-index', warningPrefix: 'model-firebase-index-', result: r, quiet }),
    failureLabel: 'model-firebase-index',
    catchErrors: true
  });

  const actionRegistry = await resolveOptionalRegistry({
    injected: options.actionRegistry,
    cwd,
    load: loadActionRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onActionLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'actions', warningPrefix: 'actions-', result: r, quiet }),
    failureLabel: 'actions',
    catchErrors: true,
    onSuccess: (r) => {
      externalCounts.actions = r.externalSourceCount;
    }
  });

  const filterRegistry = await resolveOptionalRegistry({
    injected: options.filterRegistry,
    cwd,
    load: loadFilterRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onFilterLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'filters', warningPrefix: 'filters-', result: r, quiet }),
    failureLabel: 'filters',
    catchErrors: true,
    onSuccess: (r) => {
      externalCounts.filters = r.externalSourceCount;
    }
  });

  const tokenRegistry = await resolveOptionalRegistry({
    injected: options.tokenRegistry,
    cwd,
    load: loadTokenRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onTokenLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'tokens', warningPrefix: 'tokens-', result: r, quiet }),
    failureLabel: 'tokens',
    catchErrors: true
  });

  const cssUtilityRegistry = await resolveOptionalRegistry({
    injected: options.cssUtilityRegistry,
    cwd,
    load: loadCssUtilityRegistry,
    extractRegistry: (r) => r.registry,
    observer: options.onCssUtilityLoaderResult,
    defaultReport: (r) => reportRegistryLoaderResult({ label: 'css-utilities', warningPrefix: 'css-utilities-', result: r, quiet }),
    failureLabel: 'css-utilities',
    catchErrors: true
  });

  const fixtureModelRegistry: fixtureValidate.FixtureModelRegistry = {
    entries: FIREBASE_MODELS.map((m) => ({ name: m.name, modelType: m.modelType, collectionPrefix: m.collectionPrefix }))
  };

  const packageRefs = await resolveOptionalRegistry({
    injected: options.packageRefs,
    cwd,
    load: () => loadPackageRefs({ cwd, workspaceRoot: configBaseDir, workspace: configResult.config?.guides?.workspace }),
    extractRegistry: (r) => r.refs,
    observer: options.onPackageRefsLoaderResult,
    defaultReport: (r) => reportPackageRefsLoaderResult(r, quiet),
    failureLabel: 'guides',
    catchErrors: true
  });

  const authRegistry = await resolveAuthRegistry({ injected: options.authRegistry, cwd, quiet, onAuthLoaderResult: options.onAuthLoaderResult });

  if (!quiet || options.onDownstreamHints !== undefined) {
    await emitDownstreamHints({ cwd, externalCounts, onDownstreamHints: options.onDownstreamHints });
  }

  const context: DbxComponentsMcpServerContext = {
    resources: { semanticTypeRegistry: registry, forgeFieldRegistry: forgeRegistry, pipeRegistry, utilRegistry, modelSnapshotFieldRegistry, modelFirebaseIndexRegistry, uiComponentRegistry: uiRegistry, actionRegistry, filterRegistry, tokenRegistry, cssUtilityRegistry, authRegistry, cwd },
    tools: {
      semanticTypeRegistry: registry,
      forgeFieldRegistry: forgeRegistry,
      pipeRegistry,
      utilRegistry,
      modelSnapshotFieldRegistry,
      modelFirebaseIndexRegistry,
      uiComponentRegistry: uiRegistry,
      dbxDocsUiExamplesRegistry,
      actionRegistry,
      filterRegistry,
      tokenRegistry,
      cssUtilityRegistry,
      fixtureModelRegistry,
      modelValidateRuleOptions,
      authRegistry,
      packageRefs,
      cwd,
      logSearchConfig
    }
  };

  return context;
}

/**
 * Builds a fresh `McpServer` and registers every resource/tool exposed by
 * dbx-components-mcp. Returns the configured server without connecting it so
 * tests can mount any transport (stdio, in-memory) without duplicating setup.
 *
 * Pure with respect to the filesystem — {@link loadServerContext} has already
 * done that work — so it is cheap to call once per connection.
 *
 * @param context - The loaded registries and config.
 * @returns A configured server ready to be connected to a transport.
 */
export function buildServer(context: DbxComponentsMcpServerContext): McpServer {
  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION
    },
    {
      instructions: SERVER_INSTRUCTIONS
    }
  );

  // McpServer auto-declares capabilities when registerTool/registerResource is
  // called. Our tools go through the low-level setRequestHandler API instead,
  // so we advertise the `tools` capability explicitly. Resources still use
  // McpServer.registerResource, which declares its own capability.
  server.server.registerCapabilities({ tools: {} });

  registerResources(server, context.resources);
  registerTools(server, context.tools);

  return server;
}

/**
 * Loads the server context and builds one server from it.
 *
 * The one-shot composition of {@link loadServerContext} and {@link buildServer},
 * for callers that only need a single server instance (tests, tooling).
 *
 * @param options - Bootstrap inputs (cwd, pre-built registry, observer hook)
 * @returns A configured server ready to be connected to a transport.
 */
export async function createServer(options: CreateServerOptions = {}): Promise<McpServer> {
  return buildServer(await loadServerContext(options));
}

interface ResolveOptionalRegistryArgs<TRegistry, TResult> {
  readonly injected: TRegistry | undefined;
  readonly cwd: string;
  readonly load: (input: { cwd: string }) => Promise<TResult>;
  readonly extractRegistry: (result: TResult) => TRegistry;
  readonly observer: ((result: TResult) => void) | undefined;
  readonly defaultReport: (result: TResult) => void;
  readonly failureLabel: string;
  readonly catchErrors: boolean;
  readonly onSuccess?: (result: TResult) => void;
}

/**
 * Resolves an optional per-cluster registry. Returns the injected value when
 * provided; otherwise runs the loader, forwards the result to the supplied
 * observer (or the default reporter), and returns the extracted registry.
 * Catches and logs loader failures when `catchErrors` is set so non-critical
 * registries don't abort server startup.
 *
 * @param args - Injected registry / loader / observer plus failure policy.
 * @returns The resolved registry, or `undefined` when not injected and the
 *   loader failed under `catchErrors: true`.
 */
async function resolveOptionalRegistry<TRegistry, TResult>(args: ResolveOptionalRegistryArgs<TRegistry, TResult>): Promise<TRegistry | undefined> {
  if (args.injected !== undefined) return args.injected;
  let resolved: TRegistry | undefined;
  try {
    const result = await args.load({ cwd: args.cwd });
    if (args.observer === undefined) {
      args.defaultReport(result);
    } else {
      args.observer(result);
    }
    args.onSuccess?.(result);
    resolved = args.extractRegistry(result);
  } catch (error) {
    if (!args.catchErrors) throw error;
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[dbx-components-mcp] ${args.failureLabel} registry unavailable: ${message}\n`);
  }
  return resolved;
}

/**
 * Resolves the loaded config's `modelValidate` block into a {@link RuleOptions}
 * suitable for the firebase-model rule pipeline. Returns `undefined` when
 * no override is present (the validator falls back to its defaults).
 *
 * @param config - The parsed `dbx-mcp.config.json`, or `null` when missing.
 * @returns The rule overrides, or `undefined` when none are configured.
 */
function resolveModelValidateRuleOptions(config: Maybe<{ readonly modelValidate?: { readonly maxFieldNameLength?: number; readonly ignoredFieldNames?: readonly string[]; readonly ignoredExternalParents?: readonly string[] } }>): modelValidate.RuleOptions | undefined {
  const block = config?.modelValidate;
  if (block === undefined) {
    return undefined;
  }
  const ignoredFieldNames = block.ignoredFieldNames === undefined ? undefined : new Set(block.ignoredFieldNames);
  const ignoredExternalParents = block.ignoredExternalParents === undefined ? undefined : new Set(block.ignoredExternalParents);
  const result: modelValidate.RuleOptions = {
    maxFieldNameLength: block.maxFieldNameLength,
    ignoredFieldNames,
    ignoredExternalParents
  };
  return result;
}

/**
 * Resolves the loaded config's `logs` block into a {@link LogSearchConfig}.
 * Returns `undefined` when no block is configured so the tool keeps relying
 * on the per-call `basePath` arg or the `DBX_LOG_PATH` env var. Relative
 * `basePath` values are resolved against the directory of
 * `dbx-mcp.config.json` (matching the convention used for cluster `sources`).
 *
 * @param config - The parsed `dbx-mcp.config.json`, or `null` when missing.
 * @param configBaseDir - The directory the config file lives in (used to
 *   resolve relative `basePath` values).
 * @returns The resolved logs config, or `undefined` when none is set.
 */
function resolveLogSearchConfig(config: Maybe<{ readonly logs?: { readonly basePath?: string; readonly defaultProject?: string } }>, configBaseDir: string): LogSearchConfig | undefined {
  const block = config?.logs;
  if (block === undefined) {
    return undefined;
  }
  let absoluteBasePath: string | undefined;
  const rawBasePath = block.basePath?.trim();
  if (rawBasePath !== undefined && rawBasePath.length > 0) {
    absoluteBasePath = isAbsolute(rawBasePath) ? rawBasePath : resolvePath(configBaseDir, rawBasePath);
  }
  const defaultProject = block.defaultProject?.trim();
  if (absoluteBasePath === undefined && (defaultProject === undefined || defaultProject.length === 0)) {
    return undefined;
  }
  const result: LogSearchConfig = {
    basePath: absoluteBasePath,
    defaultProject: defaultProject !== undefined && defaultProject.length > 0 ? defaultProject : undefined
  };
  return result;
}

/**
 * Production entry point — serves MCP over stdio so the server can be invoked
 * from a Claude Code config block.
 *
 * `serveStdio` owns the era decision for the connection: the opening exchange
 * selects 2026-07-28 or the 2025 era, and one instance from the factory is
 * pinned for that connection's lifetime. `legacy` is left at its `'serve'`
 * default so 2025-era clients keep working exactly as before.
 *
 * The context is loaded once, up front: `serveStdio` calls the factory once
 * per connection plus once for a discarded `server/discover` probe, and
 * loading every registry twice per startup would be plainly wasteful.
 */
export async function runStdioServer(): Promise<void> {
  const context = await loadServerContext();
  serveStdio(() => buildServer(context));
}

/**
 * Minimum shape every `Load*RegistryResult` exposes that the default observer
 * needs. Lets {@link reportRegistryLoaderResult} accept any per-cluster result
 * structurally without a generic per-registry type parameter.
 */
interface RegistryLoaderResultLike {
  readonly registry: { readonly loadedSources: readonly string[]; readonly all: readonly unknown[] };
  readonly configPath: Maybe<string>;
  readonly configWarnings: readonly { readonly kind: string; readonly path: string }[];
  readonly loaderWarnings: readonly { readonly kind: string }[];
  readonly externalSourceCount: number;
}

interface ReportRegistryLoaderResultInput {
  /**
   * Registry display label (e.g. `semantic-types`, `ui-components`).
   */
  readonly label: string;
  /**
   * Prefix prepended to `config-warning`/`loader-warning` tags so operators can
   * tell which loader emitted each line. Empty for the semantic-types loader
   * (historical baseline); short identifier (`ui-`, `forge-`, …) for the others.
   */
  readonly warningPrefix: string;
  /**
   * The loader output to summarise.
   */
  readonly result: RegistryLoaderResultLike;
  /**
   * Skips the summary, so only warnings are printed.
   */
  readonly quiet: boolean;
}

/**
 * Default observer used when a per-cluster `on*LoaderResult` option is not
 * supplied. Emits a single info line on stderr summarising which sources
 * loaded and how many warnings were collected, plus one line per warning so
 * operators can spot misconfiguration without paging through stdio frames.
 *
 * @param input - The loader output, its labels, and whether to skip the summary.
 */
function reportRegistryLoaderResult(input: ReportRegistryLoaderResultInput): void {
  const { label, warningPrefix, result, quiet } = input;
  const { registry, configPath, configWarnings, loaderWarnings, externalSourceCount } = result;
  const summary = [`[dbx-components-mcp] ${label} registry loaded`, `  sources: ${registry.loadedSources.join(', ') || '(none)'}`, `  external: ${externalSourceCount}`, `  config: ${configPath ?? '(none)'}`, `  entries: ${registry.all.length}`, `  warnings: ${configWarnings.length + loaderWarnings.length}`].join('\n');
  if (!quiet) {
    process.stderr.write(`${summary}\n`);
  }
  for (const warning of configWarnings) {
    process.stderr.write(`[dbx-components-mcp] ${warningPrefix}config-warning: ${warning.kind} ${warning.path}\n`);
  }
  for (const warning of loaderWarnings) {
    process.stderr.write(`[dbx-components-mcp] ${warningPrefix}loader-warning: ${warning.kind}\n`);
  }
}

/**
 * Default observer for the docs of packages. Emits a summary, and a line per
 * doc that could not be read.
 *
 * @param result - The loader result to summarise.
 * @param quiet - Prints only the warnings, without the summary.
 */
function reportPackageRefsLoaderResult(result: LoadPackageRefsResult, quiet: boolean): void {
  const { refs, warnings } = result;
  if (!quiet) {
    process.stderr.write(`[dbx-components-mcp] guides loaded\n  packages: ${unique(refs.map((ref) => ref.packageName)).join(', ') || '(none)'}\n  entries: ${refs.length}\n  warnings: ${warnings.length}\n`);
  }
  for (const { code, packageName, message } of warnings) {
    process.stderr.write(`[dbx-components-mcp] guides-warning: ${code} ${packageName}: ${message}\n`);
  }
}

interface ResolveAuthRegistryInput {
  readonly injected: AuthRegistry | undefined;
  readonly cwd: string;
  readonly quiet: boolean;
  readonly onAuthLoaderResult?: ((result: LoadAuthRegistryResult) => void) | undefined;
}

/**
 * Resolves the auth registry the server should advertise. Returns the
 * pre-built registry from `options.authRegistry` when present (test path);
 * otherwise runs {@link loadAuthRegistry} against the workspace cwd and
 * forwards the result to the supplied observer (or the default stderr
 * reporter when none is provided).
 *
 * @param input - Injected registry plus loader cwd / quiet flag / observer.
 * @returns The resolved auth registry.
 */
async function resolveAuthRegistry(input: ResolveAuthRegistryInput): Promise<AuthRegistry> {
  const { injected, cwd, quiet, onAuthLoaderResult } = input;
  if (injected !== undefined) return injected;
  const authLoaderResult = await loadAuthRegistry({ cwd });
  if (onAuthLoaderResult === undefined) {
    reportAuthLoaderResult(authLoaderResult, quiet);
  } else {
    onAuthLoaderResult(authLoaderResult);
  }
  return authLoaderResult.registry;
}

/**
 * Default observer for the auth loader. Mirrors {@link reportRegistryLoaderResult}
 * but tailored to the auth result's shape (file warnings + extract warnings
 * instead of config-warning / loader-warning lists). Emits one summary line plus
 * one line per warning so operators can spot misconfigured downstream
 * `claims.ts` files.
 *
 * @param result - The auth loader result to summarise.
 * @param quiet - Prints only the files that could not be read, without the
 *   summary and the notes on single claims.
 */
function reportAuthLoaderResult(result: LoadAuthRegistryResult, quiet: boolean): void {
  const { registry, scannedFiles, fileWarnings, extractWarnings, extractedAppCount, extractedClaimCount } = result;
  const summary = [
    `[dbx-components-mcp] auth registry loaded`,
    `  sources: ${registry.loadedSources.join(', ') || '(none)'}`,
    `  scanned-files: ${scannedFiles.length}`,
    `  apps: ${registry.apps.length} (extracted: ${extractedAppCount})`,
    `  claims: ${registry.claims.length} (extracted: ${extractedClaimCount})`,
    `  warnings: ${fileWarnings.length + extractWarnings.length}`
  ].join('\n');
  if (!quiet) {
    process.stderr.write(`${summary}\n`);
  }
  for (const warning of fileWarnings) {
    process.stderr.write(`[dbx-components-mcp] auth-file-warning: ${warning.kind} ${warning.relPath} ${warning.error}\n`);
  }
  for (const warning of quiet ? [] : extractWarnings) {
    process.stderr.write(`[dbx-components-mcp] auth-extract-warning: ${warning.kind} ${formatAuthExtractWarning(warning)}\n`);
  }
}

function formatAuthExtractWarning(warning: { readonly kind: string; readonly filePath?: string; readonly line?: number } & Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(warning)) {
    if (key === 'kind') continue;
    if (value === undefined) continue;
    parts.push(`${key}=${formatWarningValue(value)}`);
  }
  return parts.join(' ');
}

function formatWarningValue(value: unknown): string {
  let result: string;
  if (typeof value === 'string') {
    result = value;
  } else if (value === null || value === undefined) {
    result = String(value);
  } else if (typeof value === 'object') {
    result = JSON.stringify(value);
  } else if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    result = value.toString();
  } else {
    result = JSON.stringify(value);
  }
  return result;
}

const HINT_CLUSTER_LABEL: Record<DownstreamCluster, string> = {
  semanticTypes: 'semantic-types',
  uiComponents: 'ui-components',
  forgeFields: 'forge-fields',
  pipes: 'pipes',
  actions: 'actions',
  filters: 'filters'
};

interface EmitDownstreamHintsInput {
  readonly cwd: string;
  readonly externalCounts: Partial<Record<DownstreamCluster, number>>;
  readonly onDownstreamHints?: ((hints: readonly DownstreamHint[]) => void) | undefined;
}

/**
 * Discovers downstream packages once and emits a per-cluster hint when:
 *   - the loader for that cluster ran (i.e. wasn't bypassed by an injected
 *     registry), AND
 *   - the loader saw zero external sources, AND
 *   - at least one discovered package looks like it provides entries for the
 *     cluster (heuristic + scan-config declarations).
 *
 * Default observer prints a single line per cluster on stderr; tests pass
 * `onDownstreamHints` to capture the structured hints instead.
 *
 * @param input - The cwd, the per-cluster external counts, and an optional observer.
 */
async function emitDownstreamHints(input: EmitDownstreamHintsInput): Promise<void> {
  const { cwd, externalCounts, onDownstreamHints } = input;
  let packages: readonly DownstreamPackage[];
  try {
    packages = await discoverDownstreamPackages({ workspaceRoot: cwd });
  } catch {
    packages = [];
  }
  if (packages.length === 0) {
    if (onDownstreamHints !== undefined) onDownstreamHints([]);
    return;
  }

  const hints: DownstreamHint[] = [];
  for (const cluster of DOWNSTREAM_CLUSTERS) {
    const externalCount = externalCounts[cluster];
    if (externalCount === undefined) continue; // loader bypassed (test injected registry)
    if (externalCount > 0) continue; // already registered — no nudge needed
    const candidates = packages.filter((p) => p.candidateClusters.includes(cluster));
    if (candidates.length > 0) hints.push({ cluster, packages: candidates });
  }

  if (onDownstreamHints !== undefined) {
    onDownstreamHints(hints);
    return;
  }
  for (const hint of hints) {
    const dirs = hint.packages.map((p) => p.relDir).join(', ');
    process.stderr.write(`[dbx-components-mcp] ${HINT_CLUSTER_LABEL[hint.cluster]}-hint: ${hint.packages.length} downstream package(s) (${dirs}) appear to define ${HINT_CLUSTER_LABEL[hint.cluster]} entries but none are registered. Run \`dbx_mcp_config op="status"\` for setup instructions.\n`);
  }
}
