import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { DbxFirebaseNotificationItemViewComponent } from '../../component/notificationitem.view.component';
import { type DbxFirebasePushNotification, notificationItemForDbxFirebasePushNotification } from '../push.notification';
import { DbxFirebasePushNotificationService } from '../push.notification.service';

/**
 * Renders a received push notification through the notification item widgets, so each template type's registered widget renders pushes too.
 */
@Component({
  selector: 'dbx-firebase-push-notification-item-view',
  template: `
    <dbx-firebase-notificationitem-view [item]="itemSignal()"></dbx-firebase-notificationitem-view>
  `,
  imports: [DbxFirebaseNotificationItemViewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true
})
export class DbxFirebasePushNotificationItemViewComponent {
  readonly pushNotificationService = inject(DbxFirebasePushNotificationService, { optional: true });

  readonly push = input<Maybe<DbxFirebasePushNotification>>();

  readonly itemSignal = computed(() => {
    const push = this.push();
    return push ? (this.pushNotificationService?.itemForPushNotification(push) ?? notificationItemForDbxFirebasePushNotification(push)) : undefined;
  });
}
