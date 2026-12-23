import { Injectable, inject } from '@angular/core';
import { AbstractDbxFirebaseDocumentWithParentStore } from '../../../model/modules/store/store.subcollection.document';
import { expandNoteTreePeriod, type NoteTree, type NoteTreeDocument, NoteTreeFirestoreCollections, type NoteTreePeriod, type NoteTreePeriodCode, type NoteTreePeriodDocument, type NoteTreePeriodExpansion } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { distinctUntilChanged, map, type Observable, shareReplay } from 'rxjs';
import { NoteTreeDocumentStore } from './notetree.document.store';

/**
 * Document store for one {@link NoteTreePeriod}: the index of which subjects have notes, per type, in one period.
 *
 * Keyed by period code (`setId('2026-12')`) under a parent {@link NoteTreeDocumentStore}, which is picked up
 * automatically when provided above this store. Reads are rule-gated by the tree; the server rewrites the index on
 * every note write, so the client never writes it.
 */
@Injectable()
export class NoteTreePeriodDocumentStore extends AbstractDbxFirebaseDocumentWithParentStore<NoteTreePeriod, NoteTree, NoteTreePeriodDocument, NoteTreeDocument> {
  constructor() {
    const collections = inject(NoteTreeFirestoreCollections);
    super({ collectionFactory: collections.noteTreePeriodCollectionFactory, firestoreCollectionLike: collections.noteTreePeriodCollectionGroup });
    const parent = inject(NoteTreeDocumentStore, { optional: true });

    if (parent) {
      this.setParentStore(parent);
    }
  }

  /**
   * The period code of the loaded period, or undefined before it exists.
   */
  readonly periodCode$: Observable<Maybe<NoteTreePeriodCode>> = this.currentData$.pipe(
    map((x) => x?.p),
    distinctUntilChanged(),
    shareReplay(1)
  );

  /**
   * The decoded period: per note type, every subject with notes and its count. Undefined before the period exists.
   */
  readonly expansion$: Observable<Maybe<NoteTreePeriodExpansion>> = this.currentData$.pipe(
    map((x) => (x ? expandNoteTreePeriod(x) : undefined)),
    shareReplay(1)
  );
}
