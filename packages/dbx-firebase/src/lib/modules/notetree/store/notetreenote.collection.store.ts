import { Injectable, inject } from '@angular/core';
import { AbstractDbxFirebaseCollectionWithParentStore } from '../../../model/modules/store/store.subcollection';
import { type NoteTree, type NoteTreeDocument, NoteTreeFirestoreCollections, type NoteTreeNote, type NoteTreeNoteDocument } from '@dereekb/firebase';
import { NoteTreeDocumentStore } from './notetree.document.store';

/**
 * Collection store for {@link NoteTreeNote} docs of the parent {@link NoteTreeDocumentStore}, which is picked up
 * automatically when provided above this store.
 *
 * Set the query with one of the tagged factories, such as `noteTreeNotesForSubjectAndTypeQuery(subjectKey, type)`,
 * `noteTreeNotesForSubjectQuery(subjectKey)` or `noteTreeNotesForPeriodQuery(periodCode)`. They are meant to run
 * inside one tree, i.e. in parent mode: the tree is the access boundary the security rules check.
 */
@Injectable()
export class NoteTreeNoteCollectionStore extends AbstractDbxFirebaseCollectionWithParentStore<NoteTreeNote, NoteTree, NoteTreeNoteDocument, NoteTreeDocument> {
  constructor() {
    const collections = inject(NoteTreeFirestoreCollections);
    super({ collectionFactory: collections.noteTreeNoteCollectionFactory, collectionGroup: collections.noteTreeNoteCollectionGroup });
    const parent = inject(NoteTreeDocumentStore, { optional: true });

    if (parent) {
      this.setParentStore(parent);
    }
  }
}
