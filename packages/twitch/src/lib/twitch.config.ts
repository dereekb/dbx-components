import { type Maybe } from '@dereekb/util';
import { type AuthProvider } from '@twurple/auth';
import { type TwitchAccessTokenString, type TwitchClientId, type TwitchUserId } from './twitch.type';

/**
 * Configuration shared by every {@link TwitchConfig} mode.
 */
interface TwitchConfigBase {
  /**
   * The id of the token's user, who is the default broadcaster and chat reader.
   *
   * Looked up from the token when omitted. An `authProvider` that serves several users (such as Twurple's
   * `RefreshingAuthProvider`) has no single token to look up, so set it there.
   */
  readonly userId?: Maybe<TwitchUserId>;
}

/**
 * A static user access token.
 *
 * There is no refresh path and Twitch user tokens expire after about 4 hours, so this mode only suits development and
 * tests.
 */
export interface TwitchAccessTokenConfig extends TwitchConfigBase {
  readonly clientId: TwitchClientId;
  readonly accessToken: TwitchAccessTokenString;
  readonly authProvider?: never;
}

/**
 * Any Twurple `AuthProvider`, such as the refreshing one `twitchRefreshingAuth()` creates.
 */
export interface TwitchAuthProviderConfig extends TwitchConfigBase {
  readonly authProvider: AuthProvider;
  readonly clientId?: never;
  readonly accessToken?: never;
}

/**
 * How to authenticate with Twitch: a static user access token, or a Twurple `AuthProvider`.
 *
 * The modes' members are mutually exclusive (`?: never`), so an object mixing both does not type-check.
 */
export type TwitchConfig = TwitchAccessTokenConfig | TwitchAuthProviderConfig;

/**
 * Whether the config uses a static user access token.
 *
 * @param config - The config to check.
 * @returns True for a {@link TwitchAccessTokenConfig}.
 */
export function isTwitchAccessTokenConfig(config: TwitchConfig): config is TwitchAccessTokenConfig {
  return config.accessToken != null;
}

/**
 * Whether the config uses a Twurple `AuthProvider`.
 *
 * @param config - The config to check.
 * @returns True for a {@link TwitchAuthProviderConfig}.
 */
export function isTwitchAuthProviderConfig(config: TwitchConfig): config is TwitchAuthProviderConfig {
  return config.authProvider != null;
}

/**
 * Placeholder token used in development and CI environments with no real Twitch token. Mirrors the workspace's `.env`.
 */
export const TWITCH_ACCESS_TOKEN_PLACEHOLDER = 'placeholder';

/**
 * Whether the input is a real, usable Twitch access token: non-empty, and not the shared placeholder.
 *
 * @param accessToken - The token read from configuration, if any.
 * @returns True when the token can be used to call Twitch.
 *
 * @example
 * ```ts
 * isUsableTwitchAccessToken('placeholder'); // false
 * isUsableTwitchAccessToken('real-token'); // true
 * ```
 */
export function isUsableTwitchAccessToken(accessToken: Maybe<TwitchAccessTokenString>): accessToken is TwitchAccessTokenString {
  return Boolean(accessToken) && accessToken !== TWITCH_ACCESS_TOKEN_PLACEHOLDER;
}
