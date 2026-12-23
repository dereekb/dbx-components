import { type ComfyFailure, type ComfyPromptFailedFailure, type ComfyTokenFailure } from './comfyui.error';
import { type Maybe } from './comfyui.maybe';

/**
 * How much of the server's own words a message quotes. The whole text is in the failure.
 */
const QUOTED_LENGTH = 300;

/**
 * What a message names beside the failure itself.
 */
export interface ComfyMessageContext {
  readonly baseUrl?: Maybe<string>;
  readonly tokenSource?: Maybe<string>;
  /**
   * What the prompt is.
   */
  readonly label?: Maybe<string>;
}

function quoted(text: string): string {
  return text.slice(0, QUOTED_LENGTH);
}

function pathOfRoute(route: string): string {
  return route.slice(route.indexOf(' ') + 1);
}

function secondsOf(ms: number): number {
  return Math.round(ms / 1000);
}

function tokenMessageOf(failure: ComfyTokenFailure, { baseUrl, tokenSource }: ComfyMessageContext): string {
  const token = tokenSource ? `token from ${tokenSource}` : 'token';
  let message: string;

  switch (failure.problem) {
    case 'unsendable':
      message = `the ComfyUI ${token} has a space or a character a header cannot carry`;
      break;
    case 'missing':
      message = `ComfyUI at ${baseUrl} wants a token and none is set`;
      break;
    case 'refused':
      message = `ComfyUI at ${baseUrl} refused the ${token}`;
      break;
  }

  return message;
}

function promptFailedTextOf({ exceptionType, exceptionMessage }: ComfyPromptFailedFailure): string {
  return quoted(exceptionType == null ? exceptionMessage : `${exceptionType}: ${exceptionMessage}`);
}

/**
 * The message of a failure.
 *
 * @param failure - The failure, with the token already removed.
 * @param context - What the message names beside it, with the token already removed.
 * @returns The message.
 */
export function comfyFailureMessageOf(failure: ComfyFailure, context: ComfyMessageContext): string {
  const { baseUrl } = context;
  const label = context.label ?? 'prompt';
  let message: string;

  switch (failure.kind) {
    case 'address':
      message = failure.problem === 'has-login' ? "ComfyUI's address has a login in it: give the address alone, and the token on its own" : "ComfyUI's address is not an http(s) URL";
      break;
    case 'token':
      message = tokenMessageOf(failure, context);
      break;
    case 'unreachable':
      message = `ComfyUI does not answer at ${baseUrl} (${failure.reason})`;
      break;
    case 'redirected':
      message = `${baseUrl} answers with a redirect, which is not followed: the token goes to no other address`;
      break;
    case 'http':
      message = `ComfyUI ${pathOfRoute(failure.answer.route)} answered ${failure.answer.status}: ${quoted(failure.answer.body)}`;
      break;
    case 'not-comfyui':
      message = `what answers at ${baseUrl} is not ComfyUI: ${pathOfRoute(failure.answer.route)} is not JSON`;
      break;
    case 'prompt-refused':
      message = `ComfyUI refused the ${label}: ${quoted(failure.reason ?? failure.answer.body)}`;
      break;
    case 'prompt-failed':
      message = `ComfyUI's ${label} failed: ${promptFailedTextOf(failure)}`;
      break;
    case 'prompt-timeout':
      message = `ComfyUI's ${label} did not finish in ${secondsOf(failure.timeoutMs)} s`;
      break;
    case 'queue-busy':
      message = `ComfyUI is still busy after ${secondsOf(failure.waitedMs)} s: nothing was sent`;
      break;
    case 'graph-node':
      message = `'${failure.title}' ${failure.problem}`;
      break;
  }

  return message;
}
