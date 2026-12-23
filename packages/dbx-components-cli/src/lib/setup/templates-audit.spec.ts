/**
 * Holds the shipped scaffold templates to the same workspace-convention audit
 * the downstream projects run.
 *
 * This is the mechanism that keeps convention consistent across projects. The
 * convention does not live in a document that each project is expected to
 * mirror — it lives in `dbx_workspace_validate`, and the template is just
 * another subject of the check. Without this spec the template is the one
 * workspace nobody audits, so a defect in it is silently inherited by every
 * project scaffolded afterwards.
 *
 * That is not hypothetical. The app template shipped
 * `ci-deploy-prod → build-base:prod` against a target declaring `production`,
 * and `ci-deploy-staging → build-base:staging` with no `staging`
 * configuration at all, for the entire life of the scaffold. Nx substitutes
 * `defaultConfiguration` for an unknown configuration name without a warning,
 * so both "worked" — hellosubs, advisorey, and joinfoodflip each inherited the
 * bug and patched a different subset of it.
 */

import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lowercaseFirstLetter } from '@dereekb/util';
// Imported by relative path rather than through `@dereekb/dbx-cli/validate`, so only the
// clusters under test load instead of the whole validate barrel.
import { generateFirestoreIndexesJson } from '../../../../dbx-cli/firestore-indexes/src/firestore-indexes-generate.js';
import { toModelFirebaseIndexEntryInfo } from '../../../../dbx-cli/firestore-indexes/src/model-firebase-index-runtime.js';
import { type ModelFirebaseIndexManifest } from '../../../../dbx-cli/firestore-indexes/src/model-firebase-index-schema.js';
import { inspectAppAssets, validateAppAssets } from '../../../../dbx-cli/validate/src/lib/dbx-asset-validate-app/index.js';
import { validateAppModelApi } from '../../../../dbx-cli/validate/src/lib/model-api-validate-app/index.js';
import { inspectFolder as inspectModelFolder, validateModelFolders } from '../../../../dbx-cli/validate/src/lib/model-validate-folder/index.js';
import { inspectFolder as inspectSystemFolder, validateSystemFolders } from '../../../../dbx-cli/validate/src/lib/system-m-validate-folder/index.js';
import { inspectWorkspace, validateWorkspace, type ValidationResult } from '../../../../dbx-cli/validate/src/lib/workspace-validate/index.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { templateArchiveFromDirectory } from './archive.js';
import { deriveSetupNaming } from './naming.js';
import { applyScaffoldPlan, archiveScaffoldEntry, buildScaffoldPlan } from './scaffold.js';
import { buildSetupTokenTable } from './tokens.js';

const PACKAGE_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const TEMPLATES_DIR = join(PACKAGE_ROOT, 'templates');
const FRAMEWORK_INDEX_MANIFEST = join(PACKAGE_ROOT, '..', 'dbx-cli', 'generated', 'dereekb-firebase.model-firebase-index.mcp.generated.json');

/**
 * Template subtrees materialized into the fixture workspace, paired with the
 * naming field that supplies their destination folder.
 */
const SCAFFOLDED_SUBTREES: readonly { readonly subtree: string; readonly destKey: 'angularAppFolder' | 'apiAppFolder' }[] = [
  { subtree: 'apps/app', destKey: 'angularAppFolder' },
  { subtree: 'apps/api', destKey: 'apiAppFolder' }
];

describe('scaffold templates — workspace convention audit', () => {
  let workspaceRoot: string;
  let result: ValidationResult;
  let inspection: Awaited<ReturnType<typeof inspectWorkspace>>;

  beforeAll(async () => {
    workspaceRoot = mkdtempSync(join(tmpdir(), 'dbx-templates-audit-'));
    const naming = deriveSetupNaming({ firebaseProjectId: 'demoapp', projectName: 'demo', codePrefix: 'demo', emulatorBasePort: 9100 });
    const tokens = buildSetupTokenTable(naming);
    const archive = templateArchiveFromDirectory(TEMPLATES_DIR);

    for (const { subtree, destKey } of SCAFFOLDED_SUBTREES) {
      applyScaffoldPlan({ archive, plan: buildScaffoldPlan({ archive, subtree, destRoot: join(workspaceRoot, naming[destKey]), tokens }) });
    }
    // The root project, firebase.json and the CircleCI config come from the `root` module
    // rather than a subtree, so they are named explicitly. firebase.json in particular has to
    // land, or the `hosting:<target>` rule silently checks nothing. The CircleCI config has to
    // land for a job that runs a missing target to be reported.
    applyScaffoldPlan({
      archive,
      plan: [
        archiveScaffoldEntry({ archivePath: 'project.template.json', destPath: join(workspaceRoot, 'project.json'), tokens }),
        archiveScaffoldEntry({ archivePath: 'firebase.json', destPath: join(workspaceRoot, 'firebase.json'), tokens }),
        archiveScaffoldEntry({ archivePath: '.circleci/config.yml', destPath: join(workspaceRoot, '.circleci', 'config.yml'), tokens })
      ]
    });
    writeFileSync(join(workspaceRoot, 'nx.json'), JSON.stringify({ workspaceLayout: { appsDir: 'apps', libsDir: 'components' } }, null, 2));

    inspection = await inspectWorkspace({ workspaceRoot });
    result = validateWorkspace({ inspection });
  });

  afterAll(() => {
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it('materializes the app, api, and root projects with firebase.json', () => {
    // Asserted by name rather than by count: a silently-unwritten root or
    // firebase.json would make the hosting-target rule pass vacuously.
    expect([...inspection.projects].map((project) => project.name).sort()).toEqual(['demo', 'demo-api', 'workspace']);
    expect(inspection.firebase).toMatchObject({ present: true, hostingTargets: ['staging', 'prod'] });
    expect(result.referencesChecked).toBeGreaterThan(0);
  });

  it('has no error-severity convention violations', () => {
    const errors = result.violations.filter((violation) => violation.severity === 'error');
    expect(errors.map((violation) => `${violation.code} — ${violation.message}`)).toEqual([]);
  });

  it('has no warning-severity convention violations', () => {
    const warnings = result.violations.filter((violation) => violation.severity === 'warning');
    expect(warnings.map((violation) => `${violation.code} — ${violation.message}`)).toEqual([]);
  });

  it('gives every deploy lane a build configuration that exists', () => {
    // The specific regression the audit exists to prevent.
    expect(result.violations.filter((violation) => violation.code === 'WORKSPACE_TARGET_REF_CONFIGURATION_MISSING')).toEqual([]);
  });

  it('gives every deploy lane an environment selection', () => {
    expect(result.violations.filter((violation) => violation.code === 'WORKSPACE_DEPLOY_LANE_NO_ENVIRONMENT_SELECTION')).toEqual([]);
  });
});

describe('api project template continuous targets', () => {
  // Nx refuses to load a project whose continuous target is also cached, and the scaffolded
  // nx.json carries a cached `@nx/esbuild:esbuild` target default (written by Nx's node
  // application generator), so a continuous esbuild target must opt out explicitly.
  it('marks every continuous target that is not a run-commands target as uncached', () => {
    const project = JSON.parse(readFileSync(join(TEMPLATES_DIR, 'apps', 'api', 'project.template.json'), 'utf-8')) as { targets: Record<string, { executor?: string; continuous?: boolean; cache?: boolean }> };
    const cachedContinuous = Object.entries(project.targets)
      .filter(([, target]) => target.continuous === true && target.executor !== 'nx:run-commands' && target.cache !== false)
      .map(([name]) => name);
    expect(cachedContinuous).toEqual([]);
  });
});

describe('api project template build targets', () => {
  // firebase-admin 14 has no default export, so main.ts's default import throws on load in a CommonJS bundle.
  // The build still passes, and no spec loads the bundle.
  it('builds ESM, with build-watch mirroring build-base', () => {
    const { targets } = JSON.parse(readFileSync(join(TEMPLATES_DIR, 'apps', 'api', 'project.template.json'), 'utf-8')) as { targets: Record<string, { options: Record<string, unknown> }> };
    expect(targets['build-base'].options['format']).toEqual(['esm']);
    expect(targets['build-watch'].options).toEqual({ ...targets['build-base'].options, watch: true });
  });
});

describe('firestore indexes template', () => {
  // The emulators do not enforce indexes, so a missing one only shows up as a failed query in a deployed project.
  it('ships the indexes the registered framework models need', () => {
    const service = readFileSync(join(TEMPLATES_DIR, 'components', 'firebase', 'src', 'lib', 'model', 'service.ts'), 'utf-8');
    const registered = new Set([...service.matchAll(/^ {2}(\w+): \w+FirebaseModelServiceFactory\b/gm)].map((x) => x[1]));
    const manifest = JSON.parse(readFileSync(FRAMEWORK_INDEX_MANIFEST, 'utf-8')) as ModelFirebaseIndexManifest;
    const entries = manifest.entries.filter((entry) => registered.has(lowercaseFirstLetter(entry.model))).map(toModelFirebaseIndexEntryInfo);

    expect(registered).toContain('notification');
    expect(JSON.parse(readFileSync(join(TEMPLATES_DIR, 'firestore.indexes.json'), 'utf-8'))).toEqual(generateFirestoreIndexesJson({ entries }).json);
  });
});

describe('api main template', () => {
  // Any signed-in user can call `dev`, so a hard-coded `enabled: true` would ship that to every scaffolded app.
  it('enables the dev function outside production only', () => {
    const main = readFileSync(join(TEMPLATES_DIR, 'apps', 'api', 'src', 'main.ts'), 'utf-8');
    expect(main).toMatch(/firebaseServerDevFunctions\(\{[^}]*\benabled: !environment\.production,/);
  });
});

describe('api crud functions template', () => {
  const FUNCTION_DIR = join(TEMPLATES_DIR, 'apps', 'api', 'src', 'app', 'function');
  const MODEL_HANDLER_EXPORT = /^export const (\w+): APP_CODE_PREFIX(?:Create|Read|Update|Delete|Query|Invoke)ModelFunction</gm;

  // A handler that is exported but never added to a map still compiles, so nothing else would notice it.
  it('wires every model handler the template ships', () => {
    const crudFunctions = readFileSync(join(FUNCTION_DIR, 'model', 'crud.functions.ts'), 'utf-8');
    const handlers = readdirSync(FUNCTION_DIR, { recursive: true, encoding: 'utf-8' })
      .filter((path) => path.endsWith('.ts') && !path.endsWith('.spec.ts'))
      .flatMap((path) => [...readFileSync(join(FUNCTION_DIR, path), 'utf-8').matchAll(MODEL_HANDLER_EXPORT)].map((x) => x[1]));

    expect(handlers).toContain('notificationUserUpdate');
    expect(handlers.filter((name) => !new RegExp(String.raw`: ${name}\b`).test(crudFunctions))).toEqual([]);
  });
});

describe('api, app and firebase templates — app validation', () => {
  const FIREBASE_PACKAGE_MODEL_DIR = join(PACKAGE_ROOT, '..', 'firebase', 'src', 'lib', 'model');
  // The folders `dbx_app_validate` checks with the model-folder rules; it checks the others with their own cluster.
  const MODEL_FOLDERS = ['example', 'profile'];

  let workspaceRoot: string;
  let componentDir: string;
  let apiDir: string;
  let webDir: string;

  beforeAll(() => {
    workspaceRoot = mkdtempSync(join(tmpdir(), 'dbx-templates-app-validate-'));
    const naming = deriveSetupNaming({ firebaseProjectId: 'demoapp', projectName: 'demo', codePrefix: 'demo', emulatorBasePort: 9100 });
    const tokens = buildSetupTokenTable(naming);
    const archive = templateArchiveFromDirectory(TEMPLATES_DIR);
    componentDir = naming.firebaseComponentsFolder;
    apiDir = naming.apiAppFolder;
    webDir = naming.angularAppFolder;

    for (const [subtree, destFolder] of [
      ['components/firebase', componentDir],
      ['apps/api', apiDir],
      ['apps/app', webDir]
    ]) {
      applyScaffoldPlan({ archive, plan: buildScaffoldPlan({ archive, subtree, destRoot: join(workspaceRoot, destFolder), tokens }) });
    }

    writeFileSync(join(workspaceRoot, 'tsconfig.base.json'), JSON.stringify({ compilerOptions: { paths: { [naming.firebaseComponentsName]: [`${componentDir}/src/index.ts`] } } }));

    // Stands in for the installed `@dereekb/firebase`, which ships each api file as a declaration.
    for (const path of readdirSync(FIREBASE_PACKAGE_MODEL_DIR, { recursive: true, encoding: 'utf-8' })) {
      if (path.endsWith('.api.ts')) {
        cpSync(join(FIREBASE_PACKAGE_MODEL_DIR, path), join(workspaceRoot, 'node_modules/@dereekb/firebase/src/lib/model', path.replace(/\.ts$/, '.d.ts')));
      }
    }
  });

  afterAll(() => {
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it('has no model api errors', async () => {
    const report = await validateAppModelApi({ componentAbs: join(workspaceRoot, componentDir), componentDir, apiAbs: join(workspaceRoot, apiDir), apiDir });

    // A storageFile match proves the installed declarations were read, so an empty error list is not vacuous.
    expect(report.entries.find((x) => x.model === 'storageFile' && x.verb === 'create' && x.specifier === 'fromUpload')).toMatchObject({ declared: {}, handler: { handlerName: 'storageFileFromUpload' } });
    expect(report.issues.filter((x) => x.severity === 'error').map((x) => `${x.code} — ${x.message}`)).toEqual([]);
  });

  it('has no model folder errors', async () => {
    const inspections = await Promise.all(MODEL_FOLDERS.map((name) => inspectModelFolder(join(workspaceRoot, componentDir, 'src/lib/model', name))));
    const errors = validateModelFolders(inspections).violations.filter((x) => x.severity === 'error');
    expect(errors.map((x) => `${x.code} — ${x.message}`)).toEqual([]);
  });

  it('has no system folder errors', async () => {
    const inspection = await inspectSystemFolder(join(workspaceRoot, componentDir, 'src/lib/model/system'));
    const errors = validateSystemFolders([inspection]).violations.filter((x) => x.severity === 'error');
    expect(errors.map((x) => `${x.code} — ${x.message}`)).toEqual([]);
  });

  it('has no asset errors', async () => {
    const inspection = await inspectAppAssets(join(workspaceRoot, componentDir), join(workspaceRoot, webDir));
    const errors = validateAppAssets(inspection, { componentDir, apiDir: webDir }).violations.filter((x) => x.severity === 'error');
    expect(errors.map((x) => `${x.code} — ${x.message}`)).toEqual([]);
  });
});
