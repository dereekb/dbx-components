import { type Maybe } from '@dereekb/util';
import { ApiClient } from '@twurple/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TwitchOAuthCodeExchangeError, TwitchTokenNotFoundError, exchangeTwitchAuthorizationCode, twitchOAuthAuthorizeUrlFactory, twitchRefreshingAuth } from './twitch.oauth';
import { type TwitchSpecServer, type TwitchSpecServerRequest, type TwitchSpecServerResponse, startTwitchSpecServer } from './twitch.spec.server';
import { type TwitchTokenCache, type TwitchUserToken } from './twitch.token';

const redirectUri = 'http://localhost:8976/callback';

describe('twitchOAuthAuthorizeUrlFactory()', () => {
  const factory = twitchOAuthAuthorizeUrlFactory({ clientId: 'client', redirectUri, scopes: ['user:read:chat', 'clips:edit'] });

  it('should build the authorize url', () => {
    const url = new URL(factory({ state: 'state-1' }));

    expect(`${url.origin}${url.pathname}`).toBe('https://id.twitch.tv/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ response_type: 'code', client_id: 'client', redirect_uri: redirectUri, scope: 'user:read:chat clips:edit', state: 'state-1' });
  });

  it('should ask for consent again when requested', () => {
    expect(new URL(factory({ state: 'state-1', forceVerify: true })).searchParams.get('force_verify')).toBe('true');
  });
});

describe('twitch tokens', () => {
  let server: Maybe<TwitchSpecServer>;

  const tokenResponse = { access_token: 'access-2', refresh_token: 'refresh-2', scope: ['user:read:chat'], expires_in: 14400 };

  async function startServer(tokenAnswer: TwitchSpecServerResponse, userId: Maybe<string> = '123') {
    const handleRequest = ({ path }: TwitchSpecServerRequest): TwitchSpecServerResponse => {
      let result: TwitchSpecServerResponse;

      switch (path) {
        case '/auth/token':
          result = tokenAnswer;
          break;
        case '/auth/validate':
          result = { body: { client_id: 'client', login: 'streamer', user_id: userId, scopes: ['user:read:chat'], expires_in: 14400 } };
          break;
        case '/mock/polls':
          result = { body: { data: [] } };
          break;
        default:
          result = { status: 404 };
          break;
      }

      return result;
    };

    server = await startTwitchSpecServer(handleRequest);
    return server;
  }

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  describe('exchangeTwitchAuthorizationCode()', () => {
    const input = { clientId: 'client', clientSecret: 'super-secret', code: 'the-code', redirectUri };

    it('should return the token and who it belongs to', async () => {
      const { requests } = await startServer({ body: tokenResponse });
      const result = await exchangeTwitchAuthorizationCode(input);

      expect(result.userName).toBe('streamer');
      expect(result.token).toMatchObject({ userId: '123', accessToken: 'access-2', refreshToken: 'refresh-2', scope: ['user:read:chat'], expiresIn: 14400 });
      expect(Object.fromEntries(requests[0].query)).toMatchObject({ grant_type: 'authorization_code', client_id: 'client', client_secret: 'super-secret', code: 'the-code', redirect_uri: redirectUri });
    });

    it('should not leak the client secret or code when Twitch rejects the exchange', async () => {
      await startServer({ status: 400, body: { status: 400, message: 'Invalid authorization code' } });
      const error = await exchangeTwitchAuthorizationCode(input).catch((e: Error) => e as Error);

      expect(error).toBeInstanceOf(TwitchOAuthCodeExchangeError);
      expect((error as Error).message).toContain('Invalid authorization code');
      expect((error as Error).message).not.toContain('super-secret');
      expect((error as Error).message).not.toContain('the-code');
      expect((error as Error).cause).toBeUndefined();
    });

    it('should reject a token that cannot be refreshed', async () => {
      await startServer({ body: { ...tokenResponse, refresh_token: undefined } });
      await expect(exchangeTwitchAuthorizationCode(input)).rejects.toThrow('refreshable user token');
    });
  });

  describe('twitchRefreshingAuth()', () => {
    const savedToken: TwitchUserToken = { userId: '123', accessToken: 'access-1', refreshToken: 'refresh-1', scope: ['user:read:chat'], expiresIn: 14400, obtainmentTimestamp: Date.now() };
    const expiredToken: TwitchUserToken = { ...savedToken, obtainmentTimestamp: 0 };
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };

    function memoryTokenCache(initial: Maybe<TwitchUserToken>): TwitchTokenCache & { readonly current: () => Maybe<TwitchUserToken> } {
      let current = initial;

      return {
        current: () => current,
        load: async () => current,
        update: async (token) => {
          current = token;
        },
        clear: async () => {
          current = undefined;
        }
      };
    }

    const authFor = (tokenCache: TwitchTokenCache) => twitchRefreshingAuth({ clientId: 'client', clientSecret: 'super-secret', tokenCache, logger });

    afterEach(() => {
      vi.clearAllMocks();
    });

    it('should require a saved token', async () => {
      await expect(authFor(memoryTokenCache(undefined))).rejects.toThrow(TwitchTokenNotFoundError);
      await expect(authFor(memoryTokenCache({ ...savedToken, refreshToken: null }))).rejects.toThrow(TwitchTokenNotFoundError);
    });

    it('should use the saved token while it is valid', async () => {
      const { requests } = await startServer({ body: tokenResponse });
      const { authProvider, userId } = await authFor(memoryTokenCache(savedToken));

      expect(userId).toBe('123');
      expect(await authProvider.getAccessTokenForUser('123')).toMatchObject({ accessToken: 'access-1' });
      expect(requests).toHaveLength(0);
    });

    it('should refresh an expired token and save the new one, including its refresh token', async () => {
      const { requests } = await startServer({ body: tokenResponse });
      const tokenCache = memoryTokenCache(expiredToken);
      const { authProvider } = await authFor(tokenCache);

      expect(await authProvider.getAccessTokenForUser('123')).toMatchObject({ accessToken: 'access-2' });
      expect(requests[0].query.get('refresh_token')).toBe('refresh-1');
      await vi.waitFor(() => expect(tokenCache.current()).toMatchObject({ userId: '123', accessToken: 'access-2', refreshToken: 'refresh-2' }));
    });

    it('should report a failed save without failing the call that refreshed', async () => {
      await startServer({ body: tokenResponse });
      const update = vi.fn().mockRejectedValue(new Error('disk full'));
      const { authProvider } = await authFor({ ...memoryTokenCache(expiredToken), update });

      expect(await authProvider.getAccessTokenForUser('123')).toMatchObject({ accessToken: 'access-2' });
      await vi.waitFor(() => expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('disk full')));
    });

    it('should report a failed refresh without leaking credentials', async () => {
      await startServer({ status: 400, body: { status: 400, message: 'Invalid refresh token' } });
      const { authProvider } = await authFor(memoryTokenCache(expiredToken));

      await expect(authProvider.getAccessTokenForUser('123')).rejects.toThrow();

      const message = logger.error.mock.calls[0][0] as string;
      expect(message).toContain('user 123');
      expect(message).not.toContain('super-secret');
      expect(message).not.toContain('refresh-1');
    });

    it('should authenticate API calls made as the logged-in user', async () => {
      const { requests } = await startServer({ body: tokenResponse });
      // Twurple checks the scopes itself, so without one for polls it would throw before sending anything
      const { authProvider } = await authFor(memoryTokenCache({ ...savedToken, scope: ['channel:manage:polls'] }));

      expect(await new ApiClient({ authProvider, logger: { minLevel: 'critical' } }).polls.getPollById('123', 'poll-1')).toBeNull();
      expect(requests.find((x) => x.path === '/mock/polls')?.authorization).toBe('Bearer access-1');
    });
  });
});
