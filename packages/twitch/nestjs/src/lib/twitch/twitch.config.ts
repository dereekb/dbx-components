import { type TwitchConfig, isTwitchAuthProviderConfig } from '@dereekb/twitch';
import { type ApiConfig } from '@twurple/api';

/**
 * Default environment variable for the Twitch application's client id.
 */
export const TWITCH_CLIENT_ID_ENV_VAR = 'TWITCH_CLIENT_ID';

/**
 * Default environment variable for a static Twitch user access token.
 */
export const TWITCH_ACCESS_TOKEN_ENV_VAR = 'TWITCH_ACCESS_TOKEN';

export type TwitchServiceApiConfig = TwitchConfig;

/**
 * Configuration for TwitchApi.
 */
export abstract class TwitchServiceConfig {
  readonly twitch!: TwitchServiceApiConfig;
  /**
   * Extra options for the Twurple `ApiClient`, such as `logger` and `fetchOptions`.
   */
  readonly apiConfig?: Omit<ApiConfig, 'authProvider'>;

  static assertValidConfig(config: TwitchServiceConfig) {
    const { twitch } = config;

    // an auth provider has nothing to check up front: it fails when it is asked for a token
    if (!isTwitchAuthProviderConfig(twitch)) {
      if (!twitch.clientId) {
        throw new Error('No Twitch client id specified.');
      }

      if (!twitch.accessToken) {
        throw new Error('No Twitch access token specified.');
      }
    }
  }
}
