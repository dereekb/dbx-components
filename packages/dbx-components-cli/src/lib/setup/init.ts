/**
 * Full `setup init` orchestration: the ordered phase sequence that reproduces
 * `setup-project.sh`. Generators + installs + git checkpoints shell out (the
 * environment-dependent boundary); the scaffold phases are deterministic.
 *
 * Git checkpoint messages reuse the script's exact wording. A few of the
 * script's finer-grained checkpoints (Docker files / semver / vitest / circleci)
 * are folded into the surrounding root-config checkpoints, since this port
 * scaffolds the root config as one unit.
 */

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { runModuleScaffold, runModulePhases, type SetupContext } from './module.js';
import { addOxfmtScriptsToPackageJson, alignDbxPeerDependencies, editJsonFile, removeVerdaccioFromPackageJson } from './json-edit.js';
import { ciTestInstallFlags } from './versions.js';
import { API_MODULE, APP_COMPONENTS_MODULE, APP_MODULE, FIREBASE_COMPONENTS_MODULE, INTEGRATIONS_MODULE, ROOT_MODULE, WORKSPACE_MODULE } from './modules/index.js';

/**
 * Finalizes the project package.json once every generator + install has run:
 * removes the verdaccio local-registry config the publishable-library generators
 * (`@nx/angular:library` / `@nx/node:library --publishable`) re-add (the
 * `.verdaccio/` directory and the `verdaccio` dependency + `local-registry`
 * script), pins the dependency versions to the `@dereekb` peer ranges so the
 * reconcile `npm install` resolves, and declares the oxfmt `format` /
 * `format-check` scripts. Run late so the generators cannot undo it.
 *
 * @param context - The resolved setup context.
 */
function finalizeProjectConfig(context: SetupContext): void {
  const { workspaceRoot, dryRun } = context;
  editJsonFile(join(workspaceRoot, 'package.json'), (pkg) => addOxfmtScriptsToPackageJson(alignDbxPeerDependencies(removeVerdaccioFromPackageJson(pkg))), { dryRun });
  if (!dryRun) {
    rmSync(join(workspaceRoot, '.verdaccio'), { recursive: true, force: true });
  }
}

/**
 * Phase-skipping flags for `setup init`.
 */
export interface SetupInitFlags {
  /**
   * Reserved; not yet honored. The retired `setup-project.sh` used this to pick
   * interactive `firebase init` over template-scaffolded rules. This port always
   * scaffolds `firestore.rules` / `firestore.indexes.json` / `storage.rules` /
   * `firebase.json` from the template archive, so there is no branch to select —
   * run `firebase init` by hand to pull existing remote config down instead.
   */
  readonly manual: boolean;
  /**
   * Run only the deterministic scaffold phases.
   */
  readonly templatesOnly: boolean;
  readonly skipInstall: boolean;
  readonly skipGenerate: boolean;
  readonly skipGit: boolean;
  readonly skipFirebaseInit: boolean;
  readonly skipFinal: boolean;
}

/**
 * Result of an `init` run.
 */
export interface SetupInitResult {
  readonly text: string;
  /**
   * Ordered log of the phases that ran.
   */
  readonly steps: readonly string[];
}

/**
 * Runs the full ordered setup sequence.
 *
 * @param context - The resolved setup context.
 * @param flags - Phase-skipping flags.
 * @returns The run summary + ordered step log.
 */
export async function runSetupInit(context: SetupContext, flags: SetupInitFlags): Promise<SetupInitResult> {
  const { shell, workspaceRoot, dryRun, versions } = context;
  const cwd = workspaceRoot;
  const steps: string[] = [];

  const record = (step: string): void => {
    steps.push(step);
    context.log(`▶ ${step}`);
  };

  const commit = async (message: string): Promise<void> => {
    if (flags.templatesOnly || flags.skipGit) {
      return;
    }
    await shell.run('git', ['add', '--all'], { cwd, dryRun });
    await shell.run('git', ['commit', '--no-verify', '-m', message], { cwd, dryRun });
    record(`commit: ${message}`);
  };

  // 1. Firebase login (skipped in ci-test / templates-only / when disabled).
  if (!flags.templatesOnly && !flags.skipFirebaseInit && !versions.isCiTest) {
    record('firebase login');
    await shell.run('npx', ['firebase', 'login'], { cwd, dryRun });
  }

  // 2. Workspace (create-nx-workspace + nx.json layout/target-defaults/tui).
  record('workspace: create-nx-workspace + nx.json');
  await runModulePhases(WORKSPACE_MODULE, context, { skipGenerate: flags.templatesOnly || flags.skipGenerate, skipInstall: true, skipScaffold: true, skipConfigure: flags.templatesOnly });
  await commit('checkpoint: updated nx to latest version');

  // 3. NestJS API generate + sharp install.
  record('api: generate + sharp');
  await runModulePhases(API_MODULE, context, { skipGenerate: flags.templatesOnly || flags.skipGenerate, skipInstall: flags.templatesOnly || flags.skipInstall, skipScaffold: true, skipConfigure: true });
  await commit('checkpoint: added nest app');

  // 4. Angular components library generate.
  record('app-components: generate');
  await runModulePhases(APP_COMPONENTS_MODULE, context, { skipGenerate: flags.templatesOnly || flags.skipGenerate, skipInstall: true, skipScaffold: true, skipConfigure: true });
  await commit('checkpoint: added angular components package');

  // 5. Firebase components library generate + firebase-tools install.
  record('firebase-components: generate');
  await runModulePhases(FIREBASE_COMPONENTS_MODULE, context, { skipGenerate: flags.templatesOnly || flags.skipGenerate, skipInstall: flags.templatesOnly || flags.skipInstall, skipScaffold: true, skipConfigure: true });
  await commit('checkpoint: added firebase components package');

  // 6-7. Root config scaffold (firebase config, docker, utility scripts, husky hooks, vitest preset,
  //      circleci, root project.json). Folds the script's separate docker checkpoint.
  record('root: scaffold config + docker + scripts');
  runModuleScaffold(ROOT_MODULE, context);
  await commit('checkpoint: added firebase configuration');

  // 8-10. Root installs (husky/commitlint/oxfmt, vitest, @dereekb + npm deps).
  if (!flags.templatesOnly && !flags.skipInstall) {
    record('root: install dependencies');
    await runModulePhases(ROOT_MODULE, context, { skipGenerate: true, skipInstall: false, skipScaffold: true, skipConfigure: true });
  }
  await commit('checkpoint: added @dereekb dependencies');

  // 12. Project configuration edits (firebase.json json-edits, tsconfig.base, api tsconfig esModuleInterop).
  if (!flags.templatesOnly) {
    record('configure: firebase.json + tsconfig edits');
    await runModulePhases(ROOT_MODULE, context, { skipGenerate: true, skipInstall: true, skipScaffold: true, skipConfigure: false });
    await runModulePhases(API_MODULE, context, { skipGenerate: true, skipInstall: true, skipScaffold: true, skipConfigure: false });
  }
  await commit('checkpoint: added project configurations');

  // 13. App components scaffold.
  record('app-components: scaffold');
  runModuleScaffold(APP_COMPONENTS_MODULE, context);
  await commit('checkpoint: setup app components');

  // 14. Firebase components scaffold.
  record('firebase-components: scaffold');
  runModuleScaffold(FIREBASE_COMPONENTS_MODULE, context);
  await commit('checkpoint: setup api components');

  // 15. Angular app scaffold.
  record('app: scaffold');
  runModuleScaffold(APP_MODULE, context);
  await commit('checkpoint: setup app');

  // 16. API scaffold.
  record('api: scaffold');
  runModuleScaffold(API_MODULE, context);

  // 17-18. Integrations (zoho scripts) + dbx.setup.json manifest.
  record('integrations: scaffold + manifest');
  runModuleScaffold(INTEGRATIONS_MODULE, context);
  await commit('checkpoint: setup api');

  // 18b. Finalize package.json after all generators/installs: drop the verdaccio
  //      config the publishable-library generators re-add + align dep versions to
  //      the @dereekb peer ranges (must run after every `--publishable` generate).
  if (!flags.templatesOnly) {
    record('finalize: verdaccio cleanup + dependency alignment');
    finalizeProjectConfig(context);
  }

  // 18c. Reconcile install — the incremental `npm install -D` / `--force` steps leave node_modules
  //      out of sync with the final package.json.
  //
  //      `--force` rather than `--legacy-peer-deps`: every `@dereekb/*` package declares its whole
  //      runtime surface (`date-fns`, `make-error`, `ts-essentials`, `@angular/material`, `@ngrx/*`,
  //      …) as peerDependencies and carries no `dependencies` of its own, so the scaffolded project
  //      relies on npm auto-installing missing peers. `--legacy-peer-deps` ignores peerDependencies
  //      outright, which does not merely skip that — it prunes the peers the earlier `--force`
  //      installs already added, and the app then fails to build on unresolved imports. `--force`
  //      keeps the auto-install and only relaxes conflict checking.
  if (!flags.templatesOnly && !flags.skipInstall) {
    record('install: reconcile node_modules');
    await shell.run('npm', ['install', '--force', ...ciTestInstallFlags(versions)], { cwd, dryRun });
  }
  await commit('checkpoint: reconciled dependencies');

  // 19. Final lint / builds / tests / docker reset (skipped in ci-test / templates-only / when disabled).
  //     Lint runs with --fix because the generated `components/<lib>/package.json` needs the `@nx/dependency-checks`
  //     autofix; without it the first `nx lint` of a new project fails.
  if (!flags.templatesOnly && !flags.skipFinal && !versions.isCiTest) {
    record('final: lint + build + test + docker reset');
    await shell.run('npx', ['-y', `nx@${versions.core.nx}`, 'run-many', '--exclude=workspace', '-t', 'lint', '--fix'], { cwd, dryRun });
    await shell.run('npx', ['-y', `nx@${versions.core.nx}`, 'build', context.naming.angularAppName], { cwd, dryRun });
    await shell.run('npx', ['-y', `nx@${versions.core.nx}`, 'build', context.naming.apiAppName], { cwd, dryRun });
    await shell.run('npx', ['-y', `nx@${versions.core.nx}`, 'test', context.naming.angularAppName], { cwd, dryRun });
    await shell.run('sh', ['./down.sh'], { cwd, dryRun });
    await shell.run('sh', ['./reset.sh'], { cwd, dryRun });
    await shell.run('sh', ['./test-all.sh'], { cwd, dryRun });
  }

  // 20. Squash all checkpoints into a single orphan commit.
  if (!flags.templatesOnly && !flags.skipGit) {
    record('git: squash into started dbx-components project');
    await shell.run('bash', ['-c', 'git reset "$(git commit-tree HEAD^{tree} -m "started dbx-components project")"'], { cwd, dryRun });
  }

  const mode = flags.templatesOnly ? 'scaffolded templates' : 'ran full setup';
  const stepLines = steps.map((step) => `  - ${step}`).join('\n');
  const text = `setup init: ${mode} for "${context.naming.projectName}" in ${workspaceRoot}\n${stepLines}`;
  return { text, steps };
}
