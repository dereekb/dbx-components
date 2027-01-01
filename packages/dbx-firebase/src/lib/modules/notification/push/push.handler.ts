import { type NotificationItem, type NotificationTemplateType } from '@dereekb/firebase';
import { type Maybe, type PromiseOrValue } from '@dereekb/util';
import { type DbxFirebasePushNotification } from './push.notification';
import { type DbxFirebasePushNotificationPopup } from './push.popup';

/**
 * How a push received by a visible tab is shown.
 *
 * - a {@link DbxFirebasePushNotificationPopup}: `snackbar`, `dialog`, `none`, or either one with its own component or config.
 * - a function: called for each push. Return the popup to show, or nothing to show none (for example when the function shows the push itself).
 */
export type DbxFirebasePushNotificationForegroundMode = DbxFirebasePushNotificationPopup | ((push: DbxFirebasePushNotification) => PromiseOrValue<Maybe<DbxFirebasePushNotificationPopup> | void>);

/**
 * Navigates to a push notification's link. Returns true if it handled the navigation.
 */
export type DbxFirebasePushNotificationNavigateFunction = (link: string, push: DbxFirebasePushNotification) => PromiseOrValue<Maybe<boolean>>;

/**
 * Reacts to push notifications of one template type, or of every type when registered as the default handler.
 */
export interface DbxFirebasePushNotificationHandlerEntry {
  /**
   * The template type this entry handles. Ignored for the default handler.
   */
  readonly notificationTemplateType: NotificationTemplateType;
  /**
   * Builds the NotificationItem rendered by the item view. Defaults to `notificationItemForDbxFirebasePushNotification()`.
   */
  readonly toNotificationItem?: Maybe<(push: DbxFirebasePushNotification) => NotificationItem>;
  /**
   * Called for every received push of this type, in the foreground or forwarded from the service worker.
   */
  readonly onReceived?: Maybe<(push: DbxFirebasePushNotification) => PromiseOrValue<void>>;
  /**
   * How a push received in a visible tab is shown. Overrides the config's `foreground`.
   */
  readonly foreground?: Maybe<DbxFirebasePushNotificationForegroundMode>;
  /**
   * Called when the push is clicked or opened. Return true to skip the default navigation.
   */
  readonly onClick?: Maybe<(push: DbxFirebasePushNotification) => PromiseOrValue<Maybe<boolean>>>;
}
