import { afterEach, describe, expect, it } from 'vitest';
import { type ComfyGraph, makeComfyClient } from '@dereekb/comfyui';
import { fakeComfyDeadProxyAnswer, fakeComfyHtmlPageAnswer, fakeComfyRedirectAnswer, fakeComfyTokenEchoAnswer } from './comfyui.test.answer';
import { FAKE_COMFY_OTHER_PROMPT_TEXT, FAKE_COMFY_PNG, makeFakeComfyBox } from './comfyui.test.box';
import { startFakeComfyServer } from './comfyui.test.server';
import { type FakeComfyBox, type FakeComfyBoxConfig, type FakeComfyView } from './comfyui.test.type';

const TOKEN = 'fake-token';
const CLASS_TYPES = ['LoadImage', 'SaveImage', 'PreviewImage', 'SaveGLB', 'SaveAudioMP3', 'SaveVideo', 'PreviewAny'];
const GRAPH: ComfyGraph = Object.fromEntries(CLASS_TYPES.map((class_type, index) => [String(index), { class_type, inputs: {}, _meta: { title: class_type } }]));

const stops: (() => Promise<void>)[] = [];

const WAYS_IN: ReadonlyArray<{ readonly name: string; readonly start: (config?: FakeComfyBoxConfig) => Promise<FakeComfyBox> }> = [
  { name: 'makeFakeComfyBox()', start: async (config) => makeFakeComfyBox(config) },
  {
    name: 'startFakeComfyServer()',
    start: async (config) => {
      const server = await startFakeComfyServer(config);
      stops.push(server.stop);
      return server;
    }
  }
];

afterEach(async () => {
  await Promise.all(stops.splice(0).map((stop) => stop()));
});

describe.each(WAYS_IN)('$name', ({ start }) => {
  const get = async (box: FakeComfyBox, path: string, headers: Record<string, string> = {}) => box.fetch(`${box.baseUrl}${path}`, { method: 'GET', headers });

  it('should answer for each node that saves or previews', async () => {
    const box = await start({ startedAt: 5, finishedAt: 9 });
    const { outputs, timings } = await makeComfyClient({ baseUrl: box.baseUrl, fetch: box.fetch, clientId: 'c-1', now: () => 0 }).run({ graph: GRAPH });
    const file = (id: number, extension: string, type = 'output') => [{ filename: `p-1-${id}_00001_.${extension}`, subfolder: '', type }];

    expect(outputs).toEqual({ '1': { images: file(1, 'png') }, '2': { images: file(2, 'png', 'temp') }, '3': { '3d': file(3, 'glb') }, '4': { audio: file(4, 'flac') }, '5': { images: file(5, 'mp4') }, '6': { text: [''] } });
    expect(timings).toEqual({ queueMs: 5, gpuMs: 4 });
    expect(box.submissions).toEqual([{ promptId: 'p-1', graph: GRAPH, clientId: 'c-1' }]);
    expect(box.requests.map(({ text }) => text == null)).toEqual([false, true]);
    expect(box.routes).toEqual(['POST /prompt', 'GET /history/p-1']);
  });

  it('should answer the outputs and files of the spec, and say which node a file came from', async () => {
    const views: FakeComfyView[] = [];
    const box = await start({
      outputsOf: ({ graph }) => (graph['1'] == null ? undefined : { '1': { images: [{ filename: 'a.png', subfolder: 'here', type: 'output' }] } }),
      fileOf: (view) => {
        views.push(view);
        return view.filename === 'a.png' ? 'content' : undefined;
      }
    });
    const client = makeComfyClient({ baseUrl: box.baseUrl, fetch: box.fetch });
    const { outputs } = await client.run({ graph: GRAPH });
    const own = await client.run({ graph: { '7': { class_type: 'SaveImage', inputs: {} } } });

    expect(new TextDecoder().decode(await client.download(outputs['1']?.images?.[0] ?? { filename: 'none' }))).toBe('content');
    expect(views[0]).toEqual({ filename: 'a.png', subfolder: 'here', type: 'output', submission: box.submissions[0], nodeId: '1', title: 'SaveImage' });
    expect(await client.download(own.outputs['7']?.images?.[0] ?? { filename: 'none' })).toEqual(FAKE_COMFY_PNG);
    await expect(client.download({ filename: 'none' })).rejects.toThrow('answered 404');
    expect(views[2]).toEqual({ filename: 'none', subfolder: '', type: 'output' });
  });

  it('should want its token on every route, and quote the wrong one', async () => {
    const box = await start({ token: TOKEN });
    const refused = await get(box, '/queue', { authorization: 'Bearer other' });
    expect([refused.status, await refused.text()]).toEqual([401, 'unauthorized Bearer other']);
    expect((await get(box, '/queue', { Authorization: `Bearer ${TOKEN}` })).status).toBe(200);
    expect((await get(box, '/interrupt', { authorization: `Bearer ${TOKEN}` })).status).toBe(404);
  });

  it("should hold someone else's prompt while it is busy, and count again when it is told how to behave", async () => {
    const box = await start({ behaviour: { busyPolls: 1 } });
    const isBusy = async () => (await (await get(box, '/queue')).text()).includes(FAKE_COMFY_OTHER_PROMPT_TEXT);
    expect([await isBusy(), await isBusy()]).toEqual([true, false]);
    box.behaviour = { busyPolls: 1 };
    expect(box.behaviour).toEqual({ busyPolls: 1 });
    expect([await isBusy(), await isBusy()]).toEqual([true, false]);
  });

  it('should answer as a dead proxy, another page, a redirect or an error that quotes the token', async () => {
    const box = await start({ token: TOKEN });
    const answerOf = async () => {
      const response = await box.fetch(`${box.baseUrl}/view?filename=a`, { method: 'GET', headers: { Authorization: 'Bearer quoted' }, redirect: 'manual' });
      return { status: response.status, location: response.headers.get('location'), text: await response.text() };
    };

    box.behaviour = { answer: fakeComfyDeadProxyAnswer };
    expect(await answerOf()).toEqual({ status: 502, location: null, text: 'bad gateway' });
    box.behaviour = { answer: fakeComfyHtmlPageAnswer };
    expect(await answerOf()).toEqual({ status: 200, location: null, text: '<html>hello</html>' });
    box.behaviour = { answer: fakeComfyRedirectAnswer('http://elsewhere.test') };
    expect(await answerOf()).toEqual({ status: 302, location: 'http://elsewhere.test/view?filename=a', text: '' });
    box.behaviour = { answer: fakeComfyTokenEchoAnswer };
    expect(await answerOf()).toEqual({ status: 500, location: null, text: 'boom Bearer quoted' });
  });

  it('should be aborted by the signal, before it answers and while the answer stalls', async () => {
    const box = await start({ behaviour: { answer: () => ({ body: 'half', stalls: true }) } });
    const reason = new Error('enough');
    await expect(box.fetch(`${box.baseUrl}/queue`, { method: 'GET', signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
    expect(box.requests).toEqual([]);

    const controller = new AbortController();
    const response = await box.fetch(`${box.baseUrl}/queue`, { method: 'GET', signal: controller.signal });
    setTimeout(() => controller.abort(reason), 5);
    await expect(response.text()).rejects.toBe(reason);
  });
});

describe('makeFakeComfyBox()', () => {
  it('should answer at its own address only', async () => {
    const { fetch } = makeFakeComfyBox();
    await expect(fetch('http://elsewhere.test/queue', { method: 'GET' })).rejects.toThrow(TypeError);
  });
});

describe('startFakeComfyServer()', () => {
  it('should answer under its prefix only', async () => {
    const server = await startFakeComfyServer();
    stops.push(server.stop);
    expect((await fetch(server.baseUrl.replace('/comfy', '/queue'))).status).toBe(404);
    expect(server.requests).toEqual([]);
  });
});
