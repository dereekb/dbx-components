import { Injectable, inject } from '@angular/core';
import { AbstractDbxFirebaseCollectionWithParentStore } from '../../../model/modules/store/store.subcollection';
import { expandNoteTreePeriod, type FirestoreModelKey, type NoteTree, type NoteTreeDocument, NoteTreeFirestoreCollections, type NoteTreePeriod, type NoteTreePeriodDocument, type NoteTreePeriodExpansion, noteTreePeriodsForGroupQuery } from '@dereekb/firebase';
import { asObservable, type ObservableOrValue } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { map, type Observable, shareReplay, type Subscription } from 'rxjs';
import { NoteTreeDocumentStore } from './notetree.document.store';

/**
 * Collection store for {@link NoteTreePeriod} docs.
 *
 * In parent mode (the default) it lists the periods of the parent {@link NoteTreeDocumentStore}, which is picked up
 * automatically when provided above this store. Use {@link setGroupKey} to list periods across every tree that shares a
 * group key.
 */
@Injectable()
export class NoteTreePeriodCollectionStore extends AbstractDbxFirebaseCollectionWithParentStore<NoteTreePeriod, NoteTree, NoteTreePeriodDocument, NoteTreeDocument> {
  constructor() {
    const collections = inject(NoteTreeFirestoreCollections);
    super({ collectionFactory: collections.noteTreePeriodCollectionFactory, collectionGroup: collections.noteTreePeriodCollectionGroup });
    const parent = inject(NoteTreeDocumentStore, { optional: true });

    if (parent) {
      this.setParentStore(parent);
    }
  }

  /**
   * The decoded periods of the loaded docs.
   */
  readonly expansions$: Observable<NoteTreePeriodExpansion[]> = this.allDocumentData$.pipe(
    map((x) => x.map(expandNoteTreePeriod)),
    shareReplay(1)
  );

  /**
   * Switches the store to a collection-group query over the periods of every tree with the given group key.
   *
   * This is the only valid group query: the security rules only allow a collection-group period list that carries the
   * `gk` equality filter, so an unfiltered group query is denied. A missing group key sets no constraints, which keeps
   * the store idle.
   *
   * @param groupKey - The group key, e.g. `pr/<uid>`.
   * @returns The subscription that feeds the constraints.
   */
  setGroupKey(groupKey: ObservableOrValue<Maybe<FirestoreModelKey>>): Subscription {
    this.setSourceMode('group');
    return this.setConstraints(asObservable(groupKey).pipe(map((gk) => (gk ? noteTreePeriodsForGroupQuery(gk) : undefined))));
  }
}
