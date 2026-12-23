import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type TwitchUserToken, twitchTokenFileCache } from './twitch.token';

describe('twitchTokenFileCache()', () => {
  const token: TwitchUserToken = { userId: '123', accessToken: 'access', refreshToken: 'refresh', scope: ['user:read:chat'], expiresIn: 14400, obtainmentTimestamp: 1 };
  let directory: string;
  let filePath: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'twitch-token-spec-'));
    filePath = join(directory, 'nested', 'token.json');
  });

  afterEach(() => rm(directory, { recursive: true, force: true }));

  it('should load nothing before a token is saved', async () => {
    expect(await twitchTokenFileCache({ filePath }).load()).toBeUndefined();
  });

  it('should save a token only the current OS user can read, and leave no temporary file', async () => {
    await twitchTokenFileCache({ filePath }).update(token);

    expect(await twitchTokenFileCache({ filePath }).load()).toEqual(token);
    expect((await stat(filePath)).mode & 0o777).toBe(0o600);
    expect(await readdir(join(directory, 'nested'))).toEqual(['token.json']);
  });

  it('should clear the saved token', async () => {
    const cache = twitchTokenFileCache({ filePath });
    await cache.update(token);
    await cache.clear();
    await cache.clear();

    expect(await cache.load()).toBeUndefined();
  });

  it('should reject a corrupt file without quoting its content', async () => {
    const corruptFilePath = join(directory, 'token.json');
    await writeFile(corruptFilePath, 'secret-value');

    const error = await twitchTokenFileCache({ filePath: corruptFilePath })
      .load()
      .catch((e: Error) => e);

    expect((error as Error).message).toContain('not valid JSON');
    expect((error as Error).message).not.toContain('secret-value');
    expect(await readFile(corruptFilePath, 'utf8')).toBe('secret-value');
  });
});
