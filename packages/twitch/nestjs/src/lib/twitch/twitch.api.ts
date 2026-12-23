import { type CreateTwitchClipAndWaitParams, type CreateTwitchClipFromVodAndWaitParams, type TwitchTokenUserIdLoader, createTwitchClipAndWait, createTwitchClipFromVodAndWait, twitchAuthProvider, twitchTokenUserIdLoader } from '@dereekb/twitch';
import { Inject, Injectable } from '@nestjs/common';
import { ApiClient, type HelixClip } from '@twurple/api';
import { TwitchServiceConfig } from './twitch.config';

/**
 * Injectable service that wraps the Twurple `ApiClient`.
 *
 * Call Twurple directly through its namespaces, such as `twitchApi.polls.createPoll(...)`.
 */
@Injectable()
export class TwitchApi {
  /**
   * The underlying Twurple client.
   */
  readonly apiClient: ApiClient;

  /**
   * Loads the id of the token's user, who is the default broadcaster and chat reader. Looked up once.
   */
  readonly getTokenUserId: TwitchTokenUserIdLoader;

  constructor(@Inject(TwitchServiceConfig) readonly config: TwitchServiceConfig) {
    const { twitch, apiConfig } = config;

    this.apiClient = new ApiClient({ ...apiConfig, authProvider: twitchAuthProvider(twitch) });
    this.getTokenUserId = twitchTokenUserIdLoader({ apiClient: this.apiClient, userId: twitch.userId });
  }

  // MARK: Accessors
  get polls(): ApiClient['polls'] {
    return this.apiClient.polls;
  }

  get predictions(): ApiClient['predictions'] {
    return this.apiClient.predictions;
  }

  get clips(): ApiClient['clips'] {
    return this.apiClient.clips;
  }

  get users(): ApiClient['users'] {
    return this.apiClient.users;
  }

  get eventSub(): ApiClient['eventSub'] {
    return this.apiClient.eventSub;
  }

  // MARK: Clips
  /**
   * Creates a clip of a live stream and waits until it is available.
   *
   * @param params - The clip to create, and how long to wait for it.
   * @returns The created clip.
   * @throws {TwitchClipCreationTimeoutError} When the clip is still missing after the timeout.
   */
  createClipAndWait(params: CreateTwitchClipAndWaitParams): Promise<HelixClip> {
    return createTwitchClipAndWait(this.apiClient, params);
  }

  /**
   * Creates a clip from a VOD and waits until it is available.
   *
   * @param params - The clip to create, and how long to wait for it.
   * @returns The created clip.
   * @throws {TwitchClipCreationTimeoutError} When the clip is still missing after the timeout.
   */
  createClipFromVodAndWait(params: CreateTwitchClipFromVodAndWaitParams): Promise<HelixClip> {
    return createTwitchClipFromVodAndWait(this.apiClient, params);
  }
}
