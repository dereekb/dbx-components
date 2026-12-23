import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { type AddressInfo } from 'node:net';
import { buffer } from 'node:stream/consumers';
import { fakeComfyReplyBodyOf, makeFakeComfyHandler } from './comfyui.test.handler';
import { type FakeComfyBox, type FakeComfyBoxConfig, type FakeComfyRequest } from './comfyui.test.type';

/**
 * The path prefix ComfyUI is served under, as behind a proxy.
 */
const PATH_PREFIX = '/comfy';

/**
 * A fake ComfyUI that listens on 127.0.0.1.
 */
export interface FakeComfyServer extends FakeComfyBox {
  /**
   * Closes the server and every connection to it.
   */
  stop(): Promise<void>;
}

async function requestOf(incoming: IncomingMessage): Promise<FakeComfyRequest> {
  const { method = 'GET', url = '', headers } = incoming;
  const { authorization, 'content-type': contentType = '' } = headers;
  const bytes = new Uint8Array(await buffer(incoming));
  const path = url.slice(PATH_PREFIX.length);
  let body: Pick<FakeComfyRequest, 'form' | 'text'> = {};

  if (contentType.startsWith('multipart/form-data')) {
    // The platform's own parser reads the form.
    body = { form: await new Request('http://127.0.0.1/', { method, headers: { 'content-type': contentType }, body: bytes }).formData() };
  } else if (bytes.length > 0) {
    body = { text: new TextDecoder().decode(bytes) };
  }

  return { method, path, route: `${method} ${path.split('?')[0]}`, ...(authorization == null ? {} : { authorization }), ...body };
}

/**
 * Starts a fake ComfyUI on a free port of 127.0.0.1, for what only a real server shows: redirects, refused connections, and forms and bytes on the wire.
 *
 * @param config - What it holds and how it behaves.
 * @returns The fake. Stop it when the spec ends.
 */
export async function startFakeComfyServer(config: FakeComfyBoxConfig = {}): Promise<FakeComfyServer> {
  const handler = makeFakeComfyHandler(config);

  async function answer(incoming: IncomingMessage, response: ServerResponse): Promise<void> {
    const reply = incoming.url?.startsWith(`${PATH_PREFIX}/`) ? await handler.handle(await requestOf(incoming)) : { status: 404, body: `ComfyUI is under ${PATH_PREFIX}` };
    const content = fakeComfyReplyBodyOf(reply);
    response.writeHead(reply.status ?? 200, { ...reply.headers });

    if (reply.stalls) {
      response.write(content);
    } else {
      response.end(content);
    }
  }

  const server = createServer((incoming, response) => {
    answer(incoming, response).catch((error: unknown) => response.writeHead(500).end(String(error)));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const { port } = server.address() as AddressInfo;
  const box = handler.boxOf({ baseUrl: `http://127.0.0.1:${port}${PATH_PREFIX}`, fetch: (url, init) => fetch(url, init) });

  // Object.assign keeps the accessors of the box; a spread would freeze their values.
  return Object.assign(box, {
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      })
  });
}
