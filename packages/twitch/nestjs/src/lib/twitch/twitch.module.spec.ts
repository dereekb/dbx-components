import { Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { StaticAuthProvider } from '@twurple/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TwitchEventSubService } from '../eventsub/twitch.eventsub.service';
import { TwitchApi } from './twitch.api';
import { TwitchServiceConfig } from './twitch.config';
import { appTwitchModuleMetadata } from './twitch.module';

@Module(appTwitchModuleMetadata())
class TestTwitchModule {}

const authProvider = new StaticAuthProvider('provider-client', 'token');

@Module(appTwitchModuleMetadata({ providers: [{ provide: TwitchServiceConfig, useFactory: async () => ({ twitch: { authProvider, userId: '123' } }) }] }))
class TestTwitchAuthProviderModule {}

describe('appTwitchModuleMetadata()', () => {
  beforeEach(() => {
    vi.stubEnv('TWITCH_CLIENT_ID', 'placeholder');
    vi.stubEnv('TWITCH_ACCESS_TOKEN', 'placeholder');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should compile with placeholder credentials', async () => {
    const nest = await Test.createTestingModule({ imports: [TestTwitchModule] }).compile();
    const api = nest.get(TwitchApi);

    expect(api.config.twitch.clientId).toBe('placeholder');
    expect(api.polls).toBe(api.apiClient.polls);
    expect(api.predictions).toBe(api.apiClient.predictions);
    expect(api.clips).toBe(api.apiClient.clips);
    expect(api.users).toBe(api.apiClient.users);
    expect(api.eventSub).toBe(api.apiClient.eventSub);
    await nest.close();
  });

  it('should use the TwitchServiceConfig an app provides', async () => {
    const nest = await Test.createTestingModule({ imports: [TestTwitchAuthProviderModule] }).compile();
    const api = nest.get(TwitchApi);

    expect(api.config.twitch.authProvider).toBe(authProvider);
    expect(await api.getTokenUserId()).toBe('123');
    await nest.close();
  });

  it('should not start the EventSub listener until it is used, and stop it with the module', async () => {
    const nest = await Test.createTestingModule({ imports: [TestTwitchModule] }).compile();
    await nest.init();

    const service = nest.get(TwitchEventSubService);
    expect(service.isActive).toBe(false);

    // starting with no subscription opens no connection
    const { listener } = service;
    expect(listener.isActive).toBe(true);
    expect(service.isActive).toBe(true);

    await nest.close();
    expect(listener.isActive).toBe(false);
    expect(service.isActive).toBe(false);
  });
});
