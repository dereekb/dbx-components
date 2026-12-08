import { describe, it, expect } from 'vitest';
import { isDefaultReadableError } from '@dereekb/util';
import { errorResult } from './loading.state';
import { DBX_LOADING_TIMEOUT_ERROR_CODE, DBX_LOADING_TIMEOUT_ERROR_MESSAGE, loadingTimeoutError } from './loading.timeout';

describe('loadingTimeoutError()', () => {
  it('should create an error with the timeout code and the default message.', () => {
    expect(loadingTimeoutError()).toEqual({ code: DBX_LOADING_TIMEOUT_ERROR_CODE, message: DBX_LOADING_TIMEOUT_ERROR_MESSAGE });
  });

  it('should use the custom message when one is provided.', () => {
    const message = 'Still loading your profile.';
    expect(loadingTimeoutError(message)).toEqual({ code: DBX_LOADING_TIMEOUT_ERROR_CODE, message });
  });

  it('should keep the code and message when used with errorResult().', () => {
    const result = errorResult(loadingTimeoutError());

    expect(result.loading).toBe(false);
    expect(result.error.code).toBe(DBX_LOADING_TIMEOUT_ERROR_CODE);
    expect(result.error.message).toBe(DBX_LOADING_TIMEOUT_ERROR_MESSAGE);
  });

  it('should not be a default readable error.', () => {
    expect(isDefaultReadableError(loadingTimeoutError())).toBe(false);
  });
});
