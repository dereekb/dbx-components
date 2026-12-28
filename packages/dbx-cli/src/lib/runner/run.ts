import yargs, { type Argv, type CommandModule, type MiddlewareFunction } from 'yargs';
import { hideBin } from 'yargs/helpers';
import { type ActionCommandSpec } from '../action/action.command.factory';
import { buildActionCommands } from '../action/build-action-commands';
import { createAuthCommand } from '../auth/auth.command.factory';
import { cliAuthFailureErrorMapper } from '../auth/auth-failure.hint';
import { type CreateCacheCommandInput, createCacheCommand } from '../cache/cache.command.factory';
import { type CliDataCache, createCliDataCache } from '../cache/data-cache';
import { CLI_DATA_CACHE_GLOBAL_OPTION_NAMES, DEFAULT_CLI_DATA_CACHE_MAX_AGE_HOURS, checkCliDataCacheArgv } from '../cache/data-cache.options';
import { CALL_PASSTHROUGH_COMMAND } from '../api/call.passthrough.command';
import { buildConnectionDataCommand } from '../api/connection-data.command';
import { type CliExternalConnectionDataConfig } from '../api/external-connection-data';
import { buildExternalTokenCommand } from '../api/external-token.command';
import { GET_COMMAND } from '../api/get.command';
import { GET_MANY_COMMAND } from '../api/get-many.command';
import { type Maybe } from '@dereekb/util';
import { type CliEnvDefault } from '../config/env';
import { buildCliPaths } from '../config/paths';
import { type CliContext, getCliContext } from '../context/cli.context';
import { buildDocsApiCommand } from '../docs-api/docs-api.command';
import { DEFAULT_DOCS_API_COMMAND_NAME } from '../docs-api/docs-api.client';
import { createDoctorCommand, type DoctorCheck } from '../doctor/doctor.command.factory';
import { buildEditorTabCommand } from '../editor-tab/editor-tab.command';
import { createEnvCommand } from '../env/env.command.factory';
import { buildEnumInfoCommand } from '../manifest/build-enum-info-command';
import { buildInfoCommand } from '../manifest/build-info-command';
import { buildModelDecodeCommand } from '../manifest/build-model-decode-command';
import { buildModelInfoCommand } from '../manifest/build-model-info-command';
import { type CliEnumManifest, type CliFirestoreQueryManifest, type CliModelManifest } from '../manifest/types';
import { createAuthMiddleware, createPassthroughAuthMiddleware } from '../middleware/auth.middleware';
import { cliFirestoreErrorMapper } from '../firestore/firestore.error';
import { type CliFirestoreBinding } from '../firestore/firestore.models';
import { buildFirestoreGetCommand } from '../firestore/firestore-get.command';
import { buildFirestoreQueriesCommand } from '../firestore/firestore-queries.command';
import { buildFirestoreQueryCommand } from '../firestore/firestore-query.command';
import { closeAllCliFirebaseApps } from '../firestore/firestore.session';
import { cliBuildDriftDescription, inspectCliBuildDrift } from './build-stamp';
import { type CliLifecycleHooks, type CliLifecycleRunner, cliLifecycleRunner } from './lifecycle';
import { createOutputMiddleware } from '../middleware/output.middleware';
import { createNotificationCommand } from '../notification/notification.command.factory';
import { type CliNotificationConfig } from '../notification/notification.config';
import { createOutputCommand } from '../output/output.command.factory';
import { CLI_EXIT_CODE_HANDLER, appendCliErrorMapper, outputError } from '../util/output';
import { setCliRawArgv } from '../util/stdin';

/**
 * Names of the global options registered by {@link createCli} that are not
 * specific to a single manifest command's payload. Manifest commands hide
 * these from `--help` when the user passes `--data-help` so the help output
 * focuses on the schema sections.
 */
export const STANDARD_GLOBAL_OPTION_NAMES: readonly string[] = ['verbose', 'env', 'dump-dir', 'pick', 'set-dump-dir', 'set-pick', 'pick-all', 'pretty', 'timeout', ...CLI_DATA_CACHE_GLOBAL_OPTION_NAMES];

export interface CreateCliInput extends CliLifecycleHooks {
  readonly cliName: string;
  /**
   * App-specific config/utility commands appended after the built-in `auth`, `env`, and `doctor` commands.
   *
   * Commands listed here bypass authentication.
   */
  readonly configCommands?: CommandModule[];
  /**
   * App-specific API commands appended after the built-in `call` passthrough.
   *
   * Commands listed here run after the auth middleware, so they have access to the {@link CliContext}.
   *
   * For manifest-driven typed model commands, pass the result of `buildManifestCommands(manifest)` —
   * it returns a single parent `model <model>` command so the top-level `--help` stays focused.
   */
  readonly apiCommands?: CommandModule[];
  /**
   * App-defined composite actions surfaced under `<cli> action <action>` (root) or
   * `<cli> action <model> <action>` (model-scoped).
   *
   * Each action runs after the auth middleware so the handler receives the live
   * {@link CliContext}. Use for high-leverage workflows that chain multiple
   * `callModel` / `getModel` / `getMultipleModels` calls in-process so the caller
   * does not pay one CLI round-trip per call.
   *
   * When omitted or empty, no `action` parent command is registered.
   */
  readonly actionCommands?: readonly ActionCommandSpec[];
  /**
   * Extra checks appended to the doctor's default check list.
   */
  readonly doctorChecks?: DoctorCheck[];
  /**
   * Built-in env presets shipped with the CLI. When the user runs commands against an env name
   * that matches one of {@link CliEnvDefault.names}, the default values are merged underneath the
   * stored config so users don't need to supply `apiBaseUrl`/`oidcIssuer` themselves.
   */
  readonly defaultEnvs?: readonly CliEnvDefault[];
  /**
   * Argv to parse. Defaults to `hideBin(process.argv)`.
   */
  readonly argv?: string[];
  /**
   * Disable the built-in `call` passthrough — useful when an app prefers to expose only typed wrappers.
   */
  readonly disableCallPassthrough?: boolean;
  /**
   * Disable the built-in `get <key>` / `get-many <key...>` commands.
   *
   * These hit the generic model-access endpoints (`GET /model/<modelType>/get` and
   * `POST /model/<modelType>/get`) which already exist on every {@link ModelApiController}.
   * Inferred-model resolution (`get jws/abc` → `modelType: jobWorkerSchedule`) requires the
   * generated {@link CreateCliInput.modelManifest} to be supplied; the explicit-model form
   * (`get <model> <key>`) works without it.
   */
  readonly disableModelGet?: boolean;
  /**
   * Generated Firestore model manifest used to drive the built-in `model-info` and `model-decode`
   * commands.
   *
   * Opt-in: when provided, top-level `model-info [model]` and `model-decode <key>` commands are
   * auto-wired into the built-in config commands so users can browse the model catalog and turn
   * raw Firestore keys (`sf/abc123`, `nb/abc/nbn/def`) into model + id info. When omitted, neither
   * command is registered. Apps that pass the manifest but want to suppress one or both commands
   * can set {@link disableModelInfo} and/or {@link disableModelDecode} to `true`.
   *
   * The manifest itself is also opt-in at build time. The `dbx-cli-firebase-api-manifest` generator
   * only emits `<NAMESPACE>_MODEL_MANIFEST` when invoked with `--emit-models`, so apps that never
   * enable this option won't bundle model metadata into their final binary.
   *
   * Pair it with {@link enumManifest} to have `model-info <model>` append the value tables of the
   * enums its fields reference.
   *
   * Note: this option only controls the inspection commands. Manifest-driven typed model commands
   * are still wired explicitly via {@link apiCommands} (see `buildManifestCommands`), and the
   * `--expand-keys` flag still requires passing the manifest to `buildManifestCommands`.
   */
  readonly modelManifest?: CliModelManifest;
  /**
   * Disable the built-in `model-info` command even when {@link modelManifest} is provided.
   *
   * Useful when an app wants the manifest available for `--expand-keys` (via `buildManifestCommands`)
   * but does not want to surface the `model-info` command itself.
   */
  readonly disableModelInfo?: boolean;
  /**
   * Disable the built-in `model-decode` command even when {@link modelManifest} is provided.
   *
   * Useful when an app wants the manifest available for `--expand-keys` or `model-info` but does
   * not want to surface the key-decode command itself.
   */
  readonly disableModelDecode?: boolean;
  /**
   * Generated enum value tables (`<NAMESPACE>_ENUM_MANIFEST`, emitted next to the model manifest by
   * `dbx-cli-generate-firebase-api-manifest --emit-models`), used to decode the raw values enum-typed model
   * fields store (e.g. `s: 2`).
   *
   * Opt-in: when provided, the auth-free `enum-info [name..]` command is registered, and `model-info <model>`
   * appends the value tables of the enums its fields reference. The tables are bundled only when passed —
   * the generated constant is tree-shaken out of CLIs that never import it.
   */
  readonly enumManifest?: CliEnumManifest;
  /**
   * Disable the built-in `enum-info` command even when {@link enumManifest} is provided. `model-info` still
   * appends the enum tables; omit `enumManifest` to drop both.
   */
  readonly disableEnumInfo?: boolean;
  /**
   * Disable the built-in `info` command (the data-model catalog: search models, fields and enums, or look them up by
   * name) even when {@link modelManifest} or {@link enumManifest} is provided. Needed when the app registers its own
   * `info` command.
   */
  readonly disableInfo?: boolean;
  /**
   * Disable the built-in `docs` group, which reads the app API's audience-gated docs at `/api/docs`
   * (`docs list` / `search` / `read`). It is on by default; disable it for an app whose API does not mount the
   * docs API. An app command already named `docs` replaces it without this flag.
   */
  readonly disableDocs?: boolean;
  /**
   * Name of the built-in docs group. Defaults to `docs`. Rename it to register an app command (such as
   * `createPackageRefsDocsCommand`) under `docs` while keeping the built-in.
   *
   * @default 'docs'
   */
  readonly docsCommandName?: Maybe<string>;
  /**
   * The app-supplied direct-Firestore binding — `cliFirestoreBinding({ collections, models })`.
   *
   * `dbx-cli` cannot import an app's collections factory, so this one option is what makes the
   * generic `firestore-get` / `firestore-query` commands possible at all. Supplying it wires them
   * for EVERY registered model at once.
   */
  readonly firestore?: CliFirestoreBinding;
  /**
   * The generated Firestore query catalog (`<NS>_FIRESTORE_QUERY_MANIFEST`).
   *
   * Enables the auth-bypassed `firestore-queries` catalog command on its own, and — paired with
   * {@link firestore} — the `firestore-query` execution command.
   */
  readonly firestoreQueryManifest?: CliFirestoreQueryManifest;
  /**
   * Disable the built-in `firestore-query` command even when {@link firestore} and
   * {@link firestoreQueryManifest} are both provided.
   */
  readonly disableFirestoreQuery?: boolean;
  /**
   * Disable the built-in `firestore-get` command even when {@link firestore} is provided.
   */
  readonly disableFirestoreGet?: boolean;
  /**
   * The app's notification wiring. Enables the auth-free `notification` catalog group (`notification types`, `notification task-types`).
   *
   * The model-tree leaves (`model notificationUser settings`, `model notification tasks` / `task`) are wired by the app itself, through
   * `buildManifestCommands(manifest, { modelCommands: buildNotificationModelCommands(config) })`, because the app builds the `model` tree.
   */
  readonly notification?: CliNotificationConfig;
  /**
   * Disable the built-in `notification` catalog group even when {@link notification} is provided.
   */
  readonly disableNotificationCommands?: boolean;
  /**
   * Enables the recorded query/export dataset cache: the auth-free `cache` command group, and the
   * `--cache` / `--refresh` global flags that `firestore-query` and app actions honour.
   *
   * Pass `true` for the defaults (`<configDir>/cache`, the CLI's `version` as the recorded build
   * stamp), or an object to override the cache instance (tests point it at a temp dir), the build
   * stamp, or the command name.
   */
  readonly dataCache?: boolean | Omit<CreateCacheCommandInput, 'cliName'>;
  /**
   * Enables the built-in `external-token <providerType>` command, which mints a short-lived access
   * token for one of the signed-in user's external connections (e.g. `zoho_admin`) from the API's
   * `/session/external/<providerType>` endpoint.
   *
   * Run directly it prints a redacted token; the raw token is written only for a credential process
   * (`DBX_CLI_CREDENTIAL_PROCESS=1`), so another CLI can use it via e.g.
   * `zoho-cli auth token-source set "<cli> external-token zoho_admin"`. The server must mount the token
   * API and opt the provider in.
   */
  readonly externalConnectionToken?: boolean;
  /**
   * The app's connection data (`UserExternalConnectionData`) config: its data type registry and per-provider
   * adapters.
   *
   * Enables the `connection-data` command group (list / get / set / unset / import over the user's stored
   * data). With {@link externalConnectionToken}, `external-token` also asks for the provider's stored data
   * (`?include=data`) when the provider has an adapter, and hands the adapter's output to the consuming CLI
   * as the bundle's `settings`.
   */
  readonly externalConnectionData?: Maybe<CliExternalConnectionDataConfig>;
  /**
   * Enables the built-in `editor-tab` command group (`read` / `select` / `show`), with which an agent looks into the
   * editor pages that the signed-in person has open: what is open, selected and not saved.
   *
   * The API has to serve the EditorTab functions (`editorTabFunctionMap` of `@dereekb/firebase`), the web app has to
   * link its pages to them (`dbxFirebaseEditorTabLink()` of `@dereekb/dbx-firebase/editor`), and the CLI's login needs
   * the `model.invoke` scope.
   */
  readonly editorTab?: boolean;
  /**
   * Test-only override that bypasses the auth middleware entirely and attaches the supplied
   * {@link CliContext} on every command invocation.
   *
   * When set, the default auth middleware (OIDC discovery, disk token load, refresh, `process.exit`
   * on failure) is replaced with a passthrough that just calls `setCliContext(testCliContext)`. The
   * output middleware still runs.
   *
   * @internal Intended for use from `@dereekb/dbx-cli/test`. Not for production wiring.
   */
  readonly testCliContext?: CliContext;
  /**
   * Optional version string. When set, yargs registers `--version` / `-V` on the root parser
   * returning this value. Defaults to omitted (no `--version` flag).
   *
   * Consumers typically pass their `package.json` version (read at build time, e.g. via a
   * bundler `define` or a generated module).
   */
  readonly version?: string;
  /**
   * The `@dereekb/dbx-cli` version that emitted this CLI's generated manifests — pass
   * `<NAMESPACE>_STAMP.generatorVersion` from a generated manifest module.
   *
   * Wiring it turns the built-in `cli-build-not-stale` doctor check from "the artifact's declared
   * peers match `node_modules`" into "…and the committed manifests were generated by that same
   * version", which is the half the peer comparison cannot see: bumping `@dereekb/*` and rebuilding
   * without re-running the generators leaves the manifests behind, and a manifest missing a field the
   * runtime reads degrades silently rather than failing.
   */
  readonly manifestGeneratorVersion?: string;
  /**
   * The lifecycle runner guarding this invocation's {@link CliLifecycleHooks}.
   *
   * Passed by {@link runCli} so the setup hook the parser runs and the teardown hook the exit path
   * runs share ONE guard — two runners built from the same hooks would each track their own
   * "already ran" flag, and the pairing between them is the whole contract.
   *
   * @internal Apps pass `setup` / `teardown`, not this.
   */
  readonly lifecycle?: CliLifecycleRunner;
  /**
   * Optional shell-completion command name. When set, yargs registers
   * `<cli> <completionCommandName>` (defaults to `completion`) that emits a bash/zsh script.
   * Pass `false` to disable.
   *
   * @default 'completion'
   */
  readonly completionCommandName?: string | false;
}

/**
 * Top-level CLI builder.
 *
 * Wires the standard yargs setup (global flags, auth/output middleware, the built-in `auth`, `env`,
 * `doctor`, `call` and `docs` commands), and returns a yargs parser ready to be `.parse()`-d.
 *
 * App CLIs become a thin `index.ts` that imports `createCli`, registers any app-specific commands,
 * and calls `.parse()`.
 *
 * @param input - Builder configuration.
 * @param input.cliName - The CLI's binary name (used as `scriptName`, env-var prefix, and config dir).
 * @param input.configCommands - App-specific config/utility commands appended after the built-ins; bypass auth.
 * @param input.apiCommands - App-specific API commands appended after the built-in `call` passthrough; run after auth middleware.
 * @param input.doctorChecks - Extra checks appended to the doctor's default check list.
 * @param input.defaultEnvs - Built-in env presets shipped with the CLI.
 * @param input.argv - Argv to parse. Defaults to `hideBin(process.argv)`.
 * @param input.disableCallPassthrough - When `true`, omits the built-in `call` passthrough.
 * @param input.modelManifest - Optional Firestore model manifest. When provided, auto-wires the
 *   built-in `model-info` command. Opt-in per app.
 * @param input.disableModelInfo - When `true`, suppresses the auto-wired `model-info` command even
 *   if {@link CreateCliInput.modelManifest} is provided.
 * @param input.enumManifest - Optional generated enum value tables. When provided, auto-wires the
 *   built-in `enum-info` command and has `model-info <model>` append the referenced enum tables.
 * @param input.disableEnumInfo - When `true`, suppresses the auto-wired `enum-info` command even
 *   if {@link CreateCliInput.enumManifest} is provided.
 * @param input.disableInfo - When `true`, suppresses the auto-wired auth-free `info` command that
 *   otherwise registers whenever {@link CreateCliInput.modelManifest} or {@link CreateCliInput.enumManifest} is provided.
 * @param input.disableDocs - When `true`, omits the built-in authenticated `docs` group (the app API's docs). An app
 *   command already named {@link CreateCliInput.docsCommandName} replaces it without this flag.
 * @param input.docsCommandName - Name of the built-in docs group (default `docs`).
 * @param input.firestore - The app-supplied direct-Firestore binding; enables `firestore-get` / `firestore-query`.
 * @param input.firestoreQueryManifest - The generated Firestore query catalog; enables `firestore-queries`.
 * @param input.dataCache - Enables the recorded dataset cache: the `cache` command group plus the `--cache` / `--refresh` global flags.
 * @param input.externalConnectionToken - Enables the `external-token <providerType>` command.
 * @param input.externalConnectionData - Enables the `connection-data` commands and the `external-token` connection defaults.
 * @param input.editorTab - Enables the `editor-tab` commands, which look into the person's open editor pages.
 * @param input.manifestGeneratorVersion - The `@dereekb/dbx-cli` version that emitted the app's generated
 *   manifests, for the built-in `cli-build-not-stale` doctor check.
 * @param input.setup - App hook run once before the command's handler; a throw aborts the command.
 * @param input.teardown - App hook run once after the parser settles, before the Firestore session closes.
 *   Only {@link runCli} runs it — a caller that drives `createCli().parse()` itself owns its own teardown.
 * @returns The configured yargs `Argv` ready to be `.parse()`-d.
 * @__NO_SIDE_EFFECTS__
 */
export function createCli(input: CreateCliInput): Argv {
  const cliName = input.cliName;
  const defaultEnvs = input.defaultEnvs;
  const builtInConfigCommands: CommandModule[] = [
    createAuthCommand({ cliName, defaultEnvs }),
    createEnvCommand({ cliName, defaultEnvs }),
    createDoctorCommand({ cliName, checks: input.doctorChecks, defaultEnvs, ...(input.manifestGeneratorVersion == null ? {} : { manifestGeneratorVersion: input.manifestGeneratorVersion }) }),
    createOutputCommand({ cliName })
  ];

  if (input.modelManifest && input.disableModelInfo !== true) {
    builtInConfigCommands.push(buildModelInfoCommand(input.modelManifest, { enumManifest: input.enumManifest }));
  }

  if (input.modelManifest && input.disableModelDecode !== true) {
    builtInConfigCommands.push(buildModelDecodeCommand(input.modelManifest));
  }

  if (input.enumManifest && input.disableEnumInfo !== true) {
    builtInConfigCommands.push(buildEnumInfoCommand(input.enumManifest));
  }

  if ((input.modelManifest || input.enumManifest) && input.disableInfo !== true) {
    builtInConfigCommands.push(buildInfoCommand({ modelManifest: input.modelManifest, enumManifest: input.enumManifest }));
  }

  if (input.firestoreQueryManifest) {
    builtInConfigCommands.push(buildFirestoreQueriesCommand(input.firestoreQueryManifest));
  }

  if (input.notification && input.disableNotificationCommands !== true) {
    builtInConfigCommands.push(createNotificationCommand(input.notification));
  }

  // ONE cache instance for the whole invocation, shared by the `cache` group and every command that
  // records or reads a dataset — two instances would each hold their own memoized copy of the index,
  // and the second writer would clobber the first's entries.
  const dataCacheSetup: Maybe<Omit<CreateCacheCommandInput, 'cliName'>> = input.dataCache ? (typeof input.dataCache === 'object' ? input.dataCache : {}) : undefined;
  const dataCacheBuildStamp = dataCacheSetup?.cliBuildStamp ?? input.version;
  const dataCache: Maybe<CliDataCache> = dataCacheSetup == null ? undefined : (dataCacheSetup.cache ?? createCliDataCache({ dataCacheDir: buildCliPaths({ cliName }).dataCacheDir, ...(dataCacheBuildStamp == null ? {} : { cliBuildStamp: dataCacheBuildStamp }) }));

  if (dataCache != null) {
    builtInConfigCommands.push(createCacheCommand({ cliName, cache: dataCache, ...(dataCacheBuildStamp == null ? {} : { cliBuildStamp: dataCacheBuildStamp }), ...(dataCacheSetup?.commandName == null ? {} : { commandName: dataCacheSetup.commandName }) }));
  }

  const allConfigCommands = [...builtInConfigCommands, ...(input.configCommands ?? [])];
  const builtInApiCommands: CommandModule[] = input.disableCallPassthrough ? [] : [CALL_PASSTHROUGH_COMMAND];

  if (input.disableModelGet !== true) {
    builtInApiCommands.push(GET_COMMAND, GET_MANY_COMMAND);
  }

  // appended like the Firestore mapper below; the two handle disjoint error types (a 401/403
  // CliHttpError vs. a Firestore error), so their order does not matter
  appendCliErrorMapper(cliAuthFailureErrorMapper);

  if (input.firestore) {
    // appended, not installed: an app may already own the single mapper slot, and the Firestore
    // family only needs to be reached once the app's mapper defers
    appendCliErrorMapper(cliFirestoreErrorMapper);
  }

  if (input.firestore && input.firestoreQueryManifest && input.disableFirestoreQuery !== true) {
    builtInApiCommands.push(buildFirestoreQueryCommand(input.firestoreQueryManifest, dataCache == null ? {} : { dataCache }));
  }

  if (input.firestore && input.disableFirestoreGet !== true) {
    builtInApiCommands.push(buildFirestoreGetCommand());
  }

  if (input.externalConnectionToken) {
    builtInApiCommands.push(buildExternalTokenCommand({ cliName, dataAdapters: input.externalConnectionData?.adapters }));
  }

  if (input.externalConnectionData) {
    builtInApiCommands.push(buildConnectionDataCommand({ cliName, config: input.externalConnectionData }));
  }

  if (input.editorTab) {
    builtInApiCommands.push(buildEditorTabCommand());
  }

  // the app wins a name clash: a top-level app command already named like the docs group (e.g.
  // `createPackageRefsDocsCommand`) replaces the built-in, so the name never lands in both the
  // auth-skipping config list and the authenticated API list
  const docsCommandName = input.docsCommandName ?? DEFAULT_DOCS_API_COMMAND_NAME;
  const appCommandNames = new Set([...(input.configCommands ?? []), ...(input.apiCommands ?? [])].map((c) => commandName(c)));

  if (input.disableDocs !== true && !appCommandNames.has(docsCommandName)) {
    builtInApiCommands.push(buildDocsApiCommand({ cliName, commandName: docsCommandName }));
  }

  const actionCommands = buildActionCommands(input.actionCommands ?? []);
  const allApiCommands = [...builtInApiCommands, ...(input.apiCommands ?? []), ...actionCommands];

  const skipCommandNames = new Set(allConfigCommands.map((c) => commandName(c)));
  const authMiddleware: MiddlewareFunction = input.testCliContext ? createPassthroughAuthMiddleware({ cliContext: input.testCliContext }) : createAuthMiddleware({ cliName, skipCommands: skipCommandNames, defaultEnvs, modelManifest: input.modelManifest, firestore: input.firestore });

  const lifecycle = input.lifecycle ?? cliLifecycleRunner({ cliName, setup: input.setup, teardown: input.teardown });
  // registered post-validation (unlike the auth middleware), so an invalid command line never runs
  // an app's setup: yargs rejects it first and the hook's side effects never happen
  const setupMiddleware: MiddlewareFunction = () => lifecycle.runSetup(getCliContext());

  const rawArgv = input.argv ?? hideBin(process.argv);

  // recorded before parsing: yargs coerces a lone `-` positional to `''`, so the stdin sentinel can
  // only be recovered by consulting the argv the parser was actually given
  setCliRawArgv(rawArgv);

  let parser = yargs(rawArgv)
    .scriptName(cliName)
    .usage('$0 <command> [options]')
    .option('verbose', { alias: 'v', type: 'boolean', default: false, global: true, describe: 'Emit stderr trace lines for HTTP calls' })
    .option('env', { type: 'string', global: true, describe: 'Named env to target (overrides activeEnv and *_ENV var)' })
    .option('dump-dir', { type: 'string', global: true, describe: 'Directory to save full responses as JSON files' })
    .option('pick', { type: 'string', global: true, describe: 'Comma-separated fields to keep (top-level, or each item of a collection the command declares); warns when none match' })
    .option('set-dump-dir', { type: 'string', global: true, describe: 'Save dump-dir for this command and apply now' })
    .option('set-pick', { type: 'string', global: true, describe: 'Save pick for this command and apply now' })
    .option('pick-all', { type: 'boolean', global: true, describe: 'Ignore configured pick filters' })
    .option('pretty', { type: 'boolean', default: false, global: true, describe: 'Pretty-print the stdout JSON envelope (2-space indent)' })
    .option('timeout', { type: 'number', global: true, describe: 'Per-HTTP-request timeout in seconds (default 60; 0 disables; aborts via AbortController)' })
    .option('data-help', { type: 'string', choices: ['jsonschema', 'arktype', 'both'] as const, global: true, describe: 'Schema format shown in --help for manifest commands (default: jsonschema)' })
    .option('all-help', { type: 'boolean', global: true, describe: 'Show the full options table in --help even when --data-help is in focus mode' })
    .middleware([authMiddleware, createOutputMiddleware({ cliName, skipCommands: skipCommandNames })], true)
    .command(allConfigCommands)
    .command(allApiCommands)
    .demandCommand(1, 'Please specify a command. Use --help for available commands.')
    .strict()
    .fail(false)
    .help()
    .alias('help', 'h')
    .wrap(Math.min(120, process.stdout.columns || 80));

  if (dataCache != null) {
    // registered only when the cache is on, so a CLI without one rejects `--cache` outright under
    // `.strict()` rather than accepting a flag that silently does nothing
    parser = parser
      .option('cache', { type: 'string', global: true, describe: `Read recorded data no older than N hours (bare --cache = ${DEFAULT_CLI_DATA_CACHE_MAX_AGE_HOURS}h; --cache=0 = any age; --no-cache also skips recording)` })
      .option('refresh', { type: 'boolean', global: true, describe: 'Ignore recorded data, rebuild, and overwrite it. Beats --cache.' })
      .check(checkCliDataCacheArgv);
  }

  if (input.setup != null) {
    parser = parser.middleware([setupMiddleware]);
  }

  if (input.version == null) {
    parser = parser.version(false);
  } else {
    // Computed only when `--version` was actually asked for. `.version()` takes a plain string, so the
    // drift line has to be baked in at parser-construction time — and paying a handful of `package.json`
    // reads on EVERY invocation to render a line almost nobody asks for is not worth it. `doctor`'s
    // `cli-build-not-stale` check is the always-on surface; this is the one an operator sees first when
    // a command misbehaves, without having to know `doctor` exists.
    parser = parser.version(cliVersionOutput({ version: input.version, rawArgv, ...(input.manifestGeneratorVersion == null ? {} : { manifestGeneratorVersion: input.manifestGeneratorVersion }) }));
  }

  if (input.completionCommandName !== false) {
    parser = parser.completion(input.completionCommandName ?? 'completion', 'Emit a shell-completion script for this CLI');
  }

  return parser;
}

interface CliVersionOutputInput {
  readonly version: string;
  readonly rawArgv: readonly string[];
  readonly manifestGeneratorVersion?: string;
}

/**
 * The string `--version` prints: the app's version, plus a `STALE BUILD:` line when the running
 * artifact does not match the `@dereekb/*` tree resolved at run time.
 *
 * @param input - The app version, the raw argv, and the optional manifest generator stamp.
 * @returns The version output.
 */
function cliVersionOutput(input: CliVersionOutputInput): string {
  const { version, rawArgv, manifestGeneratorVersion } = input;
  const wantsVersion = rawArgv.includes('--version') || rawArgv.includes('-V');
  let result = version;

  if (wantsVersion) {
    const drift = cliBuildDriftDescription(inspectCliBuildDrift(manifestGeneratorVersion == null ? {} : { manifestGeneratorVersion }));
    result = drift == null ? version : `${version}\n${drift}`;
  }

  return result;
}

/**
 * Convenience helper for app `index.ts` entrypoints — wraps `createCli().parse()` in a try/catch
 * that emits a structured error envelope and exits 1 on uncaught failures.
 *
 * @param input - The same builder configuration accepted by {@link createCli}.
 * @returns Resolves once the parser has finished. Rejects only when `process.exit` is stubbed (e.g. in tests).
 */
export async function runCli(input: CreateCliInput): Promise<void> {
  // built here, not in `createCli`, so the setup hook the parser runs and the teardown hook below
  // share one guard
  const lifecycle = input.lifecycle ?? cliLifecycleRunner({ cliName: input.cliName, setup: input.setup, teardown: input.teardown });

  try {
    await createCli({ ...input, lifecycle }).parse();
  } catch (e) {
    outputError(e);
    // teardown before exiting: `process.exit` here would otherwise skip the `finally` entirely
    await runCliTeardown({ cliName: input.cliName, lifecycle });
    process.exit(CLI_EXIT_CODE_HANDLER);
  }

  // A command that opened a direct-Firestore session leaves a signed-in `Auth` and a live
  // `Firestore` holding the event loop open, so without this the process prints its result and never
  // exits. Runs after the parser has fully settled, so the command's output is already emitted.
  await runCliTeardown({ cliName: input.cliName, lifecycle });
}

interface RunCliTeardownInput {
  readonly cliName: string;
  readonly lifecycle: CliLifecycleRunner;
}

/**
 * Runs the invocation's teardown: the app's hook first, then the CLI's own Firestore teardown.
 *
 * The order is the point. An app's teardown may want to write a final record or flush something
 * through the very session the CLI is about to close, so it runs while that session is still live —
 * the reverse order would hand the hook a dead `Firestore`.
 *
 * @param input - The function inputs.
 * @param input.cliName - The CLI name, used to find the Firebase apps this process opened.
 * @param input.lifecycle - The invocation's lifecycle runner.
 */
async function runCliTeardown(input: RunCliTeardownInput): Promise<void> {
  await input.lifecycle.runTeardown(getCliContext());
  await closeCliFirestoreSessionForExit({ cliName: input.cliName });
}

/**
 * Closes the invocation's direct-Firestore session, if one was opened, swallowing any failure.
 *
 * Two passes, because the context in the slot does not always own the open session. Closing through
 * the context first is what clears its memos, so a context that outlives this call hands out a fresh
 * session rather than a dead one; the sweep then deletes any Firebase app the context never knew
 * about (a session opened on an orphaned context, one whose handshake failed past `initializeApp`, or
 * a caller like the doctor probe that opens its own). Anything missed is a hang, not a leak the OS
 * cleans up at exit — there is no exit.
 *
 * Teardown is best-effort by design: it runs once the command has already produced its output, so a
 * failure here must not change what the caller sees or the exit code they get.
 *
 * @param input - The function inputs.
 * @param input.cliName - The CLI name, used to find the Firebase apps this process opened.
 */
async function closeCliFirestoreSessionForExit(input: Pick<RunCliTeardownInput, 'cliName'>): Promise<void> {
  try {
    await getCliContext()?.closeFirestoreSession?.();
  } catch {
    // nothing actionable — the result is already on stdout
  }

  try {
    await closeAllCliFirebaseApps({ cliName: input.cliName });
  } catch {
    // as above: the command's result is already emitted, and there is nothing left to salvage
  }
}

function commandName(cmd: CommandModule): string {
  const raw = cmd.command;
  let result: string;

  if (typeof raw === 'string') {
    result = raw.split(' ')[0];
  } else if (Array.isArray(raw) && raw.length > 0) {
    result = raw[0].split(' ')[0];
  } else {
    result = '';
  }

  return result;
}
