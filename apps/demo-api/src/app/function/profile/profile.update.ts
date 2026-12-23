import {
  type FinishOnboardingProfileParams,
  type ProfileCreateTestCalendarEventParams,
  type ProfileCreateTestNotificationTaskBotParams,
  type ProfileCreateTestNotificationParams,
  type ProfileDocument,
  type ResetProfilePasswordParams,
  type SetProfileUsernameParams,
  type UpdateProfileParams,
  finishOnboardingProfileParamsType,
  profileCreateTestCalendarEventParamsType,
  profileCreateTestNotificationTaskBotParamsType,
  profileCreateTestNotificationParamsType,
  profileIdentity,
  resetProfilePasswordParamsType,
  setProfileUsernameParamsType,
  updateProfileParamsType
} from 'demo-firebase';
import { type DemoUpdateModelFunction } from '../function.context';
import { profileForUserRequest } from './profile.util';
import { profileOnboardNewPasswordNotAllowedError, profileOnboardNewPasswordRequiredError, userHasNoProfileError } from '../../common';
import { AUTH_ONBOARDED_ROLE, AUTH_TOS_SIGNED_ROLE } from '@dereekb/util';
import { type FirebaseAuthError, FIREBASE_AUTH_USER_NOT_FOUND_ERROR, firestoreModelKey } from '@dereekb/firebase';
import { catchAndThrowPasswordResetServerErrors, type FirebaseServerUserPasswordResetOobCode, isAdminInRequest, withApiDetails } from '@dereekb/firebase-server';

export const profileUpdate: DemoUpdateModelFunction<UpdateProfileParams> = withApiDetails({
  inputType: updateProfileParamsType,
  fn: async (request) => {
    const { nest, auth: _auth, data } = request;
    const updateProfile = await nest.profileActions.updateProfile(data);
    const profileDocument: ProfileDocument = await profileForUserRequest(request);
    await updateProfile(profileDocument);
  }
});

export const profileUpdateUsername: DemoUpdateModelFunction<SetProfileUsernameParams> = withApiDetails({
  inputType: setProfileUsernameParamsType,
  fn: async (request) => {
    const { nest, auth, data } = request;
    const setProfileUsername = await nest.profileActions.setProfileUsername(data);
    const profileDocument: ProfileDocument = await profileForUserRequest(request);
    const exists = await profileDocument.accessor.exists();

    if (!exists) {
      throw userHasNoProfileError(auth.uid);
    }

    await setProfileUsername(profileDocument);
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
 */
export const profileUpdateOnboard: DemoUpdateModelFunction<FinishOnboardingProfileParams, boolean> = withApiDetails({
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

export const profileUpdateResetPassword: DemoUpdateModelFunction<ResetProfilePasswordParams> = withApiDetails({
  inputType: resetProfilePasswordParamsType,
  mcp: {
    // Destructive (overwrites a credential) and open-world: `requestReset` emails a code.
    openWorld: true
  },
  // The complete branch is meaningful only for a logged-out caller (the uid is encoded in the
  // oobCode), and the begin branch supports a logged-out forgot-password flow via `data.email`.
  // Both branches therefore opt out of the dispatch-level auth gate; per-branch checks below.
  optionalAuth: true,
  fn: async (request) => {
    const { nest, auth, data } = request;
    const passwordResetService = nest.authService.passwordReset();

    // Skip the admin check when the caller has no auth context — `isAdminInRequest` reads
    // `request.nest.authService.context(request)` which asserts auth and would throw NO_AUTH
    // for a logged-out forgot-password caller. Anonymous callers are never admins anyway.
    const isAdmin = auth?.uid ? isAdminInRequest(request) : false;

    await catchAndThrowPasswordResetServerErrors(async () => {
      if (data.requestReset) {
        // Prefer the authenticated uid; fall back to the wire-level email so a logged-out
        // forgot-password caller can identify the target user.
        try {
          await passwordResetService.beginPasswordReset({
            uid: auth?.uid,
            email: auth?.uid ? undefined : data.email,
            sendResetContent: true,
            sendResetThrowErrors: true
          });
        } catch (error: unknown) {
          // Treat "no account for this email" as a success on the wire so an anonymous caller
          // cannot use the forgot-password endpoint as an email-enumeration oracle. We only
          // absorb this for the email-based path; an authenticated caller hitting this error
          // is a genuine bug and should still surface.
          const isUserNotFound = (error as FirebaseAuthError | undefined)?.code === FIREBASE_AUTH_USER_NOT_FOUND_ERROR;

          if (!isUserNotFound || auth?.uid) {
            throw error;
          }
        }
      } else if (data.oobCode && data.newPassword) {
        // Wire-level `oobCode` arrives as a raw string; the embedded uid lets the service
        // resolve the user without an `auth.uid` argument (so a logged-out caller could submit it too).
        await passwordResetService.completePasswordReset({
          oobCode: data.oobCode as FirebaseServerUserPasswordResetOobCode,
          newPassword: data.newPassword
        });
      }
    }, isAdmin);
  }
});

export const profileUpdateCreateTestNotification: DemoUpdateModelFunction<ProfileCreateTestNotificationParams> = withApiDetails({
  inputType: profileCreateTestNotificationParamsType,
  mcp: {
    // Additive, but it exists to send the caller a real message, so it runs through demo_api_destructive.
    destructive: false,
    openWorld: true
  },
  fn: async (request) => {
    const { nest, auth, data } = request;
    const uid = auth.uid;

    const profileDocument = await nest.useModel('profile', {
      request,
      key: firestoreModelKey(profileIdentity, uid),
      roles: 'owner',
      use: (x) => x.document
    });

    const createTestNotification = await nest.profileActions.createTestNotification(data);
    await createTestNotification(profileDocument);
  }
});

export const profileUpdateCreateTestCalendarEvent: DemoUpdateModelFunction<ProfileCreateTestCalendarEventParams> = withApiDetails({
  inputType: profileCreateTestCalendarEventParamsType,
  mcp: {
    // Additive: adds a calendar event with a fresh id.
    destructive: false
  },
  fn: async (request) => {
    const { nest, auth, data } = request;
    const uid = auth.uid;

    const profileDocument = await nest.useModel('profile', {
      request,
      key: firestoreModelKey(profileIdentity, uid),
      roles: 'owner',
      use: (x) => x.document
    });

    const createTestCalendarEvent = await nest.profileActions.createTestCalendarEvent(data);
    await createTestCalendarEvent(profileDocument);
  }
});

export const profileUpdateCreateTestNotificationTaskBot: DemoUpdateModelFunction<ProfileCreateTestNotificationTaskBotParams> = withApiDetails({
  inputType: profileCreateTestNotificationTaskBotParamsType,
  mcp: {
    // Additive, but it starts recurring real pings, so it runs through demo_api_destructive.
    destructive: false,
    openWorld: true
  },
  fn: async (request) => {
    const { nest, auth, data } = request;
    const uid = auth.uid;

    const profileDocument = await nest.useModel('profile', {
      request,
      key: firestoreModelKey(profileIdentity, uid),
      roles: 'owner',
      use: (x) => x.document
    });

    const createTestNotificationTaskBot = await nest.profileActions.createTestNotificationTaskBot(data);
    await createTestNotificationTaskBot(profileDocument);
  }
});
