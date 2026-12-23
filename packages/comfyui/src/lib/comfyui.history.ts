import { type ComfyPromptFailedFailure } from './comfyui.error';
import { type Maybe } from './comfyui.maybe';

/**
 * A file on the server, as its history names it.
 */
export interface ComfyFile {
  readonly filename: string;
  readonly subfolder?: Maybe<string>;
  /**
   * The folder it is in: `output`, `temp` or `input`. `output` when it is not given.
   */
  readonly type?: Maybe<string>;
}

/**
 * What one node wrote.
 */
export interface ComfyNodeOutputs {
  /**
   * A `SaveImage`'s or `PreviewImage`'s pictures. `SaveVideo` lists its video here too.
   */
  readonly images?: ReadonlyArray<ComfyFile>;
  readonly audio?: ReadonlyArray<ComfyFile>;
  readonly '3d'?: ReadonlyArray<ComfyFile>;
  /**
   * A `PreviewAny`'s text.
   */
  readonly text?: ReadonlyArray<string>;
}

/**
 * What each node of a prompt wrote, by node id.
 */
export type ComfyOutputs = Readonly<Record<string, Maybe<ComfyNodeOutputs>>>;

/**
 * How long a prompt took. A time is absent when the server did not say.
 */
export interface ComfyTimings {
  /**
   * From queueing it to its start: other prompts ahead of it. The server's clock against this machine's, and never below 0.
   */
  readonly queueMs?: number;
  /**
   * Its execution.
   */
  readonly gpuMs?: number;
}

/**
 * One status message of a history entry: its name (`execution_start`, `execution_error`) and its data.
 */
export type ComfyHistoryMessage = readonly [string, Readonly<Record<string, unknown>>];

/**
 * One prompt's entry in `GET /history/<id>`.
 */
export interface ComfyHistoryEntry {
  readonly status?: {
    readonly status_str?: string;
    readonly completed?: boolean;
    readonly messages?: ReadonlyArray<ComfyHistoryMessage>;
  };
  readonly outputs?: ComfyOutputs;
}

function messageDataOf(entry: ComfyHistoryEntry, name: string): Maybe<Readonly<Record<string, unknown>>> {
  return entry.status?.messages?.find(([messageName]) => messageName === name)?.[1];
}

/**
 * The timings of a finished prompt, from the timestamps of its status messages.
 *
 * @param entry - Its history entry.
 * @param submittedAt - When it was queued, by this machine's clock (ms).
 * @returns The timings the entry tells.
 */
export function comfyTimingsOf(entry: ComfyHistoryEntry, submittedAt: number): ComfyTimings {
  const startedAt = messageDataOf(entry, 'execution_start')?.['timestamp'];
  const endedAt = (messageDataOf(entry, 'execution_success') ?? messageDataOf(entry, 'execution_error'))?.['timestamp'];

  return {
    ...(typeof startedAt === 'number' ? { queueMs: Math.max(0, startedAt - submittedAt) } : {}),
    ...(typeof startedAt === 'number' && typeof endedAt === 'number' ? { gpuMs: Math.max(0, endedAt - startedAt) } : {})
  };
}

/**
 * Why a prompt failed.
 *
 * @param entry - Its history entry.
 * @param promptId - Its id.
 * @returns The failure, or undefined for a prompt that did not fail.
 */
export function comfyPromptFailureOf(entry: ComfyHistoryEntry, promptId: string): Maybe<ComfyPromptFailedFailure> {
  let failure: Maybe<ComfyPromptFailedFailure>;

  if (entry.status?.status_str === 'error') {
    const error = messageDataOf(entry, 'execution_error');
    const interruption = error == null ? messageDataOf(entry, 'execution_interrupted') : undefined;
    const nodeId = (error ?? interruption)?.['node_id'];
    const nodeType = (error ?? interruption)?.['node_type'];
    const exceptionType = error?.['exception_type'];
    const said = error?.['exception_message'];
    let exceptionMessage = typeof said === 'string' ? said.trim() : '';

    if (exceptionMessage === '') {
      if (error == null) {
        exceptionMessage = interruption == null ? 'no execution_error message' : 'it was interrupted on the box';
      } else {
        exceptionMessage = 'no message';
      }
    }

    failure = {
      kind: 'prompt-failed',
      promptId,
      ...(typeof nodeId === 'string' || typeof nodeId === 'number' ? { nodeId: String(nodeId) } : {}),
      ...(typeof nodeType === 'string' ? { nodeType } : {}),
      ...(typeof exceptionType === 'string' ? { exceptionType } : {}),
      exceptionMessage,
      interrupted: interruption != null,
      outOfMemory: /OutOfMemory|out of memory/iu.test(`${String(exceptionType)} ${exceptionMessage}`)
    };
  }

  return failure;
}
