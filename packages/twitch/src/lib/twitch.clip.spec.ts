import { type HelixClip } from '@twurple/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type TwitchClipApiClient, TwitchClipCreationTimeoutError, createTwitchClipAndWait, createTwitchClipFromVodAndWait, waitForTwitchClip } from './twitch.clip';

describe('twitch clips', () => {
  const clip = { id: 'clip-1' } as HelixClip;
  const createClip = vi.fn(async () => 'clip-1');
  const createClipFromVod = vi.fn(async () => 'clip-1');
  const getClipById = vi.fn<(id: string) => Promise<HelixClip | null>>();
  const apiClient = { clips: { createClip, createClipFromVod, getClipById } } as unknown as TwitchClipApiClient;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    getClipById.mockReset().mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('waitForTwitchClip()', () => {
    it('should return a clip that already exists without waiting', async () => {
      getClipById.mockResolvedValue(clip);

      expect(await waitForTwitchClip(apiClient, { clipId: 'clip-1' })).toBe(clip);
      expect(getClipById).toHaveBeenCalledTimes(1);
    });

    it('should check once per interval until the clip appears', async () => {
      const result = waitForTwitchClip(apiClient, { clipId: 'clip-1', interval: 1000 });

      await vi.advanceTimersByTimeAsync(999);
      expect(getClipById).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1);
      expect(getClipById).toHaveBeenCalledTimes(2);

      getClipById.mockResolvedValue(clip);
      await vi.advanceTimersByTimeAsync(1000);

      expect(await result).toBe(clip);
      expect(getClipById).toHaveBeenCalledTimes(3);
      expect(getClipById).toHaveBeenLastCalledWith('clip-1');
    });

    it('should throw when the clip does not appear in time', async () => {
      const result = waitForTwitchClip(apiClient, { clipId: 'clip-1', timeout: 2500, interval: 1000 }).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(2500);

      const error = await result;
      expect(error).toBeInstanceOf(TwitchClipCreationTimeoutError);
      expect(error).toMatchObject({ clipId: 'clip-1', timeout: 2500 });
      // at 0, 1000 and 2000, then once more at the deadline
      expect(getClipById).toHaveBeenCalledTimes(4);
    });

    it('should wait a minute by default', async () => {
      const onError = vi.fn();
      const result = waitForTwitchClip(apiClient, { clipId: 'clip-1' }).catch(onError);

      await vi.advanceTimersByTimeAsync(59_999);
      expect(onError).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      await result;
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  describe('createTwitchClipAndWait()', () => {
    it('should create the clip, then wait for it', async () => {
      const result = createTwitchClipAndWait(apiClient, { clip: { channel: '123', title: 'title' }, interval: 1000 });
      await vi.advanceTimersByTimeAsync(0);
      getClipById.mockResolvedValue(clip);
      await vi.advanceTimersByTimeAsync(1000);

      expect(await result).toBe(clip);
      expect(createClip).toHaveBeenCalledExactlyOnceWith({ channel: '123', title: 'title' });
    });
  });

  describe('createTwitchClipFromVodAndWait()', () => {
    it('should create the clip from the VOD, then wait for it', async () => {
      getClipById.mockResolvedValue(clip);

      expect(await createTwitchClipFromVodAndWait(apiClient, { clip: { channel: '123', vodId: 'vod-1', vodOffset: 60 } })).toBe(clip);
      expect(createClipFromVod).toHaveBeenCalledExactlyOnceWith({ channel: '123', vodId: 'vod-1', vodOffset: 60 });
      expect(createClip).not.toHaveBeenCalled();
    });
  });
});
