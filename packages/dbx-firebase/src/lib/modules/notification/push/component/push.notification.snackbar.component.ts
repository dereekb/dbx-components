import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { DbxButtonComponent, DbxButtonSpacerDirective } from '@dereekb/dbx-web';
import { type NotificationItem } from '@dereekb/firebase';
import { type PromiseOrValue } from '@dereekb/util';
import { DbxFirebaseNotificationItemViewComponent } from '../../component/notificationitem.view.component';
import { type DbxFirebasePushNotification } from '../push.notification';

/**
 * Data passed to the {@link DbxFirebasePushNotificationSnackbarComponent}.
 */
export interface DbxFirebasePushNotificationSnackbarData {
  readonly push: DbxFirebasePushNotification;
  readonly item: NotificationItem;
  /**
   * Opens the push notification (its handler's `onClick`, else its link).
   */
  readonly open: () => PromiseOrValue<void>;
}

/**
 * Snackbar shown when a push notification arrives in a visible tab. Renders the item view plus View and Dismiss.
 */
@Component({
  selector: 'dbx-firebase-push-notification-snackbar',
  template: `
    <div class="dbx-firebase-push-notification-snackbar">
      <dbx-firebase-notificationitem-view [item]="data.item"></dbx-firebase-notificationitem-view>
      <div class="dbx-firebase-push-notification-snackbar-actions">
        @if (data.push.link) {
          <dbx-button text="View" [flat]="true" color="primary" (buttonClick)="view()"></dbx-button>
          <dbx-button-spacer></dbx-button-spacer>
        }
        <dbx-button text="Dismiss" (buttonClick)="dismiss()"></dbx-button>
      </div>
    </div>
  `,
  imports: [DbxFirebaseNotificationItemViewComponent, DbxButtonComponent, DbxButtonSpacerDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true
})
export class DbxFirebasePushNotificationSnackbarComponent {
  readonly data = inject<DbxFirebasePushNotificationSnackbarData>(MAT_SNACK_BAR_DATA);
  readonly snackBarRef = inject(MatSnackBarRef);

  view(): void {
    this.snackBarRef.dismiss();
    void this.data.open();
  }

  dismiss(): void {
    this.snackBarRef.dismiss();
  }
}
