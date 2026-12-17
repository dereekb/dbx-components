import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';
import { type OpenRouterPromptRequest, type Tool, callModelForOpenRouterRequest, tool } from '@dereekb/openrouter';
import { type FakeOpenRouterReplyFactory, fakeOpenRouterClient } from '../test/openrouter.fake';

/**
 * An executable tool, so the loop runs it and keeps going rather than pausing on it.
 */
const ECHO_TOOL_NAME = 'echo';
const echoTool = tool({
  name: ECHO_TOOL_NAME,
  description: 'Returns its input.',
  inputSchema: z.object({ text: z.string() }),
  execute: async (input) => input
});

const LOOP_TOOLS: readonly Tool[] = [echoTool];

/**
 * A model that never stops calling the tool, so only the step ceiling ends the run.
 *
 * @param _body - The request body (unused).
 * @param callIndex - The request ordinal, used for a unique call id per round.
 * @returns A reply carrying one `echo` call.
 */
const ALWAYS_CALL_ECHO: FakeOpenRouterReplyFactory = (_body, callIndex) => ({ toolCalls: [{ callId: `call_${callIndex}`, name: ECHO_TOOL_NAME, arguments: { text: `round ${callIndex}` } }] });

function loopRequest(maxSteps?: number): OpenRouterPromptRequest {
  return { config: { model: 'openai/gpt-5.1', ...(maxSteps == null ? undefined : { maxSteps }) }, input: [{ role: 'user', content: 'loop forever' }] };
}

/**
 * Pins the tool-loop request counts `@openrouter/sdk` ≤1.5.56 produced, so the move to `@openrouter/agent` 1.x
 * (which has no default step cap, adds a `toolChoice: 'none'` final turn and retries an empty final output by
 * default) cannot change how many requests — and so how much spend — a run makes.
 *
 * The stop check sits at the top of each round, so `stepCountIs(n)` yields `1 + n` requests.
 */
describe('callModelForOpenRouterRequest() tool-loop parity', () => {
  it('should stop after the default step ceiling when maxSteps is unset', async () => {
    const fake = fakeOpenRouterClient(ALWAYS_CALL_ECHO);
    await callModelForOpenRouterRequest({ client: fake.client, request: loopRequest(), tools: LOOP_TOOLS });

    expect(fake.callCount).toBe(6);
  });

  it('should treat maxSteps as a hard cap with no extra final turn', async () => {
    const fake = fakeOpenRouterClient(ALWAYS_CALL_ECHO);
    await callModelForOpenRouterRequest({ client: fake.client, request: loopRequest(2), tools: LOOP_TOOLS });

    expect(fake.callCount).toBe(3);

    const lastRequest = fake.requests[2];
    const lastToolNames = ((lastRequest['tools'] ?? []) as { name?: string }[]).map((x) => x.name);
    expect(lastToolNames).toContain(ECHO_TOOL_NAME);
    expect(lastRequest['tool_choice']).not.toBe('none');
  });
});
