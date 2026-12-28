import { buildManifestCommands, buildNotificationModelCommands, runCli } from '@dereekb/dbx-cli';
import demoCliPackageJson from '../package.json';
import { DEMO_CLI_ACTION_COMMANDS } from './lib/actions';
import { DEMO_DOCTOR_CHECKS } from './lib/doctor.checks';
import { DEFAULT_DEMO_CLI_ENVS } from './lib/env.defaults';
import { DEMO_CLI_EXTERNAL_CONNECTION_DATA_CONFIG } from './lib/external.connection';
import { demoCliFirestore } from './lib/firestore';
import { DEMO_CLI_API_MANIFEST, DEMO_CLI_ENUM_MANIFEST, DEMO_CLI_MODEL_MANIFEST } from './lib/manifest/api.manifest.generated';
import { DEMO_CLI_FIRESTORE_QUERY_MANIFEST, DEMO_CLI_FIRESTORE_QUERY_MANIFEST_STAMP } from './lib/manifest/query.manifest.generated';
import { DEMO_CLI_NOTIFICATION_CONFIG } from './lib/notification';

void runCli({
  cliName: 'demo-cli',
  // `--version` / `-V`, and the build stamp recorded datasets are tagged with — bundled at build time
  version: demoCliPackageJson.version,
  doctorChecks: DEMO_DOCTOR_CHECKS,
  defaultEnvs: DEFAULT_DEMO_CLI_ENVS,
  modelManifest: DEMO_CLI_MODEL_MANIFEST,
  // the auth-free `enum-info [name..]` command, and the value tables `model-info <model>` appends — decodes
  // the raw values enum-typed fields store (e.g. a StorageFile's `ps: 2`). With modelManifest it also wires the
  // auth-free `info [query..]` command: search models, fields and enums, or look them up with `--model` / `--enum`
  enumManifest: DEMO_CLI_ENUM_MANIFEST,
  // one hook wires `firestore-get` / `firestore-query` for EVERY registered demo model — the same
  // collections object the Angular app builds, read through the same security rules
  firestore: demoCliFirestore.binding,
  firestoreQueryManifest: DEMO_CLI_FIRESTORE_QUERY_MANIFEST,
  // records every firestore-query / action dataset under ~/.demo-cli/cache and wires the auth-free
  // `cache` group plus the `--cache` / `--refresh` flags. Recording is automatic; READING a recorded
  // build back is opt-in per run, so a plain command never returns data that is not live.
  dataCache: true,
  // `external-token <providerType>`: mints a short-lived access token for one of the signed-in admin's
  // exportable connections (demo-api opts `zoho_admin` in) so zoho-cli can run without its own login —
  // `zoho-cli auth token-source set "demo-cli external-token zoho_admin --env external-token"`. Needs the
  // dedicated `external-token` env, whose grant is the only one carrying the `token.external` scope. The
  // `microsoft` connection also needs a scope ceiling, so msgraph-cli mints through the `msgraph-read`
  // / `msgraph-admin` envs: `msgraph-cli auth token-source set "demo-cli external-token microsoft --env msgraph-read"`.
  externalConnectionToken: true,
  // the `connection-data` group (list / get / set / unset / import, on the everyday login) and the
  // connection defaults `external-token` hands out: with an adapter for a provider, the mint requests
  // `?include=data` and unpacks the caller's stored data into the bundle's `settings`. Only `microsoft` has one,
  // so msgraph-cli receives the admin's stored mail signatures as defaults below its own config and flags
  externalConnectionData: DEMO_CLI_EXTERNAL_CONNECTION_DATA_CONFIG,
  // the `editor-tab` group (read / select / show): an agent looks into the editor pages that the signed-in person has
  // open, through demo-api. The page has to be signed in as the same person, with its switch turned on
  editorTab: true,
  // the generator version the committed manifests were emitted by, so `doctor`'s `cli-build-not-stale`
  // check can also catch manifests left behind by a `@dereekb/*` bump that skipped regeneration
  manifestGeneratorVersion: DEMO_CLI_FIRESTORE_QUERY_MANIFEST_STAMP.generatorVersion,
  // the auth-free `notification types` / `notification task-types` catalog group
  notification: DEMO_CLI_NOTIFICATION_CONFIG,
  // `modelCommands` adds the `model notificationUser settings` and `model notification tasks` / `task` leaves
  apiCommands: buildManifestCommands(DEMO_CLI_API_MANIFEST, { modelManifest: DEMO_CLI_MODEL_MANIFEST, modelCommands: buildNotificationModelCommands(DEMO_CLI_NOTIFICATION_CONFIG) }),
  actionCommands: DEMO_CLI_ACTION_COMMANDS
});
