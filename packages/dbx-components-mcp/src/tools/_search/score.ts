/**
 * Shared infrastructure for the `dbx_*_search` tool family. Form and model
 * search both:
 *
 *   - accept `query` (string, tokenized on whitespace) and `limit` (number,
 *     capped at a domain MAX_LIMIT)
 *   - tokenize, dedupe, optionally alias-resolve
 *   - score every registry entry against every token
 *   - sort hits by descending match-count, then descending score, then a
 *     domain-specific stable tie-breaker
 *   - slice to the limit, then render
 *
 * Token-match policy is configurable via `tokenMatchMode` (default `'all'`,
 * preserving legacy AND semantics — every token must contribute > 0). Tools
 * that prefer best-effort partial matches (e.g. snapshot-field search) opt
 * in to `'any'`, which accepts entries where at least one token contributes.
 *
 * Per-domain shape — the entry type, the scoring weights, the tie-breaker
 * key, the catalog rendering — varies enough to remain caller-supplied; the
 * helpers here own the rest.
 */

import { type } from 'arktype';
import { catalogOutcome, type CatalogEntryId } from '../_catalog/catalog-entry.js';
import { toolError, type ToolResult } from '../types.js';

const SEARCH_ARGS_TYPE = type({
  query: 'string',
  'limit?': 'number'
});

/**
 * Parsed and clamped form of a search tool's input.
 */
export interface ParsedSearchArgs {
  readonly query: string;
  readonly limit: number;
}

/**
 * Validates and clamps a search tool's raw input. Throws when the query is
 * missing.
 *
 * @param raw - The unvalidated tool arguments from the MCP runtime.
 * @param config - The domain's default/max limit pair.
 * @param config.defaultLimit - Applied when `limit` is omitted from `raw`
 * @param config.maxLimit - Upper bound; values above this clamp down.
 * @returns The parsed args with `limit` clamped to `[1, maxLimit]`
 * @throws {TypeError} When `raw` fails the search args schema (missing `query` or non-numeric `limit`).
 */
export function parseSearchArgs(raw: unknown, config: { readonly defaultLimit: number; readonly maxLimit: number }): ParsedSearchArgs {
  const parsed = SEARCH_ARGS_TYPE(raw);
  if (parsed instanceof type.errors) {
    throw new TypeError(`Invalid arguments: ${parsed.summary}`);
  }
  const rawLimit = parsed.limit ?? config.defaultLimit;
  const limit = Math.max(1, Math.min(config.maxLimit, Math.trunc(rawLimit)));
  const result: ParsedSearchArgs = { query: parsed.query, limit };
  return result;
}

/**
 * One tokenized query word. `display` is what the formatter shows back to
 * the caller (`raw → alias` when an alias resolved, otherwise just `raw`);
 * `raw` and `alias` are what the scorer compares against entries.
 */
export interface QueryToken {
  /**
   * The token as the caller typed it, lowercased and trimmed.
   */
  readonly raw: string;
  /**
   * Aliased form of `raw`. Equal to `raw` when no alias applies.
   */
  readonly alias: string;
  /**
   * Human-readable representation for reports (`raw` or `raw → alias`).
   */
  readonly display: string;
}

/**
 * Splits a query string into deduped, lowercased tokens. When an
 * `aliasResolver` is supplied, each token is paired with its alias and the
 * scorer evaluates `max(score(raw), score(alias))` — the form domain uses
 * this so `"datepicker"` tokens both alias-match `date` slugs and substring-
 * match unrelated entries.
 *
 * @param query - The raw multi-word search query.
 * @param aliasResolver - Optional `(token) => alias-or-same-token`
 * @returns The unique tokens in original-query order.
 */
export function tokenize(query: string, aliasResolver?: (token: string) => string): readonly QueryToken[] {
  const raw = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  const seen = new Set<string>();
  const result: QueryToken[] = [];
  for (const token of raw) {
    if (seen.has(token)) {
      continue;
    }
    seen.add(token);
    const alias = aliasResolver ? aliasResolver(token) : token;
    const display = alias === token ? token : `${token} → ${alias}`;
    result.push({ raw: token, alias, display });
  }
  return result;
}

/**
 * Single ranked search hit. The shared {@link runSearchTool} returns these
 * before passing them to the per-domain formatter, so domain hit types can
 * be derived simply by aliasing `SearchHit<TEntry>`.
 */
export interface SearchHit<TEntry> {
  readonly entry: TEntry;
  readonly score: number;
  readonly matchedTokens: readonly string[];
}

/**
 * Token-match policy for {@link searchEntries}.
 *
 *   - `'all'` (default): an entry is a hit only when every token contributes
 *     > 0 (legacy AND semantics).
 *   - `'any'`: an entry is a hit when at least one token contributes > 0.
 *     Sort prepends descending match-count so full-token matches always rank
 *     above partial-token matches regardless of raw score.
 */
export type TokenMatchMode = 'all' | 'any';

interface ScoreEntryForTokensInput<TEntry> {
  readonly entry: TEntry;
  readonly tokens: readonly QueryToken[];
  readonly scoreFn: (entry: TEntry, token: string) => number;
  readonly mode: TokenMatchMode;
}

function scoreEntryForTokens<TEntry>(input: ScoreEntryForTokensInput<TEntry>): SearchHit<TEntry> | undefined {
  const { entry, tokens, scoreFn, mode } = input;
  const matched: string[] = [];
  let total = 0;
  for (const token of tokens) {
    const rawScore = scoreFn(entry, token.raw);
    const aliasScore = token.alias === token.raw ? 0 : scoreFn(entry, token.alias);
    const score = Math.max(rawScore, aliasScore);
    if (score > 0) {
      total += score;
      matched.push(token.display);
    }
  }
  const minMatch = mode === 'any' ? 1 : tokens.length;
  let hit: SearchHit<TEntry> | undefined;
  if (total > 0 && matched.length >= minMatch) {
    hit = { entry, score: total, matchedTokens: matched };
  }
  return hit;
}

/**
 * Scores every entry against every token. The score is summed; the
 * matched-token display strings (`token` or `token → alias`) are accumulated
 * for the formatter. Token-match policy is controlled by `mode`:.
 *
 *   - `'all'` (default): every token must contribute > 0.
 *   - `'any'`: at least one token must contribute > 0.
 *
 * Hits sort by descending matched-token count first, then descending score,
 * then the domain tie-breaker. The match-count primary key is a no-op in
 * `'all'` mode (every hit has the same count) and ensures full-token matches
 * outrank partial ones in `'any'` mode.
 *
 * @param config - The per-domain scoring configuration.
 * @param config.entries - The registry entries to score.
 * @param config.tokens - The parsed query tokens.
 * @param config.scoreFn - Per-(entry, raw-token) scorer; called twice when an
 *   alias exists (once for raw, once for alias) and the larger score is taken.
 * @param config.tieBreaker - Extracts the lexicographic tie-breaker key.
 * @param config.mode - Token-match policy; defaults to `'all'`
 * @returns Hits sorted by match-count, then score, then `tieBreaker`
 */
export function searchEntries<TEntry>(config: { readonly entries: readonly TEntry[]; readonly tokens: readonly QueryToken[]; readonly scoreFn: (entry: TEntry, token: string) => number; readonly tieBreaker: (entry: TEntry) => string; readonly mode?: TokenMatchMode | undefined }): readonly SearchHit<TEntry>[] {
  const { entries, tokens, scoreFn, tieBreaker, mode = 'all' } = config;
  let result: readonly SearchHit<TEntry>[] = [];
  if (tokens.length > 0) {
    const hits: SearchHit<TEntry>[] = [];
    for (const entry of entries) {
      const hit = scoreEntryForTokens({ entry, tokens, scoreFn, mode });
      if (hit !== undefined) {
        hits.push(hit);
      }
    }
    hits.sort((a, b) => {
      const byMatchCount = b.matchedTokens.length - a.matchedTokens.length;
      let cmp: number;
      if (byMatchCount === 0) {
        const byScore = b.score - a.score;
        if (byScore === 0) {
          cmp = tieBreaker(a.entry).localeCompare(tieBreaker(b.entry));
        } else {
          cmp = byScore;
        }
      } else {
        cmp = byMatchCount;
      }
      return cmp;
    });
    result = hits;
  }
  return result;
}

/**
 * Configuration for {@link runSearchTool}.
 */
export interface SearchToolConfig<TEntry> {
  readonly entries: readonly TEntry[];
  /**
   * Catalog id of an entry, reported in the result's `catalog` outcome.
   */
  readonly entryId: (entry: TEntry) => CatalogEntryId;
  readonly defaultLimit: number;
  readonly maxLimit: number;
  /**
   * Optional alias resolver (form search uses this; model search does not).
   */
  readonly aliasResolver?: (token: string) => string;
  /**
   * Per-(entry, token) scorer. Called once per (raw, alias) pair; the larger
   * score wins.
   */
  readonly scoreEntry: (entry: TEntry, token: string) => number;
  /**
   * Stable tie-breaker — typically the entry's slug or canonical name.
   */
  readonly tieBreaker: (entry: TEntry) => string;
  /**
   * Token-match policy. Defaults to `'all'` (every token must contribute > 0).
   * Set to `'any'` for best-effort partial-match search.
   */
  readonly tokenMatchMode?: TokenMatchMode;
  /**
   * Renders the final report. Receives the raw query, the parsed tokens, and
   * the limited hit list (already trimmed to `args.limit`).
   */
  readonly formatResults: (input: { readonly query: string; readonly tokens: readonly QueryToken[]; readonly hits: readonly SearchHit<TEntry>[] }) => string;
}

/**
 * Runs the shared search pipeline: parse args → tokenize → score → sort →
 * limit → format. Returns the rendered markdown wrapped in a `ToolResult`,
 * or an `isError` result when the args fail validation.
 *
 * @param config - The search tool configuration.
 * @param rawArgs - The unvalidated tool arguments from the MCP runtime.
 * @returns The search tool result.
 */
export function runSearchTool<TEntry>(config: SearchToolConfig<TEntry>, rawArgs: unknown): ToolResult {
  let result: ToolResult;
  try {
    const args = parseSearchArgs(rawArgs, { defaultLimit: config.defaultLimit, maxLimit: config.maxLimit });
    const tokens = tokenize(args.query, config.aliasResolver);
    const ranked = searchEntries<TEntry>({ entries: config.entries, tokens, scoreFn: config.scoreEntry, tieBreaker: config.tieBreaker, mode: config.tokenMatchMode });
    const hits = ranked.slice(0, args.limit);
    const text = config.formatResults({ query: args.query, tokens, hits });
    const catalog = catalogOutcome(
      hits.map((hit) => config.entryId(hit.entry)),
      args.query
    );
    result = { content: [{ type: 'text', text }], catalog };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    result = toolError(message);
  }
  return result;
}
