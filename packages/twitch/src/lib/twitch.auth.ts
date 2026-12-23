import { type Maybe } from '@dereekb/util';
import { type ApiClient } from '@twurple/api';
import { type AuthProvider, StaticAuthProvider } from '@twurple/auth';
import { type TwitchConfig, isTwitchAuthProviderConfig } from './twitch.config';
import { type TwitchUserId } from './twitch.type';

/**
 * Creates the Twurple `AuthProvider` for a {@link TwitchConfig}.
 *
 * @param config - The config to authenticate with.
 * @returns The config's own `authProvider`, or a `StaticAuthProvider` for a static access token.
 *
 * @example
 * ```ts
 * const apiClient = new ApiClient({ authProvider: twitchAuthProvider({ clientId, accessToken }) });
 * ```
 */
export function twitchAuthProvider(config: TwitchConfig): AuthProvider {
  return isTwitchAuthProviderConfig(config) ? config.authProvider : new StaticAuthProvider(config.clientId, config.accessToken);
}

// MARK: Token User
export interface TwitchTokenUserIdLoaderConfig {
  readonly apiClient: Pick<ApiClient, 'getTokenInfo'>;
  /**
   * The token's user, when already known. Nothing is looked up when set.
   */
  readonly userId?: Maybe<TwitchUserId>;
}

/**
 * Loads the id of the token's user.
 */
export type TwitchTokenUserIdLoader = () => Promise<TwitchUserId>;

/**
 * Creates a {@link TwitchTokenUserIdLoader} that asks Twitch once and remembers the answer. A failed lookup is not
 * remembered, so the next call tries again.
 *
 * @param config - The client to look the user up with, and the user when already known.
 * @returns The loader. It rejects when the token belongs to no user, as with an app access token.
 */
export function twitchTokenUserIdLoader(config: TwitchTokenUserIdLoaderConfig): TwitchTokenUserIdLoader {
  const { apiClient, userId: knownUserId } = config;
  let current: Maybe<Promise<TwitchUserId>> = knownUserId ? Promise.resolve(knownUserId) : undefined;

  async function loadUserId(): Promise<TwitchUserId> {
    try {
      const { userId } = await apiClient.getTokenInfo();

      if (!userId) {
        throw new Error('The Twitch token belongs to no user, so there is no default broadcaster or chat reader. Use a user access token, or set "userId" when the auth provider serves several users.');
      }

      return userId;
    } catch (e) {
      current = undefined;
      throw e;
    }
  }

  return () => {
    current ??= loadUserId();
    return current;
  };
}
