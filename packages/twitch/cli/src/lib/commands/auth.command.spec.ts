import { type TwitchUserToken } from '@dereekb/twitch';
import { type Maybe } from '@dereekb/util';
import { type Server, createServer } from 'node:http';
import { type AddressInfo } from 'node:net';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TWITCH_CLI_REDIRECT_URI } from '../config/cli.config';
import { buildAuthLoginContext, handleAuthLogin, parseTwitchCliFeatures } from './auth.command';

const openedUrls = vi.hoisted(() => [] as string[]);
const onOpen = vi.hoisted(() => ({ current: undefined as undefined | ((url: string) => void) }));

vi.mock('@dereekb/dbx-cli', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // never opens a real browser: the spec plays the browser's part
  openUrlInBrowser: async ({ url }: { readonly url: string }) => {
    openedUrls.push(url);
    onOpen.current?.(url);
    return true;
  },
  // nobody pastes anything
  promptLine: ({ signal }: { readonly signal?: AbortSignal }) =>
    new Promise<string>((_, reject) => {
      signal?.addEventListener('abort', () => reject(new Error('cancelled')));
    })
}));

beforeEach(() => {
  vi.stubEnv('TWITCH_CLIENT_ID', 'placeholder');
  vi.stubEnv('TWITCH_CLIENT_SECRET', 'placeholder');
  vi.stubEnv('TWITCH_TOKEN_FILE', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('parseTwitchCliFeatures()', () => {
  it('should default to every feature', () => {
    expect(parseTwitchCliFeatures(undefined)).toEqual(['polls', 'predictions', 'clips', 'vod-clips', 'chat']);
  });

  it('should parse a list', () => {
    expect(parseTwitchCliFeatures('chat, polls')).toEqual(['chat', 'polls']);
  });

  it('should reject unknown and missing features', () => {
    expect(() => parseTwitchCliFeatures('chat,whispers')).toThrow('unknown feature "whispers"');
    expect(() => parseTwitchCliFeatures(' ')).toThrow('no feature given');
  });
});

describe('buildAuthLoginContext()', () => {
  it('should ignore placeholder credentials and use the defaults', () => {
    const ctx = buildAuthLoginContext({});

    expect(ctx.clientId).toBeUndefined();
    expect(ctx.clientSecret).toBeUndefined();
    expect(ctx.redirectUri).toBe(DEFAULT_TWITCH_CLI_REDIRECT_URI);
    expect(ctx.tokenFilePath).toMatch(/\.twitch-cli[\\/]token\.json$/);
    expect(ctx.listenForMs).toBe(300_000);
  });

  it('should prefer flags over env vars', () => {
    vi.stubEnv('TWITCH_CLIENT_ID', 'env-id');
    vi.stubEnv('TWITCH_CLIENT_SECRET', 'env-secret');
    vi.stubEnv('TWITCH_TOKEN_FILE', '/env/token.json');

    expect(buildAuthLoginContext({})).toMatchObject({ clientId: 'env-id', clientSecret: 'env-secret', tokenFilePath: '/env/token.json' });
    expect(buildAuthLoginContext({ clientId: 'flag-id', clientSecret: 'flag-secret', tokenFile: '/flag/token.json' })).toMatchObject({ clientId: 'flag-id', clientSecret: 'flag-secret', tokenFilePath: '/flag/token.json' });
  });

  it('should reject an invalid duration', () => {
    expect(() => buildAuthLoginContext({ listenFor: 'soon' })).toThrow('--listen-for');
  });
});

describe('handleAuthLogin()', () => {
  let directory: string;
  let twitch: Server;
  let stdout: string[];

  /**
   * Reserves a free port for the redirect listener.
   *
   * @returns The port.
   */
  async function freePort(): Promise<number> {
    const server = createServer();
    await new Promise<void>((resolve) => {
      server.listen(0, () => resolve());
    });
    const { port } = server.address() as AddressInfo;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    return port;
  }

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'twitch-cli-spec-'));
    openedUrls.length = 0;
    stdout = [];
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      stdout.push(String(chunk));
      return true;
    });
    vi.spyOn(console, 'log').mockImplementation((line) => {
      stdout.push(String(line));
    });

    twitch = createServer((req, res) => {
      const isToken = req.url?.startsWith('/auth/token');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(isToken ? { access_token: 'access-1', refresh_token: 'refresh-1', scope: ['user:read:chat'], expires_in: 14400 } : { client_id: 'client', login: 'streamer', user_id: '123', scopes: ['user:read:chat'], expires_in: 14400 }));
    });
    await new Promise<void>((resolve) => {
      twitch.listen(0, () => resolve());
    });
    vi.stubEnv('TWURPLE_MOCK_API_PORT', String((twitch.address() as AddressInfo).port));
  });

  afterEach(async () => {
    onOpen.current = undefined;
    twitch.closeAllConnections();
    await new Promise<void>((resolve) => {
      twitch.close(() => resolve());
    });
    await rm(directory, { recursive: true, force: true });
  });

  function redirectBack(changeState?: Maybe<string>) {
    onOpen.current = (url) => {
      const params = new URL(url).searchParams;
      const redirect = new URL(params.get('redirect_uri') as string);
      redirect.searchParams.set('code', 'the-code');
      redirect.searchParams.set('state', changeState ?? (params.get('state') as string));
      void fetch(redirect);
    };
  }

  it('should catch the redirect, save the token, and print neither token nor secret', async () => {
    const tokenFile = join(directory, 'token.json');
    redirectBack();

    await handleAuthLogin({ clientId: 'client', clientSecret: 'super-secret', features: 'chat', redirectUri: `http://localhost:${await freePort()}/callback`, tokenFile });

    expect(new URL(openedUrls[0]).searchParams.get('scope')).toBe('user:read:chat');
    expect(JSON.parse(await readFile(tokenFile, 'utf8')) as TwitchUserToken).toMatchObject({ userId: '123', accessToken: 'access-1', refreshToken: 'refresh-1' });

    const output = stdout.join('');
    expect(output).toContain('"userName":"streamer"');
    expect(output).not.toMatch(/access-1|refresh-1|super-secret/);
  });

  it('should reject a redirect with another state and save nothing', async () => {
    const tokenFile = join(directory, 'token.json');
    redirectBack('forged');

    await expect(handleAuthLogin({ clientId: 'client', clientSecret: 'super-secret', redirectUri: `http://localhost:${await freePort()}/callback`, tokenFile })).rejects.toThrow(/state/i);
    await expect(readFile(tokenFile)).rejects.toThrow('ENOENT');
  });
});
