/**
 * @module notification.send
 *
 * Result types for notification delivery across each channel (email, text/SMS, in-app summary, push).
 * These types are returned by the server's send pipeline and used to update {@link NotificationSendCheckpoints}
 * for idempotent retry tracking.
 */
import { type Maybe, type EmailAddress, type E164PhoneNumber } from '@dereekb/util';
import { type NotificationSummaryId } from './notification.id';
import { type NotificationPushDeviceId } from './notification.push';

/**
 * Per-channel delivery result tracking which recipients succeeded, failed, or were ignored.
 *
 * - `success` — delivery confirmed for these recipients
 * - `failed` — temporary failure; these recipients should be retried on the next send attempt
 * - `ignored` — recipients that were skipped (e.g., invalid address, duplicate, opted out)
 *
 * @template K - recipient identifier type (email address, phone number, or summary ID)
 */
export interface NotificationSendMessagesResult<K> {
  /**
   * Recipients where delivery succeeded.
   */
  readonly success: K[];
  /**
   * Recipients where delivery failed due to a temporary error. Will be retried on subsequent attempts.
   */
  readonly failed: K[];
  /**
   * Recipients that were skipped (invalid, duplicate, or opted out).
   */
  readonly ignored: K[];
}

/**
 * Merges two {@link NotificationSendMessagesResult} objects by concatenating their recipient lists.
 *
 * Used when combining results from multiple send batches within the same channel.
 *
 * @param a - First result to merge.
 * @param b - Second result to merge.
 * @returns A new result with all recipient lists concatenated from both inputs.
 *
 * @example
 * ```ts
 * const combined = mergeNotificationSendMessagesResult(firstBatchResult, secondBatchResult);
 * ```
 */
export function mergeNotificationSendMessagesResult<K>(a: Maybe<NotificationSendMessagesResult<K>>, b: Maybe<NotificationSendMessagesResult<K>>): NotificationSendMessagesResult<K> {
  return {
    success: [...(a?.success ?? []), ...(b?.success ?? [])],
    failed: [...(a?.failed ?? []), ...(b?.failed ?? [])],
    ignored: [...(a?.ignored ?? []), ...(b?.ignored ?? [])]
  };
}

/**
 * Email channel delivery result, keyed by recipient email address.
 */
export type NotificationSendEmailMessagesResult = NotificationSendMessagesResult<EmailAddress>;

/**
 * Text/SMS channel delivery result, keyed by recipient phone number in E.164 format.
 */
export type NotificationSendTextMessagesResult = NotificationSendMessagesResult<E164PhoneNumber>;

/**
 * In-app notification summary channel delivery result, keyed by {@link NotificationSummaryId}.
 */
export type NotificationSendNotificationSummaryMessagesResult = NotificationSendMessagesResult<NotificationSummaryId>;

/**
 * Push channel delivery result, keyed by {@link NotificationPushDeviceId}.
 *
 * Besides the shared success/failed/ignored lists it reports devices that were removed because the push service said they are gone,
 * and the push service error codes that decide the notification's push send state.
 */
export interface NotificationSendPushMessagesResult extends NotificationSendMessagesResult<NotificationPushDeviceId> {
  /**
   * Devices removed because the push service reported them unregistered, registered to another sender, or invalid. Also listed in `ignored`.
   */
  readonly removed?: Maybe<NotificationPushDeviceId[]>;
  /**
   * Set when the push service rejected the server's or the web push credentials. The notification's push state becomes `CONFIG_ERROR`.
   */
  readonly configErrorCode?: Maybe<string>;
  /**
   * Set when every push failed because the push service rejected the payload. The notification's push state becomes `BUILD_ERROR`.
   */
  readonly payloadErrorCode?: Maybe<string>;
}

/**
 * Merges two {@link NotificationSendPushMessagesResult} objects. Lists are concatenated; the first error code found wins.
 *
 * `payloadErrorCode` is kept only when both inputs report it (or only one input exists), since it means every push failed on the payload.
 *
 * @param a - First result to merge.
 * @param b - Second result to merge.
 * @returns A new merged result.
 */
export function mergeNotificationSendPushMessagesResult(a: Maybe<NotificationSendPushMessagesResult>, b: Maybe<NotificationSendPushMessagesResult>): NotificationSendPushMessagesResult {
  const base = mergeNotificationSendMessagesResult(a, b);
  const removed = [...(a?.removed ?? []), ...(b?.removed ?? [])];
  const payloadErrorCode = a && b ? (a.payloadErrorCode && b.payloadErrorCode ? a.payloadErrorCode : undefined) : (a ?? b)?.payloadErrorCode;

  return {
    ...base,
    removed,
    configErrorCode: a?.configErrorCode ?? b?.configErrorCode,
    payloadErrorCode
  };
}
