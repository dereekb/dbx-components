import { InjectionToken } from '@angular/core';
import { type PersistentCacheSettings } from 'firebase/firestore';
import { type FirebaseOptions } from 'firebase/app';
import { type Maybe } from '@dereekb/util';
import { type DbxFirebaseAppCheckConfig } from './appcheck';
import { type DbxFirebaseEmulatorsConfig } from './emulators';

export const DBX_FIREBASE_APP_OPTIONS_TOKEN = new InjectionToken<DbxFirebaseAppOptions>('DbxFirebaseOptions');

/**
 * How the Firestore client caches documents in the browser.
 *
 * - `'off'`: memory cache only. Each tab reads from the backend directly, so first reads never wait on another tab. Reloads re-read
 *   from the server, and nothing is readable offline beyond what the current session already loaded.
 * - `'single-tab'`: IndexedDB cache owned by the first tab that opens it. Reloads and revisits can answer from the cache, and cached
 *   documents stay readable offline. A second tab that opens while the first holds the cache falls back to the memory cache, and the
 *   SDK logs "Falling back to memory cache".
 * - `'multi-tab'`: IndexedDB cache shared by every tab. Only the tab holding the primary lease talks to the backend. The lease renews
 *   every 4 seconds and goes stale after 5 seconds, so a fresh tab's first read of an uncached document can wait several seconds while
 *   the lease moves between tabs. Choose it only when offline reads and a cache shared across tabs matter more than first-read latency.
 */
export type DbxFirebaseFirestorePersistence = 'off' | 'single-tab' | 'multi-tab';

/**
 * Extends FirebaseOptions with additional properties for configuring the underlying client-side Firebase services.
 */
export interface DbxFirebaseAppOptions extends FirebaseOptions {
  readonly emulators: DbxFirebaseEmulatorsConfig;
  /**
   * Firebase AppCheck handling
   */
  readonly appCheck?: DbxFirebaseAppCheckConfig;
  /**
   * Passed to the Functions initialization to set the domain to use when sending requests.
   */
  readonly functionsRegionOrCustomDomain?: string | undefined;
  /**
   * How the Firestore client caches documents in the browser. See {@link DbxFirebaseFirestorePersistence} for the trade-offs.
   *
   * Defaults to `'off'` (memory cache): first reads are fastest, but reloads re-read from the server and offline reads are limited to
   * the current session. Choose `'single-tab'` or `'multi-tab'` for an IndexedDB cache that survives reloads and serves offline reads.
   *
   * Takes priority over the deprecated {@link enableIndexedDbPersistence} and {@link enableMultiTabIndexedDbPersistence}.
   */
  readonly firestorePersistence?: Maybe<DbxFirebaseFirestorePersistence>;
  /**
   * Whether the IndexedDB cache uses the multi-tab manager (`true`) or the single-tab manager (`false`).
   *
   * Ignored when {@link enableIndexedDbPersistence} is `false`. When set on its own, it turns IndexedDB persistence on.
   *
   * @deprecated Use firestorePersistence instead.
   */
  readonly enableMultiTabIndexedDbPersistence?: boolean;
  /**
   * Whether to use an IndexedDB cache for Firestore. `false` uses the memory cache. `true` uses the multi-tab manager unless
   * {@link enableMultiTabIndexedDbPersistence} is `false`.
   *
   * When neither flag is set, the memory cache is used.
   *
   * @deprecated Use firestorePersistence instead.
   */
  readonly enableIndexedDbPersistence?: boolean;
  /**
   * Optional persistent cache setting to pass to the Firestore cache.
   *
   * Applies to the `'single-tab'` and `'multi-tab'` {@link firestorePersistence} modes. Ignored for `'off'`.
   */
  readonly persistentCacheSettings?: Omit<PersistentCacheSettings, 'tabManager'>;
  /**
   * Web Push certificate public key (Firebase console → Cloud Messaging → Web configuration).
   *
   * Set per Firebase project. Required for push notifications; without it the push device state is `disabled`.
   */
  readonly vapidKey?: Maybe<string>;
}

/**
 * Input for {@link resolveDbxFirebaseFirestorePersistence}.
 */
export type ResolveDbxFirebaseFirestorePersistenceInput = Pick<DbxFirebaseAppOptions, 'firestorePersistence' | 'enableIndexedDbPersistence' | 'enableMultiTabIndexedDbPersistence'>;

/**
 * Resolves the {@link DbxFirebaseFirestorePersistence} mode from the app options.
 *
 * Precedence:
 * 1. `firestorePersistence` when set.
 * 2. `enableIndexedDbPersistence: false` resolves to `'off'`.
 * 3. `enableIndexedDbPersistence: true` resolves to `'multi-tab'`, or `'single-tab'` when `enableMultiTabIndexedDbPersistence` is `false`.
 * 4. `enableMultiTabIndexedDbPersistence` on its own resolves to `'multi-tab'` (`true`) or `'single-tab'` (`false`).
 * 5. Otherwise `'off'`.
 *
 * @param options - The app options to resolve the mode from.
 * @returns The resolved persistence mode.
 *
 * @example
 * ```ts
 * resolveDbxFirebaseFirestorePersistence({}); // 'off'
 * resolveDbxFirebaseFirestorePersistence({ enableIndexedDbPersistence: false, enableMultiTabIndexedDbPersistence: true }); // 'off'
 * resolveDbxFirebaseFirestorePersistence({ firestorePersistence: 'single-tab' }); // 'single-tab'
 * ```
 */
export function resolveDbxFirebaseFirestorePersistence(options: ResolveDbxFirebaseFirestorePersistenceInput): DbxFirebaseFirestorePersistence {
  // the resolver is the one place that still reads the deprecated flags
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const { firestorePersistence, enableIndexedDbPersistence, enableMultiTabIndexedDbPersistence } = options;
  let result: DbxFirebaseFirestorePersistence;

  if (firestorePersistence != null) {
    result = firestorePersistence;
  } else if (enableIndexedDbPersistence === false) {
    result = 'off';
  } else if (enableIndexedDbPersistence === true || enableMultiTabIndexedDbPersistence != null) {
    result = enableMultiTabIndexedDbPersistence === false ? 'single-tab' : 'multi-tab';
  } else {
    result = 'off';
  }

  return result;
}
