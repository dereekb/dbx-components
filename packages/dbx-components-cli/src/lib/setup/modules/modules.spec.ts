import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { templateArchiveFromDirectory } from '../archive.js';
import { deriveSetupNaming } from '../naming.js';
import { buildSetupTokenTable } from '../tokens.js';
import { resolveSetupVersions } from '../versions.js';
import { createShellRunner } from '../shell.js';
import { moduleExpectedFiles, runModuleScaffold, type SetupContext } from '../module.js';
import { SCAFFOLDING_MODULE_IDS, SETUP_MODULES } from './index.js';
import { validateExpectedFiles, validationHasMissing } from '../validate.js';

const TEMPLATES_DIR = resolve(__dirname, '../../../../templates');
const NODE_MODULES_DIR = resolve(__dirname, '../../../../../../node_modules');

interface ScaffoldedTarget {
  readonly executor?: string;
  readonly options?: Record<string, unknown>;
}

interface ScaffoldedProject {
  readonly name: string;
  readonly targets: Record<string, ScaffoldedTarget>;
}

/**
 * Whether an installed package really ships an executor, read from its `executors.json` / `builders.json`.
 *
 * @param executor - The `<package>:<executor>` reference.
 * @returns True when the package declares that executor.
 */
function isShippedExecutor(executor: string): boolean {
  const [packageName, executorName] = executor.split(':');
  const packageDir = join(NODE_MODULES_DIR, packageName);
  const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const packageJson = readJson(join(packageDir, 'package.json'));
  return [packageJson['executors'], packageJson['builders']]
    .filter((path): path is string => typeof path === 'string')
    .some((path) => {
      const manifest = readJson(join(packageDir, path));
      return executorName in { ...(manifest['executors'] as object), ...(manifest['builders'] as object) };
    });
}

function makeContext(workspaceRoot: string): SetupContext {
  const naming = deriveSetupNaming({ firebaseProjectId: 'gethapierapp', projectName: 'gethapier', codePrefix: 'getHapier', emulatorBasePort: 9300 });
  return {
    workspaceRoot,
    archive: templateArchiveFromDirectory(TEMPLATES_DIR),
    naming,
    tokens: buildSetupTokenTable(naming),
    versions: resolveSetupVersions(),
    sourceBranch: 'develop',
    createdAt: '2026-06-13T00:00:00Z',
    dryRun: false,
    shell: createShellRunner(() => undefined),
    log: () => undefined
  };
}

describe('module scaffold → validate round-trip', () => {
  for (const id of SCAFFOLDING_MODULE_IDS) {
    it(`scaffolds ${id} so validate reports zero missing`, () => {
      const dir = mkdtempSync(join(tmpdir(), `dbxc-mod-${id}-`));
      const context = makeContext(dir);
      const module = SETUP_MODULES[id];
      runModuleScaffold(module, context);
      const result = validateExpectedFiles({ moduleId: id, expectedFiles: moduleExpectedFiles(module, context), validationRoot: dir });
      expect(result.missing).toEqual([]);
      expect(result.present.length).toBeGreaterThan(0);
    });
  }

  it('writes the firebase components barrel + test-setup with substituted names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dbxc-mod-fc-'));
    const context = makeContext(dir);
    runModuleScaffold(SETUP_MODULES['firebase-components'], context);
    expect(readFileSync(join(dir, 'components/gethapier-firebase/src/index.ts'), 'utf8')).toBe("export * from './lib'\n");
    expect(readFileSync(join(dir, 'components/gethapier-firebase/src/test-setup.ts'), 'utf8')).toBe("import '@dereekb/vitest/setup-firebase'\n");
    expect(readFileSync(join(dir, 'components/gethapier-firebase/project.json'), 'utf8')).toContain('gethapier-firebase');
  });

  it('writes the manifest via root + integrations, with no per-project .env files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dbxc-mod-root-'));
    const context = makeContext(dir);
    runModuleScaffold(SETUP_MODULES.root, context);
    runModuleScaffold(SETUP_MODULES.integrations, context);

    expect(existsSync(join(dir, 'apps/gethapier-api/.env'))).toBe(false);
    expect(existsSync(join(dir, 'apps/gethapier-e2e/.env'))).toBe(false);
    expect(existsSync(join(dir, 'components/gethapier-components/.env'))).toBe(false);
    expect(existsSync(join(dir, 'components/gethapier-firebase/.env'))).toBe(false);

    // The Firebase CLI parses .env.<specifier> strictly at deploy: every line must be blank, a comment, or KEY=value.
    for (const specifierEnvFile of ['.env.prod', '.env.staging']) {
      const invalidLines = readFileSync(join(dir, specifierEnvFile), 'utf8')
        .split('\n')
        .filter((line) => line.trim() !== '' && !line.startsWith('#') && !/^[A-Z_][A-Z0-9_]*=/.test(line));
      expect(invalidLines).toEqual([]);
    }

    expect(existsSync(join(dir, 'test-gethapier-api.sh'))).toBe(true);
    expect(existsSync(join(dir, 'dbx.setup.json'))).toBe(true);
    expect(readFileSync(join(dir, '.firebaserc'), 'utf8')).toContain('gethapierapp-staging');
  });

  it('writes only the env keys the scaffolded modules read', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dbxc-mod-env-'));
    runModuleScaffold(SETUP_MODULES.root, makeContext(dir));

    const keyLines = (file: string) =>
      readFileSync(join(dir, file), 'utf8')
        .split('\n')
        .filter((line) => line !== '' && !line.startsWith('#'));
    const env = keyLines('.env');
    expect(env.map((line) => line.split('=')[0])).toEqual(['THIS_FILE_IS_COMMITTED_TO_GITHUB', 'PUT_YOUR_REAL_SECRETS_INTO_ENV_SECRET', 'CLIENT_APP_URL', 'MAILGUN_DOMAIN', 'MAILGUN_API_KEY', 'MAILGUN_SENDER_NAME', 'MAILGUN_SENDER_EMAIL']);
    expect(env).toContain('CLIENT_APP_URL=http://localhost:9310');
    expect(keyLines('.env.local')).toEqual(['MAILGUN_SANDBOX_API_KEY=placeholder', 'MAILGUN_SANDBOX_DOMAIN=placeholder']);
  });

  it('keeps edited env files when root is scaffolded again', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dbxc-mod-env-again-'));
    const context = makeContext(dir);
    const envPaths = ['.env', '.env.local', '.env.prod', '.env.staging'].map((file) => join(dir, file));
    runModuleScaffold(SETUP_MODULES.root, context);
    envPaths.forEach((path) => writeFileSync(path, 'ADDED_LATER=value\n'));

    const results = runModuleScaffold(SETUP_MODULES.root, context);
    const kept = results.filter((result) => result.kept).map((result) => result.destPath);
    expect([...kept].sort((a, b) => a.localeCompare(b))).toEqual([...envPaths].sort((a, b) => a.localeCompare(b)));
    envPaths.forEach((path) => expect(readFileSync(path, 'utf8')).toBe('ADDED_LATER=value\n'));
  });

  describe('project.json targets', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dbxc-mod-projects-'));
    const context = makeContext(dir);
    const { naming } = context;
    const readProject = (folder: string) => JSON.parse(readFileSync(join(dir, folder, 'project.json'), 'utf8')) as ScaffoldedProject;
    const projectFolders = [naming.angularAppFolder, naming.apiAppFolder, naming.angularComponentsFolder, naming.firebaseComponentsFolder];

    beforeAll(() => {
      for (const id of ['app', 'api', 'app-components', 'firebase-components', 'root'] as const) {
        runModuleScaffold(SETUP_MODULES[id], context);
      }
    });

    it('only uses executors the installed packages ship', () => {
      const executors = ['', ...projectFolders].flatMap((folder) => Object.values(readProject(folder).targets).map((target) => target.executor)).filter((executor) => executor != null);
      expect(executors.length).toBeGreaterThan(0);
      expect(executors.filter((executor) => !isShippedExecutor(executor))).toEqual([]);
    });

    it('leaves lint to the inferred target, with a cache location per project', () => {
      for (const folder of projectFolders) {
        const project = readProject(folder);
        expect(project.targets['lint']).toEqual({ options: { 'cache-location': `.cache/eslint/${project.name}` } });
      }
    });

    it('passes only a command to lint-fix-all, because Nx forwards every other option to the command', () => {
      expect(Object.keys(readProject('').targets['lint-fix-all'].options ?? {})).toEqual(['command']);
    });
  });

  it('reports missing files when nothing has been scaffolded', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dbxc-mod-empty-'));
    const context = makeContext(dir);
    const results = SCAFFOLDING_MODULE_IDS.map((id) => validateExpectedFiles({ moduleId: id, expectedFiles: moduleExpectedFiles(SETUP_MODULES[id], context), validationRoot: dir }));
    expect(validationHasMissing(results)).toBe(true);
  });
});
