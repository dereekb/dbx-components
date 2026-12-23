import { Directive, inject } from '@angular/core';
import { DbxFirebaseDocumentStoreDirective, provideDbxFirebaseDocumentStoreDirective } from '../../../model/modules/store/store.document.directive';
import { type NoteTreePeriod, type NoteTreePeriodDocument } from '@dereekb/firebase';
import { NoteTreePeriodDocumentStore } from './notetreeperiod.document.store';

/**
 * Directive providing a {@link NoteTreePeriodDocumentStore} for one period of a NoteTree.
 */
@Directive({
  selector: '[dbxFirebaseNoteTreePeriodDocument]',
  exportAs: 'dbxFirebaseNoteTreePeriodDocument',
  providers: provideDbxFirebaseDocumentStoreDirective(DbxFirebaseNoteTreePeriodDocumentStoreDirective, NoteTreePeriodDocumentStore)
})
export class DbxFirebaseNoteTreePeriodDocumentStoreDirective extends DbxFirebaseDocumentStoreDirective<NoteTreePeriod, NoteTreePeriodDocument, NoteTreePeriodDocumentStore> {
  constructor() {
    super(inject(NoteTreePeriodDocumentStore));
  }
}
