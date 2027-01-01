import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { DbxButtonComponent, DbxButtonSpacerDirective, DbxDialogContentDirective } from '@dereekb/dbx-web';
import { DbxFirebaseNotificationItemViewComponent } from '../../component/notificationitem.view.component';
import { type DbxFirebasePushNotificationPopupData } from '../push.popup';

/**
 * Dialog shown when a push notification set to `dialog` arrives in a visible tab. Renders the item view plus View and Dismiss.
 *
 * Unlike other dialogs it stays open when the app navigates, so a redirect cannot close it before the user has read it.
 */
@Component({
  selector: 'dbx-firebase-push-notification-dialog',
  template: `
    <dbx-dialog-content class="dbx-firebase-push-notification-dialog">
      <dbx-firebase-notificationitem-view [item]="data.item"></dbx-firebase-notificationitem-view>
      <div class="dbx-firebase-push-notification-dialog-actions dbx-pt3">
        @if (data.push.link) {
          <dbx-button text="View" [flat]="true" color="primary" (buttonClick)="view()"></dbx-button>
          <dbx-button-spacer></dbx-button-spacer>
        }
        <dbx-button text="Dismiss" (buttonClick)="dismiss()"></dbx-button>
      </div>
    </dbx-dialog-content>
  `,
  imports: [DbxDialogContentDirective, DbxFirebaseNotificationItemViewComponent, DbxButtonComponent, DbxButtonSpacerDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true
})
export class DbxFirebasePushNotificationDialogComponent {
  readonly data = inject<DbxFirebasePushNotificationPopupData>(MAT_DIALOG_DATA);
  readonly dialogRef = inject(MatDialogRef);

  view(): void {
    this.dialogRef.close();
    void this.data.open();
  }

  dismiss(): void {
    this.dialogRef.close();
  }
}
