import { Directive, inject } from '@angular/core';
import { DbxFirebaseDocumentStoreDirective, provideDbxFirebaseDocumentStoreDirective } from '../../../model/modules/store/store.document.directive';
import { type NoteTree, type NoteTreeDocument } from '@dereekb/firebase';
import { NoteTreeDocumentStore } from './notetree.document.store';

/**
 * Directive providing a {@link NoteTreeDocumentStore} for the root NoteTree of one owner model.
 */
@Directive({
  selector: '[dbxFirebaseNoteTreeDocument]',
  exportAs: 'dbxFirebaseNoteTreeDocument',
  providers: provideDbxFirebaseDocumentStoreDirective(DbxFirebaseNoteTreeDocumentStoreDirective, NoteTreeDocumentStore)
})
export class DbxFirebaseNoteTreeDocumentStoreDirective extends DbxFirebaseDocumentStoreDirective<NoteTree, NoteTreeDocument, NoteTreeDocumentStore> {
  constructor() {
    super(inject(NoteTreeDocumentStore));
  }
}
