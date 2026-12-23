import { preconditionConflictError } from '@dereekb/firebase-server';

/**
 * Creates a precondition conflict error indicating the user has no associated Profile document.
 *
 * @param uid - The Firebase Auth UID of the user missing a profile.
 * @returns A precondition conflict error with a descriptive message.
 */
export function userHasNoProfileError(uid: string) {
  return preconditionConflictError(`User with uid ${uid} has no Profile.`);
}

/**
 * Creates a precondition conflict error indicating the requested username is already in use.
 *
 * @param username - The username that was already taken.
 * @returns A precondition conflict error with a descriptive message.
 */
export function usernameAlreadyTakenError(username: string) {
  return preconditionConflictError(`Username ${username} is already taken.`);
}

export const PROFILE_ONBOARD_NEW_PASSWORD_REQUIRED_ERROR_CODE = 'PROFILE_ONBOARD_NEW_PASSWORD_REQUIRED';

/**
 * Creates the error for a user with a temporary password who finishes onboarding without choosing their own.
 *
 * Also used when the new password is the temporary one.
 *
 * @returns A precondition conflict error.
 */
export function profileOnboardNewPasswordRequiredError() {
  return preconditionConflictError({
    message: 'Choose your own password to finish setting up your account. It cannot be the temporary password.',
    code: PROFILE_ONBOARD_NEW_PASSWORD_REQUIRED_ERROR_CODE
  });
}

export const PROFILE_ONBOARD_NEW_PASSWORD_NOT_ALLOWED_ERROR_CODE = 'PROFILE_ONBOARD_NEW_PASSWORD_NOT_ALLOWED';

/**
 * Creates the error for a user without a temporary password who sends a new password while finishing onboarding.
 *
 * @returns A precondition conflict error.
 */
export function profileOnboardNewPasswordNotAllowedError() {
  return preconditionConflictError({
    message: 'This account has no temporary password to replace, so a new password is not accepted here.',
    code: PROFILE_ONBOARD_NEW_PASSWORD_NOT_ALLOWED_ERROR_CODE
  });
}
