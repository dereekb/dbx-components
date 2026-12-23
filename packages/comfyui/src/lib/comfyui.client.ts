import { type ComfyAnswer, ComfyError, type ComfyErrorMapper, type ComfyFailure } from './comfyui.error';
import { type ComfyFetch, type ComfyFetchResponse } from './comfyui.fetch';
import { type ComfyGraph } from './comfyui.graph';
import { type ComfyFile, type ComfyHistoryEntry, comfyPromptFailureOf, type ComfyOutputs, type ComfyTimings, comfyTimingsOf } from './comfyui.history';
import { type Maybe } from './comfyui.maybe';
import { comfyFailureMessageOf, type ComfyMessageContext } from './comfyui.message';
import { type ComfyUiWorkflow } from './comfyui.workflow';

/**
 * How long a request may take, its body included.
 */
export const DEFAULT_COMFY_REQUEST_TIMEOUT_MS = 30_000;

/**
 * How long an upload or a download may take.
 */
export const DEFAULT_COMFY_TRANSFER_TIMEOUT_MS = 120_000;

/**
 * How long a prompt may take, other people's prompts ahead of it included.
 */
export const DEFAULT_COMFY_RUN_TIMEOUT_MS = 600_000;

/**
 * The time between two looks at a running prompt.
 */
export const DEFAULT_COMFY_POLL_MS = 500;

/**
 * How long {@link ComfyClient.waitForEmptyQueue} waits.
 */
export const DEFAULT_COMFY_QUEUE_WAIT_TIMEOUT_MS = 600_000;

/**
 * The time between two looks at the queue.
 */
export const DEFAULT_COMFY_QUEUE_POLL_MS = 2_000;

/**
 * What a proxy answers when it is up and ComfyUI behind it is not.
 */
const NOT_UP_STATUSES: ReadonlySet<number> = new Set([502, 503, 504]);

export interface ComfyClientConfig {
  /**
   * ComfyUI's address, any path prefix included: `http://localhost:8188`. No login in it.
   */
  readonly baseUrl: string;
  /**
   * Sent as a bearer token, for a server behind a proxy that wants one. '' counts as none.
   */
  readonly token?: Maybe<string>;
  /**
   * Where the token came from, such as a variable's name or a file's path. Named when the token is refused.
   */
  readonly tokenSource?: Maybe<string>;
  /**
   * The global `fetch` when it is not given.
   */
  readonly fetch?: Maybe<ComfyFetch>;
  /**
   * {@link DEFAULT_COMFY_REQUEST_TIMEOUT_MS} when it is not given.
   */
  readonly requestTimeoutMs?: Maybe<number>;
  /**
   * {@link DEFAULT_COMFY_TRANSFER_TIMEOUT_MS} when it is not given.
   */
  readonly transferTimeoutMs?: Maybe<number>;
  /**
   * The client id its prompts carry. A random one when it is not given.
   */
  readonly clientId?: Maybe<string>;
  /**
   * Turns every error of the client, those of {@link makeComfyClient} included, into the one it throws. It never sees a caller's abort.
   */
  readonly mapError?: Maybe<ComfyErrorMapper>;
  /**
   * The wait between two looks. A spec passes one that does not wait.
   */
  readonly sleep?: Maybe<(ms: number) => Promise<void>>;
  /**
   * The clock (ms).
   */
  readonly now?: Maybe<() => number>;
}

export interface ComfyCallOptions {
  /**
   * The caller's own signal. When it aborts, the call throws the signal's reason.
   */
  readonly signal?: Maybe<AbortSignal>;
}

export interface ComfyRunInput extends ComfyCallOptions {
  readonly graph: ComfyGraph;
  /**
   * What the prompt is, in messages: `upscale`. `prompt` when it is not given.
   */
  readonly label?: Maybe<string>;
  /**
   * Counted from the submit. {@link DEFAULT_COMFY_RUN_TIMEOUT_MS} when it is not given.
   */
  readonly timeoutMs?: Maybe<number>;
  /**
   * {@link DEFAULT_COMFY_POLL_MS} when it is not given.
   */
  readonly pollMs?: Maybe<number>;
  /**
   * Run only these output nodes, by id, and what they read. The whole graph runs when there are none.
   */
  readonly partialTargets?: Maybe<ReadonlyArray<string>>;
  /**
   * The graph's laid-out workflow, saved into the picture so that it reopens in ComfyUI with its layout. See `comfyUiWorkflowOf`.
   */
  readonly workflow?: Maybe<ComfyUiWorkflow>;
  /**
   * Called once the prompt is queued, so a caller knows the id of a run that then fails.
   */
  readonly onSubmit?: Maybe<(submission: ComfySubmission) => void>;
}

/**
 * A queued prompt.
 */
export interface ComfySubmission {
  readonly promptId: string;
  /**
   * When it was sent, by the client's clock (ms).
   */
  readonly submittedAt: number;
}

/**
 * A finished prompt.
 */
export interface ComfyRun extends ComfySubmission {
  readonly outputs: ComfyOutputs;
  readonly timings: ComfyTimings;
}

/**
 * Where an upload goes: `input` keeps files for good, `temp` is emptied when ComfyUI starts.
 */
export type ComfyUploadFolder = 'input' | 'temp';

export interface ComfyUploadInput extends ComfyCallOptions {
  /**
   * The file's name on the server. Name it by its content's hash, and sending it again changes nothing.
   */
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly mime: string;
  readonly subfolder?: Maybe<string>;
  /**
   * `input` when it is not given.
   */
  readonly folder?: Maybe<ComfyUploadFolder>;
  /**
   * True when it is not given. With false the server keeps a different file of the same name and picks another name for this one.
   */
  readonly overwrite?: Maybe<boolean>;
}

export interface ComfyUploadResult {
  /**
   * The name the server gave it.
   */
  readonly name: string;
  readonly subfolder: string;
  readonly folder: ComfyUploadFolder;
  /**
   * What `LoadImage`, `LoadAudio` and `LoadVideo` take: `subfolder/name`, with ` [temp]` after it for the temp folder.
   */
  readonly path: string;
}

/**
 * How many prompts run and wait, whoever sent them.
 */
export interface ComfyQueueCounts {
  readonly running: number;
  readonly pending: number;
}

export interface ComfyQueueWaitInput extends ComfyCallOptions {
  /**
   * {@link DEFAULT_COMFY_QUEUE_WAIT_TIMEOUT_MS} when it is not given.
   */
  readonly timeoutMs?: Maybe<number>;
  /**
   * {@link DEFAULT_COMFY_QUEUE_POLL_MS} when it is not given.
   */
  readonly pollMs?: Maybe<number>;
  /**
   * Called once, with the first counts that are not 0.
   */
  readonly onBusy?: Maybe<(counts: ComfyQueueCounts) => void>;
}

/**
 * An amount of memory, in bytes.
 */
export interface ComfyMemoryAmount {
  readonly free: number;
  readonly total: number;
}

export interface ComfyMemory {
  /**
   * The first card's. Null when the server does not say.
   */
  readonly card: Maybe<ComfyMemoryAmount>;
  /**
   * The machine's own. What ComfyUI keeps of the last prompt counts as used. Null when the server does not say.
   */
  readonly ram: Maybe<ComfyMemoryAmount>;
}

/**
 * A ComfyUI server.
 *
 * It may be shared, so the client reaches seven routes and no others. It has no way to interrupt a prompt, free the card's memory or change the queue,
 * and it never shows what other people queued.
 */
export interface ComfyClient {
  /**
   * The address, without a slash at its end.
   */
  readonly baseUrl: string;
  /**
   * Queues a graph and waits until it has finished. A prompt it gives up on, past its limit or on an abort, stays queued.
   */
  run(input: ComfyRunInput): Promise<ComfyRun>;
  /**
   * Uploads a file of any kind.
   */
  upload(input: ComfyUploadInput): Promise<ComfyUploadResult>;
  /**
   * Reads a file, as a run's outputs name it.
   */
  download(file: ComfyFile, options?: ComfyCallOptions): Promise<Uint8Array>;
  /**
   * The files in one of the model folders (`loras`), named as the loader nodes take them.
   */
  models(folder: string, options?: ComfyCallOptions): Promise<string[]>;
  /**
   * How many prompts run and wait.
   */
  queue(options?: ComfyCallOptions): Promise<ComfyQueueCounts>;
  /**
   * Waits until no prompt runs or waits. Call it first when the work needs the card to itself.
   */
  waitForEmptyQueue(input?: ComfyQueueWaitInput): Promise<void>;
  /**
   * How much memory is free.
   */
  memory(options?: ComfyCallOptions): Promise<ComfyMemory>;
}

interface ComfyRequest extends ComfyCallOptions {
  readonly method: 'GET' | 'POST';
  /**
   * The path under the base address, with its query.
   */
  readonly path: string;
  /**
   * A text is sent as JSON.
   */
  readonly body?: string | FormData;
  /**
   * An upload or a download, which may take longer.
   */
  readonly transfer?: boolean;
  /**
   * What the prompt is, in messages.
   */
  readonly label?: Maybe<string>;
  /**
   * Reads an error answer that has a meaning of its own on this route.
   */
  readonly failureOf?: (answer: ComfyAnswer) => Maybe<ComfyFailure>;
}

interface ComfyReply<T> {
  readonly route: string;
  readonly status: number;
  readonly value: T;
}

interface ComfyJsonRequest extends ComfyRequest {
  /**
   * The answer lists other people's prompts, so no error may carry it.
   */
  readonly isPrivate?: boolean;
}

/**
 * `POST /prompt`'s error, or one of a node's.
 */
interface ComfyPromptError {
  readonly message?: string;
  readonly details?: string;
}

interface ComfyPromptAnswer {
  readonly prompt_id?: string;
  readonly error?: Maybe<ComfyPromptError | string>;
  readonly node_errors?: Maybe<Readonly<Record<string, Maybe<{ readonly class_type?: string; readonly errors?: ReadonlyArray<ComfyPromptError> }>>>>;
}

function parseJson(text: string): unknown {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    // The parser's own error quotes the text, which may hold the token: what is not JSON is answered as undefined.
    value = undefined;
  }

  return value;
}

/**
 * Why fetch failed. Node's fetch says only "fetch failed" and keeps the reason in the cause.
 *
 * @param error - What fetch threw.
 * @returns The reason.
 */
function fetchFailureReasonOf(error: unknown): string {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : undefined;
  const said = error instanceof Error ? error.message : String(error);
  const code = (cause as Maybe<{ readonly code?: unknown }>)?.code;
  return cause?.message || (typeof code === 'string' ? code : '') || said;
}

/**
 * Why a prompt was refused: the error, then the first refused node's class, id and reason.
 *
 * @param answer - The answer.
 * @returns The reason, or undefined when the answer gives none.
 */
function promptRefusalReasonOf(answer: Maybe<ComfyPromptAnswer>): Maybe<string> {
  const textOf = (error: Maybe<ComfyPromptError | string>): string => (typeof error === 'string' ? error : [error?.message, error?.details].filter(Boolean).join(': '));
  const [nodeId, node] = Object.entries(answer?.node_errors ?? {})[0] ?? [];
  const nodeText = node == null ? '' : `${node.class_type ?? 'node'} ${nodeId}: ${textOf(node.errors?.[0])}`;
  return [textOf(answer?.error), nodeText].filter(Boolean).join('; ') || undefined;
}

function throwIfAborted(signal: Maybe<AbortSignal>): void {
  if (signal?.aborted) {
    const reason: unknown = signal.reason;
    throw reason instanceof Error ? reason : new Error('the call to ComfyUI was aborted', { cause: reason });
  }
}

/**
 * Makes a client for a ComfyUI server.
 *
 * @param config - The address, the token, and the limits.
 * @returns The client.
 * @throws {ComfyError} When the address is not an http(s) URL or has a login in it (`address`), or no header can carry the token (`token`). Neither is shown,
 *   because the wrong one may be the token.
 */
export function makeComfyClient(config: ComfyClientConfig): ComfyClient {
  const { tokenSource, mapError } = config;
  const token = config.token || undefined;
  const baseUrl = config.baseUrl.replace(/\/+$/u, '');
  const comfyFetch: ComfyFetch = config.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const requestTimeoutMs = config.requestTimeoutMs ?? DEFAULT_COMFY_REQUEST_TIMEOUT_MS;
  const transferTimeoutMs = config.transferTimeoutMs ?? DEFAULT_COMFY_TRANSFER_TIMEOUT_MS;
  const clientId = config.clientId ?? crypto.randomUUID();
  const sleep = config.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = config.now ?? Date.now;

  // MARK: Errors
  // The forms an answer may quote the token in: as it is, inside JSON, inside a URL.
  const tokenForms = token == null ? [] : Array.from(new Set([token, JSON.stringify(token).slice(1, -1), encodeURIComponent(token)]));

  function redactText(text: string): string {
    return tokenForms.reduce((redacted, form) => redacted.replaceAll(form, '<token>'), text);
  }

  function redactValue(value: unknown): unknown {
    let redacted = value;

    if (typeof value === 'string') {
      redacted = redactText(value);
    } else if (value != null && typeof value === 'object') {
      // `kind` and `problem` are this package's own words, and a short token may be part of one.
      redacted = Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, key === 'kind' || key === 'problem' ? entry : redactValue(entry)]));
    }

    return redacted;
  }

  function errorOf(failure: ComfyFailure, options: { readonly label?: Maybe<string>; readonly cause?: unknown } = {}): Error {
    const safeFailure = redactValue(failure) as ComfyFailure;
    const context = redactValue({ baseUrl, tokenSource, label: options.label }) as ComfyMessageContext;
    const error = new ComfyError({ message: comfyFailureMessageOf(safeFailure, context), failure: safeFailure, cause: options.cause });
    return mapError == null ? error : mapError(error);
  }

  // MARK: Address
  const address = URL.canParse(baseUrl) ? new URL(baseUrl) : undefined;

  if (address != null && (address.username || address.password)) {
    throw errorOf({ kind: 'address', problem: 'has-login' });
  }

  if (address == null || !/^https?:$/u.test(address.protocol)) {
    throw errorOf({ kind: 'address', problem: 'not-http' });
  }

  if (token != null && !/^[\x21-\x7e]+$/u.test(token)) {
    throw errorOf({ kind: 'token', problem: 'unsendable' });
  }

  // MARK: Requests
  function failureOfAnswer(response: ComfyFetchResponse, answer: ComfyAnswer): ComfyFailure {
    const { status, route } = answer;
    let failure: ComfyFailure;

    if (response.type === 'opaqueredirect' || (status >= 300 && status < 400)) {
      failure = { kind: 'redirected', answer };
    } else if (status === 401) {
      failure = { kind: 'token', problem: token == null ? 'missing' : 'refused', answer };
    } else if (NOT_UP_STATUSES.has(status)) {
      failure = { kind: 'unreachable', route, reason: `its proxy answered ${status}`, timedOut: false, answer };
    } else {
      failure = { kind: 'http', answer };
    }

    return failure;
  }

  /**
   * Sends one request and reads its answer, both under one time limit.
   *
   * @param request - The request.
   * @param read - Reads the body of a 2xx answer.
   * @returns What was read.
   */
  async function send<T>(request: ComfyRequest, read: (response: ComfyFetchResponse) => Promise<T>): Promise<ComfyReply<T>> {
    const { method, path, body, transfer, label, failureOf } = request;
    const callerSignal = request.signal;
    throwIfAborted(callerSignal);

    const route = `${method} ${path.split('?')[0]}`;
    const timeoutMs = transfer ? transferTimeoutMs : requestTimeoutMs;
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = callerSignal == null ? timeout : AbortSignal.any([timeout, callerSignal]);

    async function attempt<A>(work: () => Promise<A>): Promise<A> {
      try {
        return await work();
      } catch (error) {
        throwIfAborted(callerSignal);
        const timedOut = timeout.aborted;
        throw errorOf({ kind: 'unreachable', route, reason: timedOut ? `no answer in ${timeoutMs / 1000} s` : fetchFailureReasonOf(error), timedOut }, { cause: error });
      }
    }

    const headers = { ...(token == null ? {} : { Authorization: `Bearer ${token}` }), ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}) };
    const response = await attempt(() => comfyFetch(`${baseUrl}${path}`, { method, headers, ...(body == null ? {} : { body }), signal, redirect: 'manual' }));
    const { status } = response;

    if (status < 200 || status >= 300) {
      // The status says enough when the body cannot be read.
      const text = await response.text().catch(() => '');
      throwIfAborted(callerSignal);
      const answer: ComfyAnswer = { route, status, body: text };
      throw errorOf(failureOf?.(answer) ?? failureOfAnswer(response, answer), { label });
    }

    return { route, status, value: await attempt(() => read(response)) };
  }

  /**
   * Sends one request that is answered in JSON.
   *
   * @param request - The request.
   * @returns The parsed answer, and the answer as it came.
   */
  async function sendForJson<T>(request: ComfyJsonRequest): Promise<{ readonly json: T; readonly answer: ComfyAnswer }> {
    const { route, status, value: text } = await send(request, (response) => response.text());
    const json = parseJson(text) as Maybe<T>;
    const answer: ComfyAnswer = { route, status, body: request.isPrivate ? '' : text };

    if (json == null) {
      throw errorOf({ kind: 'not-comfyui', answer });
    }

    return { json, answer };
  }

  async function pause(ms: number, signal: Maybe<AbortSignal>): Promise<void> {
    throwIfAborted(signal);

    if (signal == null) {
      await sleep(ms);
    } else {
      const listening = new AbortController();
      const aborted = new Promise<void>((resolve) => {
        signal.addEventListener('abort', () => resolve(), { once: true, signal: listening.signal });
      });

      try {
        await Promise.race([sleep(ms), aborted]);
      } finally {
        listening.abort();
      }
    }

    throwIfAborted(signal);
  }

  // MARK: Routes
  async function submit(input: ComfyRunInput): Promise<string> {
    const { graph, workflow, partialTargets, label, signal } = input;
    const refusalOf = (answer: ComfyAnswer): ComfyFailure => {
      const reason = promptRefusalReasonOf(parseJson(answer.body) as Maybe<ComfyPromptAnswer>);
      return { kind: 'prompt-refused', ...(reason == null ? {} : { reason }), answer };
    };

    const body = JSON.stringify({
      prompt: graph,
      client_id: clientId,
      ...(workflow == null ? {} : { extra_data: { extra_pnginfo: { workflow } } }),
      ...(partialTargets == null || partialTargets.length === 0 ? {} : { partial_execution_targets: partialTargets })
    });

    const { json, answer } = await sendForJson<ComfyPromptAnswer>({ method: 'POST', path: '/prompt', body, signal, label, failureOf: (refused) => (refused.status === 400 ? refusalOf(refused) : undefined) });

    if (!json.prompt_id) {
      throw errorOf(refusalOf(answer), { label });
    }

    return json.prompt_id;
  }

  async function run(input: ComfyRunInput): Promise<ComfyRun> {
    const { label, onSubmit, signal } = input;
    const timeoutMs = input.timeoutMs ?? DEFAULT_COMFY_RUN_TIMEOUT_MS;
    const pollMs = input.pollMs ?? DEFAULT_COMFY_POLL_MS;
    const submittedAt = now();
    const promptId = await submit(input);
    onSubmit?.({ promptId, submittedAt });

    let finished: Maybe<ComfyRun>;

    while (finished == null) {
      const { json: history } = await sendForJson<Readonly<Record<string, Maybe<ComfyHistoryEntry>>>>({ method: 'GET', path: `/history/${encodeURIComponent(promptId)}`, signal });
      const entry = history[promptId];
      const failure = entry == null ? undefined : comfyPromptFailureOf(entry, promptId);

      if (failure != null) {
        throw errorOf(failure, { label });
      }

      if (entry?.status?.completed) {
        finished = { promptId, submittedAt, outputs: entry.outputs ?? {}, timings: comfyTimingsOf(entry, submittedAt) };
      } else {
        const remainingMs = submittedAt + timeoutMs - now();

        if (remainingMs <= 0) {
          throw errorOf({ kind: 'prompt-timeout', promptId, timeoutMs }, { label });
        }

        await pause(Math.min(pollMs, remainingMs), signal);
      }
    }

    return finished;
  }

  async function upload(input: ComfyUploadInput): Promise<ComfyUploadResult> {
    const { name, bytes, mime, overwrite, signal } = input;
    const subfolder = input.subfolder ?? '';
    const folder = input.folder ?? 'input';
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array(bytes)], { type: mime }), name); // the route takes any file under this field
    form.append('subfolder', subfolder);
    form.append('type', folder);
    form.append('overwrite', overwrite === false ? 'false' : 'true');

    const { json } = await sendForJson<{ readonly name?: string; readonly subfolder?: string }>({ method: 'POST', path: '/upload/image', body: form, transfer: true, signal });
    const savedName = json.name ?? name;
    const savedSubfolder = json.subfolder ?? subfolder;
    const inputPath = savedSubfolder === '' ? savedName : `${savedSubfolder}/${savedName}`;
    return { name: savedName, subfolder: savedSubfolder, folder, path: folder === 'temp' ? `${inputPath} [temp]` : inputPath };
  }

  async function download(file: ComfyFile, options?: ComfyCallOptions): Promise<Uint8Array> {
    const query = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder ?? '', type: file.type ?? 'output' });
    const { value } = await send({ method: 'GET', path: `/view?${query.toString()}`, transfer: true, signal: options?.signal }, async (response) => new Uint8Array(await response.arrayBuffer()));
    return value;
  }

  async function models(folder: string, options?: ComfyCallOptions): Promise<string[]> {
    const { json } = await sendForJson<unknown>({ method: 'GET', path: `/models/${encodeURIComponent(folder)}`, signal: options?.signal });
    return Array.isArray(json) ? json.filter((name): name is string => typeof name === 'string') : [];
  }

  async function queue(options?: ComfyCallOptions): Promise<ComfyQueueCounts> {
    const { json } = await sendForJson<{ readonly queue_running?: unknown; readonly queue_pending?: unknown }>({ method: 'GET', path: '/queue', signal: options?.signal, isPrivate: true });
    const countOf = (prompts: unknown): number => (Array.isArray(prompts) ? prompts.length : 0);
    return { running: countOf(json.queue_running), pending: countOf(json.queue_pending) };
  }

  async function waitForEmptyQueue(input?: ComfyQueueWaitInput): Promise<void> {
    const timeoutMs = input?.timeoutMs ?? DEFAULT_COMFY_QUEUE_WAIT_TIMEOUT_MS;
    const pollMs = input?.pollMs ?? DEFAULT_COMFY_QUEUE_POLL_MS;
    const signal = input?.signal;
    const startedAt = now();
    let counts = await queue({ signal });

    if (counts.running + counts.pending > 0) {
      input?.onBusy?.(counts);
    }

    while (counts.running + counts.pending > 0) {
      const waitedMs = now() - startedAt;

      if (waitedMs + pollMs > timeoutMs) {
        throw errorOf({ kind: 'queue-busy', waitedMs, ...counts });
      }

      await pause(pollMs, signal);
      counts = await queue({ signal });
    }
  }

  async function memory(options?: ComfyCallOptions): Promise<ComfyMemory> {
    const { json } = await sendForJson<{
      readonly devices?: ReadonlyArray<{ readonly vram_free?: unknown; readonly vram_total?: unknown }>;
      readonly system?: { readonly ram_free?: unknown; readonly ram_total?: unknown };
    }>({ method: 'GET', path: '/system_stats', signal: options?.signal });
    const amountOf = (free: unknown, total: unknown): Maybe<ComfyMemoryAmount> => (typeof free === 'number' && typeof total === 'number' ? { free, total } : null);
    const card = json.devices?.[0];
    return { card: amountOf(card?.vram_free, card?.vram_total), ram: amountOf(json.system?.ram_free, json.system?.ram_total) };
  }

  return { baseUrl, run, upload, download, models, queue, waitForEmptyQueue, memory };
}
