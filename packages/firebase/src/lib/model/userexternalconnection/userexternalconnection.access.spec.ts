import { describe, expect, it } from 'vitest';
import { AUTH_ADMIN_ROLE } from '@dereekb/util';
import { defaultUserExternalConnectionAdminRule, isUserExternalConnectionConnectAllowed, userExternalConnectionAuthRoleRule, userExternalConnectionProviderConnectRule } from './userexternalconnection.access';

const PROVIDER = 'zoho_admin';

describe('userExternalConnectionAuthRoleRule()', () => {
  it('should admit a holder of any listed role by default', () => {
    const rule = userExternalConnectionAuthRoleRule({ roles: ['a_role', 'b_role'] });
    expect(rule({ providerType: PROVIDER, authRoles: new Set(['b_role']) })).toBe(true);
    expect(rule({ providerType: PROVIDER, authRoles: new Set(['c_role']) })).toBe(false);
  });

  it('should require every listed role in all mode', () => {
    const rule = userExternalConnectionAuthRoleRule({ roles: ['a_role', 'b_role'], mode: 'all' });
    expect(rule({ providerType: PROVIDER, authRoles: new Set(['a_role', 'b_role']) })).toBe(true);
    expect(rule({ providerType: PROVIDER, authRoles: new Set(['a_role']) })).toBe(false);
  });

  it('should throw when roles is empty', () => {
    expect(() => userExternalConnectionAuthRoleRule({ roles: [] })).toThrow();
    expect(() => userExternalConnectionAuthRoleRule({ roles: [], mode: 'all' })).toThrow();
  });

  it('should treat a single string as one role', () => {
    const rule = userExternalConnectionAuthRoleRule({ roles: 'admin' });
    expect(rule({ providerType: PROVIDER, authRoles: new Set(['admin']) })).toBe(true);
    expect(rule({ providerType: PROVIDER, authRoles: new Set(['a', 'd', 'm', 'i', 'n']) })).toBe(false);
  });
});

describe('defaultUserExternalConnectionAdminRule', () => {
  it('should admit AUTH_ADMIN_ROLE only', () => {
    expect(defaultUserExternalConnectionAdminRule({ providerType: PROVIDER, authRoles: new Set([AUTH_ADMIN_ROLE]) })).toBe(true);
    expect(defaultUserExternalConnectionAdminRule({ providerType: PROVIDER, authRoles: new Set(['app_admin']) })).toBe(false);
  });
});

describe('userExternalConnectionProviderConnectRule()', () => {
  const adminRule = userExternalConnectionAuthRoleRule({ roles: 'app_admin' });
  const canConnect = userExternalConnectionAuthRoleRule({ roles: 'other_role' });

  it('should prefer canConnect over adminOnly', () => {
    expect(userExternalConnectionProviderConnectRule({ access: { adminOnly: true, canConnect }, adminRule })).toBe(canConnect);
  });

  it('should resolve adminOnly to the given adminRule', () => {
    expect(userExternalConnectionProviderConnectRule({ access: { adminOnly: true }, adminRule })).toBe(adminRule);
  });

  it('should resolve adminOnly to the default admin rule when no adminRule is given', () => {
    expect(userExternalConnectionProviderConnectRule({ access: { adminOnly: true } })).toBe(defaultUserExternalConnectionAdminRule);
  });

  it('should resolve to undefined when neither field is set', () => {
    expect(userExternalConnectionProviderConnectRule({ access: {}, adminRule })).toBeUndefined();
    expect(userExternalConnectionProviderConnectRule({ access: { adminOnly: false, canConnect: null }, adminRule })).toBeUndefined();
  });
});

describe('isUserExternalConnectionConnectAllowed()', () => {
  const connectRule = userExternalConnectionAuthRoleRule({ roles: 'app_admin' });

  it('should allow when there is no rule, even when authRoles is null', () => {
    expect(isUserExternalConnectionConnectAllowed({ providerType: PROVIDER, connectRule: undefined, authRoles: null })).toBe(true);
  });

  it('should refuse a rule when authRoles is null', () => {
    expect(isUserExternalConnectionConnectAllowed({ providerType: PROVIDER, connectRule, authRoles: null })).toBe(false);
  });

  it('should return the rule answer otherwise', () => {
    expect(isUserExternalConnectionConnectAllowed({ providerType: PROVIDER, connectRule, authRoles: new Set(['app_admin']) })).toBe(true);
    expect(isUserExternalConnectionConnectAllowed({ providerType: PROVIDER, connectRule, authRoles: new Set(['user']) })).toBe(false);
  });
});
