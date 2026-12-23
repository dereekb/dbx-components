import { type TwitchChannelChatMessageHandler, type TwitchChannelChatMessageParams, type TwitchChatListener, twitchChatListener } from '@dereekb/twitch';
import { type Maybe } from '@dereekb/util';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { type EventSubSubscription } from '@twurple/eventsub-base';
import { type EventSubWsListener } from '@twurple/eventsub-ws';
import { TwitchApi } from '../twitch/twitch.api';

/**
 * Injectable service that receives Twitch events, such as chat messages, over an EventSub WebSocket.
 *
 * Nothing connects until the first subscription, so providing it costs nothing. It needs a long-running process: do not
 * subscribe from a serverless function.
 */
@Injectable()
export class TwitchEventSubService implements OnModuleDestroy {
  private readonly chatListener: TwitchChatListener;

  constructor(@Inject(TwitchApi) readonly twitchApi: TwitchApi) {
    this.chatListener = twitchChatListener({ apiClient: twitchApi.apiClient, userId: twitchApi.getTokenUserId, logger: new Logger('TwitchEventSubService') });
  }

  /**
   * The Twurple listener, started on first access. Use it to subscribe to any other EventSub type, such as
   * `onChannelPollBegin`.
   *
   * @returns The started listener.
   */
  get listener(): EventSubWsListener {
    return this.chatListener.listener;
  }

  /**
   * Whether the listener was started. Reading it does not start the listener.
   *
   * @returns True while the listener is active.
   */
  get isActive(): boolean {
    return this.chatListener.isActive;
  }

  /**
   * Subscribes to a channel's chat messages. Reads the token user's own channel by default.
   *
   * @param params - The channel and reader. Both default to the token's user.
   * @param handler - Called for each message. Chat is untrusted input.
   * @returns The subscription. Call its `stop()` to end it.
   *
   * @example
   * ```ts
   * const subscription = await twitchEventSubService.onChannelChatMessage({}, (message) => {
   *   console.log(`${message.chatterDisplayName}: ${message.messageText}`);
   * });
   * ```
   */
  onChannelChatMessage(params: Maybe<TwitchChannelChatMessageParams>, handler: TwitchChannelChatMessageHandler): Promise<EventSubSubscription> {
    return this.chatListener.onChannelChatMessage(params, handler);
  }

  onModuleDestroy(): void {
    this.chatListener.stop();
  }
}
