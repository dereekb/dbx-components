import { FIREBASE_SERVER_AUTH_CLAIMS_SETUP_PASSWORD_KEY, onCallUpdateModelParams } from '@dereekb/firebase';
import { FIREBASE_SERVER_VALIDATION_ERROR_CODE, firebaseServerErrorInfoServerErrorCodePair } from '@dereekb/firebase-server';
import { createTestFunctionContextOptions, describeCallableRequestTest } from '@dereekb/firebase-server/test';
import { AUTH_ONBOARDED_ROLE, type Maybe } from '@dereekb/util';
import { captureRejection } from '@dereekb/util/test';
import { type FinishOnboardingProfileParams, profileIdentity } from 'FIREBASE_COMPONENTS_NAME';
import { APP_CODE_PREFIXApiFirebaseServerAuthUserContext, PROFILE_ONBOARD_NEW_PASSWORD_NOT_ALLOWED_ERROR_CODE, PROFILE_ONBOARD_NEW_PASSWORD_REQUIRED_ERROR_CODE } from '../../common';
import { APP_CODE_PREFIX_CAMELApiFunctionContextFactory, APP_CODE_PREFIX_CAMELAuthorizedUserContextFactory } from '../../../test/fixture';
import { APP_CODE_PREFIX_CAMELCallModel } from '../model/crud.functions';

const APP_CODE_PREFIX_CAMELNotOnboardedUserContext = APP_CODE_PREFIX_CAMELAuthorizedUserContextFactory({ onboarded: false });

APP_CODE_PREFIX_CAMELApiFunctionContextFactory((f) => {
  describe('Profile', () => {
    // An account created for someone holds the temporary password both as its password and as a claim, and has to replace it
    // here. Someone who signed themselves up holds neither, so they onboard without one.
    describeCallableRequestTest('onboard', { f, fns: { APP_CODE_PREFIX_CAMELCallModel } }, ({ APP_CODE_PREFIX_CAMELCallModelWrappedFn }) => {
      APP_CODE_PREFIX_CAMELNotOnboardedUserContext({ f, addContactInfo: true }, (u) => {
        const newPassword = 'theirOwnPassword1!';

        const makeOnboardParams = (data: FinishOnboardingProfileParams) => onCallUpdateModelParams(profileIdentity, data, 'onboard');
        const onboard = (data: FinishOnboardingProfileParams) => u.callWrappedFunction(APP_CODE_PREFIX_CAMELCallModelWrappedFn, makeOnboardParams(data));
        const errorCode = (error: unknown) => firebaseServerErrorInfoServerErrorCodePair(error)[0];

        // a new context each time, because a context caches the record it loaded
        const loadPasswordHash = async () => (await f.authService.userContext(u.uid).loadRecord()).passwordHash;
        const isOnboarded = async () => (await f.authService.userContext(u.uid).loadRoles()).has(AUTH_ONBOARDED_ROLE);
        const loadSetupDetails = () => f.authService.newUser().loadSetupDetails(u.uid);

        describe('account created for the user', () => {
          const setupPassword = '123456';
          let setupPasswordHash: Maybe<string>;

          beforeEach(async () => {
            // what initializeNewUser() leaves behind: the code is both the password and a claim
            await f.authService.userContext(u.uid).setPassword(setupPassword);
            await f.authService.newUser().addNewUserSetupClaims(u.uid, setupPassword);
            setupPasswordHash = await loadPasswordHash();
            expect(setupPasswordHash).toBeDefined();
          });

          afterEach(() => {
            vi.restoreAllMocks();
          });

          it('should replace the temporary password, grant the roles and clear the setup claims', async () => {
            expect(await isOnboarded()).toBe(false);
            expect(await onboard({ newPassword })).toBe(true);

            expect(await loadPasswordHash()).not.toBe(setupPasswordHash);
            expect(await isOnboarded()).toBe(true);
            expect(await loadSetupDetails()).toBeUndefined();
            expect(await u.instance.loadUserProfile().accessor.exists()).toBe(true);
          });

          it('should refuse to finish without a new password and change nothing', async () => {
            const error = await captureRejection(() => onboard({}));

            expect(errorCode(error)).toBe(PROFILE_ONBOARD_NEW_PASSWORD_REQUIRED_ERROR_CODE);
            expect(await loadPasswordHash()).toBe(setupPasswordHash);
            expect(await loadSetupDetails()).toBeDefined();
            expect(await isOnboarded()).toBe(false);
          });

          it('should refuse the temporary password as the new password', async () => {
            const error = await captureRejection(() => onboard({ newPassword: setupPassword }));

            expect(errorCode(error)).toBe(PROFILE_ONBOARD_NEW_PASSWORD_REQUIRED_ERROR_CODE);
            expect(await loadSetupDetails()).toBeDefined();
            expect(await isOnboarded()).toBe(false);
          });

          it('should reject a new password that is too short', async () => {
            const error = await captureRejection(() => onboard({ newPassword: 'abcde' }));

            expect(errorCode(error)).toBe(FIREBASE_SERVER_VALIDATION_ERROR_CODE);
            expect(await loadPasswordHash()).toBe(setupPasswordHash);
            expect(await loadSetupDetails()).toBeDefined();
          });

          it('should leave the setup pending when a later step fails, so the user can submit again', async () => {
            vi.spyOn(APP_CODE_PREFIXApiFirebaseServerAuthUserContext.prototype, 'addRoles').mockRejectedValueOnce(new Error('test failure'));

            await captureRejection(() => onboard({ newPassword }));
            expect(await loadSetupDetails()).toBeDefined();
            expect(await isOnboarded()).toBe(false);

            expect(await onboard({ newPassword })).toBe(true);
            expect(await loadSetupDetails()).toBeUndefined();
            expect(await isOnboarded()).toBe(true);
          });

          it('should refuse another password sent with a token from before onboarding', async () => {
            // this token still carries the setup claim after onboarding clears it from the account
            const oldContext = await createTestFunctionContextOptions(f.authService.auth, await u.loadUserRecord());
            expect(oldContext.auth?.token[FIREBASE_SERVER_AUTH_CLAIMS_SETUP_PASSWORD_KEY]).toBe(setupPassword);

            await onboard({ newPassword });
            const passwordHash = await loadPasswordHash();

            const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(APP_CODE_PREFIX_CAMELCallModelWrappedFn, makeOnboardParams({ newPassword: 'anotherPassword1!' }), oldContext));

            expect(errorCode(error)).toBe(PROFILE_ONBOARD_NEW_PASSWORD_NOT_ALLOWED_ERROR_CODE);
            expect(await loadPasswordHash()).toBe(passwordHash);
          });
        });

        describe('user who signed themselves up', () => {
          let passwordHashBefore: Maybe<string>;

          beforeEach(async () => {
            await f.authService.userContext(u.uid).setPassword('signUpPassword1!');
            passwordHashBefore = await loadPasswordHash();
            expect(passwordHashBefore).toBeDefined();
          });

          it('should onboard without a password and leave theirs untouched', async () => {
            expect(await onboard({})).toBe(true);

            expect(await isOnboarded()).toBe(true);
            expect(await loadPasswordHash()).toBe(passwordHashBefore);
          });

          it('should refuse a new password and change nothing', async () => {
            const error = await captureRejection(() => onboard({ newPassword }));

            expect(errorCode(error)).toBe(PROFILE_ONBOARD_NEW_PASSWORD_NOT_ALLOWED_ERROR_CODE);
            expect(await loadPasswordHash()).toBe(passwordHashBefore);
            expect(await isOnboarded()).toBe(false);
          });
        });
      });
    });
  });
});
