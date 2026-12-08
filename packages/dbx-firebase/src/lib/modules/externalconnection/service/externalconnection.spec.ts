import { describe, expect, it } from 'vitest';
import { USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE, type UserExternalConnectionEntryMap, userExternalConnectionAuthRoleRule } from '@dereekb/firebase';
import { AUTH_ADMIN_ROLE } from '@dereekb/util';
import {
  DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGE,
  DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGES,
  type DbxFirebaseExternalConnectionConnectFailure,
  dbxFirebaseExternalConnectionConnectFailureReadableError,
  type DbxFirebaseExternalConnectionProvider,
  dbxFirebaseExternalConnectionRowStatusForEntry,
  dbxFirebaseExternalConnectionRows
} from './externalconnection';

const now = new Date();

const calcomProvider: DbxFirebaseExternalConnectionProvider = {
  providerType: 'calcom',
  assets: { providerName: 'Cal.com' }
};

const zoomProvider: DbxFirebaseExternalConnectionProvider = {
  providerType: 'zoom',
  assets: { providerName: 'Zoom' }
};

const providers = [calcomProvider, zoomProvider];

describe('dbxFirebaseExternalConnectionRowStatusForEntry()', () => {
  it('should map a connected entry to connected', () => {
    expect(dbxFirebaseExternalConnectionRowStatusForEntry({ st: 'connected', uat: now })).toBe('connected');
  });

  it('should map an errored entry to error', () => {
    expect(dbxFirebaseExternalConnectionRowStatusForEntry({ st: 'error', uat: now })).toBe('error');
  });

  it('should map a disconnected entry to notConnected', () => {
    expect(dbxFirebaseExternalConnectionRowStatusForEntry({ st: 'disconnected', uat: now })).toBe('notConnected');
  });

  it('should map a missing entry to notConnected', () => {
    expect(dbxFirebaseExternalConnectionRowStatusForEntry(null)).toBe('notConnected');
  });
});

describe('dbxFirebaseExternalConnectionRows()', () => {
  it('should build a row for every enabled provider', () => {
    const result = dbxFirebaseExternalConnectionRows({ providers, enabledProviderTypes: ['calcom', 'zoom'], entries: {} });

    expect(result.length).toBe(2);
    expect(result[0].providerType).toBe('calcom');
    expect(result[0].status).toBe('notConnected');
    expect(result[1].providerType).toBe('zoom');
  });

  it('should mark every row loading while the document is loading', () => {
    const result = dbxFirebaseExternalConnectionRows({ providers, enabledProviderTypes: ['calcom', 'zoom'], entries: null, loading: true });

    expect(result.every((x) => x.status === 'loading')).toBe(true);
  });

  it('should omit a disabled provider the user has no entry for', () => {
    const result = dbxFirebaseExternalConnectionRows({ providers, enabledProviderTypes: ['calcom'], entries: {} });

    expect(result.length).toBe(1);
    expect(result[0].providerType).toBe('calcom');
  });

  it('should retain a disabled provider the user is still connected to, so it can be disconnected', () => {
    const entries: UserExternalConnectionEntryMap = { zoom: { st: 'connected', uat: now } };
    const result = dbxFirebaseExternalConnectionRows({ providers, enabledProviderTypes: ['calcom'], entries });

    expect(result.length).toBe(2);

    const zoomRow = result.find((x) => x.providerType === 'zoom');
    expect(zoomRow?.status).toBe('connected');
    expect(zoomRow?.enabled).toBe(false);
  });

  it('should carry the entry onto its row', () => {
    const entry = { st: 'error' as const, uat: now, er: 'unauthorized' as const };
    const result = dbxFirebaseExternalConnectionRows({ providers, enabledProviderTypes: ['calcom'], entries: { calcom: entry } });

    expect(result[0].entry).toBe(entry);
    expect(result[0].status).toBe('error');
  });

  describe('admin-only providers', () => {
    const adminProvider: DbxFirebaseExternalConnectionProvider = { providerType: 'zoho_admin', assets: { providerName: 'Zoho (Admin)' }, adminOnly: true };
    const adminProviders = [calcomProvider, adminProvider];

    it('should hide an admin-only provider from a non-admin', () => {
      const result = dbxFirebaseExternalConnectionRows({ providers: adminProviders, enabledProviderTypes: ['calcom', 'zoho_admin'], entries: {} });
      expect(result.map((x) => x.providerType)).toEqual(['calcom']);
    });

    it('should hide an admin-only provider from a non-admin even when they hold an entry for it', () => {
      const result = dbxFirebaseExternalConnectionRows({ providers: adminProviders, enabledProviderTypes: ['calcom', 'zoho_admin'], entries: { zoho_admin: { st: 'connected', uat: now } }, isAdmin: false });
      expect(result.map((x) => x.providerType)).toEqual(['calcom']);
    });

    it('should show an admin-only provider to an admin, marked admin-only', () => {
      const result = dbxFirebaseExternalConnectionRows({ providers: adminProviders, enabledProviderTypes: ['calcom', 'zoho_admin'], entries: {}, isAdmin: true });

      expect(result.map((x) => x.providerType)).toEqual(['calcom', 'zoho_admin']);
      expect(result[0].adminOnly).toBe(false);
      expect(result[1].adminOnly).toBe(true);
    });
  });

  describe('auth role connect rule', () => {
    const APP_ADMIN = 'app_admin';
    const OTHER_ROLE = 'other_role';
    const adminRule = userExternalConnectionAuthRoleRule({ roles: APP_ADMIN });
    const adminProvider: DbxFirebaseExternalConnectionProvider = { providerType: 'zoho_admin', assets: { providerName: 'Zoho (Admin)' }, adminOnly: true };
    const ruleProvider: DbxFirebaseExternalConnectionProvider = { providerType: 'own_rule', assets: { providerName: 'Own Rule' }, adminOnly: true, canConnect: userExternalConnectionAuthRoleRule({ roles: OTHER_ROLE }) };
    const ruleProviders = [calcomProvider, adminProvider, ruleProvider];
    const enabledProviderTypes = ['calcom', 'zoho_admin', 'own_rule'];

    it('should show an adminOnly row with the chip to an app admin who is not a sys admin', () => {
      const result = dbxFirebaseExternalConnectionRows({ providers: ruleProviders, enabledProviderTypes, entries: {}, authRoles: new Set([APP_ADMIN]), adminRule });

      expect(result.map((x) => x.providerType)).toEqual(['calcom', 'zoho_admin']);
      expect(result[1].adminOnly).toBe(true);
    });

    it('should hide an adminOnly row from a non-admin, even when they hold an entry for it', () => {
      const result = dbxFirebaseExternalConnectionRows({ providers: ruleProviders, enabledProviderTypes, entries: { zoho_admin: { st: 'connected', uat: now } }, authRoles: new Set(['user']), adminRule });
      expect(result.map((x) => x.providerType)).toEqual(['calcom']);
    });

    it('should hide restricted rows and show open rows while the roles are unknown', () => {
      const result = dbxFirebaseExternalConnectionRows({ providers: ruleProviders, enabledProviderTypes, entries: {}, authRoles: undefined, adminRule });
      expect(result.map((x) => x.providerType)).toEqual(['calcom']);
    });

    it('should use AUTH_ADMIN_ROLE when no adminRule is configured', () => {
      const sysAdmin = dbxFirebaseExternalConnectionRows({ providers: ruleProviders, enabledProviderTypes, entries: {}, authRoles: new Set([AUTH_ADMIN_ROLE]) });
      const appAdmin = dbxFirebaseExternalConnectionRows({ providers: ruleProviders, enabledProviderTypes, entries: {}, authRoles: new Set([APP_ADMIN]) });

      expect(sysAdmin.map((x) => x.providerType)).toEqual(['calcom', 'zoho_admin']);
      expect(appAdmin.map((x) => x.providerType)).toEqual(['calcom']);
    });

    it('should decide a canConnect row by its own rule and keep the adminOnly chip', () => {
      const other = dbxFirebaseExternalConnectionRows({ providers: ruleProviders, enabledProviderTypes, entries: {}, authRoles: new Set([OTHER_ROLE]), adminRule });

      expect(other.map((x) => x.providerType)).toEqual(['calcom', 'own_rule']);
      expect(other[1].adminOnly).toBe(true);
    });

    it('should still show an adminOnly row for the deprecated isAdmin, and drop a canConnect row', () => {
      const result = dbxFirebaseExternalConnectionRows({ providers: ruleProviders, enabledProviderTypes, entries: {}, isAdmin: true });
      expect(result.map((x) => x.providerType)).toEqual(['calcom', 'zoho_admin']);
    });
  });

  describe('scope presets', () => {
    const presetProvider: DbxFirebaseExternalConnectionProvider = {
      providerType: 'graph',
      assets: { providerName: 'Graph' },
      scopePresets: [
        { key: 'read', label: 'Read', scopes: ['Mail.Read'] },
        { key: 'readwrite', label: 'Read + Write', scopes: ['Mail.Read', 'Mail.ReadWrite'] }
      ]
    };

    it('should carry the presets and the current preset the granted capabilities cover', () => {
      const [row] = dbxFirebaseExternalConnectionRows({ providers: [presetProvider], enabledProviderTypes: ['graph'], entries: { graph: { st: 'connected', uat: now, ca: ['Mail.Read', 'Mail.ReadWrite', 'User.Read'] } } });

      expect(row.scopePresets?.map((x) => x.key)).toEqual(['read', 'readwrite']);
      expect(row.scopePreset?.key).toBe('readwrite');
    });

    it('should have no current preset when the grant covers none', () => {
      const [row] = dbxFirebaseExternalConnectionRows({ providers: [presetProvider], enabledProviderTypes: ['graph'], entries: { graph: { st: 'connected', uat: now, ca: ['User.Read'] } } });
      expect(row.scopePreset).toBeUndefined();
    });

    it('should have no presets for a provider that declares none', () => {
      const [row] = dbxFirebaseExternalConnectionRows({ providers: [calcomProvider], enabledProviderTypes: ['calcom'], entries: {} });

      expect(row.scopePresets).toBeUndefined();
      expect(row.scopePreset).toBeUndefined();
    });
  });
});

describe('dbxFirebaseExternalConnectionConnectFailureReadableError()', () => {
  const overGrantFailure: DbxFirebaseExternalConnectionConnectFailure = { providerType: 'calcom', errorCode: USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE };

  it("should use the provider's message for the code", () => {
    const provider: DbxFirebaseExternalConnectionProvider = { ...calcomProvider, connectErrorMessages: { [USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE]: 'Remove the extra Cal.com access.' } };
    const result = dbxFirebaseExternalConnectionConnectFailureReadableError({ failure: overGrantFailure, provider });

    expect(result.code).toBe(USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE);
    expect(result.message).toBe('Cal.com: Remove the extra Cal.com access.');
  });

  it('should fall back to the library default for the code', () => {
    const result = dbxFirebaseExternalConnectionConnectFailureReadableError({ failure: overGrantFailure, provider: calcomProvider });

    expect(result.message).toBe(`Cal.com: ${DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGES[USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE]}`);
  });

  it('should fall back to the generic line for a code with no copy', () => {
    const result = dbxFirebaseExternalConnectionConnectFailureReadableError({ failure: { providerType: 'calcom', errorCode: 'SOME_OTHER_CODE' }, provider: calcomProvider });

    expect(result.code).toBe('SOME_OTHER_CODE');
    expect(result.message).toBe(`Cal.com: ${DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGE}`);
  });

  it('should prefix the message with the provider type when the provider is unknown', () => {
    const result = dbxFirebaseExternalConnectionConnectFailureReadableError({ failure: { providerType: 'unregistered', errorCode: USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE } });

    expect(result.message).toBe(`unregistered: ${DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGES[USER_EXTERNAL_CONNECTION_OVER_GRANTED_ERROR_CODE]}`);
  });
});
