/**
 * @module fcm
 *
 * Firebase Cloud Messaging (FCM) message, result and sender types, transport-agnostic.
 *
 * {@link FcmSender} is the seam the notification push send service sends through. The default implementation is the
 * FCM HTTP v1 REST sender in `fcm.http.ts`; tests use `memoryFcmSender()` from `@dereekb/firebase-server/test`.
 */
import { type Maybe, type Seconds, type WebsiteUrl } from '@dereekb/util';

/**
 * FCM HTTP v1 `ErrorCode` values, read from the `google.firebase.fcm.v1.FcmError` error detail.
 *
 * @see https://firebase.google.com/docs/reference/fcm/rest/v1/ErrorCode
 */
export enum FcmErrorCode {
  UNSPECIFIED_ERROR = 'UNSPECIFIED_ERROR',
  /**
   * The request was invalid: a bad payload, or a target that is not a valid FID or token.
   */
  INVALID_ARGUMENT = 'INVALID_ARGUMENT',
  /**
   * The target is no longer registered (the browser unsubscribed or the installation expired).
   */
  UNREGISTERED = 'UNREGISTERED',
  /**
   * The target was registered by a different Firebase project's sender.
   */
  SENDER_ID_MISMATCH = 'SENDER_ID_MISMATCH',
  /**
   * The sending rate was exceeded.
   */
  QUOTA_EXCEEDED = 'QUOTA_EXCEEDED',
  /**
   * FCM is temporarily unavailable. Also used by the sender for timeouts and network failures.
   */
  UNAVAILABLE = 'UNAVAILABLE',
  /**
   * An internal FCM error.
   */
  INTERNAL = 'INTERNAL',
  /**
   * The web push (APNs / VAPID) credentials were rejected.
   */
  THIRD_PARTY_AUTH_ERROR = 'THIRD_PARTY_AUTH_ERROR'
}

/**
 * Google API `status` values the sender falls back to when FCM returns no `FcmError` detail.
 */
export enum FcmApiErrorStatus {
  NOT_FOUND = 'NOT_FOUND',
  UNAUTHENTICATED = 'UNAUTHENTICATED',
  PERMISSION_DENIED = 'PERMISSION_DENIED'
}

/**
 * Error code on a failed {@link FcmSendResult}: an {@link FcmErrorCode}, an {@link FcmApiErrorStatus}, or another status string.
 */
export type FcmSendErrorCode = FcmErrorCode | FcmApiErrorStatus | string;

/**
 * The `webpush.notification` of an FCM message. Mirrors the Web Notification API options FCM forwards.
 */
export interface FcmWebpushNotification {
  readonly title?: Maybe<string>;
  readonly body?: Maybe<string>;
  readonly icon?: Maybe<WebsiteUrl>;
  readonly image?: Maybe<WebsiteUrl>;
  readonly badge?: Maybe<WebsiteUrl>;
  readonly tag?: Maybe<string>;
  readonly requireInteraction?: Maybe<boolean>;
  readonly renotify?: Maybe<boolean>;
  readonly data?: Maybe<Record<string, unknown>>;
}

/**
 * The `webpush.fcm_options` of an FCM message.
 */
export interface FcmWebpushFcmOptions {
  /**
   * Link opened when the notification is clicked. Must be HTTPS and same-origin for the FCM service worker to open it.
   */
  readonly link?: Maybe<WebsiteUrl>;
  readonly analyticsLabel?: Maybe<string>;
}

/**
 * The `webpush` block of an FCM message.
 */
export interface FcmWebpushConfig {
  /**
   * Web push headers, e.g. `TTL` (seconds, as a string) and `Urgency`.
   */
  readonly headers?: Maybe<Record<string, string>>;
  readonly data?: Maybe<Record<string, string>>;
  readonly notification?: Maybe<FcmWebpushNotification>;
  readonly fcmOptions?: Maybe<FcmWebpushFcmOptions>;
}

/**
 * Target of an FCM message: a Firebase Installation ID (preferred) or a legacy registration token.
 */
export type FcmMessageTarget = { readonly fid: string; readonly token?: never } | { readonly token: string; readonly fid?: never };

/**
 * An FCM HTTP v1 message, in camelCase. The HTTP sender serializes it to the API's field names.
 */
export type FcmMessage = FcmMessageTarget & {
  readonly data?: Maybe<Record<string, string>>;
  readonly webpush?: Maybe<FcmWebpushConfig>;
  readonly fcmOptions?: Maybe<{ readonly analyticsLabel?: Maybe<string> }>;
};

/**
 * Error details of a failed send.
 */
export interface FcmSendError {
  readonly code: FcmSendErrorCode;
  readonly message: string;
  readonly httpStatus?: Maybe<number>;
  /**
   * Seconds to wait before retrying, from a `Retry-After` header.
   */
  readonly retryAfter?: Maybe<Seconds>;
}

/**
 * Result of sending one {@link FcmMessage}.
 */
export type FcmSendResult = { readonly success: true; readonly messageId: string } | { readonly success: false; readonly error: FcmSendError };

/**
 * Options for {@link FcmSender.send}.
 */
export interface FcmSendOptions {
  /**
   * Validate the messages without delivering them (`validate_only`).
   */
  readonly dryRun?: Maybe<boolean>;
}

/**
 * Sends FCM messages.
 */
export interface FcmSender {
  /**
   * Sends the messages. Results are returned in input order, one per message.
   *
   * Rejects only when the sender cannot authenticate at all; per-message failures are returned as failed results.
   */
  send(messages: FcmMessage[], options?: Maybe<FcmSendOptions>): Promise<FcmSendResult[]>;
}

/**
 * Whether the error means the target is gone for good (unregistered, not found, or registered to another sender). The device should be removed.
 *
 * @param code - The error code.
 * @returns True when the target is gone.
 */
export function isFcmTargetGoneError(code: Maybe<FcmSendErrorCode>): boolean {
  return code === FcmErrorCode.UNREGISTERED || code === FcmErrorCode.SENDER_ID_MISMATCH || code === FcmApiErrorStatus.NOT_FOUND;
}

/**
 * Whether the error is a credentials problem (web push credentials, or the server's own) that breaks pushes for everyone.
 *
 * @param code - The error code.
 * @returns True when the error is a configuration error.
 */
export function isFcmConfigurationError(code: Maybe<FcmSendErrorCode>): boolean {
  return code === FcmErrorCode.THIRD_PARTY_AUTH_ERROR || code === FcmApiErrorStatus.UNAUTHENTICATED || code === FcmApiErrorStatus.PERMISSION_DENIED;
}

/**
 * Whether the error is temporary and the push should be retried later.
 *
 * @param code - The error code.
 * @returns True when the error is retryable.
 */
export function isRetryableFcmError(code: Maybe<FcmSendErrorCode>): boolean {
  return code === FcmErrorCode.QUOTA_EXCEEDED || code === FcmErrorCode.UNAVAILABLE || code === FcmErrorCode.INTERNAL || code === FcmErrorCode.UNSPECIFIED_ERROR;
}
