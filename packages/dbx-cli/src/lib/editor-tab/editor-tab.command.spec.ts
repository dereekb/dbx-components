import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import yargs from 'yargs';
import { type OnCallTypedModelParams } from '@dereekb/firebase';
import {
  DBX_EDITOR_TAB_ANSWER_LOST_CODE,
  DBX_EDITOR_TAB_BAD_REQUEST_CODE,
  DBX_EDITOR_TAB_BUSY_CODE,
  DBX_EDITOR_TAB_GONE_CODE,
  DBX_EDITOR_TAB_NONE_CODE,
  DBX_EDITOR_TAB_NO_DOCUMENT_CODE,
  DBX_EDITOR_TAB_NO_SUCH_ADDRESS_CODE,
  DBX_EDITOR_TAB_OFF_CODE,
  DBX_EDITOR_TAB_SILENT_CODE,
  dbxEditorTabRefused,
  type DbxEditorTabReply,
  dbxEditorTabReplyText
} from '@dereekb/util/editor-tab';
import { type CliContext, setCliContext } from '../context/cli.context';
import { CliHttpError, configureOutputOptions } from '../util/output';
import { buildEditorTabCommand } from './editor-tab.command';

/**
 * Stands for what somebody typed and did not save.
 */
const MARKER = 'marker-of-an-unsaved-text';

const REPLY: DbxEditorTabReply = {
  ok: true,
  reports: [
    {
      tab: 'abc123',
      title: 'Weekly menu',
      at: '2026-12-26T12:00:00.000Z',
      isVisible: true,
      editors: [
        {
          document: 'pages/menu',
          isActive: true,
          state: 'ready',
          revision: 3,
          saveMode: 'manual',
          save: 'idle',
          selection: [{ address: 'soup', kind: 'text', label: 'Soup' }],
          unsaved: Array.from({ length: 12 }, (_, i) => ({ type: 'edit' as const, by: 'a person', edits: [{ text: `${MARKER} ${i}` }] })),
          isDrafting: false,
          problems: [],
          proposals: []
        }
      ]
    }
  ],
  silent: []
};

describe('buildEditorTabCommand()', () => {
  let stdout: string[] = [];
  let stderr: string[] = [];
  let exits: unknown[] = [];
  let calls: OnCallTypedModelParams[] = [];

  /**
   * Runs the command as a CLI would.
   *
   * @param args - The arguments behind the name of the group.
   * @param reply - What the server answers. An error = the call fails with it.
   * @returns The first exit code. 0 = it ended by itself. An error = yargs refused the arguments.
   */
  async function run(args: readonly string[], reply: DbxEditorTabReply | Error = REPLY): Promise<unknown> {
    let refused: unknown;

    setCliContext({
      cliName: 'demo-cli',
      envName: 'local',
      env: { apiBaseUrl: 'http://localhost/api', oidcIssuer: 'http://localhost/oidc' },
      accessToken: 'cli-access-token',
      callModel: async (params: OnCallTypedModelParams) => {
        calls.push(params);

        if (reply instanceof Error) {
          throw reply;
        }

        return reply;
      }
    } as unknown as CliContext);

    try {
      await yargs(['editor-tab', ...args])
        .option('dump-dir', { type: 'string', global: true })
        .option('pick', { type: 'string', global: true })
        .command(buildEditorTabCommand())
        .strict()
        .exitProcess(false)
        .fail(false)
        .parseAsync();
    } catch (e) {
      refused = e;
    }

    return exits.length > 0 ? exits[0] : (refused ?? 0);
  }

  const requestOf = (call: OnCallTypedModelParams) => JSON.parse((call.data as { request: string }).request);

  beforeEach(() => {
    stdout = [];
    stderr = [];
    exits = [];
    calls = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => stdout.push(String(chunk)) > 0);
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => stderr.push(String(chunk)) > 0);
    vi.spyOn(console, 'log').mockImplementation((x) => void stdout.push(`${x}\n`));
    vi.spyOn(process, 'exit').mockImplementation((code): never => {
      exits.push(code);
      throw new Error('process.exit');
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setCliContext(undefined);
    configureOutputOptions({});
  });

  describe('what it asks', () => {
    it('should call the ask function of the person with the request as a string', async () => {
      expect(await run(['read'])).toBe(0);
      expect(calls).toEqual([{ modelType: 'editorTabUser', call: 'invoke', specifier: 'ask', data: { request: '{"type":"read"}', tab: undefined } }]);
    });

    it('should name the document and the page', async () => {
      await run(['read', '--document', 'pages/menu', '--tab', 'abc123']);
      expect(requestOf(calls[0])).toEqual({ type: 'read', document: 'pages/menu' });
      expect((calls[0].data as { tab?: string }).tab).toBe('abc123');
    });

    it('should select what is named, in the same order, and keep a number as text', async () => {
      await run(['select', 'soup', '012', 'bread', '--document', 'pages/menu']);
      expect(requestOf(calls[0])).toEqual({ type: 'select', document: 'pages/menu', addresses: ['soup', '012', 'bread'] });
    });

    it('should select nothing when nothing is named', async () => {
      await run(['select']);
      expect(requestOf(calls[0])).toEqual({ type: 'select', addresses: [] });
    });

    it('should show a proposal, and the document again', async () => {
      await run(['show', '7']);
      await run(['show']);
      expect(calls.map(requestOf)).toEqual([{ type: 'show', proposal: '7' }, { type: 'show' }]);
    });

    it.each([[[]], [['edit']], [['read', 'pages/menu']], [['read', '--document']], [['read', '--other']]])('should ask nothing for %j', async (args) => {
      expect(await run(args)).toBeInstanceOf(Error);
      expect(calls).toEqual([]);
    });
  });

  describe('what it prints', () => {
    it('should print the text and cut long lists', async () => {
      await run(['read']);
      expect(stdout.join('')).toBe(`${dbxEditorTabReplyText(REPLY)}\n`);
      expect(stdout.join('')).toContain('2 more (--full)');
      expect(stderr).toEqual([]);
    });

    it('should cut nothing with --full', async () => {
      await run(['read', '--full']);
      expect(stdout.join('')).toBe(`${dbxEditorTabReplyText(REPLY, { isFull: true })}\n`);
      expect(stdout.join('')).toContain(`${MARKER} 11`);
    });

    it('should print the answer as it came with --json', async () => {
      await run(['read', '--json']);
      expect(stdout.join('')).toBe(`${JSON.stringify(REPLY)}\n`);
    });

    it('should indent the JSON with --pretty', async () => {
      configureOutputOptions({ pretty: true });
      await run(['read', '--json']);
      expect(stdout.join('')).toBe(`${JSON.stringify(REPLY, null, 2)}\n`);
    });

    it('should print a refusal to stderr, and as JSON to stdout', async () => {
      const refused = dbxEditorTabRefused({ code: DBX_EDITOR_TAB_BUSY_CODE, message: 'Somebody is typing.' });

      expect(await run(['select', 'soup'], refused)).toBe(1);
      expect(stdout).toEqual([]);
      expect(stderr).toEqual([`Somebody is typing. (${DBX_EDITOR_TAB_BUSY_CODE})\n`]);

      stderr = [];
      await run(['select', 'soup', '--json'], refused);
      expect(stdout).toEqual([`${JSON.stringify(refused)}\n`]);
      expect(stderr).toEqual([]);
    });

    it('should print the times to stderr with --time, also when the call fails', async () => {
      const times = /^Question \d+ ms, whole command \d+ ms\n$/;

      await run(['read', '--time']);
      expect(stdout.join('')).toBe(`${dbxEditorTabReplyText(REPLY)}\n`);
      expect(stderr).toEqual([expect.stringMatching(times)]);

      stderr = [];
      await run(['read', '--time'], new Error('no connection'));
      expect(stderr).toEqual([expect.stringMatching(times)]);
    });
  });

  describe('exit codes', () => {
    it.each([
      [DBX_EDITOR_TAB_NONE_CODE, 3],
      [DBX_EDITOR_TAB_GONE_CODE, 3],
      [DBX_EDITOR_TAB_OFF_CODE, 3],
      [DBX_EDITOR_TAB_SILENT_CODE, 5],
      [DBX_EDITOR_TAB_BUSY_CODE, 1],
      [DBX_EDITOR_TAB_BAD_REQUEST_CODE, 1],
      [DBX_EDITOR_TAB_NO_DOCUMENT_CODE, 1],
      [DBX_EDITOR_TAB_NO_SUCH_ADDRESS_CODE, 1],
      [DBX_EDITOR_TAB_ANSWER_LOST_CODE, 1],
      ['A_CODE_NOBODY_KNOWS', 1]
    ])('should end with the refusal %s as %i', async (code, exitCode) => {
      expect(await run(['read'], dbxEditorTabRefused({ code, message: 'Not done.' }))).toBe(exitCode);
      expect(exits).toEqual([exitCode]);
    });

    it('should end with 1 and the usual envelope when the call fails', async () => {
      const error = new CliHttpError({ message: 'Forbidden.', code: 'AUTH_FORBIDDEN', serverCode: 'CALL_MODEL_MISSING_OIDC_SCOPE', status: 403 });

      expect(await run(['read'], error)).toBe(1);
      expect(JSON.parse(stdout.join(''))).toMatchObject({ ok: false, code: 'AUTH_FORBIDDEN', serverCode: 'CALL_MODEL_MISSING_OIDC_SCOPE' });
    });
  });

  describe('with a dump folder', () => {
    let folder: string;

    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), 'editor-tab-'));
    });

    afterEach(() => {
      rmSync(folder, { recursive: true, force: true });
    });

    it.each([[['read']], [['read', '--json']], [['read', '--full']]])('should write nothing to the disk for %j', async (args) => {
      const dumpDir = join(folder, 'dumps');
      configureOutputOptions({ dumpDir, commandPath: ['editor-tab', 'read'] });

      expect(await run(args)).toBe(0);
      expect(stdout.join('')).toContain(MARKER);
      expect(existsSync(dumpDir)).toBe(false);
      expect(readdirSync(folder)).toEqual([]);
    });

    it('should say so when one is asked for', async () => {
      await run(['read', '--dump-dir', folder]);
      expect(stderr).toEqual([expect.stringContaining('--dump-dir')]);
      expect(readdirSync(folder)).toEqual([]);
    });
  });
});
