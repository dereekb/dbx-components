import { Service, inject } from '@angular/core';
import { MemoryStorageInstance, type Maybe, type Milliseconds, type StorageObject, type UnixDateTimeMillisecondsNumber } from '@dereekb/util';
import { FullLocalStorageObject } from '../../storage/storage.object.localstorage';
import { DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN, DEFAULT_DBX_APP_AUTH_RETURN_URL_EXPIRES_IN, DEFAULT_DBX_APP_AUTH_RETURN_URL_PARAM, DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY, type DbxAppAuthReturnUrl, toSafeAuthReturnUrl } from './auth.router.return.url';

/**
 * Stored shape of a return URL.
 */
interface DbxAppAuthStoredReturnUrl {
  readonly url: DbxAppAuthReturnUrl;
  readonly at: UnixDateTimeMillisecondsNumber;
}

/**
 * Returns the default storage for the return URL: sessionStorage when it is available, otherwise an in-memory storage.
 *
 * sessionStorage is per tab, so the return URL survives a full-page OAuth redirect in the same tab but not a new tab.
 *
 * @returns The storage object to keep the return URL in.
 */
export function defaultDbxAppAuthReturnUrlStorage(): StorageObject {
  let sessionStorageObject: Maybe<FullLocalStorageObject>;

  try {
    sessionStorageObject = typeof sessionStorage === 'undefined' ? undefined : new FullLocalStorageObject(sessionStorage);
  } catch {
    // accessing sessionStorage can throw a SecurityError when storage is blocked
    sessionStorageObject = undefined;
  }

  return sessionStorageObject?.isAvailable ? sessionStorageObject : new FullLocalStorageObject(new MemoryStorageInstance());
}

/**
 * Keeps the URL a user asked for before being sent to log in, so they can be sent back to it after login.
 *
 * The built-in auth guards call {@link set} when they turn away a user who is not signed in yet. {@link DbxAppAuthRouterService} reads it back after login. Every value passes through {@link toSafeAuthReturnUrl}, both on write and on read, so only same-origin in-app paths are ever returned.
 *
 * Configure it with {@link DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN}, usually through the `returnUrl` option of {@link provideDbxAppAuth}.
 */
@Service()
export class DbxAppAuthReturnUrlService {
  private readonly _config = inject(DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN, { optional: true });

  /**
   * Whether the return URL is captured and resumed.
   */
  readonly isEnabled: boolean = this._config?.enabled !== false;

  /**
   * Query param that carries the return URL, or undefined when the feature or the param is turned off.
   */
  readonly paramName: Maybe<string> = this.isEnabled && this._config?.paramName !== false ? this._config?.paramName || DEFAULT_DBX_APP_AUTH_RETURN_URL_PARAM : undefined;

  readonly storageKey: string = this._config?.storageKey || DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY;
  readonly expiresIn: Milliseconds = this._config?.expiresIn ?? DEFAULT_DBX_APP_AUTH_RETURN_URL_EXPIRES_IN;

  private readonly _storage: StorageObject = this._config?.storage ?? defaultDbxAppAuthReturnUrlStorage();

  /**
   * Returns the stored return URL without removing it.
   *
   * An expired, corrupt or unsafe entry is removed and undefined is returned.
   *
   * @returns The stored return URL, if any.
   */
  get(): Maybe<DbxAppAuthReturnUrl> {
    let result: Maybe<DbxAppAuthReturnUrl>;

    if (this.isEnabled) {
      let raw: Maybe<string>;

      try {
        raw = this._storage.getItem(this.storageKey);
      } catch {
        raw = undefined;
      }

      if (raw != null) {
        result = this._readStoredValue(raw);

        if (!result) {
          this.clear();
        }
      }
    }

    return result;
  }

  /**
   * Sanitizes the input and stores it as the return URL, replacing any previous one.
   *
   * Invalid input leaves the storage untouched.
   *
   * @param input - URL to store.
   * @returns The stored return URL, or undefined when the input was not stored.
   */
  set(input: unknown): Maybe<DbxAppAuthReturnUrl> {
    let result: Maybe<DbxAppAuthReturnUrl>;

    if (this.isEnabled) {
      const url = toSafeAuthReturnUrl(input);

      if (url) {
        const value: DbxAppAuthStoredReturnUrl = { url, at: Date.now() };

        try {
          this._storage.setItem(this.storageKey, JSON.stringify(value));
          result = url;
        } catch {
          result = undefined;
        }
      }
    }

    return result;
  }

  /**
   * Returns the stored return URL and removes it.
   *
   * @returns The stored return URL, if any.
   */
  consume(): Maybe<DbxAppAuthReturnUrl> {
    const result = this.get();
    this.clear();
    return result;
  }

  /**
   * Removes the stored return URL.
   */
  clear(): void {
    try {
      this._storage.removeItem(this.storageKey);
    } catch {
      // storage is unavailable; nothing to clear
    }
  }

  /**
   * Reads a safe return URL from route params, using {@link paramName}.
   *
   * @param params - Route params to read from.
   * @returns The return URL from the params, or undefined when absent, unsafe or turned off.
   */
  readParam(params: Maybe<object>): Maybe<DbxAppAuthReturnUrl> {
    const paramName = this.paramName;
    return paramName && params ? toSafeAuthReturnUrl((params as Record<string, unknown>)[paramName]) : undefined;
  }

  private _readStoredValue(raw: string): Maybe<DbxAppAuthReturnUrl> {
    let result: Maybe<DbxAppAuthReturnUrl>;

    try {
      const value = JSON.parse(raw) as Maybe<Partial<DbxAppAuthStoredReturnUrl>>;
      const at = value?.at;

      if (typeof at === 'number' && Date.now() - at <= this.expiresIn) {
        result = toSafeAuthReturnUrl(value?.url);
      }
    } catch {
      result = undefined;
    }

    return result;
  }
}
