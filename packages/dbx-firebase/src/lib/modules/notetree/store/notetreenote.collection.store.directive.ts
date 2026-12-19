import { Directive, inject } from '@angular/core';
import { type NoteTree, type NoteTreeDocument, type NoteTreeNote, type NoteTreeNoteDocument } from '@dereekb/firebase';
import { NoteTreeNoteCollectionStore } from './notetreenote.collection.store';
import { DbxFirebaseCollectionWithParentStoreDirective, provideDbxFirebaseCollectionWithParentStoreDirective } from '../../../model/modules/store/store.subcollection.directive';

/**
 * Directive providing a {@link NoteTreeNoteCollectionStore} for querying the notes of a NoteTree within a template.
 */
@Directive({
  selector: '[dbxFirebaseNoteTreeNoteCollection]',
  exportAs: 'dbxFirebaseNoteTreeNoteCollection',
  providers: provideDbxFirebaseCollectionWithParentStoreDirective(DbxFirebaseNoteTreeNoteCollectionStoreDirective, NoteTreeNoteCollectionStore)
})
export class DbxFirebaseNoteTreeNoteCollectionStoreDirective extends DbxFirebaseCollectionWithParentStoreDirective<NoteTreeNote, NoteTree, NoteTreeNoteDocument, NoteTreeDocument, NoteTreeNoteCollectionStore> {
  constructor() {
    super(inject(NoteTreeNoteCollectionStore));
  }
}
