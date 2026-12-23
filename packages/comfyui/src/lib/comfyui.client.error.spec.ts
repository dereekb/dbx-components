import { describe, expect, it } from 'vitest';
import { FAKE_COMFY_BASE_URL, type FakeComfyBehaviour, fakeComfyDeadProxyAnswer, fakeComfyHtmlPageAnswer, fakeComfyRedirectAnswer, fakeComfyTokenEchoAnswer, makeFakeComfyBox } from '@dereekb/comfyui/test';
import { type ComfyClient, type ComfyClientConfig, makeComfyClient } from './comfyui.client';
import { type ComfyError, type ComfyFailure } from './comfyui.error';

const TOKEN = 'spec-token-0123456789';

class HostError extends Error {}

const mapError = (error: ComfyError) => new HostError(`host: ${error.message}`, { cause: error });

function thrownBy(work: () => unknown): Error {
  let thrown: unknown;

  try {
    work();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(HostError);
  return thrown as Error;
}

function failureOf(error: Error): ComfyFailure {
  return (error.cause as ComfyError).failure;
}

describe('mapError', () => {
  const run = (client: ComfyClient) => client.run({ graph: {}, timeoutMs: 0 });
  const queue = (client: ComfyClient) => client.queue();

  const cases: ReadonlyArray<{ readonly kind: ComfyFailure['kind']; readonly behaviour: FakeComfyBehaviour; readonly config?: Partial<ComfyClientConfig>; readonly call: (client: ComfyClient) => Promise<unknown>; readonly message: string }> = [
    { kind: 'token', behaviour: {}, config: { token: 'wrong', tokenSource: 'COMFY_TOKEN' }, call: queue, message: `ComfyUI at ${FAKE_COMFY_BASE_URL} refused the token from COMFY_TOKEN` },
    { kind: 'token', behaviour: {}, config: { token: 'wrong' }, call: queue, message: `ComfyUI at ${FAKE_COMFY_BASE_URL} refused the token` },
    { kind: 'token', behaviour: {}, config: { token: '' }, call: queue, message: `ComfyUI at ${FAKE_COMFY_BASE_URL} wants a token and none is set` },
    { kind: 'unreachable', behaviour: { answer: fakeComfyDeadProxyAnswer }, call: queue, message: `ComfyUI does not answer at ${FAKE_COMFY_BASE_URL} (its proxy answered 502)` },
    { kind: 'redirected', behaviour: { answer: fakeComfyRedirectAnswer('http://elsewhere.test') }, call: queue, message: `${FAKE_COMFY_BASE_URL} answers with a redirect, which is not followed: the token goes to no other address` },
    { kind: 'http', behaviour: { answer: fakeComfyTokenEchoAnswer }, call: queue, message: 'ComfyUI /queue answered 500: boom Bearer <token>' },
    { kind: 'http', behaviour: { answer: () => ({ status: 500, body: 'x'.repeat(1000) }) }, call: queue, message: `ComfyUI /queue answered 500: ${'x'.repeat(300)}` },
    { kind: 'not-comfyui', behaviour: { answer: fakeComfyHtmlPageAnswer }, call: queue, message: `what answers at ${FAKE_COMFY_BASE_URL} is not ComfyUI: /queue is not JSON` },
    { kind: 'prompt-refused', behaviour: { refusal: { error: 'no' } }, call: run, message: 'ComfyUI refused the prompt: no' },
    { kind: 'prompt-failed', behaviour: { promptError: { exceptionType: 'ValueError', message: '' } }, call: run, message: "ComfyUI's prompt failed: ValueError: no message" },
    { kind: 'prompt-timeout', behaviour: { neverEnds: true }, call: run, message: "ComfyUI's prompt did not finish in 0 s" },
    { kind: 'queue-busy', behaviour: { busyPolls: 1 }, call: (client) => client.waitForEmptyQueue({ timeoutMs: 0 }), message: 'ComfyUI is still busy after 0 s: nothing was sent' }
  ];

  it.each(cases)('should turn $kind into the error of the host: $message', async ({ kind, behaviour, config, call, message }) => {
    const box = makeFakeComfyBox({ token: TOKEN, behaviour });
    const client = makeComfyClient({ baseUrl: box.baseUrl, token: TOKEN, fetch: box.fetch, mapError, now: () => 0, ...config });
    const error = await call(client).then(
      () => new Error('it worked'),
      (thrown: unknown) => thrown as Error
    );
    expect(error).toBeInstanceOf(HostError);
    expect(error.message).toBe(`host: ${message}`);
    expect(failureOf(error).kind).toBe(kind);
  });

  it('should get the errors of a bad address and a bad token, and neither shows the value', () => {
    const addressError = "host: ComfyUI's address is not an http(s) URL";
    const refusals = [
      { config: { baseUrl: TOKEN }, message: addressError, failure: { kind: 'address', problem: 'not-http' } },
      { config: { baseUrl: `ftp://${TOKEN}/comfy` }, message: addressError, failure: { kind: 'address', problem: 'not-http' } },
      { config: { baseUrl: `http://me:${TOKEN}@box/comfy` }, message: "host: ComfyUI's address has a login in it: give the address alone, and the token on its own", failure: { kind: 'address', problem: 'has-login' } },
      { config: { baseUrl: 'http://box/comfy', token: `${TOKEN}\nx`, tokenSource: 'COMFY_TOKEN' }, message: 'host: the ComfyUI token from COMFY_TOKEN has a space or a character a header cannot carry', failure: { kind: 'token', problem: 'unsendable' } }
    ];

    refusals.forEach(({ config, message, failure }) => {
      const error = thrownBy(() => makeComfyClient({ ...config, mapError }));
      expect(error.message).toBe(message);
      expect(failureOf(error)).toEqual(failure);
      expect(`${error.stack} ${(error.cause as Error).stack}`).not.toContain(TOKEN);
    });
  });
});

describe('the token', () => {
  it('should be removed however the answer quotes it, and before the message is cut', async () => {
    const token = 'a"b/c+0123456789';
    const body = [JSON.stringify({ token }), encodeURIComponent(token), 'x'.repeat(230), token, token].join(' ');
    const box = makeFakeComfyBox({ behaviour: { answer: () => ({ status: 500, body }) } });
    const error = await makeComfyClient({ baseUrl: box.baseUrl, token, fetch: box.fetch })
      .queue()
      .catch((thrown: unknown) => thrown as ComfyError);
    const shown = `${(error as ComfyError).message} ${JSON.stringify((error as ComfyError).failure)}`;
    expect(shown).not.toContain('0123456789');
    expect(shown).toContain('{"token":"<token>"} <token> x');
    expect((error as ComfyError).message).not.toMatch(/a"b/u);
  });

  it('should leave the words of the package alone when it is short', async () => {
    const box = makeFakeComfyBox({ token: 'right' });
    const error = await makeComfyClient({ baseUrl: box.baseUrl, token: 'tok', fetch: box.fetch })
      .queue()
      .catch((thrown: unknown) => thrown as ComfyError);
    expect(error).toMatchObject({ message: `ComfyUI at ${FAKE_COMFY_BASE_URL} refused the token`, failure: { kind: 'token', problem: 'refused', answer: { body: 'unauthorized Bearer <token>' } } });
  });
});
