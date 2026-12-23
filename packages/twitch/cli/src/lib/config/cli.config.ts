import { SUGGESTED_CLI_LOOPBACK_REDIRECT_PORT, buildCliPaths } from '@dereekb/dbx-cli';
import { type Maybe, type WebsiteUrl } from '@dereekb/util';
import { join } from 'node:path';

/**
 * The binary name of the Twitch CLI. Derives its config directory (`~/.twitch-cli`).
 */
export const TWITCH_CLI_NAME = 'twitch-cli';

/**
 * Where to register the application `auth login` authorizes.
 */
export const TWITCH_DEVELOPER_CONSOLE_URL: WebsiteUrl = 'https://dev.twitch.tv/console/apps';

export const TWITCH_CLI_CLIENT_ID_ENV_VAR = 'TWITCH_CLIENT_ID';
export const TWITCH_CLI_CLIENT_SECRET_ENV_VAR = 'TWITCH_CLIENT_SECRET';

/**
 * Env var naming the file to save the token to when `--token-file` is not given.
 */
export const TWITCH_CLI_TOKEN_FILE_ENV_VAR = 'TWITCH_TOKEN_FILE';

/**
 * Redirect URI `auth login` uses by default. It must be registered on the Twitch application as an OAuth Redirect URL.
 */
export const DEFAULT_TWITCH_CLI_REDIRECT_URI: WebsiteUrl = `http://localhost:${SUGGESTED_CLI_LOOPBACK_REDIRECT_PORT}/callback`;

/**
 * Resolves the file the token is saved to: the flag, then `TWITCH_TOKEN_FILE`, then `~/.twitch-cli/token.json`.
 *
 * @param tokenFile - The `--token-file` flag, when given.
 * @returns The file path.
 */
export function twitchCliTokenFilePath(tokenFile: Maybe<string>): string {
  return tokenFile || process.env[TWITCH_CLI_TOKEN_FILE_ENV_VAR] || join(buildCliPaths({ cliName: TWITCH_CLI_NAME }).configDir, 'token.json');
}

/**
 * Reads an env var, ignoring the `placeholder` value a workspace `.env` template carries.
 *
 * @param envVar - The variable's name.
 * @returns The value, or undefined when it is unset, empty or a placeholder.
 */
export function readTwitchCliEnv(envVar: string): Maybe<string> {
  const value = process.env[envVar];
  return value && value !== 'placeholder' ? value : undefined;
}
