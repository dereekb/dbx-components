import { type ConfigService } from '@nestjs/config';
import { StaticAuthProvider } from '@twurple/auth';
import { describe, expect, it } from 'vitest';
import { TwitchServiceConfig } from './twitch.config';
import { twitchServiceConfigFactory } from './twitch.module';

describe('TwitchServiceConfig.assertValidConfig()', () => {
  it('should accept both modes', () => {
    TwitchServiceConfig.assertValidConfig({ twitch: { clientId: 'client', accessToken: 'token' } });
    TwitchServiceConfig.assertValidConfig({ twitch: { authProvider: new StaticAuthProvider('client', 'token') } });
  });

  it('should require a client id and an access token', () => {
    expect(() => TwitchServiceConfig.assertValidConfig({ twitch: { clientId: '', accessToken: 'token' } })).toThrow('client id');
    expect(() => TwitchServiceConfig.assertValidConfig({ twitch: { clientId: 'client', accessToken: '' } })).toThrow('access token');
  });
});

describe('twitchServiceConfigFactory()', () => {
  const configService = (env: Record<string, string>) => ({ get: (key: string) => env[key] }) as unknown as ConfigService;

  it('should read the environment variables', () => {
    expect(twitchServiceConfigFactory(configService({ TWITCH_CLIENT_ID: 'client', TWITCH_ACCESS_TOKEN: 'token' }))).toEqual({ twitch: { clientId: 'client', accessToken: 'token' } });
  });

  it('should throw when one is missing', () => {
    expect(() => twitchServiceConfigFactory(configService({ TWITCH_CLIENT_ID: 'client' }))).toThrow('access token');
  });
});
