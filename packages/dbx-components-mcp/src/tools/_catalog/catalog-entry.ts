/**
 * The machine-readable outcome of a catalog lookup.
 *
 * Every catalog tool says which entries it served, or which query found
 * nothing, in one line that a session recorder (dbx-claude) can read without
 * parsing the markdown or JSON body:
 *
 * ```text
 * served: css-token/--dbx-primary-color, css-utility/dbx-flex-fill-0
 * served: css-utility/dbx-action-snackbar, <49 more>, +181
 * missed: muted text
 * ```
 *
 * The line is a contract with a reader in another repository. Over MCP it is
 * the last text block of the result; from the shell it is one line on stderr.
 * A tool that failed, only explained how to use it, or ran a check that found
 * nothing has no outcome and prints no line.
 */
import { type Maybe } from '@dereekb/util';

/**
 * Catalogs an entry id can point into.
 *
 * - `css-token` / `css-utility`: the CSS variable / the class without its dot.
 * - `rule`: the rule code or smell id.
 * - `model` / `semantic-type`: the type name.
 * - all others: the entry's slug.
 */
export type CatalogName = 'css-token' | 'css-utility' | 'rule' | 'ui' | 'form' | 'action' | 'pipe' | 'filter' | 'util' | 'model-snapshot-field' | 'model-firebase-index' | 'model' | 'semantic-type';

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
 * Most ids {@link formatCatalogOutcome} lists before it counts the rest.
 */
export const MAX_SERVED_CATALOG_ENTRY_IDS = 50;

/**
 * Most characters of the query {@link formatCatalogOutcome} repeats.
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
 * @param query - The main input of the call, reported when `ids` is empty.
 * @returns The outcome, or `undefined` when nothing was served and nothing was asked for.
 */
export function catalogOutcome(ids: Iterable<CatalogEntryId>, query: Maybe<string>): CatalogOutcome | undefined {
  const served = Array.from(new Set(ids));
  const missed = (query ?? '').trim();
  let result: CatalogOutcome | undefined;
  if (served.length > 0) {
    result = { served };
  } else if (missed.length > 0) {
    result = { missed };
  }
  return result;
}

/**
 * Renders an outcome as its single line, capped at
 * {@link MAX_SERVED_CATALOG_ENTRY_IDS} ids or {@link MAX_MISSED_QUERY_LENGTH}
 * characters of the query.
 *
 * @param outcome - The outcome to render.
 * @returns The `served: …` or `missed: …` line, without a line break.
 */
export function formatCatalogOutcome(outcome: CatalogOutcome): string {
  let result: string;
  if ('served' in outcome) {
    const parts: string[] = outcome.served.slice(0, MAX_SERVED_CATALOG_ENTRY_IDS);
    const overflow = outcome.served.length - parts.length;
    if (overflow > 0) {
      parts.push(`+${overflow}`);
    }
    result = `served: ${parts.join(', ')}`;
  } else {
    const query = outcome.missed.replaceAll(/\s+/g, ' ').trim();
    result = `missed: ${query.slice(0, MAX_MISSED_QUERY_LENGTH).trimEnd()}`;
  }
  return result;
}
