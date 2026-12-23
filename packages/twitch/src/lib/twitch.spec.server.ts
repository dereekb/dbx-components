import { type Maybe } from '@dereekb/util';
import { createHash } from 'node:crypto';
import { type IncomingMessage, createServer } from 'node:http';
import { type AddressInfo } from 'node:net';
import { type Duplex } from 'node:stream';

/**
 * The env var that points Twurple's API, auth and EventSub WebSocket calls at a local server.
 */
const TWURPLE_MOCK_API_PORT_ENV_VAR = 'TWURPLE_MOCK_API_PORT';

/**
 * The GUID the WebSocket handshake appends to the client's key (RFC 6455).
 */
const WEBSOCKET_HANDSHAKE_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export interface TwitchSpecServerRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly authorization: Maybe<string>;
  readonly body: Maybe<any>;
}

export interface TwitchSpecServerResponse {
  readonly status?: number;
  readonly body?: unknown;
}

export interface TwitchSpecServer {
  /**
   * Every HTTP request received, in order.
   */
  readonly requests: TwitchSpecServerRequest[];
  /**
   * How many WebSocket connections were opened.
   */
  readonly socketCount: () => number;
  /**
   * Sends an EventSub message to every open WebSocket connection.
   */
  readonly send: (messageType: string, payload: unknown) => void;
  readonly close: () => Promise<void>;
}

/**
 * Starts a local stand-in for Twitch (HTTP and EventSub WebSocket) and points Twurple at it, so specs run the real
 * Twurple code without credentials.
 *
 * @param handleRequest - Answers each HTTP request.
 * @returns The running server. Close it after the test.
 */
export async function startTwitchSpecServer(handleRequest: (request: TwitchSpecServerRequest) => TwitchSpecServerResponse): Promise<TwitchSpecServer> {
  const requests: TwitchSpecServerRequest[] = [];
  const sockets = new Set<Duplex>();
  let socketCount = 0;

  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];

    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const text = Buffer.concat(chunks).toString('utf8');
      const request: TwitchSpecServerRequest = { method: req.method ?? 'GET', path: url.pathname, query: url.searchParams, authorization: req.headers.authorization, body: text ? JSON.parse(text) : undefined };

      requests.push(request);

      const { status = 200, body } = handleRequest(request);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(body == null ? undefined : JSON.stringify(body));
    });
  });

  function sendTo(socket: Duplex, messageType: string, payload: unknown) {
    const metadata = { message_id: `${messageType}-${Date.now()}`, message_type: messageType, message_timestamp: new Date().toISOString() };
    const data = Buffer.from(JSON.stringify({ metadata, payload }), 'utf8');
    const header = data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 0xff]);
    socket.write(Buffer.concat([header, data]));
  }

  server.on('upgrade', (req: IncomingMessage, socket: Duplex) => {
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}${WEBSOCKET_HANDSHAKE_GUID}`).digest('base64');

    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on('error', () => undefined);
    socket.on('close', () => sockets.delete(socket));
    socket.on('data', (frame: Buffer) => {
      // a close frame; nothing else the client sends matters here
      if ((frame[0] & 0x0f) === 0x8) {
        socket.end();
      }
    });

    sockets.add(socket);
    socketCount += 1;
    sendTo(socket, 'session_welcome', { session: { id: `session-${socketCount}`, status: 'connected', keepalive_timeout_seconds: 600, reconnect_url: null, connected_at: new Date().toISOString() } });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const previousPort = process.env[TWURPLE_MOCK_API_PORT_ENV_VAR];
  process.env[TWURPLE_MOCK_API_PORT_ENV_VAR] = String((server.address() as AddressInfo).port);

  return {
    requests,
    socketCount: () => socketCount,
    send: (messageType, payload) => sockets.forEach((socket) => sendTo(socket, messageType, payload)),
    close: async () => {
      if (previousPort == null) {
        delete process.env[TWURPLE_MOCK_API_PORT_ENV_VAR];
      } else {
        process.env[TWURPLE_MOCK_API_PORT_ENV_VAR] = previousPort;
      }

      sockets.forEach((socket) => socket.destroy());
      server.closeAllConnections();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  };
}
