/**
 * The machine-readable outcome of a catalog lookup.
 *
 * Every catalog tool says which entries it served, or which query found
 * nothing. A session recorder (dbx-claude) reads it to count what was looked
 * up. The model has no use for it, so it never becomes text: over MCP it is in
 * the `_meta` of the result, under {@link CATALOG_META_KEY}. Claude Code keeps
 * `_meta` in the session transcript and does not show it to the model.
 *
 * ```json
 * { "served": ["css-token/--dbx-primary-color", "css-utility/dbx-flex-fill-0"] }
 * { "missed": "muted text" }
 * ```
 *
 * The key and the shape are a contract with a reader in another repository.
 * A tool that failed, only explained how to use it, or ran a check that found
 * nothing has no outcome.
 */
import { type Maybe } from '@dereekb/util';

/**
 * Catalogs an entry id can point into.
 *
 * - `css-token` / `css-utility`: the CSS variable / the class without its dot.
 * - `rule`: the rule code or smell id.
 * - `model` / `semantic-type`: the type name.
 * - `auth-claim` / `auth-role` / `auth-scope`: the claim key / the role / the scope.
 * - `artifact`: the artifact kind.
 * - `guide`: the doc, `<ref>` or `<ref>/<sub-doc>`, with `#<section>` for one section of it.
 * - all others: the entry's slug.
 */
export type CatalogName =
  | 'css-token'
  | 'css-utility'
  | 'rule'
  | 'ui'
  | 'ui-example'
  | 'form'
  | 'form-example'
  | 'action'
  | 'action-example'
  | 'pipe'
  | 'filter'
  | 'util'
  | 'model'
  | 'model-snapshot-field'
  | 'model-firebase-index'
  | 'model-archetype'
  | 'semantic-type'
  | 'auth-claim'
  | 'auth-role'
  | 'auth-scope'
  | 'artifact'
  | 'guide';

/**
 * Id of one catalog entry, `<catalog>/<name>`. The name has no whitespace and
 * no comma, so a list of ids can be split on `, `.
 */
export type CatalogEntryId = `${CatalogName}/${string}`;

/**
 * What a catalog tool found: the ids it served (main answer first), or the
 * query that matched nothing.
 */
export type CatalogOutcome = { readonly served: readonly CatalogEntryId[] } | { readonly missed: string };

/**
 * Key of the outcome in the `_meta` of an MCP result.
 */
export const CATALOG_META_KEY = 'com.dereekb/catalog';

/**
 * Most characters of the query a miss repeats.
 */
export const MAX_MISSED_QUERY_LENGTH = 120;

/**
 * Builds the id of a catalog entry.
 *
 * @param catalog - The catalog the entry belongs to.
 * @param name - The entry's name in that catalog.
 * @returns The `<catalog>/<name>` id.
 */
export function catalogEntryId(catalog: CatalogName, name: string): CatalogEntryId {
  return `${catalog}/${name}`;
}

/**
 * Builds the outcome of a lookup from the entries it is about to show.
 *
 * @param ids - The served entries, main answer first. Repeated ids are dropped.
 * @param query - The main input of the call, reported on one line when `ids` is empty and cut at {@link MAX_MISSED_QUERY_LENGTH}.
 * @returns The outcome, or `undefined` when nothing was served and nothing was asked for.
 */
export function catalogOutcome(ids: Iterable<CatalogEntryId>, query: Maybe<string>): CatalogOutcome | undefined {
  const served = Array.from(new Set(ids));
  const missed = (query ?? '').replaceAll(/\s+/g, ' ').trim().slice(0, MAX_MISSED_QUERY_LENGTH).trimEnd();
  let result: CatalogOutcome | undefined;
  if (served.length > 0) {
    result = { served };
  } else if (missed.length > 0) {
    result = { missed };
  }
  return result;
}
