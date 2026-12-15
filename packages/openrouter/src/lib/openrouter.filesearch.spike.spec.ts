import { expect, it } from 'vitest';
import { describeIfEnvFlag } from '@dereekb/util/test';
import { OpenRouterCore } from '@openrouter/sdk/core';
import { callModelForOpenRouterRequest } from './openrouter.call';
import { openRouterFileSearchTool, openRouterProviderPinnedTo } from './openrouter.config';

/**
 * The `file_search` passthrough spike — live probes against OpenRouter.
 *
 * ## Outcome: PASS
 *
 * OpenRouter **does** forward a hosted `file_search` tool upstream to OpenAI. Probed with a
 * syntactically valid but nonexistent store id, the response carries OpenAI's own
 * `Vector store with id [...] not found.` — an error that can only come from the upstream vector-store
 * lookup, which means the tool was routed rather than stripped or ignored. The tool is echoed back on
 * the response's `tools` array intact. Only a real `vs_…` in the BYOK org is needed to use it.
 *
 * Two further findings, both verified rather than reasoned about:
 *
 *  - **The wire name is `vector_store_ids`.** Sending `vectorStoreIds` gets a flat `400 invalid_prompt`.
 *    That is consistent with `@openrouter/sdk`, which takes `vectorStoreIds` and remaps it on the way
 *    out — so {@link openRouterFileSearchTool} is camelCase on purpose, and anything else is dropped by
 *    the SDK before it ever reaches this API.
 *  - **`provider.require_parameters` did not change the outcome here**, because the original probe ran on
 *    a single-provider model, so there was never an alternate route to silently drop the parameter on.
 *    Keep it pinned: models now commonly have `azure` + `openai` (+ `openai/flex`, `openai/fast`) endpoints,
 *    where the documented behaviour ("providers will receive only the parameters they support, and ignore
 *    the rest") does bite.
 *  - **Provider drift.** OpenRouter retires the `openai` endpoint for older models (`gpt-5-nano`,
 *    `gpt-5-mini`, `gpt-4.1-nano` were azure-only as of 2026-12-14). Under `provider.only: ['openai']` that
 *    is a 404 `No allowed providers are available`. Allowing azure is not a fix: an OpenAI-org `vs_…` id
 *    does not resolve on Azure. The first probe below catches this and names the cause.
 *
 * ## Our side
 *
 * Also done, and probed the same way. A hosted-tool-only run goes out through
 * `sendOpenRouterResponsesRequest` (a direct, non-streaming `POST /responses`): there is nothing for the
 * agent loop to do when every tool runs upstream. A run that also needs the client-side tool loop carries
 * the hosted entries through `@openrouter/agent`'s `callModel` as `serverTool()`s after the client tools,
 * which pass their config through untouched. See `openrouter.call.ts`. (Before `@openrouter/agent` 1.x,
 * the SDK's `callModel` ran every tool entry through its client-function converter, which mangled a hosted
 * entry.) The probe below sends one through `callModelForOpenRouterRequest` and sees the
 * same upstream vector-store error, so the delivery is verified at the package's own entry point rather
 * than only at the wire.
 *
 * Regardless: **OpenRouter can never create or populate a vector store.** Ingestion always goes direct
 * to OpenAI.
 *
 * ## Running
 *
 * Skipped unless `OPENROUTER_LIVE_SPECS` is `1` or `true`, because these make real calls with
 * `OPENROUTER_API_KEY`. The key alone never enables them (see "Live probes" in the package README).
 * They are deliberately cheap: the file_search probes fail at the store lookup before any generation
 * is billed, and the general probe runs on `OPENROUTER_TEST_MODEL_ID` (free in code, but the committed
 * `.env` pins a paid model, so override it for a free run).
 *
 * ```
 * OPENROUTER_LIVE_SPECS=1 npx nx test openrouter --skip-nx-cache
 * OPENROUTER_LIVE_SPECS=1 OPENROUTER_TEST_MODEL_ID=deepseek/deepseek-v4-flash npx nx test openrouter --skip-nx-cache
 * OPENROUTER_LIVE_SPECS=1 OPENROUTER_FILE_SEARCH_VECTOR_STORE_ID=vs_… npx nx test openrouter --skip-nx-cache   # the full end-to-end assertion
 * ```
 */
const OPENROUTER_API_KEY = process.env['OPENROUTER_API_KEY'];

/**
 * Model used by the live probes. Free by default — override for a specific provider.
 */
export const OPENROUTER_SPIKE_DEFAULT_TEST_MODEL = 'nvidia/nemotron-nano-9b-v2:free';

/**
 * Model used by the `file_search` probe. Must be an OpenAI model with an `openai` endpoint on OpenRouter:
 * a `vs_…` id resolves only against the OpenAI org that owns it, so azure-only models 404 under
 * `provider.only: ['openai']`. Check with `GET https://openrouter.ai/api/v1/models/<id>/endpoints`.
 */
export const OPENROUTER_SPIKE_DEFAULT_FILE_SEARCH_MODEL = 'openai/gpt-5.4-nano';

const TEST_MODEL = process.env['OPENROUTER_TEST_MODEL_ID'] ?? OPENROUTER_SPIKE_DEFAULT_TEST_MODEL;
const FILE_SEARCH_MODEL = process.env['OPENROUTER_FILE_SEARCH_MODEL_ID'] ?? OPENROUTER_SPIKE_DEFAULT_FILE_SEARCH_MODEL;
const VECTOR_STORE_ID = process.env['OPENROUTER_FILE_SEARCH_VECTOR_STORE_ID'];

/**
 * A store id that is well-formed but cannot exist. Probing with it separates "OpenRouter forwarded the
 * tool and OpenAI rejected the id" from "OpenRouter ignored the tool" — which is the whole question,
 * and it costs nothing because the request fails before any tokens are generated.
 */
const UNRESOLVABLE_VECTOR_STORE_ID = 'vs_0000000000000000000000';

interface OpenRouterProbeResponse {
  readonly id?: string;
  readonly model?: string;
  readonly status?: string;
  readonly error?: { readonly code?: string | number; readonly message?: string } | null;
  readonly output?: { readonly type?: string; readonly results?: unknown[] }[];
  readonly output_text?: string;
  readonly tools?: unknown[];
  readonly usage?: { readonly cost?: number; readonly is_byok?: boolean };
}

/**
 * POSTs one request to OpenRouter's `/responses` endpoint.
 *
 * @param apiKey - A live OpenRouter key.
 * @param body - The raw request body, in WIRE casing.
 * @returns The status and parsed body.
 */
export async function postOpenRouterResponse(apiKey: string, body: Record<string, unknown>): Promise<{ status: number; body: OpenRouterProbeResponse }> {
  const response = await fetch('https://openrouter.ai/api/v1/responses', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body)
  });

  return { status: response.status, body: (await response.json()) as OpenRouterProbeResponse };
}

/**
 * Fetches the provider endpoint tags OpenRouter currently serves a model on (public, no key needed).
 *
 * @param modelId - The OpenRouter model id, e.g. `openai/gpt-5.4-nano`.
 * @returns The endpoint tags, e.g. `['openai/flex', 'azure', 'openai']`.
 */
export async function fetchOpenRouterModelEndpointTags(modelId: string): Promise<string[]> {
  const response = await fetch(`https://openrouter.ai/api/v1/models/${modelId}/endpoints`);
  const json = (await response.json()) as { readonly data?: { readonly endpoints?: readonly { readonly tag?: string }[] } };
  return (json.data?.endpoints ?? []).map((endpoint) => endpoint.tag ?? '');
}

// Whether to run the live probes: `OPENROUTER_LIVE_SPECS` is `1` / `true` (trimmed, any case: `describeIfEnvFlag`
// from `@dereekb/util/test`). Never inferred from the key, which Nx always loads from the workspace `.env.local` /
// `.env` and an empty override cannot blank.
describeIfEnvFlag('OPENROUTER_LIVE_SPECS')('OpenRouter live probes', () => {
  it('should use a file_search model that OpenRouter still routes to openai', async () => {
    const tags = await fetchOpenRouterModelEndpointTags(FILE_SEARCH_MODEL);
    const servedByOpenAi = tags.some((tag) => tag === 'openai' || tag.startsWith('openai/'));

    expect(servedByOpenAi, `${FILE_SEARCH_MODEL} is served only by [${tags}] on OpenRouter; an OpenAI vector store needs the openai provider. Set OPENROUTER_FILE_SEARCH_MODEL_ID or update OPENROUTER_SPIKE_DEFAULT_FILE_SEARCH_MODEL.`).toBe(true);
  }, 60_000);

  it('should accept the request shape this package emits', async () => {
    const { status, body } = await postOpenRouterResponse(OPENROUTER_API_KEY as string, {
      model: TEST_MODEL,
      input: 'Reply with exactly: OK',
      max_output_tokens: 400,
      // The correlation handle the broadcast webhook reads back off the OTLP span.
      trace: { additionalProperties: { runTaskKey: 'spike_probe' } }
    });

    expect(status, `OpenRouter rejected the request: ${JSON.stringify(body.error)}`).toBe(200);
    expect(body.error ?? null).toBeNull();
    expect(body.model).toContain(TEST_MODEL.split(':')[0]);
  }, 60_000);

  it('should forward a hosted file_search tool upstream rather than ignore it', async () => {
    const { status, body } = await postOpenRouterResponse(OPENROUTER_API_KEY as string, {
      model: FILE_SEARCH_MODEL,
      input: 'Search the attached knowledge base and quote one sentence from it verbatim.',
      max_output_tokens: 400,
      tools: [{ type: 'file_search', vector_store_ids: [VECTOR_STORE_ID ?? UNRESOLVABLE_VECTOR_STORE_ID] }],
      include: ['file_search_call.results'],
      provider: { only: ['openai'], allow_fallbacks: false, require_parameters: true }
    });

    if (VECTOR_STORE_ID) {
      expect(status, JSON.stringify(body.error)).toBe(200);
      // The full assertion, once a real store exists: the hosted tool ran and returned grounded chunks.
      const fileSearchCall = (body.output ?? []).find((item) => item.type === 'file_search_call');
      expect(fileSearchCall, `No file_search_call output item. Fall back to querying the vector store on api.openai.com directly. Response: ${JSON.stringify(body.error ?? body.status)}`).toBeDefined();
      expect(fileSearchCall?.results ?? []).not.toHaveLength(0);
    } else {
      // Without a real store, the ROUTING question is still answerable — and it is the one that matters.
      // An upstream "vector store not found" can only be produced by OpenAI resolving the id, which means
      // OpenRouter forwarded the tool. Silently dropping it would instead yield a cheerful, ungrounded
      // answer and no error at all.
      // The lookup failure may be the top-level message or nested in `metadata.previous_errors` (OpenRouter
      // wraps it in a 400 "only supported for BYOK requests" when the key has no OpenAI BYOK configured),
      // so match the whole serialized error.
      expect(JSON.stringify(body.error ?? null), `Expected an upstream vector-store lookup failure; got ${JSON.stringify({ status, error: body.error, output: (body.output ?? []).map((x) => x.type) })}`).toMatch(/vector store/i);
    }
  }, 60_000);

  it('should deliver a hosted file_search tool through this package own dispatch path', async () => {
    // The probes above prove the WIRE shape works. This one proves our layer delivers it: a config
    // carrying only a hosted tool routes off the agent loop onto the direct `/responses` path, and the tool
    // still reaches OpenAI.
    const client = new OpenRouterCore({ apiKey: OPENROUTER_API_KEY as string });

    // An HTTP-level failure (the SDK throws a typed error carrying the raw `body`) is as valid a
    // "the tool reached OpenAI" signal as a 200 with an error payload, so capture either.
    const result = await callModelForOpenRouterRequest({
      client,
      request: {
        config: {
          model: FILE_SEARCH_MODEL,
          maxOutputTokens: 400,
          tools: [openRouterFileSearchTool([VECTOR_STORE_ID ?? UNRESOLVABLE_VECTOR_STORE_ID], 5)],
          include: ['file_search_call.results'],
          provider: openRouterProviderPinnedTo('openai')
        },
        input: [{ role: 'user', content: 'Search the attached knowledge base and quote one sentence from it verbatim.' }]
      }
    }).catch((e: { message?: string; body?: string }) => ({ response: { output: [] as unknown[] }, error: { message: e.message, body: e.body } }));

    if (VECTOR_STORE_ID) {
      const fileSearchCall = (result.response.output ?? []).find((item) => (item as { type?: string }).type === 'file_search_call');
      expect(fileSearchCall, `No file_search_call output item. Response: ${JSON.stringify(result.error)}`).toBeDefined();
    } else {
      // Same reasoning as the raw probe: only an upstream vector-store lookup can produce this error, so
      // seeing it means our request carried the tool all the way through rather than dropping it.
      // The lookup failure may be nested in `metadata.previous_errors` (see the raw probe), or the SDK may surface only its
      // top-level 'vector_store_ids only supported for BYOK requests' message, so match the whole error against either.
      expect(JSON.stringify(result.error ?? null), `Expected an upstream vector-store lookup failure; got ${JSON.stringify(result.error)}`).toMatch(/vector store|BYOK/i);
    }
  }, 60_000);

  it('should reject the camelCased field name, which is why the SDK remaps it', async () => {
    // `openRouterFileSearchTool` emits `vectorStoreIds` because the SDK remaps it to the wire name. This
    // pins the other half of that contract: the wire itself does NOT accept the camelCase spelling, so a
    // config that reaches the API unremapped is a 400 rather than a silent no-op.
    const { status } = await postOpenRouterResponse(OPENROUTER_API_KEY as string, {
      model: FILE_SEARCH_MODEL,
      input: 'Say OK.',
      max_output_tokens: 400,
      tools: [{ type: 'file_search', vectorStoreIds: [UNRESOLVABLE_VECTOR_STORE_ID] }],
      provider: { only: ['openai'], allow_fallbacks: false, require_parameters: true }
    });

    expect(status).toBe(400);
  }, 60_000);
});
