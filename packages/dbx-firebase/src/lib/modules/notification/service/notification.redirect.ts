import { type SegueRefOrSegueRefRouterLink } from '@dereekb/dbx-core';
import { type DocumentDataWithIdAndKey, type NotificationRedirectEntry, type NotificationRedirectEntryPrefix, isNotificationRedirectEntryExpired, notificationRedirectEntryIdPrefix } from '@dereekb/firebase';
import { type Maybe, type Milliseconds, type PromiseOrValue } from '@dereekb/util';

/**
 * Message shown when a short link has expired or no longer exists, unless its prefix or the config sets another.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_EXPIRED_MESSAGE = 'This link has expired.';

/**
 * Message shown when a short link belongs to a different account.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_NOT_OWNER_MESSAGE = 'This link belongs to a different account.';

/**
 * Message shown when a short link could not be opened for any other reason.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_ERROR_MESSAGE = 'This link could not be opened.';

/**
 * Default name of the route param that holds the short link id.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_ROUTE_PARAM_KEY = 'key';

/**
 * Default time a short link message stays on screen.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DURATION: Milliseconds = 6000;

/**
 * Default label of the button that closes a short link message.
 */
export const DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DISMISS_LABEL = 'Close';

/**
 * How short links with one prefix are handled.
 */
export interface DbxFirebaseNotificationRedirectPrefixConfig {
  /**
   * Page opened when a link with this prefix has expired, no longer exists, or has no target.
   *
   * Works after the entry is deleted, since it only needs the prefix in the link.
   */
  readonly fallback: SegueRefOrSegueRefRouterLink;
  /**
   * Message shown when a link with this prefix has expired or no longer exists.
   *
   * For example: "This notification has expired, but you can view the other available jobs."
   */
  readonly expiredMessage?: Maybe<string>;
}

/**
 * Resolves the page an entry opens. Return undefined to use the default, which is the `sref` of the target model's
 * registered type (see `DbxFirebaseModelTypesService.segueRefForKey()`).
 */
export type DbxFirebaseNotificationRedirectSegueRefForEntryFunction = (entry: DocumentDataWithIdAndKey<NotificationRedirectEntry>) => PromiseOrValue<Maybe<SegueRefOrSegueRefRouterLink>>;

/**
 * App-level configuration for the notification short link page (`dbx-firebase-notification-redirect`).
 *
 * Provided via the `redirect` key of `provideDbxFirebaseNotifications()`.
 *
 * The page needs a firestore rule that lets a signed-in user `get` an `nre` document that does not exist (see
 * {@link notOwnerMessage} and `DbxFirebaseNotificationRedirectComponent`).
 */
export abstract class DbxFirebaseNotificationRedirectConfig {
  /**
   * Page opened when a link cannot be followed and its prefix has no config of its own.
   */
  abstract readonly defaultFallback: SegueRefOrSegueRefRouterLink;
  /**
   * Config for each link prefix, keyed by prefix.
   */
  abstract readonly prefixes?: Maybe<Readonly<Record<NotificationRedirectEntryPrefix, DbxFirebaseNotificationRedirectPrefixConfig>>>;
  /**
   * Message shown when a link has expired. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_EXPIRED_MESSAGE}.
   */
  abstract readonly expiredMessage?: Maybe<string>;
  /**
   * Message shown when a link belongs to a different account. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_NOT_OWNER_MESSAGE}.
   *
   * Firestore rules: the page tells "not yours" apart from "gone" only when a signed-in user may `get` an `nre` document that does not exist.
   * A read that succeeds with no document is an expired or deleted link ({@link expiredMessage} and the prefix's fallback page); only a
   * denied read is someone else's link (this message). Without the `resource == null` clause, every expired link shows this message:
   *
   * ```
   * match /nre/{notificationRedirectEntry} {
   *   allow get: if request.auth != null && (resource == null || resource.data.get('o', null) == null || <owner check>);
   *   allow list: if false;
   * }
   * ```
   *
   * Optional variants: add an admin clause, or limit unowned entries to admins and owners. Check the rule with
   * `describeNotificationRedirectEntryFirestoreRulesTests()` from `@dereekb/firebase/test`.
   */
  abstract readonly notOwnerMessage?: Maybe<string>;
  /**
   * Message shown when a link could not be opened for any other reason. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_ERROR_MESSAGE}.
   */
  abstract readonly errorMessage?: Maybe<string>;
  /**
   * Overrides the page an entry opens.
   */
  abstract readonly segueRefForEntry?: Maybe<DbxFirebaseNotificationRedirectSegueRefForEntryFunction>;
  /**
   * Name of the route param that holds the short link id. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_ROUTE_PARAM_KEY}.
   */
  abstract readonly routeParamKey?: Maybe<string>;
  /**
   * Time a message stays on screen. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DURATION}.
   *
   * Ignored when {@link snackbarPersistent} is true. A duration of 0 or less also keeps the message until the person closes it.
   */
  abstract readonly snackbarDuration?: Maybe<Milliseconds>;
  /**
   * Keeps the message on screen until the person closes it with the dismiss button. The page navigates right away, so a message that
   * closes on its own can be gone before the person reads it.
   *
   * Defaults to false: the message closes after {@link snackbarDuration}.
   */
  abstract readonly snackbarPersistent?: Maybe<boolean>;
  /**
   * Label of the button that closes the message. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DISMISS_LABEL}.
   */
  abstract readonly snackbarDismissLabel?: Maybe<string>;
}

/**
 * How the short link page shows its message. See {@link dbxFirebaseNotificationRedirectSnackbarConfig}.
 */
export interface DbxFirebaseNotificationRedirectSnackbarConfig {
  /**
   * Label of the dismiss button. Always set, so the message can always be closed.
   */
  readonly action: string;
  /**
   * MatSnackBar duration. 0 keeps the message until it is closed.
   */
  readonly duration: Milliseconds;
}

/**
 * Builds the snackbar settings for the short link page's message.
 *
 * The message always has a dismiss button. It stays until closed when {@link DbxFirebaseNotificationRedirectConfig.snackbarPersistent} is
 * true or {@link DbxFirebaseNotificationRedirectConfig.snackbarDuration} is 0 or less; otherwise it closes after the duration (6 seconds by
 * default).
 *
 * @param config - The redirect config's snackbar settings.
 * @returns The dismiss label and MatSnackBar duration.
 *
 * @example
 * ```ts
 * dbxFirebaseNotificationRedirectSnackbarConfig({}); // { action: 'Close', duration: 6000 }
 * dbxFirebaseNotificationRedirectSnackbarConfig({ snackbarPersistent: true }); // { action: 'Close', duration: 0 }
 * ```
 */
export function dbxFirebaseNotificationRedirectSnackbarConfig(config: Pick<DbxFirebaseNotificationRedirectConfig, 'snackbarDuration' | 'snackbarPersistent' | 'snackbarDismissLabel'>): DbxFirebaseNotificationRedirectSnackbarConfig {
  const { snackbarDuration, snackbarPersistent, snackbarDismissLabel } = config;
  const persistent = snackbarPersistent === true || (snackbarDuration != null && snackbarDuration <= 0);
  const duration = persistent ? 0 : (snackbarDuration ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DURATION);
  return { action: snackbarDismissLabel ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DISMISS_LABEL, duration };
}

/**
 * What happened when a short link was opened.
 *
 * - `target`: the entry was found and its target page opened.
 * - `no_target`: the entry was found but has no target page, so its prefix's fallback opened.
 * - `expired`: the entry has expired, no longer exists, or the id is not a valid short link id.
 * - `not_owner`: the entry belongs to a different account.
 * - `error`: the entry could not be loaded.
 */
export type DbxFirebaseNotificationRedirectOutcome = 'target' | 'no_target' | 'expired' | 'not_owner' | 'error';

/**
 * Where a short link sends the person, and the message to show them.
 */
export interface DbxFirebaseNotificationRedirectDecision {
  readonly outcome: DbxFirebaseNotificationRedirectOutcome;
  readonly segueRef: SegueRefOrSegueRefRouterLink;
  readonly message?: Maybe<string>;
}

/**
 * Result of loading the entry behind a short link.
 *
 * - `found`: the entry was read, along with the page its target model resolves to, if any.
 * - `missing`: the entry does not exist, or the id is not a valid short link id. Needs a firestore rule that lets a signed-in user read a
 *   missing `nre` document; otherwise a missing entry reads as `not_owner` (see {@link DbxFirebaseNotificationRedirectConfig.notOwnerMessage}).
 * - `not_owner`: reading the entry was denied.
 * - `error`: reading the entry failed for another reason.
 */
export type DbxFirebaseNotificationRedirectEntryLoadResult = { readonly type: 'found'; readonly entry: DocumentDataWithIdAndKey<NotificationRedirectEntry>; readonly targetSegueRef?: Maybe<SegueRefOrSegueRefRouterLink> } | { readonly type: 'missing' } | { readonly type: 'not_owner' } | { readonly type: 'error' };

/**
 * Input for {@link dbxFirebaseNotificationRedirectDecision}.
 */
export interface DbxFirebaseNotificationRedirectDecisionInput {
  readonly config: Pick<DbxFirebaseNotificationRedirectConfig, 'defaultFallback' | 'prefixes' | 'expiredMessage' | 'notOwnerMessage' | 'errorMessage'>;
  /**
   * The id from the short link. Its prefix picks the fallback page.
   */
  readonly id: Maybe<string>;
  readonly load: DbxFirebaseNotificationRedirectEntryLoadResult;
  /**
   * The current time. Defaults to now.
   */
  readonly now?: Maybe<Date>;
}

/**
 * Decides where a short link sends the person. Pure, so it can be tested without a router or firestore.
 *
 * @param input - The config, the id from the link and the result of loading its entry.
 * @returns The page to open and the message to show.
 */
export function dbxFirebaseNotificationRedirectDecision(input: DbxFirebaseNotificationRedirectDecisionInput): DbxFirebaseNotificationRedirectDecision {
  const { config, id, load } = input;
  const prefix = notificationRedirectEntryIdPrefix(id);
  const prefixConfig = prefix == null ? undefined : config.prefixes?.[prefix];
  const fallback = prefixConfig?.fallback ?? config.defaultFallback;
  const expiredMessage = prefixConfig?.expiredMessage ?? config.expiredMessage ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_EXPIRED_MESSAGE;

  let decision: DbxFirebaseNotificationRedirectDecision;

  switch (load.type) {
    case 'found':
      if (isNotificationRedirectEntryExpired(load.entry, input.now ?? undefined)) {
        decision = { outcome: 'expired', segueRef: fallback, message: expiredMessage };
      } else if (load.targetSegueRef) {
        decision = { outcome: 'target', segueRef: load.targetSegueRef };
      } else {
        decision = { outcome: 'no_target', segueRef: fallback };
      }
      break;
    case 'missing':
      decision = { outcome: 'expired', segueRef: fallback, message: expiredMessage };
      break;
    case 'not_owner':
      decision = { outcome: 'not_owner', segueRef: fallback, message: config.notOwnerMessage ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_NOT_OWNER_MESSAGE };
      break;
    default:
      decision = { outcome: 'error', segueRef: fallback, message: config.errorMessage ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_ERROR_MESSAGE };
      break;
  }

  return decision;
}
