import { type Maybe } from './comfyui.maybe';

/**
 * What the server answered, with the token removed.
 */
export interface ComfyAnswer {
  /**
   * The method and the path under the base address, without its query: `POST /prompt`.
   */
  readonly route: string;
  readonly status: number;
  /**
   * The whole body. It is left out ('') for `GET /queue`, which lists other people's prompts.
   */
  readonly body: string;
}

/**
 * The address the client was given cannot be used. The address itself is not shown: it may hold the token.
 */
export interface ComfyAddressFailure {
  readonly kind: 'address';
  readonly problem: 'not-http' | 'has-login';
}

/**
 * The token cannot be sent (`unsendable`), or the server answered 401 with none set (`missing`) or with this one (`refused`).
 */
export interface ComfyTokenFailure {
  readonly kind: 'token';
  readonly problem: 'unsendable' | 'missing' | 'refused';
  readonly answer?: ComfyAnswer;
}

/**
 * Nothing answered, or a proxy answered that nothing is up behind it.
 */
export interface ComfyUnreachableFailure {
  readonly kind: 'unreachable';
  readonly route: string;
  readonly reason: string;
  /**
   * The request ran into its time limit.
   */
  readonly timedOut: boolean;
  /**
   * The proxy's answer (502, 503 or 504), when there was one.
   */
  readonly answer?: ComfyAnswer;
}

/**
 * An answer that is not ComfyUI's: a redirect, an error status, or a body that is not JSON.
 */
export interface ComfyAnswerFailure {
  readonly kind: 'redirected' | 'http' | 'not-comfyui';
  readonly answer: ComfyAnswer;
}

/**
 * The server did not queue the prompt.
 */
export interface ComfyPromptRefusedFailure {
  readonly kind: 'prompt-refused';
  /**
   * The error, then the first refused node's class, id and reason. Absent when the server gave neither.
   */
  readonly reason?: string;
  readonly answer: ComfyAnswer;
}

/**
 * The prompt ran and did not finish.
 */
export interface ComfyPromptFailedFailure {
  readonly kind: 'prompt-failed';
  readonly promptId: string;
  readonly nodeId?: string;
  readonly nodeType?: string;
  readonly exceptionType?: string;
  /**
   * The exception's message, or a few words on why there is none.
   */
  readonly exceptionMessage: string;
  /**
   * Someone interrupted it on the server.
   */
  readonly interrupted: boolean;
  /**
   * The card ran out of memory.
   */
  readonly outOfMemory: boolean;
}

/**
 * The prompt took longer than its limit. It is still queued or running.
 */
export interface ComfyPromptTimeoutFailure {
  readonly kind: 'prompt-timeout';
  readonly promptId: string;
  readonly timeoutMs: number;
}

/**
 * The queue did not empty in time. Nothing was sent.
 */
export interface ComfyQueueBusyFailure {
  readonly kind: 'queue-busy';
  readonly waitedMs: number;
  readonly running: number;
  readonly pending: number;
}

/**
 * A graph has no node with a title, or its node is of another class.
 */
export interface ComfyGraphNodeFailure {
  readonly kind: 'graph-node';
  readonly title: string;
  readonly problem: string;
}

/**
 * Everything that can go wrong, as data.
 */
export type ComfyFailure = ComfyAddressFailure | ComfyTokenFailure | ComfyUnreachableFailure | ComfyAnswerFailure | ComfyPromptRefusedFailure | ComfyPromptFailedFailure | ComfyPromptTimeoutFailure | ComfyQueueBusyFailure | ComfyGraphNodeFailure;

export interface ComfyErrorConfig {
  readonly message: string;
  readonly failure: ComfyFailure;
  /**
   * The error behind it, such as the one fetch threw.
   */
  readonly cause?: unknown;
}

/**
 * The one error this package throws. {@link failure} says what happened as data, so a host can word it, add advice or turn it into a class of its own.
 */
export class ComfyError extends Error {
  readonly failure: ComfyFailure;

  constructor(config: ComfyErrorConfig) {
    // No `cause` class field: `useDefineForClassFields` would reset it to `undefined` after `super`.
    super(config.message, config.cause === undefined ? undefined : { cause: config.cause });
    this.name = 'ComfyError';
    this.failure = config.failure;
  }
}

/**
 * Turns this package's error into the one a host throws. Keep the {@link ComfyError} as its `cause`, and {@link isComfyOutOfMemoryError} still reads it.
 */
export type ComfyErrorMapper = (error: ComfyError) => Error;

/**
 * Whether an error is a prompt that ran out of the card's memory.
 *
 * @param error - What a run threw: a {@link ComfyError}, or a host's error with one as its `cause`.
 * @returns True for an out-of-memory failure.
 */
export function isComfyOutOfMemoryError(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  let comfyError: Maybe<ComfyError>;

  if (error instanceof ComfyError) {
    comfyError = error;
  } else if (cause instanceof ComfyError) {
    comfyError = cause;
  }

  return comfyError?.failure.kind === 'prompt-failed' && comfyError.failure.outOfMemory;
}
