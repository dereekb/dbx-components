import { type FinishOnboardingProfileParams, type ProfileDocument, type UpdateProfileParams, finishOnboardingProfileParamsType, updateProfileParamsType } from 'FIREBASE_COMPONENTS_NAME';
import { withApiDetails } from '@dereekb/firebase-server';
import { type APP_CODE_PREFIXUpdateModelFunction } from '../function';
import { profileForUserRequest } from './profile.util';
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

export const profileUpdateOnboard: APP_CODE_PREFIXUpdateModelFunction<FinishOnboardingProfileParams, boolean> = withApiDetails({
  inputType: finishOnboardingProfileParamsType,
  mcp: {
    // Additive: creates the profile if missing and adds roles; safe to repeat.
    destructive: false
  },
  fn: async (request) => {
    const { nest, auth } = request;
    const uid = auth.uid;

    if (uid) {
      await nest.profileActions.initProfileForUid(uid);
    }

    await nest.authService.userContext(uid).addRoles([AUTH_ONBOARDED_ROLE, AUTH_TOS_SIGNED_ROLE]);

    return true;
  }
});
