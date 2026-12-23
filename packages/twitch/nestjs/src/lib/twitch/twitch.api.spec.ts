import { isUsableTwitchAccessToken } from '@dereekb/twitch';
import { Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TwitchEventSubService } from '../eventsub/twitch.eventsub.service';
import { TwitchApi } from './twitch.api';
import { appTwitchModuleMetadata } from './twitch.module';

/**
 * Live tests for the Twitch API.
 *
 * Skipped unless `TWITCH_CLIENT_ID` and a real `TWITCH_ACCESS_TOKEN` (a user token) are set, as in `.env.local`. These
 * flags opt in to more, each of which acts on the token user's own channel:
 *
 * - `TWITCH_TEST_PARTNER=true`: creates and ends a poll, and creates and cancels a prediction. Needs a Partner or Affiliate.
 * - `TWITCH_TEST_BROADCASTER_LIVE=true`: creates a clip. The channel must be live.
 * - `TWITCH_TEST_CHAT=true`: subscribes to the channel's chat.
 */
const isEnabled = (envVar: string) => process.env[envVar] === 'true';

/**
 * Longer than the clip helpers' own 60 second timeout, so a slow clip fails with their error.
 */
const LIVE_CLIP_TEST_TIMEOUT = 75_000;

const LIVE_CHAT_TEST_TIMEOUT = 30_000;

@Module(appTwitchModuleMetadata())
class TestTwitchModule {}

describe.runIf(isUsableTwitchAccessToken(process.env['TWITCH_ACCESS_TOKEN']))('twitch.api (live)', () => {
  let nest: TestingModule;
  let api: TwitchApi;
  let userId: string;

  beforeEach(async () => {
    nest = await Test.createTestingModule({ imports: [TestTwitchModule] }).compile();
    await nest.init();
    api = nest.get(TwitchApi);
    userId = await api.getTokenUserId();
  });

  afterEach(() => nest?.close());

  it('should find the token user', async () => {
    expect((await api.users.getUserById(userId))?.id).toBe(userId);
  });

  describe.runIf(isEnabled('TWITCH_TEST_PARTNER'))('polls and predictions', () => {
    it('should create and end a poll', async () => {
      const poll = await api.polls.createPoll(userId, { title: 'dbx-components test', choices: ['a', 'b'], duration: 15 });
      const ended = await api.polls.endPoll(userId, poll.id, false);

      expect(ended.id).toBe(poll.id);
      expect(ended.status).toBe('ARCHIVED');
    });

    it('should create and cancel a prediction', async () => {
      const prediction = await api.predictions.createPrediction(userId, { title: 'dbx-components test', outcomes: ['a', 'b'], autoLockAfter: 30 });
      const cancelled = await api.predictions.cancelPrediction(userId, prediction.id);

      expect(cancelled.id).toBe(prediction.id);
      expect(cancelled.status).toBe('CANCELED');
    });
  });

  describe.runIf(isEnabled('TWITCH_TEST_BROADCASTER_LIVE'))('createClipAndWait()', () => {
    it(
      'should create a clip of the live stream',
      async () => {
        const clip = await api.createClipAndWait({ clip: { channel: userId } });
        expect(clip.broadcasterId).toBe(userId);
      },
      LIVE_CLIP_TEST_TIMEOUT
    );
  });

  describe.runIf(isEnabled('TWITCH_TEST_CHAT'))('TwitchEventSubService', () => {
    it(
      "should subscribe to the token user's own chat",
      async () => {
        const service = nest.get(TwitchEventSubService);
        const created = new Promise<void>((resolve, reject) => {
          service.listener.onSubscriptionCreateSuccess(() => resolve());
          service.listener.onSubscriptionCreateFailure((_, error) => reject(error));
        });

        const subscription = await service.onChannelChatMessage({}, () => undefined);
        await created;
        subscription.stop();
      },
      LIVE_CHAT_TEST_TIMEOUT
    );
  });
});
