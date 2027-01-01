import { type Type } from '@angular/core';
import { type MatDialogConfig } from '@angular/material/dialog';
import { type MatSnackBarConfig } from '@angular/material/snack-bar';
import { type NotificationItem } from '@dereekb/firebase';
import { type Maybe, type PromiseOrValue } from '@dereekb/util';
import { type DbxFirebasePushNotification } from './push.notification';

/**
 * Data given to the component of a push popup, through `MAT_SNACK_BAR_DATA` or `MAT_DIALOG_DATA`.
 */
export interface DbxFirebasePushNotificationPopupData {
  readonly push: DbxFirebasePushNotification;
  readonly item: NotificationItem;
  /**
   * Opens the push notification (its handler's `onClick`, else its link). Does not close the popup.
   */
  readonly open: () => PromiseOrValue<void>;
}

/**
 * How a push snackbar looks.
 */
export interface DbxFirebasePushNotificationSnackbarOptions {
  /**
   * Component to show. Reads its {@link DbxFirebasePushNotificationPopupData} from `MAT_SNACK_BAR_DATA`. Defaults to the
   * DbxFirebasePushNotificationSnackbarComponent.
   */
  readonly component?: Maybe<Type<unknown>>;
  /**
   * Snackbar config, such as its position, `panelClass` or `duration`. A `duration` of 0 keeps it open until it is dismissed.
   */
  readonly config?: Maybe<Omit<MatSnackBarConfig, 'data'>>;
}

/**
 * How a push dialog looks.
 */
export interface DbxFirebasePushNotificationDialogOptions {
  /**
   * Component to show. Reads its {@link DbxFirebasePushNotificationPopupData} from `MAT_DIALOG_DATA`. Defaults to the
   * DbxFirebasePushNotificationDialogComponent.
   */
  readonly component?: Maybe<Type<unknown>>;
  /**
   * Dialog config, such as its `width`. Set `disableClose` to make the user pick one of the dialog's buttons.
   */
  readonly config?: Maybe<Omit<MatDialogConfig, 'data'>>;
}

/**
 * Shows a push in a snackbar, with its own component or config.
 */
export interface DbxFirebasePushNotificationSnackbarPopup extends DbxFirebasePushNotificationSnackbarOptions {
  readonly type: 'snackbar';
}

/**
 * Shows a push in a dialog, with its own component or config.
 */
export interface DbxFirebasePushNotificationDialogPopup extends DbxFirebasePushNotificationDialogOptions {
  readonly type: 'dialog';
}

/**
 * The popup shown for a push.
 *
 * - `snackbar`: a snackbar with the item view plus View and Dismiss.
 * - `dialog`: a dialog with the same content, for a push the user should not miss.
 * - `none`: nothing is shown.
 * - an object: a snackbar or dialog with its own component or config.
 */
export type DbxFirebasePushNotificationPopup = 'snackbar' | 'dialog' | 'none' | DbxFirebasePushNotificationSnackbarPopup | DbxFirebasePushNotificationDialogPopup;

/**
 * App-wide defaults for push popups. A popup's own component and config values win over these.
 */
export interface DbxFirebasePushNotificationsPopupConfig {
  readonly snackbar?: Maybe<DbxFirebasePushNotificationSnackbarOptions>;
  readonly dialog?: Maybe<DbxFirebasePushNotificationDialogOptions>;
}
