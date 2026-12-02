import {
  type FirebaseAuthError,
  firebaseAuthErrorToReadableError,
  FIREBASE_AUTH_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL_ERROR,
  FIREBASE_AUTH_CANCELLED_POPUP_REQUEST_ERROR,
  FIREBASE_AUTH_CREDENTIAL_ALREADY_IN_USE_ERROR,
  FIREBASE_AUTH_EMAIL_ALREADY_IN_USE_ERROR,
  FIREBASE_AUTH_EXPIRED_ACTION_CODE_ERROR,
  FIREBASE_AUTH_INVALID_ACTION_CODE_ERROR,
  FIREBASE_AUTH_INVALID_CREDENTIAL_ERROR,
  FIREBASE_AUTH_INVALID_EMAIL_ERROR,
  FIREBASE_AUTH_NETWORK_REQUEST_ERROR,
  FIREBASE_AUTH_NETWORK_REQUEST_FAILED,
  FIREBASE_AUTH_OPERATION_NOT_ALLOWED_ERROR,
  FIREBASE_AUTH_POPUP_BLOCKED_ERROR,
  FIREBASE_AUTH_POPUP_CLOSED_BY_USER_ERROR,
  FIREBASE_AUTH_PROVIDER_ALREADY_LINKED_ERROR,
  FIREBASE_AUTH_QUOTA_EXCEEDED_ERROR,
  FIREBASE_AUTH_TOO_MANY_REQUESTS_ERROR,
  FIREBASE_AUTH_UNAUTHORIZED_DOMAIN_ERROR,
  FIREBASE_AUTH_USER_CANCELLED_ERROR,
  FIREBASE_AUTH_USER_DISABLED_ERROR,
  FIREBASE_AUTH_USER_NOT_FOUND_ERROR,
  FIREBASE_AUTH_WEAK_PASSWORD_ERROR,
  FIREBASE_AUTH_WRONG_PASSWORD
} from './auth.error';

function authError(code: FirebaseAuthError['code']): FirebaseAuthError {
  return { code, name: 'FirebaseError', customData: undefined };
}

describe('firebaseAuthErrorToReadableError()', () => {
  const knownCodes = [
    FIREBASE_AUTH_INVALID_CREDENTIAL_ERROR,
    FIREBASE_AUTH_WRONG_PASSWORD,
    FIREBASE_AUTH_USER_NOT_FOUND_ERROR,
    FIREBASE_AUTH_NETWORK_REQUEST_ERROR,
    FIREBASE_AUTH_NETWORK_REQUEST_FAILED,
    FIREBASE_AUTH_PROVIDER_ALREADY_LINKED_ERROR,
    FIREBASE_AUTH_CREDENTIAL_ALREADY_IN_USE_ERROR,
    FIREBASE_AUTH_EMAIL_ALREADY_IN_USE_ERROR,
    FIREBASE_AUTH_QUOTA_EXCEEDED_ERROR,
    FIREBASE_AUTH_TOO_MANY_REQUESTS_ERROR,
    FIREBASE_AUTH_USER_DISABLED_ERROR,
    FIREBASE_AUTH_INVALID_EMAIL_ERROR,
    FIREBASE_AUTH_POPUP_CLOSED_BY_USER_ERROR,
    FIREBASE_AUTH_CANCELLED_POPUP_REQUEST_ERROR,
    FIREBASE_AUTH_USER_CANCELLED_ERROR,
    FIREBASE_AUTH_POPUP_BLOCKED_ERROR,
    FIREBASE_AUTH_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL_ERROR,
    FIREBASE_AUTH_OPERATION_NOT_ALLOWED_ERROR,
    FIREBASE_AUTH_UNAUTHORIZED_DOMAIN_ERROR,
    FIREBASE_AUTH_INVALID_ACTION_CODE_ERROR,
    FIREBASE_AUTH_EXPIRED_ACTION_CODE_ERROR,
    FIREBASE_AUTH_WEAK_PASSWORD_ERROR
  ];

  describe('known codes', () => {
    knownCodes.forEach((code) => {
      it(`should keep the code and return a specific message for "${code}".`, () => {
        const result = firebaseAuthErrorToReadableError(authError(code));

        expect(result.code).toBe(code);
        expect(result.message).toBeTruthy();
        expect(result.message).not.toBe('An error occurred.');
      });
    });
  });

  it('should return a message for invalid-credential that mentions the email or password being incorrect.', () => {
    const result = firebaseAuthErrorToReadableError(authError(FIREBASE_AUTH_INVALID_CREDENTIAL_ERROR));
    expect(result.message).toContain('email or password');
  });

  it('should keep wrong-password and user-not-found messages separate.', () => {
    const wrongPassword = firebaseAuthErrorToReadableError(authError(FIREBASE_AUTH_WRONG_PASSWORD));
    const userNotFound = firebaseAuthErrorToReadableError(authError(FIREBASE_AUTH_USER_NOT_FOUND_ERROR));

    expect(wrongPassword.message).not.toBe(userNotFound.message);
  });

  it('should keep the invalid and expired action code messages separate.', () => {
    const invalid = firebaseAuthErrorToReadableError(authError(FIREBASE_AUTH_INVALID_ACTION_CODE_ERROR));
    const expired = firebaseAuthErrorToReadableError(authError(FIREBASE_AUTH_EXPIRED_ACTION_CODE_ERROR));

    expect(invalid.message).not.toBe(expired.message);
  });

  it('should return the default message and keep the code for an unknown code.', () => {
    const code = 'auth/some-unknown-code';
    const result = firebaseAuthErrorToReadableError(authError(code));

    expect(result.code).toBe(code);
    expect(result.message).toBe('An error occurred.');
  });
});
