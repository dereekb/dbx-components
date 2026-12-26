import { DBX_FIREBASE_SERVER_PASSWORD_RESET_INVALID_CODE_ERROR_CODE, FIREBASE_SERVER_AUTH_CLAIMS_RESET_EXPIRES_AT_KEY, FIREBASE_SERVER_AUTH_CLAIMS_RESET_PASSWORD_KEY, FIREBASE_SERVER_AUTH_CLAIMS_SETUP_PASSWORD_KEY, onCallUpdateModelParams } from '@dereekb/firebase';
import { assertSnapshotData, encodeFirebaseServerUserPasswordResetOobCode, FIREBASE_SERVER_VALIDATION_ERROR_CODE, firebaseServerErrorInfoServerErrorCodePair, readFirebaseServerValidationErrorSummary, type FirebaseServerUserPasswordResetOobCode } from '@dereekb/firebase-server';
import { createTestFunctionContextOptions, describeCallableRequestTest } from '@dereekb/firebase-server/test';
import { AUTH_ONBOARDED_ROLE, type Maybe } from '@dereekb/util';
import { captureRejection } from '@dereekb/util/test';
import { addHours } from 'date-fns';
import { HttpsError } from 'firebase-functions/https';
import { DEMO_PROFILE_CALENDAR_TYPE, demoProfileCalendarId, type FinishOnboardingProfileParams, type ProfileCreateTestCalendarEventParams, profileIdentity, type ResetProfilePasswordParams } from 'demo-firebase';
import { DemoApiFirebaseServerAuthUserContext, PROFILE_ONBOARD_NEW_PASSWORD_NOT_ALLOWED_ERROR_CODE, PROFILE_ONBOARD_NEW_PASSWORD_REQUIRED_ERROR_CODE } from '../../common';
import { demoCallModel } from '../model/crud.functions';
import { demoApiFunctionContextFactory, demoAuthorizedUserAdminContext, demoAuthorizedUserContext, demoAuthorizedUserContextFactory, demoCalendarContext, demoProfileContext } from '../../../test/fixture';

const demoNotOnboardedUserContext = demoAuthorizedUserContextFactory({ onboarded: false });

function expectInvalidCodeError(error: unknown): void {
  expect(error).toBeInstanceOf(HttpsError);
  // Errors crossing the callable boundary are surfaced as HttpsError; the original
  // FirebaseServerAuthPasswordResetInvalidCodeError is mapped to the opaque
  // PASSWORD_RESET_INVALID_CODE server-error code by catchAndThrowPasswordResetServerErrors.
  const details = (error as HttpsError).details as { code?: string } | undefined;
  expect(details?.code).toBe(DBX_FIREBASE_SERVER_PASSWORD_RESET_INVALID_CODE_ERROR_CODE);
}

function makeResetParams(data: ResetProfilePasswordParams) {
  return onCallUpdateModelParams(profileIdentity, data, 'resetPassword');
}

demoApiFunctionContextFactory((f) => {
  describe('Profile', () => {
    // Route through the real callModel dispatch (`demoCallModel`) so we exercise the wire-level
    // path, including the auth gate. The refactor that embedded the uid in the oob token means
    // the `complete` branch must accept a logged-out caller — these tests prove that by invoking
    // `callWrappedFunctionWithoutUserContext`. The `begin` branch supports both authenticated and
    // anonymous (email-based) callers.
    describeCallableRequestTest('passwordReset', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
      demoAuthorizedUserAdminContext({ f, addContactInfo: true }, (u) => {
        // Reconstruct the oob token that the user would have received in email by reading the
        // stored claims back out of the user record (the demo Mailgun pipeline injects the same
        // encoded value via `details.oobCode`).
        async function loadCurrentOobCode(): Promise<FirebaseServerUserPasswordResetOobCode> {
          const claims = await f.authService.userContext(u.uid).loadResetPasswordClaims();

          if (!claims?.resetPassword) {
            throw new Error('expected a stored reset code on the user; was beginPasswordReset called?');
          }

          return encodeFirebaseServerUserPasswordResetOobCode(u.uid, claims.resetPassword);
        }

        async function beginAndLoadOobCode(): Promise<FirebaseServerUserPasswordResetOobCode> {
          await u.callWrappedFunction(demoCallModelWrappedFn, makeResetParams({ requestReset: true }));
          return loadCurrentOobCode();
        }

        it('should reject params that do not match the declared inputType before the reset begins', async () => {
          const error = await captureRejection(() => u.callWrappedFunction(demoCallModelWrappedFn, makeResetParams({ requestReset: 'yes' } as unknown as ResetProfilePasswordParams)));

          expect(error).toBeInstanceOf(HttpsError);
          expect(((error as HttpsError).details as { code?: string } | undefined)?.code).toBe(FIREBASE_SERVER_VALIDATION_ERROR_CODE);
          expect(readFirebaseServerValidationErrorSummary(error)).toContain('requestReset');
          expect(await f.authService.userContext(u.uid).loadResetPasswordClaims()).toBeUndefined();
        });

        it('should begin a password reset (authenticated) and complete it (unauthenticated) with the generated code', async () => {
          // user context is intentionally re-created after each mutation because
          // AbstractFirebaseServerAuthUserContext.loadRecord() caches the user record per instance.
          expect(await f.authService.userContext(u.uid).loadResetPasswordClaims()).toBeUndefined();

          // Seed a real password so we can prove the begin step does NOT overwrite it.
          await f.authService.userContext(u.uid).setPassword('existingPassword1!');
          const passwordHashBeforeBegin = (await f.authService.userContext(u.uid).loadRecord()).passwordHash;
          expect(passwordHashBeforeBegin).toBeDefined();

          await u.callWrappedFunction(demoCallModelWrappedFn, makeResetParams({ requestReset: true }));

          const claimsAfterBegin = await f.authService.userContext(u.uid).loadResetPasswordClaims();
          expect(claimsAfterBegin?.resetPassword).toBeDefined();
          expect(claimsAfterBegin?.resetExpiresAt).toBeDefined();

          const recordAfterBegin = await f.authService.userContext(u.uid).loadRecord();
          // begin must leave the user's actual Firebase Auth password untouched — they
          // should still be able to sign in with their existing credential during the
          // reset window.
          expect(recordAfterBegin.passwordHash).toBe(passwordHashBeforeBegin);

          const oobCode = encodeFirebaseServerUserPasswordResetOobCode(u.uid, claimsAfterBegin!.resetPassword);
          const newPassword = 'newSecurePassword123!';

          // The completion call comes from a logged-out caller (clicking the email link). Routing
          // through callWrappedFunctionWithoutUserContext proves the handler does not depend on auth.
          await u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode, newPassword }));

          const contextAfterComplete = f.authService.userContext(u.uid);
          const recordAfterComplete = await contextAfterComplete.loadRecord();
          expect(recordAfterComplete.passwordHash).toBeDefined();
          expect(recordAfterComplete.passwordHash).not.toBe(passwordHashBeforeBegin);
          expect(await contextAfterComplete.loadResetPasswordClaims()).toBeUndefined();
        });

        it('should begin a password reset for a logged-out caller using the email field', async () => {
          expect(await f.authService.userContext(u.uid).loadResetPasswordClaims()).toBeUndefined();

          const { email } = await u.loadUserEmailAndPhone();
          await u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ requestReset: true, email }));

          const claimsAfterBegin = await f.authService.userContext(u.uid).loadResetPasswordClaims();
          expect(claimsAfterBegin?.resetPassword).toBeDefined();
          expect(claimsAfterBegin?.resetExpiresAt).toBeDefined();
        });

        it('should silently succeed when requesting a reset for an unregistered email (no enumeration oracle)', async () => {
          // Anonymous forgot-password caller submits an email that does not belong to any user.
          // The call must resolve without throwing so the wire response is identical to the
          // success case — otherwise an attacker can probe which emails are registered.
          const unknownEmail = `nobody-${Date.now()}@example.invalid`;

          await expect(u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ requestReset: true, email: unknownEmail }))).resolves.toBeUndefined();

          // And of course no claims were written to the original user (sanity).
          expect(await f.authService.userContext(u.uid).loadResetPasswordClaims()).toBeUndefined();
        });

        it('should reject completion with an invalid code without consuming the reset claims', async () => {
          await beginAndLoadOobCode();
          const passwordHashBefore = (await f.authService.userContext(u.uid).loadRecord()).passwordHash;

          const wrongOobCode = encodeFirebaseServerUserPasswordResetOobCode(u.uid, '000000');
          const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode: wrongOobCode, newPassword: 'wontMatter1!' })));
          expectInvalidCodeError(error);

          const userContextAfter = f.authService.userContext(u.uid);
          expect(await userContextAfter.loadResetPasswordClaims()).toBeDefined(); // claims still present
          expect((await userContextAfter.loadRecord()).passwordHash).toBe(passwordHashBefore); // password unchanged
        });

        it('should reject completion when no active reset exists with the same opaque error', async () => {
          expect(await f.authService.userContext(u.uid).loadResetPasswordClaims()).toBeUndefined();
          const passwordHashBefore = (await f.authService.userContext(u.uid).loadRecord()).passwordHash;

          const wrongOobCode = encodeFirebaseServerUserPasswordResetOobCode(u.uid, '123456');
          const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode: wrongOobCode, newPassword: 'wontMatter1!' })));
          expectInvalidCodeError(error);

          // Sanity: the user's password hash must not change when there is no active reset in flight.
          expect((await f.authService.userContext(u.uid).loadRecord()).passwordHash).toBe(passwordHashBefore);
        });

        it('should rotate the code when beginPasswordReset is called a second time', async () => {
          const firstOobCode = await beginAndLoadOobCode();
          const secondOobCode = await beginAndLoadOobCode();

          expect(secondOobCode).toBeDefined();
          expect(secondOobCode).not.toBe(firstOobCode);
        });

        it('should reject re-use of a code after a successful complete', async () => {
          const oobCode = await beginAndLoadOobCode();
          await u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode, newPassword: 'firstPassword1!' }));

          expect(await f.authService.userContext(u.uid).loadResetPasswordClaims()).toBeUndefined();

          const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode, newPassword: 'shouldNotApply1!' })));
          expectInvalidCodeError(error);
        });

        it('should reject a code whose resetExpiresAt has already passed', async () => {
          const oobCode = await beginAndLoadOobCode();

          // Backdate the expiry to one minute ago.
          await f.authService.userContext(u.uid).updateClaims({
            [FIREBASE_SERVER_AUTH_CLAIMS_RESET_EXPIRES_AT_KEY]: new Date(Date.now() - 60_000).toISOString()
          });

          const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode, newPassword: 'tooLate1!' })));
          expectInvalidCodeError(error);

          // Claims are still present (we do not auto-clear on expiry — user must re-initiate).
          expect(await f.authService.userContext(u.uid).loadResetPasswordClaims()).toBeDefined();
        });

        it('should accept at least one of two concurrent completions and any rejection returns the opaque error', async () => {
          const oobCode = await beginAndLoadOobCode();

          const results = await Promise.allSettled([u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode, newPassword: 'concurrentA1!' })), u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode, newPassword: 'concurrentB1!' }))]);

          const fulfilled = results.filter((r) => r.status === 'fulfilled');
          const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

          // Document the observed behavior: today both can succeed because the compare-and-clear
          // step is not atomic across concurrent calls. Tighten this assertion once single-use
          // is enforced atomically. For now, lock in that at least one succeeds and any rejection
          // carries the opaque "invalid code" error.
          expect(fulfilled.length).toBeGreaterThanOrEqual(1);
          for (const r of rejected) {
            expectInvalidCodeError(r.reason);
          }

          // Reset claims have been cleared after a successful complete.
          const claims = await f.authService.userContext(u.uid).loadClaims();
          expect(claims[FIREBASE_SERVER_AUTH_CLAIMS_RESET_PASSWORD_KEY]).toBeUndefined();
        });

        it('should reject a malformed oob token', async () => {
          await beginAndLoadOobCode();
          const passwordHashBefore = (await f.authService.userContext(u.uid).loadRecord()).passwordHash;

          const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode: 'no-dash-no-uid', newPassword: 'wontMatter1!' })));
          expectInvalidCodeError(error);

          // A malformed token must never reach setPassword.
          expect((await f.authService.userContext(u.uid).loadRecord()).passwordHash).toBe(passwordHashBefore);
        });

        it('should reject an oob token whose embedded uid does not match the stored claims', async () => {
          await u.callWrappedFunction(demoCallModelWrappedFn, makeResetParams({ requestReset: true }));
          const refreshedCode = (await f.authService.userContext(u.uid).loadResetPasswordClaims())!.resetPassword;
          const passwordHashBefore = (await f.authService.userContext(u.uid).loadRecord()).passwordHash;

          // Forge a token: real code, but a uid that owns no reset.
          const wrongUidToken = encodeFirebaseServerUserPasswordResetOobCode('some-other-uid', refreshedCode);
          const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeResetParams({ oobCode: wrongUidToken, newPassword: 'wontMatter1!' })));
          expectInvalidCodeError(error);

          // The legitimate user's password must not have been touched by an attacker forging
          // a token with a different uid.
          expect((await f.authService.userContext(u.uid).loadRecord()).passwordHash).toBe(passwordHashBefore);
        });
      });
    });

    // An account created for someone holds the temporary password both as its password and as a claim, and has to replace it
    // here. Someone who signed themselves up holds neither, so they onboard without one.
    describeCallableRequestTest('onboard', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
      demoNotOnboardedUserContext({ f, addContactInfo: true }, (u) => {
        const newPassword = 'theirOwnPassword1!';

        const makeOnboardParams = (data: FinishOnboardingProfileParams) => onCallUpdateModelParams(profileIdentity, data, 'onboard');
        const onboard = (data: FinishOnboardingProfileParams) => u.callWrappedFunction(demoCallModelWrappedFn, makeOnboardParams(data));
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
            vi.spyOn(DemoApiFirebaseServerAuthUserContext.prototype, 'addRoles').mockRejectedValueOnce(new Error('test failure'));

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

            const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeOnboardParams({ newPassword: 'anotherPassword1!' }), oldContext));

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

    // The Calendar has no event api of its own, so this callable is the only client path that writes one.
    describeCallableRequestTest('createTestCalendarEvent', { f, fns: { demoCallModel } }, ({ demoCallModelWrappedFn }) => {
      const makeCreateEventParams = (data: ProfileCreateTestCalendarEventParams) => onCallUpdateModelParams(profileIdentity, data, 'createTestCalendarEvent');

      demoAuthorizedUserContext({ f }, (u) => {
        demoProfileContext({ f, u }, (p) => {
          demoCalendarContext({ f, profile: p }, (cal) => {
            it('should create the calendar of the profile on the first call, flagged for sync', async () => {
              expect(await cal.document.accessor.exists()).toBe(false);

              await u.callWrappedFunction(demoCallModelWrappedFn, makeCreateEventParams({ name: 'First' }));

              expect(cal.document.id).toBe(`pr_${u.uid}`);

              const calendar = await assertSnapshotData(cal.document);
              expect(calendar.t).toBe(DEMO_PROFILE_CALENDAR_TYPE);
              expect(calendar.o).toBe(`pr/${u.uid}`);
              expect(calendar.e.map((x) => x.n)).toEqual(['First']);
              expect(calendar.s).toBe(true);
            });

            it('should append to the existing calendar and flag it for sync again', async () => {
              // explicit starts: events are kept in start order, and starts are stored to the second, so two
              // events defaulting to "now" within the same second have no guaranteed order
              const startsAt = new Date();

              await u.callWrappedFunction(demoCallModelWrappedFn, makeCreateEventParams({ name: 'First', startsAt }));
              // what a sweep leaves behind, so the flag asserted below can only come from the second call
              await cal.document.update({ s: false });

              await u.callWrappedFunction(demoCallModelWrappedFn, makeCreateEventParams({ name: 'Second', startsAt: addHours(startsAt, 1) }));

              const calendar = await assertSnapshotData(cal.document);
              expect(calendar.e.map((x) => x.n)).toEqual(['First', 'Second']);
              expect(calendar.s).toBe(true);
            });

            it('should reject an unauthenticated caller', async () => {
              const error = await captureRejection(() => u.callWrappedFunctionWithoutUserContext(demoCallModelWrappedFn, makeCreateEventParams({ name: 'Anonymous' })));

              expect(error).toBeInstanceOf(HttpsError);
              expect(await cal.document.accessor.exists()).toBe(false);
            });

            demoAuthorizedUserContext({ f }, (u2) => {
              demoProfileContext({ f, u: u2 }, () => {
                // the profile comes from the caller's own uid and never from the key, which is the whole
                // authorization: naming another profile must not reach that profile's calendar
                it("should write only the caller's own calendar when given the key of another profile", async () => {
                  await u2.callWrappedFunction(demoCallModelWrappedFn, makeCreateEventParams({ key: p.document.key, name: 'Not Yours' }));

                  expect(await cal.document.accessor.exists()).toBe(false);

                  const callerCalendar = await assertSnapshotData(f.demoFirestoreCollections.calendarCollection.documentAccessor().loadDocumentForId(demoProfileCalendarId(u2.uid)));
                  expect(callerCalendar.o).toBe(`pr/${u2.uid}`);
                });
              });
            });
          });
        });
      });
    });
  });
});
