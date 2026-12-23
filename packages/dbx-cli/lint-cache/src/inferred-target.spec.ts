import type { Maybe } from '@dereekb/util';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runBuild } from './build.js';
import { runBuildMany } from './build-many.js';
import { listProjects, resolveInferredTargets } from './project-lookup.js';

/**
 * Every call in these cases starts a real `npx`, which is slow on a busy machine.
 */
const NPX_TEST_TIMEOUT = 30_000;

const NX_CALLS_LOG = 'nx-calls.log';

describe('inferred lint targets', () => {
  let workspaceRoot: string;
  let outputDir: string;

  beforeEach(async () => {
    workspaceRoot = await mkdtemp(join(tmpdir(), 'dbx-lint-cache-inferred-'));
    outputDir = join(workspaceRoot, '.tmp', 'lint-cache');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(workspaceRoot, { recursive: true, force: true });
  });

  describe('runBuildMany', () => {
    it(
      'lints a project whose lint target exists only in the Nx graph',
      async () => {
        await scaffoldWorkspace({ workspaceRoot, declared: ['declared'], inferredOnly: ['inferred-only'], graphNames: ['declared', 'inferred-only'] });

        const result = await buildMany([]);

        expect(result.projects.map((p) => p.project)).toEqual(['declared', 'inferred-only']);
        expect(result.projects.filter((p) => p.error != null)).toEqual([]);

        const index = JSON.parse(await readFile(join(outputDir, 'index.json'), 'utf8')) as { readonly projects: readonly { readonly project: string }[] };
        expect(index.projects.map((p) => p.project)).toEqual(['declared', 'inferred-only']);
      },
      NPX_TEST_TIMEOUT
    );

    it(
      'does not query the Nx graph when every selected project declares the target',
      async () => {
        await scaffoldWorkspace({ workspaceRoot, declared: ['declared'], inferredOnly: ['inferred-only'], graphNames: ['declared', 'inferred-only'] });

        const result = await buildMany(['declared']);

        expect(result.projects.map((p) => p.project)).toEqual(['declared']);

        const calls = await readFile(join(workspaceRoot, NX_CALLS_LOG), 'utf8');
        expect(calls).toContain('run declared:lint');
        expect(calls).not.toContain('show projects');
      },
      NPX_TEST_TIMEOUT
    );
  });

  describe('resolveInferredTargets', () => {
    it(
      'keeps the flag of a declared target that Nx does not report',
      async () => {
        await scaffoldWorkspace({ workspaceRoot, declared: ['declared'], inferredOnly: ['inferred-only', 'no-target'], graphNames: ['inferred-only'] });

        const projects = resolveInferredTargets(workspaceRoot, 'lint', listProjects(workspaceRoot));

        expect(projects.map((p) => [p.name, p.hasLintTarget])).toEqual([
          ['declared', true],
          ['inferred-only', true],
          ['no-target', false]
        ]);
      },
      NPX_TEST_TIMEOUT
    );

    it(
      'warns and falls back to the declared targets when the graph query fails',
      async () => {
        await scaffoldWorkspace({ workspaceRoot, declared: ['declared'], inferredOnly: ['inferred-only'], graphNames: null });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

        const projects = resolveInferredTargets(workspaceRoot, 'lint', listProjects(workspaceRoot));

        expect(projects.map((p) => [p.name, p.hasLintTarget])).toEqual([
          ['declared', true],
          ['inferred-only', false]
        ]);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain('could not ask Nx which projects have a "lint" target');
      },
      NPX_TEST_TIMEOUT
    );
  });

  describe('runBuild', () => {
    it(
      'reads the result of a target that runs from the project folder',
      async () => {
        await scaffoldWorkspace({ workspaceRoot, declared: [], inferredOnly: ['inferred-only'], graphNames: ['inferred-only'] });

        const { cache } = await runBuild({ project: 'inferred-only', workspaceRoot, outputDir, nxArgs: null, fix: false });

        expect(cache.linterVersion).toBe('nx-eslint-target');
        expect(cache.fileCount).toBe(1);
        expect(await readdir(join(workspaceRoot, 'packages', 'inferred-only'))).toEqual(['project.json']);
        expect(existsSync(join(outputDir, 'inferred-only.json'))).toBe(true);
      },
      NPX_TEST_TIMEOUT
    );
  });

  function buildMany(include: readonly string[]) {
    return runBuildMany({ workspaceRoot, outputDir, include, exclude: [], concurrency: 2, continueOnError: true, nxArgs: null, fix: false, onProgress: null });
  }
});

interface ScaffoldWorkspaceInput {
  readonly workspaceRoot: string;
  /**
   * Projects with a converted, executor-less `lint` stub in `project.json`.
   */
  readonly declared: readonly string[];
  /**
   * Projects with no `lint` key in `project.json`.
   */
  readonly inferredOnly: readonly string[];
  /**
   * The names `nx show projects --with-target` prints, or `null` to make that query exit 1.
   */
  readonly graphNames: Maybe<readonly string[]>;
}

/**
 * Writes a workspace whose local `nx` is a small script, since `npx nx` prefers `node_modules/.bin/nx`.
 *
 * A module mock of `child_process` is avoided because the vitest preset turns isolation off in CI, where the mock
 * could leak into other spec files.
 *
 * @param input - The workspace to write, its projects, and what the fake Nx graph reports.
 */
async function scaffoldWorkspace(input: ScaffoldWorkspaceInput): Promise<void> {
  const { workspaceRoot, declared, inferredOnly, graphNames } = input;

  const writeProject = async (name: string, targets: Record<string, unknown>) => {
    const dir = join(workspaceRoot, 'packages', name);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'project.json'), JSON.stringify({ name, targets }), 'utf8');
  };

  for (const name of declared) {
    await writeProject(name, { lint: { options: { 'cache-location': `.cache/eslint/${name}` } } });
  }

  for (const name of inferredOnly) {
    await writeProject(name, {});
  }

  // Imitates a target that runs from the project root: `--output-file` is resolved after changing directory.
  const script = String.raw`#!/usr/bin/env node
const { appendFileSync, mkdirSync, writeFileSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');

const graphNames = ${JSON.stringify(graphNames ?? null)};
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(NX_CALLS_LOG)}, args.join(' ') + '\n');

if (args[0] === 'show') {
  if (graphNames == null) process.exit(1);
  console.log(JSON.stringify(graphNames));
} else {
  process.chdir(join('packages', args[1].split(':')[0]));
  const outputFile = resolve(args.find((a) => a.startsWith('--output-file=')).slice('--output-file='.length));
  mkdirSync(dirname(outputFile), { recursive: true });
  writeFileSync(outputFile, JSON.stringify([{ filePath: resolve('src/index.ts'), messages: [], errorCount: 0, warningCount: 0, fixableErrorCount: 0, fixableWarningCount: 0 }]));
}
`;

  const binDir = join(workspaceRoot, 'node_modules', '.bin');
  await mkdir(binDir, { recursive: true });
  await writeFile(join(binDir, 'nx'), script, 'utf8');
  await chmod(join(binDir, 'nx'), 0o755);
}
