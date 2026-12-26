import { type DbxEditorAddress, type DbxEditorDocumentSource, type DbxEditorLanding } from './editor';

/**
 * Input of {@link dbxEditorLandingsOf}.
 */
export interface DbxEditorLandingsOfInput<D> {
  readonly source: Pick<DbxEditorDocumentSource<D, never, never>, 'nodeOf' | 'placeOf'>;
  /**
   * The document as it is.
   */
  readonly document: D;
  /**
   * The document as it would be.
   */
  readonly proposed: D;
  /**
   * What the proposal reaches.
   */
  readonly touched: readonly DbxEditorAddress[];
}

/**
 * Finds what a proposal moves or adds, and where that would land in the document as it is.
 *
 * What lies in something new is left out, since that lands together with what holds it.
 *
 * @param input - Both documents, and what the proposal reaches.
 * @returns The places. Empty when nothing moves, or when the source has no `placeOf`.
 */
export function dbxEditorLandingsOf<D>(input: DbxEditorLandingsOfInput<D>): readonly DbxEditorLanding[] {
  const { source, document, proposed, touched } = input;

  // what comes after a thing in one document and is in the other one too, the nearest first
  const followersOf = (address: DbxEditorAddress, inDocument: D, alsoIn: D): readonly DbxEditorAddress[] => {
    const seen = new Set<DbxEditorAddress>([address]);
    let next = source.placeOf?.(inDocument, address)?.before;

    while (next != null && !seen.has(next)) {
      seen.add(next);
      next = source.placeOf?.(inDocument, next)?.before;
    }

    return Array.from(seen).filter((x) => x !== address && source.nodeOf(alsoIn, x) != null);
  };

  return touched.flatMap((address) => {
    const place = source.nodeOf(proposed, address) == null ? undefined : source.placeOf?.(proposed, address);
    const isInSomethingNew = place?.container != null && source.nodeOf(document, place.container) == null;
    let result: readonly DbxEditorLanding[] = [];

    if (place != null && !isInSomethingNew) {
      const container = place.container ?? undefined;
      const followers = followersOf(address, proposed, document);
      const placeNow = source.nodeOf(document, address) == null ? undefined : source.placeOf?.(document, address);
      // what is new or gone beside it does not move it
      const isThere = placeNow != null && (placeNow.container ?? undefined) === container && followersOf(address, document, proposed)[0] === followers[0];
      result = isThere ? [] : [{ address, container, followers }];
    }

    return result;
  });
}
