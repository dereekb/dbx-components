import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadServerContext, type DbxComponentsMcpServerContext } from '../server.js';
import { catalogEntryId } from './_catalog/catalog-entry.js';
import { callDbxTool, createDbxTools } from './index.js';
import { toCallToolResult, type DbxTool, type ToolResult } from './types.js';

const CATALOG_LINE = /^(served|missed): /;

describe('dbx tool dispatch', () => {
  let cwd: string;
  let context: DbxComponentsMcpServerContext;
  let tools: readonly DbxTool[];

  beforeAll(async () => {
    // An empty folder: only the bundled registries load, with no app config.
    cwd = mkdtempSync(join(tmpdir(), 'dbx-components-mcp-tools-'));
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    context = await loadServerContext({ cwd });
    stderr.mockRestore();
    tools = createDbxTools(context.tools);
  });

  afterAll(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  function call(name: string, args: unknown): Promise<ToolResult> {
    return callDbxTool(tools, name, args);
  }

  /**
   * Text blocks the MCP client receives.
   *
   * @param name - The tool to call.
   * @param args - The tool arguments.
   * @returns The text of every content block, in order.
   */
  async function callForTexts(name: string, args: unknown): Promise<readonly string[]> {
    const { content } = toCallToolResult(await call(name, args));
    return content.map((block) => (block.type === 'text' ? block.text : ''));
  }

  it('should list each tool once', () => {
    const names = tools.map((tool) => tool.definition.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('dbx_css_token_lookup');
    expect(names).toContain('dbx_ui_smell_check');
  });

  it('should answer an unknown tool with an error and no catalog line', async () => {
    const result = await call('dbx_not_a_tool', {});
    expect(result.isError).toBe(true);
    expect(toCallToolResult(result).content).toHaveLength(1);
  });

  describe('served line', () => {
    it.each([
      ['dbx_pipe_lookup', { topic: 'cutText' }, 'served: pipe/cut-text'],
      ['dbx_util_lookup', { topic: 'cutString' }, 'served: util/cut-string'],
      ['dbx_ui_lookup', { topic: 'dbx-section' }, 'served: ui/section'],
      ['dbx_form_lookup', { topic: 'text' }, 'served: form/text'],
      ['dbx_action_lookup', { topic: 'ActionContextStore' }, 'served: action/action-context-store'],
      ['dbx_model_lookup', { topic: 'sf', scope: 'upstream' }, 'served: model/StorageFile'],
      ['dbx_semantic_type_lookup', { name: 'EmailAddress' }, 'served: semantic-type/EmailAddress'],
      ['dbx_css_class_lookup', { name: '.dbx-flex-fill-0' }, 'served: css-utility/dbx-flex-fill-0'],
      ['dbx_explain_rule', { code: 'model_collection_type_wrong_generic' }, 'served: rule/MODEL_COLLECTION_TYPE_WRONG_GENERIC']
    ])('should be the last block of %s', async (name, args, expected) => {
      const texts = await callForTexts(name, args);
      expect(texts).toHaveLength(2);
      expect(texts[0]).not.toMatch(CATALOG_LINE);
      expect(texts[1]).toBe(expected);
    });

    it.each([
      ['dbx_ui_search', { query: 'section' }, 'served: ui/section, '],
      ['dbx_form_search', { query: 'date' }, 'served: form/'],
      ['dbx_model_search', { query: 'StorageFile', scope: 'upstream' }, 'served: model/StorageFile'],
      ['dbx_semantic_type_search', { query: 'email' }, 'served: semantic-type/'],
      ['dbx_css_token_lookup', { intent: 'card radius' }, 'served: css-token/--']
    ])('should start with the best hit of %s', async (name, args, expected) => {
      const texts = await callForTexts(name, args);
      expect(texts).toHaveLength(2);
      expect(texts[1].startsWith(expected)).toBe(true);
    });

    it('should list the ids in the order of the hits', async () => {
      const texts = await callForTexts('dbx_util_search', { query: 'expiration' });
      const shown = Array.from(texts[0].matchAll(/^## `([^`]+)`/gm), (match) => `util/${match[1]}`);
      expect(shown.length).toBeGreaterThan(1);
      expect(texts[1]).toBe(`served: ${Array.from(new Set(shown)).join(', ')}`);
    });

    it('should count the entries of a long list', async () => {
      const texts = await callForTexts('dbx_util_lookup', { topic: 'list' });
      const parts = texts[1].split(', ');
      expect(parts).toHaveLength(51);
      expect(parts[50]).toMatch(/^\+\d+$/);
    });

    it('should name the smells before what their fixes recommend', async () => {
      const texts = await callForTexts('dbx_ui_smell_check', { scss: '.a { color: rgba(0, 0, 0, 0.6); }' });
      expect(texts).toHaveLength(2);
      expect(texts[1]).toMatch(/^served: rule\/[\w-]+(, rule\/[\w-]+)*, css-token\/--mat-sys-on-surface-variant/);
    });
  });

  describe('missed line', () => {
    it.each([
      ['dbx_pipe_lookup', { topic: 'zzz-nothing' }, 'missed: zzz-nothing'],
      ['dbx_pipe_search', { query: 'zzz nothing' }, 'missed: zzz nothing'],
      ['dbx_ui_lookup', { topic: 'zzz-nothing' }, 'missed: zzz-nothing'],
      ['dbx_semantic_type_lookup', { name: 'ZzzNothing' }, 'missed: ZzzNothing'],
      ['dbx_css_token_lookup', { intent: 'zzz\n nothing' }, 'missed: zzz nothing'],
      ['dbx_css_class_lookup', { name: 'dbx-zzz' }, 'missed: dbx-zzz'],
      ['dbx_explain_rule', { code: 'ZZZ_NOTHING' }, 'missed: ZZZ_NOTHING']
    ])('should be the last block of %s', async (name, args, expected) => {
      const texts = await callForTexts(name, args);
      expect(texts).toHaveLength(2);
      expect(texts[1]).toBe(expected);
    });

    it('should report a miss when a rule lookup only has candidates', async () => {
      const result = await call('dbx_explain_rule', { code: 'WRONG_GENERIC' });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('candidate');
      expect(result.catalog).toEqual({ missed: 'WRONG_GENERIC' });
    });
  });

  describe('no line', () => {
    it.each([
      ['bad arguments', 'dbx_pipe_lookup', {}],
      ['a call that only gets the usage text', 'dbx_css_token_lookup', {}],
      ['a call that only gets the usage text', 'dbx_css_class_lookup', {}],
      ['a clean smell check', 'dbx_ui_smell_check', { scss: '.a { display: block; }' }],
      ['the store-shape guide', 'dbx_model_lookup', { topic: 'shapes', scope: 'upstream' }],
      ['the semantic-type summary', 'dbx_semantic_type_lookup', { name: 'catalog' }],
      // The input can be a JWT, so it must never be repeated.
      ['the token decoder', 'dbx_auth_token_explain', { token: 'not-a-jwt' }]
    ])('should follow %s (%s)', async (_label, name, args) => {
      const texts = await callForTexts(name, args);
      expect(texts).toHaveLength(1);
      expect(texts[0]).not.toMatch(CATALOG_LINE);
    });
  });

  it('should keep the first block of a JSON answer parseable', async () => {
    const [json, line] = await callForTexts('dbx_explain_rule', { code: 'MODEL_COLLECTION_TYPE_WRONG_GENERIC', format: 'json' });
    expect(() => JSON.parse(json)).not.toThrow();
    expect(line).toBe('served: rule/MODEL_COLLECTION_TYPE_WRONG_GENERIC');
  });

  it('should have no space and no comma in any id of the bundled catalogs', async () => {
    const lists: readonly (readonly [string, unknown])[] = [
      ['dbx_ui_lookup', { topic: 'list' }],
      ['dbx_form_lookup', { topic: 'list' }],
      ['dbx_action_lookup', { topic: 'list' }],
      ['dbx_pipe_lookup', { topic: 'list' }],
      ['dbx_filter_lookup', { topic: 'list' }],
      ['dbx_util_lookup', { topic: 'list' }],
      ['dbx_model_snapshot_field_lookup', { topic: 'list' }],
      ['dbx_model_firebase_index_lookup', { topic: 'list' }],
      ['dbx_model_lookup', { topic: 'models', scope: 'upstream' }],
      ['dbx_css_class_lookup', { category: 'list', includeChildren: true }],
      ['dbx_explain_rule', {}]
    ];
    const ids: string[] = [];
    for (const [name, args] of lists) {
      const { catalog } = await call(name, args);
      const served = catalog !== undefined && 'served' in catalog ? catalog.served : [];
      expect(served.length, name).toBeGreaterThan(0);
      ids.push(...served);
    }
    const { tokenRegistry, semanticTypeRegistry } = context.tools;
    ids.push(...(tokenRegistry?.all ?? []).map((entry) => catalogEntryId('css-token', entry.cssVariable)), ...(semanticTypeRegistry?.all ?? []).map((entry) => catalogEntryId('semantic-type', entry.name)));
    expect(ids.filter((id) => !/^[a-z-]+\/[^\s,]+$/.test(id))).toEqual([]);
  });
});
