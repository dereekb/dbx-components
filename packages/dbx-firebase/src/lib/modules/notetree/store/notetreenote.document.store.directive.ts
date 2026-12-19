import { Directive, inject } from '@angular/core';
import { DbxFirebaseDocumentStoreDirective, provideDbxFirebaseDocumentStoreDirective } from '../../../model/modules/store/store.document.directive';
import { type NoteTreeNote, type NoteTreeNoteDocument } from '@dereekb/firebase';
import { NoteTreeNoteDocumentStore } from './notetreenote.document.store';

/**
 * Directive providing a {@link NoteTreeNoteDocumentStore} for one note of a NoteTree.
 */
@Directive({
  selector: '[dbxFirebaseNoteTreeNoteDocument]',
  exportAs: 'dbxFirebaseNoteTreeNoteDocument',
  providers: provideDbxFirebaseDocumentStoreDirective(DbxFirebaseNoteTreeNoteDocumentStoreDirective, NoteTreeNoteDocumentStore)
})
export class DbxFirebaseNoteTreeNoteDocumentStoreDirective extends DbxFirebaseDocumentStoreDirective<NoteTreeNote, NoteTreeNoteDocument, NoteTreeNoteDocumentStore> {
  constructor() {
    super(inject(NoteTreeNoteDocumentStore));
  }
}
