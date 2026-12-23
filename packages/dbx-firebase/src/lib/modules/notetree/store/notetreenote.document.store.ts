import { Injectable, inject } from '@angular/core';
import { AbstractDbxFirebaseDocumentWithParentStore } from '../../../model/modules/store/store.subcollection.document';
import { firebaseDocumentStoreDeleteFunction, firebaseDocumentStoreUpdateFunction } from '../../../model/modules/store/store.document.crud';
import { type NoteTree, type NoteTreeDocument, NoteTreeFirestoreCollections, NoteTreeFunctions, type NoteTreeNote, type NoteTreeNoteDocument } from '@dereekb/firebase';
import { NoteTreeDocumentStore } from './notetree.document.store';

/**
 * Document store for one {@link NoteTreeNote}, under a parent {@link NoteTreeDocumentStore} that is picked up
 * automatically when provided above this store.
 *
 * Reads are rule-gated by the tree. Edits and deletes go through the NoteTree callables, which apply the note type's
 * edit and delete policies server-side.
 */
@Injectable()
export class NoteTreeNoteDocumentStore extends AbstractDbxFirebaseDocumentWithParentStore<NoteTreeNote, NoteTree, NoteTreeNoteDocument, NoteTreeDocument> {
  readonly noteTreeFunctions = inject(NoteTreeFunctions);

  constructor() {
    const collections = inject(NoteTreeFirestoreCollections);
    super({ collectionFactory: collections.noteTreeNoteCollectionFactory, firestoreCollectionLike: collections.noteTreeNoteCollectionGroup });
    const parent = inject(NoteTreeDocumentStore, { optional: true });

    if (parent) {
      this.setParentStore(parent);
    }
  }

  /**
   * Edits this note's body. The store's key is injected, so callers pass `{ body }`.
   */
  readonly updateNoteTreeNote = firebaseDocumentStoreUpdateFunction(this, this.noteTreeFunctions.noteTreeNote.updateNoteTreeNote);

  /**
   * Deletes this note, then clears the store's refs. The store's key is injected, so callers pass `{}`.
   */
  readonly deleteNoteTreeNote = firebaseDocumentStoreDeleteFunction(this, this.noteTreeFunctions.noteTreeNote.deleteNoteTreeNote);
}
