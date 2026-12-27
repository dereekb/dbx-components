import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadServerContext } from '../server.js';
import { createDbxTools } from '../tools/index.js';
import type { DbxTool, ToolResult } from '../tools/types.js';
import { readToolInputs } from './tool-args.js';
import { isToolsCliCommand, runToolsCli } from './tools-cli.js';

describe('runToolsCli()', () => {
  let cwd: string;
  let tools: readonly DbxTool[];

  beforeAll(async () => {
    // An empty folder: only the bundled registries load, with no app config.
    cwd = mkdtempSync(join(tmpdir(), 'dbx-components-mcp-cli-'));
    tools = createDbxTools((await loadServerContext({ cwd, quiet: true })).tools);
  });

  afterAll(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  async function run(argv: readonly string[], options: { readonly tools?: readonly DbxTool[]; readonly stdin?: string } = {}) {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const { exitCode } = await runToolsCli({
      argv,
      log: (message) => stdout.push(message),
      errorLog: (message) => stderr.push(message),
      loadTools: async () => options.tools ?? tools,
      readStdin: async () => options.stdin ?? ''
    });
    return { exitCode, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  }

  it.each<[string, readonly string[], string]>([
    ['a search over every catalog', ['search', 'encoded', 'array', 'field'], '`model-snapshot-field/firestore-encoded-array`'],
    ['an entry by its id', ['get', 'form/text'], 'dbxForgeTextField'],
    ['a CSS variable by its id', ['get', 'css-token/--dbx-primary-color'], '`var(--dbx-primary-color)`'],
    ['a class by name', ['css', 'class', 'dbx-flex-fill-0'], '`.dbx-flex-fill-0`'],
    ['the short tool name', ['tools', 'call', 'pipe-lookup', 'cutText'], 'cutText'],
    ['the full tool name', ['tools', 'call', 'dbx_pipe_lookup', 'cutText'], 'cutText'],
    ['the name an MCP client shows', ['tools', 'call', 'mcp__dbx-components__dbx_pipe_lookup', '--topic', 'cutText'], 'cutText']
  ])('should answer %s on stdout and print nothing else', async (_label, argv, expected) => {
    const { exitCode, stdout, stderr } = await run(argv);
    expect(exitCode).toBe(0);
    expect(stdout).toContain(expected);
    expect(stdout).not.toContain('served:');
    expect(stderr).toBe('');
  });

  it('should search only the areas of a list', async () => {
    const { exitCode, stdout } = await run(['search', 'date', '--areas', 'pipe,form']);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('`form/date`');
    expect(stdout).toContain('`pipe/date-');
    expect(stdout).not.toContain('`util/');
  });

  it('should find a token by intent', async () => {
    const { exitCode, stdout, stderr } = await run(['css', 'token', 'muted', 'text']);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('--mat-sys-on-surface-variant');
    expect(stderr).toBe('');
  });

  it('should keep a JSON answer parseable', async () => {
    const { exitCode, stdout, stderr } = await run(['tools', 'call', 'explain-rule', 'MODEL_COLLECTION_TYPE_WRONG_GENERIC', '--format', 'json']);
    expect(exitCode).toBe(0);
    expect(() => JSON.parse(stdout)).not.toThrow();
    expect(stderr).toBe('');
  });

  it('should pass on stdin', async () => {
    expect(await run(['tools', 'call', 'pipe-lookup', '--input', '-'], { stdin: '{"topic":"cutText"}' })).toEqual(await run(['tools', 'call', 'pipe-lookup', 'cutText']));
  });

  describe('exit code', () => {
    // The lookup marks a miss as an error for MCP clients.
    it('should be 0 when nothing matched', async () => {
      expect(await run(['tools', 'call', 'pipe-lookup', 'zzz-nothing'])).toMatchObject({ exitCode: 0, stderr: '' });
      expect(await run(['css', 'class', 'dbx-zzz'])).toMatchObject({ exitCode: 0, stderr: '' });
    });

    it('should be 0 for a smell check, with or without findings', async () => {
      const smell = await run(['tools', 'call', 'ui-smell-check', '--scss', '.a { color: rgba(0, 0, 0, 0.6); }']);
      expect(smell.exitCode).toBe(0);
      expect(smell.stdout).toContain('--mat-sys-on-surface-variant');
      expect(smell.stderr).toBe('');
      expect(await run(['tools', 'call', 'ui-smell-check', '--scss', '.a { display: block; }'])).toMatchObject({ exitCode: 0, stderr: '' });
    });

    it('should be 1 when the tool reports an error', async () => {
      const { exitCode, stdout, stderr } = await run(['ui', 'smell-check', 'missing.component.scss']);
      expect(exitCode).toBe(1);
      expect(stdout).toContain('failed to read `missing.component.scss`');
      expect(stderr).toBe('');
    });

    it('should be 1 when a validator finds violations', async () => {
      const validator: DbxTool = { definition: { name: 'dbx_fake_validate', inputSchema: { type: 'object' } }, run: (): ToolResult => ({ content: [{ type: 'text', text: '2 errors' }], isError: true }) };
      expect(await run(['tools', 'call', 'fake-validate'], { tools: [validator] })).toEqual({ exitCode: 1, stdout: '2 errors', stderr: '' });
    });

    it.each<[readonly string[], string]>([
      [['css'], 'Unknown command: css'],
      [['css', 'tokens', 'x'], 'Unknown command: css tokens x'],
      [['tools', 'call'], 'Which tool?'],
      [['css', 'token', '--intnet', 'x'], 'Unknown flag `--intnet`'],
      [['tools', 'call', 'css-lookup', 'x'], 'Unknown tool `css-lookup`. Nearest: dbx_css_token_lookup, dbx_css_class_lookup'],
      [['tools', 'call', 'zzz'], 'Unknown tool `zzz`. Run `tools list`']
    ])('should be 2 for %j, with the reason on stderr', async (argv, message) => {
      const { exitCode, stdout, stderr } = await run(argv);
      expect(exitCode).toBe(2);
      expect(stdout).toBe('');
      expect(stderr).toContain(message);
      expect(stderr).toContain('--help` for usage.');
    });
  });

  describe('tools list', () => {
    it('should print each tool on one short line', async () => {
      const lines = (await run(['tools', 'list'])).stdout.split('\n');
      expect(lines).toHaveLength(tools.length);
      expect(lines.every((line) => /^dbx_\w+ {2}\S/.test(line) && line.length < 170)).toBe(true);
    });

    it('should filter by words', async () => {
      expect((await run(['tools', 'list', 'css', 'token'])).stdout).toMatch(/^dbx_css_token_lookup {2}.*$/);
      expect(await run(['tools', 'list', 'zzz'])).toEqual({ exitCode: 0, stdout: 'No tool matches `zzz`.', stderr: '' });
    });
  });

  describe('--help', () => {
    it.each([[['tools', '--help']], [['css', '-h']], [['tools', 'call', '--help']]])('should print the commands for %j', async (argv) => {
      const { exitCode, stdout } = await run(argv);
      expect(exitCode).toBe(0);
      expect(stdout).toContain('dbx-components-mcp css token "muted text"');
    });

    it('should print the flags of a tool', async () => {
      const { exitCode, stdout } = await run(['css', 'token', '--help']);
      expect(exitCode).toBe(0);
      expect(stdout).toContain('Usage: dbx-components-mcp css token [words] [flags]');
      expect(stdout).toContain('--intent <text>');
    });
  });

  it('should have no tool whose flags collide', () => {
    for (const { definition } of tools) {
      const inputs = readToolInputs(definition);
      const flags = ['help', 'input', ...inputs.map((input) => input.flag)];
      expect(new Set(flags).size, definition.name).toBe(flags.length);
      expect(
        flags.filter((flag) => !/^[a-z][a-z-]*$/.test(flag) || /^(dbx|mat|mdc)-/.test(flag)),
        definition.name
      ).toEqual([]);
    }
  });
});

describe('isToolsCliCommand()', () => {
  it('should know its own commands only', () => {
    expect(['search', 'get', 'tools', 'css', 'ui', 'color'].every(isToolsCliCommand)).toBe(true);
    expect(isToolsCliCommand('scan-utils')).toBe(false);
  });
});
