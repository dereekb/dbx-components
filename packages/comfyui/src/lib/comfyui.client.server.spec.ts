import { inspect } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeComfyDeadProxyAnswer, fakeComfyHtmlPageAnswer, fakeComfyRedirectAnswer, type FakeComfyBoxConfig, type FakeComfyServer, fakeComfyTokenEchoAnswer, startFakeComfyServer } from '@dereekb/comfyui/test';
import { type ComfyClientConfig, makeComfyClient } from './comfyui.client';
import { ComfyError } from './comfyui.error';

const TOKEN = 'spec-token-0123456789';

describe('makeComfyClient() over HTTP', () => {
  const servers: FakeComfyServer[] = [];

  async function start(config: FakeComfyBoxConfig = {}): Promise<FakeComfyServer> {
    const server = await startFakeComfyServer({ token: TOKEN, ...config });
    servers.push(server);
    return server;
  }

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => server.stop()));
  });

  // the global fetch, so everything goes over the wire
  const clientOn = ({ baseUrl }: FakeComfyServer, config: Partial<ComfyClientConfig> = {}) => makeComfyClient({ baseUrl, token: TOKEN, ...config });

  async function errorOf(work: Promise<unknown>): Promise<ComfyError> {
    const error = await work.then(
      () => new Error('it worked'),
      (thrown: unknown) => thrown
    );
    expect(error).toBeInstanceOf(ComfyError);
    return error as ComfyError;
  }

  it('should run a graph, with every byte whole both ways', async () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => index % 256);
    const server = await start({ fileOf: () => bytes });
    const client = clientOn(server);
    const { path } = await client.upload({ name: 'ü a.bin', bytes, mime: 'application/octet-stream', subfolder: 'here' });
    const { outputs } = await client.run({ graph: { '1': { class_type: 'LoadImage', inputs: { image: path } }, '2': { class_type: 'SaveImage', inputs: { images: ['1', 0] } } } });
    const file = outputs['2']?.images?.[0];

    expect(server.uploads).toEqual([{ name: 'ü a.bin', bytes, mime: 'application/octet-stream', subfolder: 'here', folder: 'input', overwrite: true }]);
    expect(server.submissions[0].graph['1'].inputs).toEqual({ image: 'here/ü a.bin' });
    expect(await client.download(file as NonNullable<typeof file>)).toEqual(bytes);
  });

  it('should refuse a redirect, and send its target nothing', async () => {
    const [server, elsewhere] = [await start(), await start()];
    server.behaviour = { answer: fakeComfyRedirectAnswer(elsewhere.baseUrl) };
    const error = await errorOf(clientOn(server).queue());
    expect(error.failure).toMatchObject({ kind: 'redirected', answer: { route: 'GET /queue', status: 302 } });
    expect((await errorOf(clientOn(server).run({ graph: {} }))).failure.kind).toBe('redirected');
    expect(elsewhere.requests).toEqual([]);
  });

  it('should say why nothing answers', async () => {
    const gone = await start();
    await gone.stop();
    const refused = await errorOf(clientOn(gone).queue());
    expect(refused.message).toMatch(new RegExp(String.raw`^ComfyUI does not answer at ${gone.baseUrl} \(.*ECONNREFUSED.*\)$`, 'u'));
    expect(refused.failure).toMatchObject({ kind: 'unreachable', route: 'GET /queue', timedOut: false });
    expect(refused.failure).not.toHaveProperty('answer');
    expect(refused.cause).toBeInstanceOf(TypeError);

    const server = await start({ behaviour: { answer: fakeComfyDeadProxyAnswer } });
    const dead = await errorOf(clientOn(server).queue());
    expect(dead.failure).toEqual({ kind: 'unreachable', route: 'GET /queue', reason: 'its proxy answered 502', timedOut: false, answer: { route: 'GET /queue', status: 502, body: 'bad gateway' } });

    server.behaviour = { answer: fakeComfyHtmlPageAnswer };
    expect((await errorOf(clientOn(server).queue())).failure.kind).toBe('not-comfyui');
  });

  it('should tell a missing token from a wrong one', async () => {
    const server = await start();
    expect((await errorOf(clientOn(server, { token: null }).queue())).failure).toMatchObject({ kind: 'token', problem: 'missing' });
    expect((await errorOf(clientOn(server, { token: 'wrong-token' }).queue())).failure).toMatchObject({ kind: 'token', problem: 'refused' });
  });

  it('should show the token nowhere when the box quotes it', async () => {
    const server = await start({ behaviour: { answer: fakeComfyTokenEchoAnswer } });
    const error = await errorOf(clientOn(server).run({ graph: {} }));
    expect(error.message).toBe('ComfyUI /prompt answered 500: boom Bearer <token>');
    expect(inspect(error, { depth: null })).not.toContain(TOKEN);

    server.behaviour = { answer: ({ authorization }) => ({ body: `<html>${authorization}</html>` }) };
    const page = await errorOf(clientOn(server).memory());
    expect(page.failure).toMatchObject({ kind: 'not-comfyui', answer: { body: '<html>Bearer <token></html>' } });
    expect(inspect(page, { depth: null })).not.toContain(TOKEN);
  });

  it('should hold its time limit until the body has arrived', async () => {
    const server = await start({ behaviour: { answer: () => ({ body: '{"queue_running":', stalls: true }) } });
    const error = await errorOf(clientOn(server, { requestTimeoutMs: 100 }).queue());
    expect(error.failure).toEqual({ kind: 'unreachable', route: 'GET /queue', reason: 'no answer in 0.1 s', timedOut: true });
    expect((await errorOf(clientOn(server, { transferTimeoutMs: 100 }).download({ filename: 'a.png' }))).failure).toMatchObject({ kind: 'unreachable', timedOut: true });
  });

  it('should stop a request on the signal of the caller', async () => {
    const reason = new Error('the user left');
    const controller = new AbortController();
    const server = await start({
      behaviour: {
        answer: () => {
          setTimeout(() => controller.abort(reason), 5);
          return { body: '{', stalls: true };
        }
      }
    });
    await expect(clientOn(server).queue({ signal: controller.signal })).rejects.toBe(reason);
  });
});
