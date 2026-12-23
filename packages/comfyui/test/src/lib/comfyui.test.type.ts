import { type ComfyGraph, type ComfyMemory, type ComfyOutputs, type ComfyUiWorkflow, type ComfyUploadFolder } from '@dereekb/comfyui';

/**
 * A value that might exist, or be null/undefined instead.
 */
// eslint-disable-next-line dereekb-util/prefer-maybe-type -- this package imports no other @dereekb/* package (see ../eslint.config.mjs), so it declares the alias itself
type Maybe<T> = T | null | undefined;

/**
 * A request the fake got.
 */
export interface FakeComfyRequest {
  readonly method: string;
  /**
   * The path under the base address, with its query.
   */
  readonly path: string;
  /**
   * The method and the path without its query: `GET /queue`.
   */
  readonly route: string;
  readonly authorization?: string;
  /**
   * The body, unless it was a form.
   */
  readonly text?: string;
  readonly form?: FormData;
}

/**
 * What the fake answers.
 */
export interface FakeComfyReply {
  /**
   * 200 when it is not given.
   */
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * A text or bytes as they are, anything else as JSON.
   */
  readonly body?: unknown;
  /**
   * Sends the body and never ends the answer.
   */
  readonly stalls?: boolean;
}

/**
 * Answers a request in the fake's place. Undefined leaves it to the fake.
 */
export type FakeComfyAnswer = (request: FakeComfyRequest) => Maybe<FakeComfyReply>;

/**
 * A prompt the fake queued.
 */
export interface FakeComfySubmission {
  /**
   * `p-1`, `p-2`, and so on.
   */
  readonly promptId: string;
  readonly graph: ComfyGraph;
  readonly clientId: string;
  readonly partialTargets?: ReadonlyArray<string>;
  readonly workflow?: ComfyUiWorkflow;
}

/**
 * A file the fake took.
 */
export interface FakeComfyUpload {
  readonly name: string;
  readonly mime: string;
  readonly bytes: Uint8Array;
  readonly subfolder: string;
  readonly folder: ComfyUploadFolder;
  readonly overwrite: boolean;
}

/**
 * A file someone reads from the fake. The submission, the node and its title are absent for a file that no prompt wrote.
 */
export interface FakeComfyView {
  readonly filename: string;
  readonly subfolder: string;
  readonly type: string;
  readonly submission?: FakeComfySubmission;
  readonly nodeId?: string;
  readonly title?: string;
}

/**
 * How a prompt fails.
 */
export interface FakeComfyPromptError {
  readonly nodeId?: string;
  readonly nodeType?: string;
  readonly exceptionType?: string;
  readonly message: string;
}

/**
 * What the next requests meet. Everything goes well when nothing is set.
 */
export interface FakeComfyBehaviour {
  /**
   * How many looks at a prompt find it still running.
   */
  readonly pendingPolls?: number;
  /**
   * How many looks at the queue find someone else's prompt in it. It holds {@link FAKE_COMFY_OTHER_PROMPT_TEXT}.
   */
  readonly busyPolls?: number;
  readonly neverEnds?: boolean;
  readonly promptError?: FakeComfyPromptError;
  /**
   * Someone interrupts the prompt.
   */
  readonly interrupted?: boolean;
  /**
   * The body of a 400 on `POST /prompt`.
   */
  readonly refusal?: unknown;
  readonly answer?: FakeComfyAnswer;
}

export interface FakeComfyBoxConfig {
  /**
   * Every route wants it, and answers 401 without it. No route wants one when it is not given.
   */
  readonly token?: Maybe<string>;
  /**
   * The files of each model folder. A folder that is not listed answers 404, as ComfyUI does.
   */
  readonly models?: Readonly<Record<string, ReadonlyArray<string>>>;
  /**
   * The memory it reports. With null for one, it does not say.
   */
  readonly memory?: Partial<ComfyMemory>;
  /**
   * When each prompt starts, by the fake's clock (ms). Without it the history has no times.
   */
  readonly startedAt?: number;
  /**
   * When each prompt ends, by the fake's clock (ms).
   */
  readonly finishedAt?: number;
  /**
   * What a prompt writes. Undefined leaves it to the fake, which answers for each node that saves or previews.
   */
  readonly outputsOf?: (submission: FakeComfySubmission) => Maybe<ComfyOutputs>;
  /**
   * A file's content. Undefined leaves it to the fake: a 1x1 PNG for a file a prompt wrote, and 404 for any other.
   */
  readonly fileOf?: (view: FakeComfyView) => Maybe<Uint8Array | string>;
  readonly behaviour?: FakeComfyBehaviour;
}

/**
 * A fetch that reaches the fake: narrow enough for `ComfyFetch`, and its answers are real responses for code that reads more of them.
 */
export type FakeComfyFetch = (url: string, init: { readonly method: string; readonly headers?: Readonly<Record<string, string>>; readonly body?: string | FormData; readonly signal?: AbortSignal; readonly redirect?: RequestRedirect }) => Promise<Response>;

/**
 * A fake ComfyUI and what it got.
 */
export interface FakeComfyBox {
  /**
   * The address to give the client.
   */
  readonly baseUrl: string;
  /**
   * The fetch to give the client.
   */
  readonly fetch: FakeComfyFetch;
  readonly requests: ReadonlyArray<FakeComfyRequest>;
  /**
   * The route of every request, in order: `POST /prompt`.
   */
  readonly routes: ReadonlyArray<string>;
  readonly uploads: ReadonlyArray<FakeComfyUpload>;
  readonly submissions: ReadonlyArray<FakeComfySubmission>;
  /**
   * What the next requests meet. Assigning it starts its counts again.
   */
  behaviour: FakeComfyBehaviour;
}
