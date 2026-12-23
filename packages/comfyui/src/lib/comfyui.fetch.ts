/**
 * What the client passes to its fetch: a subset of `RequestInit`.
 */
export interface ComfyFetchInit {
  readonly method: 'GET' | 'POST';
  /**
   * A plain object, with the keys `Authorization` and `Content-Type`.
   */
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string | FormData;
  /**
   * The time limit of the request, its body included, joined with the caller's own signal.
   */
  readonly signal: AbortSignal;
  /**
   * Always `manual`: the client refuses a redirect instead of following it.
   */
  readonly redirect: 'manual';
}

/**
 * What the client reads of a response: a subset of `Response`.
 */
export interface ComfyFetchResponse {
  readonly status: number;
  /**
   * `opaqueredirect` when a browser met a redirect, whose status it hides.
   */
  readonly type?: string;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/**
 * The fetch the client goes through. The global `fetch` is one, and so is a narrower one that a project already has.
 */
export type ComfyFetch = (url: string, init: ComfyFetchInit) => Promise<ComfyFetchResponse>;
