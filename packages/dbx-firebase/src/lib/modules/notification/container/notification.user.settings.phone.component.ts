import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DbxActionButtonDirective, DbxActionDirective, DbxActionEnforceModifiedDirective, DbxActionHandlerDirective } from '@dereekb/dbx-core';
import { DbxActionFormDirective, DbxFormSourceDirective } from '@dereekb/dbx-form';
import { DbxActionSnackbarErrorDirective, DbxButtonComponent } from '@dereekb/dbx-web';
import { type IsModifiedFunction, type WorkUsingContext } from '@dereekb/rxjs';
import { combineLatest, first, map, switchMap } from 'rxjs';
import { type DbxFirebaseNotificationUserSettingsPhoneFormConfig, type DbxFirebaseNotificationUserSettingsPhoneFormValue, DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent } from '../component/notification.user.settings.phone.forge.form.component';
import { DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_SAVE_TEXT } from '../service/notification.settings';
import { NotificationUserDocumentStore } from '../store/notificationuser.document.store';
import { DbxFirebaseNotificationUserSettingsStore } from '../store/notificationuser.settings.store';

/**
 * The phone number notification texts are sent to. Saving it turns texts on, which is how the user opts into texts. While none of the
 * settings' notification types sends texts yet, it also turns texts on for each of them (`textOptInTemplateTypes$`), and the server records
 * the user's text consent.
 *
 * The number is saved on its own, apart from the pending settings changes. The account phone number, when known, is suggested
 * as the placeholder. With `prefillTextPhoneNumber`, the field starts filled in while no number is saved, with the config's
 * `textPhoneNumberPrefill` or else the account phone number, and a hint says so. A filled-in number isn't saved: the user still
 * opts in by saving it, and can change it first to use a different number.
 *
 * Requires an ancestor {@link DbxFirebaseNotificationUserSettingsStore}.
 */
@Component({
  selector: 'dbx-firebase-notification-user-settings-phone',
  template: `
    <div dbxAction dbxActionEnforceModified dbxActionSnackbarError [dbxActionHandler]="handleSavePhoneNumber">
      <dbx-firebase-notification-user-settings-phone-forge-form dbxActionForm [dbxActionFormIsModified]="isPhoneNumberModified" [config]="formConfigSignal()" [dbxFormSource]="formValue$"></dbx-firebase-notification-user-settings-phone-forge-form>
      @if (prefillHintSignal(); as prefillHint) {
        <p class="dbx-hint dbx-small">{{ prefillHint }}</p>
      }
      <dbx-button dbxActionButton [stroked]="true" [text]="saveTextSignal()"></dbx-button>
    </div>
  `,
  host: {
    class: 'd-block dbx-firebase-notification-user-settings-phone'
  },
  imports: [DbxActionDirective, DbxActionEnforceModifiedDirective, DbxActionHandlerDirective, DbxActionButtonDirective, DbxActionFormDirective, DbxFormSourceDirective, DbxActionSnackbarErrorDirective, DbxButtonComponent, DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent]
})
export class DbxFirebaseNotificationUserSettingsPhoneComponent {
  readonly store = inject(DbxFirebaseNotificationUserSettingsStore);
  readonly notificationUserDocumentStore = inject(NotificationUserDocumentStore);

  readonly formConfigSignal = toSignal(combineLatest([this.store.config$, this.store.authPhoneNumber$, this.store.textPhoneNumberLabel$]).pipe(map(([config, placeholder, label]): DbxFirebaseNotificationUserSettingsPhoneFormConfig => ({ preferredCountries: config.phoneNumberPreferredCountries, placeholder, label }))));

  readonly saveTextSignal = toSignal(this.store.textPhoneNumberSaveText$, { initialValue: DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_SAVE_TEXT });

  // the saved phone number feeds the form, or while none is saved and prefillTextPhoneNumber is on, the prefill. Neither changes when
  // other settings are saved, so saving them doesn't reset a number being typed
  readonly formValue$ = this.store.textPhoneNumberFormStartValue$.pipe(map((phoneNumber): DbxFirebaseNotificationUserSettingsPhoneFormValue => ({ phoneNumber })));

  // the hint shown while the field is filled in with a number that is not saved yet
  readonly prefillHintSignal = toSignal(this.store.textPhoneNumberPrefillHint$);

  // saving the number that is already saved does nothing, so it doesn't count as a change. A filled-in number is not saved yet, so it
  // counts as a change and Save is enabled; pressing Save is how the user opts in
  readonly isPhoneNumberModified: IsModifiedFunction<DbxFirebaseNotificationUserSettingsPhoneFormValue> = (value) =>
    this.store.textPhoneNumber$.pipe(
      first(),
      map((textPhoneNumber) => (value.phoneNumber || undefined) !== (textPhoneNumber ?? undefined))
    );

  readonly handleSavePhoneNumber: WorkUsingContext<DbxFirebaseNotificationUserSettingsPhoneFormValue> = (value, context) => {
    const { phoneNumber } = value;

    if (phoneNumber) {
      // opts the user in to texts for the settings' notification types when none of them sends texts yet
      const savePhoneNumber = this.store.textPhoneNumberUpdateParams(phoneNumber).pipe(switchMap((gc) => this.notificationUserDocumentStore.updateNotificationUser({ gc })));

      context.startWorkingWithLoadingStateObservable(savePhoneNumber);
    } else {
      context.reject();
    }
  };
}
