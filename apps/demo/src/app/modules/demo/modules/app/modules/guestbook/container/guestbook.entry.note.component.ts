import { Component, computed, inject, input, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { DbxActionModule, DbxButtonModule, type DbxActionConfirmConfig } from '@dereekb/dbx-web';
import { DbxActionFormDirective, DbxFormSourceDirective } from '@dereekb/dbx-form';
import { cleanSubscription } from '@dereekb/dbx-core';
import { NoteTreeNoteDocumentStore } from '@dereekb/dbx-firebase';
import { type DocumentDataWithIdAndKey, type NoteTreeNote, type NoteTreeNoteTypeConfig } from '@dereekb/firebase';
import { type WorkUsingContext } from '@dereekb/rxjs';
import { DemoGuestbookNoteFormComponent, type DemoGuestbookNoteFormFieldsConfig, type DemoGuestbookNoteFormValue } from 'demo-components';
import { DemoGuestbookNotesContext } from './guestbook.notes.context';

/**
 * One secret note: its body, author and times, with inline edit and delete where the type's policy allows.
 */
@Component({
  selector: 'app-guestbook-entry-note',
  template: `
    @let n = note();
    @let change = changeAccessSignal();
    <div class="dbx-pb2">
      @if (editingSignal()) {
        <div dbxAction dbxActionEnforceModified dbxActionSnackbarError [dbxActionHandler]="handleUpdate" [dbxActionSuccessHandler]="handleUpdateSuccess">
          <demo-guestbook-note-form dbxActionForm [dbxFormSource]="editSourceSignal()" [config]="formConfigSignal()"></demo-guestbook-note-form>
          <dbx-button dbxActionButton [raised]="true" color="primary" text="Save"></dbx-button>
          <dbx-button-spacer></dbx-button-spacer>
          <dbx-button text="Cancel" (buttonClick)="editingSignal.set(false)"></dbx-button>
        </div>
      } @else {
        <div>{{ n.b }}</div>
        <div class="dbx-hint dbx-small">
          {{ isAuthorSignal() ? 'You' : 'Another user' }} · {{ n.cat | date: 'medium' }}
          @if (isEditedSignal()) {
            · edited {{ n.uat | date: 'medium' }}
          }
        </div>
        <div class="dbx-flex-bar dbx-button-wrap-group">
          @if (change.canEdit) {
            <dbx-button text="Edit" icon="edit" (buttonClick)="editingSignal.set(true)"></dbx-button>
          }
          @if (change.canEdit && change.canDelete) {
            <dbx-button-spacer></dbx-button-spacer>
          }
          @if (change.canDelete) {
            <ng-container dbxAction dbxActionValue dbxActionSnackbarError [dbxActionConfirm]="deleteConfirmConfig" [dbxActionHandler]="handleDelete">
              <dbx-button dbxActionButton color="warn" icon="delete" text="Delete"></dbx-button>
            </ng-container>
          }
          @if (typeConfig().delete === 'none') {
            <span class="dbx-hint dbx-ml2">{{ typeConfig().name }}s can't be deleted.</span>
          }
        </div>
      }
    </div>
  `,
  providers: [NoteTreeNoteDocumentStore],
  imports: [DatePipe, DbxActionModule, DbxButtonModule, DbxActionFormDirective, DbxFormSourceDirective, DemoGuestbookNoteFormComponent]
})
export class DemoGuestbookEntryNoteComponent {
  readonly noteStore = inject(NoteTreeNoteDocumentStore);
  readonly notesContext = inject(DemoGuestbookNotesContext);

  readonly note = input.required<DocumentDataWithIdAndKey<NoteTreeNote>>();
  readonly typeConfig = input.required<NoteTreeNoteTypeConfig>();

  readonly editingSignal = signal(false);

  readonly noteKeySignal = computed(() => this.note().key);
  readonly isAuthorSignal = computed(() => this.note().cby === this.notesContext.accessSignal()?.uid);
  readonly isEditedSignal = computed(() => this.note().uat.getTime() > this.note().cat.getTime());
  readonly changeAccessSignal = computed(() => this.notesContext.noteChangeAccess(this.note(), this.typeConfig()));
  readonly editSourceSignal = computed<Partial<DemoGuestbookNoteFormValue>>(() => ({ body: this.note().b }));
  readonly formConfigSignal = computed<DemoGuestbookNoteFormFieldsConfig>(() => ({ maxLength: this.typeConfig().maxBodyLength }));

  readonly deleteConfirmConfig: DbxActionConfirmConfig = { title: 'Delete note', prompt: 'Delete this note? This cannot be undone.', confirmText: 'Delete' };

  constructor() {
    cleanSubscription(this.noteStore.setKey(toObservable(this.noteKeySignal)));
  }

  readonly handleUpdate: WorkUsingContext<DemoGuestbookNoteFormValue> = (value, context) => {
    context.startWorkingWithLoadingStateObservable(this.noteStore.updateNoteTreeNote({ body: value.body }));
  };

  readonly handleUpdateSuccess = () => {
    this.editingSignal.set(false);
  };

  readonly handleDelete: WorkUsingContext = (_, context) => {
    context.startWorkingWithLoadingStateObservable(this.noteStore.deleteNoteTreeNote({}));
  };
}
