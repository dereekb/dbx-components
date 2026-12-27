import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Smoke tests against the BUILT bin. The other specs run the source, so they
 * cannot see a bundle that does not start, prints its startup log, or cuts an
 * answer that is written to a pipe.
 *
 * `nx test dbx-components-mcp` builds the bundle first (its `test` target
 * depends on `build`).
 */
const BUNDLE_PATH = resolve(import.meta.dirname, '../../../../dist/packages/dbx-components-mcp/dbx-components-mcp.js');
const BUNDLE_TEST_TIMEOUT_MS = 30_000;

interface BundleRunResult {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

describe('dbx-components-mcp bundle', () => {
  let cwd: string;

  beforeAll(() => {
    if (!existsSync(BUNDLE_PATH)) {
      throw new Error(`The bundle is missing at ${BUNDLE_PATH}. Build it first: npx nx build dbx-components-mcp`);
    }
    cwd = mkdtempSync(join(tmpdir(), 'dbx-components-mcp-bundle-'));
  });

  afterAll(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  function runBundle(args: readonly string[], stdin?: string): Promise<BundleRunResult> {
    return new Promise((resolveRun, reject) => {
      const child = spawn(process.execPath, [BUNDLE_PATH, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
      child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
      child.on('error', reject);
      child.on('close', (exitCode) => resolveRun({ exitCode, stdout, stderr }));
      child.stdin.end(stdin);
    });
  }

  it(
    'should print the answer on stdout and nothing but the served line on stderr',
    async () => {
      const { exitCode, stdout, stderr } = await runBundle(['css', 'class', 'dbx-flex-fill-0']);
      expect(exitCode).toBe(0);
      expect(stdout).toContain('.dbx-flex-fill-0');
      expect(stderr).toBe('served: css-utility/dbx-flex-fill-0\n');
    },
    BUNDLE_TEST_TIMEOUT_MS
  );

  it(
    'should write a long JSON answer to a pipe in full',
    async () => {
      const { exitCode, stdout } = await runBundle(['tools', 'call', 'explain-rule', '--input', '-'], '{"format":"json"}');
      expect(exitCode).toBe(0);
      expect(stdout.length).toBeGreaterThan(65_536); // more than a pipe holds
      expect(() => JSON.parse(stdout)).not.toThrow();
    },
    BUNDLE_TEST_TIMEOUT_MS
  );

  it(
    'should check a file of the current folder',
    async () => {
      writeFileSync(join(cwd, 'a.component.scss'), '.a { color: rgba(0, 0, 0, 0.6); }\n');
      const { exitCode, stderr } = await runBundle(['ui', 'smell-check', 'a.component.scss']);
      expect(exitCode).toBe(0);
      expect(stderr).toMatch(/^served: rule\/[^\n]+\n$/);
    },
    BUNDLE_TEST_TIMEOUT_MS
  );

  it(
    'should exit with 2 when the command is wrong',
    async () => {
      expect(await runBundle(['css', 'tokens'])).toMatchObject({ exitCode: 2, stdout: '' });
    },
    BUNDLE_TEST_TIMEOUT_MS
  );
});
