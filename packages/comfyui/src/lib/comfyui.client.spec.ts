import { describe, expect, it, vi } from 'vitest';
import { FAKE_COMFY_BASE_URL, FAKE_COMFY_OTHER_PROMPT_TEXT, FAKE_COMFY_PNG, type FakeComfyBoxConfig, makeFakeComfyBox } from '@dereekb/comfyui/test';
import { type ComfyClientConfig, makeComfyClient } from './comfyui.client';
import { ComfyError, type ComfyFailure, isComfyOutOfMemoryError } from './comfyui.error';
import { type ComfyGraph } from './comfyui.graph';

const TOKEN = 'spec-token-0123456789';

const GRAPH: ComfyGraph = {
  '1': { class_type: 'LoadImage', inputs: { image: 'here/a.png' } },
  '2': { class_type: 'PreviewAny', inputs: { source: ['1', 0] }, _meta: { title: 'Text' } },
  '3': { class_type: 'SaveImage', inputs: { images: ['1', 0] }, _meta: { title: 'Save' } }
};

/**
 * A fake box, and a client on it whose clock only moves when it sleeps.
 */
function setup(boxConfig: FakeComfyBoxConfig = {}, clientConfig: Partial<ComfyClientConfig> = {}) {
  const box = makeFakeComfyBox({ token: TOKEN, ...boxConfig });
  const clock = { now: 1000, sleeps: [] as number[] };
  const client = makeComfyClient({
    baseUrl: box.baseUrl,
    token: TOKEN,
    fetch: box.fetch,
    clientId: 'c-1',
    now: () => clock.now,
    sleep: async (ms) => {
      clock.sleeps.push(ms);
      clock.now += ms;
    },
    ...clientConfig
  });
  return { box, client, clock };
}

async function errorOf(work: Promise<unknown>): Promise<ComfyError> {
  const error = await work.then(
    () => new Error('it worked'),
    (thrown: unknown) => thrown
  );
  expect(error).toBeInstanceOf(ComfyError);
  return error as ComfyError;
}

describe('makeComfyClient()', () => {
  it('should use the global fetch, read at call time', async () => {
    const box = makeFakeComfyBox();
    const client = makeComfyClient({ baseUrl: `${box.baseUrl}//` });
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => box.fetch(url as string, init as Parameters<typeof box.fetch>[1]));

    try {
      expect(client.baseUrl).toBe(FAKE_COMFY_BASE_URL);
      expect(await client.queue()).toEqual({ running: 0, pending: 0 });
      expect(spy).toHaveBeenCalledWith(`${FAKE_COMFY_BASE_URL}/queue`, expect.objectContaining({ method: 'GET', redirect: 'manual', headers: {} }));
    } finally {
      spy.mockRestore();
    }
  });

  describe('run()', () => {
    it('should queue the graph with the token, look until it has finished, and answer what the nodes wrote', async () => {
      const { box, client, clock } = setup({ startedAt: 1300, finishedAt: 4300, behaviour: { pendingPolls: 2 } });
      const onSubmit = vi.fn();
      const run = await client.run({ graph: GRAPH, onSubmit });

      expect(box.routes).toEqual(['POST /prompt', 'GET /history/p-1', 'GET /history/p-1', 'GET /history/p-1']);
      expect(box.requests.every(({ authorization }) => authorization === `Bearer ${TOKEN}`)).toBe(true);
      expect(JSON.parse(box.requests[0].text as string)).toEqual({ prompt: GRAPH, client_id: 'c-1' });
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ promptId: 'p-1', submittedAt: 1000 });
      expect(clock.sleeps).toEqual([500, 500]);
      expect(run).toEqual({
        promptId: 'p-1',
        submittedAt: 1000,
        timings: { queueMs: 300, gpuMs: 3000 },
        outputs: { '2': { text: [''] }, '3': { images: [{ filename: 'p-1-3_00001_.png', subfolder: '', type: 'output' }] } }
      });
    });

    it('should send plain header names in a plain object', async () => {
      const box = makeFakeComfyBox();
      const fetch = vi.fn(box.fetch);
      await makeComfyClient({ baseUrl: box.baseUrl, token: TOKEN, fetch }).run({ graph: GRAPH });
      expect(fetch.mock.calls[0][1].headers).toEqual({ Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' });
    });

    it('should run part of a graph only when targets are named, and send the workflow for the picture', async () => {
      const { box, client } = setup();
      const workflow = { nodes: [], links: [] };
      const partial = await client.run({ graph: GRAPH, partialTargets: ['2'], workflow });
      await client.run({ graph: GRAPH, partialTargets: [] });

      expect(Object.keys(partial.outputs)).toEqual(['2']);
      expect(box.submissions[0]).toMatchObject({ partialTargets: ['2'], workflow });
      expect(JSON.parse(box.requests[0].text as string).extra_data).toEqual({ extra_pnginfo: { workflow } });
      expect(JSON.parse(box.requests[2].text as string)).toEqual({ prompt: GRAPH, client_id: 'c-1' });
    });

    it('should leave out the times the box does not tell, and never count below 0', async () => {
      expect((await setup().client.run({ graph: GRAPH })).timings).toEqual({});
      expect((await setup({ startedAt: 400, finishedAt: 900 }).client.run({ graph: GRAPH })).timings).toEqual({ queueMs: 0, gpuMs: 500 });
    });

    it('should tell which node failed and why', async () => {
      const { client } = setup({ behaviour: { promptError: { nodeId: '62', nodeType: 'KSampler', exceptionType: 'ValueError', message: 'bad picture\n' } } });
      const error = await errorOf(client.run({ graph: GRAPH, label: 'upscale' }));
      expect(error.message).toBe("ComfyUI's upscale failed: ValueError: bad picture");
      expect(error.failure).toEqual({ kind: 'prompt-failed', promptId: 'p-1', nodeId: '62', nodeType: 'KSampler', exceptionType: 'ValueError', exceptionMessage: 'bad picture', interrupted: false, outOfMemory: false });
      expect(isComfyOutOfMemoryError(error)).toBe(false);
    });

    it('should recognize the card running out of memory, on a host error too', async () => {
      const { client } = setup({ behaviour: { promptError: { exceptionType: 'torch.OutOfMemoryError', message: 'Allocation on device 0 would exceed allowed memory.' } } });
      const error = await errorOf(client.run({ graph: GRAPH }));
      expect(error.message).toBe("ComfyUI's prompt failed: torch.OutOfMemoryError: Allocation on device 0 would exceed allowed memory.");
      expect(isComfyOutOfMemoryError(error)).toBe(true);
      expect(isComfyOutOfMemoryError(new Error('the upscale failed', { cause: error }))).toBe(true);
      expect(isComfyOutOfMemoryError(new Error('out of memory'))).toBe(false);
      expect(isComfyOutOfMemoryError(undefined)).toBe(false);
    });

    it('should say when someone interrupted the prompt, or when the box gives no reason', async () => {
      const interrupted = await errorOf(setup({ behaviour: { interrupted: true } }).client.run({ graph: GRAPH }));
      expect(interrupted.message).toBe("ComfyUI's prompt failed: it was interrupted on the box");
      expect(interrupted.failure).toMatchObject({ interrupted: true, outOfMemory: false });

      const silent = setup();
      silent.box.behaviour = { answer: ({ route }) => (route.startsWith('GET /history/') ? { body: { 'p-1': { status: { status_str: 'error' } } } } : undefined) };
      expect((await errorOf(silent.client.run({ graph: GRAPH }))).message).toBe("ComfyUI's prompt failed: no execution_error message");
    });

    it('should tell why the box refused the prompt', async () => {
      const { box, client } = setup();
      const refusal = { error: { type: 'prompt_outputs_failed_validation', message: 'Prompt outputs failed validation', details: '' }, node_errors: { '70': { class_type: 'LoadImage', errors: [{ message: 'Value not in list', details: 'image' }] } } };
      box.behaviour = { refusal };
      const error = await errorOf(client.run({ graph: GRAPH, label: 'body estimate' }));
      expect(error.message).toBe('ComfyUI refused the body estimate: Prompt outputs failed validation; LoadImage 70: Value not in list: image');
      expect(error.failure).toEqual({ kind: 'prompt-refused', reason: 'Prompt outputs failed validation; LoadImage 70: Value not in list: image', answer: { route: 'POST /prompt', status: 400, body: JSON.stringify(refusal) } });

      box.behaviour = { refusal: 'no prompt' };
      expect((await errorOf(client.run({ graph: GRAPH }))).message).toBe('ComfyUI refused the prompt: no prompt');
    });

    it('should count an answer without a prompt id as a refusal', async () => {
      const { client } = setup({ behaviour: { answer: () => ({ body: { node_errors: {} } }) } });
      const error = await errorOf(client.run({ graph: GRAPH }));
      expect(error.message).toBe('ComfyUI refused the prompt: {"node_errors":{}}');
      expect(error.failure).toMatchObject({ kind: 'prompt-refused', answer: { status: 200 } });
    });

    it('should give up at its limit and leave the prompt queued', async () => {
      const { box, client, clock } = setup({ behaviour: { neverEnds: true } });
      const error = await errorOf(client.run({ graph: GRAPH, label: 'upscale', timeoutMs: 1200 }));
      expect(error.message).toBe("ComfyUI's upscale did not finish in 1 s");
      expect(error.failure).toEqual({ kind: 'prompt-timeout', promptId: 'p-1', timeoutMs: 1200 });
      expect(clock.sleeps).toEqual([500, 500, 200]);
      expect(new Set(box.routes)).toEqual(new Set(['POST /prompt', 'GET /history/p-1']));
    });

    it('should stop on the signal of the caller, with its own reason', async () => {
      const mapError = vi.fn((error: ComfyError) => error);
      const reason = new Error('the user left');
      const controller = new AbortController();
      const { box, client } = setup({ behaviour: { neverEnds: true } }, { mapError, sleep: () => new Promise(() => undefined) });
      const run = client.run({ graph: GRAPH, signal: controller.signal, onSubmit: () => setTimeout(() => controller.abort(reason), 5) });
      await expect(run).rejects.toBe(reason);

      const sent = box.requests.length;
      await expect(client.run({ graph: GRAPH, signal: controller.signal })).rejects.toBe(reason);
      await expect(client.queue({ signal: AbortSignal.abort('stop') })).rejects.toMatchObject({ message: 'the call to ComfyUI was aborted', cause: 'stop' });
      expect(box.requests.length).toBe(sent);
      expect(mapError).not.toHaveBeenCalled();
    });
  });

  describe('upload()', () => {
    const file = { name: 'a.jpg', bytes: Uint8Array.of(1, 2, 3), mime: 'image/jpeg' };

    it('should answer the path a loader node takes', async () => {
      const { box, client } = setup();
      expect(await client.upload({ ...file, subfolder: 'here' })).toEqual({ name: 'a.jpg', subfolder: 'here', folder: 'input', path: 'here/a.jpg' });
      expect((await client.upload({ ...file, subfolder: 'here', folder: 'temp' })).path).toBe('here/a.jpg [temp]');
      expect((await client.upload({ ...file, overwrite: false })).path).toBe('a.jpg');
      expect(box.uploads).toEqual([
        { ...file, subfolder: 'here', folder: 'input', overwrite: true },
        { ...file, subfolder: 'here', folder: 'temp', overwrite: true },
        { ...file, subfolder: '', folder: 'input', overwrite: false }
      ]);
    });

    it('should answer the name the box gave the file', async () => {
      const { client } = setup({ behaviour: { answer: () => ({ body: { name: 'a (1).jpg', subfolder: 'here', type: 'input' } }) } });
      expect(await client.upload({ ...file, subfolder: 'here' })).toMatchObject({ name: 'a (1).jpg', path: 'here/a (1).jpg' });
    });
  });

  it('download() should read a file a run wrote', async () => {
    const { box, client } = setup();
    const { outputs } = await client.run({ graph: GRAPH });
    const file = outputs['3']?.images?.[0];
    expect(await client.download(file as NonNullable<typeof file>)).toEqual(FAKE_COMFY_PNG);
    expect(box.requests.at(-1)?.path).toBe('/view?filename=p-1-3_00001_.png&subfolder=&type=output');
    expect((await errorOf(client.download({ filename: 'gone.png' }))).message).toBe('ComfyUI /view answered 404: no such file');
  });

  it('models() should list a folder', async () => {
    const { client } = setup({ models: { loras: ['a.safetensors', 'sub/b.safetensors'] } });
    expect(await client.models('loras')).toEqual(['a.safetensors', 'sub/b.safetensors']);
    expect((await errorOf(client.models('nowhere'))).failure).toEqual({ kind: 'http', answer: { route: 'GET /models/nowhere', status: 404, body: 'no such route' } });
  });

  it('memory() should tell the memory of the card and of the machine, or null', async () => {
    const card = { free: 3, total: 24 };
    const ram = { free: 40, total: 48 };
    expect(await setup({ memory: { card, ram } }).client.memory()).toEqual({ card, ram });
    expect(await setup({ memory: { card: null, ram: null } }).client.memory()).toEqual({ card: null, ram: null });
  });

  describe('the queue', () => {
    it('should be counted and never shown', async () => {
      const { box, client } = setup({ behaviour: { busyPolls: 1 } });
      expect(await client.queue()).toEqual({ running: 1, pending: 0 });
      expect(await client.queue()).toEqual({ running: 0, pending: 0 });

      // cut off on its way, the list of prompts is no JSON
      box.behaviour = { answer: () => ({ body: `{"queue_running":[[1,"${FAKE_COMFY_OTHER_PROMPT_TEXT}"` }) };
      const error = await errorOf(client.queue());
      expect(error.failure).toEqual({ kind: 'not-comfyui', answer: { route: 'GET /queue', status: 200, body: '' } });
      expect(`${error.stack} ${String(error.cause)}`).not.toContain(FAKE_COMFY_OTHER_PROMPT_TEXT);
    });

    it('waitForEmptyQueue() should wait until it is empty, and say once that it is busy', async () => {
      const { client, clock } = setup({ behaviour: { busyPolls: 2 } });
      const onBusy = vi.fn();
      await client.waitForEmptyQueue({ onBusy });
      expect(onBusy).toHaveBeenCalledExactlyOnceWith({ running: 1, pending: 0 });
      expect(clock.sleeps).toEqual([2000, 2000]);

      await client.waitForEmptyQueue();
      expect(clock.sleeps).toHaveLength(2);
    });

    it('waitForEmptyQueue() should give up without a sleep past its limit, and send nothing', async () => {
      const { box, client, clock } = setup({ behaviour: { busyPolls: 100 } });
      const error = await errorOf(client.waitForEmptyQueue({ timeoutMs: 5000 }));
      expect(error.message).toBe('ComfyUI is still busy after 4 s: nothing was sent');
      expect(error.failure).toEqual({ kind: 'queue-busy', waitedMs: 4000, running: 1, pending: 0 });
      expect(clock.sleeps).toEqual([2000, 2000]);
      expect(new Set(box.routes)).toEqual(new Set(['GET /queue']));
    });
  });

  it('should say which kinds of failure there are', () => {
    // a new kind has to be added here, and to the README's table
    const kinds: Record<ComfyFailure['kind'], true> = { address: true, token: true, unreachable: true, redirected: true, http: true, 'not-comfyui': true, 'prompt-refused': true, 'prompt-failed': true, 'prompt-timeout': true, 'queue-busy': true, 'graph-node': true };
    expect(Object.keys(kinds)).toHaveLength(11);
  });
});
