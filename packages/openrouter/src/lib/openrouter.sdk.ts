/**
 * The single boundary between this package and OpenRouter's two upstream packages.
 *
 * - `@openrouter/agent` 1.x owns the agent loop: `callModel`, `ModelResult`, `tool` / `serverTool`, the tool and
 *   conversation-state types, and the stop conditions. `@openrouter/sdk` dropped those modules at 1.5.57.
 * - `@openrouter/sdk` owns the transport and the wire models.
 *
 * Both are reached through deep subpaths, so those import specifiers are inherently brittle. They are confined to
 * this one file — an upstream reorganisation is then a change here rather than across the package — and
 * `decision.spec.ts` pins that no other `lib` module imports either package.
 *
 * The two must share ONE `@openrouter/sdk`. `callModel` takes the SDK's `OpenRouterCore`, and its `#private` brand
 * makes a second copy of the SDK a different nominal type. The agent declares `@openrouter/sdk ^1.5.85` and the
 * root `overrides` entry forces a single copy, so the two ranges move together.
 *
 * Hosted (server-executed) tools ride the agent loop as `serverTool()` entries: `callModel` passes a server tool's
 * config through untouched and converts only client tools, so one `tools` array carries both (see
 * `openRouterCallModelInput`). A hosted-only run with no client-tool loop still goes straight to `/responses` (see
 * `sendOpenRouterResponsesRequest`).
 *
 * Deferred tools stay manual tools (`execute: false`), resumed by appending `function_call_output` items (see
 * `openrouter.tool.ts`). They do not use the agent's `tool.deferred` / `resumeToolResults`, which settle async tasks
 * tracked in `pendingAsyncTools` — a field the Firestore state accessor does not persist.
 *
 * The agent 1.x loop defaults differ from `@openrouter/sdk` ≤1.5.56. `openRouterCallModelInput` pins the old ones;
 * see `DEFAULT_OPENROUTER_MAX_STEPS`.
 *
 * `systemOneCreate` is the System One (decisions) operation, and is the ONE place this package reaches that route.
 * (`@dereekb/llm`'s `makeLlmSystemOneDecisionStrategy` reaches the same route too, over a raw `fetch`.)
 * Its path is resolved under the client root (`pathToFunc('/systemone')`), so the same `serverURL` that
 * governs `/responses` governs it — there is no second base-url concept to configure or get wrong. It
 * requires `@openrouter/sdk@^1.3.8`: the operation does not exist below that, and the alpha route it
 * replaced (`/api/alpha/decisions`) was a SIBLING of `/api/v1` that older SDKs resolved relative to the
 * client's own server, producing `…/api/v1/api/alpha/decisions` and a 404 on every call.
 */

export { callModel } from '@openrouter/agent/call-model';
export { responsesSend } from '@openrouter/sdk/funcs/responsesSend';
export { unsentResultsToAPIFormat } from '@openrouter/agent/conversation-state';
export { embeddingsGenerate } from '@openrouter/sdk/funcs/embeddingsGenerate';
export { systemOneCreate } from '@openrouter/sdk/funcs/systemOneCreate';
export { generationsGetGeneration } from '@openrouter/sdk/funcs/generationsGetGeneration';
export { generationsListGenerationContent } from '@openrouter/sdk/funcs/generationsListGenerationContent';
export { ModelResult } from '@openrouter/agent/model-result';
export { serverTool, tool } from '@openrouter/agent/tool';
export { finishReasonIs, hasToolCall, maxCost, maxTokensUsed, stepCountIs } from '@openrouter/agent/stop-conditions';
export { isManualTool, ToolType } from '@openrouter/agent/tool-types';

export type { OpenRouterCore } from '@openrouter/sdk/core';
export type { CallModelInput } from '@openrouter/agent/async-params';
export type { RequestOptions } from '@openrouter/sdk/lib/sdks';
export type { ConversationState, ConversationStatus, ParsedToolCall, ServerToolConfig, StateAccessor, StopWhen, Tool, UnsentToolResult } from '@openrouter/agent/tool-types';
export type {
  DecisionsChoiceAnswer,
  DecisionsChoiceQuestion,
  DecisionsNoulAnswer,
  DecisionsNoulQuestion,
  DecisionsRequest,
  DecisionsResponse,
  DecisionsScoreAnswer,
  DecisionsScoreQuestion,
  FunctionCallOutputItem,
  GenerationContentData,
  GenerationResponseData,
  InputsUnion,
  OpenResponsesResult,
  ResponsesRequest,
  Usage
} from '@openrouter/sdk/models';
export type { CreateEmbeddingsRequest, CreateEmbeddingsResponseBody, CreateResponsesResponse, CreateSystemoneRequest } from '@openrouter/sdk/models/operations';
