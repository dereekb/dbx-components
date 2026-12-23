import { fakeComfyReplyBodyOf, makeFakeComfyHandler } from './comfyui.test.handler';
import { type FakeComfyBox, type FakeComfyBoxConfig, type FakeComfyFetch, type FakeComfyReply } from './comfyui.test.type';

export { FAKE_COMFY_OTHER_PROMPT_TEXT, FAKE_COMFY_PNG } from './comfyui.test.handler';

/**
 * The address of the fake without a socket. Nothing listens there.
 */
export const FAKE_COMFY_BASE_URL = 'http://comfyui.test/comfy';

function responseOf(reply: FakeComfyReply, signal: AbortSignal | undefined): Response {
  const content = fakeComfyReplyBodyOf(reply);
  let body: BodyInit = content;

  if (reply.stalls) {
    body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(typeof content === 'string' ? new TextEncoder().encode(content) : content);
        signal?.addEventListener('abort', () => controller.error(signal.reason), { once: true });
      }
    });
  }

  return new Response(body, { status: reply.status ?? 200, headers: { ...reply.headers } });
}

/**
 * Makes a fake ComfyUI that a client reaches through the box's own `fetch`, with no socket.
 *
 * @param config - What it holds and how it behaves.
 * @returns The fake.
 */
export function makeFakeComfyBox(config: FakeComfyBoxConfig = {}): FakeComfyBox {
  const handler = makeFakeComfyHandler(config);

  const fakeFetch: FakeComfyFetch = async (url, { method, headers, body, signal }) => {
    signal?.throwIfAborted();

    if (!url.startsWith(`${FAKE_COMFY_BASE_URL}/`)) {
      throw new TypeError('fetch failed', { cause: new Error(`nothing listens at ${url}`) });
    }

    const path = url.slice(FAKE_COMFY_BASE_URL.length);
    const authorization = new Headers(headers).get('authorization');
    const reply = await handler.handle({ method, path, route: `${method} ${path.split('?')[0]}`, ...(authorization == null ? {} : { authorization }), ...(typeof body === 'string' ? { text: body } : {}), ...(body instanceof FormData ? { form: body } : {}) });
    return responseOf(reply, signal);
  };

  return handler.boxOf({ baseUrl: FAKE_COMFY_BASE_URL, fetch: fakeFetch });
}
