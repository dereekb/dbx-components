import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { templateArchiveFromDirectory } from './archive.js';
import { deriveSetupNaming } from './naming.js';
import { buildSetupTokenTable } from './tokens.js';
import { DEFAULT_SETUP_CORE_VERSIONS, resolveSetupVersions } from './versions.js';
import { type ShellRunner } from './shell.js';
import { type SetupContext } from './module.js';
import { runSetupInit, type SetupInitFlags } from './init.js';

const TEMPLATES_DIR = resolve(__dirname, '../../../templates');

function recordingShell(): { readonly runner: ShellRunner; readonly commands: string[] } {
  const commands: string[] = [];
  return {
    commands,
    runner: {
      run: async (command, args) => {
        commands.push([command, ...args].join(' '));
      }
    }
  };
}

function makeContext(shell: ShellRunner, isCiTest: boolean): SetupContext {
  const naming = deriveSetupNaming({ firebaseProjectId: 'gethapierapp', projectName: 'gethapier', codePrefix: 'getHapier', emulatorBasePort: 9300 });
  return {
    workspaceRoot: '/tmp/dbxc-init-test',
    archive: templateArchiveFromDirectory(TEMPLATES_DIR),
    naming,
    tokens: buildSetupTokenTable(naming),
    versions: resolveSetupVersions({ isCiTest }),
    sourceBranch: 'develop',
    createdAt: '2026-06-13T00:00:00Z',
    dryRun: true,
    shell,
    log: () => undefined
  };
}

const FULL_FLAGS: SetupInitFlags = { manual: false, templatesOnly: false, skipInstall: false, skipGenerate: false, skipGit: false, skipFirebaseInit: false, skipFinal: false };

const FINAL_LINT_COMMAND = `npx -y nx@${DEFAULT_SETUP_CORE_VERSIONS.nx} run-many --exclude=workspace -t lint --fix`;

const ESLINT_CONFIG_TEMPLATES: readonly string[] = ['eslint.config.template.mjs', 'components/app/eslint.config.mjs', 'components/firebase/eslint.config.mjs'];

/**
 * Packages Nx's own generators add to the workspace, so `init` never installs them itself.
 */
const GENERATOR_INSTALLED_PACKAGES: ReadonlySet<string> = new Set(['@nx/eslint-plugin', 'jsonc-eslint-parser']);

/**
 * Lists the packages a config imports, statically or through `import(...)`. Relative imports are skipped.
 *
 * @param source - The config file's source.
 * @returns The package names, without their sub-paths.
 */
function importedPackages(source: string): readonly string[] {
  const specifiers = [...source.matchAll(/^import .* from '([^']+)'/gm), ...source.matchAll(/\bimport\('([^']+)'\)/g)].map((match) => match[1]);
  return specifiers
    .filter((specifier) => !specifier.startsWith('.'))
    .map((specifier) =>
      specifier
        .split('/')
        .slice(0, specifier.startsWith('@') ? 2 : 1)
        .join('/')
    );
}

describe('runSetupInit', () => {
  it('runs the ordered phases with the script checkpoint messages', async () => {
    const shell = recordingShell();
    const result = await runSetupInit(makeContext(shell.runner, false), FULL_FLAGS);

    expect(result.steps).toContain('commit: checkpoint: updated nx to latest version');
    expect(result.steps).toContain('commit: checkpoint: added nest app');
    expect(result.steps).toContain('commit: checkpoint: setup app components');
    expect(result.steps).toContain('commit: checkpoint: setup api');

    const joined = shell.commands.join('\n');
    expect(joined).toContain(`create-nx-workspace@${DEFAULT_SETUP_CORE_VERSIONS.nx}`);
    expect(joined).toContain('@nx/node:app');
    // The api app is generated as a plain esbuild node app, never through `@nx/nest` (see api.module.ts).
    expect(joined).not.toContain('@nx/nest');
    expect(joined).toContain('--bundler=esbuild');
    expect(joined).toContain('git commit --no-verify -m checkpoint: updated nx to latest version');
    expect(joined).toContain('git reset');
    // Late steps: verdaccio cleanup + dependency alignment + a final reconcile install.
    expect(result.steps).toContain('finalize: verdaccio cleanup + dependency alignment');
    expect(result.steps).toContain('install: reconcile node_modules');
    expect(shell.commands).toContain('npm install --force');
    // Lint runs before the builds, and fixes what the generators leave behind.
    const lintIndex = shell.commands.indexOf(FINAL_LINT_COMMAND);
    expect(lintIndex).toBeGreaterThan(-1);
    expect(lintIndex).toBeLessThan(shell.commands.indexOf(`npx -y nx@${DEFAULT_SETUP_CORE_VERSIONS.nx} build gethapier`));
  });

  it('installs every package the scaffolded eslint configs import', async () => {
    const shell = recordingShell();
    await runSetupInit(makeContext(shell.runner, false), FULL_FLAGS);
    const installed = shell.commands.filter((command) => command.startsWith('npm install')).flatMap((command) => command.split(' ').slice(2));
    const isInstalled = (name: string): boolean => installed.some((spec) => spec.startsWith(`${name}@`));

    // @nx/eslint/plugin loads these configs while Nx builds the project graph, so one missing package fails every Nx command.
    const imported = ESLINT_CONFIG_TEMPLATES.flatMap((path) => importedPackages(readFileSync(join(TEMPLATES_DIR, path), 'utf8')));
    expect(imported).toContain('eslint-plugin-unicorn');
    expect(imported.filter((name) => !GENERATOR_INSTALLED_PACKAGES.has(name) && !isInstalled(name))).toEqual([]);
  });

  it('skips login + final phases in ci-test mode', async () => {
    const shell = recordingShell();
    await runSetupInit(makeContext(shell.runner, true), FULL_FLAGS);
    const joined = shell.commands.join('\n');
    expect(joined).not.toContain('firebase login');
    expect(joined).not.toContain('test-all.sh');
    expect(shell.commands).not.toContain(FINAL_LINT_COMMAND);
    // CI dist install path is used for @dereekb packages.
    expect(joined).toContain('file:~/code/dist/packages/util');
  });

  it('runs only scaffold-relevant work under templatesOnly (no shell-outs, no git)', async () => {
    const shell = recordingShell();
    const result = await runSetupInit(makeContext(shell.runner, false), { ...FULL_FLAGS, templatesOnly: true });
    expect(shell.commands).toEqual([]);
    expect(result.steps.some((step) => step.startsWith('commit:'))).toBe(false);
  });
});
