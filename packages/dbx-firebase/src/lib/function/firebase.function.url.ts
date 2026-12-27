import { type Functions } from 'firebase/functions';
import { type Maybe, type WebsiteUrl } from '@dereekb/util';

/**
 * Config of {@link dbxFirebaseFunctionUrl}.
 */
export interface DbxFirebaseFunctionUrlConfig {
  /**
   * The functions of the app. It knows the project, and the region or the domain of the app.
   */
  readonly functions: Pick<Functions, 'app' | 'region' | 'customDomain'>;
  /**
   * Where the functions emulator is, such as `DbxFirebaseEmulatorService.functionsEmulatorOrigin`. None = the functions are not emulated.
   */
  readonly emulatorOrigin?: Maybe<WebsiteUrl>;
  /**
   * The name of the function.
   */
  readonly name: string;
}

/**
 * Returns the address that the Firebase SDK calls a function at.
 *
 * The SDK keeps it to itself, and waits for its tokens before it sends anything. A page that closes cannot wait, so it has to send the
 * request on its own.
 *
 * @param config - The functions of the app, and the name of one.
 * @returns The address. None = the app names no project.
 *
 * @example
 * ```ts
 * const url = dbxFirebaseFunctionUrl({ functions: inject(FIREBASE_FUNCTIONS_TOKEN), emulatorOrigin: inject(DbxFirebaseEmulatorService).functionsEmulatorOrigin, name: 'callModel' });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function dbxFirebaseFunctionUrl(config: DbxFirebaseFunctionUrlConfig): Maybe<WebsiteUrl> {
  const {
    functions: { app, region, customDomain },
    emulatorOrigin,
    name
  } = config;
  const { projectId } = app.options;
  let result: Maybe<WebsiteUrl>;

  if (emulatorOrigin != null) {
    result = projectId ? `${emulatorOrigin}/${projectId}/${region}/${name}` : undefined;
  } else if (customDomain != null) {
    result = `${customDomain}/${name}`;
  } else if (projectId) {
    result = `https://${region}-${projectId}.cloudfunctions.net/${name}`;
  }

  return result;
}
