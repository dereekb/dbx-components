import { StaticAuthProvider } from '@twurple/auth';
import { describe, expect, it } from 'vitest';
import { type TwitchConfig, isTwitchAccessTokenConfig, isTwitchAuthProviderConfig, isUsableTwitchAccessToken } from './twitch.config';

const accessTokenConfig: TwitchConfig = { clientId: 'client', accessToken: 'token' };
const authProviderConfig: TwitchConfig = { authProvider: new StaticAuthProvider('client', 'token') };

describe('isTwitchAccessTokenConfig()', () => {
  it('should only match the static access token mode', () => {
    expect(isTwitchAccessTokenConfig(accessTokenConfig)).toBe(true);
    expect(isTwitchAccessTokenConfig(authProviderConfig)).toBe(false);
  });
});

describe('isTwitchAuthProviderConfig()', () => {
  it('should only match the auth provider mode', () => {
    expect(isTwitchAuthProviderConfig(authProviderConfig)).toBe(true);
    expect(isTwitchAuthProviderConfig(accessTokenConfig)).toBe(false);
  });
});

describe('isUsableTwitchAccessToken()', () => {
  it('should reject empty and placeholder tokens', () => {
    expect(isUsableTwitchAccessToken(undefined)).toBe(false);
    expect(isUsableTwitchAccessToken(null)).toBe(false);
    expect(isUsableTwitchAccessToken('')).toBe(false);
    expect(isUsableTwitchAccessToken('placeholder')).toBe(false);
  });

  it('should accept any other token', () => {
    expect(isUsableTwitchAccessToken('abc123')).toBe(true);
  });
});
