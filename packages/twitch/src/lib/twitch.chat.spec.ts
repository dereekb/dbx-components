import { ApiClient } from '@twurple/api';
import { StaticAuthProvider } from '@twurple/auth';
import { type EventSubChannelChatMessageEvent } from '@twurple/eventsub-base';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type TwitchChatListener, twitchChatListener } from './twitch.chat';
import { type TwitchSpecServer, type TwitchSpecServerRequest, type TwitchSpecServerResponse, startTwitchSpecServer } from './twitch.spec.server';

describe('twitchChatListener()', () => {
  const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
  let server: TwitchSpecServer;
  let chat: TwitchChatListener;
  let subscribeStatus: number;

  const subscription = (condition: unknown) => ({ id: 'sub-1', status: 'enabled', type: 'channel.chat.message', version: '1', condition, created_at: new Date().toISOString(), transport: { method: 'websocket', session_id: 'session-1' }, cost: 0 });

  function handleRequest({ method, path, body }: TwitchSpecServerRequest): TwitchSpecServerResponse {
    let result: TwitchSpecServerResponse;

    if (path === '/auth/validate') {
      result = { body: { client_id: 'client', login: 'streamer', user_id: '123', scopes: ['user:read:chat'], expires_in: 14400 } };
    } else if (path === '/eventsub/subscriptions' && method === 'POST') {
      result = subscribeStatus === 202 ? { status: 202, body: { data: [subscription(body.condition)], total: 1, total_cost: 0, max_total_cost: 10 } } : { status: subscribeStatus, body: { message: 'subscription missing proper authorization' } };
    } else {
      result = { status: 204 };
    }

    return result;
  }

  const subscribeRequests = () => server.requests.filter((x) => x.path === '/eventsub/subscriptions' && x.method === 'POST');

  function sendChatMessage(text: string) {
    server.send('notification', {
      subscription: subscription({ broadcaster_user_id: '123', user_id: '123' }),
      event: {
        broadcaster_user_id: '123',
        broadcaster_user_login: 'streamer',
        broadcaster_user_name: 'Streamer',
        chatter_user_id: '456',
        chatter_user_login: 'viewer',
        chatter_user_name: 'Viewer',
        message_id: 'message-1',
        message_type: 'text',
        message: { text, fragments: [{ type: 'text', text }] },
        badges: [],
        color: ''
      }
    });
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    subscribeStatus = 202;
    server = await startTwitchSpecServer(handleRequest);

    const quiet = { minLevel: 'critical' } as const;
    const apiClient = new ApiClient({ authProvider: new StaticAuthProvider('client', 'token'), logger: quiet });
    chat = twitchChatListener({ apiClient, logger, listenerConfig: { logger: quiet } });
  });

  afterEach(async () => {
    chat.stop();
    await server.close();
  });

  it('should not connect before the first subscription', () => {
    expect(chat.isActive).toBe(false);
    expect(server.socketCount()).toBe(0);
    expect(server.requests).toHaveLength(0);
  });

  it("should read the token user's own channel by default", async () => {
    const onMessage = vi.fn<(message: EventSubChannelChatMessageEvent) => void>();
    await chat.onChannelChatMessage(undefined, onMessage);
    expect(chat.isActive).toBe(true);

    await vi.waitFor(() => expect(subscribeRequests()).toHaveLength(1));
    expect(subscribeRequests()[0].body).toMatchObject({ type: 'channel.chat.message', condition: { broadcaster_user_id: '123', user_id: '123' }, transport: { method: 'websocket', session_id: 'session-1' } });

    // the listener only routes messages once it has read the subscribe response
    await vi.waitFor(() => {
      sendChatMessage('!intro');
      expect(onMessage).toHaveBeenCalled();
    });

    expect(onMessage.mock.calls[0][0]).toMatchObject({ messageText: '!intro', chatterId: '456', chatterName: 'viewer' });
  });

  it('should read the given channel as the given user without looking up the token user', async () => {
    await chat.onChannelChatMessage({ broadcaster: '789', user: '456' }, vi.fn());

    await vi.waitFor(() => expect(subscribeRequests()).toHaveLength(1));
    expect(subscribeRequests()[0].body.condition).toEqual({ broadcaster_user_id: '789', user_id: '456' });
  });

  it('should report a subscription Twitch refuses', async () => {
    subscribeStatus = 403;
    await chat.onChannelChatMessage({}, vi.fn());

    await vi.waitFor(() => expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Could not create the Twitch subscription')));
  });

  it('should report a revoked subscription', async () => {
    const created = vi.fn();
    chat.listener.onSubscriptionCreateSuccess(created);
    await chat.onChannelChatMessage({}, vi.fn());
    await vi.waitFor(() => expect(created).toHaveBeenCalled());

    server.send('revocation', { subscription: { ...subscription({ broadcaster_user_id: '123', user_id: '123' }), status: 'authorization_revoked' } });
    await vi.waitFor(() => expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('authorization_revoked')));
  });

  it('should stop, then connect again on the next use', async () => {
    await chat.onChannelChatMessage({}, vi.fn());
    await vi.waitFor(() => expect(subscribeRequests()).toHaveLength(1));

    chat.stop();
    expect(chat.isActive).toBe(false);

    expect(chat.listener.isActive).toBe(true);
    await vi.waitFor(() => expect(server.socketCount()).toBe(2));
  });

  it('should start the listener for any other EventSub type', () => {
    expect(chat.listener.isActive).toBe(true);
    expect(chat.listener).toBe(chat.listener);
    expect(server.socketCount()).toBe(0);
  });
});
