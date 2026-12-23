import { Component, computed, inject, input, viewChild } from '@angular/core';
import { DbxActionModule, DbxButtonModule } from '@dereekb/dbx-web';
import { DbxActionFormDirective } from '@dereekb/dbx-form';
import { NoteTreeDocumentStore } from '@dereekb/dbx-firebase';
import { type NoteTreeNoteTypeConfig, type NoteTreeSubjectKey, type OnCallCreateModelResult } from '@dereekb/firebase';
import { type WorkUsingContext } from '@dereekb/rxjs';
import { DemoGuestbookNoteFormComponent, type DemoGuestbookNoteFormFieldsConfig, type DemoGuestbookNoteFormValue } from 'demo-components';

/**
 * Add form for one note type on one guestbook entry. Creates the note through the tree store, then clears the form.
 */
@Component({
  selector: 'app-guestbook-entry-note-add',
  template: `
    <div dbxAction dbxActionEnforceModified dbxActionSnackbarError [dbxActionHandler]="handleCreate" [dbxActionSuccessHandler]="handleCreateSuccess">
      <demo-guestbook-note-form dbxActionForm [config]="formConfigSignal()"></demo-guestbook-note-form>
      <dbx-button dbxActionButton [raised]="true" color="primary" [text]="addTextSignal()"></dbx-button>
    </div>
  `,
  imports: [DbxActionModule, DbxButtonModule, DbxActionFormDirective, DemoGuestbookNoteFormComponent]
})
export class DemoGuestbookEntryNoteAddComponent {
  readonly noteTreeStore = inject(NoteTreeDocumentStore);

  readonly entryKey = input.required<NoteTreeSubjectKey>();
  readonly typeConfig = input.required<NoteTreeNoteTypeConfig>();

  readonly form = viewChild.required(DemoGuestbookNoteFormComponent);

  readonly formConfigSignal = computed<DemoGuestbookNoteFormFieldsConfig>(() => ({ maxLength: this.typeConfig().maxBodyLength }));
  readonly addTextSignal = computed(() => `Add ${this.typeConfig().name.toLowerCase()}`);

  readonly handleCreate: WorkUsingContext<DemoGuestbookNoteFormValue, OnCallCreateModelResult> = (value, context) => {
    context.startWorkingWithLoadingStateObservable(this.noteTreeStore.createNoteTreeNote({ subject: this.entryKey(), type: this.typeConfig().type, body: value.body }));
  };

  readonly handleCreateSuccess = () => {
    this.form().resetForm();
  };
}
