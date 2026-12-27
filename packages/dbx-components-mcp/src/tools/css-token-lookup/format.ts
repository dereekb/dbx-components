/**
 * Markdown formatter for `dbx_css_token_lookup` output.
 *
 * Four modes:
 *   • single-confident match — one detailed entry block;
 *   • ambiguous (top 3) — disambiguating list;
 *   • browse — a table, or only the names when there are too many;
 *   • no match — a "no confident match" notice, or the filter value that does not exist.
 */

import { createCatalogEntry, type DbxCatalog } from '../_catalog/catalog.js';
import { type TokenEntry, type ScoredTokenMatch, type TokenRegistry } from '@dereekb/dbx-cli';
import { isTokenNamed, parseTokenName, type ResolveTokenInput, type ResolveTokenResult } from './resolve.js';

/**
 * Most tokens a browse shows as a table with values and descriptions. More than that are listed by name only.
 */
const MAX_TABLE_TOKENS = 60;

/**
 * Renders a {@link ResolveTokenResult} as the markdown body returned by the
 * tool.
 *
 * @param registry - The token registry, for the filter values that exist.
 * @param input - The original tool query, used to title the output.
 * @param result - The resolution outcome to render.
 * @returns The markdown body.
 */
export function formatCssTokenLookup(registry: TokenRegistry, input: ResolveTokenInput, result: ResolveTokenResult): string {
  let text: string;
  if (result.matches.length > 0) {
    if (result.browse) {
      text = formatBrowse(input, result.matches);
    } else if (!result.confident && result.matches.length > 1) {
      text = formatAmbiguous(input, result.matches);
    } else {
      text = formatSingle(result.matches[0], input, result.matches.slice(1));
    }
  } else if (!result.browse && input.intent === undefined && input.value === undefined) {
    text = formatNoQuery();
  } else {
    text = formatNoMatch(registry, input);
  }
  return text;
}

function formatSingle(match: ScoredTokenMatch, input: ResolveTokenInput, otherMatches: readonly ScoredTokenMatch[]): string {
  const entry = match.entry;
  const lines: string[] = [`# \`${entry.cssVariable}\``, '', formatHeaderLine(entry), '', `**Use:** \`var(${entry.cssVariable})\``];
  if (entry.scssVariable !== undefined) {
    lines.push(`**SCSS:** \`${entry.scssVariable}\``);
  }
  lines.push('', entry.description);
  appendDefaults(lines, entry);
  if (entry.antiUseNotes !== undefined && entry.antiUseNotes.length > 0) {
    lines.push('', "## Don't use this when", '', entry.antiUseNotes);
  }
  if (entry.utilityClasses !== undefined && entry.utilityClasses.length > 0) {
    const classes = entry.utilityClasses.map((c) => `\`${c}\``).join(', ');
    lines.push('', `## Utility classes`, '', classes);
  }
  if (entry.recommendedPrimitive !== undefined) {
    lines.push('', '## Recommended primitive', '', `Reach for \`${entry.recommendedPrimitive}\` when you'd otherwise hand-roll this token. See \`dbx_ui_lookup topic="${entry.recommendedPrimitive}"\`.`);
  }
  if (entry.seeAlso !== undefined && entry.seeAlso.length > 0) {
    const seeAlso = entry.seeAlso.map((s) => `\`${s}\``).join(', ');
    lines.push('', '## See also', '', seeAlso);
  }
  appendOtherCandidates(lines, otherMatches);
  return lines.join('\n');
}

function appendDefaults(lines: string[], entry: TokenEntry): void {
  if (entry.defaults.light === undefined && entry.defaults.dark === undefined) return;
  lines.push('', '## Default value');
  if (entry.defaults.light !== undefined) {
    lines.push(`- light: \`${entry.defaults.light}\``);
  }
  if (entry.defaults.dark !== undefined) {
    lines.push(`- dark: \`${entry.defaults.dark}\``);
  }
}

function appendOtherCandidates(lines: string[], otherMatches: readonly ScoredTokenMatch[]): void {
  if (otherMatches.length === 0) return;
  lines.push('', '## Other candidates', '');
  for (const candidate of otherMatches) {
    lines.push(`- \`${candidate.entry.cssVariable}\` · ${candidate.entry.role} · score ${candidate.score}`);
  }
}

function formatHeaderLine(entry: TokenEntry): string {
  const parts: string[] = [`**source:** \`${entry.source}\``, `**role:** \`${entry.role}\``];
  if (entry.componentScope !== undefined) parts.push(`**component:** \`${entry.componentScope}\``);
  return parts.join(' · ');
}

function formatAmbiguous(input: ResolveTokenInput, matches: readonly ScoredTokenMatch[]): string {
  const lines: string[] = [`# Top candidates`, '', `Multiple tokens look relevant for the supplied query (${describeQuery(input)}). The candidates are sorted by confidence:`, ''];
  for (const match of matches) {
    lines.push(`## \`${match.entry.cssVariable}\` · score ${match.score}`, '', `${match.entry.description}`, '');
    if (match.entry.defaults.light !== undefined) {
      lines.push(`- light default: \`${match.entry.defaults.light}\``);
    }
    if (match.entry.defaults.dark !== undefined) {
      lines.push(`- dark default: \`${match.entry.defaults.dark}\``);
    }
    if (match.entry.antiUseNotes !== undefined && match.entry.antiUseNotes.length > 0) {
      lines.push('', match.entry.antiUseNotes);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

function formatBrowse(input: ResolveTokenInput, matches: readonly ScoredTokenMatch[]): string {
  const entries = matches.map((match) => match.entry);
  const lines: string[] = [`# Tokens · ${describeQuery(input)} · ${entries.length}`, ''];
  if (entries.length > MAX_TABLE_TOKENS) {
    appendNames(lines, entries);
  } else {
    appendTable(lines, entries);
  }
  return lines.join('\n').trimEnd();
}

function appendTable(lines: string[], entries: readonly TokenEntry[]): void {
  lines.push('| CSS variable | Role | Source | Default | Description |', '| --- | --- | --- | --- | --- |');
  for (const entry of entries) {
    lines.push(`| \`${entry.cssVariable}\` | ${entry.role} | ${entry.source} | ${formatDefaultCell(entry)} | ${escapeCell(entry.description.split('\n')[0])} |`);
  }
}

function formatDefaultCell(entry: TokenEntry): string {
  const { light, dark } = entry.defaults;
  const values = Array.from(new Set([light, dark])).filter((v): v is string => v !== undefined);
  return values.map((value) => `\`${escapeCell(value)}\``).join(' / ');
}

function escapeCell(text: string): string {
  return text.replaceAll('|', String.raw`\|`).replaceAll(/\s+/g, ' ');
}

function appendNames(lines: string[], entries: readonly TokenEntry[]): void {
  lines.push(`Names only, because there are more than ${MAX_TABLE_TOKENS}. Add \`role\`, \`component\` or a \`category\` for the default values and descriptions, or pass a name as \`value\` for one token.`, '');
  for (const [source, ofSource] of groupBy(entries, (entry) => entry.source)) {
    lines.push(`## \`${source}\` (${ofSource.length})`, '');
    for (const [role, ofRole] of groupBy(ofSource, (entry) => entry.role)) {
      lines.push(`**${role}** (${ofRole.length}): ${ofRole.map((entry) => entry.cssVariable).join(', ')}`, '');
    }
  }
}

function groupBy(entries: readonly TokenEntry[], readKey: (entry: TokenEntry) => string): readonly (readonly [string, readonly TokenEntry[]])[] {
  const groups = new Map<string, TokenEntry[]>();
  for (const entry of entries) {
    const key = readKey(entry);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [entry]);
    } else {
      group.push(entry);
    }
  }
  return Array.from(groups).sort(([a], [b]) => a.localeCompare(b));
}

function formatNoQuery(): string {
  return ['# `dbx_css_token_lookup`', '', 'Provide at least one of `intent`, `value`, `role`, `component`, or `category` (use `category="list"` to browse the full catalog).'].join('\n');
}

function formatNoMatch(registry: TokenRegistry, input: ResolveTokenInput): string {
  const { intent, value } = input;
  const unknownFilters = describeUnknownFilters(registry, input);
  const lines = ['# No confident match', '', `No token confidently matched the query (${describeQuery(input)}).`, ''];
  if (unknownFilters.length > 0) {
    lines.push(...unknownFilters);
  } else if (intent === undefined && value === undefined) {
    lines.push('Each filter has tokens, but none passes all of them. Leave one out.');
  } else {
    const name = parseTokenName(value ?? '') ?? parseTokenName(intent ?? '');
    if (name === undefined) {
      lines.push("If this looks like a project-specific brand chrome value, define a project-local SCSS variable in your app's `styles.scss` instead of reaching for a system token.");
    } else if (registry.all.some((entry) => isTokenNamed(entry, name))) {
      lines.push(`The token \`${name}\` exists, but it does not pass the filters. Look it up without them.`);
    } else {
      lines.push(`The catalog has no token named \`${name}\`. Describe what the value is for with \`intent\`, or list the names with \`category="list"\`.`);
    }
  }
  return lines.join('\n');
}

/**
 * Says which filters of the query have a value that no token has, with the values that do exist.
 *
 * @param registry - The token registry.
 * @param input - The query.
 * @returns One line per unknown filter value.
 */
function describeUnknownFilters(registry: TokenRegistry, input: ResolveTokenInput): readonly string[] {
  const { category, role, component } = input;
  const lines: string[] = [];
  if (category !== undefined && category !== 'list' && !registry.bySource.has(category)) {
    lines.push(`- No tokens in category \`${category}\`. Use ${formatOptions(['list', ...Array.from(registry.bySource.keys())])}.`);
  }
  if (role !== undefined && !registry.byRole.has(role)) {
    lines.push(`- No tokens with role \`${role}\`. Use ${formatOptions(registry.byRole.keys())}.`);
  }
  if (component !== undefined && registry.findByComponent(component).length === 0) {
    const components = registry.all.map((entry) => entry.componentScope).filter((scope): scope is string => scope !== undefined);
    lines.push(`- No tokens for component \`${component}\`. Use ${formatOptions(components)}.`);
  }
  return lines;
}

function formatOptions(values: Iterable<string>): string {
  return Array.from(new Set(values))
    .sort((a, b) => a.localeCompare(b))
    .map((value) => `\`${value}\``)
    .join(', ');
}

function describeQuery(input: ResolveTokenInput): string {
  const parts: string[] = [];
  if (input.intent !== undefined) parts.push(`intent="${input.intent}"`);
  if (input.value !== undefined) parts.push(`value="${input.value}"`);
  if (input.role !== undefined) parts.push(`role="${input.role}"`);
  if (input.component !== undefined) parts.push(`component="${input.component}"`);
  if (input.category !== undefined) parts.push(`category="${input.category}"`);
  return parts.join(', ') || '(none)';
}

// MARK: Catalog
/**
 * Lists the CSS tokens for `dbx_search` and `dbx_get`.
 *
 * @param registry - The registry to read.
 * @returns The `css-token` catalog.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createCssTokenCatalog(registry: TokenRegistry): DbxCatalog {
  return {
    name: 'css-token',
    title: 'CSS tokens',
    tool: 'dbx_css_token_lookup',
    load: async () => registry.all.map((entry) => createCatalogEntry({ catalog: 'css-token', key: entry.cssVariable, description: entry.description, aliases: [entry.scssVariable], tags: [entry.role, ...entry.intents], origin: entry.source, render: () => formatSingle({ entry, score: 0 }, {}, []) }))
  };
}
