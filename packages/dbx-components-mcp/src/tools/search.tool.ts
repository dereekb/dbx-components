/**
 * `dbx_search`: one query over every catalog of the server.
 *
 * The answer is a short list of ids per catalog. `dbx_get` returns the entry
 * behind an id.
 */
import type { Tool } from '@modelcontextprotocol/server';
import { cutString } from '@dereekb/util';
import { type } from 'arktype';
import { isCatalogInArea, listCatalogAreas, normalizeCatalogArea } from './_catalog/catalog-areas.js';
import { catalogOutcome } from './_catalog/catalog-entry.js';
import { type CatalogIndex, type CatalogSearchGroup } from './_catalog/catalog-index.js';
import { type DbxCatalog, type DbxCatalogEntry } from './_catalog/catalog.js';
import { type SearchHit } from './_search/score.js';
import { toolError, type DbxTool, type ToolResult } from './types.js';

// MARK: Limits
interface SearchLimits {
  readonly limitPerCatalog: number;
  readonly limit: number;
}

const ALL_AREAS_LIMITS: SearchLimits = { limitPerCatalog: 3, limit: 15 };
const CHOSEN_AREAS_LIMITS: SearchLimits = { limitPerCatalog: 10, limit: 40 };
const MAX_SUMMARY_LENGTH = 160;

// MARK: Input
const SearchArgsType = type({
  query: 'string',
  'areas?': 'string[]'
});

function searchToolDefinition(areas: readonly string[]): Tool {
  return {
    name: 'dbx_search',
    description: [
      'Search everything dbx-components has to offer in one call: form fields, UI components, Firestore models and snapshot fields, actions, pipes, filters, utilities, semantic types, CSS tokens and classes, auth claims, examples, file conventions, validation rules, and the guides the installed `@dereekb/*` packages ship. Start here when you do not know which `dbx_*` tool to ask.',
      '',
      'Returns the best entries of each catalog with their ids. Pass an id to `dbx_get` for the full entry.',
      '',
      'Not included, because they need an app folder: routes, test fixtures, API calls and assets. Use `dbx_route_*`, `dbx_model_fixture_*`, `dbx_model_api_*` and `dbx_asset_*` for those.'
    ].join('\n'),
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'A few keywords or a name, e.g. "encoded array field", "--dbx-primary-color" or "dbxForgeTextField". An entry must match at least half of the words.' },
        areas: { type: 'array', items: { type: 'string' }, description: `Search only these areas, with more hits each: ${areas.join(', ')}. \`css\` stands for all \`css-…\` catalogs, \`model\` for \`model\` and all \`model-…\` ones, and so on.` }
      },
      required: ['query']
    },
    _meta: { 'anthropic/alwaysLoad': true }
  };
}

/**
 * Picks the catalogs of the given areas.
 *
 * @param catalogs - All catalogs.
 * @param areas - The areas as given. The shell passes `a,b` as one value.
 * @returns The catalogs, all of them when no area was given.
 * @throws {TypeError} When an area covers no catalog.
 */
function pickCatalogs(catalogs: readonly DbxCatalog[], areas: readonly string[]): readonly DbxCatalog[] {
  const unknown = areas.filter((area) => !catalogs.some((catalog) => isCatalogInArea(area, catalog.name)));
  if (unknown.length > 0) {
    const unknownText = unknown.map((area) => `\`${area}\``).join(', ');
    throw new TypeError(`Unknown area: ${unknownText}. Areas: ${listCatalogAreas(catalogs.map((catalog) => catalog.name)).join(', ')}.`);
  }
  return areas.length === 0 ? catalogs : catalogs.filter((catalog) => areas.some((area) => isCatalogInArea(area, catalog.name)));
}

// MARK: Formatting
function formatHit(hit: SearchHit<DbxCatalogEntry>): string {
  const { id, name, summary } = hit.entry;
  const nameText = id.endsWith(`/${name}`) ? '' : ` · \`${name}\``;
  const summaryText = summary.length > 0 ? ` — ${cutString(summary, MAX_SUMMARY_LENGTH)}` : '';
  return `- \`${id}\`${nameText} · matched: ${hit.matchedTokens.join(', ')}${summaryText}`;
}

function formatGroup({ catalog, hits, total }: CatalogSearchGroup): string {
  const count = hits.length < total ? `${hits.length} of ${total}, more with \`${catalog.tool}\`` : `${total}`;
  return [`## ${catalog.title} (${count})`, '', ...hits.map(formatHit)].join('\n');
}

function formatSearchResults(query: string, groups: readonly CatalogSearchGroup[]): string {
  const shown = groups.filter((group) => group.hits.length > 0);
  const hidden = groups.filter((group) => group.hits.length === 0);
  const sections = [`# Search: \`${query}\``, ...shown.map(formatGroup)];
  if (hidden.length > 0) {
    const hiddenText = hidden.map(({ catalog, total }) => `${catalog.name} (${total})`).join(', ');
    sections.push(`Weaker matches, shown when you pass their \`areas\`: ${hiddenText}.`);
  }
  sections.push(`→ \`dbx_get id="${shown[0].hits[0].entry.id}"\` for the full entry.`);
  return sections.join('\n\n');
}

// MARK: Tool factory
/**
 * Input to {@link createSearchTool}.
 */
export interface CreateSearchToolInput {
  /**
   * The catalogs to search, shared with `dbx_get`.
   */
  readonly index: CatalogIndex;
}

/**
 * Creates the `dbx_search` tool.
 *
 * @param input - The index to search.
 * @returns A {@link DbxTool} ready to register with the dispatcher.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createSearchTool(input: CreateSearchToolInput): DbxTool {
  const { index } = input;

  async function run(rawArgs: unknown): Promise<ToolResult> {
    let result: ToolResult;
    try {
      const args = SearchArgsType(rawArgs);
      if (args instanceof type.errors) {
        throw new TypeError(`Invalid arguments: ${args.summary}`);
      }
      const query = args.query.replaceAll(/\s+/g, ' ').trim();
      if (query.length === 0) {
        throw new TypeError('Invalid arguments: query must not be empty');
      }
      const areas = (args.areas ?? [])
        .flatMap((area) => area.split(','))
        .map(normalizeCatalogArea)
        .filter((area) => area.length > 0);
      const catalogs = pickCatalogs(index.catalogs, areas);
      const groups = await index.search({ query, catalogs, ...(areas.length > 0 ? CHOSEN_AREAS_LIMITS : ALL_AREAS_LIMITS) });
      const text = groups.length > 0 ? formatSearchResults(query, groups) : [`Nothing matched \`${query}\`.`, '', 'Try fewer or more general words, or the name of the export.'].join('\n');
      const catalog = catalogOutcome(
        groups.flatMap((group) => group.hits.map((hit) => hit.entry.id)),
        query
      );
      result = { content: [{ type: 'text', text }], catalog };
    } catch (error) {
      result = toolError(error instanceof Error ? error.message : String(error));
    }
    return result;
  }

  return { definition: searchToolDefinition(listCatalogAreas(index.catalogs.map((catalog) => catalog.name))), run };
}
