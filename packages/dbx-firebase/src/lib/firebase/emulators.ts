import { type Maybe, type WebsiteUrl } from '@dereekb/util';

export interface DbxFirebaseEmulatorConfig {
  /**
   * Port to target.
   */
  readonly port: number;
  /**
   * Defaults to localhost if not provided.
   */
  readonly host?: string;
}

export interface DbxFirebaseEmulatorsConfig {
  /**
   * Whether or not to enable the emulators.
   *
   * Defaults to false.
   */
  readonly useEmulators?: boolean | undefined;
  /**
   * Default host to target. Defaults to localhost if not provided.
   */
  readonly host?: string | undefined;
  /**
   * emulator UI configuration
   */
  readonly ui?: DbxFirebaseEmulatorConfig | undefined;
  /**
   * Auth emulator configuration
   */
  readonly auth?: DbxFirebaseEmulatorConfig | undefined;
  /**
   * Firestore emulator configuration
   */
  readonly firestore?: DbxFirebaseEmulatorConfig | undefined;
  /**
   * Firestore emulator configuration
   */
  readonly storage?: DbxFirebaseEmulatorConfig | undefined;
  /**
   * Functions emulator configuration
   */
  readonly functions?: DbxFirebaseEmulatorConfig | undefined;
  /**
   * Database emulator configuration
   */
  readonly database?: DbxFirebaseEmulatorConfig | undefined;
  /**
   * Whether or not to rewrite 0.0.0.0 to localhost for hosts used by the browser. Defaults to true.
   */
  readonly allow0000ToLocalhost?: boolean | undefined;
}

export abstract class DbxFirebaseParsedEmulatorsConfig implements DbxFirebaseEmulatorsConfig {
  abstract readonly useEmulators: boolean;
  readonly host?: string | undefined;
  /**
   * Fix used by some components to allow changing 0.0.0.0 to localhost. Defaults to true.
   */
  readonly allow0000ToLocalhost?: boolean | undefined;
  readonly ui?: Required<DbxFirebaseEmulatorConfig> | undefined;
  readonly auth?: Required<DbxFirebaseEmulatorConfig> | undefined;
  readonly firestore?: Required<DbxFirebaseEmulatorConfig> | undefined;
  readonly storage?: Required<DbxFirebaseEmulatorConfig> | undefined;
  readonly functions?: Required<DbxFirebaseEmulatorConfig> | undefined;
  readonly database?: Required<DbxFirebaseEmulatorConfig> | undefined;
}

/**
 * Returns the host the BROWSER should use to reach an emulator: `0.0.0.0` (the bind-all address the emulators listen on)
 * is rewritten to `localhost` unless `allow0000ToLocalhost` is `false`.
 *
 * Firebase Auth's redirect flow needs this: its emulator iframe must be same-site with the app or the browser partitions
 * its storage and getRedirectResult() silently returns null.
 *
 * @param host - The configured emulator host.
 * @param allow0000ToLocalhost - Whether the rewrite is allowed. Defaults to true.
 * @returns The host to use from the browser.
 *
 * @example
 * ```ts
 * dbxFirebaseEmulatorBrowserHost('0.0.0.0'); // 'localhost'
 * ```
 */
export function dbxFirebaseEmulatorBrowserHost(host: string, allow0000ToLocalhost?: Maybe<boolean>): string {
  return host === '0.0.0.0' && allow0000ToLocalhost !== false ? 'localhost' : host;
}

/**
 * Returns the origin (`http://host:port`) the BROWSER should use to reach an emulator.
 *
 * @param emulator - The parsed emulator config.
 * @param allow0000ToLocalhost - Whether the 0.0.0.0 rewrite is allowed. Defaults to true.
 * @returns The emulator origin.
 *
 * @example
 * ```ts
 * dbxFirebaseEmulatorBrowserOrigin({ host: '0.0.0.0', port: 9903 }); // 'http://localhost:9903'
 * ```
 */
export function dbxFirebaseEmulatorBrowserOrigin(emulator: Required<DbxFirebaseEmulatorConfig>, allow0000ToLocalhost?: Maybe<boolean>): WebsiteUrl {
  return `http://${dbxFirebaseEmulatorBrowserHost(emulator.host, allow0000ToLocalhost)}:${emulator.port}`;
}
