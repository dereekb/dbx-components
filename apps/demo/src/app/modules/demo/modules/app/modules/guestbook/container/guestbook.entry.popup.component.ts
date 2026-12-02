import { Component } from '@angular/core';
import { AbstractDialogDirective, DbxActionModule, DbxButtonModule, DbxDialogModule, DbxErrorComponent } from '@dereekb/dbx-web';
import { type MatDialog } from '@angular/material/dialog';
import { type WorkUsingContext, switchMapWhileTrue, type IsEqualFunction } from '@dereekb/rxjs';
import { DemoGuestbookEntryFormComponent, type DemoGuestbookEntryFormValue, type GuestbookEntryDocumentStore } from 'demo-components';
import { GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE, type InsertGuestbookEntryResult } from 'demo-firebase';
import { DbxFirebasePushNotificationPromptComponent } from '@dereekb/dbx-firebase';
import { map } from 'rxjs';
import { DbxActionFormDirective, DbxFormSourceDirective } from '@dereekb/dbx-form';
import { toSignal } from '@angular/core/rxjs-interop';

export interface DemoGuestbookEntryPopupComponentConfig {
  readonly guestbookEntryDocumentStore: GuestbookEntryDocumentStore;
}

@Component({
  template: `
    <dbx-dialog-content>
      <p class="dbx-note">Enter your message for the guest book.</p>
      <div dbxAction dbxActionEnforceModified [dbxActionHandler]="handleUpdateEntry">
        <demo-guestbook-entry-form dbxActionForm [dbxFormSource]="data$" [dbxActionFormIsEqual]="isFormSame"></demo-guestbook-entry-form>
        <p></p>
        <dbx-button [raised]="true" [text]="existsSignal() ? 'Save Changes' : 'Create Guestbook Entry'" dbxActionButton></dbx-button>
        <dbx-error dbxActionError></dbx-error>
      </div>
      <!-- a high-intent moment: the soft ask only renders while push can be turned on here and the user has not dismissed it -->
      <dbx-firebase-push-notification-prompt class="d-block dbx-pt3" placement="guestbook-entry" [optInTemplateTypes]="pushOptInTemplateTypes" message="Get notified when someone likes your entry."></dbx-firebase-push-notification-prompt>
    </dbx-dialog-content>
  `,
  imports: [DbxActionFormDirective, DbxDialogModule, DbxActionModule, DbxFormSourceDirective, DbxButtonModule, DemoGuestbookEntryFormComponent, DbxErrorComponent, DbxFirebasePushNotificationPromptComponent]
})
export class DemoGuestbookEntryPopupComponent extends AbstractDialogDirective<unknown, DemoGuestbookEntryPopupComponentConfig> {
  get guestbookEntryDocumentStore(): GuestbookEntryDocumentStore {
    return this.data.guestbookEntryDocumentStore;
  }

  get data$() {
    return this.guestbookEntryDocumentStore.data$;
  }

  get exists$() {
    return this.guestbookEntryDocumentStore.exists$;
  }

  readonly existsSignal = toSignal(this.exists$);

  readonly pushOptInTemplateTypes = [GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE];

  static openPopup(matDialog: MatDialog, config: DemoGuestbookEntryPopupComponentConfig) {
    return matDialog.open(DemoGuestbookEntryPopupComponent, {
      data: config
    });
  }

  readonly isFormSame: IsEqualFunction<DemoGuestbookEntryFormValue> = (value) => {
    return this.exists$.pipe(
      switchMapWhileTrue<boolean>(
        this.data$.pipe(
          map((current) => {
            return current.message === value.message && current.signed === value.signed && current.published === value.published;
          })
        ),
        false
      )
    );
  };

  readonly handleUpdateEntry: WorkUsingContext<DemoGuestbookEntryFormValue, InsertGuestbookEntryResult> = (value, context) => {
    context.startWorkingWithLoadingStateObservable(this.guestbookEntryDocumentStore.insertEntry(value));
  };
}
