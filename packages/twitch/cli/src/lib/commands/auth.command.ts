import { parseDurationStringToMilliseconds } from '@dereekb/date';
import { type LoopbackRedirectCapture, openUrlInBrowser, outputResult, parseLoopbackRedirectUri, parsePastedRedirect, promptLine, startLoopbackRedirectCapture, wrapCommandHandler } from '@dereekb/dbx-cli';
import { ALL_TWITCH_FEATURES, type TwitchClientId, type TwitchClientSecret, type TwitchFeature, type TwitchOAuthScope, exchangeTwitchAuthorizationCode, isTwitchFeature, twitchOAuthAuthorizeUrlFactory, twitchScopesForFeatures, twitchTokenFileCache } from '@dereekb/twitch';
import { type Maybe, type WebsiteUrl, generateOAuthState, noop } from '@dereekb/util';
import { type Argv, type CommandModule } from 'yargs';
import { DEFAULT_TWITCH_CLI_REDIRECT_URI, TWITCH_CLI_CLIENT_ID_ENV_VAR, TWITCH_CLI_CLIENT_SECRET_ENV_VAR, TWITCH_CLI_TOKEN_FILE_ENV_VAR, TWITCH_DEVELOPER_CONSOLE_URL, readTwitchCliEnv, twitchCliTokenFilePath } from '../config/cli.config';

/**
 * Default time `auth login` waits for the browser redirect before only the paste prompt remains. Long enough for a
 * first sign-in with two-factor authentication.
 */
const DEFAULT_AUTH_LOGIN_LISTEN_FOR = '5m';

/**
 * The subset of `auth login`'s parsed argv the flow reads.
 */
export interface AuthLoginArgv {
  readonly clientId?: string;
  readonly clientSecret?: string;
  readonly features?: string;
  readonly redirectUri?: string;
  readonly tokenFile?: string;
  readonly switchAccount?: boolean;
  readonly open?: boolean;
  readonly listen?: boolean;
  readonly listenFor?: string;
}

export interface AuthLoginContext {
  readonly clientId: Maybe<TwitchClientId>;
  readonly clientSecret: Maybe<TwitchClientSecret>;
  readonly redirectUri: WebsiteUrl;
  readonly scopes: readonly TwitchOAuthScope[];
  readonly tokenFilePath: string;
  readonly listenForMs: number;
}

/**
 * Parses the `--features` flag.
 *
 * @param features - The comma-separated features. Every feature when omitted.
 * @returns The features.
 * @throws {Error} When a feature is unknown, or none is given.
 */
export function parseTwitchCliFeatures(features: Maybe<string>): readonly TwitchFeature[] {
  let result: readonly TwitchFeature[] = ALL_TWITCH_FEATURES;

  if (features != null) {
    const names = features
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x.length > 0);
    const unknown = names.filter((x) => !isTwitchFeature(x));

    if (names.length === 0 || unknown.length > 0) {
      const problem = unknown.length > 0 ? `unknown feature "${unknown.join(', ')}"` : 'no feature given';
      throw new Error(`--features: ${problem}. Choose from: ${ALL_TWITCH_FEATURES.join(', ')}.`);
    }

    result = names.filter(isTwitchFeature);
  }

  return result;
}

/**
 * Resolves the parsed `auth login` argv: each flag, then its env var, then its default.
 *
 * @param argv - Parsed options for the run.
 * @returns The resolved context.
 * @throws {Error} When `--features` or `--listen-for` is invalid.
 */
export function buildAuthLoginContext(argv: AuthLoginArgv): AuthLoginContext {
  const listenFor = argv.listenFor ?? DEFAULT_AUTH_LOGIN_LISTEN_FOR;
  const listenForMs = parseDurationStringToMilliseconds(listenFor);

  if (!(listenForMs > 0)) {
    throw new Error(`--listen-for: invalid duration "${listenFor}". Use formats like "5m" or "90s".`);
  }

  return {
    clientId: argv.clientId || readTwitchCliEnv(TWITCH_CLI_CLIENT_ID_ENV_VAR),
    clientSecret: argv.clientSecret || readTwitchCliEnv(TWITCH_CLI_CLIENT_SECRET_ENV_VAR),
    redirectUri: argv.redirectUri || DEFAULT_TWITCH_CLI_REDIRECT_URI,
    scopes: twitchScopesForFeatures(parseTwitchCliFeatures(argv.features)),
    tokenFilePath: twitchCliTokenFilePath(argv.tokenFile),
    listenForMs
  };
}

/**
 * Prompts for a missing client id or secret. The questions go to stderr so stdout stays the JSON result.
 *
 * @param ctx - The resolved login context.
 * @returns The application's credentials.
 * @throws {Error} When a value is missing and cannot be prompted for, or is left empty.
 */
async function resolveAuthLoginClient(ctx: AuthLoginContext): Promise<{ readonly clientId: TwitchClientId; readonly clientSecret: TwitchClientSecret }> {
  let { clientId, clientSecret } = ctx;

  if (!(clientId && clientSecret) && !process.stdin.isTTY) {
    throw new Error(`No Twitch application to log in with. Set ${TWITCH_CLI_CLIENT_ID_ENV_VAR} and ${TWITCH_CLI_CLIENT_SECRET_ENV_VAR}, or pass --client-id and --client-secret (register an application at ${TWITCH_DEVELOPER_CONSOLE_URL}).`);
  }

  if (!clientId) {
    process.stderr.write(`Twitch client ID (from ${TWITCH_DEVELOPER_CONSOLE_URL}): `);
    clientId = (await promptLine({ question: '' })).trim();
  }

  if (!clientSecret) {
    process.stderr.write('Twitch client secret: ');
    clientSecret = (await promptLine({ question: '', mask: true })).trim();
  }

  if (!clientId || !clientSecret) {
    throw new Error('A client id and client secret are both required to log in.');
  }

  return { clientId, clientSecret };
}

/**
 * Starts the listener that catches the redirect, when the redirect URI allows it and the port is free.
 *
 * @param redirectUri - The redirect URI to listen on.
 * @returns The listener, or undefined when the redirect has to be pasted instead.
 */
async function startAuthLoginCapture(redirectUri: WebsiteUrl): Promise<Maybe<LoopbackRedirectCapture>> {
  const target = parseLoopbackRedirectUri({ redirectUri });
  let capture: Maybe<LoopbackRedirectCapture>;

  if (target) {
    try {
      capture = await startLoopbackRedirectCapture({ target, successMessage: 'Twitch login complete. You can close this tab and return to your terminal.' });
    } catch (e) {
      process.stderr.write(`${(e as Error).message} Paste the redirect URL instead.\n`);
    }
  } else {
    process.stderr.write(`"${redirectUri}" is not a local address with a port, so the redirect cannot be caught. Paste the redirect URL instead.\n`);
  }

  return capture;
}

/**
 * Waits for the redirect: from the listener, or pasted when the browser cannot reach this machine.
 *
 * @param capture - The started listener, when there is one.
 * @param listenForMs - How long to wait on the listener before only the prompt remains.
 * @returns The redirect URL, or whatever was pasted.
 */
async function waitForAuthLoginRedirect(capture: Maybe<LoopbackRedirectCapture>, listenForMs: number): Promise<string> {
  const controller = new AbortController();
  let result: string;

  if (capture) {
    process.stderr.write(`Waiting for the redirect to ${capture.redirectUri} ... (or paste the redirect URL here)\n`);

    const redirected = capture.waitForRedirect(listenForMs);
    const pasted = promptLine({ question: '', signal: controller.signal });

    // whichever source loses is abandoned, so its rejection is expected
    redirected.catch(noop);
    pasted.catch(noop);

    try {
      result = await Promise.race([redirected, pasted]);
    } catch (e) {
      // the listener timed out; the prompt is still open
      process.stderr.write(`${(e as Error).message}\n`);
      result = await pasted;
    } finally {
      controller.abort();
    }
  } else {
    process.stderr.write('Paste the redirect URL here: ');
    result = await promptLine({ question: '' });
  }

  return result;
}

/**
 * Runs `auth login`: opens the authorize URL, catches the redirect, exchanges the code, and saves the token.
 *
 * @param argv - Parsed options for the run.
 * @returns Resolves once the token is saved and the result is printed.
 */
export async function handleAuthLogin(argv: AuthLoginArgv): Promise<void> {
  const ctx = buildAuthLoginContext(argv);
  const { redirectUri, scopes, tokenFilePath, listenForMs } = ctx;
  const { clientId, clientSecret } = await resolveAuthLoginClient(ctx);
  const state = generateOAuthState();
  const authorizeUrl = twitchOAuthAuthorizeUrlFactory({ clientId, redirectUri, scopes })({ state, forceVerify: argv.switchAccount });
  const capture = argv.listen === false ? undefined : await startAuthLoginCapture(redirectUri);
  let redirect: string;

  try {
    process.stderr.write(`Authorization URL:\n  ${authorizeUrl}\n`);

    if (argv.open !== false && !(await openUrlInBrowser({ url: authorizeUrl }))) {
      process.stderr.write('Could not open a browser. Open the URL above by hand.\n');
    }

    redirect = await waitForAuthLoginRedirect(capture, listenForMs);
  } finally {
    // a listener left open would keep the process running
    await capture?.close();
  }

  const { code } = parsePastedRedirect({ pasted: redirect, expectedState: state });
  const { token, userName } = await exchangeTwitchAuthorizationCode({ clientId, clientSecret, code, redirectUri });

  await twitchTokenFileCache({ filePath: tokenFilePath }).update(token);
  outputResult({ loggedIn: true, userId: token.userId, userName, scopes: token.scope, tokenFile: tokenFilePath });
}

const authLoginCommand: CommandModule = {
  command: 'login',
  describe: 'Authorize in the browser and save a token that refreshes itself',
  builder: (yargs: Argv) =>
    yargs
      .option('client-id', { type: 'string', defaultDescription: `${TWITCH_CLI_CLIENT_ID_ENV_VAR}, otherwise prompted`, describe: `Client ID of your Twitch application (from ${TWITCH_DEVELOPER_CONSOLE_URL})` })
      .option('client-secret', { type: 'string', defaultDescription: `${TWITCH_CLI_CLIENT_SECRET_ENV_VAR}, otherwise prompted`, describe: 'Client secret of your Twitch application. Prefer the env var or the prompt: a flag stays in your shell history.' })
      .option('features', { type: 'string', defaultDescription: 'all', describe: `Comma-separated features to authorize (${ALL_TWITCH_FEATURES.join(',')})` })
      .option('redirect-uri', { type: 'string', default: DEFAULT_TWITCH_CLI_REDIRECT_URI, describe: 'Redirect URI. It must be registered on the Twitch application.' })
      .option('token-file', { type: 'string', defaultDescription: `${TWITCH_CLI_TOKEN_FILE_ENV_VAR}, otherwise ~/.twitch-cli/token.json`, describe: 'File to save the token to. Gitignore it when it is inside a repository.' })
      .option('switch-account', { type: 'boolean', default: false, describe: 'Ask for consent again, so you can pick another Twitch account' })
      .option('open', { type: 'boolean', default: true, describe: 'Open the authorization URL in the default browser. Use --no-open to only print it.' })
      .option('listen', { type: 'boolean', default: true, describe: 'Catch the browser redirect. Use --no-listen to paste it by hand, such as over SSH.' })
      .option('listen-for', { type: 'string', default: DEFAULT_AUTH_LOGIN_LISTEN_FOR, describe: 'How long to wait for the redirect (e.g. 5m, 90s)' })
      .example([
        ['$0 auth login', 'Log in with every feature'],
        ['$0 auth login --features chat', 'Only allow reading chat'],
        ['$0 auth login --token-file .tmp/twitch-token.json', 'Save the token next to a project']
      ]),
  handler: wrapCommandHandler<any>((argv) => handleAuthLogin(argv))
};

export const AUTH_COMMAND: CommandModule = {
  command: 'auth',
  describe: 'Log in to Twitch',
  builder: (yargs: Argv) => yargs.command(authLoginCommand).demandCommand(1, 'Please specify an auth subcommand.'),
  handler: noop
};
