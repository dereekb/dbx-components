import { type Maybe } from '@dereekb/util';
import { type ApiClient } from '@twurple/api';
import { type EventSubChannelChatMessageEvent, type EventSubSubscription } from '@twurple/eventsub-base';
import { EventSubWsListener, type EventSubWsConfig } from '@twurple/eventsub-ws';
import { type TwitchTokenUserIdLoader, twitchTokenUserIdLoader } from './twitch.auth';
import { type TwitchLogger, twitchErrorMessage } from './twitch.log';
import { type TwitchBroadcasterId, type TwitchUserId } from './twitch.type';

export interface TwitchChatListenerConfig {
  /**
   * The client to subscribe with. Its token needs `TWITCH_CHAT_READ_SCOPES`.
   */
  readonly apiClient: ApiClient;
  /**
   * The token's user, or how to load them: the default broadcaster and chat reader. Looked up from the token when omitted.
   */
  readonly userId?: Maybe<TwitchUserId | TwitchTokenUserIdLoader>;
  /**
   * Where subscription failures, revocations and disconnects are reported. Defaults to the console.
   */
  readonly logger?: Maybe<TwitchLogger>;
  /**
   * Extra options for the Twurple listener, such as its own `logger` options.
   */
  readonly listenerConfig?: Maybe<Pick<EventSubWsConfig, 'logger' | 'url'>>;
}

export interface TwitchChannelChatMessageParams {
  /**
   * The channel to read. Defaults to the token's user.
   */
  readonly broadcaster?: Maybe<TwitchBroadcasterId>;
  /**
   * The user to read chat as. Defaults to the token's user, and the token must belong to them.
   */
  readonly user?: Maybe<TwitchUserId>;
}

/**
 * Called for each chat message.
 *
 * Chat is untrusted input. Match it against known values; never pass its text to a shell.
 */
export type TwitchChannelChatMessageHandler = (message: EventSubChannelChatMessageEvent) => void;

export interface TwitchChatListener {
  /**
   * The Twurple listener, started on first access. Use it to subscribe to any other EventSub type, such as
   * `onChannelPollBegin`.
   */
  readonly listener: EventSubWsListener;
  /**
   * Whether the listener was started and not stopped since. Reading it does not start the listener.
   */
  readonly isActive: boolean;
  /**
   * Subscribes to a channel's chat messages, starting the listener when needed.
   *
   * Resolves once the subscription is registered with the listener, which then connects and creates it on Twitch. A
   * failure to do so is logged, not thrown.
   *
   * Subscribe once per broadcaster and user: a second subscription to the same pair replaces the first.
   *
   * @param params - The channel and reader. Both default to the token's user.
   * @param handler - Called for each message. An error it throws is logged and does not end the subscription.
   * @returns The subscription. Call its `stop()` to end it.
   */
  onChannelChatMessage(params: Maybe<TwitchChannelChatMessageParams>, handler: TwitchChannelChatMessageHandler): Promise<EventSubSubscription>;
  /**
   * Disconnects from Twitch. The next use of the listener connects again, with the same subscriptions.
   */
  stop(): void;
}

/**
 * Creates a {@link TwitchChatListener} that reads chat over an EventSub WebSocket.
 *
 * Nothing connects until the first subscription. Twurple then keeps the connection alive, reconnects, and subscribes
 * again as needed, so this needs a long-running process rather than a serverless function.
 *
 * @param config - The client to subscribe with.
 * @returns The listener.
 *
 * @example
 * ```ts
 * const chat = twitchChatListener({ apiClient });
 *
 * await chat.onChannelChatMessage({}, (message) => {
 *   if (message.messageText === '!intro') {
 *     playIntro();
 *   }
 * });
 *
 * process.once('SIGINT', () => chat.stop());
 * ```
 */
export function twitchChatListener(config: TwitchChatListenerConfig): TwitchChatListener {
  const { apiClient, userId, logger: inputLogger, listenerConfig } = config;
  const logger = inputLogger ?? console;
  const loadTokenUserId = typeof userId === 'function' ? userId : twitchTokenUserIdLoader({ apiClient, userId });
  let current: Maybe<EventSubWsListener>;

  function createListener(): EventSubWsListener {
    const listener = new EventSubWsListener({ ...listenerConfig, apiClient });

    listener.onSubscriptionCreateFailure((subscription, error) => logger.error(`Could not create the Twitch subscription ${subscription.id}: ${twitchErrorMessage(error)}`));
    listener.onRevoke((subscription, status) => logger.warn(`Twitch revoked the subscription ${subscription.id}: ${status}`));
    listener.onUserSocketDisconnect((socketUserId, error) => {
      // no error means a requested disconnect, such as stop()
      if (error) {
        logger.warn(`The Twitch EventSub connection of user ${socketUserId} was lost: ${twitchErrorMessage(error)}`);
      }
    });

    return listener;
  }

  function startedListener(): EventSubWsListener {
    current ??= createListener();

    if (!current.isActive) {
      current.start();
    }

    return current;
  }

  return {
    get listener() {
      return startedListener();
    },
    get isActive() {
      return current?.isActive ?? false;
    },
    onChannelChatMessage: async (params, handler) => {
      const broadcaster = params?.broadcaster ?? (await loadTokenUserId());
      const user = params?.user ?? (await loadTokenUserId());
      return startedListener().onChannelChatMessage(broadcaster, user, handler);
    },
    stop: () => current?.stop()
  };
}
