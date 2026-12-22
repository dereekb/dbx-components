/**
 * `root` module — everything at the workspace root: firebase config, docker,
 * utility `.sh` scripts, circleci, husky/commitlint/oxfmt, the vitest preset +
 * setups, the big `@dereekb`/npm dependency install, and the project.json /
 * tsconfig / firebase.json edits (script lines 311-613). The script's per-project
 * `.env` fan-out (483-491) is gone: those files were empty and nothing read them.
 */

import { join } from 'node:path';
import { archiveScaffoldEntry, buildScaffoldPlan, literalScaffoldEntry, type ScaffoldPlanEntry } from '../scaffold.js';
import { applyFirebaseJsonEdits, applyTsconfigBaseEdits, editJsonFile } from '../json-edit.js';
import { DEREEKB_PACKAGES, SETUP_DEPENDENCY_VERSIONS, ciTestInstallFlags, deriveCiDistVersionMap } from '../versions.js';
import { type SetupContext, type SetupModule } from '../module.js';

/**
 * Top-level template files scaffolded into the workspace root, with explicit dest names.
 */
const ROOT_LEVEL_FILES: readonly { readonly archivePath: string; readonly dest: string; readonly noTokens?: boolean }[] = [
  { archivePath: 'firebase.json', dest: 'firebase.json' },
  { archivePath: '.firebaserc', dest: '.firebaserc' },
  { archivePath: 'firestore.indexes.json', dest: 'firestore.indexes.json' },
  { archivePath: 'firestore.rules', dest: 'firestore.rules' },
  { archivePath: 'storage.rules', dest: 'storage.rules' },
  { archivePath: 'eslint.config.template.mjs', dest: 'eslint.config.mjs', noTokens: true },
  { archivePath: 'vitest.preset.config.mts', dest: 'vitest.preset.config.mts', noTokens: true },
  { archivePath: 'project.template.json', dest: 'project.json', noTokens: true },
  { archivePath: 'make-api-package.js', dest: 'make-api-package.js' },
  { archivePath: 'update-dbx-components.sh', dest: 'update-dbx-components.sh' },
  { archivePath: '.circleci/config.yml', dest: '.circleci/config.yml' },
  // The post-setup task list. The retired setup-project.sh curl'd this from the repo's
  // setup/ folder as its last step; it ships in the archive so setup works offline.
  { archivePath: 'getting-started-checklist.md', dest: 'getting-started-checklist.md', noTokens: true }
];

/**
 * Builds the comment-only starting content of a scaffolded `.env.<specifier>` file.
 *
 * The Firebase CLI parses this file strictly at deploy (a bare word aborts the deploy), so the
 * scaffold writes only comments — and they say why a secret must never go there.
 *
 * @param specifier - The deploy environment, e.g. `prod` or `staging`.
 * @returns The file content.
 */
function specifierEnvFileHeader(specifier: string): string {
  const upperSpecifier = specifier.toUpperCase();
  return [`# Public, non-secret ${specifier} values only (KEY=value). This file is committed, and the deploy copies it beside the`, `# generated .env, where the Firebase CLI loads it last: a key here replaces the CI value. Secrets go in your CI`, `# environment as KEY_${upperSpecifier} (or KEY), never here.`, ''].join(
    '\n'
  );
}

/**
 * The starting `.env.local`. The API specs start the whole app, and under test Mailgun needs its sandbox keys. They never
 * send, so a placeholder is enough.
 */
const LOCAL_ENV_FILE_CONTENT = ['# Local dev and test values. This file is gitignored: real secrets go here, never in .env.', '# The API tests cannot start without the Mailgun sandbox keys. They never send, so any value works.', 'MAILGUN_SANDBOX_API_KEY=placeholder', 'MAILGUN_SANDBOX_DOMAIN=placeholder', ''].join(
  '\n'
);

/**
 * Builds the root scaffold plan. The `.env*` files are written once: the project and its add-ons edit them after setup, so a
 * re-run keeps them.
 *
 * @param context - The shared setup context.
 * @returns The plan entries.
 */
function buildPlan(context: SetupContext): readonly ScaffoldPlanEntry[] {
  const { workspaceRoot, naming, archive, tokens } = context;

  // The whole root/ subtree, minus the apps-demo files (owned by the app module), with the
  // test-demo-api.sh rename applied.
  const rootSubtree = buildScaffoldPlan({ archive, subtree: 'root', destRoot: workspaceRoot, tokens, pathOverrides: new Map([['root/test-demo-api.sh', `test-${naming.apiAppName}.sh`]]) })
    .filter((entry) => !entry.archivePath?.startsWith('root/apps-demo/'))
    .map((entry) => (entry.archivePath === 'root/.env' ? { ...entry, keepExisting: true } : entry));

  const topLevel = ROOT_LEVEL_FILES.map((file) => archiveScaffoldEntry({ archivePath: file.archivePath, destPath: join(workspaceRoot, file.dest), tokens, tokensOverride: file.noTokens ? [] : undefined }));

  const literals: readonly ScaffoldPlanEntry[] = [
    literalScaffoldEntry({ destPath: join(workspaceRoot, '.env.local'), content: LOCAL_ENV_FILE_CONTENT, keepExisting: true }),
    literalScaffoldEntry({ destPath: join(workspaceRoot, '.env.prod'), content: specifierEnvFileHeader('prod'), keepExisting: true }),
    literalScaffoldEntry({ destPath: join(workspaceRoot, '.env.staging'), content: specifierEnvFileHeader('staging'), keepExisting: true })
  ];

  return [...rootSubtree, ...topLevel, ...literals];
}

/**
 * Builds the versioned `@dereekb/*` install specs (npm vs CI dist folder).
 *
 * @param context - The shared setup context.
 * @returns The `name@version` install specs for every `@dereekb/*` package.
 */
function buildDereekbSpecs(context: SetupContext): readonly string[] {
  const { versions } = context;
  const ciMap = versions.isCiTest ? deriveCiDistVersionMap() : undefined;
  return DEREEKB_PACKAGES.map((pkg) => `${pkg}@${ciMap ? ciMap[pkg] : versions.core.dbxComponents}`);
}

/**
 * The root setup module.
 */
export const ROOT_MODULE: SetupModule = {
  id: 'root',
  title: 'Root config + dependencies',
  buildScaffoldPlan: buildPlan,
  install: async (context) => {
    const { shell, workspaceRoot, dryRun, versions } = context;
    const dep = (name: keyof typeof SETUP_DEPENDENCY_VERSIONS): string => `${String(name)}@${SETUP_DEPENDENCY_VERSIONS[name]}`;
    const nx = versions.core.nx;

    // husky / commitlint / oxfmt (script line 451) + husky init (457)
    //
    // `eslint` rides along with the plugins rather than being installed on its own: `@nx/eslint`
    // scaffolds `^10.0.0`, while `eslint-plugin-unicorn` peers `eslint >= 10.4`. In the same command
    // npm resolves the pinned eslint and the plugins together.
    await shell.run(
      'npm',
      ['install', '-D', 'husky', dep('oxfmt'), '@commitlint/cli', '@commitlint/config-angular', dep('eslint'), dep('eslint-plugin-import-x'), dep('eslint-import-resolver-typescript'), dep('eslint-plugin-unused-imports'), dep('eslint-plugin-jsdoc'), dep('eslint-plugin-sonarjs'), dep('eslint-plugin-unicorn')],
      {
        cwd: workspaceRoot,
        dryRun
      }
    );
    await shell.run('npx', ['husky', 'init'], { cwd: workspaceRoot, dryRun });

    // tools/scripts/release.mjs imports these directly, so they must be declared
    await shell.run('npm', ['install', '-D', dep('conventional-changelog'), dep('conventional-recommended-bump'), dep('semver'), dep('yargs')], { cwd: workspaceRoot, dryRun });

    // vitest (script line 473)
    // `@nx/vite` was only needed for the nxViteTsPaths/nxCopyAssetsPlugin helpers, both
    // deprecated for removal in Nx v24. createVitestConfig uses vite's built-in
    // `resolve.tsconfigPaths` instead, so no path-resolution package is needed.
    await shell.run('npm', ['install', '-D', `@nx/vitest@${nx}`, dep('@analogjs/vite-plugin-angular')], { cwd: workspaceRoot, dryRun });

    // @dereekb + firebase deps (script line 511). arktype is the runtime validator
    // the scaffolded firebase model files (`*.api.ts`) import.
    //
    // `@angular/animations` rides along here because nothing else supplies it:
    // `create-nx-workspace` does not scaffold it, and no `@dereekb` package declares it as a peer.
    // `@angular/platform-browser`'s animations entry point imports `@angular/animations` and the
    // `@dereekb/dbx-web` + `@angular/material` imports pull that entry point in, so the app build
    // fails on `Could not resolve "@angular/animations/browser"` without it. It tracks the exact
    // framework version the rest of Angular is pinned to.
    //
    // zone.js is deliberately absent: the app is zoneless and `@dereekb/vitest/setup-angular`
    // initializes the TestBed zonelessly, so nothing in a scaffolded project loads it.
    await shell.run('npm', ['install', '--force', ...ciTestInstallFlags(versions), dep('mailgun.js'), dep('rxjs'), dep('arktype'), dep('firebase'), dep('firebase-admin'), dep('firebase-functions'), `@angular/animations@${versions.core.angular}`, ...buildDereekbSpecs(context)], { cwd: workspaceRoot, dryRun });

    // mapbox deps (script line 514)
    await shell.run('npm', ['install', '--force', dep('mapbox-gl'), dep('ngx-mapbox-gl'), dep('@ng-web-apis/geolocation'), dep('@ng-web-apis/common')], { cwd: workspaceRoot, dryRun });

    // dev deps (script lines 553-554)
    await shell.run('npm', ['install', '--force', '-D', `firebase-tools@${versions.core.firebaseTools}`, dep('firebase-functions-test'), dep('@firebase/rules-unit-testing'), 'envfile', 'env-cmd'], { cwd: workspaceRoot, dryRun });
    await shell.run('npm', ['install', '--force', '-D', dep('@types/segment-analytics'), dep('@ngrx/store-devtools')], { cwd: workspaceRoot, dryRun });
  },
  configure: async (context) => {
    const { workspaceRoot, naming, versions, dryRun } = context;
    editJsonFile(join(workspaceRoot, 'firebase.json'), (firebaseJson) => applyFirebaseJsonEdits(firebaseJson, naming, versions.core.node), { dryRun });
    editJsonFile(join(workspaceRoot, 'tsconfig.base.json'), applyTsconfigBaseEdits, { dryRun });
  }
};
