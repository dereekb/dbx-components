/**
 * Runs the shipped `scripts/zoho/setup-zoho.mjs` against a throwaway project and checks where its env keys land.
 *
 * - The committed `.env.staging` / `.env.prod` overlays never change. The deploy copies `.env.<env>` beside the
 *   generated `.env`, where the Firebase CLI loads it last, so a Zoho key there replaces the CI credential in the
 *   deployed functions.
 * - A per-product `ZOHO_<PRODUCT>_ACCOUNTS_*` key is never active in `.env`: the Zoho reader prefers it over the
 *   shared `ZOHO_ACCOUNTS_*` key (`??`) even while it holds `placeholder`.
 * - Keys are added one at a time, so no key is ever declared twice.
 * - `.dbx-claude/services.json`, when the project has it, gets the selected products.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildSetupManifest, writeManifest } from './manifest.js';
import { deriveSetupNaming } from './naming.js';
import { SERVICES_FILE_PATH } from './services-file.js';
import { DEFAULT_SETUP_CORE_VERSIONS } from './versions.js';

const PACKAGE_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const TEMPLATES_DIR = join(PACKAGE_ROOT, 'templates');
const SETUP_ZOHO_SCRIPT_PATH = join(TEMPLATES_DIR, 'scripts', 'zoho', 'setup-zoho.mjs');
const SCAFFOLD_ENV_TEMPLATE_PATH = join(TEMPLATES_DIR, 'root', '.env');

const NAMING = deriveSetupNaming({ firebaseProjectId: 'demoapp', projectName: 'demo', codePrefix: 'demo', emulatorBasePort: 9100 });
const MANIFEST = buildSetupManifest({ naming: NAMING, versions: DEFAULT_SETUP_CORE_VERSIONS, sourceBranch: 'develop', createdAt: '2026-12-14T00:00:00Z' });
const OVERLAY_CONTENT = '# Public, non-secret values only (KEY=value). This file is committed.\n';
const API_MODULE_CONTENT = ["import { Module } from '@nestjs/common';", '', '@Module({', '  imports: []', '})', 'export class DemoApiModule {}', ''].join('\n');
const SHARED_KEYS = ['ZOHO_ACCOUNTS_URL', 'ZOHO_API_URL', 'ZOHO_ACCOUNTS_REFRESH_TOKEN', 'ZOHO_ACCOUNTS_CLIENT_ID', 'ZOHO_ACCOUNTS_CLIENT_SECRET'];
const ENV_BLOCK_HEADER = '# === Zoho (added by scripts/zoho/setup-zoho.mjs) ===';

function productOverrideKeys(product: string): string[] {
  const prefix = `ZOHO_${product.toUpperCase()}_ACCOUNTS_`;
  return [`${prefix}REFRESH_TOKEN`, `${prefix}CLIENT_ID`, `${prefix}CLIENT_SECRET`];
}

function activeKeys(envText: string): string[] {
  return envText.split(/\r?\n/).flatMap((line) => /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(line)?.[1] ?? []);
}

function commentedOutZohoKeys(envText: string): string[] {
  return envText.split(/\r?\n/).flatMap((line) => /^#\s*(ZOHO_[A-Z0-9_]*)=/.exec(line)?.[1] ?? []);
}

describe('scripts/zoho/setup-zoho.mjs', () => {
  let projectRoot: string;
  let apiDir: string;

  const envPath = () => join(projectRoot, '.env');
  const readEnv = () => readFileSync(envPath(), 'utf8');

  function runSetupZoho(products: string): void {
    execFileSync(process.execPath, [SETUP_ZOHO_SCRIPT_PATH, `--products=${products}`, '--yes'], { cwd: projectRoot, stdio: 'pipe' });
  }

  /**
   * The README's re-run step: the script refuses to overwrite the files it generated.
   */
  function resetGenerated(): void {
    rmSync(join(apiDir, 'zoho'), { recursive: true, force: true });
  }

  beforeEach(() => {
    projectRoot = mkdtempSync(join(tmpdir(), 'dbx-setup-zoho-'));
    writeManifest(projectRoot, MANIFEST);

    apiDir = join(projectRoot, 'apps', MANIFEST.apps.api, 'src', 'app', 'api');
    mkdirSync(apiDir, { recursive: true });
    writeFileSync(join(apiDir, 'api.module.ts'), API_MODULE_CONTENT);

    writeFileSync(envPath(), readFileSync(SCAFFOLD_ENV_TEMPLATE_PATH, 'utf8'));
    writeFileSync(join(projectRoot, '.env.prod'), OVERLAY_CONTENT);
    writeFileSync(join(projectRoot, '.env.staging'), OVERLAY_CONTENT);
  });

  afterEach(() => {
    rmSync(projectRoot, { recursive: true, force: true });
  });

  it('never writes the committed .env.staging / .env.prod overlays', () => {
    runSetupZoho('recruit,crm,sign');

    expect(readFileSync(join(projectRoot, '.env.prod'), 'utf8')).toBe(OVERLAY_CONTENT);
    expect(readFileSync(join(projectRoot, '.env.staging'), 'utf8')).toBe(OVERLAY_CONTENT);
  });

  it('adds the per-product overrides to a scaffolded .env commented out', () => {
    const original = readEnv();
    runSetupZoho('crm');
    const env = readEnv();
    const keys = activeKeys(env);

    expect(env.startsWith(original)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((key) => key.startsWith('ZOHO_CRM_ACCOUNTS_'))).toEqual([]);
    expect(commentedOutZohoKeys(env)).toEqual(productOverrideKeys('crm'));
  });

  it('adds the shared keys active to an .env without Zoho keys', () => {
    writeFileSync(envPath(), 'CLIENT_APP_URL=http://localhost:9910\n');
    runSetupZoho('sign');
    const env = readEnv();
    const keys = activeKeys(env);

    for (const key of [...SHARED_KEYS, 'ZOHO_SIGN_WEBHOOK_SECRET_TOKEN']) {
      expect(keys.filter((x) => x === key)).toEqual([key]);
    }

    expect(commentedOutZohoKeys(env)).toEqual(productOverrideKeys('sign'));

    const keyLines = env.split(/\r?\n/).filter((line) => line.trim().length > 0 && !line.trim().startsWith('#'));
    keyLines.forEach((line) => expect(line).toMatch(/^[A-Z_][A-Z0-9_]*=\S/));
  });

  it('adds only the missing keys when re-run with another product', () => {
    runSetupZoho('crm');
    resetGenerated();
    runSetupZoho('crm,recruit');
    const env = readEnv();

    expect(commentedOutZohoKeys(env)).toEqual([...productOverrideKeys('crm'), ...productOverrideKeys('recruit')]);
    expect(env.split(/\r?\n/).filter((line) => line === ENV_BLOCK_HEADER)).toHaveLength(1);
  });

  it('finishes and still adds the shared keys when the project has no api.module.ts', () => {
    rmSync(join(apiDir, 'api.module.ts'));
    runSetupZoho('recruit');

    expect(activeKeys(readEnv())).toEqual(expect.arrayContaining(SHARED_KEYS));
    expect(existsSync(join(projectRoot, SERVICES_FILE_PATH))).toBe(false);
  });

  it('declares each selected product once in services.json and keeps the other entries', () => {
    const servicesPath = join(projectRoot, SERVICES_FILE_PATH);
    const wiredAt = `apps/${MANIFEST.apps.api}/src/app/api/zoho/zoho.module.ts`;
    const servicesFile = (uses: readonly unknown[]) => ({ version: 1, consumers: { [MANIFEST.apps.api]: { type: 'api', uses }, [MANIFEST.apps.angular]: { type: 'app', uses: ['firebase-web'] } } });
    const readServices = () => JSON.parse(readFileSync(servicesPath, 'utf8')) as unknown;
    mkdirSync(dirname(servicesPath), { recursive: true });
    writeFileSync(servicesPath, JSON.stringify(servicesFile(['mailgun'])));

    runSetupZoho('crm');
    expect(readServices()).toEqual(servicesFile(['mailgun', { service: 'zoho-crm', wiredAt }]));

    resetGenerated();
    runSetupZoho('crm,sign');
    expect(readServices()).toEqual(servicesFile(['mailgun', { service: 'zoho-crm', wiredAt }, { service: 'zoho-sign', wiredAt }]));
  });

  it('changes nothing when every key is already declared', () => {
    runSetupZoho('crm');
    const snapshot = readEnv();
    resetGenerated();
    runSetupZoho('crm');

    expect(readEnv()).toBe(snapshot);
  });
});
