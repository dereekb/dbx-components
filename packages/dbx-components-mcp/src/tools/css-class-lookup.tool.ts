/**
 * `dbx_css_class_lookup` tool.
 *
 * Combined-mode lookup over the dbx-web (and downstream-app) CSS-utility-
 * class catalog. Mirrors `dbx_css_token_lookup` for tokens — a single tool
 * call accepts:
 *
 * - `name`         exact selector / slug match (`.dbx-flex-fill-0` or
 *                  `dbx-flex-fill-0`)
 * - `declarations` raw CSS declarations to reverse-search ("am I
 *                  reinventing an existing utility?")
 * - `intent`       plain-English intent ("vertical stack with gap")
 * - `role`         filter (`layout` / `flex` / `text` / `spacing` /
 *                  `state` / `interaction` / `misc`)
 * - `category`     `"list"` for the full catalog, or one source slug to
 *                  browse just that source's utilities
 *
 * Reads from a {@link CssUtilityRegistry} supplied at construction time —
 * the server bootstrap composes it from the bundled
 * `dereekb-dbx-web.css-utilities.mcp.generated.json` plus any external
 * manifests declared in `dbx-mcp.config.json`.
 */
import type { Tool } from '@modelcontextprotocol/server';
import { type } from 'arktype';
import { CSS_UTILITY_ROLES, type CssUtilityEntry, type CssUtilityRegistry, type ScoredCssUtilityMatch } from '@dereekb/dbx-cli';
import { createCatalogEntry, type DbxCatalog } from './_catalog/catalog.js';
import { catalogEntryId, catalogOutcome, type CatalogEntryId } from './_catalog/catalog-entry.js';
import { toolError, type DbxTool, type ToolResult } from './types.js';

// MARK: Tool advertisement
const DBX_CSS_CLASS_LOOKUP_TOOL: Tool = {
  name: 'dbx_css_class_lookup',
  description: [
    'Forward + reverse lookup over the dbx-web (and downstream-app) CSS-utility-class catalog.',
    '',
    'Pass any combination of:',
    '  • `name` — exact selector or slug (`.dbx-flex-fill-0`, `dbx-flex-fill-0`);',
    '  • `declarations` — raw CSS to reverse-search ("display: flex; align-items: center; gap: 8px");',
    '  • `intent` — plain-English intent ("horizontal flex bar", "vertical stack with gap");',
    '  • `role` — `layout` / `flex` / `text` / `spacing` / `state` / `interaction` / `color` / `text-color` / `surface` / `size` / `radius` / `misc`;',
    '  • `category` — `"list"` for the full catalog, or a source slug (`@dereekb/dbx-web`, `<app>`);',
    '  • `parent` — list / scope-search to children of a parent slug (e.g. `dbx-list-two-line-item`);',
    '  • `includeChildren` — set `true` to surface child utilities in browse / declarations / intent results (children are hidden by default).',
    '',
    'Child utilities are utilities annotated with `/// @parent <parent-slug>`. They are hidden from list / search / intent results by default to keep output focused on top-level primitives. Use `parent="<slug>"` to pull just one parent\'s children, or `includeChildren=true` to include children alongside top-level entries. `name` lookups always resolve children directly.',
    '',
    'Compound utilities (rules defined as descendant chains, e.g. `.dbx-list-no-item-padding .dbx-list > .dbx-list-content … { padding: 0 }`) are cataloged keyed on their FIRST flat class — that is the host class consumers add to their HTML. The full descendant chain is preserved as `selectorContext` and rendered as "Use inside" so the usage context (e.g. "must be applied within a `.dbx-list`") is not lost.',
    '',
    'Component-owned classes (e.g. `.dbx-icon-tile` ↔ `DbxIconTileComponent`, `.dbx-step-block-badge` ↔ `DbxStepBlockComponent`) are surfaced with `component` + `scope: "component-class"`. The catalog includes them so their CSS-variable surface is discoverable; the rendered output names the owning component and warns against applying the class to arbitrary markup.',
    '',
    'Token capture: every `var(--name, …)` reference in a rule\'s declarations is surfaced as `tokensRead` ("override these to customize"); every `--name: value` declaration the rule emits is surfaced as `tokensSet` ("this rule overrides these on descendants"). Useful for understanding how to customize a component via its CSS variables without re-reading the SCSS.',
    '',
    'Families: one SCSS loop makes several classes (`.dbx-pt0` to `.dbx-pt5`, `.dbx-warn` and the other theme colors). Lists show them in one row, and each class can be looked up by `name`.',
    '',
    'Returns the canonical host selector, file:line provenance, parsed declarations, intent, role, scope, owning component (when present), tokens read/set, see-also, parent slug, optional descendant-chain context, and any anti-use note. Reverse-search results include matched/extra/missing property breakdown. Rendered parent entries also list their registered children.'
  ].join('\n'),
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Exact selector or slug to look up.' },
      declarations: { type: 'string', description: 'Raw CSS declarations to reverse-search.' },
      intent: { type: 'string', description: 'Plain-English intent.' },
      role: { type: 'string', enum: [...CSS_UTILITY_ROLES], description: 'Utility-role filter.' },
      category: { type: 'string', description: '"list" for the full catalog, or a source slug.' },
      parent: { type: 'string', description: 'List or scope-search to children of this parent slug.' },
      includeChildren: { type: 'boolean', description: 'Include child utilities in results (default false).' }
    }
  }
};

/**
 * Most rows listed when an intent matches more than one utility. A family is one row.
 */
const MAX_AMBIGUOUS_MATCHES = 5;

// MARK: Input validation
const CssClassLookupArgs = type({
  'name?': 'string',
  'declarations?': 'string',
  'intent?': 'string',
  'role?': 'string',
  'category?': 'string',
  'parent?': 'string',
  'includeChildren?': 'boolean'
});

interface ParsedArgs {
  readonly name?: string | undefined;
  readonly declarations?: string | undefined;
  readonly intent?: string | undefined;
  readonly role?: string | undefined;
  readonly category?: string | undefined;
  readonly parent?: string | undefined;
  readonly includeChildren?: boolean | undefined;
}

function parseArgs(raw: unknown): ParsedArgs {
  const parsed = CssClassLookupArgs(raw);
  if (parsed instanceof type.errors) {
    throw new TypeError(`Invalid arguments: ${parsed.summary}`);
  }
  return {
    name: parsed.name,
    declarations: parsed.declarations,
    intent: parsed.intent,
    role: parsed.role,
    category: parsed.category,
    parent: parsed.parent,
    includeChildren: parsed.includeChildren
  };
}

// MARK: Tool factory
/**
 * Input to {@link createCssClassLookupTool}.
 */
export interface CreateCssClassLookupToolInput {
  /**
   * Css-utility registry the tool reads from.
   */
  readonly registry: CssUtilityRegistry;
}

/**
 * Creates the `dbx_css_class_lookup` tool wired to the supplied registry.
 *
 * @param input - The registry the tool reads from.
 * @returns A {@link DbxTool} ready to register with the dispatcher.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createCssClassLookupTool(input: CreateCssClassLookupToolInput): DbxTool {
  const { registry } = input;
  const run = (rawArgs: unknown): ToolResult => {
    let tool: ToolResult;
    try {
      const args = parseArgs(rawArgs);
      const { text, entries } = renderResponse(registry, args);
      const catalog = catalogOutcome(entries.map(cssUtilityEntryId), args.name ?? args.declarations ?? args.intent ?? args.parent ?? args.role ?? args.category);
      tool = { content: [{ type: 'text', text }], catalog };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      tool = toolError(message);
    }
    return tool;
  };
  return { definition: DBX_CSS_CLASS_LOOKUP_TOOL, run };
}

// MARK: Rendering
/**
 * A rendered response plus the utilities it shows, main answer first.
 */
interface RenderedCssUtilities {
  readonly text: string;
  readonly entries: readonly CssUtilityEntry[];
}

function cssUtilityClassName(entry: CssUtilityEntry): string {
  return entry.selector.replace(/^\./, '');
}

/**
 * Catalog id of a utility: the class the consumer writes, not the slug.
 *
 * @param entry - The utility to identify.
 * @returns The `css-utility/<class>` id.
 */
function cssUtilityEntryId(entry: CssUtilityEntry): CatalogEntryId {
  return catalogEntryId('css-utility', cssUtilityClassName(entry));
}

/**
 * One line of a list: a utility, or all classes of one SCSS loop.
 */
interface CssUtilityRow {
  /**
   * The entry the row is about. For a family, the member that matched best.
   */
  readonly lead: CssUtilityEntry;
  /**
   * All entries of the row, the lead first.
   */
  readonly entries: readonly CssUtilityEntry[];
}

/**
 * Puts the classes of one family in one row, at the place of its first member.
 *
 * @param registry - The registry that knows the families.
 * @param entries - The entries to list, in order.
 * @returns The rows, in the order of the entries.
 */
function groupIntoRows(registry: CssUtilityRegistry, entries: readonly CssUtilityEntry[]): readonly CssUtilityRow[] {
  const listed = new Set<CssUtilityEntry>();
  const rows: CssUtilityRow[] = [];
  for (const lead of entries) {
    if (!listed.has(lead)) {
      const row = readFamilyRow(registry, lead);
      row.entries.forEach((entry) => listed.add(entry));
      rows.push(row);
    }
  }
  return rows;
}

function readFamilyRow(registry: CssUtilityRegistry, lead: CssUtilityEntry): CssUtilityRow {
  return { lead, entries: [lead, ...registry.findFamilyOf(lead).filter((entry) => entry !== lead)] };
}

function formatRow(row: CssUtilityRow): string {
  const { lead, entries } = row;
  const intent = lead.intent === undefined ? '' : ` — ${lead.intent}`;
  return `- ${formatSelectors(entries)} (${lead.role ?? 'misc'})${intent}`;
}

function formatSelectors(entries: readonly CssUtilityEntry[]): string {
  return entries.map((entry) => `\`${entry.selector}\``).join(', ');
}

/**
 * Renders one utility in full.
 *
 * @param registry - The registry to read the family and the children from.
 * @param entry - The utility to render.
 * @returns The text, and the utility followed by its family and its children.
 */
function renderSingle(registry: CssUtilityRegistry, entry: CssUtilityEntry): RenderedCssUtilities {
  return { text: renderEntry({ entry, registry }), entries: [...readFamilyRow(registry, entry).entries, ...registry.findChildrenOf(entry.slug)] };
}

function renderResponse(registry: CssUtilityRegistry, args: ParsedArgs): RenderedCssUtilities {
  let result: RenderedCssUtilities;
  if (args.name !== undefined) {
    result = renderByName(registry, args);
  } else if (args.declarations !== undefined) {
    result = renderByDeclarations(registry, args);
  } else if (args.intent !== undefined) {
    result = renderByIntent(registry, args);
  } else if (args.parent !== undefined) {
    result = renderByParent(registry, args);
  } else if (args.category !== undefined || args.role !== undefined) {
    result = renderBrowse(registry, args);
  } else {
    result = { text: renderNoQuery(), entries: [] };
  }
  return result;
}

function renderByName(registry: CssUtilityRegistry, args: ParsedArgs): RenderedCssUtilities {
  const name = args.name ?? '';
  const entry = registry.findByName(name);
  let result: RenderedCssUtilities;
  if (entry === undefined) {
    result = { text: `# No match for \`${name}\`\n\nNo utility class registered under that selector or slug. The catalog lists documented classes only, so a class can exist in the CSS without an entry here.`, entries: [] };
  } else {
    result = renderSingle(registry, entry);
  }
  return result;
}

function renderByDeclarations(registry: CssUtilityRegistry, args: ParsedArgs): RenderedCssUtilities {
  const matches = registry.searchByDeclarations(args.declarations ?? '', {
    role: args.role,
    parent: args.parent,
    includeChildren: args.includeChildren
  });
  let text: string;
  let entries: readonly CssUtilityEntry[] = [];
  if (matches.length === 0) {
    text = `# No utility-class matches for declarations\n\n\`\`\`css\n${args.declarations ?? ''}\n\`\`\`\n\nThe equivalency engine did not find a confident match. Consider whether the rule should compose existing utilities (\`.dbx-flex-bar\`, \`.dbx-flex-fill\`, …) or if it is genuinely feature-specific.`;
  } else {
    const top = matches[0];
    const others = matches.slice(1);
    text = renderEntry({ entry: top.entry, scored: top, otherMatches: others, registry });
    const [, ...family] = readFamilyRow(registry, top.entry).entries;
    entries = [...matches.map((match) => match.entry), ...family, ...registry.findChildrenOf(top.entry.slug)];
  }
  return { text, entries };
}

function renderByIntent(registry: CssUtilityRegistry, args: ParsedArgs): RenderedCssUtilities {
  const matches = registry.findByIntent(args.intent ?? '', {
    role: args.role,
    parent: args.parent,
    includeChildren: args.includeChildren
  });
  const rows = groupIntoRows(
    registry,
    matches.map((match) => match.entry)
  );
  let result: RenderedCssUtilities;
  if (rows.length === 0) {
    result = { text: `# No utility-class matches for intent "${args.intent ?? ''}"\n\nTry \`declarations\` with a CSS sketch instead, or \`category="list"\` to browse the catalog.`, entries: [] };
  } else if (rows.length === 1) {
    result = renderSingle(registry, rows[0].lead);
  } else {
    const shown = rows.slice(0, MAX_AMBIGUOUS_MATCHES);
    result = { text: ['# Multiple utility classes match', '', ...shown.map(formatRow)].join('\n'), entries: shown.flatMap((row) => row.entries) };
  }
  return result;
}

function renderByParent(registry: CssUtilityRegistry, args: ParsedArgs): RenderedCssUtilities {
  const parent = args.parent ?? '';
  const children = registry.findChildrenOf(parent);
  const parentEntry = registry.findByName(parent);
  let text: string;
  let entries: readonly CssUtilityEntry[] = [];
  if (children.length === 0) {
    const lines: string[] = [`# No children registered under \`${parent}\``, ''];
    if (parentEntry === undefined) {
      lines.push(`No utility class is registered under that slug, and no children reference it. Check the slug spelling, or list the catalog with \`category="list"\`.`);
    } else {
      lines.push(`The parent utility \`${parentEntry.selector}\` exists but has no annotated children. Mark related helpers with \`/// @parent ${parent}\` to group them.`);
    }
    text = lines.join('\n');
  } else {
    const lines: string[] = [`# Children of \`${parent}\` (${children.length})`, ''];
    if (parentEntry !== undefined) {
      const intent = parentEntry.intent === undefined ? '' : ` — ${parentEntry.intent}`;
      lines.push(`Parent: \`${parentEntry.selector}\`${intent}`, '');
    }
    const rows = groupIntoRows(registry, children);
    lines.push(...rows.map(formatRow));
    text = lines.join('\n');
    const listed = rows.flatMap((row) => row.entries);
    entries = parentEntry === undefined ? listed : [...listed, parentEntry];
  }
  return { text, entries };
}

function renderBrowse(registry: CssUtilityRegistry, args: ParsedArgs): RenderedCssUtilities {
  const candidates = pickBrowseCandidates(registry, args);
  const includeChildren = args.includeChildren === true;
  const visible = includeChildren ? candidates : candidates.filter((entry) => entry.parent === undefined);

  let result: RenderedCssUtilities;
  if (visible.length === 0) {
    result = { text: renderEmptyBrowse(registry, candidates, includeChildren), entries: [] };
  } else {
    const rows = groupIntoRows(registry, visible);
    result = { text: renderBrowseList({ rows, count: visible.length, includeChildren }), entries: rows.flatMap((row) => row.entries) };
  }
  return result;
}

function pickBrowseCandidates(registry: CssUtilityRegistry, args: ParsedArgs): readonly CssUtilityEntry[] {
  let candidates: readonly CssUtilityEntry[];
  if (args.category !== undefined && args.category !== 'list') {
    candidates = registry.bySource.get(args.category) ?? [];
  } else if (args.role === undefined) {
    candidates = registry.all;
  } else {
    candidates = registry.byRole.get(args.role) ?? [];
  }
  return candidates;
}

function renderEmptyBrowse(registry: CssUtilityRegistry, candidates: readonly CssUtilityEntry[], includeChildren: boolean): string {
  let text: string;
  if (candidates.length > 0 && !includeChildren) {
    text = `# No top-level utilities found\n\nThe filtered set has ${candidates.length} entr${candidates.length === 1 ? 'y' : 'ies'}, but every entry is a child utility. Pass \`includeChildren=true\` to surface them, or use \`parent="<slug>"\` to scope to a specific parent.`;
  } else {
    text = `# No utilities found\n\nThe registry has ${registry.all.length} entr${registry.all.length === 1 ? 'y' : 'ies'} across ${registry.loadedSources.length} source(s): ${registry.loadedSources.join(', ') || '(none)'}.`;
  }
  return text;
}

interface RenderBrowseListInput {
  readonly rows: readonly CssUtilityRow[];
  /**
   * Number of utilities in the rows.
   */
  readonly count: number;
  readonly includeChildren: boolean;
}

function renderBrowseList(input: RenderBrowseListInput): string {
  const { rows, count, includeChildren } = input;
  const heading = includeChildren ? `# CSS utilities (${count})` : `# CSS utilities (${count} top-level)`;
  const lines = rows.map((row) => {
    const parentTag = row.lead.parent === undefined ? '' : ` ↳ parent: \`${row.lead.parent}\``;
    return `${formatRow(row)}${parentTag}`;
  });
  return [heading, '', ...lines].join('\n');
}

function renderNoQuery(): string {
  return [
    '# `dbx_css_class_lookup`',
    '',
    'Pass at least one of: `name`, `declarations`, `intent`, `role`, `category="list"`, or `parent="<slug>"`.',
    '',
    'Examples:',
    '- `name=".dbx-flex-fill-0"` — exact lookup.',
    '- `declarations="display:flex; align-items:center; gap:8px"` — equivalency search.',
    '- `intent="horizontal flex bar"` — intent match.',
    '- `category="list"` — browse the entire catalog (top-level only by default).',
    '- `parent="dbx-list-two-line-item"` — list a parent\'s helper utilities.',
    '- `includeChildren=true` — include child utilities alongside top-level entries.'
  ].join('\n');
}

interface RenderEntryInput {
  readonly entry: CssUtilityEntry;
  readonly scored?: ScoredCssUtilityMatch;
  readonly otherMatches?: readonly ScoredCssUtilityMatch[];
  readonly registry?: CssUtilityRegistry;
}

function renderEntry(input: RenderEntryInput): string {
  const { entry, scored, otherMatches = [], registry } = input;
  const lines: string[] = [`# \`${entry.selector}\``];
  appendEntryHeader(lines, entry);
  appendEntryBasicMetadata(lines, entry);
  appendEntryFamily(lines, entry, registry);
  appendEntryDeclarations(lines, entry);
  appendEntryTokensSection(lines, { tokens: entry.tokensRead, heading: '## Tokens read', intro: 'Override these CSS variables to customize the rule:' });
  appendEntryTokensSection(lines, { tokens: entry.tokensSet, heading: '## Tokens set', intro: 'These CSS variables are declared by this rule and cascade to descendants:' });
  appendEntryMatchDiff(lines, scored);
  if (entry.antiUse !== undefined) {
    lines.push('', "## Don't use when", '', entry.antiUse);
  }
  if (entry.seeAlso !== undefined && entry.seeAlso.length > 0) {
    const list = entry.seeAlso.map((s) => `\`${s}\``).join(', ');
    lines.push('', '## See also', '', list);
  }
  appendEntryChildren(lines, entry, registry);
  if (entry.since !== undefined) {
    lines.push('', `*Since: ${entry.since}*`);
  }
  appendEntryOtherMatches(lines, otherMatches);
  return lines.join('\n');
}

function appendEntryHeader(lines: string[], entry: CssUtilityEntry): void {
  const headerBits: string[] = [];
  if (entry.role !== undefined) headerBits.push(`role: ${entry.role}`);
  if (entry.scope !== undefined) headerBits.push(`scope: ${entry.scope}`);
  headerBits.push(`source: ${entry.source}`, `${entry.file}:${entry.line}`);
  lines.push(`*${headerBits.join(' · ')}*`, '');
}

function appendEntryBasicMetadata(lines: string[], entry: CssUtilityEntry): void {
  if (entry.intent !== undefined) {
    lines.push(`**Intent:** ${entry.intent}`);
  }
  if (entry.component !== undefined) {
    lines.push(`**Component:** \`${entry.component}\``);
  }
  if (entry.scope === 'component-class') {
    lines.push("**Heads up:** this is a component-owned class. It's cataloged so its CSS variables are discoverable, but apply it via the owning component rather than adding the class to arbitrary markup.");
  }
  if (entry.parent !== undefined) {
    lines.push(`**Parent:** \`${entry.parent}\``);
  }
  if (entry.selectorContext !== undefined) {
    lines.push(`**Use inside:** \`${entry.selectorContext}\``);
  }
}

function appendEntryFamily(lines: string[], entry: CssUtilityEntry, registry: CssUtilityRegistry | undefined): void {
  const family = registry?.findFamilyOf(entry) ?? [];
  if (family.length > 1) {
    lines.push(`**Family:** ${formatSelectors(family)}`);
  }
}

function appendEntryDeclarations(lines: string[], entry: CssUtilityEntry): void {
  // Render the full compound chain when present so consumers can see the
  // exact rule head; flat utilities just show the host selector.
  const ruleHead = entry.selectorContext ?? entry.selector;
  lines.push('', '## Declarations', '', '```css', `${ruleHead} {`);
  for (const decl of entry.declarations) {
    lines.push(`  ${decl.property}: ${decl.value};`);
  }
  lines.push('}', '```');
}

function appendEntryTokensSection(lines: string[], input: { tokens: readonly string[] | undefined; heading: string; intro: string }): void {
  const { tokens, heading, intro } = input;
  if (tokens === undefined || tokens.length === 0) return;
  lines.push('', heading, '', intro, '');
  for (const token of tokens) {
    lines.push(`- \`${token}\``);
  }
}

function appendEntryMatchDiff(lines: string[], scored: ScoredCssUtilityMatch | undefined): void {
  if (scored === undefined) return;
  const score = (scored.score * 100).toFixed(0);
  lines.push('', '## Match diff', '', `Match score: ${score}%`);
  if (scored.matchedProperties.length > 0) {
    lines.push(`- matched: ${formatPropList(scored.matchedProperties)}`);
  }
  if (scored.extraEntryProperties.length > 0) {
    lines.push(`- extra on entry: ${formatPropList(scored.extraEntryProperties)}`);
  }
  if (scored.missingInputProperties.length > 0) {
    lines.push(`- missing from input: ${formatPropList(scored.missingInputProperties)}`);
  }
}

function appendEntryChildren(lines: string[], entry: CssUtilityEntry, registry: CssUtilityRegistry | undefined): void {
  const children = registry === undefined ? [] : registry.findChildrenOf(entry.slug);
  if (registry !== undefined && children.length > 0) {
    lines.push('', `## Children (${children.length})`, '', ...groupIntoRows(registry, children).map(formatRow));
  }
}

function appendEntryOtherMatches(lines: string[], otherMatches: readonly ScoredCssUtilityMatch[]): void {
  if (otherMatches.length === 0) return;
  lines.push('', '## Other candidates', '');
  for (const other of otherMatches) {
    const score = (other.score * 100).toFixed(0);
    lines.push(`- \`${other.entry.selector}\` (${score}%)`);
  }
}

function formatPropList(props: readonly string[]): string {
  const parts: string[] = [];
  for (const p of props) {
    parts.push(`\`${p}\``);
  }
  return parts.join(', ');
}

// MARK: Catalog
/**
 * Lists the utility classes. The key is the class, so entries that share one have the same id for `dbx_search` and `dbx_get`.
 *
 * @param registry - The registry to read.
 * @returns The `css-utility` catalog.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createCssUtilityCatalog(registry: CssUtilityRegistry): DbxCatalog {
  return {
    name: 'css-utility',
    title: 'CSS classes',
    tool: 'dbx_css_class_lookup',
    load: async () => registry.all.map((entry) => createCatalogEntry({ catalog: 'css-utility', key: cssUtilityClassName(entry), name: entry.selector, description: entry.intent ?? '', aliases: [entry.slug], tags: [entry.role], origin: entry.file, render: () => renderEntry({ entry, registry }) }))
  };
}
