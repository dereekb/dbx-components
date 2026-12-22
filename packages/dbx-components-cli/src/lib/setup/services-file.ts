/**
 * `.dbx-claude/services.json`: the services each app of the project uses. `dbx-claude services status` checks the env files
 * against it and names the missing values that stop an app, so a project is only asked for the values of services listed here.
 *
 * The `dbx-claude` add-on writes the file once. From then on the project owns it, and an add-on installed later only adds its
 * own service. Each id names a definition an installed `@dereekb/*` package ships as `services/<id>.json`.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type Maybe } from '@dereekb/util';
import { type AddonContext, type AddonFileEditResult } from './addon.js';
import { type JsonObject } from './json-edit.js';
import { type SetupNaming } from './naming.js';

/**
 * The services file, relative to the project root.
 */
export const SERVICES_FILE_PATH = '.dbx-claude/services.json';

/**
 * A service the scaffold, an add-on or an integration script wires into the API app. Paths are relative to the API folder.
 */
interface ApiServiceUse {
  readonly service: string;
  /**
   * The file that wires the service.
   */
  readonly wiredAt?: Maybe<string>;
  /**
   * The file that exists once the service is installed. Absent for a service every project has.
   */
  readonly installedBy?: Maybe<string>;
}

const OIDC_MODULE_PATH = 'src/app/api/oidc/oidc.module.ts';
const ZOHO_MODULE_PATH = 'src/app/api/zoho/zoho.module.ts';

/**
 * Every service the API app can have, in the order the file lists them.
 */
const API_SERVICE_USES: readonly ApiServiceUse[] = [
  { service: 'mailgun', wiredAt: 'src/app/common/firebase/auth.module.ts' },
  { service: 'firebase-server-app', wiredAt: 'src/main.ts' },
  { service: 'firebase-platform' },
  { service: 'node-env' },
  { service: 'oidc-provider', wiredAt: OIDC_MODULE_PATH, installedBy: OIDC_MODULE_PATH },
  { service: 'zoho-recruit', wiredAt: ZOHO_MODULE_PATH, installedBy: 'src/app/api/zoho/zoho.recruit.service.ts' },
  { service: 'zoho-crm', wiredAt: ZOHO_MODULE_PATH, installedBy: 'src/app/api/zoho/zoho.crm.service.ts' },
  { service: 'zoho-sign', wiredAt: ZOHO_MODULE_PATH, installedBy: 'src/app/api/zoho/zoho.sign.service.ts' }
];

/**
 * Converts a use to its `uses` entry: a bare id, or an object when it says where the service is wired.
 *
 * @param use - The service use.
 * @param apiAppFolder - The API app's folder, relative to the project root.
 * @returns The `uses` entry.
 */
function toUsesEntry(use: ApiServiceUse, apiAppFolder: string): string | JsonObject {
  return use.wiredAt == null ? use.service : { service: use.service, wiredAt: `${apiAppFolder}/${use.wiredAt}` };
}

/**
 * Inputs for {@link buildServicesFile}.
 */
export interface BuildServicesFileInput {
  readonly naming: SetupNaming;
  /**
   * Whether a file exists, given its path relative to the project root.
   */
  readonly fileExists: (path: string) => boolean;
}

/**
 * Builds the services file of a scaffolded project: what the base templates wire, plus every add-on and integration already
 * installed.
 *
 * @param input - The project naming and the file lookup.
 * @returns The file content.
 */
export function buildServicesFile(input: BuildServicesFileInput): JsonObject {
  const { naming, fileExists } = input;
  const { apiAppFolder, angularAppFolder } = naming;
  const installed = API_SERVICE_USES.filter((use) => use.installedBy == null || fileExists(`${apiAppFolder}/${use.installedBy}`));

  return {
    version: 1,
    summary: 'The services each app uses. `dbx-claude services status` checks the env files against this list: add a service here when an app starts using it.',
    environments: ['dev', 'test', 'staging', 'prod'],
    consumers: {
      [naming.apiAppName]: {
        type: 'api',
        root: apiAppFolder,
        wiredAt: `${apiAppFolder}/src/app/app.module.ts`,
        uses: installed.map((use) => toUsesEntry(use, apiAppFolder)),
        // The API has no base.ts, which the default layout expects for dev.
        layout: { environment: { files: { dev: ['environment.ts'], test: ['environment.ts'], staging: ['environment.staging.ts'], prod: ['environment.prod.ts'] } } }
      },
      [naming.angularAppName]: {
        type: 'app',
        root: angularAppFolder,
        wiredAt: `${angularAppFolder}/src/root.app.config.ts`,
        uses: ['firebase-web', 'segment-browser']
      }
    }
  };
}

/**
 * Adds a service to the API app's `uses`. Returns the same object when the service is already there, or when the file has no
 * entry for the API app.
 *
 * @param servicesJson - The parsed services file.
 * @param naming - The project naming.
 * @param service - The service id, one of the ids this file knows how to wire.
 * @returns The updated file content.
 */
export function withApiService(servicesJson: JsonObject, naming: SetupNaming, service: string): JsonObject {
  const consumers = servicesJson['consumers'] as Maybe<JsonObject>;
  const api = consumers?.[naming.apiAppName] as Maybe<JsonObject>;
  const uses = api?.['uses'];
  const use = API_SERVICE_USES.find((candidate) => candidate.service === service);
  let result = servicesJson;

  if (use != null && Array.isArray(uses) && !uses.some((entry: unknown) => entry === service || (entry as Maybe<JsonObject>)?.['service'] === service)) {
    result = { ...servicesJson, consumers: { ...consumers, [naming.apiAppName]: { ...api, uses: [...uses, toUsesEntry(use, naming.apiAppFolder)] } } };
  }

  return result;
}

function writeServicesFile(path: string, servicesJson: JsonObject): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(servicesJson, null, 2)}\n`);
}

/**
 * Writes the services file when the project has none. An existing file is left as it is.
 *
 * @param context - The add-on context.
 * @returns The file-edit result.
 */
export function createServicesFile(context: AddonContext): AddonFileEditResult {
  const { workspaceRoot, naming, dryRun } = context;
  const path = join(workspaceRoot, SERVICES_FILE_PATH);
  const exists = existsSync(path);

  if (!exists && !dryRun) {
    writeServicesFile(path, buildServicesFile({ naming, fileExists: (relativePath) => existsSync(join(workspaceRoot, relativePath)) }));
  }

  return { path, status: exists ? 'unchanged' : 'created' };
}

/**
 * Adds a service an add-on just wired into the API app to the services file. A project without the file gets no result: it has
 * no dbx-claude add-on, and installing that later picks the service up.
 *
 * @param context - The add-on context.
 * @param service - The service id.
 * @returns The file-edit result, or `undefined` when there is no services file.
 */
export function declareApiService(context: AddonContext, service: string): Maybe<AddonFileEditResult> {
  const { workspaceRoot, naming, dryRun } = context;
  const path = join(workspaceRoot, SERVICES_FILE_PATH);
  let result: Maybe<AddonFileEditResult>;

  if (existsSync(path)) {
    const current = JSON.parse(readFileSync(path, 'utf8')) as JsonObject;
    const next = withApiService(current, naming, service);
    const changed = next !== current;

    if (changed && !dryRun) {
      writeServicesFile(path, next);
    }

    result = { path, status: changed ? 'edited' : 'unchanged' };
  }

  return result;
}
