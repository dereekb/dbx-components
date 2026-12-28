import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { AdapterPayload } from 'oidc-provider';
import { type OidcModuleConfig } from '../oidc.config';
import { OIDC_ENCRYPTED_PAYLOAD_FIELDS, type OidcEncryptedPayloadField, OidcEncryptionService } from './oidc.encryption.service';

/**
 * Has the shape of an id oidc-provider generates: 43 characters of `A-Z a-z 0-9 _ -`.
 */
const TEST_ENTRY_ID = 'test_entry-id_'.repeat(4).slice(0, 43);

const FIELD_VALUES: Record<OidcEncryptedPayloadField, unknown> = {
  client_secret: TEST_ENTRY_ID,
  registration_access_token: TEST_ENTRY_ID,
  jti: TEST_ENTRY_ID,
  session: { accountId: 'some-uid', uid: 'some-session-uid', cookie: TEST_ENTRY_ID, amr: ['pwd'] },
  deviceCode: TEST_ENTRY_ID,
  parJti: TEST_ENTRY_ID,
  returnTo: `https://example.com/oidc/auth/${TEST_ENTRY_ID}`,
  state: { secret: TEST_ENTRY_ID, clientId: 'some-client', postLogoutRedirectUri: `https://example.com/oidc/auth/${TEST_ENTRY_ID}` }
};

describe('OidcEncryptionService', () => {
  const service = new OidcEncryptionService({ jwksKeyConverterConfig: { encryptionSecret: randomBytes(32).toString('hex') } } as OidcModuleConfig);

  it.each(OIDC_ENCRYPTED_PAYLOAD_FIELDS)('stores %s only under its encrypted name and restores it unchanged', (field) => {
    const payload = { kind: 'Test', [field]: FIELD_VALUES[field] } as AdapterPayload;
    const stored = service.encryptAdapterPayload(payload);

    expect(new Set(Object.keys(stored))).toEqual(new Set(['kind', `$${field}`]));
    expect(JSON.stringify(stored)).not.toContain(TEST_ENTRY_ID);
    expect(service.decryptAdapterPayload(stored)).toEqual(payload);
  });

  it('leaves out a field that is undefined', () => {
    const stored = service.encryptAdapterPayload({ kind: 'Interaction', session: undefined, deviceCode: undefined } as AdapterPayload);

    expect(stored).toEqual({ kind: 'Interaction' });
  });

  it('reads a payload an earlier version stored with a plaintext jti', () => {
    const payload = { kind: 'AccessToken', jti: TEST_ENTRY_ID, accountId: 'some-uid' };

    expect(service.decryptAdapterPayload(payload)).toEqual(payload);
  });
});
