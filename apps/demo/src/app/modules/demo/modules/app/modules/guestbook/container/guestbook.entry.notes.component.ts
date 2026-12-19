import { Component, computed, inject, input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { DbxFirebaseCollectionChangeDirective, DbxFirebaseNoteTreeNoteCollectionStoreDirective } from '@dereekb/dbx-firebase';
import { type DocumentDataWithIdAndKey, noteTreeNotesForSubjectAndTypeQuery } from '@dereekb/firebase';
import { type GuestbookEntry } from 'demo-firebase';
import { DemoGuestbookNotesContext } from './guestbook.notes.context';
import { DemoGuestbookEntryNoteComponent } from './guestbook.entry.note.component';
import { DemoGuestbookEntryNoteAddComponent } from './guestbook.entry.note.add.component';

/**
 * The secret notes of one guestbook entry: one list per note type, with an add form where the type's policy and the
 * guestbook lock allow it.
 */
@Component({
  selector: 'app-guestbook-entry-notes',
  template: `
    @for (vm of typeViewModelsSignal(); track vm.typeConfig.type) {
      <div class="dbx-pb3" dbxFirebaseNoteTreeNoteCollection #notes="dbxFirebaseNoteTreeNoteCollection" [constraints]="vm.constraints" dbxFirebaseCollectionChange="auto">
        <h5>{{ vm.typeConfig.name }}{{ vm.typeConfig.mode === 'thread' ? 's' : '' }}</h5>
        @let noteList = (notes.store.allDocumentData$ | async) ?? [];
        @for (note of noteList; track note.key) {
          <app-guestbook-entry-note [note]="note" [typeConfig]="vm.typeConfig"></app-guestbook-entry-note>
        } @empty {
          <p class="dbx-hint">{{ vm.typeConfig.mode === 'single' ? 'No moderation note yet' : 'No comments yet' }}</p>
        }
        @if (notesContext.isTypeFrozen(vm.typeConfig.type)) {
          <p class="dbx-hint">Frozen while the guestbook is locked</p>
        } @else if (notesContext.canAddNote(vm.typeConfig.type) && (vm.typeConfig.mode !== 'single' || noteList.length === 0)) {
          <app-guestbook-entry-note-add [entryKey]="entry().key" [typeConfig]="vm.typeConfig"></app-guestbook-entry-note-add>
        }
      </div>
    }
  `,
  imports: [AsyncPipe, DbxFirebaseNoteTreeNoteCollectionStoreDirective, DbxFirebaseCollectionChangeDirective, DemoGuestbookEntryNoteComponent, DemoGuestbookEntryNoteAddComponent]
})
export class DemoGuestbookEntryNotesComponent {
  readonly notesContext = inject(DemoGuestbookNotesContext);

  readonly entry = input.required<DocumentDataWithIdAndKey<GuestbookEntry>>();

  readonly entryKeySignal = computed(() => this.entry().key);

  /**
   * One list per note type. Depends only on the entry key and the type configs, so the queries are not rebuilt when
   * the lock or the counts change.
   */
  readonly typeViewModelsSignal = computed(() => {
    const entryKey = this.entryKeySignal();
    return this.notesContext.noteTypeConfigsSignal().map((typeConfig) => ({ typeConfig, constraints: noteTreeNotesForSubjectAndTypeQuery(entryKey, typeConfig.type) }));
  });
}
