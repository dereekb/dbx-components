import { describe, expect, it } from 'vitest';
import { makeFakeComfyBox } from '@dereekb/comfyui/test';
import { makeComfyClient } from './comfyui.client';

describe('makeComfyClient()', () => {
  it('should reach seven routes and no others: it cannot interrupt, free memory or change the queue', async () => {
    const box = makeFakeComfyBox({ models: { loras: [] } });
    const client = makeComfyClient({ baseUrl: box.baseUrl, fetch: box.fetch });
    const { baseUrl, run, upload, download, models, queue, waitForEmptyQueue, memory, ...others } = client;

    expect(baseUrl).toBe(box.baseUrl);
    expect(others).toEqual({}); // a new method has to be called below

    const { outputs } = await run({ graph: { '1': { class_type: 'SaveImage', inputs: {} } } });
    await upload({ name: 'a.png', bytes: Uint8Array.of(1), mime: 'image/png' });
    await download(outputs['1']?.images?.[0] ?? { filename: 'no output' });
    await models('loras');
    await queue();
    await waitForEmptyQueue();
    await memory();

    const routes = new Set(box.routes.map((route) => route.replace(/(\/history|\/models)\/.*$/u, '$1/<name>')));
    expect([...routes].sort((a, b) => a.localeCompare(b))).toEqual(['GET /history/<name>', 'GET /models/<name>', 'GET /queue', 'GET /system_stats', 'GET /view', 'POST /prompt', 'POST /upload/image']);
  });
});
