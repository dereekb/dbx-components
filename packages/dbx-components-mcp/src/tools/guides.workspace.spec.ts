/**
 * Checks the guides the packages of this repository ship, the way the server
 * reads them.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type LoadPackageRefsResult } from '@dereekb/dbx-cli';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadServerContext } from '../server.js';
import { createGuideCatalog } from './_catalog/guide-catalog.js';
import { callDbxTool, createDbxTools } from './index.js';
import { type DbxTool } from './types.js';

const WORKSPACE_ROOT = resolve(fileURLToPath(import.meta.url), '../../../../..');

/**
 * A tool name, with the arguments behind it when it is written as a call:
 * `dbx_css_token_lookup value="#fff" role="surface"`. The names of dbx-claude
 * skills start with `dbx__` and are not tools.
 */
const TOOL_CALL_PATTERN = /\b(dbx_(?!_)[a-z0-9_]+)(\*?)((?:\s+[a-zA-Z_]+=(?:"[^"]*"|\[[^\]]*\]|[^\s`]+))*)/g;

/**
 * Lists the tools and arguments a text names that do not exist.
 *
 * @param text - The text of a guide.
 * @param tools - The tools of the server.
 * @returns Each problem as it is written in the text.
 */
function findUnknownToolCalls(text: string, tools: readonly DbxTool[]): readonly string[] {
  return Array.from(text.matchAll(TOOL_CALL_PATTERN)).flatMap(([, name, wildcard, args]) => {
    const matches = tools.map((tool) => tool.definition).filter((x) => (wildcard ? x.name.startsWith(name) : x.name === name));
    const known = new Set(matches.flatMap((x) => Object.keys(x.inputSchema.properties ?? {})));
    const unknownArgs = Array.from(args.matchAll(/\s([a-zA-Z_]+)=/g), ([, arg]) => arg).filter((arg) => !known.has(arg));
    return matches.length === 0 ? [`${name}${wildcard}`] : unknownArgs.map((arg) => `${name} ${arg}=`);
  });
}

describe('guides of this repository', () => {
  let loaded: LoadPackageRefsResult;
  let tools: readonly DbxTool[];

  beforeAll(async () => {
    const context = await loadServerContext({ cwd: WORKSPACE_ROOT, quiet: true, onPackageRefsLoaderResult: (result) => (loaded = result) });
    tools = createDbxTools(context.tools);
  });

  it('should be read without a warning', () => {
    expect(loaded.warnings).toEqual([]);
    expect(loaded.refs.map((ref) => ref.name)).toContain('package-refs');
  });

  it('should each be returned by its id', async () => {
    const problems: string[] = [];
    for (const { id } of await createGuideCatalog(loaded.refs).load()) {
      const { catalog, isError } = await callDbxTool(tools, 'dbx_get', { id });
      if (isError || JSON.stringify(catalog) !== JSON.stringify({ served: [id] }) || /[\s,]/.test(id)) {
        problems.push(id);
      }
    }
    expect(problems).toEqual([]);
  });

  it('should name only tools and arguments that exist', () => {
    const problems = loaded.refs.flatMap((ref) => Object.entries({ 'REF.md': ref.content, ...ref.docs }).flatMap(([doc, content]) => findUnknownToolCalls(content, tools).map((problem) => `${ref.name}/${doc}: ${problem}`)));
    expect(problems).toEqual([]);
  });

  it('should answer one search for an encoded array field with the factories and the model guide', async () => {
    const { catalog } = await callDbxTool(tools, 'dbx_search', { query: 'encoded array field' });
    expect(catalog?.served).toEqual(expect.arrayContaining(['model-snapshot-field/firestore-encoded-array', 'model-snapshot-field/firestore-object-array', 'guide/dbx-new-model/model-definition#choosing-a-field-factory-for-an-array']));
  });

  it.each([
    ['`dbx_css_token_lookup value="#fff" role="surface"`', []],
    ['Any `dbx_route_*` tool, and the skill dbx__guide__x.', []],
    ['`dbx_search query="a" areas=["css", "model"]`', []],
    ['`dbx_css_token_lookup value="#fff" colour=red`', ['dbx_css_token_lookup colour=']],
    ['`dbx_model_store_scaffold model_name="Thing" model_kind="x"`', ['dbx_model_store_scaffold model_kind=']],
    ['Use dbx_css_lookup and `dbx_paint_*`.', ['dbx_css_lookup', 'dbx_paint_*']]
  ])('should notice what does not exist in %s', (text, problems) => {
    expect(findUnknownToolCalls(text, tools)).toEqual(problems);
  });
});
