import { type BrowserAgentInfo } from '@dereekb/browser';
import { type NotificationTemplateType } from '@dereekb/firebase';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { type DbxFirebasePushNotificationForegroundMode, type DbxFirebasePushNotificationHandlerEntry, type DbxFirebasePushNotificationNavigateFunction } from './push.handler';
import { type DbxFirebasePushNotificationsPopupConfig } from './push.popup';

/**
 * Default URL of the messaging service worker script, served from the site root.
 */
export const DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_URL = '/dbx-firebase-messaging-sw.js';

/**
 * Default scope of the messaging service worker. The same default scope the Firebase SDK uses.
 */
export const DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE = '/firebase-cloud-messaging-push-scope';

/**
 * Default number of hours between refreshes of the current device's registration.
 */
export const DEFAULT_DBX_FIREBASE_PUSH_REFRESH_INTERVAL_HOURS = 24;

/**
 * Default duration of the foreground push snackbar.
 */
export const DEFAULT_DBX_FIREBASE_PUSH_SNACKBAR_DURATION: Milliseconds = 8000;

/**
 * Default days the push prompt stays hidden after the first and the second dismissal.
 */
export const DEFAULT_DBX_FIREBASE_PUSH_PROMPT_BACKOFF_DAYS: readonly number[] = [14, 60];

/**
 * Default number of dismissals after which the push prompt is never shown again.
 */
export const DEFAULT_DBX_FIREBASE_PUSH_PROMPT_MAX_DISMISSALS = 3;

/**
 * Configuration of the push prompt (`dbx-firebase-push-notification-prompt`).
 */
export interface DbxFirebasePushNotificationsPromptConfig {
  /**
   * Days the prompt stays hidden after each dismissal. The last value repeats.
   */
  readonly backoffDays?: Maybe<readonly number[]>;
  /**
   * Number of dismissals after which the prompt is never shown again.
   */
  readonly maxDismissals?: Maybe<number>;
}

/**
 * App-level configuration for browser push notifications.
 *
 * Passed as `push` to `provideDbxFirebaseNotifications()`. The VAPID key itself is per Firebase project and lives on `DbxFirebaseAppOptions.vapidKey`.
 */
export abstract class DbxFirebasePushNotificationsConfig {
  /**
   * Whether push is enabled. When false (e.g. preview builds) no push services are provided at all.
   */
  readonly enabled?: Maybe<boolean>;
  /**
   * Overrides `DbxFirebaseAppOptions.vapidKey`.
   */
  readonly vapidKey?: Maybe<string>;
  /**
   * URL of the messaging service worker script. Defaults to {@link DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_URL}.
   */
  readonly serviceWorkerUrl?: Maybe<string>;
  /**
   * Scope of the messaging service worker. Defaults to {@link DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE}.
   */
  readonly serviceWorkerScope?: Maybe<string>;
  /**
   * Template types to opt the user in to when they turn on push from a button that does not pass its own.
   */
  readonly optInTemplateTypes?: Maybe<readonly NotificationTemplateType[]>;
  /**
   * How a push received by a visible tab is shown. Defaults to `snackbar`. A handler's `foreground` overrides it for its type.
   */
  readonly foreground?: Maybe<DbxFirebasePushNotificationForegroundMode>;
  /**
   * Default component and config of the snackbar and the dialog.
   */
  readonly popup?: Maybe<DbxFirebasePushNotificationsPopupConfig>;
  /**
   * Duration of the foreground snackbar. Defaults to {@link DEFAULT_DBX_FIREBASE_PUSH_SNACKBAR_DURATION}.
   */
  readonly snackbarDuration?: Maybe<Milliseconds>;
  /**
   * Handlers to register with the DbxFirebasePushNotificationService.
   */
  readonly handlers?: Maybe<readonly DbxFirebasePushNotificationHandlerEntry[]>;
  /**
   * Builds the label sent for the current device. Defaults to `browserAgentInfoLabel()`.
   */
  readonly deviceLabel?: Maybe<(info: BrowserAgentInfo) => string>;
  /**
   * Push prompt configuration.
   */
  readonly prompt?: Maybe<DbxFirebasePushNotificationsPromptConfig>;
  /**
   * Hours between refreshes of the current device's registration. Defaults to {@link DEFAULT_DBX_FIREBASE_PUSH_REFRESH_INTERVAL_HOURS}.
   */
  readonly refreshIntervalHours?: Maybe<number>;
  /**
   * Overrides the default in-app navigation used when a push is opened.
   */
  readonly navigate?: Maybe<DbxFirebasePushNotificationNavigateFunction>;
}
