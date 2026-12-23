import { type AsyncValueCache, type Maybe } from '@dereekb/util';
import { type AccessTokenWithUserId } from '@twurple/auth';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * A user's saved Twitch token: the access token, its refresh token, scopes and expiry, and the user's id.
 */
export type TwitchUserToken = AccessTokenWithUserId;

/**
 * Where a {@link TwitchUserToken} is kept between runs. Use {@link twitchTokenFileCache}, or supply your own store.
 */
export type TwitchTokenCache = AsyncValueCache<TwitchUserToken>;

export interface TwitchTokenFileCacheConfig {
  /**
   * The JSON file to keep the token in. Its directory is created when missing.
   *
   * It holds live credentials: keep it outside of any repository, or gitignore it.
   */
  readonly filePath: string;
}

/**
 * Creates a {@link TwitchTokenCache} backed by a JSON file only the current OS user can read (mode 0600).
 *
 * Each save replaces the file in one step, so a crash mid-save cannot lose the refresh token.
 *
 * @param config - The file to keep the token in.
 * @returns The cache.
 */
export function twitchTokenFileCache(config: TwitchTokenFileCacheConfig): TwitchTokenCache {
  const { filePath } = config;

  return {
    load: async () => {
      let result: Maybe<TwitchUserToken>;

      try {
        result = JSON.parse(await readFile(filePath, 'utf8')) as TwitchUserToken;
      } catch (e) {
        if (e instanceof SyntaxError) {
          // eslint-disable-next-line preserve-caught-error -- the parser's own message can quote the file, which holds credentials
          throw new Error(`The Twitch token file "${filePath}" is not valid JSON. Delete it and log in again.`);
        } else if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw e;
        }
      }

      return result;
    },
    update: async (token) => {
      const temporaryFilePath = `${filePath}.${process.pid}.tmp`;

      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(temporaryFilePath, JSON.stringify(token, null, 2), { mode: 0o600 });
      await rename(temporaryFilePath, filePath);
    },
    clear: () => rm(filePath, { force: true })
  };
}
