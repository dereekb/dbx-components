import { type Milliseconds, MS_IN_SECOND, waitForMs } from '@dereekb/util';
import { type ApiClient, type HelixClip, type HelixClipCreateParams } from '@twurple/api';
import { BaseError } from 'make-error';
import { type TwitchClipId } from './twitch.type';

/**
 * The part of the Twurple `ApiClient` the clip helpers use.
 */
export type TwitchClipApiClient = Pick<ApiClient, 'clips'>;

/**
 * Parameters for creating a clip from a VOD. `vodOffset` is where the clip ENDS, so it must be at least `duration`.
 */
export type TwitchClipFromVodCreateParams = Parameters<ApiClient['clips']['createClipFromVod']>[0];

/**
 * How long to wait for a new clip by default. Twitch says to assume the creation failed when the clip is still missing
 * after this long.
 */
export const DEFAULT_TWITCH_CLIP_WAIT_TIMEOUT: Milliseconds = 60 * MS_IN_SECOND;

/**
 * How long to wait between checks for a new clip by default.
 */
export const DEFAULT_TWITCH_CLIP_WAIT_INTERVAL: Milliseconds = 2 * MS_IN_SECOND;

/**
 * Thrown when a created clip did not appear in time. Twitch most likely failed to create it.
 */
export class TwitchClipCreationTimeoutError extends BaseError {
  constructor(
    readonly clipId: TwitchClipId,
    readonly timeout: Milliseconds
  ) {
    super(`The Twitch clip "${clipId}" was not available after ${timeout}ms.`);
  }
}

export interface TwitchClipWaitParams {
  /**
   * How long to wait for the clip. Defaults to {@link DEFAULT_TWITCH_CLIP_WAIT_TIMEOUT}.
   */
  readonly timeout?: Milliseconds;
  /**
   * How long to wait between checks. Defaults to {@link DEFAULT_TWITCH_CLIP_WAIT_INTERVAL}.
   */
  readonly interval?: Milliseconds;
}

export interface WaitForTwitchClipParams extends TwitchClipWaitParams {
  readonly clipId: TwitchClipId;
}

/**
 * Waits until a created clip is available.
 *
 * Clip creation is asynchronous: Twitch returns the id before the clip exists.
 *
 * @param apiClient - The client to look the clip up with.
 * @param params - The clip, and how long to wait for it.
 * @returns The clip.
 * @throws {TwitchClipCreationTimeoutError} When the clip is still missing after the timeout.
 */
export async function waitForTwitchClip(apiClient: TwitchClipApiClient, params: WaitForTwitchClipParams): Promise<HelixClip> {
  const { clipId, timeout = DEFAULT_TWITCH_CLIP_WAIT_TIMEOUT, interval = DEFAULT_TWITCH_CLIP_WAIT_INTERVAL } = params;
  const deadline = Date.now() + timeout;
  let clip = await apiClient.clips.getClipById(clipId);

  while (!clip) {
    const remaining = deadline - Date.now();

    if (remaining <= 0) {
      throw new TwitchClipCreationTimeoutError(clipId, timeout);
    }

    // the last wait is cut short so the final check lands on the deadline
    await waitForMs(Math.min(interval, remaining));
    clip = await apiClient.clips.getClipById(clipId);
  }

  return clip;
}

export interface CreateTwitchClipAndWaitParams extends TwitchClipWaitParams {
  readonly clip: HelixClipCreateParams;
}

/**
 * Creates a clip of a live stream and waits until it is available. The broadcaster must be live.
 *
 * @param apiClient - The client to create the clip with. Needs `TWITCH_CLIP_SCOPES`.
 * @param params - The clip to create, and how long to wait for it.
 * @returns The created clip.
 * @throws {TwitchClipCreationTimeoutError} When the clip is still missing after the timeout.
 *
 * @example
 * ```ts
 * const clip = await createTwitchClipAndWait(apiClient, { clip: { channel: broadcasterId, title: 'Nice shot' } });
 * console.log(clip.url);
 * ```
 */
export async function createTwitchClipAndWait(apiClient: TwitchClipApiClient, params: CreateTwitchClipAndWaitParams): Promise<HelixClip> {
  const { clip, ...wait } = params;
  const clipId = await apiClient.clips.createClip(clip);
  return waitForTwitchClip(apiClient, { ...wait, clipId });
}

export interface CreateTwitchClipFromVodAndWaitParams extends TwitchClipWaitParams {
  readonly clip: TwitchClipFromVodCreateParams;
}

/**
 * Creates a clip from a VOD and waits until it is available.
 *
 * @param apiClient - The client to create the clip with. Needs one of `TWITCH_CLIP_FROM_VOD_SCOPES`.
 * @param params - The clip to create, and how long to wait for it.
 * @returns The created clip.
 * @throws {TwitchClipCreationTimeoutError} When the clip is still missing after the timeout.
 *
 * @example
 * ```ts
 * // the 30 seconds that end at 1:00:00
 * const clip = await createTwitchClipFromVodAndWait(apiClient, { clip: { channel: broadcasterId, vodId, vodOffset: 3600, duration: 30 } });
 * ```
 */
export async function createTwitchClipFromVodAndWait(apiClient: TwitchClipApiClient, params: CreateTwitchClipFromVodAndWaitParams): Promise<HelixClip> {
  const { clip, ...wait } = params;
  const clipId = await apiClient.clips.createClipFromVod(clip);
  return waitForTwitchClip(apiClient, { ...wait, clipId });
}
