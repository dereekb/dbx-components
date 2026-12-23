import { Directive, inject } from '@angular/core';
import { type NoteTree, type NoteTreeDocument, type NoteTreePeriod, type NoteTreePeriodDocument } from '@dereekb/firebase';
import { NoteTreePeriodCollectionStore } from './notetreeperiod.collection.store';
import { DbxFirebaseCollectionWithParentStoreDirective, provideDbxFirebaseCollectionWithParentStoreDirective } from '../../../model/modules/store/store.subcollection.directive';

/**
 * Directive providing a {@link NoteTreePeriodCollectionStore} for querying the periods of a NoteTree within a template.
 */
@Directive({
  selector: '[dbxFirebaseNoteTreePeriodCollection]',
  exportAs: 'dbxFirebaseNoteTreePeriodCollection',
  providers: provideDbxFirebaseCollectionWithParentStoreDirective(DbxFirebaseNoteTreePeriodCollectionStoreDirective, NoteTreePeriodCollectionStore)
})
export class DbxFirebaseNoteTreePeriodCollectionStoreDirective extends DbxFirebaseCollectionWithParentStoreDirective<NoteTreePeriod, NoteTree, NoteTreePeriodDocument, NoteTreeDocument, NoteTreePeriodCollectionStore> {
  constructor() {
    super(inject(NoteTreePeriodCollectionStore));
  }
}
