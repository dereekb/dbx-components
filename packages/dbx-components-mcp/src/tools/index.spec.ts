import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadServerContext, type DbxComponentsMcpServerContext } from '../server.js';
import { CATALOG_META_KEY, catalogEntryId } from './_catalog/catalog-entry.js';
import { callDbxTool, createDbxTools } from './index.js';
import { toCallToolResult, type DbxTool, type ToolResult } from './types.js';

interface McpAnswer {
  readonly text: string;
  readonly blocks: number;
  readonly served: readonly string[] | undefined;
  readonly missed: string | undefined;
}

describe('dbx tool dispatch', () => {
  let cwd: string;
  let context: DbxComponentsMcpServerContext;
  let tools: readonly DbxTool[];

  beforeAll(async () => {
    // An empty folder: only the bundled registries load, with no app config.
    cwd = mkdtempSync(join(tmpdir(), 'dbx-components-mcp-tools-'));
    context = await loadServerContext({ cwd, quiet: true });
    tools = createDbxTools(context.tools);
  });

  afterAll(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  function call(name: string, args: unknown): Promise<ToolResult> {
    return callDbxTool(tools, name, args);
  }

  /**
   * What an MCP client receives.
   *
   * @param name - The tool to call.
   * @param args - The tool arguments.
   * @returns The text for the model, and the catalog outcome from the metadata.
   */
  async function callOverMcp(name: string, args: unknown): Promise<McpAnswer> {
    const { content, _meta } = toCallToolResult(await call(name, args));
    const outcome = _meta?.[CATALOG_META_KEY] as { readonly served?: readonly string[]; readonly missed?: string } | undefined;
    return { text: content.map((block) => (block.type === 'text' ? block.text : '')).join('\n'), blocks: content.length, served: outcome?.served, missed: outcome?.missed };
  }

  it('should list each tool once', () => {
    const names = tools.map((tool) => tool.definition.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.slice(0, 2)).toEqual(['dbx_search', 'dbx_get']);
    expect(names).toContain('dbx_css_token_lookup');
    expect(names).toContain('dbx_ui_smell_check');
  });

  it('should answer an unknown tool with an error and no catalog outcome', async () => {
    const result = await call('dbx_not_a_tool', {});
    expect(result.isError).toBe(true);
    expect(toCallToolResult(result)).not.toHaveProperty('_meta');
  });

  describe('served entries', () => {
    it.each([
      ['dbx_pipe_lookup', { topic: 'cutText' }, 'pipe/cut-text'],
      ['dbx_util_lookup', { topic: 'cutString' }, 'util/cut-string'],
      ['dbx_ui_lookup', { topic: 'dbx-section' }, 'ui/section'],
      ['dbx_form_lookup', { topic: 'text' }, 'form/text'],
      ['dbx_action_lookup', { topic: 'ActionContextStore' }, 'action/action-context-store'],
      ['dbx_model_lookup', { topic: 'sf', scope: 'upstream' }, 'model/StorageFile'],
      ['dbx_semantic_type_lookup', { name: 'EmailAddress' }, 'semantic-type/EmailAddress'],
      ['dbx_css_class_lookup', { name: '.dbx-flex-fill-0' }, 'css-utility/dbx-flex-fill-0'],
      ['dbx_explain_rule', { code: 'model_collection_type_wrong_generic' }, 'rule/MODEL_COLLECTION_TYPE_WRONG_GENERIC']
    ])('should be in the metadata of %s and not in its text', async (name, args, id) => {
      const { text, blocks, served } = await callOverMcp(name, args);
      expect(served).toEqual([id]);
      expect(blocks).toBe(1);
      expect(text).not.toContain('served:');
    });

    it.each([
      ['dbx_ui_search', { query: 'section' }, 'ui/section'],
      ['dbx_form_search', { query: 'date' }, 'form/'],
      ['dbx_model_search', { query: 'StorageFile', scope: 'upstream' }, 'model/StorageFile'],
      ['dbx_semantic_type_search', { query: 'email' }, 'semantic-type/'],
      ['dbx_css_token_lookup', { intent: 'card radius' }, 'css-token/--']
    ])('should start with the best hit of %s', async (name, args, expected) => {
      const { served } = await callOverMcp(name, args);
      expect(served?.[0].startsWith(expected)).toBe(true);
    });

    it('should be in the order of the hits', async () => {
      const { text, served } = await callOverMcp('dbx_util_search', { query: 'expiration' });
      const shown = Array.from(text.matchAll(/^## `([^`]+)`/gm), (match) => `util/${match[1]}`);
      expect(shown.length).toBeGreaterThan(1);
      expect(served).toEqual(Array.from(new Set(shown)));
    });

    it('should name every entry of a long list', async () => {
      const { served } = await callOverMcp('dbx_util_lookup', { topic: 'list' });
      expect(served?.length).toBeGreaterThan(50);
    });

    it.each([
      ['every token of the catalog', { category: 'list' }, 400],
      ['every token of a role', { role: 'radius' }, 20],
      ['every token of a component', { component: 'list' }, 50]
    ])('should name %s that a browse lists', async (_label, args, atLeast) => {
      const { text, served = [] } = await callOverMcp('dbx_css_token_lookup', args);
      expect(served.length).toBeGreaterThan(atLeast);
      expect(served.filter((id) => !text.includes(id.slice('css-token/'.length)))).toEqual([]);
    });

    it('should start with the token that a lookup names', async () => {
      const { served } = await callOverMcp('dbx_css_token_lookup', { value: '--dbx-padding-3' });
      expect(served?.[0]).toBe('css-token/--dbx-padding-3');
    });

    it('should name the smells before what their fixes recommend', async () => {
      const { served = [] } = await callOverMcp('dbx_ui_smell_check', { scss: '.a { color: rgba(0, 0, 0, 0.6); }' });
      const firstOther = served.findIndex((id) => !id.startsWith('rule/'));
      expect(firstOther).toBeGreaterThan(0);
      expect(served[firstOther]).toBe('css-token/--mat-sys-on-surface-variant');
      expect(served.slice(firstOther).some((id) => id.startsWith('rule/'))).toBe(false);
    });
  });

  describe('missed query', () => {
    it.each([
      ['dbx_pipe_lookup', { topic: 'zzz-nothing' }, 'zzz-nothing'],
      ['dbx_pipe_search', { query: 'zzz nothing' }, 'zzz nothing'],
      ['dbx_ui_lookup', { topic: 'zzz-nothing' }, 'zzz-nothing'],
      ['dbx_semantic_type_lookup', { name: 'ZzzNothing' }, 'ZzzNothing'],
      ['dbx_css_token_lookup', { intent: 'zzz\n nothing' }, 'zzz nothing'],
      ['dbx_css_token_lookup', { value: '--dbx-zzz' }, '--dbx-zzz'],
      ['dbx_css_token_lookup', { component: 'zzz' }, 'zzz'],
      ['dbx_css_token_lookup', { category: 'zzz' }, 'zzz'],
      ['dbx_css_class_lookup', { name: 'dbx-zzz' }, 'dbx-zzz'],
      ['dbx_explain_rule', { code: 'ZZZ_NOTHING' }, 'ZZZ_NOTHING']
    ])('should be in the metadata of %s and not in its text', async (name, args, expected) => {
      const { text, blocks, served, missed } = await callOverMcp(name, args);
      expect(missed).toBe(expected);
      expect(served).toBeUndefined();
      expect(blocks).toBe(1);
      expect(text).not.toContain('missed:');
    });

    it('should report a miss when a rule lookup only has candidates', async () => {
      const result = await call('dbx_explain_rule', { code: 'WRONG_GENERIC' });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('candidate');
      expect(result.catalog).toEqual({ missed: 'WRONG_GENERIC' });
    });
  });

  describe('no outcome', () => {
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
      expect(toCallToolResult(await call(name, args))).not.toHaveProperty('_meta');
    });
  });

  it('should keep a JSON answer parseable', async () => {
    const { text, served } = await callOverMcp('dbx_explain_rule', { code: 'MODEL_COLLECTION_TYPE_WRONG_GENERIC', format: 'json' });
    expect(() => JSON.parse(text)).not.toThrow();
    expect(served).toEqual(['rule/MODEL_COLLECTION_TYPE_WRONG_GENERIC']);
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
