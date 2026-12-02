/**
 * @module fcm.http
 *
 * FCM HTTP v1 REST sender.
 *
 * Sends `{ message, validate_only }` to `https://fcm.googleapis.com/v1/projects/{projectId}/messages:send` — the same endpoint and body
 * `firebase-admin`'s messaging uses — with the Admin app's own credential. Unlike `firebase-admin` 13 it can address a message to an FCM
 * Installation ID (`message.fid`), which HTTP v1 prefers over the deprecated `token`. It reads FCM's `ErrorCode` itself, so an
 * admin SDK major can't rename error codes under it.
 *
 * This is the interim transport until dbx-components adopts `firebase-admin` >= 14.1, whose `sendEach()` takes typed FID messages.
 */
import type * as admin from 'firebase-admin';
import { type Maybe, type Milliseconds, type Seconds, runAsyncTasksForValues, waitForMs } from '@dereekb/util';
import { type FcmMessage, type FcmSender, type FcmSendError, type FcmSendOptions, type FcmSendResult, FcmApiErrorStatus, FcmErrorCode } from './fcm';

/**
 * Base url of the FCM HTTP v1 API.
 */
export const FCM_HTTP_V1_API_URL = 'https://fcm.googleapis.com/v1';

/**
 * The `@type` of the FCM error detail that carries the `errorCode`.
 */
export const FCM_HTTP_V1_ERROR_DETAIL_TYPE = 'type.googleapis.com/google.firebase.fcm.v1.FcmError';

/**
 * Default maximum number of concurrent requests.
 */
export const DEFAULT_FCM_HTTP_V1_MAX_PARALLEL_REQUESTS = 50;

/**
 * Default request timeout.
 */
export const DEFAULT_FCM_HTTP_V1_TIMEOUT_MS: Milliseconds = 15000;

/**
 * Delay before the single retry of a network error or a 500/503 response.
 */
export const DEFAULT_FCM_HTTP_V1_RETRY_DELAY_MS: Milliseconds = 1000;

/**
 * How long before its expiry a cached access token is refreshed.
 */
export const FCM_HTTP_V1_ACCESS_TOKEN_REFRESH_MARGIN_MS: Milliseconds = 5 * 60 * 1000;

/**
 * An OAuth2 access token, as returned by `admin.credential.Credential.getAccessToken()`.
 */
export interface FcmAccessToken {
  readonly access_token: string;
  /**
   * Lifetime of the token in seconds.
   */
  readonly expires_in: Seconds;
}

/**
 * The fetch function the sender uses. Defaults to the global `fetch`.
 */
export type FcmHttpV1Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Configuration for {@link fcmHttpV1Sender}.
 */
export interface FcmHttpV1SenderConfig {
  /**
   * The Firebase / Google Cloud project to send from.
   */
  readonly projectId: string;
  /**
   * Returns an access token with the `firebase.messaging` (or cloud-platform) scope.
   */
  readonly getAccessToken: () => Promise<FcmAccessToken>;
  /**
   * Fetch function. Defaults to the global `fetch`.
   */
  readonly fetch?: Maybe<FcmHttpV1Fetch>;
  /**
   * Maximum number of concurrent requests. Defaults to {@link DEFAULT_FCM_HTTP_V1_MAX_PARALLEL_REQUESTS}.
   */
  readonly maxParallelRequests?: Maybe<number>;
  /**
   * Request timeout. Defaults to {@link DEFAULT_FCM_HTTP_V1_TIMEOUT_MS}.
   */
  readonly timeoutMs?: Maybe<Milliseconds>;
  /**
   * Delay before the single retry. Defaults to {@link DEFAULT_FCM_HTTP_V1_RETRY_DELAY_MS}.
   */
  readonly retryDelayMs?: Maybe<Milliseconds>;
  /**
   * Sent as the `x-goog-user-project` header. Needed with local gcloud user credentials.
   */
  readonly quotaProjectId?: Maybe<string>;
  /**
   * Validate every message without delivering it, regardless of the per-call option.
   */
  readonly dryRun?: Maybe<boolean>;
}

/**
 * Maps an HTTP status to the error code used when FCM returns no parseable error body.
 *
 * @param httpStatus - The HTTP status code.
 * @returns The fallback error code.
 */
export function fcmErrorCodeForHttpStatus(httpStatus: number): string {
  let code: string;

  switch (httpStatus) {
    case 400:
      code = FcmErrorCode.INVALID_ARGUMENT;
      break;
    case 401:
      code = FcmApiErrorStatus.UNAUTHENTICATED;
      break;
    case 403:
      code = FcmApiErrorStatus.PERMISSION_DENIED;
      break;
    case 404:
      code = FcmApiErrorStatus.NOT_FOUND;
      break;
    case 429:
      code = FcmErrorCode.QUOTA_EXCEEDED;
      break;
    case 500:
      code = FcmErrorCode.INTERNAL;
      break;
    case 503:
      code = FcmErrorCode.UNAVAILABLE;
      break;
    default:
      code = FcmErrorCode.UNSPECIFIED_ERROR;
      break;
  }

  return code;
}

/**
 * Parses a failed FCM HTTP v1 response into an {@link FcmSendError}.
 *
 * The code is the `FcmError` detail's `errorCode`, else the Google API `error.status`, else derived from the HTTP status.
 *
 * @param httpStatus - The HTTP status code.
 * @param bodyText - The response body.
 * @param retryAfterHeader - The `Retry-After` header, if any.
 * @returns The parsed error.
 */
export function parseFcmHttpV1ErrorResponse(httpStatus: number, bodyText: Maybe<string>, retryAfterHeader?: Maybe<string>): FcmSendError {
  let code: string = fcmErrorCodeForHttpStatus(httpStatus);
  let message = `FCM request failed with HTTP ${httpStatus}`;

  if (bodyText) {
    try {
      const json = JSON.parse(bodyText) as { error?: { status?: string; message?: string; details?: { '@type'?: string; errorCode?: string }[] } };
      const error = json?.error;

      if (error) {
        const fcmDetail = error.details?.find((x) => x?.['@type'] === FCM_HTTP_V1_ERROR_DETAIL_TYPE);
        code = fcmDetail?.errorCode || error.status || code;
        message = error.message || message;
      }
    } catch {
      message = bodyText.slice(0, 500);
    }
  }

  const retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : undefined;
  const retryAfter = retryAfterSeconds != null && Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : undefined;

  return { code, message, httpStatus, retryAfter };
}

/**
 * Removes `null` / `undefined` values from an object tree, so the request body only carries set fields.
 *
 * @param value - The value to clean.
 * @returns The cleaned value.
 */
function withoutNullValues<T>(value: T): T {
  let result: unknown = value;

  if (Array.isArray(value)) {
    result = value.filter((x) => x != null).map((x) => withoutNullValues(x));
  } else if (value != null && typeof value === 'object' && !(value instanceof Date)) {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, x]) => x != null);
    result = Object.fromEntries(entries.map(([k, x]) => [k, withoutNullValues(x)]));
  }

  return result as T;
}

interface FcmHttpV1Attempt {
  readonly result: FcmSendResult;
  readonly retryable: boolean;
}

/**
 * Creates an {@link FcmSender} that sends through the FCM HTTP v1 REST API.
 *
 * - Caches the access token until 5 minutes before it expires, with a single in-flight refresh.
 * - Sends up to `maxParallelRequests` messages at once and returns results in input order.
 * - Retries once, after `retryDelayMs`, on a network error, a timeout, or an HTTP 500/503.
 * - A timeout or network failure that persists becomes {@link FcmErrorCode.UNAVAILABLE}.
 *
 * @param config - Project, credentials and transport options.
 * @returns The sender.
 */
export function fcmHttpV1Sender(config: FcmHttpV1SenderConfig): FcmSender {
  const { projectId, getAccessToken, quotaProjectId, dryRun: configDryRun } = config;
  const fetchFn: FcmHttpV1Fetch = config.fetch ?? ((url, init) => fetch(url, init));
  const maxParallelTasks = Math.max(1, config.maxParallelRequests ?? DEFAULT_FCM_HTTP_V1_MAX_PARALLEL_REQUESTS);
  const timeoutMs = config.timeoutMs ?? DEFAULT_FCM_HTTP_V1_TIMEOUT_MS;
  const retryDelayMs = config.retryDelayMs ?? DEFAULT_FCM_HTTP_V1_RETRY_DELAY_MS;
  const url = `${FCM_HTTP_V1_API_URL}/projects/${projectId}/messages:send`;

  let cachedToken: Maybe<{ readonly token: string; readonly refreshAt: number }>;
  let tokenRefresh: Maybe<Promise<string>>;

  async function loadAccessToken(): Promise<string> {
    const now = Date.now();
    let result: Promise<string>;

    if (cachedToken && now < cachedToken.refreshAt) {
      result = Promise.resolve(cachedToken.token);
    } else {
      if (!tokenRefresh) {
        tokenRefresh = getAccessToken()
          .then((x) => {
            cachedToken = { token: x.access_token, refreshAt: Date.now() + x.expires_in * 1000 - FCM_HTTP_V1_ACCESS_TOKEN_REFRESH_MARGIN_MS };
            return x.access_token;
          })
          .finally(() => {
            tokenRefresh = undefined;
          });
      }

      result = tokenRefresh;
    }

    return result;
  }

  async function attemptSend(accessToken: string, message: FcmMessage, validateOnly: boolean): Promise<FcmHttpV1Attempt> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    };

    if (quotaProjectId) {
      headers['x-goog-user-project'] = quotaProjectId;
    }

    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), timeoutMs);
    let attempt: FcmHttpV1Attempt;

    try {
      const response = await fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(withoutNullValues({ message, validate_only: validateOnly })),
        signal: abortController.signal
      });

      const bodyText = await response.text();

      if (response.ok) {
        let messageId = '';

        try {
          messageId = (JSON.parse(bodyText) as { name?: string })?.name ?? '';
        } catch {
          // keep the empty id
        }

        attempt = { result: { success: true, messageId }, retryable: false };
      } else {
        const error = parseFcmHttpV1ErrorResponse(response.status, bodyText, response.headers?.get('retry-after'));
        attempt = { result: { success: false, error }, retryable: response.status === 500 || response.status === 503 };
      }
    } catch (e) {
      const isTimeout = abortController.signal.aborted;
      const message = isTimeout ? `FCM request timed out after ${timeoutMs}ms` : `FCM request failed: ${(e as Error)?.message ?? e}`;
      attempt = { result: { success: false, error: { code: FcmErrorCode.UNAVAILABLE, message } }, retryable: true };
    } finally {
      clearTimeout(timeout);
    }

    return attempt;
  }

  async function sendOne(accessToken: string, message: FcmMessage, validateOnly: boolean): Promise<FcmSendResult> {
    let attempt = await attemptSend(accessToken, message, validateOnly);

    if (attempt.retryable) {
      await waitForMs(retryDelayMs);
      attempt = await attemptSend(accessToken, message, validateOnly);
    }

    return attempt.result;
  }

  return {
    send: async (messages: FcmMessage[], options?: Maybe<FcmSendOptions>) => {
      const results: FcmSendResult[] = [];

      if (messages.length > 0) {
        const accessToken = await loadAccessToken();
        const validateOnly = Boolean(configDryRun ?? options?.dryRun);
        const indexes = messages.map((_, i) => i);

        await runAsyncTasksForValues(
          indexes,
          async (i) => {
            results[i] = await sendOne(accessToken, messages[i], validateOnly);
          },
          { maxParallelTasks }
        );
      }

      return results;
    }
  };
}

/**
 * Configuration for {@link fcmHttpV1SenderForFirebaseAdminApp}.
 */
export type FcmHttpV1SenderForFirebaseAdminAppConfig = Partial<Omit<FcmHttpV1SenderConfig, 'getAccessToken'>>;

/**
 * Creates an FCM HTTP v1 sender that sends with a Firebase Admin app's own credential.
 *
 * - Project id: `config.projectId`, else `app.options.projectId`, else `GOOGLE_CLOUD_PROJECT`, else `GCLOUD_PROJECT`. Throws when none is set.
 * - Access token: `app.options.credential.getAccessToken()`. Throws when the app has no credential.
 * - Quota project: `config.quotaProjectId`, else the credential's `quotaProjectId` when it exposes one.
 *
 * Interim transport until dbx-components adopts `firebase-admin` >= 14.1 and its typed FID `sendEach()`.
 *
 * @param app - The Firebase Admin app.
 * @param config - Optional overrides.
 * @returns The sender.
 */
export function fcmHttpV1SenderForFirebaseAdminApp(app: admin.app.App, config?: Maybe<FcmHttpV1SenderForFirebaseAdminAppConfig>): FcmSender {
  const credential = app.options.credential;

  if (!credential) {
    throw new Error('fcmHttpV1SenderForFirebaseAdminApp(): the Firebase Admin app has no credential.');
  }

  const projectId = config?.projectId ?? app.options.projectId ?? process.env['GOOGLE_CLOUD_PROJECT'] ?? process.env['GCLOUD_PROJECT'];

  if (!projectId) {
    throw new Error('fcmHttpV1SenderForFirebaseAdminApp(): no project id. Set it on the app options, the config, or GOOGLE_CLOUD_PROJECT.');
  }

  const quotaProjectId = config?.quotaProjectId ?? (credential as { quotaProjectId?: Maybe<string> }).quotaProjectId;

  return fcmHttpV1Sender({
    ...config,
    projectId,
    quotaProjectId,
    getAccessToken: () => credential.getAccessToken()
  });
}
