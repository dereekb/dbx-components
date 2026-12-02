import { type ReadableError, type SuggestedString } from '@dereekb/util';

/**
 * Shape of a Firebase Authentication error, matching the error structure from the Firebase Auth SDK.
 */
export interface FirebaseAuthError {
  readonly code: FirebaseAuthErrorCode;
  readonly name: string;
  readonly customData: unknown;
}

/**
 * Error code when the user account is not found.
 */
export const FIREBASE_AUTH_USER_NOT_FOUND_ERROR = 'auth/user-not-found';
/**
 * Error code when the password is incorrect.
 */
export const FIREBASE_AUTH_WRONG_PASSWORD = 'auth/wrong-password';
/**
 * Error code for a network request error (client SDK).
 */
export const FIREBASE_AUTH_NETWORK_REQUEST_ERROR = 'auth/network-request-error';
/**
 * Error code for a failed network request (client SDK).
 */
export const FIREBASE_AUTH_NETWORK_REQUEST_FAILED = 'auth/network-request-failed';
/**
 * Error code when a phone number is already associated with another account.
 */
export const FIREBASE_AUTH_PHONE_NUMBER_ALREADY_EXISTS_ERROR = 'auth/phone-number-already-exists';
/**
 * Error code when an email is already associated with another account.
 */
export const FIREBASE_AUTH_EMAIL_ALREADY_EXISTS_ERROR = 'auth/email-already-exists';
/**
 * Error code when the provided phone number is not a valid E.164 string.
 */
export const FIREBASE_AUTH_INVALID_PHONE_NUMBER_ERROR = 'auth/invalid-phone-number';
/**
 * Error code when a provider is already linked to the current user account.
 */
export const FIREBASE_AUTH_PROVIDER_ALREADY_LINKED_ERROR = 'auth/provider-already-linked';
/**
 * Error code when the credential is already associated with a different user account.
 */
export const FIREBASE_AUTH_CREDENTIAL_ALREADY_IN_USE_ERROR = 'auth/credential-already-in-use';
/**
 * Error code when an email address is already in use by another account during linking.
 */
export const FIREBASE_AUTH_EMAIL_ALREADY_IN_USE_ERROR = 'auth/email-already-in-use';
/**
 * Error code when the quota for updating account information has been exceeded.
 *
 * This typically occurs when too many account update operations (e.g., updateUser, setCustomUserClaims)
 * are performed in a short time window.
 */
export const FIREBASE_AUTH_QUOTA_EXCEEDED_ERROR = 'auth/quota-exceeded';
/**
 * Error code when the email or password is incorrect.
 *
 * Returned by the client SDK in place of {@link FIREBASE_AUTH_WRONG_PASSWORD} and {@link FIREBASE_AUTH_USER_NOT_FOUND_ERROR}
 * when the project has email enumeration protection enabled.
 */
export const FIREBASE_AUTH_INVALID_CREDENTIAL_ERROR = 'auth/invalid-credential';
/**
 * Error code when too many requests/attempts have been made and the device has been temporarily blocked.
 */
export const FIREBASE_AUTH_TOO_MANY_REQUESTS_ERROR = 'auth/too-many-requests';
/**
 * Error code when the user account has been disabled by an administrator.
 */
export const FIREBASE_AUTH_USER_DISABLED_ERROR = 'auth/user-disabled';
/**
 * Error code when the provided email address is not a valid email.
 */
export const FIREBASE_AUTH_INVALID_EMAIL_ERROR = 'auth/invalid-email';
/**
 * Error code when the user closes the sign-in popup before completing sign-in (client SDK).
 */
export const FIREBASE_AUTH_POPUP_CLOSED_BY_USER_ERROR = 'auth/popup-closed-by-user';
/**
 * Error code when a sign-in popup is cancelled because another popup request was opened while it was pending (client SDK).
 */
export const FIREBASE_AUTH_CANCELLED_POPUP_REQUEST_ERROR = 'auth/cancelled-popup-request';
/**
 * Error code when the user declines or cancels sign-in with a provider (client SDK).
 */
export const FIREBASE_AUTH_USER_CANCELLED_ERROR = 'auth/user-cancelled';
/**
 * Error code when the browser blocked the sign-in popup (client SDK).
 */
export const FIREBASE_AUTH_POPUP_BLOCKED_ERROR = 'auth/popup-blocked';
/**
 * Error code when an account already exists with the same email address but was created using a different sign-in method.
 */
export const FIREBASE_AUTH_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL_ERROR = 'auth/account-exists-with-different-credential';
/**
 * Error code when the sign-in method is not enabled for the Firebase project.
 */
export const FIREBASE_AUTH_OPERATION_NOT_ALLOWED_ERROR = 'auth/operation-not-allowed';
/**
 * Error code when the app's domain is not on the Firebase project's authorized domains list.
 */
export const FIREBASE_AUTH_UNAUTHORIZED_DOMAIN_ERROR = 'auth/unauthorized-domain';
/**
 * Error code when an action code (e.g. a password reset link) is malformed or has already been used.
 */
export const FIREBASE_AUTH_INVALID_ACTION_CODE_ERROR = 'auth/invalid-action-code';
/**
 * Error code when an action code (e.g. a password reset link) has expired.
 */
export const FIREBASE_AUTH_EXPIRED_ACTION_CODE_ERROR = 'auth/expired-action-code';
/**
 * Error code when the chosen password is too weak.
 */
export const FIREBASE_AUTH_WEAK_PASSWORD_ERROR = 'auth/weak-password';

/**
 * Code of a {@link FirebaseAuthError}.
 *
 * Suggests the codes {@link firebaseAuthErrorToReadableError} has a specific message for, but accepts any
 * string since the Firebase Auth SDK can return codes that are not listed here.
 *
 * @semanticType
 * @semanticTopic dereekb-firebase:auth
 * @semanticTopic string
 */
export type FirebaseAuthErrorCode = SuggestedString<
  | typeof FIREBASE_AUTH_USER_NOT_FOUND_ERROR
  | typeof FIREBASE_AUTH_WRONG_PASSWORD
  | typeof FIREBASE_AUTH_NETWORK_REQUEST_ERROR
  | typeof FIREBASE_AUTH_NETWORK_REQUEST_FAILED
  | typeof FIREBASE_AUTH_PHONE_NUMBER_ALREADY_EXISTS_ERROR
  | typeof FIREBASE_AUTH_EMAIL_ALREADY_EXISTS_ERROR
  | typeof FIREBASE_AUTH_INVALID_PHONE_NUMBER_ERROR
  | typeof FIREBASE_AUTH_PROVIDER_ALREADY_LINKED_ERROR
  | typeof FIREBASE_AUTH_CREDENTIAL_ALREADY_IN_USE_ERROR
  | typeof FIREBASE_AUTH_EMAIL_ALREADY_IN_USE_ERROR
  | typeof FIREBASE_AUTH_QUOTA_EXCEEDED_ERROR
  | typeof FIREBASE_AUTH_INVALID_CREDENTIAL_ERROR
  | typeof FIREBASE_AUTH_TOO_MANY_REQUESTS_ERROR
  | typeof FIREBASE_AUTH_USER_DISABLED_ERROR
  | typeof FIREBASE_AUTH_INVALID_EMAIL_ERROR
  | typeof FIREBASE_AUTH_POPUP_CLOSED_BY_USER_ERROR
  | typeof FIREBASE_AUTH_CANCELLED_POPUP_REQUEST_ERROR
  | typeof FIREBASE_AUTH_USER_CANCELLED_ERROR
  | typeof FIREBASE_AUTH_POPUP_BLOCKED_ERROR
  | typeof FIREBASE_AUTH_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL_ERROR
  | typeof FIREBASE_AUTH_OPERATION_NOT_ALLOWED_ERROR
  | typeof FIREBASE_AUTH_UNAUTHORIZED_DOMAIN_ERROR
  | typeof FIREBASE_AUTH_INVALID_ACTION_CODE_ERROR
  | typeof FIREBASE_AUTH_EXPIRED_ACTION_CODE_ERROR
  | typeof FIREBASE_AUTH_WEAK_PASSWORD_ERROR
>;

/**
 * Converts a {@link FirebaseAuthError} into a user-friendly {@link ReadableError} with a human-readable message.
 *
 * Maps known error codes (invalid credential, wrong password, user not found, too many requests, disabled user,
 * invalid email, weak password, network errors, social sign-in popup/provider errors, and password reset link errors)
 * to contextual messages suitable for display in the UI.
 *
 * @param inputError - The Firebase Auth error to convert.
 * @returns A {@link ReadableError} with a human-readable message suitable for display.
 *
 * @dbxUtil
 * @dbxUtilCategory firebase-auth
 * @dbxUtilKind function
 * @dbxUtilTags firebase, auth, error, readable, convert, decode, message, login, signin
 * @dbxUtilRelated convert-https-callable-error-to-readable-error, firebase-server-error
 *
 * @example
 * ```ts
 * try {
 *   await signIn(email, password);
 * } catch (e) {
 *   const readable = firebaseAuthErrorToReadableError(e as FirebaseAuthError);
 *   showToast(readable.message);
 * }
 * ```
 */
export function firebaseAuthErrorToReadableError(inputError: FirebaseAuthError): ReadableError {
  const code = inputError.code;
  let error: ReadableError;

  switch (code) {
    case FIREBASE_AUTH_WRONG_PASSWORD:
      error = {
        code,
        message: `The password you entered does not match our records. Please try again or click on "Forgot Password" to reset your password.`
      };
      break;
    case FIREBASE_AUTH_INVALID_CREDENTIAL_ERROR:
      error = {
        code,
        message: `The email or password you entered is incorrect. Please try again or click on "Forgot Password" to reset your password.`
      };
      break;
    case FIREBASE_AUTH_USER_NOT_FOUND_ERROR:
      error = {
        code,
        message: 'A user with this email address was not found.'
      };
      break;
    case FIREBASE_AUTH_NETWORK_REQUEST_FAILED:
    case FIREBASE_AUTH_NETWORK_REQUEST_ERROR:
      error = {
        code,
        message: 'Could not reach the server. Are you connected to the internet?'
      };
      break;
    case FIREBASE_AUTH_PROVIDER_ALREADY_LINKED_ERROR:
      error = {
        code,
        message: 'This provider is already linked to your account.'
      };
      break;
    case FIREBASE_AUTH_CREDENTIAL_ALREADY_IN_USE_ERROR:
      error = {
        code,
        message: 'These credentials are already associated with a different account.'
      };
      break;
    case FIREBASE_AUTH_EMAIL_ALREADY_IN_USE_ERROR:
      error = {
        code,
        message: 'This email address is already in use by another account.'
      };
      break;
    case FIREBASE_AUTH_QUOTA_EXCEEDED_ERROR:
      error = {
        code,
        message: 'Too many account update requests. Please try again later.'
      };
      break;
    case FIREBASE_AUTH_TOO_MANY_REQUESTS_ERROR:
      error = {
        code,
        message: 'Too many attempts. Please wait a moment and try again, or reset your password.'
      };
      break;
    case FIREBASE_AUTH_USER_DISABLED_ERROR:
      error = {
        code,
        message: 'This account has been disabled. Please contact support.'
      };
      break;
    case FIREBASE_AUTH_INVALID_EMAIL_ERROR:
      error = {
        code,
        message: 'The email address you entered is not valid.'
      };
      break;
    case FIREBASE_AUTH_POPUP_CLOSED_BY_USER_ERROR:
    case FIREBASE_AUTH_CANCELLED_POPUP_REQUEST_ERROR:
    case FIREBASE_AUTH_USER_CANCELLED_ERROR:
      error = {
        code,
        message: 'The sign-in was cancelled before it finished. Please try again.'
      };
      break;
    case FIREBASE_AUTH_POPUP_BLOCKED_ERROR:
      error = {
        code,
        message: 'Your browser blocked the sign-in window. Please allow popups for this site and try again.'
      };
      break;
    case FIREBASE_AUTH_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL_ERROR:
      error = {
        code,
        message: 'An account already exists with this email address using a different sign-in method. Please sign in with the method you used originally.'
      };
      break;
    case FIREBASE_AUTH_OPERATION_NOT_ALLOWED_ERROR:
      error = {
        code,
        message: 'This sign-in method is not available.'
      };
      break;
    case FIREBASE_AUTH_UNAUTHORIZED_DOMAIN_ERROR:
      error = {
        code,
        message: 'Sign-in is not available from this web address.'
      };
      break;
    case FIREBASE_AUTH_INVALID_ACTION_CODE_ERROR:
      error = {
        code,
        message: 'This link is invalid or has already been used. Please request a new one.'
      };
      break;
    case FIREBASE_AUTH_EXPIRED_ACTION_CODE_ERROR:
      error = {
        code,
        message: 'This link has expired. Please request a new one.'
      };
      break;
    case FIREBASE_AUTH_WEAK_PASSWORD_ERROR:
      error = {
        code,
        message: 'The password is too weak. Please choose a stronger password.'
      };
      break;
    default:
      error = {
        code,
        message: 'An error occurred.'
      };
      break;
  }

  return error;
}
