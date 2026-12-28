/**
 * `dbx_get`: the full text of one catalog entry, by its id.
 */
import type { Tool } from '@modelcontextprotocol/server';
import { type } from 'arktype';
import { catalogOutcome } from './_catalog/catalog-entry.js';
import { type CatalogIndex } from './_catalog/catalog-index.js';
import { type DbxCatalog, type DbxCatalogEntry } from './_catalog/catalog.js';
import { toolError, type DbxTool, type ToolResult } from './types.js';

const MAX_SUGGESTIONS = 5;

const GetArgsType = type({
  id: 'string'
});

function getToolDefinition(catalogNames: readonly string[]): Tool {
  return {
    name: 'dbx_get',
    description: [
      'Get the full entry behind an id from `dbx_search`: signature, inputs, description and example.',
      '',
      `An id is \`<catalog>/<name>\`, e.g. \`form/text\`, \`css-token/--dbx-primary-color\` or \`model/StorageFile\`. The name can also be the export, class or selector. Catalogs: ${catalogNames.join(', ')}.`,
      '',
      'A guide is `guide/<name>`, `guide/<name>/<sub-doc>`, or one of these with `#<section>`. A long guide returns its intro and the list of its sections. Guides name each other without the `guide/`.'
    ].join('\n'),
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The id of the entry, e.g. "model-snapshot-field/firestore-encoded-array".' }
      },
      required: ['id']
    },
    _meta: { 'anthropic/alwaysLoad': true }
  };
}

// MARK: Formatting
function formatEntries(entries: readonly DbxCatalogEntry[]): string {
  const [first] = entries;
  return entries.length === 1 ? first.render() : [`${entries.length} entries go by this id.`, ...entries.map((entry) => [`From \`${entry.origin ?? entry.id}\`:`, entry.render()].join('\n\n'))].join('\n\n---\n\n');
}

function formatNotFound(id: string, catalog: DbxCatalog, similar: readonly DbxCatalogEntry[]): string {
  const ids = Array.from(new Set(similar.map((entry) => entry.id)));
  const lines = [`No entry with the id \`${id}\`.`, ''];
  if (ids.length > 0) {
    lines.push('Did you mean one of these?', '', ...ids.map((x) => `- \`${x}\``));
  } else {
    lines.push(`Search for it: \`dbx_search query="…" areas=["${catalog.name}"]\`.`);
  }
  return lines.join('\n');
}

// MARK: Tool factory
/**
 * Input to {@link createGetTool}.
 */
export interface CreateGetToolInput {
  /**
   * The catalogs to read, shared with `dbx_search`.
   */
  readonly index: CatalogIndex;
}

/**
 * Creates the `dbx_get` tool.
 *
 * @param input - The index to read.
 * @returns A {@link DbxTool} ready to register with the dispatcher.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createGetTool(input: CreateGetToolInput): DbxTool {
  const { index } = input;
  const catalogNames = index.catalogs.map((catalog) => catalog.name);

  /**
   * Splits an id at its first slash.
   *
   * @param id - The id as given.
   * @returns The catalog, and the name to look for in it.
   * @throws {TypeError} When the id does not start with the name of a catalog.
   */
  function readId(id: string): { readonly catalog: DbxCatalog; readonly key: string } {
    const separator = id.indexOf('/');
    const catalogName = id.slice(0, Math.max(0, separator)).toLowerCase();
    const catalog = index.catalogs.find((x) => x.name === catalogName);
    const key = id.slice(separator + 1);
    if (catalog === undefined || key.length === 0) {
      throw new TypeError(`\`${id}\` is not an id. An id is \`<catalog>/<name>\`, and \`dbx_search\` finds the id for a name. Catalogs: ${catalogNames.join(', ')}.`);
    }
    return { catalog, key };
  }

  async function run(rawArgs: unknown): Promise<ToolResult> {
    let result: ToolResult;
    try {
      const args = GetArgsType(rawArgs);
      if (args instanceof type.errors) {
        throw new TypeError(`Invalid arguments: ${args.summary}`);
      }
      const id = args.id.trim();
      const { catalog, key } = readId(id);
      const entries = await index.find(catalog, key);
      const text = entries.length > 0 ? formatEntries(entries) : formatNotFound(id, catalog, await index.suggest(catalog, key, MAX_SUGGESTIONS));
      result = {
        content: [{ type: 'text', text }],
        ...(entries.length > 0 ? {} : { isError: true }),
        catalog: catalogOutcome(
          entries.map((entry) => entry.id),
          id
        )
      };
    } catch (error) {
      result = toolError(error instanceof Error ? error.message : String(error));
    }
    return result;
  }

  return { definition: getToolDefinition(catalogNames), run };
}
