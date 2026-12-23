import { type FinishOnboardingProfileParams, type ProfileDocument, type UpdateProfileParams, finishOnboardingProfileParamsType, updateProfileParamsType } from 'FIREBASE_COMPONENTS_NAME';
import { withApiDetails } from '@dereekb/firebase-server';
import { type APP_CODE_PREFIXUpdateModelFunction } from '../function';
import { profileForUserRequest } from './profile.util';
import { profileOnboardNewPasswordNotAllowedError, profileOnboardNewPasswordRequiredError } from '../../common';
import { AUTH_ONBOARDED_ROLE, AUTH_TOS_SIGNED_ROLE } from '@dereekb/util';

export const profileUpdate: APP_CODE_PREFIXUpdateModelFunction<UpdateProfileParams> = withApiDetails({
  inputType: updateProfileParamsType,
  fn: async (request) => {
    const { nest, data } = request;
    const updateProfile = await nest.profileActions.updateProfile(data);
    const profileDocument: ProfileDocument = await profileForUserRequest(request);
    await updateProfile(profileDocument);
  }
});

/**
 * Finishes onboarding for the current user.
 *
 * An account created for someone (`newUser().initializeNewUser()`) starts with a temporary 6-digit password, which is also
 * stored in its setup claims. That user has to choose their own password here.
 *
 * Someone who signed themselves up has no setup claims. They onboard without a password, and one is never accepted from
 * them: otherwise any signed-in session could change the account's password.
 *
 * To make the app invite-only, refuse the call whenever there are no setup details.
 */
export const profileUpdateOnboard: APP_CODE_PREFIXUpdateModelFunction<FinishOnboardingProfileParams, boolean> = withApiDetails({
  inputType: finishOnboardingProfileParamsType,
  mcp: {
    // Additive: creates the profile if missing and adds roles. Only `newPassword` overwrites something.
    destructive: false,
    escalatingParams: { newPassword: { destructive: true } }
  },
  fn: async (request) => {
    const { nest, auth, data } = request;
    const { newPassword } = data;
    const uid = auth.uid;
    const newUserService = nest.authService.newUser();

    // Read the stored claims, not the caller's token: a token issued before onboarding still carries the setup claim.
    const setupDetails = await newUserService.loadSetupDetails(uid);

    if (setupDetails) {
      if (!newPassword || newPassword === setupDetails.claims.setupPassword) {
        throw profileOnboardNewPasswordRequiredError();
      }
    } else if (newPassword) {
      throw profileOnboardNewPasswordNotAllowedError();
    }

    await nest.profileActions.initProfileForUid(uid);

    // A user context caches the record it loaded, so each step below uses a new one.
    if (newPassword) {
      await nest.authService.userContext(uid).setPassword(newPassword);
    }

    await nest.authService.userContext(uid).addRoles([AUTH_ONBOARDED_ROLE, AUTH_TOS_SIGNED_ROLE]);

    if (setupDetails) {
      // Last, so a failure above leaves the setup pending and the user can submit again.
      await newUserService.markUserSetupAsComplete(uid);
    }

    return true;
  }
});
