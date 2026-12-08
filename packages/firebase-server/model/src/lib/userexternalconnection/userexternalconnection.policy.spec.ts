import { describe, expect, it } from 'vitest';
import { USER_EXTERNAL_CONNECTION_PROVIDER_NOT_ALLOWED_ERROR_CODE } from './userexternalconnection.error';
import { userExternalConnectionOAuthProviderRegistry } from './oauth/userexternalconnection.oauth.registry';
import { type AbstractUserExternalConnectionOAuthService } from './oauth/userexternalconnection.oauth.service';
import { CALCOM_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE as CALCOM, DISCORD_USER_EXTERNAL_CONNECTION_PROVIDER_TYPE as DISCORD, defaultUserExternalConnectionAdminRule, FORBIDDEN_ERROR_CODE, USER_EXTERNAL_CONNECTION_SCOPE_PRESET_NOT_ALLOWED_ERROR_CODE, userExternalConnectionAuthRoleRule } from '@dereekb/firebase';
import { AUTH_ADMIN_ROLE, type AuthRoleSet, type Maybe } from '@dereekb/util';
import {
  assertHasConnectableUserExternalConnectionProvider,
  assertUserExternalConnectionProviderConnectable,
  hasConnectableUserExternalConnectionProvider,
  isUserExternalConnectionProviderConnectable,
  isUserExternalConnectionProviderConnectableFunction,
  resolveUserExternalConnectionProviderPolicy,
  userExternalConnectionPolicyForProviderType,
  userExternalConnectionProviderPolicyRegistry
} from './userexternalconnection.policy';

describe('resolveUserExternalConnectionProviderPolicy()', () => {
  it('should default an undeclared provider to the restrictive policy', () => {
    // an unlisted provider must behave exactly as it did before policies existed
    expect(resolveUserExternalConnectionProviderPolicy(CALCOM)).toEqual({ providerType: CALCOM, unique: false, signIn: false, signInConnects: false, onCollision: 'block', adminOnly: false, canConnect: null, connectRule: null, tokenExport: false, onOverGrant: 'block', allowedExtraScopes: [] });
  });

  it('should NOT enable sign-in by default', () => {
    // enabling it creates an unauthenticated account-creation surface; that must be deliberate
    expect(resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, unique: true }).signIn).toBe(false);
  });

  it('should NOT make a provider admin-only or token-exportable by default', () => {
    // both widen or narrow who reaches the connection; neither may happen without a declaration
    const policy = resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, unique: true });
    expect(policy.adminOnly).toBe(false);
    expect(policy.tokenExport).toBe(false);
  });

  it('should NOT let a sign-in establish the data connection by default', () => {
    // a sign-in carries the identity scopes, not the data scopes, so writing them as the data
    // connection would replace a broad grant with a narrow one on every login
    expect(resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, signIn: true }).signInConnects).toBe(false);
  });

  it('should fall back for an explicitly null field', () => {
    // `Maybe` permits an explicit null, which `??` alone would pass straight through
    expect(resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, unique: null, signIn: null, signInConnects: null, onCollision: null, adminOnly: null, tokenExport: null, onOverGrant: null, allowedExtraScopes: null })).toEqual({
      providerType: DISCORD,
      unique: false,
      signIn: false,
      signInConnects: false,
      onCollision: 'block',
      adminOnly: false,
      canConnect: null,
      connectRule: null,
      tokenExport: false,
      onOverGrant: 'block',
      allowedExtraScopes: []
    });
  });

  it('should keep the declared values', () => {
    expect(resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, unique: true, signIn: true, signInConnects: true, onCollision: 'transfer', tokenExport: true, onOverGrant: 'allow' })).toEqual({
      providerType: DISCORD,
      unique: true,
      signIn: true,
      signInConnects: true,
      onCollision: 'transfer',
      adminOnly: false,
      canConnect: null,
      connectRule: null,
      tokenExport: true,
      onOverGrant: 'allow',
      allowedExtraScopes: []
    });
  });

  it('should block over-granted connects by default', () => {
    expect(resolveUserExternalConnectionProviderPolicy(CALCOM).onOverGrant).toBe('block');
    expect(resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, unique: true }).onOverGrant).toBe('block');
  });

  it('should tolerate no extra scopes by default', () => {
    expect(resolveUserExternalConnectionProviderPolicy(CALCOM).allowedExtraScopes).toEqual([]);
    expect(resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, unique: true }).allowedExtraScopes).toEqual([]);
  });

  it('should keep a declared allowedExtraScopes list', () => {
    expect(resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, allowedExtraScopes: ['guilds'] }).allowedExtraScopes).toEqual(['guilds']);
  });

  it('should fall back to an empty allowedExtraScopes list for an explicit null', () => {
    expect(resolveUserExternalConnectionProviderPolicy(DISCORD, { providerType: DISCORD, allowedExtraScopes: null }).allowedExtraScopes).toEqual([]);
  });
});

describe('userExternalConnectionProviderPolicyRegistry()', () => {
  const registry = userExternalConnectionProviderPolicyRegistry([{ providerType: DISCORD, unique: true, signIn: true }]);

  it('should resolve a declared provider', () => {
    expect(registry.policyForProviderType(DISCORD)).toEqual({ providerType: DISCORD, unique: true, signIn: true, signInConnects: false, onCollision: 'block', adminOnly: false, canConnect: null, connectRule: null, tokenExport: false, onOverGrant: 'block', allowedExtraScopes: [] });
  });

  it('should refuse a provider that is both adminOnly and signIn', () => {
    // a sign-in is unauthenticated, so admin status is unknowable before a user may have been created
    expect(() => userExternalConnectionProviderPolicyRegistry([{ providerType: DISCORD, adminOnly: true, signIn: true }])).toThrow();
  });

  it('should allow an adminOnly provider that does not sign in', () => {
    expect(userExternalConnectionProviderPolicyRegistry([{ providerType: CALCOM, adminOnly: true, tokenExport: true }]).policyForProviderType(CALCOM)).toEqual({
      providerType: CALCOM,
      unique: false,
      signIn: false,
      signInConnects: false,
      onCollision: 'block',
      adminOnly: true,
      canConnect: null,
      connectRule: defaultUserExternalConnectionAdminRule,
      tokenExport: true,
      onOverGrant: 'block',
      allowedExtraScopes: []
    });
  });

  it('should resolve an undeclared provider to the defaults', () => {
    expect(registry.policyForProviderType(CALCOM)).toEqual({ providerType: CALCOM, unique: false, signIn: false, signInConnects: false, onCollision: 'block', adminOnly: false, canConnect: null, connectRule: null, tokenExport: false, onOverGrant: 'block', allowedExtraScopes: [] });
  });
});

describe('userExternalConnectionPolicyForProviderType()', () => {
  it('should treat a missing registry as all defaults', () => {
    // the registry is optional, so every enforcement site would otherwise repeat this fallback
    expect(userExternalConnectionPolicyForProviderType(null, DISCORD)).toEqual({ providerType: DISCORD, unique: false, signIn: false, signInConnects: false, onCollision: 'block', adminOnly: false, canConnect: null, connectRule: null, tokenExport: false, onOverGrant: 'block', allowedExtraScopes: [] });
  });
});

describe('assertUserExternalConnectionProviderConnectable() with the deprecated isAdmin', () => {
  const ADMIN_ONLY = 'zoho_admin';
  const UNMOUNTED = 'zoom';
  const oauthRegistry = userExternalConnectionOAuthProviderRegistry([{ providerType: DISCORD } as AbstractUserExternalConnectionOAuthService, { providerType: ADMIN_ONLY } as AbstractUserExternalConnectionOAuthService]);
  const policyRegistry = userExternalConnectionProviderPolicyRegistry([{ providerType: ADMIN_ONLY, adminOnly: true }]);

  function expectNotAllowed(fn: () => unknown) {
    let error: unknown;

    try {
      fn();
    } catch (e) {
      error = e;
    }

    expect((error as { details?: { code?: string } })?.details?.code).toBe(USER_EXTERNAL_CONNECTION_PROVIDER_NOT_ALLOWED_ERROR_CODE);
  }

  it('should allow anyone to connect a mounted provider that is not admin-only', () => {
    expect(assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: DISCORD, isAdmin: false }).adminOnly).toBe(false);
  });

  it('should allow an admin to connect an admin-only provider', () => {
    expect(assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, isAdmin: true }).adminOnly).toBe(true);
  });

  it('should refuse a non-admin an admin-only provider with the not-allowed error', () => {
    // the same error as an unmounted provider, so the endpoint does not reveal admin-only providers exist
    expectNotAllowed(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, isAdmin: false }));
  });

  it('should still refuse an unmounted provider, even to an admin', () => {
    expectNotAllowed(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: UNMOUNTED, isAdmin: true }));
  });

  describe('scopePreset', () => {
    const PRESET_PROVIDER = 'presets';
    const presetService = { providerType: PRESET_PROVIDER, scopePresetForKey: (key: Maybe<string>) => (key === 'read' ? { key: 'read', label: 'Read', scopes: ['read'] } : undefined) } as unknown as AbstractUserExternalConnectionOAuthService;
    const presetOAuthRegistry = userExternalConnectionOAuthProviderRegistry([presetService]);

    it('should allow a declared preset', () => {
      expect(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry: presetOAuthRegistry, providerType: PRESET_PROVIDER, isAdmin: false, scopePreset: 'read' })).not.toThrow();
    });

    it('should allow no preset', () => {
      expect(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry: presetOAuthRegistry, providerType: PRESET_PROVIDER, isAdmin: false })).not.toThrow();
    });

    it('should refuse an undeclared preset with the scope-preset-not-allowed error', () => {
      let error: unknown;

      try {
        assertUserExternalConnectionProviderConnectable({ oauthRegistry: presetOAuthRegistry, providerType: PRESET_PROVIDER, isAdmin: false, scopePreset: 'admin' });
      } catch (e) {
        error = e;
      }

      expect((error as { details?: { code?: string } })?.details?.code).toBe(USER_EXTERNAL_CONNECTION_SCOPE_PRESET_NOT_ALLOWED_ERROR_CODE);
    });
  });
});

describe('auth role connect rule', () => {
  const APP_ADMIN = 'app_admin';
  const OTHER_ROLE = 'other_role';
  const ADMIN_ONLY = 'zoho_admin';
  const OWN_RULE = 'own_rule';
  const OPEN = DISCORD;
  const UNMOUNTED = 'zoom';
  const adminRule = userExternalConnectionAuthRoleRule({ roles: APP_ADMIN });
  const otherRule = userExternalConnectionAuthRoleRule({ roles: OTHER_ROLE });
  const oauthRegistry = userExternalConnectionOAuthProviderRegistry([{ providerType: OPEN } as AbstractUserExternalConnectionOAuthService, { providerType: ADMIN_ONLY } as AbstractUserExternalConnectionOAuthService, { providerType: OWN_RULE } as AbstractUserExternalConnectionOAuthService]);
  const policyRegistry = userExternalConnectionProviderPolicyRegistry(
    [
      { providerType: ADMIN_ONLY, adminOnly: true },
      { providerType: OWN_RULE, adminOnly: true, canConnect: otherRule }
    ],
    { adminRule }
  );

  const appAdminRoles: AuthRoleSet = new Set([APP_ADMIN]);
  const userRoles: AuthRoleSet = new Set(['user']);
  const sysAdminRoles: AuthRoleSet = new Set([AUTH_ADMIN_ROLE]);

  function catchError(fn: () => unknown): { code?: string; details?: { code?: string; status?: number; data?: unknown } } {
    let error: unknown;

    try {
      fn();
    } catch (e) {
      error = e;
    }

    expect(error).toBeDefined();
    return error as { code?: string; details?: { code?: string; status?: number; data?: unknown } };
  }

  function expectNotAllowed(fn: () => unknown) {
    expect(catchError(fn).details?.code).toBe(USER_EXTERNAL_CONNECTION_PROVIDER_NOT_ALLOWED_ERROR_CODE);
  }

  describe('registry', () => {
    it('should resolve connectRule to the adminRule for an adminOnly provider', () => {
      expect(policyRegistry.policyForProviderType(ADMIN_ONLY).connectRule).toBe(adminRule);
    });

    it('should resolve connectRule to the provider canConnect over adminOnly', () => {
      const policy = policyRegistry.policyForProviderType(OWN_RULE);
      expect(policy.canConnect).toBe(otherRule);
      expect(policy.connectRule).toBe(otherRule);
    });

    it('should resolve connectRule to null for an open provider', () => {
      expect(policyRegistry.policyForProviderType(OPEN).connectRule).toBeNull();
    });

    it('should resolve connectRule to the default admin rule when no adminRule is configured', () => {
      expect(userExternalConnectionProviderPolicyRegistry([{ providerType: ADMIN_ONLY, adminOnly: true }]).policyForProviderType(ADMIN_ONLY).connectRule).toBe(defaultUserExternalConnectionAdminRule);
    });

    it('should refuse a provider that has canConnect and signIn', () => {
      expect(() => userExternalConnectionProviderPolicyRegistry([{ providerType: DISCORD, canConnect: otherRule, signIn: true }])).toThrow();
    });
  });

  describe('assertUserExternalConnectionProviderConnectable() with authRoles', () => {
    it('should allow an app admin who is not a sys admin to connect an adminOnly provider', () => {
      expect(assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, authRoles: appAdminRoles }).adminOnly).toBe(true);
    });

    it('should refuse a non-admin an adminOnly provider with the not-allowed error', () => {
      expectNotAllowed(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, authRoles: userRoles }));
    });

    it('should refuse a sys admin when the module adminRule is a different role', () => {
      expectNotAllowed(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, authRoles: sysAdminRoles }));
    });

    it('should refuse a restricted provider exactly like an unmounted one', () => {
      const refused = catchError(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, authRoles: userRoles }));
      const unmounted = catchError(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: UNMOUNTED, authRoles: userRoles }));

      expect(refused.code).toBe('failed-precondition');
      expect(refused.code).toBe(unmounted.code);
      expect(refused.details?.code).toBe(unmounted.details?.code);
      expect(refused.details?.status).toBe(409);
      expect(refused.details?.status).toBe(unmounted.details?.status);
      expect(refused.details?.data).toEqual({ providerType: ADMIN_ONLY });
      expect(unmounted.details?.data).toEqual({ providerType: UNMOUNTED });
    });

    it('should decide a provider with its own canConnect by that rule', () => {
      expect(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: OWN_RULE, authRoles: new Set([OTHER_ROLE]) })).not.toThrow();
      expectNotAllowed(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: OWN_RULE, authRoles: appAdminRoles }));
    });

    it('should refuse a refused caller before checking the scope preset', () => {
      expectNotAllowed(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, authRoles: userRoles, scopePreset: 'bogus' }));
    });

    it('should refuse a restricted provider and allow an open one when authRoles is undefined', () => {
      expectNotAllowed(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, authRoles: undefined }));
      expect(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: OPEN, authRoles: undefined })).not.toThrow();
    });

    it('should admit the deprecated isAdmin for an adminOnly provider and refuse it for a canConnect provider', () => {
      expect(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, isAdmin: true })).not.toThrow();
      expectNotAllowed(() => assertUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: OWN_RULE, isAdmin: true }));
    });
  });

  describe('connectable helpers', () => {
    it('isUserExternalConnectionProviderConnectable() should be false for unmounted and refused providers and true when allowed', () => {
      expect(isUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: UNMOUNTED, authRoles: appAdminRoles })).toBe(false);
      expect(isUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, authRoles: userRoles })).toBe(false);
      expect(isUserExternalConnectionProviderConnectable({ oauthRegistry, policyRegistry, providerType: ADMIN_ONLY, authRoles: appAdminRoles })).toBe(true);
    });

    it('isUserExternalConnectionProviderConnectableFunction() should filter providers the same way', () => {
      const providerTypes = [OPEN, ADMIN_ONLY, OWN_RULE, UNMOUNTED];
      expect(providerTypes.filter(isUserExternalConnectionProviderConnectableFunction({ oauthRegistry, policyRegistry, authRoles: userRoles }))).toEqual([OPEN]);
      expect(providerTypes.filter(isUserExternalConnectionProviderConnectableFunction({ oauthRegistry, policyRegistry, authRoles: appAdminRoles }))).toEqual([OPEN, ADMIN_ONLY]);
    });

    it('hasConnectableUserExternalConnectionProvider() should be true when an open provider is mounted', () => {
      expect(hasConnectableUserExternalConnectionProvider({ oauthRegistry, policyRegistry, authRoles: userRoles })).toBe(true);
    });

    it('hasConnectableUserExternalConnectionProvider() should be false when every mounted provider is restricted', () => {
      const restrictedOAuthRegistry = userExternalConnectionOAuthProviderRegistry([{ providerType: ADMIN_ONLY } as AbstractUserExternalConnectionOAuthService]);
      expect(hasConnectableUserExternalConnectionProvider({ oauthRegistry: restrictedOAuthRegistry, policyRegistry, authRoles: userRoles })).toBe(false);
      expect(hasConnectableUserExternalConnectionProvider({ oauthRegistry: restrictedOAuthRegistry, policyRegistry, authRoles: appAdminRoles })).toBe(true);
    });

    it('assertHasConnectableUserExternalConnectionProvider() should throw a forbidden error when nothing is connectable', () => {
      const restrictedOAuthRegistry = userExternalConnectionOAuthProviderRegistry([{ providerType: ADMIN_ONLY } as AbstractUserExternalConnectionOAuthService]);
      const error = catchError(() => assertHasConnectableUserExternalConnectionProvider({ oauthRegistry: restrictedOAuthRegistry, policyRegistry, authRoles: userRoles }));
      expect(error.details?.code).toBe(FORBIDDEN_ERROR_CODE);
      expect(error.details?.status).toBe(403);
      expect(() => assertHasConnectableUserExternalConnectionProvider({ oauthRegistry: restrictedOAuthRegistry, policyRegistry, authRoles: appAdminRoles })).not.toThrow();
    });
  });
});
