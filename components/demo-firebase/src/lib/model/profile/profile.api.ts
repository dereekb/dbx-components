import {
  type DownloadStorageFileParams,
  downloadStorageFileParamsType,
  type DownloadStorageFileResult,
  FIREBASE_AUTH_PASSWORD_MAX_LENGTH,
  FIREBASE_AUTH_PASSWORD_MIN_LENGTH,
  type FirebaseFunctionTypeConfigMap,
  type InferredTargetModelParams,
  inferredTargetModelParamsType,
  type ModelFirebaseCrudFunction,
  type ModelFirebaseCrudFunctionConfigMap,
  type ModelFirebaseFunctionMap,
  type ModelFirebaseReadFunction,
  callModelFirebaseFunctionMapFactory
} from '@dereekb/firebase';
import { type Type } from 'arktype';
import { type Maybe, type Milliseconds, type PasswordString } from '@dereekb/util';
import { ARKTYPE_DATE_DTO_TYPE, clearable } from '@dereekb/model';
import { type ProfileTypes } from './profile';

export const PROFILE_BIO_MAX_LENGTH = 200;
export const PROFILE_USERNAME_MAX_LENGTH = 30;

/**
 * Params for creating a test notification on the current user's profile.
 *
 * Used by the demo to exercise the notification pipeline end-to-end without
 * triggering a real notification trigger.
 */
export interface ProfileCreateTestNotificationParams extends InferredTargetModelParams {
  /**
   * When true, the notification is created in the database but not enqueued
   * for sending. Useful for inspecting the persisted record without consuming
   * a delivery slot.
   */
  readonly skipSend?: Maybe<boolean>;
  /**
   * When true, the notification is sent immediately via the expedite service
   * rather than waiting for the regular send window.
   */
  readonly expediteSend?: Maybe<boolean>;
}

export const profileCreateTestNotificationParamsType = inferredTargetModelParamsType.merge({
  'skipSend?': clearable('boolean'),
  'expediteSend?': clearable('boolean')
}) as Type<ProfileCreateTestNotificationParams>;

/**
 * Params for adding a test event to the current user's profile calendar.
 *
 * The worked example of the caller-owned Calendar write: the Calendar's only callable is `rotateIcs`, and
 * there is deliberately no Calendar EVENT api, so the profile's own action loads `cal/pr_<uid>` inside its
 * own transaction and merges the library's templates.
 */
export interface ProfileCreateTestCalendarEventParams extends InferredTargetModelParams {
  /**
   * Display name of the event. Defaults to a generated name.
   */
  readonly name?: Maybe<string>;
  /**
   * Instant the event starts at. Defaults to now.
   */
  readonly startsAt?: Maybe<Date>;
  /**
   * Duration of the event in minutes. Defaults to 60.
   */
  readonly durationMinutes?: Maybe<number>;
  /**
   * When set, the event recurs on this rule instead of being a one-off. I.E. "RRULE:FREQ=WEEKLY;BYDAY=MO".
   */
  readonly recurrenceRule?: Maybe<string>;
}

export const profileCreateTestCalendarEventParamsType = inferredTargetModelParamsType.merge({
  'name?': clearable('string'),
  'startsAt?': clearable(ARKTYPE_DATE_DTO_TYPE),
  'durationMinutes?': clearable('number'),
  'recurrenceRule?': clearable('string')
}) as Type<ProfileCreateTestCalendarEventParams>;

/**
 * Params for starting the demo ping NotificationTaskBot on the current user's profile.
 *
 * Ensures the `demo_ping` entry on `ntb/pr_<uid>`, owned by the profile (`pr/<uid>`), so the user can turn it off from
 * their notification settings. Idempotent: an existing entry is left as-is.
 */
export interface ProfileCreateTestNotificationTaskBotParams extends InferredTargetModelParams {
  /**
   * Interval between pings, in milliseconds. Defaults to one minute. Only used when the entry is created.
   */
  readonly interval?: Maybe<Milliseconds>;
  /**
   * Pauses the entry after this many pings. Defaults to 3. Only used when the entry is created.
   */
  readonly pauseAfter?: Maybe<number>;
}

export const profileCreateTestNotificationTaskBotParamsType = inferredTargetModelParamsType.merge({
  'interval?': clearable('number >= 0'),
  'pauseAfter?': clearable('number >= 0')
}) as Type<ProfileCreateTestNotificationTaskBotParams>;

/**
 * Params for changing the current user's profile username.
 *
 * Usernames are normalized to lowercase server-side and must be unique across
 * all profiles.
 */
export interface SetProfileUsernameParams extends InferredTargetModelParams {
  /**
   * Desired username. 1-30 characters; case-insensitive and unique. The server
   * lowercases the value before persisting and rejects collisions with the
   * `usernameAlreadyTaken` error.
   */
  readonly username: string;
}

export const setProfileUsernameParamsType = inferredTargetModelParamsType.merge({
  username: `string > 0 & string <= ${PROFILE_USERNAME_MAX_LENGTH}`
}) as Type<SetProfileUsernameParams>;

/**
 * Params for updating the editable fields on the current user's profile.
 *
 * Only fields explicitly provided are updated (merge-set). Pass `null` to
 * clear an optional field.
 */
export interface UpdateProfileParams extends InferredTargetModelParams {
  /**
   * Free-form profile bio, capped at 200 characters. Pass `null` to clear.
   */
  readonly bio?: Maybe<string>;
}

export const updateProfileParamsType = inferredTargetModelParamsType.merge({
  'bio?': clearable(`string > 0 & string <= ${PROFILE_BIO_MAX_LENGTH}`)
}) as Type<UpdateProfileParams>;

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
 * Params for initiating or completing a password reset for the current user's profile.
 *
 * Set `requestReset: true` to initiate a new password reset (generates a temporary code and sends an email).
 * Provide `oobCode` and `newPassword` to complete the reset by verifying the code and setting the new password.
 */
export interface ResetProfilePasswordParams extends InferredTargetModelParams {
  /**
   * When true, initiates a new password reset and sends the reset email.
   */
  readonly requestReset?: Maybe<boolean>;
  /**
   * Email address identifying the target user for a logged-out forgot-password request.
   * Only consulted when the caller has no authenticated user context; an authenticated
   * caller's `auth.uid` always takes precedence.
   */
  readonly email?: Maybe<string>;
  /**
   * The full oob token from the recovery email — includes the embedded uid; do not split or mutate.
   * The server decodes the token to resolve the target user, so this single value is sufficient
   * even for a logged-out forgot-password flow.
   */
  readonly oobCode?: Maybe<string>;
  /**
   * The new password to set. Required to complete the reset.
   */
  readonly newPassword?: Maybe<string>;
}

export const resetProfilePasswordParamsType = inferredTargetModelParamsType.merge({
  'requestReset?': clearable('boolean'),
  'email?': clearable('string'),
  'oobCode?': clearable('string'),
  'newPassword?': clearable('string')
}) as Type<ResetProfilePasswordParams>;

/**
 * Params for downloading a profile's archive. The `key` is optional: the caller's own profile is used when it is omitted.
 */
export interface DownloadProfileArchiveParams extends Omit<DownloadStorageFileParams, 'key'>, InferredTargetModelParams {}

export const downloadProfileArchiveParamsType = inferredTargetModelParamsType.merge(downloadStorageFileParamsType.omit('key')) as Type<DownloadProfileArchiveParams>;

export type DownloadProfileArchiveResult = DownloadStorageFileResult;

/**
 * This is our FirebaseFunctionTypeMap for Profile. It defines all the standalone functions that are available.
 */
export type ProfileFunctionTypeMap = {};

export const profileFunctionTypeConfigMap: FirebaseFunctionTypeConfigMap<ProfileFunctionTypeMap> = {};

export type ProfileModelCrudFunctionsConfig = {
  profile: {
    read: {
      /**
       * Generates and returns a signed URL for downloading a ZIP archive of
       * the current user's profile data. The archive is generated on demand
       * and the URL expires after a short window.
       */
      downloadArchive: [DownloadProfileArchiveParams, DownloadProfileArchiveResult];
    };
    update: {
      /**
       * Updates editable fields on the current user's profile (currently `bio`).
       *
       * Performs a merge-set so only the provided fields are overwritten.
       * Pass `null` for an optional field to clear it.
       */
      _: UpdateProfileParams;
      /**
       * Sets the current user's profile username.
       *
       * Normalizes to lowercase, checks for conflicts with existing profiles,
       * and updates the private data's `usernameSetAt` timestamp when the
       * value actually changed. Throws `usernameAlreadyTaken` when the
       * requested username belongs to another profile.
       */
      username: SetProfileUsernameParams;
      /**
       * Marks onboarding complete for the current user.
       *
       * Initializes the profile document if it does not exist, then grants the
       * `onboarded` and `tos-signed` auth roles. Returns `true` on success.
       *
       * An account created for the user must send `newPassword`, which replaces its
       * temporary password. Anyone else must not send one.
       */
      onboard: [FinishOnboardingProfileParams, boolean];
      /**
       * Creates a test notification on the current user's profile to exercise
       * the notification pipeline.
       *
       * Caps the number of test notifications per profile at 6 (throws when
       * exceeded). Honors `skipSend` to persist without enqueuing, and
       * `expediteSend` to dispatch immediately via the expedite service.
       */
      createTestNotification: ProfileCreateTestNotificationParams;
      /**
       * Adds a test event to the current user's profile calendar, creating the
       * calendar (`cal/pr_<uid>`) on the first call.
       *
       * Every write flags the calendar for sync, so the hourly sweep republishes
       * its ".ics" without any further action from the caller.
       */
      createTestCalendarEvent: ProfileCreateTestCalendarEventParams;
      /**
       * Starts the demo ping NotificationTaskBot on the current user's profile
       * (`ntb/pr_<uid>`), owned by the profile so the user can opt out of it.
       *
       * Idempotent: an existing ping entry is left as-is.
       */
      createTestNotificationTaskBot: ProfileCreateTestNotificationTaskBotParams;
      /**
       * Initiates or completes a password reset for the current user.
       *
       * Set `requestReset: true` to start a new reset (generates a temporary
       * code and sends an email). Provide `oobCode` + `newPassword` to
       * complete the reset by verifying the code and setting the new password.
       */
      resetPassword: ResetProfilePasswordParams;
    };
    /**
     * Deletes the current user's profile and associated private data.
     *
     * Currently aliased to `UpdateProfileParams` for the params shape — only
     * the inferred target key is consumed.
     */
    delete: UpdateProfileParams;
  };
  profilePrivate: null;
};

export const profileModelCrudFunctionsConfig: ModelFirebaseCrudFunctionConfigMap<ProfileModelCrudFunctionsConfig, ProfileTypes> = {
  profile: [
    'read:downloadArchive',
    'update:_,username,onboard,createTestNotification,createTestCalendarEvent,createTestNotificationTaskBot,resetPassword' as any, // use "any" once typescript complains about combinations
    'delete'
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
    readProfile: {
      downloadArchive: ModelFirebaseReadFunction<DownloadProfileArchiveParams, DownloadProfileArchiveResult>;
    };
    updateProfile: {
      // full names
      updateProfile: ModelFirebaseCrudFunction<UpdateProfileParams>;
      updateProfileUsername: ModelFirebaseCrudFunction<SetProfileUsernameParams>;
      updateProfileOnboard: ModelFirebaseCrudFunction<FinishOnboardingProfileParams, boolean>;
      createTestNotification: ModelFirebaseCrudFunction<ProfileCreateTestNotificationParams>;
      createTestCalendarEvent: ModelFirebaseCrudFunction<ProfileCreateTestCalendarEventParams>;
      createTestNotificationTaskBot: ModelFirebaseCrudFunction<ProfileCreateTestNotificationTaskBotParams>;
      updateProfileResetPassword: ModelFirebaseCrudFunction<ResetProfilePasswordParams>;
      // short names
      update: ModelFirebaseCrudFunction<UpdateProfileParams>;
      username: ModelFirebaseCrudFunction<SetProfileUsernameParams>;
      onboard: ModelFirebaseCrudFunction<FinishOnboardingProfileParams, boolean>;
      resetPassword: ModelFirebaseCrudFunction<ResetProfilePasswordParams>;
    };
    deleteProfile: ModelFirebaseCrudFunction<UpdateProfileParams>;
  };
}
