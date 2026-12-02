import { type BrowserAgentInfo } from '@dereekb/browser';
import { type FirebaseAuthUserId, NOTIFICATION_PUSH_NOT_CONFIGURED_ERROR_CODE, type NotificationPushDeviceId, type NotificationTemplateType } from '@dereekb/firebase';
import { type ISO8601DateString, type Maybe, type ReadableError } from '@dereekb/util';
import { type DbxFirebasePushPlacement } from './push.analytics';

/**
 * The state of push notifications on the current browser.
 *
 * - `disabled`: push is not set up for this build (see `reason`).
 * - `unsupported`: this browser cannot receive push notifications.
 * - `installRequired`: iOS only delivers push to Home Screen apps; the app must be added to the Home Screen first.
 * - `default`: permission has not been asked yet.
 * - `denied`: the user blocked notifications for this site.
 * - `grantedNotRegistered`: permission is granted but this browser is not registered for the current user.
 * - `registered`: this browser is registered for the current user.
 * - `error`: the last operation failed (see `error`).
 */
export type DbxFirebasePushDeviceStateType = 'disabled' | 'unsupported' | 'installRequired' | 'default' | 'denied' | 'grantedNotRegistered' | 'registered' | 'error';

/**
 * Why push is `disabled`.
 */
export type DbxFirebasePushDeviceDisabledReason = 'missingVapidKey';

/**
 * The current browser's push state, for the signed-in user.
 */
export interface DbxFirebasePushDeviceState {
  readonly type: DbxFirebasePushDeviceStateType;
  readonly reason?: Maybe<DbxFirebasePushDeviceDisabledReason>;
  readonly permission?: Maybe<NotificationPermission>;
  readonly uid?: Maybe<FirebaseAuthUserId>;
  /**
   * The device id of this browser, when registered for the current user.
   */
  readonly deviceId?: Maybe<NotificationPushDeviceId>;
  /**
   * The label sent for this browser, such as "Chrome on macOS".
   */
  readonly label: string;
  /**
   * A readable message for the last failure.
   */
  readonly error?: Maybe<string>;
  /**
   * Whether an operation is running.
   */
  readonly working: boolean;
}

/**
 * What this browser remembers about its push registration. Stored in local storage, one record per browser.
 */
export interface DbxFirebasePushDeviceMemory {
  /**
   * The user this browser was registered for.
   */
  readonly uid: FirebaseAuthUserId;
  readonly deviceId?: Maybe<NotificationPushDeviceId>;
  /**
   * The FID the device was registered with. Used to detect FID rotation.
   */
  readonly fid?: Maybe<string>;
  readonly registered: boolean;
  /**
   * When the device's registration was last registered or refreshed on the server.
   */
  readonly refreshedAt?: Maybe<ISO8601DateString>;
  /**
   * Set when the device was removed by a log out, so the same user's next login restores it silently.
   */
  readonly restoreOnLogin?: Maybe<boolean>;
}

/**
 * Input for {@link dbxFirebasePushDeviceStateType}.
 */
export interface DbxFirebasePushDeviceStateTypeInput {
  readonly hasVapidKey: boolean;
  /**
   * Whether push is supported. Undefined while unknown.
   */
  readonly supported?: Maybe<boolean>;
  readonly installRequired: boolean;
  readonly permission: NotificationPermission;
  readonly registered: boolean;
}

/**
 * Decides the push state type, in precedence order: disabled → installRequired / unsupported → denied / default → registered / grantedNotRegistered.
 *
 * @param input - The current conditions.
 * @returns The state type.
 */
export function dbxFirebasePushDeviceStateType(input: DbxFirebasePushDeviceStateTypeInput): DbxFirebasePushDeviceStateType {
  let type: DbxFirebasePushDeviceStateType;

  if (!input.hasVapidKey) {
    type = 'disabled';
  } else if (input.installRequired) {
    type = 'installRequired';
  } else if (input.supported === false) {
    type = 'unsupported';
  } else if (input.permission === 'denied') {
    type = 'denied';
  } else if (input.permission === 'default') {
    type = 'default';
  } else {
    type = input.registered ? 'registered' : 'grantedNotRegistered';
  }

  return type;
}

/**
 * Whether the browser must be installed to the Home Screen before it can receive push (iOS in a Safari tab).
 *
 * @param info - The browser agent info.
 * @returns True on iOS when not running as a Home Screen app.
 */
export function dbxFirebasePushInstallRequired(info: Pick<BrowserAgentInfo, 'os' | 'isStandalone'>): boolean {
  return info.os === 'ios' && !info.isStandalone;
}

/**
 * Input for enabling push on the current browser.
 */
export interface DbxFirebasePushEnableInput {
  /**
   * Where push was turned on, for analytics.
   */
  readonly placement?: Maybe<DbxFirebasePushPlacement>;
  /**
   * Template types to opt the user in to. Defaults to the config's `optInTemplateTypes`.
   */
  readonly optInTemplateTypes?: Maybe<readonly NotificationTemplateType[]>;
}

/**
 * Builds a readable message for an error raised while enabling, refreshing or disabling push.
 *
 * @param error - The error.
 * @returns A readable message.
 */
export function dbxFirebasePushErrorMessage(error: unknown): string {
  const code = (error as Maybe<{ readonly code?: Maybe<string> }>)?.code ?? '';
  const message = (error as Maybe<{ readonly message?: Maybe<string> }>)?.message;
  let result: string;

  if (code === NOTIFICATION_PUSH_NOT_CONFIGURED_ERROR_CODE) {
    result = "Push notifications aren't set up on the server.";
  } else if (code.endsWith('permission-blocked') || code.endsWith('permission-default')) {
    result = 'Notifications are blocked for this site. Allow them in your browser settings, then try again.';
  } else if (code.endsWith('unsupported-browser')) {
    result = "This browser doesn't support push notifications.";
  } else if (code.endsWith('failed-service-worker-registration') || code.endsWith('missing-app-config-values')) {
    result = message ?? 'The push service worker could not be registered.';
  } else {
    result = message ?? 'Push notifications could not be set up.';
  }

  return result;
}

/**
 * Converts an error raised while enabling, refreshing or disabling push into a {@link ReadableError} carrying the message from
 * {@link dbxFirebasePushErrorMessage}, so an action's error handler (such as `dbxActionSnackbarError`) shows the readable message.
 *
 * @param error - The error.
 * @returns The readable error, keeping the error's code.
 */
export function dbxFirebasePushReadableError(error: unknown): ReadableError {
  const code = (error as Maybe<{ readonly code?: Maybe<string> }>)?.code;
  const message = dbxFirebasePushErrorMessage(error);
  return code ? { code, message } : { message };
}

/**
 * Label shown for a device without a name.
 */
export const DBX_FIREBASE_PUSH_UNNAMED_DEVICE_LABEL = 'Unnamed device';
