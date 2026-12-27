/**
 * CSS-utility-class runtime registry wrapper.
 *
 * Wraps the raw {@link LoadCssUtilityManifestsResult} produced by the
 * css-utilities loader with domain-friendly accessors so
 * `dbx_css_class_lookup` does not have to walk Maps directly.
 *
 * The registry is loaded once at server startup and passed into the tool
 * factories. Tests can construct a registry from any `CssUtilityEntry`
 * array via {@link createCssUtilityRegistryFromEntries} to drive the tool
 * without touching disk.
 *
 * Equivalency engine: `searchByDeclarations` parses a raw CSS declaration
 * string into a property→value map and scores every entry by Jaccard
 * (intersection / union) plus a structural-property weighting. The
 * structural set (`display`, `flex`, `flex-direction`, `align-items`,
 * `justify-content`, `gap`, `grid-template-columns`) is weighted higher
 * because matching on those usually means the same layout intent;
 * matching on padding/margin alone is rarely interesting on its own.
 *
 * Intent search: `findByIntent` matches the words of the query against the
 * class name and the intent of every entry, see {@link scoreIntentWords}.
 */

import type { LoadCssUtilityManifestsResult } from '../manifest/css-utilities-loader.js';
import type { CssUtilityEntry } from '../manifest/css-utilities-schema.js';

// MARK: Public types
/**
 * One scored candidate produced by the equivalency search.
 */
export interface ScoredCssUtilityMatch {
  readonly entry: CssUtilityEntry;
  readonly score: number;
  readonly matchedProperties: readonly string[];
  readonly extraEntryProperties: readonly string[];
  readonly missingInputProperties: readonly string[];
}

/**
 * Optional knobs accepted by `searchByDeclarations`. `limit` defaults to 5,
 * `minScore` defaults to 0.05. Child utilities (entries with a `parent`
 * slug) are filtered out by default; pass `includeChildren: true` to
 * include them, or pass an explicit `parent` slug to scope the search to a
 * specific parent's children.
 */
export interface SearchByDeclarationsOptions {
  readonly limit?: number | undefined;
  readonly minScore?: number | undefined;
  readonly role?: string | undefined;
  readonly parent?: string | undefined;
  readonly includeChildren?: boolean | undefined;
}

/**
 * Optional knobs accepted by `findByIntent`. Mirrors the child-filter
 * semantics of {@link SearchByDeclarationsOptions}.
 */
export interface FindByIntentOptions {
  readonly role?: string | undefined;
  readonly parent?: string | undefined;
  readonly includeChildren?: boolean | undefined;
}

/**
 * Domain-friendly read API over a merged css-utility manifest set. All
 * accessors return readonly arrays sorted by `slug` so tool output stays
 * deterministic across runs.
 */
export interface CssUtilityRegistry {
  readonly all: readonly CssUtilityEntry[];
  readonly loadedSources: readonly string[];
  readonly bySource: ReadonlyMap<string, readonly CssUtilityEntry[]>;
  readonly byRole: ReadonlyMap<string, readonly CssUtilityEntry[]>;
  readonly byParent: ReadonlyMap<string, readonly CssUtilityEntry[]>;
  /**
   * Returns the first entry whose `selector` or `slug` matches the
   * supplied name. Accepts both `.dbx-flex-fill-0` and `dbx-flex-fill-0`
   * — the leading dot is normalised away.
   */
  findByName(name: string): CssUtilityEntry | undefined;
  /**
   * Returns the children registered under the supplied parent slug,
   * sorted by slug. Empty when the parent has no children (or does not
   * exist).
   */
  findChildrenOf(parent: string): readonly CssUtilityEntry[];
  /**
   * Returns the entries that come from the same SCSS rule as the supplied
   * one, itself included, sorted by slug. A rule in an SCSS loop gives one
   * entry per class (`.dbx-pt0` to `.dbx-pt5`); any other rule gives one.
   */
  findFamilyOf(entry: CssUtilityEntry): readonly CssUtilityEntry[];
  /**
   * Returns scored candidates whose class name or `intent` has more than
   * half of the words of the query, best match first. Children (entries with a `parent` slug)
   * are excluded by default; pass `includeChildren: true` to include them,
   * or pass an explicit `parent` slug to scope to that parent's children.
   */
  findByIntent(query: string, options?: FindByIntentOptions): readonly ScoredCssUtilityMatch[];
  /**
   * Equivalency search — parses a raw CSS declaration string into a
   * property→value map, scores every entry, returns the top-N candidates.
   * Child entries are excluded by default; see {@link SearchByDeclarationsOptions}.
   */
  searchByDeclarations(rawCss: string, options?: SearchByDeclarationsOptions): readonly ScoredCssUtilityMatch[];
}

// MARK: Internal helpers
const STRUCTURAL_PROPERTIES: ReadonlySet<string> = new Set(['display', 'flex', 'flex-direction', 'flex-wrap', 'align-items', 'align-content', 'justify-content', 'justify-items', 'gap', 'row-gap', 'column-gap', 'grid-template-columns', 'grid-template-rows', 'grid-auto-flow', 'min-width']);

interface EntryDeclarationIndex {
  readonly entry: CssUtilityEntry;
  readonly map: ReadonlyMap<string, string>;
}

function buildEntryDeclarationIndex(entries: readonly CssUtilityEntry[]): readonly EntryDeclarationIndex[] {
  return entries.map((entry) => {
    const map = new Map<string, string>();
    for (const decl of entry.declarations) {
      // First-write wins so duplicate declarations don't break matching.
      if (!map.has(decl.property)) {
        map.set(decl.property, normalizeValue(decl.value));
      }
    }
    return { entry, map };
  });
}

/**
 * Brings a declaration value to the form values are compared in. `!important` is dropped: it says how a class wins, not what it does.
 *
 * @param raw - The value as written.
 * @returns The value to compare.
 */
function normalizeValue(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s*!\s*important$/, '')
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/\s*,\s*/g, ',');
}

/**
 * Parses a raw CSS declaration string (e.g. `"display: flex; gap: 8px;"`)
 * into a property→value map. Lowercases properties; trims and collapses
 * whitespace in values; drops empty pairs.
 *
 * @param raw - The declaration string to parse.
 * @returns The parsed property→value map (lowercased keys)
 */
export function parseDeclarations(raw: string): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  const stripped = raw.replaceAll(/\/\*[\s\S]*?\*\//g, '').replaceAll(/\/\/.*$/gm, '');
  const segments = stripped.split(';');
  for (const segment of segments) {
    const trimmed = segment.trim();
    if (trimmed.length === 0) continue;
    const colonIndex = trimmed.indexOf(':');
    if (colonIndex <= 0) continue;
    const property = trimmed.slice(0, colonIndex).trim().toLowerCase();
    const value = normalizeValue(trimmed.slice(colonIndex + 1));
    if (property.length === 0 || value.length === 0) continue;
    if (!result.has(property)) {
      result.set(property, value);
    }
  }
  return result;
}

interface ScoreResult {
  readonly score: number;
  readonly matched: readonly string[];
  readonly extraEntry: readonly string[];
  readonly missingInput: readonly string[];
}

interface PropTally {
  readonly matched: string[];
  readonly extraEntry: string[];
  readonly missingInput: string[];
  weightedIntersect: number;
  weightedUnion: number;
}

interface TallyPropInput {
  readonly tally: PropTally;
  readonly prop: string;
  readonly inputValue: string | undefined;
  readonly entryValue: string | undefined;
}

/**
 * Updates the running tally with one property's contribution to the
 * intersect/union/matched/extra/missing buckets.
 *
 * @param input - Tally to mutate plus the property + per-side values.
 */
function tallyProp(input: TallyPropInput): void {
  const { tally, prop, inputValue, entryValue } = input;
  const weight = STRUCTURAL_PROPERTIES.has(prop) ? 2 : 1;
  if (inputValue !== undefined && entryValue !== undefined) {
    tally.weightedUnion += weight;
    if (inputValue === entryValue) {
      tally.weightedIntersect += weight;
      tally.matched.push(prop);
    }
  } else if (inputValue !== undefined) {
    tally.weightedUnion += weight;
    tally.missingInput.push(prop);
  } else if (entryValue !== undefined) {
    tally.weightedUnion += weight;
    tally.extraEntry.push(prop);
  }
}

function scoreAgainstEntry(input: ReadonlyMap<string, string>, entry: ReadonlyMap<string, string>): ScoreResult {
  const tally: PropTally = { matched: [], extraEntry: [], missingInput: [], weightedIntersect: 0, weightedUnion: 0 };
  const allProps = new Set<string>([...Array.from(input.keys()), ...Array.from(entry.keys())]);
  for (const prop of allProps) {
    tallyProp({ tally, prop, inputValue: input.get(prop), entryValue: entry.get(prop) });
  }
  tally.matched.sort((a, b) => a.localeCompare(b));
  tally.extraEntry.sort((a, b) => a.localeCompare(b));
  tally.missingInput.sort((a, b) => a.localeCompare(b));
  let score = tally.weightedUnion === 0 ? 0 : tally.weightedIntersect / tally.weightedUnion;
  // Penalise empty input vs non-empty entry (would otherwise score 0).
  // Boost when every entry property matches (entry is a strict subset of input).
  if (tally.matched.length === entry.size && entry.size > 0) {
    score += 0.1;
  }
  return { score, matched: tally.matched, extraEntry: tally.extraEntry, missingInput: tally.missingInput };
}

// MARK: Construction
/**
 * Builds a {@link CssUtilityRegistry} from a loader result. Single sorted-by-
 * slug copy, plus pre-computed source/role buckets.
 *
 * @param loaded - The merged registry returned by `loadCssUtilityManifests`
 * @returns A domain-friendly read API over the merged entries.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createCssUtilityRegistry(loaded: LoadCssUtilityManifestsResult): CssUtilityRegistry {
  const entries = Array.from(loaded.entries.values());
  return createCssUtilityRegistryFromEntries({ entries, loadedSources: loaded.loadedSources });
}

/**
 * Builds a {@link CssUtilityRegistry} from a raw entry array. Used by tests
 * and by callers that want to drive the tool without going through the
 * loader pipeline.
 *
 * @param input - The entries plus the source labels to advertise.
 * @param input.entries - The full entry list (will be sorted by slug)
 * @param input.loadedSources - Source labels reported via `registry.loadedSources`
 * @returns A domain-friendly read API over the supplied entries.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createCssUtilityRegistryFromEntries(input: { readonly entries: readonly CssUtilityEntry[]; readonly loadedSources: readonly string[] }): CssUtilityRegistry {
  const all = [...input.entries].sort((a, b) => a.slug.localeCompare(b.slug));

  const bySource = new Map<string, CssUtilityEntry[]>();
  const byRole = new Map<string, CssUtilityEntry[]>();
  const byParent = new Map<string, CssUtilityEntry[]>();
  const byFamily = new Map<string, CssUtilityEntry[]>();
  const byName = new Map<string, CssUtilityEntry>();

  for (const entry of all) {
    pushInto(bySource, entry.source, entry);
    pushInto(byRole, entry.role ?? 'misc', entry);
    pushInto(byFamily, readFamilyKey(entry), entry);
    if (entry.parent !== undefined) {
      pushInto(byParent, entry.parent, entry);
    }
    if (!byName.has(entry.selector)) {
      byName.set(entry.selector, entry);
    }
    const slugKey = entry.selector.replace(/^\./, '');
    if (!byName.has(slugKey)) {
      byName.set(slugKey, entry);
    }
    if (!byName.has(entry.slug)) {
      byName.set(entry.slug, entry);
    }
  }

  const bySourceImmutable = freezeBuckets(bySource);
  const byRoleImmutable = freezeBuckets(byRole);
  const byParentImmutable = freezeBuckets(byParent);

  const declarationIndex = buildEntryDeclarationIndex(all);

  const registry: CssUtilityRegistry = {
    all,
    loadedSources: [...input.loadedSources],
    bySource: bySourceImmutable,
    byRole: byRoleImmutable,
    byParent: byParentImmutable,
    findByName(name) {
      const trimmed = name.trim();
      const direct = byName.get(trimmed);
      let found: CssUtilityEntry | undefined;
      if (direct === undefined) {
        const stripped = trimmed.replace(/^\./, '');
        found = byName.get(stripped);
      } else {
        found = direct;
      }
      return found;
    },
    findChildrenOf(parent) {
      return byParentImmutable.get(parent) ?? [];
    },
    findFamilyOf(entry) {
      return byFamily.get(readFamilyKey(entry)) ?? [entry];
    },
    findByIntent(query, options) {
      const { role, parent, includeChildren = false } = options ?? {};
      const candidates = pickCandidatePool({ all, byRole: byRoleImmutable, byParent: byParentImmutable, role, parent });
      return scoreCandidatesByIntent(candidates, { query, parent, includeChildren });
    },
    searchByDeclarations(rawCss, options) {
      const { limit = 5, minScore = 0.05, role, parent, includeChildren = false } = options ?? {};
      const inputMap = parseDeclarations(rawCss);
      let matches: ScoredCssUtilityMatch[];
      if (inputMap.size === 0) {
        matches = [];
      } else {
        matches = scoreEntriesByDeclarations(declarationIndex, inputMap, { role, parent, includeChildren, minScore }).slice(0, limit);
      }
      return matches;
    }
  };
  return registry;
}

/**
 * The key shared by all entries of one SCSS rule.
 *
 * @param entry - The entry to read.
 * @returns The place of the rule.
 */
function readFamilyKey(entry: CssUtilityEntry): string {
  return `${entry.source}\n${entry.file}\n${entry.line}`;
}

/**
 * Words that say nothing about a utility. `dbx` starts every class name.
 */
const INTENT_STOP_WORDS: ReadonlySet<string> = new Set(['a', 'an', 'and', 'as', 'at', 'be', 'by', 'class', 'css', 'dbx', 'for', 'from', 'i', 'in', 'into', 'is', 'it', 'its', 'my', 'of', 'on', 'or', 'so', 'that', 'the', 'this', 'to', 'utility', 'want', 'with']);

const CLASS_NAME_WORD_SCORE = 3;
const INTENT_WORD_SCORE = 2;
const INTENT_PHRASE_SCORE = 5;
const INTENT_START_SCORE = 7;
const WHOLE_INTENT_SCORE = 10;

/**
 * Words shorter than this keep their ending: `edge` is not `edg`, but `truncate` finds `truncating`.
 */
const MIN_STEMMED_WORD_LENGTH = 5;

function splitIntentWords(text: string): readonly string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
}

/**
 * Reads the words to search for from a query: without stop words, each once, and without the ending of longer words.
 *
 * @param query - The plain-English query.
 * @returns The starts of words to look for.
 */
function readIntentQueryWords(query: string): readonly string[] {
  const words = splitIntentWords(query)
    .filter((word) => !INTENT_STOP_WORDS.has(word))
    .map((word) => (word.length < MIN_STEMMED_WORD_LENGTH ? word : word.replace(/(?:ed|es|s|e)$/, '')));
  return Array.from(new Set(words));
}

interface ScoreIntentWordsInput {
  readonly entry: CssUtilityEntry;
  readonly queryWords: readonly string[];
  /**
   * The whole query, its words joined by one space.
   */
  readonly queryPhrase: string;
}

interface IntentWordsScore {
  readonly wordsMatched: number;
  readonly score: number;
}

/**
 * Scores one entry against the words of a query. A query word matches the start of a word, so `center` finds `centered`. A word of the class name
 * counts more than one of the intent. A query of several words counts extra when the intent has it as a phrase, more when the intent starts with it (the
 * start says what the class is for), and most when it is the whole intent.
 *
 * @param input - The entry and the prepared query.
 * @returns How many query words the entry has, and its score.
 */
function scoreIntentWords(input: ScoreIntentWordsInput): IntentWordsScore {
  const { entry, queryWords, queryPhrase } = input;
  const classWords = splitIntentWords(entry.selector);
  const intentWords = splitIntentWords(entry.intent ?? '');
  let wordsMatched = 0;
  let score = 0;
  for (const queryWord of queryWords) {
    const isQueryWord = (word: string) => word.startsWith(queryWord);
    if (classWords.some(isQueryWord)) {
      wordsMatched += 1;
      score += CLASS_NAME_WORD_SCORE;
    } else if (intentWords.some(isQueryWord)) {
      wordsMatched += 1;
      score += INTENT_WORD_SCORE;
    }
  }

  if (queryWords.length > 1) {
    const intentPhrase = intentWords.join(' ');
    if (intentPhrase === queryPhrase) {
      score += WHOLE_INTENT_SCORE;
    } else if (intentPhrase.startsWith(`${queryPhrase} `)) {
      score += INTENT_START_SCORE;
    } else if (` ${intentPhrase} `.includes(` ${queryPhrase} `)) {
      score += INTENT_PHRASE_SCORE;
    }
  }
  return { wordsMatched, score };
}

interface ScoreCandidatesByIntentOptions {
  readonly query: string;
  readonly parent: string | undefined;
  readonly includeChildren: boolean;
}

function scoreCandidatesByIntent(candidates: readonly CssUtilityEntry[], options: ScoreCandidatesByIntentOptions): readonly ScoredCssUtilityMatch[] {
  const { query, parent, includeChildren } = options;
  const queryWords = readIntentQueryWords(query);
  const queryPhrase = splitIntentWords(query).join(' ');
  return candidates
    .filter((entry) => shouldIncludeEntry({ entry, parent, includeChildren }))
    .map((entry) => ({ entry, ...scoreIntentWords({ entry, queryWords, queryPhrase }) }))
    .filter(({ wordsMatched }) => wordsMatched > queryWords.length / 2)
    .sort((a, b) => b.wordsMatched - a.wordsMatched || b.score - a.score || (a.entry.intent ?? '').length - (b.entry.intent ?? '').length || a.entry.slug.localeCompare(b.entry.slug))
    .map(({ entry, score }) => ({ entry, score, matchedProperties: [], extraEntryProperties: [], missingInputProperties: [] }));
}

function scoreEntriesByDeclarations(declarationIndex: readonly EntryDeclarationIndex[], inputMap: ReadonlyMap<string, string>, opts: { readonly role: string | undefined; readonly parent: string | undefined; readonly includeChildren: boolean; readonly minScore: number }): ScoredCssUtilityMatch[] {
  const { role, parent, includeChildren, minScore } = opts;
  const scored: ScoredCssUtilityMatch[] = [];
  for (const idx of declarationIndex) {
    if (role !== undefined && (idx.entry.role ?? 'misc') !== role) continue;
    if (parent !== undefined && idx.entry.parent !== parent) continue;
    if (!shouldIncludeEntry({ entry: idx.entry, parent, includeChildren })) continue;
    const result = scoreAgainstEntry(inputMap, idx.map);
    if (result.score >= minScore) {
      scored.push({
        entry: idx.entry,
        score: result.score,
        matchedProperties: result.matched,
        extraEntryProperties: result.extraEntry,
        missingInputProperties: result.missingInput
      });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.entry.slug.localeCompare(b.entry.slug));
  return scored;
}

interface PickCandidatePoolInput {
  readonly all: readonly CssUtilityEntry[];
  readonly byRole: ReadonlyMap<string, readonly CssUtilityEntry[]>;
  readonly byParent: ReadonlyMap<string, readonly CssUtilityEntry[]>;
  readonly role?: string | undefined;
  readonly parent?: string | undefined;
}

/**
 * Picks the candidate pool for a search call. When `parent` is set, scope
 * to that parent's children directly (the smaller set). Otherwise, fall
 * back to the role bucket if `role` is set, then the full list.
 *
 * @param input - The indexes to draw from plus optional role/parent filters.
 * @returns The smallest pool consistent with the supplied filters.
 */
function pickCandidatePool(input: PickCandidatePoolInput): readonly CssUtilityEntry[] {
  const { all, byRole, byParent, role, parent } = input;
  let pool: readonly CssUtilityEntry[];
  if (parent !== undefined) {
    pool = byParent.get(parent) ?? [];
  } else if (role === undefined) {
    pool = all;
  } else {
    pool = byRole.get(role) ?? [];
  }
  return pool;
}

interface ShouldIncludeEntryInput {
  readonly entry: CssUtilityEntry;
  readonly parent: string | undefined;
  readonly includeChildren: boolean;
}

/**
 * Decides whether a given entry should appear in a search/browse result.
 * When the caller scopes to a specific `parent`, every candidate already
 * passed the parent filter upstream, so this returns `true`. Otherwise
 * children are hidden unless `includeChildren` is set.
 *
 * @param input - The entry plus the active parent / includeChildren flags.
 * @returns `true` when the entry should be included in the result.
 */
function shouldIncludeEntry(input: ShouldIncludeEntryInput): boolean {
  const { entry, parent, includeChildren } = input;
  let include: boolean;
  if (parent !== undefined) {
    include = true;
  } else if (includeChildren) {
    include = true;
  } else {
    include = entry.parent === undefined;
  }
  return include;
}

/**
 * Empty registry suitable as a default when the server has no manifest
 * sources to load. Tools wired against this behave like a registry that
 * loaded successfully with zero entries.
 */
export const EMPTY_CSS_UTILITY_REGISTRY: CssUtilityRegistry = createCssUtilityRegistryFromEntries({ entries: [], loadedSources: [] });

// MARK: Internals
function pushInto(map: Map<string, CssUtilityEntry[]>, key: string, entry: CssUtilityEntry): void {
  const existing = map.get(key);
  if (existing === undefined) {
    map.set(key, [entry]);
  } else {
    existing.push(entry);
  }
}

function freezeBuckets(map: Map<string, CssUtilityEntry[]>): ReadonlyMap<string, readonly CssUtilityEntry[]> {
  const out = new Map<string, readonly CssUtilityEntry[]>();
  for (const [key, list] of map) {
    out.set(key, [...list]);
  }
  return out;
}
