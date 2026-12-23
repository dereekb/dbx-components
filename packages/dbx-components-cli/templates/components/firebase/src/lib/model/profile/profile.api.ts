import {
  FIREBASE_AUTH_PASSWORD_MAX_LENGTH,
  FIREBASE_AUTH_PASSWORD_MIN_LENGTH,
  type FirebaseFunctionTypeConfigMap,
  type InferredTargetModelParams,
  inferredTargetModelParamsType,
  type ModelFirebaseCrudFunction,
  type ModelFirebaseCrudFunctionConfigMap,
  type ModelFirebaseFunctionMap,
  callModelFirebaseFunctionMapFactory
} from '@dereekb/firebase';
import { clearable } from '@dereekb/model';
import { type Maybe, type PasswordString } from '@dereekb/util';
import { type Type } from 'arktype';
import { type ProfileTypes } from './profile';

export type UpdateProfileParams = InferredTargetModelParams;

export const updateProfileParamsType = inferredTargetModelParamsType as Type<UpdateProfileParams>;

/**
 * Params for finishing onboarding.
 */
export interface FinishOnboardingProfileParams extends InferredTargetModelParams {
  /**
   * The user's own password, which replaces the temporary one their account was created with.
   *
   * Required when the account was created for the user, so it still has its setup claims. Refused for everyone else.
   *
   * Firebase ends the user's sessions when a password changes. After the call succeeds, sign in again with the new
   * password (for example with `reauthenticateWithCredential()`) before refreshing the token. Refreshing alone works on
   * the Auth emulator but signs the user out in production.
   */
  readonly newPassword?: Maybe<PasswordString>;
}

export const finishOnboardingProfileParamsType = inferredTargetModelParamsType.merge({
  'newPassword?': clearable(`string >= ${FIREBASE_AUTH_PASSWORD_MIN_LENGTH} & string <= ${FIREBASE_AUTH_PASSWORD_MAX_LENGTH}`)
}) as Type<FinishOnboardingProfileParams>;

/**
 * This is our FirebaseFunctionTypeMap for Profile. It defines all the functions that are available.
 */
export type ProfileFunctionTypeMap = {};

export const profileFunctionTypeConfigMap: FirebaseFunctionTypeConfigMap<ProfileFunctionTypeMap> = {};

export type ProfileModelCrudFunctionsConfig = {
  profile: {
    update: {
      /**
       * Updates the user's profile.
       */
      _: UpdateProfileParams;
      /**
       * Finishes onboarding: creates the user's profile if it is missing, then gives them the onboarded and signed terms of service roles.
       *
       * An account created for the user must send `newPassword`, which replaces its temporary password. Anyone else must not send one.
       */
      onboard: [FinishOnboardingProfileParams, boolean];
    };
  };
  profilePrivate: null;
};

export const profileModelCrudFunctionsConfig: ModelFirebaseCrudFunctionConfigMap<ProfileModelCrudFunctionsConfig, ProfileTypes> = {
  profile: [
    'update:_,onboard' as any // use "any" once typescript complains about combinations
  ]
};

/**
 * Used to generate our ProfileFunctionMap for a Functions instance.
 */
export const profileFunctionMap = callModelFirebaseFunctionMapFactory(profileFunctionTypeConfigMap, profileModelCrudFunctionsConfig);

/**
 * Declared as an abstract class so we can inject it into our Angular app using this token.
 */
export abstract class ProfileFunctions implements ModelFirebaseFunctionMap<ProfileFunctionTypeMap, ProfileModelCrudFunctionsConfig> {
  abstract profile: {
    updateProfile: {
      update: ModelFirebaseCrudFunction<UpdateProfileParams>;
      onboard: ModelFirebaseCrudFunction<FinishOnboardingProfileParams, boolean>;
    };
  };
}
