import { afterAll, afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { Logger, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getAppCheck } from 'firebase-admin/app-check';
import { type Maybe } from '@dereekb/util';
import { FIRESTORE_SESSION_OIDC_SCOPE } from '@dereekb/firebase';
import { type FirebaseServerEnvService } from '../../../env/env.service';
import { buildNestServerRootModule } from '../../app.module';
import { type FirebaseServerAuthData } from '../auth.context.server';
import { MISSING_ENDPOINT_OIDC_SCOPE_ERROR_CODE } from '../api.scope';
import { DBX_FIREBASE_SERVER_OIDC_SESSION_EXPIRES_AT_CLAIM } from '../api.session-expiry';
import {
  DEFAULT_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS,
  DEFAULT_FIRESTORE_SESSION_CALLER_EXPIRY_LEEWAY_MILLIS,
  MAX_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS,
  MIN_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS,
  type FirestoreSessionAdminPredicate,
  type SessionApiModuleConfig,
  firestoreSessionAppCheckTtlMillis
} from './session.api.config';
import { sessionApiModuleMetadata } from './session.api.module';
import { FIRESTORE_SESSION_CALLER_EXPIRING_ERROR_CODE, FIRESTORE_SESSION_FORBIDDEN_ERROR_CODE, FirestoreSessionApiService } from './session.api.service';

// MARK: Helpers
const TEST_UID = 'testuid';
const TEST_APP_ID = '1:1234567890:web:abcdef';

function authWithScope(scope: Maybe<string>, uid: string = TEST_UID): FirebaseServerAuthData {
  return { uid, token: scope == null ? {} : { scope } } as unknown as FirebaseServerAuthData;
}

/**
 * Builds an OIDC caller whose own grant expires `remainingMillis` from now, carried the way the bearer
 * middleware attaches it (`oidcValidatedToken`).
 */
function oidcAuthExpiringIn(remainingMillis: number): FirebaseServerAuthData {
  const expiresAt = Math.floor((Date.now() + remainingMillis) / 1000);
  return { uid: TEST_UID, token: { scope: FIRESTORE_SESSION_OIDC_SCOPE }, oidcValidatedToken: { scope: FIRESTORE_SESSION_OIDC_SCOPE, [DBX_FIREBASE_SERVER_OIDC_SESSION_EXPIRES_AT_CLAIM]: expiresAt } } as unknown as FirebaseServerAuthData;
}

const MINUTE_MILLIS = 60 * 1000;

interface MakeServiceInput {
  readonly config?: Maybe<SessionApiModuleConfig>;
  readonly adminPredicate?: Maybe<FirestoreSessionAdminPredicate>;
  readonly envService?: Maybe<Pick<FirebaseServerEnvService, 'isProduction'>>;
  /**
   * The `ttlMillis` the stubbed App Check `createToken()` reports back. Defaults to the Admin SDK default.
   */
  readonly appCheckResultTtlMillis?: number;
}

interface MakeServiceResult {
  readonly service: FirestoreSessionApiService;
  readonly createCustomToken: ReturnType<typeof vi.fn>;
  readonly createAppCheckToken: ReturnType<typeof vi.fn>;
}

const testApps: App[] = [];

@Module({})
class TestSessionApiDependencyModule {}

@Module(sessionApiModuleMetadata({ dependencyModule: TestSessionApiDependencyModule }))
class TestSessionApiModule {}

afterAll(async () => {
  await Promise.all(testApps.map((app) => deleteApp(app)));
});

function makeService(input: MakeServiceInput = {}): MakeServiceResult {
  const createCustomToken = vi.fn(async () => 'custom-token');
  const createAppCheckToken = vi.fn(async () => ({ token: 'app-check-token', ttlMillis: input.appCheckResultTtlMillis ?? DEFAULT_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS }));

  // A real (never-used, credential-less) admin App; only the token-minting calls are stubbed on its real Auth / AppCheck clients.
  const app = initializeApp({ projectId: 'session-api-service-spec' }, `session-api-service-spec-${testApps.length}`);
  testApps.push(app);
  vi.spyOn(getAuth(app), 'createCustomToken').mockImplementation(createCustomToken as any);
  vi.spyOn(getAppCheck(app), 'createToken').mockImplementation(createAppCheckToken as any);

  const service = new FirestoreSessionApiService(app, input.config ?? undefined, input.adminPredicate ?? undefined, (input.envService as Maybe<FirebaseServerEnvService>) ?? undefined);
  return { service, createCustomToken, createAppCheckToken };
}

async function codeOfRejection(fn: () => Promise<unknown>): Promise<string | undefined> {
  let caught: any;

  try {
    await fn();
  } catch (e) {
    caught = e;
  }

  const details = caught?.details ?? caught?.errorInfo?.details ?? caught;
  return details?.code ?? caught?.code;
}

// MARK: Tests
describe('firestoreSessionAppCheckTtlMillis()', () => {
  it('should default to the Admin SDK default when unset', () => {
    expect(firestoreSessionAppCheckTtlMillis(undefined)).toBe(DEFAULT_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS);
  });

  it('should clamp a too-short ttl up to the minimum', () => {
    expect(firestoreSessionAppCheckTtlMillis(1000)).toBe(MIN_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS);
  });

  it('should clamp a too-long ttl down to the maximum', () => {
    expect(firestoreSessionAppCheckTtlMillis(MAX_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS * 4)).toBe(MAX_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS);
  });
});

describe('FirestoreSessionApiService', () => {
  describe('missing appCheckAppId warning', () => {
    let warnSpy: MockInstance;

    beforeEach(() => {
      warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    function appCheckWarnings() {
      return warnSpy.mock.calls.filter(([message]) => String(message).includes('appCheckAppId'));
    }

    it('should warn in production', () => {
      makeService({ adminPredicate: () => true, envService: { isProduction: true } });
      expect(appCheckWarnings()).toHaveLength(1);
    });

    it('should not warn in production when an appCheckAppId is configured', () => {
      makeService({ adminPredicate: () => true, config: { appCheckAppId: TEST_APP_ID }, envService: { isProduction: true } });
      expect(appCheckWarnings()).toHaveLength(0);
    });

    it('should not warn outside production, but still warn about a missing admin predicate', () => {
      makeService({ envService: { isProduction: false } });
      expect(appCheckWarnings()).toHaveLength(0);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it('should warn when there is no env service to say which environment this is', () => {
      makeService({ adminPredicate: () => true });
      expect(appCheckWarnings()).toHaveLength(1);
    });

    // The parameter is @Optional(), so a wiring mistake would only show as the warning coming back.
    it('should be given the env service the root module provides', async () => {
      const app = initializeApp({ projectId: 'session-api-service-spec' }, `session-api-service-spec-${testApps.length}`);
      testApps.push(app);

      const { rootModule } = buildNestServerRootModule({ modules: [TestSessionApiModule], firebaseAppGetter: () => app, envConfig: { production: false, appUrl: 'http://localhost:9010' } });
      const nest = await Test.createTestingModule({ imports: [rootModule] }).compile();

      expect(nest.get(FirestoreSessionApiService, { strict: false })).toBeDefined();
      expect(appCheckWarnings()).toHaveLength(0);
      await nest.close();
    });
  });

  describe('createFirestoreSession()', () => {
    it('should reject an unauthenticated caller', async () => {
      const { service, createCustomToken } = makeService({ adminPredicate: () => true });
      await expect(service.createFirestoreSession(undefined)).rejects.toBeDefined();
      expect(createCustomToken).not.toHaveBeenCalled();
    });

    it('should fail closed when no admin predicate is provided', async () => {
      const { service, createCustomToken } = makeService();
      const code = await codeOfRejection(() => service.createFirestoreSession(authWithScope(FIRESTORE_SESSION_OIDC_SCOPE)));

      expect(code).toBe(FIRESTORE_SESSION_FORBIDDEN_ERROR_CODE);
      expect(createCustomToken).not.toHaveBeenCalled();
    });

    it('should reject a caller the admin predicate denies', async () => {
      const { service, createCustomToken } = makeService({ adminPredicate: () => false });
      const code = await codeOfRejection(() => service.createFirestoreSession(authWithScope(FIRESTORE_SESSION_OIDC_SCOPE)));

      expect(code).toBe(FIRESTORE_SESSION_FORBIDDEN_ERROR_CODE);
      expect(createCustomToken).not.toHaveBeenCalled();
    });

    it('should reject an OIDC caller missing the session scope', async () => {
      const { service, createCustomToken } = makeService({ adminPredicate: () => true });
      const code = await codeOfRejection(() => service.createFirestoreSession(authWithScope('openid model.read')));

      expect(code).toBe(MISSING_ENDPOINT_OIDC_SCOPE_ERROR_CODE);
      expect(createCustomToken).not.toHaveBeenCalled();
    });

    it('should allow a non-OIDC caller that passes the admin predicate (scope enforcement is skipped)', async () => {
      const { service } = makeService({ adminPredicate: () => true });
      const result = await service.createFirestoreSession(authWithScope(undefined));
      expect(result.customToken).toBe('custom-token');
    });

    it('should mint a custom token for the calling uid', async () => {
      const { service, createCustomToken } = makeService({ adminPredicate: () => true });
      const result = await service.createFirestoreSession(authWithScope(FIRESTORE_SESSION_OIDC_SCOPE));

      expect(createCustomToken).toHaveBeenCalledWith(TEST_UID);
      expect(result.uid).toBe(TEST_UID);
      expect(result.customToken).toBe('custom-token');
      expect(new Date(result.expiresAt).getTime()).toBeGreaterThan(Date.now());
    });

    it('should omit the App Check token when no appCheckAppId is configured', async () => {
      const { service, createAppCheckToken } = makeService({ adminPredicate: () => true });
      const result = await service.createFirestoreSession(authWithScope(FIRESTORE_SESSION_OIDC_SCOPE));

      expect(result.appCheckToken).toBeUndefined();
      expect(createAppCheckToken).not.toHaveBeenCalled();
    });

    it('should mint an App Check token for the configured web appId', async () => {
      const { service, createAppCheckToken } = makeService({ adminPredicate: () => true, config: { appCheckAppId: TEST_APP_ID } });
      const result = await service.createFirestoreSession(authWithScope(FIRESTORE_SESSION_OIDC_SCOPE));

      expect(createAppCheckToken).toHaveBeenCalledWith(TEST_APP_ID, { ttlMillis: DEFAULT_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS });
      expect(result.appCheckToken).toBe('app-check-token');
    });

    it('should clamp a configured App Check ttl into the accepted range', async () => {
      const { service, createAppCheckToken } = makeService({ adminPredicate: () => true, config: { appCheckAppId: TEST_APP_ID, appCheckTokenTtlMillis: 1 } });
      await service.createFirestoreSession(authWithScope(FIRESTORE_SESSION_OIDC_SCOPE));

      expect(createAppCheckToken).toHaveBeenCalledWith(TEST_APP_ID, { ttlMillis: MIN_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS });
    });

    it('should expire the session with its shortest-lived credential', async () => {
      const shortTtl = MIN_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS;
      const { service } = makeService({ adminPredicate: () => true, config: { appCheckAppId: TEST_APP_ID, appCheckTokenTtlMillis: shortTtl }, appCheckResultTtlMillis: shortTtl });

      const before = Date.now();
      const result = await service.createFirestoreSession(authWithScope(FIRESTORE_SESSION_OIDC_SCOPE));
      const expiresAt = new Date(result.expiresAt).getTime();

      expect(expiresAt).toBeGreaterThanOrEqual(before + shortTtl);
      expect(expiresAt).toBeLessThan(before + shortTtl + 5000);
    });

    describe('caller-bounded lifetime', () => {
      it('should cap the App Check ttl and expiresAt at the caller expiry', async () => {
        const remaining = 45 * MINUTE_MILLIS;
        const { service, createAppCheckToken } = makeService({ adminPredicate: () => true, config: { appCheckAppId: TEST_APP_ID } });
        const before = Date.now();
        const result = await service.createFirestoreSession(oidcAuthExpiringIn(remaining));

        const requestedTtl = createAppCheckToken.mock.calls[0][1].ttlMillis as number;
        expect(requestedTtl).toBeLessThanOrEqual(remaining);
        expect(requestedTtl).toBeGreaterThan(remaining - 5000);

        const expiresAt = new Date(result.expiresAt).getTime();
        expect(expiresAt).toBeLessThanOrEqual(before + remaining);
        expect(expiresAt).toBeGreaterThan(before + remaining - 5000);
      });

      it('should not lengthen the session for a caller that outlives the configured ttl', async () => {
        const { service, createAppCheckToken } = makeService({ adminPredicate: () => true, config: { appCheckAppId: TEST_APP_ID } });
        await service.createFirestoreSession(oidcAuthExpiringIn(24 * 60 * MINUTE_MILLIS));

        expect(createAppCheckToken).toHaveBeenCalledWith(TEST_APP_ID, { ttlMillis: DEFAULT_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS });
      });

      it('should cap expiresAt at the caller expiry even without App Check', async () => {
        const remaining = 40 * MINUTE_MILLIS;
        const { service } = makeService({ adminPredicate: () => true });
        const before = Date.now();
        const result = await service.createFirestoreSession(oidcAuthExpiringIn(remaining));

        expect(new Date(result.expiresAt).getTime()).toBeLessThanOrEqual(before + remaining);
      });

      it('should mint within the leeway, clamping the App Check ttl to the floor', async () => {
        const remaining = MIN_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS - DEFAULT_FIRESTORE_SESSION_CALLER_EXPIRY_LEEWAY_MILLIS / 2;
        const { service, createAppCheckToken } = makeService({ adminPredicate: () => true, config: { appCheckAppId: TEST_APP_ID } });
        const before = Date.now();
        const result = await service.createFirestoreSession(oidcAuthExpiringIn(remaining));

        expect(createAppCheckToken).toHaveBeenCalledWith(TEST_APP_ID, { ttlMillis: MIN_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS });
        expect(new Date(result.expiresAt).getTime()).toBeLessThanOrEqual(before + remaining);
      });

      it('should refuse a caller with less than the floor minus the leeway remaining', async () => {
        const remaining = MIN_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS - DEFAULT_FIRESTORE_SESSION_CALLER_EXPIRY_LEEWAY_MILLIS - MINUTE_MILLIS;
        const { service, createCustomToken, createAppCheckToken } = makeService({ adminPredicate: () => true, config: { appCheckAppId: TEST_APP_ID } });
        const code = await codeOfRejection(() => service.createFirestoreSession(oidcAuthExpiringIn(remaining)));

        expect(code).toBe(FIRESTORE_SESSION_CALLER_EXPIRING_ERROR_CODE);
        expect(createCustomToken).not.toHaveBeenCalled();
        expect(createAppCheckToken).not.toHaveBeenCalled();
      });

      it('should refuse a caller whose credential already expired', async () => {
        const { service } = makeService({ adminPredicate: () => true });
        const code = await codeOfRejection(() => service.createFirestoreSession(oidcAuthExpiringIn(-MINUTE_MILLIS)));
        expect(code).toBe(FIRESTORE_SESSION_CALLER_EXPIRING_ERROR_CODE);
      });

      it('should honor a configured leeway', async () => {
        const remaining = MIN_FIRESTORE_SESSION_APP_CHECK_TTL_MILLIS - 3 * MINUTE_MILLIS;
        const { service } = makeService({ adminPredicate: () => true, config: { callerExpiryLeewayMillis: 5 * MINUTE_MILLIS } });
        const result = await service.createFirestoreSession(oidcAuthExpiringIn(remaining));
        expect(result.customToken).toBe('custom-token');
      });
    });

    it('should honor an app-supplied requiredScope override', async () => {
      const { service } = makeService({ adminPredicate: () => true, config: { requiredScope: 'custom.scope' } });
      const code = await codeOfRejection(() => service.createFirestoreSession(authWithScope(FIRESTORE_SESSION_OIDC_SCOPE)));
      expect(code).toBe(MISSING_ENDPOINT_OIDC_SCOPE_ERROR_CODE);

      const allowed = await service.createFirestoreSession(authWithScope('custom.scope'));
      expect(allowed.customToken).toBe('custom-token');
    });

    it('should skip scope enforcement when requiredScope is explicitly null', async () => {
      const { service } = makeService({ adminPredicate: () => true, config: { requiredScope: null } });
      const result = await service.createFirestoreSession(authWithScope('openid'));
      expect(result.customToken).toBe('custom-token');
    });
  });
});
