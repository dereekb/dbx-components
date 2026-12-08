import { Observable, combineLatest, map, type MonoTypeOperatorFunction, type OperatorFunction, of } from 'rxjs';
import { type DocumentDataWithIdAndKey, type DocumentSnapshot } from '../types';
import { type FirestoreDocument, type FirestoreDocumentData } from './document';
import { type FirestoreDocumentSnapshotDataPair, type FirestoreDocumentSnapshotDataPairWithData, getDataFromDocumentSnapshots, documentDataWithIdAndKey } from './document.utility';
import { MAP_IDENTITY, type Maybe, type Milliseconds, MS_IN_SECOND } from '@dereekb/util';

/**
 * Creates an Observable that emits arrays of document snapshots for multiple documents.
 *
 * This function streams the latest snapshots for each document in the provided array.
 * Each time any document in the array changes, a new array containing the latest snapshots
 * of all documents is emitted.
 *
 * If the input array is empty, an Observable that emits an empty array is returned.
 *
 * @param documents - Array of document instances to stream snapshots for.
 * @returns Observable that emits arrays of DocumentSnapshots whenever any document changes.
 *
 * @template D - The FirestoreDocument implementation type
 */
export function latestSnapshotsFromDocuments<D extends FirestoreDocument<any>>(documents: D[]): Observable<DocumentSnapshot<FirestoreDocumentData<D>>[]> {
  return mapLatestSnapshotsFromDocuments(documents, map(MAP_IDENTITY));
}

/**
 * Creates an Observable that streams and transforms snapshots for multiple documents using `combineLatest`.
 *
 * Pipes each document's `accessor.stream()` through the provided `operator` before combining.
 * This ensures the transformation runs per-document when only one document changes, rather than
 * re-mapping all snapshots on every emission.
 *
 * {@link latestSnapshotsFromDocuments} delegates to this function with an identity operator.
 *
 * Returns `of([])` for an empty input array.
 *
 * @param documents - Documents to stream from.
 * @param operator - RxJS operator applied to each document's snapshot stream individually.
 * @returns Observable emitting an array of transformed values whenever any document changes.
 */
export function mapLatestSnapshotsFromDocuments<D extends FirestoreDocument<any>, O>(documents: D[], operator: OperatorFunction<DocumentSnapshot<FirestoreDocumentData<D>>, O>): Observable<O[]> {
  return documents.length ? combineLatest(documents.map((x) => x.accessor.stream().pipe(operator))) : of([]);
}

/**
 * Creates an Observable that emits arrays of document data for multiple documents.
 *
 * This function streams the latest data for each document in the provided array.
 * Each time any document in the array changes, a new array containing the latest data
 * of all documents is emitted. Document data includes both the document content and
 * metadata like document ID and key.
 *
 * Non-existent documents are filtered out of the results automatically.
 *
 * @param documents - Array of document instances to stream data for.
 * @returns Observable that emits arrays of document data whenever any document changes.
 *
 * @template D - The FirestoreDocument implementation type
 */
export function streamDocumentSnapshotsData<D extends FirestoreDocument<any>>(documents: D[]): Observable<DocumentDataWithIdAndKey<FirestoreDocumentData<D>>[]> {
  return latestSnapshotsFromDocuments<D>(documents).pipe(dataFromDocumentSnapshots());
}

/**
 * Creates an RxJS operator that transforms arrays of DocumentSnapshots into arrays of document data.
 *
 * This operator extracts the data from each document snapshot, adds ID and key information,
 * and filters out non-existent documents. It's designed to be used in a pipe after
 * operations that produce arrays of snapshots.
 *
 * @returns An operator that transforms arrays of DocumentSnapshots into arrays of document data.
 *
 * @template T - The document data type
 */
export function dataFromDocumentSnapshots<T>(): OperatorFunction<DocumentSnapshot<T>[], DocumentDataWithIdAndKey<T>[]> {
  return map((x: DocumentSnapshot<T>[]) => getDataFromDocumentSnapshots<T>(x));
}

// MARK: Streaming Document Snapshot Pairs
/**
 * Streams {@link FirestoreDocumentSnapshotDataPair}s for multiple documents using `combineLatest`.
 *
 * Each document's `accessor.stream()` is individually piped to produce a `{ document, snapshot, data }` triplet,
 * then all streams are combined via `combineLatest`. This ensures the mapping only runs for the document
 * that actually changed. The `data` field has `id` and `key` fields injected via {@link documentDataWithIdAndKey},
 * and will be `undefined` for documents that don't exist in Firestore.
 *
 * Returns `of([])` for an empty input array.
 *
 * This is the streaming equivalent of {@link import('./document.utility').getDocumentSnapshotDataPairs}.
 *
 * @param documents - Documents to stream snapshot-data pairs for.
 * @returns Observable emitting snapshot-data pairs whenever any document changes.
 */
export function streamDocumentSnapshotDataPairs<D extends FirestoreDocument<any>>(documents: D[]): Observable<FirestoreDocumentSnapshotDataPair<D>[]> {
  return documents.length
    ? combineLatest(
        documents.map((document) =>
          document.accessor.stream().pipe(
            map((snapshot): FirestoreDocumentSnapshotDataPair<D> => ({
              document,
              snapshot,
              data: documentDataWithIdAndKey(snapshot) as DocumentDataWithIdAndKey<FirestoreDocumentData<D>>
            }))
          )
        )
      )
    : of([]);
}

/**
 * Streams {@link FirestoreDocumentSnapshotDataPairWithData}s for multiple documents, filtering out non-existent documents.
 *
 * Builds on {@link streamDocumentSnapshotDataPairs} and filters each emission to include only pairs where
 * `data` is non-nullish (i.e., the document exists in Firestore). The filtered array may be shorter than
 * the input `documents` array and may change length over time as documents are created or deleted.
 *
 * Returns `of([])` for an empty input array.
 *
 * This is the streaming equivalent of {@link import('./document.utility').getDocumentSnapshotDataPairsWithData}.
 *
 * @param documents - Documents to stream snapshot-data pairs for.
 * @returns Observable emitting snapshot-data pairs for existing documents only, whenever any document changes.
 */
export function streamDocumentSnapshotDataPairsWithData<D extends FirestoreDocument<any>>(documents: D[]): Observable<FirestoreDocumentSnapshotDataPairWithData<D>[]> {
  return streamDocumentSnapshotDataPairs(documents).pipe(map((pairs) => pairs.filter((pair): pair is FirestoreDocumentSnapshotDataPairWithData<D> => pair.data != null)));
}

// MARK: Wait For Server Snapshot
/**
 * Which cached snapshots {@link waitForServerSnapshot} holds back.
 *
 * - `'missing'`: a cached snapshot of a document that does not exist.
 * - `'all'`: every cached snapshot.
 */
export type WaitForServerSnapshotHold = 'missing' | 'all';

/**
 * Configuration for {@link waitForServerSnapshot}.
 */
export interface WaitForServerSnapshotConfig {
  /**
   * Which cached snapshots to hold back.
   */
  readonly hold: WaitForServerSnapshotHold;
  /**
   * Longest time to hold a cached snapshot, counted from the first held snapshot.
   *
   * When it passes, the latest held snapshot is emitted so an offline client still settles.
   *
   * Defaults to {@link DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT}.
   */
  readonly timeout?: Maybe<Milliseconds>;
}

/**
 * Input for {@link waitForServerSnapshot}. A {@link WaitForServerSnapshotHold} value uses the default timeout.
 */
export type WaitForServerSnapshotInput = WaitForServerSnapshotHold | WaitForServerSnapshotConfig;

/**
 * Default {@link WaitForServerSnapshotConfig} timeout.
 *
 * Matches the Firestore SDK's own 10 second offline fallback.
 */
export const DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT: Milliseconds = 10 * MS_IN_SECOND;

/**
 * Normalizes a {@link WaitForServerSnapshotInput} to a {@link WaitForServerSnapshotConfig} with its timeout filled in.
 *
 * @param input - The hold value or config to normalize.
 * @returns The normalized config, or undefined if the input is null/undefined.
 *
 * @example
 * ```ts
 * waitForServerSnapshotConfig('missing'); // { hold: 'missing', timeout: 10000 }
 * waitForServerSnapshotConfig(undefined); // undefined
 * ```
 */
export function waitForServerSnapshotConfig(input: WaitForServerSnapshotInput): WaitForServerSnapshotConfig;
export function waitForServerSnapshotConfig(input: Maybe<WaitForServerSnapshotInput>): Maybe<WaitForServerSnapshotConfig>;
export function waitForServerSnapshotConfig(input: Maybe<WaitForServerSnapshotInput>): Maybe<WaitForServerSnapshotConfig> {
  let result: Maybe<WaitForServerSnapshotConfig>;

  if (input == null) {
    result = undefined;
  } else if (typeof input === 'string') {
    result = { hold: input, timeout: DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT };
  } else {
    result = { hold: input.hold, timeout: input.timeout ?? DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT };
  }

  return result;
}

/**
 * RxJS operator that holds back cached document snapshots until the server answers, bounded by a timeout.
 *
 * A snapshot is held when its `metadata.fromCache` is `true` and it matches the configured {@link WaitForServerSnapshotHold}.
 * Snapshots without metadata (server SDK snapshots) are never held.
 *
 * - Only the latest held snapshot is kept. The timer starts at the first held snapshot and never restarts.
 * - The first snapshot that is not held releases the operator and is emitted as-is. When the timer fires first, the latest held snapshot is emitted instead.
 * - After the release every snapshot passes through as-is, including cached snapshots raised later when the client goes offline. Only the first answer is held.
 * - When the source completes, a still-held snapshot is emitted first, so a one-shot GET source effectively never holds.
 *
 * The source must listen with `includeMetadataChanges: true`. Without it, the server's confirmation of an unchanged document never
 * arrives as an event, and every hold runs to the timeout.
 *
 * @param input - Which snapshots to hold, and optionally how long to hold them.
 * @returns An operator that holds cached snapshots until a server-confirmed snapshot arrives or the timeout passes.
 *
 * @example
 * ```ts
 * document.snapshotStream(FirestoreAccessorStreamMode.STREAM, { includeMetadataChanges: true }).pipe(waitForServerSnapshot('missing'));
 * ```
 */
export function waitForServerSnapshot<T>(input: WaitForServerSnapshotInput): MonoTypeOperatorFunction<DocumentSnapshot<T>> {
  const { hold, timeout } = waitForServerSnapshotConfig(input);
  const holdTimeout = timeout ?? DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT;
  const isHeldSnapshot = (snapshot: DocumentSnapshot<T>) => snapshot.metadata?.fromCache === true && (hold === 'all' || snapshot.data() == null);

  return (source) =>
    new Observable<DocumentSnapshot<T>>((subscriber) => {
      let released = false;
      let heldSnapshot: Maybe<DocumentSnapshot<T>>;
      let holdTimer: Maybe<ReturnType<typeof setTimeout>>;

      function clearHoldTimer() {
        if (holdTimer != null) {
          clearTimeout(holdTimer);
          holdTimer = undefined;
        }
      }

      function releaseHeldSnapshot() {
        released = true;
        clearHoldTimer();

        if (heldSnapshot != null) {
          const snapshot = heldSnapshot;
          heldSnapshot = undefined;
          subscriber.next(snapshot);
        }
      }

      const subscription = source.subscribe({
        next: (snapshot) => {
          if (released) {
            subscriber.next(snapshot);
          } else if (isHeldSnapshot(snapshot)) {
            heldSnapshot = snapshot;
            holdTimer ??= setTimeout(releaseHeldSnapshot, holdTimeout);
          } else {
            heldSnapshot = undefined; // superseded by the server's answer
            releaseHeldSnapshot();
            subscriber.next(snapshot);
          }
        },
        error: (e) => {
          clearHoldTimer();
          subscriber.error(e);
        },
        complete: () => {
          releaseHeldSnapshot();
          subscriber.complete();
        }
      });

      return () => {
        clearHoldTimer();
        subscription.unsubscribe();
      };
    });
}
