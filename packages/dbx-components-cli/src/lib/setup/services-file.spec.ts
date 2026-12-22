/**
 * Compares the scaffolded `.env` with the services the scaffolded `.dbx-claude/services.json` declares, read from the
 * definitions this repo's packages ship. It fails when a template starts reading a service's keys without declaring them, or
 * keeps the keys of a service nothing uses.
 */
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type Maybe } from '@dereekb/util';
import { beforeAll, describe, expect, it } from 'vitest';
import { runAddon, type AddonContext } from './addon.js';
import { SETUP_ADDONS } from './addons/index.js';
import { templateArchiveFromDirectory } from './archive.js';
import { type JsonObject } from './json-edit.js';
import { readManifest } from './manifest.js';
import { runModuleScaffold, type SetupContext } from './module.js';
import { SETUP_MODULES } from './modules/index.js';
import { deriveSetupNaming } from './naming.js';
import { buildServicesFile, SERVICES_FILE_PATH, withApiService } from './services-file.js';
import { createShellRunner } from './shell.js';
import { buildSetupTokenTable } from './tokens.js';
import { DEREEKB_PACKAGES, resolveSetupVersions } from './versions.js';

const TEMPLATES_DIR = resolve(__dirname, '../../../templates');
const PACKAGES_DIR = resolve(__dirname, '../../../..');
const NAMING = deriveSetupNaming({ firebaseProjectId: 'gethapierapp', projectName: 'gethapier', codePrefix: 'getHapier', emulatorBasePort: 9300 });
const MARKER_KEYS: ReadonlySet<string> = new Set(['THIS_FILE_IS_COMMITTED_TO_GITHUB', 'PUT_YOUR_REAL_SECRETS_INTO_ENV_SECRET']);

interface ServiceItem {
  readonly key: string;
  readonly surface?: string;
  readonly providedBy?: string;
  readonly required?: string | Readonly<Record<string, string>>;
}

interface ServiceDefinition {
  readonly id: string;
  readonly items: readonly ServiceItem[];
}

interface ServicesConsumer {
  readonly uses: readonly (string | { readonly service: string })[];
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/**
 * The definitions shipped by the packages the setup installs, by service id.
 */
const SHIPPED_SERVICES: ReadonlyMap<string, ServiceDefinition> = new Map(
  DEREEKB_PACKAGES.flatMap((packageName) => {
    const packageDir = join(PACKAGES_DIR, packageName.replace('@dereekb/', ''));
    const packageJson = readJson<{ readonly dbxClaude?: { readonly services?: readonly string[] } }>(join(packageDir, 'package.json'));
    return (packageJson.dbxClaude?.services ?? []).map((id): [string, ServiceDefinition] => [id, readJson<ServiceDefinition>(join(packageDir, 'services', `${id}.json`))]);
  })
);

function declaredServiceIds(servicesJson: JsonObject): readonly string[] {
  const consumers = Object.values(servicesJson['consumers'] as Record<string, ServicesConsumer>);
  return consumers.flatMap((consumer) => consumer.uses.map((use) => (typeof use === 'string' ? use : use.service)));
}

/**
 * The items a deploy env file provides: not the ones an environment.ts holds, nor the ones the platform sets.
 *
 * @param servicesJson - The parsed services file.
 * @returns The env items of every declared service.
 */
function declaredEnvItems(servicesJson: JsonObject): readonly ServiceItem[] {
  return declaredServiceIds(servicesJson)
    .flatMap((id) => SHIPPED_SERVICES.get(id)?.items ?? [])
    .filter((item) => item.surface !== 'environment' && item.providedBy !== 'platform');
}

function isRequiredInProd(item: ServiceItem): boolean {
  const required: Maybe<string> = typeof item.required === 'object' ? (item.required['prod'] ?? item.required['*']) : item.required;
  return required === 'required';
}

function envKeys(envText: string): readonly string[] {
  return envText.split('\n').flatMap((line) => /^([A-Z_][A-Z0-9_]*)=/.exec(line)?.[1] ?? []);
}

describe('services.json of a scaffolded project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dbxc-services-'));
  let servicesJson: JsonObject;
  let keys: readonly string[];

  beforeAll(() => {
    const context: SetupContext = {
      workspaceRoot: dir,
      archive: templateArchiveFromDirectory(TEMPLATES_DIR),
      naming: NAMING,
      tokens: buildSetupTokenTable(NAMING),
      versions: resolveSetupVersions(),
      sourceBranch: 'develop',
      createdAt: '2026-12-22T00:00:00Z',
      dryRun: false,
      shell: createShellRunner(() => undefined),
      log: () => undefined
    };

    for (const id of ['root', 'api', 'integrations'] as const) {
      runModuleScaffold(SETUP_MODULES[id], context);
    }

    const manifest = readManifest(dir);

    if (manifest == null) {
      throw new Error('the integrations module wrote no manifest');
    }

    const addonContext: AddonContext = { ...context, manifest };
    runAddon(SETUP_ADDONS['dbx-claude'], addonContext, {});
    runAddon(SETUP_ADDONS.oidc, addonContext, {});

    servicesJson = readJson<JsonObject>(join(dir, SERVICES_FILE_PATH));
    keys = envKeys(readFileSync(join(dir, '.env'), 'utf8')).filter((key) => !MARKER_KEYS.has(key));
  });

  it('declares only services the installed packages ship', () => {
    const ids = declaredServiceIds(servicesJson);
    expect(ids).toContain('mailgun');
    expect(ids).toContain('oidc-provider');
    expect(ids.filter((id) => !SHIPPED_SERVICES.has(id))).toEqual([]);
  });

  it('points wiredAt at files the scaffold wrote', () => {
    const api = (servicesJson['consumers'] as JsonObject)[NAMING.apiAppName] as { readonly wiredAt: string; readonly uses: readonly (string | { readonly wiredAt: string })[] };
    const paths = [api.wiredAt, ...api.uses.flatMap((use) => (typeof use === 'string' ? [] : use.wiredAt))];
    expect(paths.length).toBeGreaterThan(1);
    expect(paths.filter((path) => !existsSync(join(dir, path)))).toEqual([]);
  });

  it('has no .env key that no declared service reads', () => {
    const readKeys = new Set(declaredEnvItems(servicesJson).map((item) => item.key));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((key) => !readKeys.has(key))).toEqual([]);
  });

  it('has every key a declared service requires in prod in .env', () => {
    const requiredKeys = declaredEnvItems(servicesJson)
      .filter(isRequiredInProd)
      .map((item) => item.key);
    expect(requiredKeys).toContain('OIDC_JWKS_ENCRYPTION_SECRET');
    expect(requiredKeys.filter((key) => !keys.includes(key))).toEqual([]);
  });
});

describe('buildServicesFile', () => {
  it('only declares shipped services, even with every add-on and integration installed', () => {
    const ids = declaredServiceIds(buildServicesFile({ naming: NAMING, fileExists: () => true }));
    expect(ids).toEqual(expect.arrayContaining(['oidc-provider', 'zoho-recruit', 'zoho-crm', 'zoho-sign']));
    expect(ids.filter((id) => !SHIPPED_SERVICES.has(id))).toEqual([]);
  });

  it('leaves out the add-ons and integrations that are not installed', () => {
    const ids = declaredServiceIds(buildServicesFile({ naming: NAMING, fileExists: () => false }));
    expect(ids).toEqual(['mailgun', 'firebase-server-app', 'firebase-platform', 'node-env', 'firebase-web', 'segment-browser']);
  });
});

describe('withApiService', () => {
  const withUses = (uses: readonly unknown[]): JsonObject => ({ version: 1, consumers: { [NAMING.apiAppName]: { type: 'api', uses }, other: { uses: [] } } });

  it('adds the service to the API app and keeps the rest', () => {
    const next = withApiService(withUses(['mailgun']), NAMING, 'oidc-provider');
    expect(next).toEqual(withUses(['mailgun', { service: 'oidc-provider', wiredAt: `${NAMING.apiAppFolder}/src/app/api/oidc/oidc.module.ts` }]));
  });

  it('returns the same object when the service is already declared', () => {
    const asString = withUses(['oidc-provider']);
    const asObject = withUses([{ service: 'oidc-provider', wiredAt: 'elsewhere.ts' }]);
    expect(withApiService(asString, NAMING, 'oidc-provider')).toBe(asString);
    expect(withApiService(asObject, NAMING, 'oidc-provider')).toBe(asObject);
  });

  it('returns the same object when the API app has no entry', () => {
    const withoutApi: JsonObject = { version: 1, consumers: { other: { uses: [] } } };
    const withoutConsumers: JsonObject = { version: 1 };
    expect(withApiService(withoutApi, NAMING, 'oidc-provider')).toBe(withoutApi);
    expect(withApiService(withoutConsumers, NAMING, 'oidc-provider')).toBe(withoutConsumers);
  });
});
