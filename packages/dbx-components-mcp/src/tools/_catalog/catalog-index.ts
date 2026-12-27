/**
 * Search and lookup over a list of catalogs.
 *
 * The search tools of the single areas each have their own weights, so their
 * scores cannot be compared. Here one scorer ranks every catalog, with the
 * weights of `@dereekb/util`.
 */
import {
  buildRankedSearchEntries,
  RANKED_SEARCH_ENGLISH_STOP_WORDS,
  RANKED_SEARCH_NAME_WEIGHTS,
  RANKED_SEARCH_SLUG_WEIGHTS,
  RANKED_SEARCH_SYNONYM_FACTOR,
  RANKED_SEARCH_TAG_WEIGHTS,
  RANKED_SEARCH_TEXT_WEIGHTS,
  type RankedSearchEntry,
  type RankedSearchEntryField,
  type RankedSearchFieldConfig,
  type RankedSearchFieldWeights,
  scoreRankedSearchFieldToken
} from '@dereekb/util';
import { type QueryToken, searchEntries, type SearchHit, tokenize } from '../_search/score.js';
import { type CatalogEntryId } from './catalog-entry.js';
import { type DbxCatalog, type DbxCatalogEntry } from './catalog.js';

// MARK: Ranking
/**
 * Weights of the long text of an entry. A word counts once, however it matches.
 */
const BODY_WEIGHTS: RankedSearchFieldWeights = { exact: 1, prefix: 1, substring: 1 };

const SEARCH_FIELDS: readonly RankedSearchFieldConfig<DbxCatalogEntry>[] = [
  { read: (entry) => entry.name, weights: RANKED_SEARCH_NAME_WEIGHTS },
  { read: (entry) => entry.aliases, weights: RANKED_SEARCH_SLUG_WEIGHTS },
  { read: (entry) => entry.tags, weights: RANKED_SEARCH_TAG_WEIGHTS },
  { read: (entry) => entry.text, weights: RANKED_SEARCH_TEXT_WEIGHTS },
  { read: (entry) => entry.body, weights: BODY_WEIGHTS }
];

type IndexedEntry = RankedSearchEntry<DbxCatalogEntry>;

/**
 * Weights of the fields that name an entry.
 */
const NAME_WEIGHTS: ReadonlySet<RankedSearchFieldWeights> = new Set([RANKED_SEARCH_NAME_WEIGHTS, RANKED_SEARCH_SLUG_WEIGHTS]);

/**
 * Scores a word against a field. A word that is the whole name counts double, so
 * `--dbx-primary-color` ranks above `--dbx-primary-color-contrast`, and `phone`
 * finds the phone field before what only has a phone number.
 *
 * @param field - The field of the entry.
 * @param word - The lowercase word.
 * @returns The score, `0` when the word is not in the field.
 */
function scoreField(field: RankedSearchEntryField, word: string): number {
  return NAME_WEIGHTS.has(field.weights) && field.values.includes(word) ? field.weights.exact * 2 : scoreRankedSearchFieldToken(field, word);
}

function scoreEntry(entry: IndexedEntry, word: string): number {
  return entry.fields.reduce((sum, field) => sum + scoreField(field, word), 0);
}

/**
 * Characters that belong to a sentence or a call and not to a name.
 */
const QUERY_PUNCTUATION_PATTERN = /[,;?!"'`()[\]{}]+/g;

/**
 * Splits a query into words. A sentence loses its filler words, unless nothing
 * else is left.
 *
 * @param query - The query as given.
 * @param catalog - The catalog, for its own words.
 * @returns The words to match, shown as they were typed.
 */
function queryWords(query: string, catalog: DbxCatalog): readonly QueryToken[] {
  const words = tokenize(query.replaceAll(QUERY_PUNCTUATION_PATTERN, ' '), catalog.aliasOf ?? undefined);
  const kept = words.filter((word) => !RANKED_SEARCH_ENGLISH_STOP_WORDS.has(word.raw));
  return (kept.length > 0 ? kept : words).map((word) => ({ ...word, display: word.raw }));
}

/**
 * Orders hits, also of different catalogs: most matched words first, then score.
 *
 * @param a - One hit.
 * @param b - The other hit.
 * @returns A negative number when `a` comes first.
 */
function compareHits(a: SearchHit<unknown>, b: SearchHit<unknown>): number {
  return b.matchedTokens.length - a.matchedTokens.length || b.score - a.score;
}

/**
 * Keeps the best hit of each document, for entries that are parts of one.
 *
 * @param hits - The hits, best first.
 * @returns The hits that are not a part, and the first part of each document.
 */
function bestParts(hits: readonly SearchHit<DbxCatalogEntry>[]): readonly SearchHit<DbxCatalogEntry>[] {
  const seen = new Set<CatalogEntryId>();
  return hits.filter(({ entry: { partOf } }) => {
    const keep = partOf == null || !seen.has(partOf);
    if (partOf != null) {
      seen.add(partOf);
    }
    return keep;
  });
}

// MARK: Similar names
/**
 * Lowest similarity of a name to suggest for a typo.
 */
const MIN_SUGGESTION_SIMILARITY = 0.4;

function letterPairs(text: string): ReadonlySet<string> {
  return new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, index) => text.slice(index, index + 2)));
}

/**
 * Compares two names by the letter pairs they share.
 *
 * @param a - One name.
 * @param b - The other name.
 * @returns `0` for nothing in common to `1` for the same pairs.
 */
function nameSimilarity(a: string, b: string): number {
  const pairsA = letterPairs(a);
  const pairsB = letterPairs(b);
  const shared = Array.from(pairsA).filter((pair) => pairsB.has(pair)).length;
  const total = pairsA.size + pairsB.size;
  return total === 0 ? 0 : (2 * shared) / total;
}

// MARK: Index
/**
 * The hits of one catalog.
 */
export interface CatalogSearchGroup {
  readonly catalog: DbxCatalog;
  /**
   * The hits to show, best first.
   */
  readonly hits: readonly SearchHit<DbxCatalogEntry>[];
  /**
   * Number of entries that matched, also the ones that are not in `hits`. The
   * parts of one document count once.
   */
  readonly total: number;
}

/**
 * Input to {@link CatalogIndex.search}.
 */
export interface SearchCatalogsInput {
  readonly query: string;
  /**
   * The catalogs to search.
   */
  readonly catalogs: readonly DbxCatalog[];
  /**
   * Most hits of one catalog.
   */
  readonly limitPerCatalog: number;
  /**
   * Most hits of all catalogs together.
   */
  readonly limit: number;
}

/**
 * The catalogs of a server, read once on first use.
 */
export interface CatalogIndex {
  readonly catalogs: readonly DbxCatalog[];
  /**
   * Finds the entries that match at least half of the words.
   *
   * @param input - The query, the catalogs and the limits.
   * @returns One group per catalog with a match, the one with the best hit first. A group can have no hits when better ones used up the limit.
   */
  search(input: SearchCatalogsInput): Promise<readonly CatalogSearchGroup[]>;
  /**
   * Finds the entries with a name: by the key, then without case, then by
   * another name of the entry.
   *
   * @param catalog - The catalog to look in.
   * @param key - The part of the id after the name of the catalog.
   * @returns The entries, more than one when they share the name.
   */
  find(catalog: DbxCatalog, key: string): Promise<readonly DbxCatalogEntry[]>;
  /**
   * Finds names that look like one that does not exist.
   *
   * @param catalog - The catalog to look in.
   * @param key - The name that was not found.
   * @param limit - Most entries to return.
   * @returns The entries, most similar first.
   */
  suggest(catalog: DbxCatalog, key: string, limit: number): Promise<readonly DbxCatalogEntry[]>;
}

/**
 * Creates the index `dbx_search` and `dbx_get` share. A catalog is read on
 * first use and kept, except when reading it failed.
 *
 * @param catalogs - The catalogs, in the order that decides between equal hits.
 * @returns The index.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createCatalogIndex(catalogs: readonly DbxCatalog[]): CatalogIndex {
  const loaded = new Map<DbxCatalog, Promise<readonly IndexedEntry[]>>();

  function read(catalog: DbxCatalog): Promise<readonly IndexedEntry[]> {
    let entries = loaded.get(catalog);
    if (entries === undefined) {
      entries = catalog.load().then((x) => buildRankedSearchEntries(x, SEARCH_FIELDS));
      loaded.set(catalog, entries);
      entries.catch(() => loaded.delete(catalog));
    }
    return entries;
  }

  async function searchCatalog(catalog: DbxCatalog, query: string): Promise<readonly SearchHit<DbxCatalogEntry>[]> {
    const tokens = queryWords(query, catalog);
    const typed = new Set(tokens.map((token) => token.raw));
    // What the caller typed counts more than the word the catalog has for it.
    const scoreFn = (entry: IndexedEntry, word: string) => scoreEntry(entry, word) * (typed.has(word) ? 1 : RANKED_SEARCH_SYNONYM_FACTOR);
    const hits = searchEntries({ entries: await read(catalog), tokens, scoreFn, tieBreaker: (entry) => entry.value.id, mode: 'any' });
    const minMatches = Math.ceil(tokens.length / 2);
    const matches = hits.filter((hit) => hit.matchedTokens.length >= minMatches).map((hit) => ({ ...hit, entry: hit.entry.value }));
    return bestParts(matches);
  }

  return {
    catalogs,
    async search({ query, catalogs: searched, limitPerCatalog, limit }) {
      const found = await Promise.all(searched.map(async (catalog) => ({ catalog, matches: await searchCatalog(catalog, query) })));
      const matching = found.filter((group) => group.matches.length > 0).sort((a, b) => compareHits(a.matches[0], b.matches[0]));
      const shown = new Set(
        matching
          .flatMap((group) => group.matches.slice(0, limitPerCatalog))
          .sort(compareHits)
          .slice(0, limit)
      );
      return matching.map(({ catalog, matches }) => ({ catalog, hits: matches.filter((hit) => shown.has(hit)), total: matches.length }));
    },
    async find(catalog, key) {
      const entries = (await read(catalog)).map((entry) => entry.value);
      const lowered = key.toLowerCase();
      const id = `${catalog.name}/${key}`;
      const steps: readonly ((entry: DbxCatalogEntry) => boolean)[] = [(entry) => entry.id === id, (entry) => entry.id.toLowerCase() === id.toLowerCase(), (entry) => [entry.name, ...entry.aliases].some((name) => name.toLowerCase() === lowered)];
      let result: readonly DbxCatalogEntry[] = [];
      for (const step of steps) {
        if (result.length === 0) {
          result = entries.filter(step);
        }
      }
      return result;
    },
    async suggest(catalog, key, limit) {
      const lowered = key.toLowerCase();
      return (await read(catalog))
        .map(({ value }) => ({ value, similarity: Math.max(...[value.name, ...value.aliases].map((name) => nameSimilarity(lowered, name.toLowerCase()))) }))
        .filter((x) => x.similarity >= MIN_SUGGESTION_SIMILARITY)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, limit)
        .map((x) => x.value);
    }
  };
}
