import { Injectable, inject } from '@angular/core';
import { AbstractDbxFirebaseDocumentStore } from '../../../model/modules/store/store.document';
import {
  AppNoteTreeConfigService,
  type CreateNoteTreeNoteParams,
  expandNoteTreePeriod,
  type FirestoreModelKey,
  getDataFromDocumentSnapshots,
  inferNoteTreeOwnerKey,
  isValidNoteTreeOwnerKey,
  latestSnapshotsFromDocuments,
  loadDocumentsForIds,
  type NoteTree,
  type NoteTreeConfig,
  type NoteTreeDocument,
  NoteTreeFirestoreCollections,
  NoteTreeFunctions,
  noteTreeIdForOwner,
  type NoteTreePeriodCode,
  type NoteTreePeriodExpansion,
  type OnCallCreateModelResult
} from '@dereekb/firebase';
import { type LoadingState, loadingStateFromObs, type ObservableOrValue, asObservable } from '@dereekb/rxjs';
import { type Maybe, unique } from '@dereekb/util';
import { combineLatest, distinctUntilChanged, first, from, map, type Observable, of, shareReplay, switchMap, type Subscription } from 'rxjs';

/**
 * Params for {@link NoteTreeDocumentStore.createNoteTreeNote}. The `owner` is injected from the store's tree id.
 */
export type NoteTreeDocumentStoreCreateNoteParams = Omit<CreateNoteTreeNoteParams, 'owner'>;

/**
 * Returns the {@link NoteTreeId} for the owner key, or undefined when the key is missing or not a valid NoteTree owner.
 *
 * @param ownerKey - The candidate owner key.
 * @returns The tree id, or undefined.
 */
function noteTreeIdForOwnerOrUndefined(ownerKey: Maybe<FirestoreModelKey>): Maybe<string> {
  return ownerKey && isValidNoteTreeOwnerKey(ownerKey) ? noteTreeIdForOwner(ownerKey) : undefined;
}

/**
 * Document store for the root {@link NoteTree} of one owner model.
 *
 * The tree is the access boundary: the app's security rules decide who may read the root, its period index and its
 * notes, so every client read here is rule-gated. Every write goes through the NoteTree callables; the server also
 * rewrites the period index in the same transaction.
 *
 * Key the store with {@link setOwnerKey}. The tree id is the owner's two-way flat key, so the two-way-key directives
 * (`dbxFirebaseDocumentStoreIdFromTwoWayModelKey`) work too.
 *
 * The NoteTreePeriod and NoteTreeNote stores pick this store up as their parent when it is provided above them. The
 * parent link uses the document reference rather than its data, so the child stores work before the root exists.
 */
@Injectable()
export class NoteTreeDocumentStore extends AbstractDbxFirebaseDocumentStore<NoteTree, NoteTreeDocument> {
  readonly noteTreeFunctions = inject(NoteTreeFunctions);
  readonly noteTreeFirestoreCollections = inject(NoteTreeFirestoreCollections);
  readonly appNoteTreeConfigService = inject(AppNoteTreeConfigService, { optional: true });

  constructor() {
    super({ firestoreCollection: inject(NoteTreeFirestoreCollections).noteTreeCollection });
  }

  /**
   * Keys this store by the tree of the given owner model. This is the primary way to key the store.
   *
   * A missing key, or one that is not a valid NoteTree owner key, clears the store's id instead of throwing.
   *
   * @param ownerKey - The owner model's key, e.g. `gb/abc`.
   * @returns The subscription that feeds the id.
   */
  setOwnerKey(ownerKey: ObservableOrValue<Maybe<FirestoreModelKey>>): Subscription {
    return this.setId(asObservable(ownerKey).pipe(map(noteTreeIdForOwnerOrUndefined)));
  }

  /**
   * Key of the owner model, derived from the tree id. Available before the root document exists.
   */
  readonly ownerKey$: Observable<FirestoreModelKey> = this.id$.pipe(map(inferNoteTreeOwnerKey), distinctUntilChanged(), shareReplay(1));

  /**
   * The tree's group key, when its owner config set one. Undefined until the root exists.
   */
  readonly groupKey$: Observable<Maybe<FirestoreModelKey>> = this.currentData$.pipe(
    map((x) => x?.gk),
    distinctUntilChanged(),
    shareReplay(1)
  );

  /**
   * The registered {@link NoteTreeConfig} of this tree's owner type.
   *
   * Emits undefined when no {@link AppNoteTreeConfigService} is provided (see `provideDbxFirebaseNoteTreeConfigService()`)
   * or the owner type is not registered.
   */
  readonly noteTreeConfig$: Observable<Maybe<NoteTreeConfig>> = this.id$.pipe(
    map((id) => this.appNoteTreeConfigService?.noteTreeConfigForNoteTreeId(id)),
    distinctUntilChanged(),
    shareReplay(1)
  );

  /**
   * Creates a note in this tree. The `owner` param is injected from the store's tree id.
   *
   * Unlike `firebaseDocumentStoreCreateFunction()`, this does not re-key the store to the created note.
   *
   * @param params - The note's subject, type and body.
   * @returns The loading state of the create call.
   */
  createNoteTreeNote(params: NoteTreeDocumentStoreCreateNoteParams): Observable<LoadingState<OnCallCreateModelResult>> {
    return this.ownerKey$.pipe(
      first(),
      switchMap((owner) => loadingStateFromObs(from(this.noteTreeFunctions.noteTreeNote.createNoteTreeNote({ ...params, owner })))),
      shareReplay(1)
    );
  }

  /**
   * Streams the decoded period docs of this tree for the given period codes. This is the "subjects to periods" loader.
   *
   * Periods that do not exist are omitted, and the stream updates live, so counts follow note writes.
   *
   * Recipe: compute the codes with `noteTreePeriodCodesForDates(config.period, subjects.map((x) => x.createdAt))`, then
   * read a subject's counts with `noteTreeSubjectNoteCount(expansions, subjectKey, type)`.
   *
   * @param periodCodes - The period codes to load.
   * @returns The expansions of the existing periods.
   */
  periodExpansionsForCodes(periodCodes: ObservableOrValue<Maybe<NoteTreePeriodCode[]>>): Observable<NoteTreePeriodExpansion[]> {
    return combineLatest([this.document$, asObservable(periodCodes)]).pipe(
      switchMap(([noteTree, codes]) => {
        const uniqueCodes = unique(codes ?? []);
        let result: Observable<NoteTreePeriodExpansion[]>;

        if (uniqueCodes.length > 0) {
          const accessor = this.noteTreeFirestoreCollections.noteTreePeriodCollectionFactory(noteTree).documentAccessor();
          const documents = loadDocumentsForIds(accessor, uniqueCodes);
          result = latestSnapshotsFromDocuments(documents).pipe(map((snapshots) => getDataFromDocumentSnapshots(snapshots).map(expandNoteTreePeriod)));
        } else {
          result = of([]);
        }

        return result;
      }),
      shareReplay(1)
    );
  }
}
