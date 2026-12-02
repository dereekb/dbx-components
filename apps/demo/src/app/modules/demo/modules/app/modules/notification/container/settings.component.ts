import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DbxRouteModelIdFromAuthUserIdDirective } from '@dereekb/dbx-core';
import {
  DbxFirebaseNotificationHealthCheckViewComponent,
  DbxFirebasePushNotificationEnableButtonComponent,
  DbxFirebaseNotificationTaskBotSettingsComponent,
  DbxFirebaseNotificationUserDocumentStoreDirective,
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
  imports: [DbxRouteModelIdFromAuthUserIdDirective, DbxFirebaseNotificationUserDocumentStoreDirective, DbxSectionComponent, DbxFirebaseNotificationUserSettingsComponent, DbxFirebaseNotificationTaskBotSettingsComponent, DbxFirebaseNotificationHealthCheckViewComponent, DbxFirebasePushNotificationEnableButtonComponent]
})
export class DemoNotificationSettingsPageComponent {
  // the layout provides the signed-in user's ProfileDocumentStore; their profile's bot is the one they own
  readonly profileDocumentStore = inject(ProfileDocumentStore);
  readonly profileKeySignal = toSignal(this.profileDocumentStore.key$);

  // the footer's delivery check button passes this view's rows to the check, so its counts match what the list shows
  readonly settingsConfig: DbxFirebaseNotificationUserSettingsComponentConfig = { showDeliveryCheckButton: true, deliveryCheckRunCheckPlacement: 'both' };

  // the guestbook notifications this page's push button turns on for the browser
  readonly pushOptInTemplateTypes = [GUESTBOOK_ENTRY_CREATED_NOTIFICATION_TEMPLATE_TYPE, GUESTBOOK_ENTRY_LIKED_NOTIFICATION_TEMPLATE_TYPE];
}
