import { InjectionToken } from '@angular/core';
import { MS_IN_HOUR, type Maybe, type Milliseconds, type StorageObject, type WebsitePath } from '@dereekb/util';

/**
 * An in-app URL (path + query + hash) that a user asked for before being sent to log in.
 *
 * It is relative to the router's base href, which is what UIRouter's `urlService.url()` reads and writes. Always the output of {@link toSafeAuthReturnUrl}.
 */
export type DbxAppAuthReturnUrl = WebsitePath;

/**
 * Default query param that carries the return URL on the login and onboarding routes.
 */
export const DEFAULT_DBX_APP_AUTH_RETURN_URL_PARAM = 'target';

/**
 * Default storage key the return URL is kept under.
 */
export const DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY = 'dbx.auth.returnUrl';

/**
 * Default time a stored return URL stays valid.
 */
export const DEFAULT_DBX_APP_AUTH_RETURN_URL_EXPIRES_IN: Milliseconds = MS_IN_HOUR;

/**
 * Longest return URL that {@link toSafeAuthReturnUrl} accepts.
 */
export const DBX_APP_AUTH_RETURN_URL_MAX_LENGTH = 2048;

/**
 * Configuration for the post-login return URL.
 *
 * When a built-in auth guard sends a user who is not yet signed in to the login page, it records the URL they asked for. After login, {@link DbxAppAuthRouterService.goToReturnUrlOrApp} sends them back to it.
 */
export interface DbxAppAuthReturnUrlConfig {
  /**
   * Whether the return URL is captured and resumed.
   *
   * Defaults to true.
   */
  readonly enabled?: Maybe<boolean>;
  /**
   * Query param the guard puts on the login and onboarding redirect, which {@link DbxAppAuthRouterService.goToReturnUrlOrApp} reads back.
   *
   * The target state must declare the param (for example `url: '/login?target'`), otherwise UIRouter drops it. `false` turns the param off. Defaults to {@link DEFAULT_DBX_APP_AUTH_RETURN_URL_PARAM}.
   */
  readonly paramName?: Maybe<string | false>;
  /**
   * Storage key. Give each app a different key when several dbx apps share one origin.
   *
   * Defaults to {@link DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY}.
   */
  readonly storageKey?: Maybe<string>;
  /**
   * How long a stored return URL stays valid.
   *
   * Defaults to {@link DEFAULT_DBX_APP_AUTH_RETURN_URL_EXPIRES_IN}.
   */
  readonly expiresIn?: Maybe<Milliseconds>;
  /**
   * Storage to keep the return URL in.
   *
   * Defaults to {@link defaultDbxAppAuthReturnUrlStorage}: sessionStorage, falling back to memory.
   */
  readonly storage?: Maybe<StorageObject>;
}

/**
 * Injection token for the {@link DbxAppAuthReturnUrlConfig}. Optional; the defaults apply when it is not provided.
 */
export const DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN = new InjectionToken<DbxAppAuthReturnUrlConfig>('DbxAppAuthReturnUrlConfig');

/**
 * Placeholder origin the sanitizer resolves URLs against. The `.invalid` TLD never resolves.
 */
const DBX_APP_AUTH_RETURN_URL_PLACEHOLDER_ORIGIN = 'https://dbx-return-url.invalid';

/**
 * Matches a backslash or an ASCII control character.
 */
// eslint-disable-next-line no-control-regex
const DBX_APP_AUTH_RETURN_URL_FORBIDDEN_CHARACTERS_REGEX = /[\\\u0000-\u001F\u007F]/;

/**
 * Returns the input as a safe in-app return URL, or undefined when it is not one.
 *
 * Only same-origin in-app paths pass:
 * - a string of 1 to {@link DBX_APP_AUTH_RETURN_URL_MAX_LENGTH} characters;
 * - starts with one `/`, not `//` or `/\`;
 * - no backslash and no ASCII control character;
 * - the WHATWG URL parser keeps the origin;
 * - the normalized path + query + hash still starts with one `/` and fits the length cap. This rejects `/..//evil.com`, which normalizes to `//evil.com`.
 *
 * The result is normalized: dot segments are resolved and characters are percent-encoded.
 *
 * @param input - Value to check, such as a query param value or a stored value.
 * @returns The normalized in-app URL, or undefined when the input is not a safe in-app URL.
 *
 * @example
 * ```ts
 * toSafeAuthReturnUrl('/app/item/42?tab=x#top'); // '/app/item/42?tab=x#top'
 * toSafeAuthReturnUrl('/a/../b'); // '/b'
 * toSafeAuthReturnUrl('//evil.com'); // undefined
 * toSafeAuthReturnUrl('https://evil.com'); // undefined
 * ```
 */
export function toSafeAuthReturnUrl(input: unknown): Maybe<DbxAppAuthReturnUrl> {
  let result: Maybe<DbxAppAuthReturnUrl>;

  if (typeof input === 'string' && input.length > 0 && input.length <= DBX_APP_AUTH_RETURN_URL_MAX_LENGTH && input[0] === '/' && input[1] !== '/' && !DBX_APP_AUTH_RETURN_URL_FORBIDDEN_CHARACTERS_REGEX.test(input)) {
    let url: Maybe<URL>;

    try {
      url = new URL(input, DBX_APP_AUTH_RETURN_URL_PLACEHOLDER_ORIGIN);
    } catch {
      url = undefined;
    }

    if (url?.origin === DBX_APP_AUTH_RETURN_URL_PLACEHOLDER_ORIGIN) {
      const normalized = `${url.pathname}${url.search}${url.hash}`;

      if (normalized[0] === '/' && normalized[1] !== '/' && normalized.length <= DBX_APP_AUTH_RETURN_URL_MAX_LENGTH) {
        result = normalized as DbxAppAuthReturnUrl;
      }
    }
  }

  return result;
}
