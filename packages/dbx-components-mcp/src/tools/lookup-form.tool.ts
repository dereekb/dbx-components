/**
 * `dbx_form_lookup` tool factory.
 *
 * Form-domain lookup. Accepts a topic (slug, factory name, `produces` value,
 * tier name, alias, or the literal `'list'`) and a depth and returns markdown
 * documentation for `@dereekb/dbx-form` form entries.
 *
 * Registered via the low-level `server.setRequestHandler('tools/call', ...)`
 * API rather than `McpServer.registerTool` — see the schema-strategy note in
 * `tools/index.ts`. Input validation happens in {@link parseLookupFormArgs}
 * using arktype.
 *
 * The tool is built around a {@link ForgeFieldRegistry} loaded at server
 * startup; tests can drive it via {@link createForgeFieldRegistryFromEntries}.
 */
import type { Tool } from '@modelcontextprotocol/server';
import { type } from 'arktype';
import { FORM_TIER_ORDER, type FormFieldInfo, type FormTier, type ForgeFieldRegistry } from '@dereekb/dbx-cli';
import { resolveTopicAlias } from './form-alias-resolver.js';
import { formatFormFieldEntry, formatFormFieldGroup } from './form-lookup.formatter.js';
import { createCatalogEntry, type DbxCatalog } from './_catalog/catalog.js';
import { catalogEntryId } from './_catalog/catalog-entry.js';
import { lookupCatalogOutcome, type GroupedLookupMatch } from './_lookup.factory.js';
import { toolError, type DbxTool, type ToolResult } from './types.js';

// MARK: Tool registry
/**
 * Tool advertised via `tools/list`. Input schema is plain JSON Schema so the
 * MCP SDK passes it straight through without any zod involvement.
 */
const DBX_FORM_LOOKUP_TOOL: Tool = {
  name: 'dbx_form_lookup',
  description: [
    'Look up @dereekb/dbx-form entries.',
    '',
    'The `topic` accepts:',
    '  • a form registry slug like "text", "date-range-row", "address-group";',
    '  • a form factory name like "dbxForgeTextField";',
    '  • an output primitive like "string", "Date", "RowField" (returns every form entry that produces that primitive);',
    "  • a form tier name (`'field-factory'`, `'field-derivative'`, `'composite-builder'`, `'template-builder'`, `'primitive'`) to list every entry in that tier;",
    '  • the literal `"list"` for the form catalog.',
    '',
    'Form synonyms resolve automatically (e.g. "datepicker" → "date").'
  ].join('\n'),
  inputSchema: {
    type: 'object',
    properties: {
      topic: {
        type: 'string',
        description: 'Slug, factory name, alias, produces value, tier name, or "list".'
      },
      depth: {
        type: 'string',
        enum: ['brief', 'full'],
        description: "Detail level for single-entry hits. Defaults to 'full'.",
        default: 'full'
      }
    },
    required: ['topic']
  }
};

// MARK: Input validation
const LookupFormArgsType = type({
  topic: 'string',
  'depth?': "'brief' | 'full'"
});

/**
 * Parses and validates the caller's args via arktype. Throws a user-facing
 * error string when validation fails — the handler catches and formats it.
 *
 * @param raw - The unvalidated tool arguments from the MCP runtime.
 * @returns The canonical args with `depth` defaulted to `'full'`
 * @throws {TypeError} When `raw` fails the lookup-form args schema (missing `topic` or invalid `depth`).
 */
function parseLookupFormArgs(raw: unknown): { readonly topic: string; readonly depth: 'brief' | 'full' } {
  const parsed = LookupFormArgsType(raw);

  if (parsed instanceof type.errors) {
    throw new TypeError(`Invalid arguments: ${parsed.summary}`);
  }

  return {
    topic: parsed.topic,
    depth: parsed.depth ?? ('full' as const)
  };
}

// MARK: Resolution
type LookupFormMatch = GroupedLookupMatch<FormFieldInfo>;

function resolveCatalogTopic(lowered: string): LookupFormMatch | undefined {
  return lowered === 'list' || lowered === 'catalog' || lowered === 'all' ? { kind: 'catalog' } : undefined;
}

function formatNotFound(normalized: string, candidates: readonly FormFieldInfo[]): string {
  const lines: string[] = [`No form entry matched \`${normalized}\`.`, ''];
  if (candidates.length > 0) {
    lines.push('Did you mean one of these?', '');
    for (const field of candidates) {
      lines.push(`- \`${field.slug}\` → ${field.factoryName} — ${field.description}`);
    }
  } else {
    lines.push('Try `dbx_form_lookup topic="list"` to browse the catalog.');
  }
  return lines.join('\n');
}

// MARK: Factory
/**
 * Configuration for {@link createLookupFormTool}.
 */
export interface CreateLookupFormToolConfig {
  readonly registry: ForgeFieldRegistry;
}

/**
 * Builds the `dbx_form_lookup` tool against a forge-fields registry. Called by
 * {@link registerTools} once the registry has loaded at server startup.
 *
 * @param config - The registry the tool should resolve against.
 * @returns A registered {@link DbxTool} ready to add to the dispatch table.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createLookupFormTool(config: CreateLookupFormToolConfig): DbxTool {
  const { registry } = config;

  function findField(key: string): FormFieldInfo | undefined {
    return registry.findBySlug(key) ?? registry.findByFactoryName(key);
  }

  function resolveTierTopic(lowered: string): LookupFormMatch | undefined {
    return FORM_TIER_ORDER.includes(lowered as FormTier) ? { kind: 'group', title: `Form entries: tier = ${lowered}`, entries: registry.findByTier(lowered as FormTier) } : undefined;
  }

  function resolveDirectFieldTopic(rawTopic: string, lowered: string): LookupFormMatch | undefined {
    const directHit = findField(rawTopic) ?? findField(lowered);
    return directHit ? { kind: 'single', entry: directHit } : undefined;
  }

  function resolveAliasFieldTopic(aliased: string, lowered: string): LookupFormMatch | undefined {
    const aliasHit = aliased === lowered ? undefined : findField(aliased);
    return aliasHit ? { kind: 'single', entry: aliasHit } : undefined;
  }

  function resolveProducesTopic(rawTopic: string): LookupFormMatch | undefined {
    const produces = findProducesMatch(rawTopic);
    return produces ? { kind: 'group', title: `Form entries producing \`${produces}\``, entries: registry.findByProduces(produces) } : undefined;
  }

  /**
   * Resolves a topic string into the best form match.
   *
   * Resolution order:
   *   1. `'list'` → catalog
   *   2. form tier name → form group
   *   3. exact form slug or factory-name match → single form entry
   *   4. form alias → remap and retry slug/factory lookup
   *   5. form `produces` value match → form group
   *   6. fuzzy substring search over form slug/factoryName/description
   *
   * @param rawTopic - The caller-supplied topic, untrimmed.
   * @returns The resolved match describing how to render the response.
   */
  function resolveTopic(rawTopic: string): LookupFormMatch {
    const lowered = rawTopic.trim().toLowerCase();
    const aliased = resolveTopicAlias(rawTopic);
    return resolveCatalogTopic(lowered) ?? resolveTierTopic(lowered) ?? resolveDirectFieldTopic(rawTopic, lowered) ?? resolveAliasFieldTopic(aliased, lowered) ?? resolveProducesTopic(rawTopic) ?? { kind: 'not-found', normalized: aliased, candidates: fuzzyCandidates(aliased) };
  }

  /**
   * Case-insensitive exact match against the catalog of `produces` values.
   * Returns the catalog value with its original casing when found.
   *
   * @param topic - The lookup topic to test against the produces catalog.
   * @returns The matching catalog value with its original casing, or `undefined`
   */
  function findProducesMatch(topic: string): string | undefined {
    const lowered = topic.trim().toLowerCase();
    return registry.producesCatalog.find((v) => v.toLowerCase() === lowered);
  }

  /**
   * Cheap substring-based candidate list used when a topic doesn't resolve.
   * Returns up to five entries whose slug / factory name / description contains
   * the query. Good enough at registry size <100 — revisit if it grows.
   *
   * @param query - The unmatched lookup topic to fuzzy-search.
   * @returns Up to five candidate entries ordered by descending score.
   */
  function fuzzyCandidates(query: string): readonly FormFieldInfo[] {
    const q = query.trim().toLowerCase();
    let result: readonly FormFieldInfo[] = [];
    if (q.length > 0) {
      const scored: { readonly field: FormFieldInfo; readonly score: number }[] = [];
      for (const field of registry.all) {
        const slugHit = field.slug.toLowerCase().includes(q) ? 3 : 0;
        const nameHit = field.factoryName.toLowerCase().includes(q) ? 2 : 0;
        const descHit = field.description.toLowerCase().includes(q) ? 1 : 0;
        const score = slugHit + nameHit + descHit;
        if (score > 0) {
          scored.push({ field, score });
        }
      }
      scored.sort((a, b) => b.score - a.score);
      result = scored.slice(0, 5).map((s) => s.field);
    }
    return result;
  }

  // MARK: Formatting
  function formatCatalog(): string {
    const lines: string[] = ['# Form catalog', '', `${registry.all.length} entries across ${FORM_TIER_ORDER.length} tiers.`, ''];
    for (const tier of FORM_TIER_ORDER) {
      const list = registry.findByTier(tier);
      lines.push(`## ${tier} (${list.length})`, '');
      for (const field of list) {
        lines.push(`- \`${field.slug}\` → ${field.factoryName} · produces \`${field.produces}\``);
      }
      lines.push('');
    }
    lines.push('## Output primitives', '');
    for (const value of registry.producesCatalog) {
      const count = registry.findByProduces(value).length;
      lines.push(`- \`${value}\` (${count})`);
    }
    return lines.join('\n').trimEnd();
  }

  function run(rawArgs: unknown): ToolResult {
    let result: ToolResult;
    try {
      const args = parseLookupFormArgs(rawArgs);
      const match = resolveTopic(args.topic);
      let text: string;
      switch (match.kind) {
        case 'catalog':
          text = formatCatalog();
          break;
        case 'single':
          text = formatFormFieldEntry(match.entry, args.depth);
          break;
        case 'group':
          text = formatFormFieldGroup(match.entries, match.title);
          break;
        case 'not-found':
          text = formatNotFound(match.normalized, match.candidates);
          break;
      }
      const catalog = lookupCatalogOutcome({ match, entries: registry.all, entryId: (field) => catalogEntryId('form', field.slug), topic: args.topic });
      result = { content: [{ type: 'text', text }], catalog };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = toolError(message);
    }
    return result;
  }

  const tool: DbxTool = {
    definition: DBX_FORM_LOOKUP_TOOL,
    run
  };
  return tool;
}

// MARK: Catalog
/**
 * Lists the form fields for `dbx_search` and `dbx_get`.
 *
 * @param registry - The registry to read.
 * @returns The `form` catalog.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createFormCatalog(registry: ForgeFieldRegistry): DbxCatalog {
  return {
    name: 'form',
    title: 'Form fields',
    tool: 'dbx_form_search',
    aliasOf: resolveTopicAlias,
    load: async () => registry.all.map((entry) => createCatalogEntry({ catalog: 'form', key: entry.slug, name: entry.factoryName, description: entry.description, tags: [entry.tier, entry.produces], render: () => formatFormFieldEntry(entry, 'full') }))
  };
}
