import { type Maybe, type WebsiteUrl } from '@dereekb/util';
import { RefreshingAuthProvider, exchangeCode, getTokenInfo } from '@twurple/auth';
import { BaseError } from 'make-error';
import { type TwitchAuthProviderConfig } from './twitch.config';
import { type TwitchLogger, redactTwitchSecrets, twitchErrorMessage } from './twitch.log';
import { type TwitchTokenCache, type TwitchUserToken } from './twitch.token';
import { type TwitchClientId, type TwitchClientSecret, type TwitchOAuthScope, type TwitchUserId } from './twitch.type';

/**
 * Where a user authorizes the application.
 *
 * @see https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/#authorization-code-grant-flow
 */
export const TWITCH_OAUTH_AUTHORIZE_URL: WebsiteUrl = 'https://id.twitch.tv/oauth2/authorize';

// MARK: Authorize URL
export interface TwitchOAuthAuthorizeUrlFactoryConfig {
  readonly clientId: TwitchClientId;
  /**
   * Must match a redirect URL registered on the Twitch application exactly, including the port.
   */
  readonly redirectUri: WebsiteUrl;
  /**
   * The scopes to request, such as from `twitchScopesForFeatures()`.
   */
  readonly scopes: readonly TwitchOAuthScope[];
}

export interface TwitchOAuthAuthorizeUrlParams {
  /**
   * Opaque value echoed back to the redirect URI. Compare it there: it is the CSRF defense.
   */
  readonly state: string;
  /**
   * Whether to ask for consent again even when the user already authorized the application, which also lets them
   * switch accounts. Defaults to false.
   */
  readonly forceVerify?: Maybe<boolean>;
}

export type TwitchOAuthAuthorizeUrlFactory = (params: TwitchOAuthAuthorizeUrlParams) => WebsiteUrl;

/**
 * Creates a {@link TwitchOAuthAuthorizeUrlFactory} that builds the URL a user opens to start the authorization code flow.
 *
 * @param config - The application, redirect URI and scopes.
 * @returns The factory.
 *
 * @example
 * ```ts
 * const authorizeUrl = twitchOAuthAuthorizeUrlFactory({ clientId, redirectUri: 'http://localhost:8976/callback', scopes: twitchScopesForFeatures(['chat']) });
 * const url = authorizeUrl({ state: generateOAuthState() });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function twitchOAuthAuthorizeUrlFactory(config: TwitchOAuthAuthorizeUrlFactoryConfig): TwitchOAuthAuthorizeUrlFactory {
  const { clientId, redirectUri, scopes } = config;

  return ({ state, forceVerify }) => {
    const url = new URL(TWITCH_OAUTH_AUTHORIZE_URL);

    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', scopes.join(' '));
    url.searchParams.set('state', state);

    if (forceVerify) {
      url.searchParams.set('force_verify', 'true');
    }

    return url.toString();
  };
}

// MARK: Code Exchange
/**
 * Thrown when an authorization code could not be turned into a user token.
 *
 * Carries no `cause`: Twurple's own HTTP error quotes the request URL, which contains the client secret.
 */
export class TwitchOAuthCodeExchangeError extends BaseError {}

export interface ExchangeTwitchAuthorizationCodeInput {
  readonly clientId: TwitchClientId;
  readonly clientSecret: TwitchClientSecret;
  readonly code: string;
  /**
   * Must be identical to the redirect URI the code was requested with.
   */
  readonly redirectUri: WebsiteUrl;
}

export interface TwitchAuthorizationCodeExchangeResult {
  readonly token: TwitchUserToken;
  /**
   * The login name of the user who authorized the application.
   */
  readonly userName: Maybe<string>;
}

/**
 * Exchanges an authorization code for a user token.
 *
 * @param input - The application, the code, and the redirect URI it was requested with.
 * @returns The token, ready to save in a {@link TwitchTokenCache}, and who it belongs to.
 * @throws {TwitchOAuthCodeExchangeError} When Twitch rejects the exchange, or issues a token that cannot be refreshed.
 */
export async function exchangeTwitchAuthorizationCode(input: ExchangeTwitchAuthorizationCodeInput): Promise<TwitchAuthorizationCodeExchangeResult> {
  const { clientId, clientSecret, code, redirectUri } = input;

  try {
    const accessToken = await exchangeCode(clientId, clientSecret, code, redirectUri);
    const { userId, userName } = await getTokenInfo(accessToken.accessToken, clientId);

    if (!userId || !accessToken.refreshToken) {
      throw new Error('Twitch did not return a refreshable user token.');
    }

    return { token: { ...accessToken, userId }, userName };
  } catch (e) {
    throw new TwitchOAuthCodeExchangeError(`Could not exchange the Twitch authorization code: ${twitchErrorMessage(e)}`);
  }
}

// MARK: Refreshing Auth
/**
 * Thrown when no refreshable token has been saved yet, so the user has to log in first.
 */
export class TwitchTokenNotFoundError extends BaseError {
  constructor() {
    super('No refreshable Twitch token is saved. Log in first, such as with "twitch-cli auth login".');
  }
}

export interface TwitchRefreshingAuthConfig {
  /**
   * The application the saved token was issued to. Another application cannot refresh it.
   */
  readonly clientId: TwitchClientId;
  readonly clientSecret: TwitchClientSecret;
  /**
   * Where the token was saved at login. Every refreshed token is saved back to it.
   */
  readonly tokenCache: TwitchTokenCache;
  /**
   * Where refresh and save failures are reported. Defaults to the console.
   */
  readonly logger?: Maybe<TwitchLogger>;
}

/**
 * A `TwitchConfig` for the logged-in user whose token refreshes itself.
 */
export interface TwitchRefreshingAuth extends TwitchAuthProviderConfig {
  readonly authProvider: RefreshingAuthProvider;
  readonly userId: TwitchUserId;
}

/**
 * Creates auth for the logged-in user from their saved token, refreshing it whenever it expires.
 *
 * Every refreshed token is saved, since a refresh can also replace the refresh token.
 *
 * @param config - The application, and where the token is saved.
 * @returns The auth. Pass it as the `TwitchConfig`.
 * @throws {TwitchTokenNotFoundError} When no refreshable token is saved.
 *
 * @example
 * ```ts
 * const auth = await twitchRefreshingAuth({ clientId, clientSecret, tokenCache: twitchTokenFileCache({ filePath }) });
 * const apiClient = new ApiClient({ authProvider: auth.authProvider });
 * ```
 */
export async function twitchRefreshingAuth(config: TwitchRefreshingAuthConfig): Promise<TwitchRefreshingAuth> {
  const { clientId, clientSecret, tokenCache, logger: inputLogger } = config;
  const logger = inputLogger ?? console;
  const token = await tokenCache.load();

  if (!token?.refreshToken) {
    throw new TwitchTokenNotFoundError();
  }

  const { userId } = token;
  const authProvider = new RefreshingAuthProvider({ clientId, clientSecret });
  let lastSave: Promise<void> = Promise.resolve();

  authProvider.onRefresh((refreshedUserId, refreshed) => {
    // one save at a time and in order, so an older token never overwrites a newer one
    lastSave = lastSave.then(() => tokenCache.update({ ...refreshed, userId: refreshedUserId })).catch((e) => logger.error(`Could not save the refreshed Twitch token, so the next start may need a new login: ${twitchErrorMessage(e)}`));
  });

  authProvider.onRefreshFailure((failedUserId, error) => {
    logger.error(`Could not refresh the Twitch token of user ${failedUserId}; log in again if this persists: ${redactTwitchSecrets(error.message)}`);
  });

  authProvider.addUser(userId, token);
  return { authProvider, userId };
}
