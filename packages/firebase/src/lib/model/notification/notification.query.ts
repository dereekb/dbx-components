/**
 * @module notification.query
 *
 * Firestore query constraint builders for notification model documents.
 * Used by the server-side action service to find documents that need processing.
 */
import { type FirestoreQueryConstraint, orderBy, where } from '../../common/firestore';
import { type NotificationSummary, type Notification, type NotificationBox, type NotificationLoggedEventDay, type NotificationUser } from './notification';
import { toISODateString, toISO8601DayStringForUTC } from '@dereekb/date';
import { type NotificationBoxSendExclusion } from './notification.id';
import { type NotificationTaskBot } from './notification.taskbot';
import { type NotificationRedirectEntry } from './notification.redirect';
import { addDays } from 'date-fns';
import { type ArrayOrValue, type E164PhoneNumber } from '@dereekb/util';

// MARK: NotificationUser
/**
 * Query constraints for finding {@link NotificationUser} documents that have pending config syncs (`ns == true`).
 *
 * Used by the server to discover users whose configs need to be synced to their NotificationBox recipients.
 *
 * @returns Array of Firestore query constraints filtering for users needing sync.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationUser
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory sweep
 */
export function notificationUsersFlaggedForNeedsSyncQuery(): FirestoreQueryConstraint[] {
  return [where<NotificationUser>('ns', '==', true)];
}

/**
 * Query constraints for finding {@link NotificationUser} documents with at least one registered push device (`pdc > 0`).
 *
 * Pair with a Firestore `count()` to count the users who turned push on.
 *
 * @returns Array of Firestore query constraints filtering for users with push devices.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationUser
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function notificationUsersWithPushDevicesQuery(): FirestoreQueryConstraint[] {
  return [where<NotificationUser>('pdc', '>', 0)];
}

/**
 * Query constraints for finding {@link NotificationUser} documents that have any of the given exclusion IDs in their `x` array.
 *
 * @param exclusionId - One or more box IDs or collection name prefixes to match against.
 * @returns Array of Firestore query constraints filtering for users with matching exclusions.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationUser
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 * @dbxModelFirebaseIndexAllowArrayContainsAny
 */
export function notificationUserHasExclusionQuery(exclusionId: ArrayOrValue<NotificationBoxSendExclusion>): FirestoreQueryConstraint[] {
  return [where<NotificationUser>('x', 'array-contains-any', exclusionId)];
}

/**
 * Query constraints for finding {@link NotificationUser} documents whose texting number (`gc.t`) is the given phone number.
 *
 * Used by the text opt-out sync to find the users a STOP reply came from.
 *
 * @param phoneNumber - The texting number to match.
 * @returns Array of Firestore query constraints filtering for users with that texting number.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationUser
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function notificationUsersWithTextPhoneNumberQuery(phoneNumber: E164PhoneNumber): FirestoreQueryConstraint[] {
  // the typed where only allows top-level keys, so the nested gc.t path uses the untyped where
  return [where('gc.t', '==', phoneNumber)];
}

/**
 * Query constraints for finding {@link NotificationUser} documents that have the given phone number in their stopped numbers (`tso`).
 *
 * Used by the text opt-out sync to find the users a START reply turns texts back on for.
 *
 * @param phoneNumber - The stopped phone number to match.
 * @returns Array of Firestore query constraints filtering for users that stopped that number.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationUser
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function notificationUsersWithStoppedTextPhoneNumberQuery(phoneNumber: E164PhoneNumber): FirestoreQueryConstraint[] {
  return [where<NotificationUser>('tso', 'array-contains', phoneNumber)];
}

// MARK: NotificationSummary
/**
 * Query constraints for finding {@link NotificationSummary} documents that need server-side initialization (`s == true`).
 *
 * @returns Array of Firestore query constraints filtering for summaries needing initialization.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationSummary
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory init
 */
export function notificationSummariesFlaggedForNeedsInitializationQuery(): FirestoreQueryConstraint[] {
  return [where<NotificationSummary>('s', '==', true)];
}

// TODO: Also grab summaries that are flagged as invalid and use to delete/cleanup as needed.

// MARK: NotificationBox
/**
 * Query constraints for finding {@link NotificationBox} documents that need server-side initialization (`s == true`).
 *
 * @returns Array of Firestore query constraints filtering for boxes needing initialization.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationBox
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory init
 */
export function notificationBoxesFlaggedForNeedsInitializationQuery(): FirestoreQueryConstraint[] {
  return [where<NotificationBox>('s', '==', true)];
}

/**
 * Query constraints for finding {@link NotificationBox} documents flagged as invalid (`fi == true`).
 *
 * Used by the server to clean up boxes that could not be initialized.
 *
 * @returns Array of Firestore query constraints filtering for boxes flagged as invalid.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationBox
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory cleanup
 */
export function notificationBoxesFlaggedInvalidQuery(): FirestoreQueryConstraint[] {
  return [where<NotificationBox>('fi', '==', true)];
}

// MARK: Notification
/**
 * Query constraints for finding {@link Notification} documents that are ready to be sent
 * (not done and `sat` is in the past).
 *
 * This is the primary query used by the send queue processor.
 *
 * @param now - Reference time for the `sat` comparison (defaults to current time)
 * @returns Array of Firestore query constraints filtering for notifications past their scheduled send time.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel Notification
 * @dbxModelFirebaseIndexScope COLLECTION_GROUP
 * @dbxModelFirebaseIndexCategory sweep
 */
export function notificationsPastSendAtTimeQuery(now = new Date()): FirestoreQueryConstraint[] {
  return [where<Notification>('d', '==', false), where<Notification>('sat', '<=', toISODateString(now))];
}

/**
 * Query constraints for finding {@link Notification} documents marked as done (`d == true`)
 * and ready to be archived to {@link NotificationWeek} and then deleted.
 *
 * @returns Array of Firestore query constraints filtering for completed notifications ready to archive.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel Notification
 * @dbxModelFirebaseIndexScope COLLECTION_GROUP
 * @dbxModelFirebaseIndexCategory cleanup
 */
export function notificationsReadyForCleanupQuery(): FirestoreQueryConstraint[] {
  return [
    where<Notification>('d', '==', true)
    // orderByDocumentId('asc') // todo: consider using orderby to get notificationboxes sorted
  ];
}

/**
 * Query constraints for listing the {@link Notification} documents in one {@link NotificationBox}, newest first.
 *
 * Run against a single box's notification collection — this is how an admin finds the notifications sent to a
 * model (e.g. every notification for a profile) when their ids are auto-generated and not otherwise known. Pair it
 * with a limit; a busy box can hold many notifications between cleanup sweeps.
 *
 * @returns Array of Firestore query constraints ordering notifications by creation date, newest first.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel Notification
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function notificationsNewestFirstQuery(): FirestoreQueryConstraint[] {
  return [orderBy<Notification>('cat', 'desc')];
}

// MARK: NotificationLoggedEventDay
/**
 * Query constraints for finding {@link NotificationLoggedEventDay} documents whose ISO day string
 * is older than `now - retentionDays`.
 *
 * Intended for use against the {@link NotificationLoggedEventDayFirestoreCollectionGroup} during
 * scheduled retention cleanup. Documents older than the cutoff (and their nested page subcollection
 * contents) should be deleted.
 *
 * Uses the `d` field rather than document ID — Firestore collection-group queries cannot filter on
 * `FieldPath.documentId()` with a bare day string (it requires a full path). The `d` field stores
 * the same ISO 8601 day string as the document ID and supports a plain inequality.
 *
 * @param retentionDays - Number of days of history to retain; days strictly older than `now - retentionDays` match.
 * @param now - Reference time for the cutoff (defaults to current time)
 * @returns Array of Firestore query constraints filtering by the day string.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationLoggedEventDay
 * @dbxModelFirebaseIndexScope COLLECTION_GROUP
 * @dbxModelFirebaseIndexCategory cleanup
 */
export function notificationLoggedEventDaysOlderThanQuery(retentionDays: number, now: Date = new Date()): FirestoreQueryConstraint[] {
  const cutoff = toISO8601DayStringForUTC(addDays(now, -retentionDays));
  return [where<NotificationLoggedEventDay>('d', '<', cutoff)];
}

// MARK: NotificationTaskBot
/**
 * Query constraints for finding {@link NotificationTaskBot} documents whose soonest live run (`nat`) is at or before the given time.
 *
 * Used by the repair sweep to find bots with an overdue run, whose run task may have gone missing.
 *
 * @param before - Bots with a `nat` at or before this time are returned.
 * @returns Array of Firestore query constraints filtering for overdue bots.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationTaskBot
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory sweep
 */
export function notificationTaskBotsDueForRepairQuery(before: Date): FirestoreQueryConstraint[] {
  return [where<NotificationTaskBot>('nat', '<=', toISODateString(before))];
}

/**
 * Query constraints for finding {@link NotificationTaskBot} documents with a stalled entry: their `stl` (the earliest
 * entry `stl`) is at or before the given time.
 *
 * The repair sweep marks a live run stalled when its task keeps failing or nothing picks it up. Pass an earlier time to
 * find the bots that have been stalled at least that long. Use it for an admin list (`NotificationTaskBotCollectionStore`)
 * or an alerting cron. Firestore's automatic single-field index covers it.
 *
 * @param stalledBefore - Bots whose earliest stalled entry was marked at or before this time are returned. Defaults to now.
 * @returns Array of Firestore query constraints filtering for stalled bots.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationTaskBot
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory lookup
 */
export function notificationTaskBotsStalledQuery(stalledBefore: Date = new Date()): FirestoreQueryConstraint[] {
  return [where<NotificationTaskBot>('stl', '<=', toISODateString(stalledBefore))];
}

// MARK: NotificationRedirectEntry
/**
 * Query constraints for finding {@link NotificationRedirectEntry} documents that expired at or before the given time.
 *
 * Used by `cleanupSentNotifications` to delete expired short link entries. Firestore's automatic single-field index covers it.
 *
 * @param now - Entries with an `xat` at or before this time are returned. Defaults to now.
 * @returns Array of Firestore query constraints filtering for expired entries.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel NotificationRedirectEntry
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory cleanup
 */
export function notificationRedirectEntriesExpiredQuery(now: Date = new Date()): FirestoreQueryConstraint[] {
  return [where<NotificationRedirectEntry>('xat', '<=', toISODateString(now))];
}
