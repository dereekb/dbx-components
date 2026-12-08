import { type Maybe, readableError, type ReadableErrorWithCode, type StringErrorCode } from '@dereekb/util';

/**
 * Error code for a loading state that stayed loading for longer than allowed.
 *
 * `@dereekb/dbx-web` registers a default inline `dbx-error` view for this code (the message with a Reload button), so any
 * `dbx-loading` whose context emits an error with this code shows the recovery UI without per-gate markup.
 *
 * @dbxUtil
 * @dbxUtilCategory error
 * @dbxUtilKind const
 * @dbxUtilTags loading, timeout, error-code, loading-state, reload, dbx-error
 * @dbxUtilRelated loading-timeout-error
 */
export const DBX_LOADING_TIMEOUT_ERROR_CODE: StringErrorCode = 'DBX_LOADING_TIMEOUT';

/**
 * Default message of {@link loadingTimeoutError}.
 */
export const DBX_LOADING_TIMEOUT_ERROR_MESSAGE = 'This is taking longer than expected.';

/**
 * Creates the error for a loading state that stayed loading for longer than allowed.
 *
 * Replace a stuck loading state with `errorResult(loadingTimeoutError())`. Attach data by spreading: `{ ...loadingTimeoutError(), data }`.
 *
 * @param message - The message to show. Defaults to {@link DBX_LOADING_TIMEOUT_ERROR_MESSAGE}.
 * @returns A readable error with {@link DBX_LOADING_TIMEOUT_ERROR_CODE}.
 *
 * @dbxUtil
 * @dbxUtilCategory error
 * @dbxUtilKind factory
 * @dbxUtilTags loading, timeout, error, loading-state, reload
 * @dbxUtilRelated dbx-loading-timeout-error-code
 *
 * @example
 * ```ts
 * const state = errorResult(loadingTimeoutError());
 * // state.error.code === DBX_LOADING_TIMEOUT_ERROR_CODE
 * ```
 * @__NO_SIDE_EFFECTS__
 */
export function loadingTimeoutError(message?: Maybe<string>): ReadableErrorWithCode {
  return readableError(DBX_LOADING_TIMEOUT_ERROR_CODE, message ?? DBX_LOADING_TIMEOUT_ERROR_MESSAGE);
}
