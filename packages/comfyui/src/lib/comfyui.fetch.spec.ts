import { describe, expectTypeOf, it } from 'vitest';
import { type FakeComfyFetch } from '@dereekb/comfyui/test';
import { type ComfyFetch } from './comfyui.fetch';

/**
 * A narrower fetch, as a project that has its own seam declares it.
 */
type NarrowFetch = (
  url: string,
  init: { readonly method: 'GET' | 'POST' | 'DELETE'; readonly headers?: Readonly<Record<string, string>>; readonly body?: string | FormData; readonly signal?: AbortSignal }
) => Promise<{
  readonly ok: boolean;
  readonly status: number;
  readonly headers?: { get(name: string): string | null };
  readonly body?: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array> | null;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
}>;

describe('ComfyFetch', () => {
  it('should take the global fetch, a narrower one and the fake one without a cast', () => {
    expectTypeOf<typeof globalThis.fetch>().toExtend<ComfyFetch>();
    expectTypeOf<NarrowFetch>().toExtend<ComfyFetch>();
    expectTypeOf<FakeComfyFetch>().toExtend<ComfyFetch>();
    expectTypeOf<FakeComfyFetch>().toExtend<NarrowFetch>();
  });
});
