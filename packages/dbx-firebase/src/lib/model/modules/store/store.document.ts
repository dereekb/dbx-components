import { Inject, Injectable, Optional } from '@angular/core';
import { EMPTY, Observable, shareReplay, distinctUntilChanged, map, switchMap, combineLatest, type Subscription, of, catchError, scan, startWith, Subject, takeUntil, timer } from 'rxjs';
import {
  type DocumentSnapshot,
  type DocumentReference,
  type FirestoreCollection,
  type FirestoreDocument,
  type DocumentDataWithIdAndKey,
  type FirestoreModelId,
  type FirestoreModelKey,
  type FirestoreCollectionLike,
  type FirestoreModelIdentity,
  firestoreModelIdsFromKey,
  firestoreModelKeyPartPairs,
  type FirestoreModelCollectionAndIdPair,
  firestoreModelKeyPairObject,
  type FirestoreModelCollectionAndIdPairObject,
  documentDataWithIdAndKey,
  FirestoreAccessorStreamMode,
  type TwoWayFlatFirestoreModelKey,
  inferKeyFromTwoWayFlatFirestoreModelKey,
  type RootSingleItemFirestoreCollection,
  type FlatFirestoreModelKey,
  flatFirestoreModelKey,
  twoWayFlatFirestoreModelKey,
  FIRESTORE_PERMISSION_DENIED_ERROR_CODE,
  isClientFirebaseError,
  type WaitForServerSnapshotConfig,
  type WaitForServerSnapshotInput,
  waitForServerSnapshot,
  waitForServerSnapshotConfig
} from '@dereekb/firebase';
import { filterMaybe, type LoadingState, beginLoading, successResult, loadingStateFromObs, errorResult, isLoadingStateLoading } from '@dereekb/rxjs';
import { type Maybe, isMaybeSo } from '@dereekb/util';
import { LockSetComponentStore } from '@dereekb/dbx-core';
import { modelDoesNotExistError } from '../../error';
import { type DbxFirebaseDocumentStore } from './store';
import { linkDocumentStoreToParentContextStores } from './store.document.context.store.link';

@Injectable()
export class AbstractDbxFirebaseDocumentStore<T, D extends FirestoreDocument<T> = FirestoreDocument<T>, C extends DbxFirebaseDocumentStoreContextState<T, D> = DbxFirebaseDocumentStoreContextState<T, D>> extends LockSetComponentStore<C> implements DbxFirebaseDocumentStore<T, D> {
  // NOTE: Injection does not occur here, but we need @Injectable to compile properly for Angular usage
  // eslint-disable-next-line @angular-eslint/prefer-inject
  protected constructor(@Inject(null) @Optional() initialState?: C) {
    super(initialState);
    linkDocumentStoreToParentContextStores(this);
  }

  // MARK: Effects

  // MARK: Accessors
  readonly storeName$: Observable<Maybe<string>> = this.state$.pipe(
    map((x) => x.storeName),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly currentFirestoreCollectionLike$: Observable<Maybe<FirestoreCollectionLike<T, D>>> = this.state$.pipe(
    map((x) => x.firestoreCollection ?? x.firestoreCollectionLike),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly currentFirestoreCollection$: Observable<Maybe<FirestoreCollection<T, D>>> = this.state$.pipe(
    map((x) => x.firestoreCollection),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly firestoreCollectionLike$: Observable<FirestoreCollectionLike<T, D>> = this.currentFirestoreCollectionLike$.pipe(filterMaybe());
  readonly firestoreCollection$: Observable<FirestoreCollection<T, D>> = this.currentFirestoreCollection$.pipe(filterMaybe());

  readonly currentInputId$: Observable<Maybe<FirestoreModelId>> = this.state$.pipe(
    map((x) => x.id),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly inputId$: Observable<FirestoreModelId> = this.currentInputId$.pipe(filterMaybe(), distinctUntilChanged(), shareReplay(1));

  readonly currentInputKey$: Observable<Maybe<FirestoreModelKey>> = this.state$.pipe(
    map((x) => x.key),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly inputKey$: Observable<FirestoreModelKey> = this.currentInputKey$.pipe(filterMaybe(), distinctUntilChanged(), shareReplay(1));

  readonly currentInputRef$: Observable<Maybe<DocumentReference<T>>> = this.state$.pipe(
    map((x) => x.ref),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly inputRef$: Observable<DocumentReference<T>> = this.currentInputRef$.pipe(filterMaybe(), distinctUntilChanged(), shareReplay(1));

  readonly streamMode$: Observable<FirestoreAccessorStreamMode> = this.state$.pipe(
    map((x) => x.streamMode ?? FirestoreAccessorStreamMode.STREAM),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly waitForServerSnapshot$: Observable<Maybe<WaitForServerSnapshotConfig>> = this.state$.pipe(
    map((x) => waitForServerSnapshotConfig(x.waitForServerSnapshot)),
    distinctUntilChanged((a, b) => a?.hold === b?.hold && a?.timeout === b?.timeout),
    shareReplay(1)
  );

  /**
   * The resolved document, or undefined while the store has no input or the collection needed to resolve the input is not available.
   *
   * Always emits once the state is initialized, including for a parent-linked store whose parent has no key yet.
   */
  readonly currentDocument$: Observable<Maybe<D>> = combineLatest([this.currentInputId$, this.currentInputKey$, this.currentInputRef$]).pipe(
    switchMap(([id, key, ref]) => {
      let document: Observable<Maybe<D>>;

      if (ref) {
        document = this.currentFirestoreCollectionLike$.pipe(map((x) => x?.documentAccessor().loadDocument(ref)));
      } else if (key) {
        document = this.currentFirestoreCollectionLike$.pipe(map((x) => x?.documentAccessor().loadDocumentForKey(key)));
      } else if (id) {
        document = this.currentFirestoreCollection$.pipe(map((x) => x?.documentAccessor().loadDocumentForId(id)));
      } else {
        document = of(undefined);
      }

      return document;
    }),
    distinctUntilChanged(),
    shareReplay(1)
  );

  /**
   * Whether the store currently resolves to a document.
   *
   * Emits `false` while the store has no input, or while the input cannot resolve yet (for example, a parent-linked store whose parent has no key).
   * Use it to tell "not keyed" apart from "still loading".
   */
  readonly hasRef$: Observable<boolean> = this.currentDocument$.pipe(
    map((x) => x?.documentRef != null),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly document$: Observable<D> = this.currentDocument$.pipe(filterMaybe(), distinctUntilChanged(), shareReplay(1));

  /**
   * While the store has no document (see hasRef$) this is loading. Combine with hasRef$ to tell "not keyed" from "still loading".
   */
  readonly documentLoadingState$: Observable<LoadingState<D>> = this.currentDocument$.pipe(
    map((x) => (x ? successResult(x) : beginLoading<D>())),
    shareReplay(1)
  );

  readonly currentId$: Observable<Maybe<FirestoreModelId>> = this.currentDocument$.pipe(
    map((x) => x?.id),
    shareReplay(1)
  );

  readonly currentKey$: Observable<Maybe<FirestoreModelKey>> = this.currentDocument$.pipe(
    map((x) => x?.key),
    shareReplay(1)
  );

  readonly id$: Observable<FirestoreModelId> = this.document$.pipe(
    map((x) => x.id),
    shareReplay(1)
  );

  readonly key$: Observable<FirestoreModelKey> = this.document$.pipe(
    map((x) => x.key),
    shareReplay(1)
  );

  readonly keyModelIds$: Observable<FirestoreModelId[]> = this.key$.pipe(map(firestoreModelIdsFromKey), shareReplay(1));
  readonly keyPairs$: Observable<FirestoreModelCollectionAndIdPair[]> = this.key$.pipe(map(firestoreModelKeyPartPairs), filterMaybe(), shareReplay(1));
  readonly keyPairObject$: Observable<FirestoreModelCollectionAndIdPairObject> = this.key$.pipe(map(firestoreModelKeyPairObject), filterMaybe(), shareReplay(1));

  readonly ref$: Observable<DocumentReference<T>> = this.document$.pipe(
    map((x) => x.documentRef),
    shareReplay(1)
  );

  readonly flatKey$: Observable<FlatFirestoreModelKey> = this.key$.pipe(
    map((x) => flatFirestoreModelKey(x)),
    shareReplay(1)
  );

  readonly twoWayFlatKey$: Observable<FlatFirestoreModelKey> = this.key$.pipe(
    map((x) => twoWayFlatFirestoreModelKey(x)),
    shareReplay(1)
  );

  /**
   * The current document's snapshot stream, or undefined while the store has no document.
   *
   * Each document gets one Firestore listener, shared by snapshot$ and snapshotLoadingState$. The sharing survives loadingStateFromObs()'s 50 ms resubscribe.
   * The stream completes, releasing the listener, when the document or stream settings change, the store is unkeyed, or the store is destroyed.
   */
  private readonly _currentSnapshotStream$: Observable<Maybe<Observable<DocumentSnapshot<T>>>> = combineLatest([this.currentDocument$, this.streamMode$, this.waitForServerSnapshot$]).pipe(
    switchMap(([document, mode, waitConfig]) => {
      let result: Observable<Maybe<Observable<DocumentSnapshot<T>>>>;

      if (document) {
        result = new Observable<Observable<DocumentSnapshot<T>>>((subscriber) => {
          const release = new Subject<void>();
          const source = waitConfig ? document.snapshotStream(mode, { includeMetadataChanges: true }).pipe(waitForServerSnapshot<T>(waitConfig)) : document.snapshotStream(mode);

          // takeUntil() must come before shareReplay() so completing the stream releases the listener.
          subscriber.next(source.pipe(takeUntil(release), shareReplay(1)));

          return () => {
            release.next();
            release.complete();
          };
        });
      } else {
        result = of(undefined);
      }

      return result;
    }),
    takeUntil(this.destroy$),
    shareReplay(1)
  );

  readonly snapshot$: Observable<DocumentSnapshot<T>> = this._currentSnapshotStream$.pipe(switchMap((x) => x ?? EMPTY));

  /**
   * While the store has no document (see hasRef$) this is loading. Combine with hasRef$ to tell "not keyed" from "still loading".
   *
   * Emits loading immediately when the store switches away from a previous document, so the previous document's snapshot never lingers.
   * A first keying keeps the 50 ms grace period so a fast cache hit does not flash a loading state.
   */
  readonly snapshotLoadingState$: Observable<LoadingState<DocumentSnapshot<T>>> = this._currentSnapshotStream$.pipe(
    scan((acc: DbxFirebaseDocumentStoreSnapshotStreamChange<T>, stream) => ({ stream, replacesPrevious: acc.stream != null }), { stream: undefined, replacesPrevious: false }),
    switchMap(({ stream, replacesPrevious }) => {
      let result: Observable<LoadingState<DocumentSnapshot<T>>>;

      if (stream) {
        const state = loadingStateFromObs(stream);
        result = replacesPrevious ? state.pipe(startWith(beginLoading<DocumentSnapshot<T>>())) : state;
      } else {
        // no document: loading at once when replacing a previous document, otherwise after the same 50 ms loadingStateFromObs() uses
        result = replacesPrevious ? of(beginLoading<DocumentSnapshot<T>>()) : timer(50).pipe(map(() => beginLoading<DocumentSnapshot<T>>()));
      }

      return result;
    }),
    shareReplay(1)
  );

  /**
   * While the store has no document (see hasRef$) this is loading. Combine with hasRef$ to tell "not keyed" from "still loading".
   */
  readonly dataLoadingState$: Observable<LoadingState<DocumentDataWithIdAndKey<T>>> = this.snapshotLoadingState$.pipe(
    map((x) => {
      let result: LoadingState<DocumentDataWithIdAndKey<T>>;

      if (x.value) {
        const data = documentDataWithIdAndKey(x.value);

        if (data) {
          result = successResult(data);
        } else {
          result = errorResult(modelDoesNotExistError());
        }
      } else {
        result = {
          ...x,
          value: undefined
        };
      }

      return result;
    }),
    shareReplay(1)
  );

  readonly currentData$: Observable<Maybe<DocumentDataWithIdAndKey<T>>> = this.dataLoadingState$.pipe(
    map((x) => x.value),
    shareReplay(1)
  );

  readonly data$: Observable<DocumentDataWithIdAndKey<T>> = this.currentData$.pipe(filterMaybe());

  readonly isLoadingData$ = this.dataLoadingState$.pipe(map(isLoadingStateLoading), distinctUntilChanged(), shareReplay(1));

  /**
   * Returns false while hasRef$ is false, and then returns exists$.
   */
  readonly currentExists$: Observable<boolean> = this.hasRef$.pipe(
    switchMap((hasRef) => {
      return hasRef ? this.exists$ : of(false);
    }),
    shareReplay(1)
  );

  readonly exists$: Observable<boolean> = this.currentData$.pipe(
    map((x) => isMaybeSo(x)),
    catchError((e) => {
      let result: Maybe<boolean>;

      if (isClientFirebaseError(e)) {
        switch (e.code) {
          case FIRESTORE_PERMISSION_DENIED_ERROR_CODE:
            result = false; // does not exist if permission is denied
            break;
        }
      }

      if (result == null) {
        throw e;
      }

      return of(result);
    }),
    shareReplay(1)
  );

  readonly doesNotExist$: Observable<boolean> = this.exists$.pipe(
    map((x) => !x),
    shareReplay(1)
  );

  readonly modelIdentity$: Observable<FirestoreModelIdentity> = this.firestoreCollectionLike$.pipe(
    map((x) => x.modelIdentity),
    shareReplay(1)
  );

  // MARK: State Changes
  readonly setStoreName = this.updater((state, storeName: Maybe<string>) => ({ ...state, storeName })) as (observableOrValue: Maybe<string> | Observable<Maybe<string>>) => Subscription;
  readonly setId = this.updater((state, id: Maybe<FirestoreModelId>) => (id ? { ...state, id, key: undefined, ref: undefined } : { ...state, id })) as (observableOrValue: Maybe<string> | Observable<Maybe<string>>) => Subscription;
  readonly setKey = this.updater((state, key: Maybe<FirestoreModelKey>) => (key ? { ...state, key, id: undefined, ref: undefined } : { ...state, key })) as (observableOrValue: Maybe<string> | Observable<Maybe<string>>) => Subscription;
  readonly setFlatKey = this.updater((state, key: Maybe<TwoWayFlatFirestoreModelKey>) => (key ? { ...state, key: inferKeyFromTwoWayFlatFirestoreModelKey(key), id: undefined, ref: undefined } : { ...state, key })) as (observableOrValue: Maybe<string> | Observable<Maybe<string>>) => Subscription;
  readonly setRef = this.updater((state, ref: Maybe<DocumentReference<T>>) => (ref ? { ...state, key: undefined, id: undefined, ref } : { ...state, ref })) as (observableOrValue: Maybe<DocumentReference<T>> | Observable<Maybe<DocumentReference<T>>>) => Subscription;

  readonly setStreamMode = this.updater((state, streamMode: FirestoreAccessorStreamMode) => ({ ...state, streamMode }));

  readonly setWaitForServerSnapshot = this.updater((state, waitForServerSnapshot: Maybe<WaitForServerSnapshotInput>) => ({ ...state, waitForServerSnapshot })) as (observableOrValue: Maybe<WaitForServerSnapshotInput> | Observable<Maybe<WaitForServerSnapshotInput>>) => Subscription;

  readonly clearRefs = this.updater((state) => ({ ...state, id: undefined, key: undefined, ref: undefined }));

  readonly setFirestoreCollection = this.updater((state, firestoreCollection: Maybe<FirestoreCollection<T, D>>) => ({ ...state, firestoreCollection }));
  readonly setFirestoreCollectionLike = this.updater((state, firestoreCollectionLike: Maybe<FirestoreCollectionLike<T, D>>) => ({ ...state, firestoreCollectionLike }));
}

function injectSingleItemIdIntoState<T, D extends FirestoreDocument<T> = FirestoreDocument<T>, C extends DbxFirebaseDocumentStoreContextState<T, D> = DbxFirebaseDocumentStoreContextState<T, D>>(state?: C | undefined): C | undefined {
  const id = (state?.firestoreCollection as RootSingleItemFirestoreCollection<T, D>)?.singleItemIdentifier;

  return state && id != null ? { ...state, id } : state;
}

/**
 * AbstractDbxFirebaseDocumentWithParentStore extension for use with RootSingleItemFirestoreCollection.
 */
export class AbstractRootSingleItemDbxFirebaseDocument<T, D extends FirestoreDocument<T> = FirestoreDocument<T>, C extends DbxFirebaseDocumentStoreContextState<T, D> = DbxFirebaseDocumentStoreContextState<T, D>> extends AbstractDbxFirebaseDocumentStore<T, D, C> {
  protected constructor(@Inject(null) @Optional() initialState?: C) {
    super(injectSingleItemIdIntoState<T, D, C>(initialState));
  }

  /**
   * Sets the SingleItemFirestoreCollection to use.
   */
  override readonly setFirestoreCollection = this.updater((state, firestoreCollection: Maybe<FirestoreCollection<T, D>>) => {
    let result: typeof state;

    if (firestoreCollection == null) {
      result = { ...state, firestoreCollection: null };
    } else {
      const id = (firestoreCollection as RootSingleItemFirestoreCollection<T, D>).singleItemIdentifier;

      if (id == null) {
        throw new Error('AbstractRootSingleItemDbxFirebaseDocument only accepts RootSingleItemFirestoreCollection values with a singleItemIdentifier set for setFirestoreCollection.');
      } else {
        result = { ...state, firestoreCollection, id };
      }
    }

    return result;
  });

  /**
   * Does nothing on a AbstractRootSingleItemDbxFirebaseDocument.
   *
   * Ref is set with the FirestoreCollection
   */
  override readonly setId = this.updater((state, _id: Maybe<FirestoreModelId>) => state) as (observableOrValue: Maybe<string> | Observable<Maybe<string>>) => Subscription;

  /**
   * Does nothing on a AbstractRootSingleItemDbxFirebaseDocument.
   *
   * Ref is set with the FirestoreCollection
   */
  override readonly setKey = this.updater((state, _key: Maybe<FirestoreModelKey>) => state) as (observableOrValue: Maybe<string> | Observable<Maybe<string>>) => Subscription;

  /**
   * Does nothing on a AbstractRootSingleItemDbxFirebaseDocument.
   *
   * Ref is set with the FirestoreCollection
   */
  override readonly setRef = this.updater((state, _ref: Maybe<DocumentReference<T>>) => state) as (observableOrValue: Maybe<DocumentReference<T>> | Observable<Maybe<DocumentReference<T>>>) => Subscription;

  override readonly clearRefs = this.updater((state) => state);
}

/**
 * Internal scan accumulator for AbstractDbxFirebaseDocumentStore's snapshotLoadingState$.
 */
interface DbxFirebaseDocumentStoreSnapshotStreamChange<T> {
  readonly stream: Maybe<Observable<DocumentSnapshot<T>>>;
  /**
   * Whether a previous document's stream existed, so its loading state must not linger.
   */
  readonly replacesPrevious: boolean;
}

export interface DbxFirebaseDocumentStoreContextState<T, D extends FirestoreDocument<T> = FirestoreDocument<T>> {
  readonly storeName?: Maybe<string>;
  readonly firestoreCollectionLike?: Maybe<FirestoreCollectionLike<T, D>>;
  readonly firestoreCollection?: Maybe<FirestoreCollection<T, D>>;
  readonly streamMode?: FirestoreAccessorStreamMode;
  /**
   * Holds cached snapshots as loading until the server answers, bounded by a timeout. Off by default.
   *
   * Only applies to the STREAM stream mode. Enabling it listens with includeMetadataChanges, so the store also emits when only
   * the snapshot metadata changes (local writes, connectivity).
   *
   * Use 'missing' to only hold a cached "does not exist" answer, or 'all' to hold every cached snapshot.
   */
  readonly waitForServerSnapshot?: Maybe<WaitForServerSnapshotInput>;
  readonly id?: Maybe<FirestoreModelId>;
  readonly key?: Maybe<FirestoreModelKey>;
  readonly ref?: Maybe<DocumentReference<T>>;
}
