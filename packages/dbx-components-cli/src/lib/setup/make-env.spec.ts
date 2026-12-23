/**
 * Runs the scaffold's `make-env.js`, which writes a deployed API's `.env`, in a throwaway project.
 *
 * The plain key of a random secret holds a dev value: this machine's from `.env.local`, or one committed in `.env`. A
 * staging or prod build takes the secret only from `KEY_STAGING` / `KEY_PROD`, and stops when that is missing.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const PACKAGES_DIR = resolve(__dirname, '../../../..');
const WORKSPACE_ROOT = resolve(PACKAGES_DIR, '..');
const MAKE_ENV_PATH = resolve(__dirname, '../../../templates/root/make-env.js');

interface ServiceDefinition {
  readonly items: readonly { readonly key: string; readonly secret?: boolean; readonly source?: { readonly kind?: string } }[];
}

/**
 * Every secret this repo's packages declare as random. `dbx-claude services generate` writes a dev value for each to `.env.local`.
 */
const GENERATED_SECRET_KEYS: readonly string[] = readdirSync(PACKAGES_DIR)
  .map((name) => join(PACKAGES_DIR, name, 'services'))
  .filter((dir) => existsSync(dir))
  .flatMap((dir) => readdirSync(dir).map((file) => join(dir, file)))
  .filter((path) => path.endsWith('.json'))
  .flatMap((path) => (JSON.parse(readFileSync(path, 'utf8')) as ServiceDefinition).items)
  .filter((item) => item.secret && item.source?.kind === 'generate')
  .map((item) => item.key);

/**
 * `MAILGUN_DOMAIN` is always here: make-env.js asks for it even when `.env` does not list it.
 */
const SHARED_ENV = { MAILGUN_DOMAIN: 'mg.example.com', MAILGUN_API_KEY: 'shared-value' };
const TEMPLATE_KEYS = [...Object.keys(SHARED_ENV), ...GENERATED_SECRET_KEYS];

function secretsEnv(suffix: string, value: string, keys = GENERATED_SECRET_KEYS): Record<string, string> {
  return Object.fromEntries(keys.map((key) => [`${key}${suffix}`, value]));
}

describe('make-env.js', () => {
  let projectRoot: string;

  /**
   * Runs the script with only the given variables, so nothing from the shell or from Nx reaches it.
   *
   * @param specifier - The environment to build for.
   * @param env - The environment variables, as Nx or CI would set them.
   * @returns The exit status, the error output and the generated values.
   */
  function makeEnv(specifier: string, env: Record<string, string>) {
    const { status, stdout, stderr } = spawnSync(process.execPath, ['make-env.js', specifier], { cwd: projectRoot, encoding: 'utf8', env: { NODE_PATH: join(WORKSPACE_ROOT, 'node_modules'), ...env } });
    const values = Object.fromEntries(stdout.split('\n').flatMap((line) => (line.includes('=') ? [line.split('=')] : [])));
    return { status, stderr, values };
  }

  beforeEach(() => {
    projectRoot = mkdtempSync(join(tmpdir(), 'dbx-make-env-'));
    copyFileSync(MAKE_ENV_PATH, join(projectRoot, 'make-env.js'));
    writeFileSync(join(projectRoot, '.env'), TEMPLATE_KEYS.map((key) => `${key}=placeholder\n`).join(''));
  });

  afterEach(() => {
    rmSync(projectRoot, { recursive: true, force: true });
  });

  it('is the same script in this workspace and in the scaffold', () => {
    expect(readFileSync(join(WORKSPACE_ROOT, 'make-env.js'), 'utf8')).toBe(readFileSync(MAKE_ENV_PATH, 'utf8'));
  });

  describe.each(['staging', 'prod'])('%s', (specifier) => {
    const upperSuffix = `_${specifier.toUpperCase()}`;

    it('refuses a random secret that has only its plain key', () => {
      const { status, stderr, values } = makeEnv(specifier, { ...SHARED_ENV, ...secretsEnv('', 'dev-value') });

      expect(GENERATED_SECRET_KEYS).toContain('OIDC_JWKS_ENCRYPTION_SECRET');
      expect(status).toBe(1);
      expect(GENERATED_SECRET_KEYS.filter((key) => !stderr.includes(`"${key}${upperSuffix}"`))).toEqual([]);
      expect(stderr).not.toContain('dev-value');
      expect(values).toEqual({});
    });

    it('refuses a random secret that is only in the committed overlay', () => {
      const [overlayKey, ...otherKeys] = GENERATED_SECRET_KEYS;
      writeFileSync(join(projectRoot, `.env.${specifier}`), `${overlayKey}=committed-value\n`);
      const { status, stderr } = makeEnv(specifier, { ...SHARED_ENV, ...secretsEnv(upperSuffix, 'deploy-value', otherKeys) });

      expect(status).toBe(1);
      expect(stderr).toContain(`"${overlayKey}${upperSuffix}"`);
    });

    it.each([upperSuffix, `_${specifier}`])('deploys the %s value of a random secret, not the plain one', (suffix) => {
      const { status, values } = makeEnv(specifier, { ...SHARED_ENV, ...secretsEnv('', 'dev-value'), ...secretsEnv(suffix, 'deploy-value') });

      expect(status).toBe(0);
      expect(values).toEqual({ ...SHARED_ENV, ...secretsEnv('', 'deploy-value') });
    });

    it('names every missing key in one error', () => {
      const { status, stderr } = makeEnv(specifier, { MAILGUN_DOMAIN: 'mg.example.com', ...secretsEnv('', 'dev-value') });

      expect(status).toBe(1);
      expect(TEMPLATE_KEYS.filter((key) => key !== 'MAILGUN_DOMAIN' && !stderr.includes(`"${key}"`))).toEqual([]);
      expect(stderr).not.toContain(`"MAILGUN_API_KEY${upperSuffix}"`);
    });
  });

  it('takes the plain key of a random secret for an environment that is not deployed', () => {
    const { status, values } = makeEnv('test', { ...SHARED_ENV, ...secretsEnv('', 'dev-value') });

    expect(status).toBe(0);
    expect(values).toEqual({ ...SHARED_ENV, ...secretsEnv('', 'dev-value') });
  });
});
