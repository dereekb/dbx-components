import { Injectable, type OnDestroy, inject } from '@angular/core';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar, type MatSnackBarRef } from '@angular/material/snack-bar';
import { type Maybe } from '@dereekb/util';
import { DbxFirebasePushNotificationDialogComponent } from './component/push.notification.dialog.component';
import { DbxFirebasePushNotificationSnackbarComponent } from './component/push.notification.snackbar.component';
import { DEFAULT_DBX_FIREBASE_PUSH_SNACKBAR_DURATION, DbxFirebasePushNotificationsConfig } from './push.config';
import { type DbxFirebasePushNotificationDialogOptions, type DbxFirebasePushNotificationPopup, type DbxFirebasePushNotificationPopupData, type DbxFirebasePushNotificationSnackbarOptions } from './push.popup';

/**
 * Shows push notifications inside the app, in a snackbar or a dialog.
 *
 * The DbxFirebasePushNotificationService picks the popup of each received push and calls this. To show one yourself, use its `showPopup()`.
 *
 * Dialogs are shown one at a time: one that arrives while another is open waits until that one closes. A new snackbar replaces the current one.
 */
@Injectable()
export class DbxFirebasePushNotificationPopupService implements OnDestroy {
  readonly config = inject(DbxFirebasePushNotificationsConfig);
  readonly snackBar = inject(MatSnackBar);
  readonly matDialog = inject(MatDialog);

  private _waitingDialogs: (() => MatDialogRef<unknown>)[] = [];
  private _dialogRef: Maybe<MatDialogRef<unknown>>;

  ngOnDestroy(): void {
    this._waitingDialogs = [];
  }

  /**
   * Shows the popup.
   *
   * @param data - The push notification to show.
   * @param popup - The popup to show it in.
   */
  show(data: DbxFirebasePushNotificationPopupData, popup: DbxFirebasePushNotificationPopup): void {
    if (popup === 'snackbar') {
      this.showSnackbar(data);
    } else if (popup === 'dialog') {
      this.showDialog(data);
    } else if (popup !== 'none') {
      if (popup.type === 'snackbar') {
        this.showSnackbar(data, popup);
      } else {
        this.showDialog(data, popup);
      }
    }
  }

  /**
   * Shows a snackbar.
   *
   * @param data - The push notification to show.
   * @param options - Overrides the app's snackbar defaults.
   * @returns The snackbar.
   */
  showSnackbar(data: DbxFirebasePushNotificationPopupData, options?: Maybe<DbxFirebasePushNotificationSnackbarOptions>): MatSnackBarRef<unknown> {
    const defaults = this.config.popup?.snackbar;
    const component = options?.component ?? defaults?.component ?? DbxFirebasePushNotificationSnackbarComponent;

    return this.snackBar.openFromComponent<unknown>(component, {
      duration: this.config.snackbarDuration ?? DEFAULT_DBX_FIREBASE_PUSH_SNACKBAR_DURATION,
      ...defaults?.config,
      ...options?.config,
      data
    });
  }

  /**
   * Shows a dialog, once every push dialog before it has closed.
   *
   * @param data - The push notification to show.
   * @param options - Overrides the app's dialog defaults.
   */
  showDialog(data: DbxFirebasePushNotificationPopupData, options?: Maybe<DbxFirebasePushNotificationDialogOptions>): void {
    const defaults = this.config.popup?.dialog;
    const component = options?.component ?? defaults?.component ?? DbxFirebasePushNotificationDialogComponent;

    this._waitingDialogs.push(() =>
      this.matDialog.open<unknown>(component, {
        role: 'alertdialog',
        ariaLabel: data.push.title ?? data.item.s ?? null,
        width: '480px',
        ...defaults?.config,
        ...options?.config,
        data
      })
    );

    this._showNextDialog();
  }

  private _showNextDialog(): void {
    const openDialog = this._dialogRef ? undefined : this._waitingDialogs.shift();

    if (openDialog) {
      const dialogRef = openDialog();
      this._dialogRef = dialogRef;

      dialogRef.afterClosed().subscribe(() => {
        this._dialogRef = undefined;
        this._showNextDialog();
      });
    }
  }
}
