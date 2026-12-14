import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonToggleModule, type MatButtonToggleChange } from '@angular/material/button-toggle';
import { toSignal } from '@angular/core/rxjs-interop';
import { DbxRouteModelIdFromAuthUserIdDirective } from '@dereekb/dbx-core';
import {
  DbxFirebaseNotificationHealthCheckViewComponent,
  DbxFirebasePushNotificationEnableButtonComponent,
  DbxFirebaseNotificationTaskBotSettingsComponent,
  DbxFirebaseNotificationUserDocumentStoreDirective,
  type DbxFirebaseNotificationSettingsCellMode,
  type DbxFirebaseNotificationSettingsListLayout,
  DbxFirebaseNotificationUserSettingsComponent,
  type DbxFirebaseNotificationUserSettingsComponentConfig
} from '@dereekb/dbx-firebase';
import { DbxSectionComponent } from '@dereekb/dbx-web';
import { ProfileDocumentStore } from 'demo-components';
import { GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE } from 'demo-firebase';

/**
 * The signed-in user's notification settings, the settings of their profile's bot, and the delivery health check.
 */
@Component({
  templateUrl: './settings.component.html',
  imports: [
    DbxRouteModelIdFromAuthUserIdDirective,
    DbxFirebaseNotificationUserDocumentStoreDirective,
    DbxSectionComponent,
    DbxFirebaseNotificationUserSettingsComponent,
    DbxFirebaseNotificationTaskBotSettingsComponent,
    DbxFirebaseNotificationHealthCheckViewComponent,
    DbxFirebasePushNotificationEnableButtonComponent,
    MatButtonToggleModule
  ]
})
export class DemoNotificationSettingsPageComponent {
  // the layout provides the signed-in user's ProfileDocumentStore; their profile's bot is the one they own
  readonly profileDocumentStore = inject(ProfileDocumentStore);
  readonly profileKeySignal = toSignal(this.profileDocumentStore.key$);

  // the toggles above the settings show the list's two layouts (grid and chips) and its on/off cell mode, on one settings instance
  readonly listLayoutSignal = signal<DbxFirebaseNotificationSettingsListLayout>('grid');
  readonly cellModeSignal = signal<DbxFirebaseNotificationSettingsCellMode>('tristate');

  // the footer's delivery check button passes this view's rows to the check, so its counts match what the list shows. The phone number
  // for texts is filled in with the signed-in user's own phone number while none is saved; an app with a phone number on its profile
  // passes it as textPhoneNumberPrefill
  readonly settingsConfigSignal = computed<DbxFirebaseNotificationUserSettingsComponentConfig>(() => ({
    showDeliveryCheckButton: true,
    deliveryCheckRunCheckPlacement: 'both',
    prefillTextPhoneNumber: true,
    listLayout: this.listLayoutSignal(),
    cellMode: this.cellModeSignal(),
    // copy options: true uses dbx-firebase's default wording ("Text messages", "No unsaved changes" / "Unsaved changes", and
    // "Not getting notifications? Find out why and send a test." beside the delivery check button, which moves it to its own row)
    textMessagesHeader: true,
    noUnsavedChangesStatus: true,
    unsavedChangesStatus: true,
    deliveryCheckDescription: true
  }));

  // the guestbook notifications this page's push button turns on for the browser
  readonly pushOptInTemplateTypes = [GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE];

  onListLayoutChange(event: MatButtonToggleChange): void {
    this.listLayoutSignal.set(event.value as DbxFirebaseNotificationSettingsListLayout);
  }

  onCellModeChange(event: MatButtonToggleChange): void {
    this.cellModeSignal.set(event.value as DbxFirebaseNotificationSettingsCellMode);
  }
}
