import { type BrowserAgentInfo } from '@dereekb/browser';
import {
  FcmNotificationHealthCheckIssueCode,
  type FirebaseAuthUserId,
  KnownNotificationHealthCheckIssueCode,
  NOTIFICATION_PUSH_NOT_CONFIGURED_ERROR_CODE,
  NotificationDeliveryMethod,
  notificationDeliveryHealthCheckResultForMethod,
  type NotificationHealthCheckIssueCode,
  type NotificationPushDeviceId,
  type NotificationTemplateType,
  type NotificationUserHealthCheckResult
} from '@dereekb/firebase';
import { filterMaybeArrayValues, type ISO8601DateString, type Maybe, type ReadableError } from '@dereekb/util';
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
 * What a test push to one device did:
 *
 * - `sent`: FCM accepted it. That does not show that it arrives.
 * - `removed`: the device is no longer registered, so the server removed it or no longer knew it.
 * - `failed`: it was not sent for another reason; the device is still registered.
 */
export type DbxFirebasePushTestOutcomeType = 'sent' | 'removed' | 'failed';

/**
 * The outcome of a test push, with a message for the person who sent it.
 */
export interface DbxFirebasePushTestOutcome {
  readonly type: DbxFirebasePushTestOutcomeType;
  readonly message: string;
}

/**
 * Issue codes that mean the tested device is not registered anymore.
 */
const DBX_FIREBASE_PUSH_TEST_REMOVED_ISSUE_CODES: ReadonlySet<NotificationHealthCheckIssueCode> = new Set([
  FcmNotificationHealthCheckIssueCode.DEVICE_UNREGISTERED,
  FcmNotificationHealthCheckIssueCode.SENDER_MISMATCH,
  FcmNotificationHealthCheckIssueCode.PROBE_TARGET_NOT_FOUND,
  KnownNotificationHealthCheckIssueCode.NO_DELIVERY_TARGET
]);

/**
 * Issue codes that explain why a test was not sent, the most specific first.
 */
const DBX_FIREBASE_PUSH_TEST_FAILED_ISSUE_CODES: readonly NotificationHealthCheckIssueCode[] = [
  FcmNotificationHealthCheckIssueCode.CREDENTIAL_ERROR,
  FcmNotificationHealthCheckIssueCode.QUOTA_EXCEEDED,
  FcmNotificationHealthCheckIssueCode.PROBE_NOT_ACKNOWLEDGED,
  KnownNotificationHealthCheckIssueCode.PROBE_DISPATCH_FAILED,
  KnownNotificationHealthCheckIssueCode.PROBE_DELIVERED, // the server validates pushes without sending them (dry run)
  KnownNotificationHealthCheckIssueCode.SEND_SERVICE_HEALTH_CHECK_UNAVAILABLE,
  KnownNotificationHealthCheckIssueCode.SEND_SERVICE_NOT_CONFIGURED,
  KnownNotificationHealthCheckIssueCode.METHOD_NOT_SENT_BY_ANY_TEMPLATE,
  KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_FOR_TEMPLATE
];

/**
 * Reads what a test push to one device really did from the health check that sent it.
 *
 * Only known codes are read: the same check can report another of the user's devices failing, or findings about their settings, which say
 * nothing about this test.
 *
 * @param result - The result of a health check with `sendProbe` and one `probeTargets` entry.
 * @returns The outcome.
 */
export function dbxFirebasePushTestOutcome(result: NotificationUserHealthCheckResult): DbxFirebasePushTestOutcome {
  const issues = notificationDeliveryHealthCheckResultForMethod(result.healthCheck, NotificationDeliveryMethod.PUSH)?.is ?? [];
  let outcome: DbxFirebasePushTestOutcome;

  if (issues.some((x) => DBX_FIREBASE_PUSH_TEST_REMOVED_ISSUE_CODES.has(x.c))) {
    outcome = { type: 'removed', message: 'This browser is no longer registered for push notifications, so the test was not delivered. Turn push notifications on again.' };
  } else if (issues.some((x) => x.c === KnownNotificationHealthCheckIssueCode.PROBE_PENDING)) {
    outcome = { type: 'sent', message: "Test sent. It should arrive in a few seconds. If it doesn't, press Reconfigure." };
  } else {
    const failedCode = DBX_FIREBASE_PUSH_TEST_FAILED_ISSUE_CODES.find((code) => issues.some((x) => x.c === code));
    const issue = issues.find((x) => x.c === failedCode);
    outcome = { type: 'failed', message: issue ? filterMaybeArrayValues([issue.m, issue.f]).join(' ') : 'The test could not be sent.' };
  }

  return outcome;
}

/**
 * Label shown for a device without a name.
 */
export const DBX_FIREBASE_PUSH_UNNAMED_DEVICE_LABEL = 'Unnamed device';
