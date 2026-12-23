import { type TokenInfo, RefreshingAuthProvider, StaticAuthProvider } from '@twurple/auth';
import { describe, expect, it, vi } from 'vitest';
import { twitchAuthProvider, twitchTokenUserIdLoader } from './twitch.auth';

describe('twitchAuthProvider()', () => {
  it('should create a static auth provider for an access token', () => {
    const result = twitchAuthProvider({ clientId: 'client', accessToken: 'token' });

    expect(result).toBeInstanceOf(StaticAuthProvider);
    expect(result.clientId).toBe('client');
  });

  it('should pass a supplied auth provider through', () => {
    const authProvider = new RefreshingAuthProvider({ clientId: 'client', clientSecret: 'secret' });
    expect(twitchAuthProvider({ authProvider })).toBe(authProvider);
  });
});

describe('twitchTokenUserIdLoader()', () => {
  const tokenInfo = (userId: string | null) => ({ userId }) as TokenInfo;

  it('should look the user up once', async () => {
    const getTokenInfo = vi.fn(async () => tokenInfo('123'));
    const loadUserId = twitchTokenUserIdLoader({ apiClient: { getTokenInfo } });

    expect(await Promise.all([loadUserId(), loadUserId()])).toEqual(['123', '123']);
    expect(await loadUserId()).toBe('123');
    expect(getTokenInfo).toHaveBeenCalledTimes(1);
  });

  it('should not look up a user that is already known', async () => {
    const getTokenInfo = vi.fn(async () => tokenInfo('123'));

    expect(await twitchTokenUserIdLoader({ apiClient: { getTokenInfo }, userId: '456' })()).toBe('456');
    expect(getTokenInfo).not.toHaveBeenCalled();
  });

  it('should reject a token that belongs to no user', async () => {
    const loadUserId = twitchTokenUserIdLoader({ apiClient: { getTokenInfo: async () => tokenInfo(null) } });
    await expect(loadUserId()).rejects.toThrow('belongs to no user');
  });

  it('should try again after a failed lookup', async () => {
    const getTokenInfo = vi.fn(async () => tokenInfo('123')).mockRejectedValueOnce(new Error('offline'));
    const loadUserId = twitchTokenUserIdLoader({ apiClient: { getTokenInfo } });

    await expect(loadUserId()).rejects.toThrow('offline');
    expect(await loadUserId()).toBe('123');
  });
});
