import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@dereekb/util';
import { OIDC_PLAIN_ID_MODEL_NAMES, oidcEntryDocumentId } from './oidc.adapter.service';

/**
 * Has the shape of an id oidc-provider generates: 43 characters of `A-Z a-z 0-9 _ -`.
 */
const TEST_ENTRY_ID = 'test_entry-id_'.repeat(4).slice(0, 43);

const HASHED_MODEL_NAMES = ['Session', 'Interaction', 'AccessToken', 'AuthorizationCode', 'RefreshToken', 'DeviceCode', 'ClientCredentials', 'InitialAccessToken', 'RegistrationAccessToken', 'PushedAuthorizationRequest', 'BackchannelAuthenticationRequest'];

describe('oidcEntryDocumentId()', () => {
  it('lists only the types whose id is not a secret', () => {
    expect(OIDC_PLAIN_ID_MODEL_NAMES).toEqual(['Client', 'Grant', 'ReplayDetection']);
  });

  it.each(OIDC_PLAIN_ID_MODEL_NAMES)('keeps the id of a %s', (type) => {
    expect(oidcEntryDocumentId(type, TEST_ENTRY_ID)).toBe(TEST_ENTRY_ID);
  });

  it.each(HASHED_MODEL_NAMES)('hashes the id of a %s', (type) => {
    expect(oidcEntryDocumentId(type, TEST_ENTRY_ID)).toBe(sha256Hex(TEST_ENTRY_ID));
  });

  it('hashes the id of a type it does not know', () => {
    expect(oidcEntryDocumentId('SomeFutureToken', TEST_ENTRY_ID)).toBe(sha256Hex(TEST_ENTRY_ID));
  });
});
