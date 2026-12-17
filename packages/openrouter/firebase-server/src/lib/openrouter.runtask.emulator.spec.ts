import { type IsRetryableUnknownErrorFunction } from '@dereekb/util/fetch';
import { llmChoiceQuestion, type LlmDecisionQuestions, llmNoulQuestion } from '@dereekb/llm';
import { beforeEach, describe, expect, it } from 'vitest';
import { describeIfEnvFlag } from '@dereekb/util/test';
import * as z from 'zod/v4';
import { firestoreModelKey } from '@dereekb/firebase';
import { firebaseServerActionsContext } from '@dereekb/firebase-server';
import { adminFirestoreFactory } from '@dereekb/firebase-server/test';
import { MS_IN_HOUR, type Maybe } from '@dereekb/util';
import { OpenRouterWebhookController, OpenRouterWebhookService } from '@dereekb/nestjs/openrouter';
import { type OpenRouterCore, type OpenRouterModelConfig, type OpenRouterPromptDefinition, type RequestOptions, type Tool, OPENROUTER_JEV_1_13_MODEL_ID, openRouterFileSearchTool, openRouterGeneration, tool } from '@dereekb/openrouter';
import { OpenRouterCore as OpenRouterClient } from '@openrouter/sdk/core';
import {
  OPENROUTER_RUN_TASK_MAX_AGE,
  type OpenRouterPromptDocument,
  type OpenRouterRunTask,
  OpenRouterRunTaskState,
  openRouterPromptFirestoreCollection,
  openRouterPromptIdentity,
  openRouterPromptVersionFirestoreCollectionFactory,
  openRouterPromptVersionId,
  openRouterPromptVersionFirestoreCollectionGroup,
  openRouterRunTaskFirestoreCollection
} from '@dereekb/openrouter/firebase';
import { type FakeOpenRouterClient, type FakeOpenRouterDecisionReply, type FakeOpenRouterReply, type FakeOpenRouterReplyFactory, type FakeStorageContext, fakeOpenRouterClient, fakeStorageContext } from '../test/openrouter.fake';
import { openRouterPromptServerActions } from './openrouter.action.server';
import { type OpenRouterFileAttachmentMode } from './openrouter.file.attachment';
import { OpenRouterPromptResolutionError, openRouterPromptService } from './openrouter.prompt.service';
import { type OpenRouterRunTaskExecutionResult, type OpenRouterRunTaskService, openRouterRunTaskService } from './openrouter.runtask.service';
import { openRouterRunTaskExpirationSweep, openRouterRunTaskSweep } from './openrouter.runtask.sweep';
import { reconcileOpenRouterRunTaskFromBroadcast, openRouterRunTaskKeyFromBroadcastAttributes } from './openrouter.broadcast';

const TEST_PROMPT_KEY = 'test-prompt';
const TEST_MODEL_CONFIG: OpenRouterModelConfig = { model: 'openai/gpt-5.1', provider: { only: ['openai'], allowFallbacks: false, requireParameters: true } };
const TEST_DECISION_MODEL_CONFIG: OpenRouterModelConfig = { model: OPENROUTER_JEV_1_13_MODEL_ID };
const TEST_DECISION_QUESTIONS: LlmDecisionQuestions = {
  urgent: llmNoulQuestion('`ticket.body` needs action today.'),
  team: llmChoiceQuestion('Which team should own `ticket`?', { billing: 'money', access: 'sign-in' })
};
const TEST_DECISION_STATE = { ticket: { body: 'I was charged twice and need a refund before Friday.' } };
const TEST_DECISION_ANSWERS = { urgent: { type: 'noul', noul: 0.9 }, team: { type: 'choice', choice: 'billing', probabilities: { billing: 0.95, access: 0.05 } } };

/**
 * The key the `live end-to-end` block calls with.
 */
const OPENROUTER_LIVE_API_KEY = process.env['OPENROUTER_API_KEY'];
const LIVE_TEST_MODEL = process.env['OPENROUTER_TEST_MODEL_ID'] ?? 'nvidia/nemotron-nano-9b-v2:free';

/**
 * Retries a live lookup a few times before failing.
 *
 * A generation is not queryable the instant its response returns — OpenRouter finalises it server-side
 * — so a bare call races the API and would fail intermittently for a reason that is not a defect. The
 * budget is deliberately generous: measured against the live API the lookup 404s for the first ~5
 * seconds after the response lands, so a tight retry loop is just a slower way to get a flake.
 *
 * @param fn - The lookup to run.
 * @param attempts - Attempts before the error is rethrown.
 * @returns The lookup's value.
 */
async function retryLive<T>(fn: () => Promise<T>, attempts = 10): Promise<T> {
  let lastError: unknown;

  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
  }

  throw lastError;
}

/**
 * A manual tool. `execute: false` is what makes the agent loop emit the call without running it. Under
 * `@openrouter/agent` 1.x a manual tool pauses on its own (`awaiting_client_tools`); `requireApproval` routes
 * that pause through `awaiting_approval` instead, which is the path this fixture pins.
 */
const DEFERRED_TOOL_NAME = 'await_external_review';
const deferredTool = tool({
  name: DEFERRED_TOOL_NAME,
  description: 'Waits on a decision made outside this process.',
  inputSchema: z.object({ subject: z.string() }),
  requireApproval: true,
  execute: false
});

/**
 * A manual tool WITHOUT `requireApproval`: under `@openrouter/agent` 1.x it pauses on its own
 * (`awaiting_client_tools`) rather than finishing the turn without the tool's result.
 */
const SIGNAL_TOOL_NAME = 'await_external_signal';
const signalTool = tool({
  name: SIGNAL_TOOL_NAME,
  description: 'Waits on a signal produced outside this process.',
  inputSchema: z.object({ subject: z.string() }),
  execute: false
});

describe('OpenRouterRunTaskService (firestore emulator)', () => {
  adminFirestoreFactory((f) => {
    interface TestStack {
      readonly service: OpenRouterRunTaskService;
      readonly fake: FakeOpenRouterClient;
      readonly storage: FakeStorageContext;
      readonly terminal: OpenRouterRunTaskExecutionResult[];
      readonly promptDocument: OpenRouterPromptDocument;
      readonly collections: ReturnType<typeof buildCollections>;
      readonly taskData: (key: string) => Promise<Maybe<OpenRouterRunTask>>;
      /**
       * Every request url the fake received, in order.
       */
      readonly urls: () => string[];
    }

    function buildCollections() {
      const context = f.firestoreContext;

      return {
        openRouterPromptCollection: openRouterPromptFirestoreCollection(context),
        openRouterPromptVersionCollectionFactory: openRouterPromptVersionFirestoreCollectionFactory(context),
        openRouterPromptVersionCollectionGroup: openRouterPromptVersionFirestoreCollectionGroup(context),
        openRouterRunTaskCollection: openRouterRunTaskFirestoreCollection(context)
      };
    }

    interface BuildStackConfig {
      readonly reply?: FakeOpenRouterReplyFactory | FakeOpenRouterReply;
      readonly tools?: readonly Tool[];
      readonly maxAttempts?: number;
      readonly config?: OpenRouterModelConfig;
      readonly promptKey?: string;
      /**
       * Client to run against, replacing the fake. Only the live end-to-end block passes one.
       */
      readonly client?: OpenRouterCore;
      /**
       * Explicit file attachment mode. Unset means the service's default, which is `signedUrl`.
       */
      readonly fileAttachmentMode?: OpenRouterFileAttachmentMode;
      /**
       * Questions to publish on the version, making the prompt a DECISION prompt.
       */
      readonly questions?: LlmDecisionQuestions;
      /**
       * What the fake System One model should answer a DECISION request with.
       */
      readonly decisionReply?: FakeOpenRouterDecisionReply;
      /**
       * The fake client's own SDK retry policy. Unset keeps the fake's `{ strategy: 'none' }`.
       */
      readonly sdkRetryConfig?: Maybe<NonNullable<RequestOptions['retries']>>;
      /**
       * The host's call on an `unknown` failure.
       */
      readonly isRetryableUnknownError?: IsRetryableUnknownErrorFunction;
    }

    async function buildStack(config?: BuildStackConfig): Promise<TestStack> {
      const collections = buildCollections();
      const promptKey = config?.promptKey ?? TEST_PROMPT_KEY;
      const promptService = openRouterPromptService({ collections, cacheDuration: 1 });
      const actionsContext = { ...firebaseServerActionsContext(), ...collections, firestoreContext: f.firestoreContext, openRouterPromptService: promptService };
      const actions = openRouterPromptServerActions(actionsContext);

      const promptDocument = await actions.createOpenRouterPrompt({ key: promptKey, name: 'Test Prompt' });
      // A decision version carries questions and a System One model instead of instructions and a chat
      // model — the two arms are exclusive, and publishing the wrong pairing is refused by the action.
      const decision = config?.questions != null;
      const publish = await actions.createOpenRouterPromptVersion({
        prompt: firestoreModelKey(openRouterPromptIdentity, promptKey),
        instructions: decision ? undefined : 'You are a test.',
        config: (config?.config ?? (decision ? TEST_DECISION_MODEL_CONFIG : TEST_MODEL_CONFIG)) as Record<string, unknown>,
        questions: config?.questions as Maybe<Record<string, unknown>>,
        activate: true
      });
      await publish(promptDocument);

      const baseReply = config?.reply ?? { text: 'ok' };
      const fake = fakeOpenRouterClient(config?.decisionReply == null ? baseReply : typeof baseReply === 'function' ? async (body, index) => ({ ...(await baseReply(body, index)), decision: config.decisionReply }) : { ...baseReply, decision: config.decisionReply }, { retryConfig: config?.sdkRetryConfig });
      const storage = fakeStorageContext();
      const terminal: OpenRouterRunTaskExecutionResult[] = [];

      const service = openRouterRunTaskService({
        collections,
        promptService,
        client: config?.client ?? fake.client,
        storageContext: storage.storageContext,
        fileAttachmentMode: config?.fileAttachmentMode,
        tools: config?.tools,
        maxAttempts: config?.maxAttempts,
        isRetryableUnknownError: config?.isRetryableUnknownError,
        onTerminalState: async (_document, result) => {
          terminal.push(result);
        }
      });

      return {
        service,
        fake,
        storage,
        terminal,
        promptDocument,
        collections,
        taskData: (key: string) => collections.openRouterRunTaskCollection.documentAccessor().loadDocumentForId(key).snapshotData(),
        urls: () => fake.urls
      };
    }

    // MARK: 1 — Queue drain
    describe('queue drain', () => {
      it('should drive 25 enqueued tasks to a terminal state in one sweep', async () => {
        const stack = await buildStack();

        for (let i = 0; i < 25; i += 1) {
          await stack.service.enqueueRunTask({ key: `drain_${i}`, promptKey: TEST_PROMPT_KEY, input: `task ${i}` });
        }

        const result = await openRouterRunTaskSweep({ service: stack.service, maxParallelTasks: 10, pageSize: 10 });

        expect(result.executed).toBe(25);
        expect(result.completed).toBe(25);
        expect(result.stoppedForTimeBudget).toBe(false);

        const states = await Promise.all(Array.from({ length: 25 }, (_, i) => stack.taskData(`drain_${i}`)));
        states.forEach((task) => expect(task?.s).toBe(OpenRouterRunTaskState.COMPLETE));
      });

      it('should claim in queue order', async () => {
        // Claim order is the assertable one: execution runs ten at a time, so completion order is not
        // meaningful, but which ten get claimed first is the whole of what `qat` decides. Queue order is the
        // ONLY order — a priority column would cost a second composite index and buy a second failure mode.
        const stack = await buildStack();
        const keys = ['q_first', 'q_second', 'q_third', 'q_fourth'];

        for (const key of keys) {
          await stack.service.enqueueRunTask({ key, promptKey: TEST_PROMPT_KEY, input: key });
          // Distinct `qat` values, so the sort has something to sort on.
          await new Promise((resolve) => setTimeout(resolve, 15));
        }

        const claimed = await stack.service.claimNextRunTasks({ limit: 10, leaseOwner: 'test' });
        expect(claimed.map((x) => x.id)).toEqual(keys);
      });
    });

    // MARK: 2 — Double-run safety
    describe('double-run safety', () => {
      it('should never execute a task twice across two concurrent sweeps', async () => {
        const executions: string[] = [];
        const stack = await buildStack({
          reply: (body) => {
            executions.push(JSON.stringify(body['input']));
            return { text: 'ok', delayMs: 25 };
          }
        });

        const keys = Array.from({ length: 8 }, (_, i) => `race_${i}`);

        for (const key of keys) {
          await stack.service.enqueueRunTask({ key, promptKey: TEST_PROMPT_KEY, input: key });
        }

        const [a, b] = await Promise.all([openRouterRunTaskSweep({ service: stack.service, maxParallelTasks: 8, pageSize: 8, leaseOwner: 'sweep_a' }), openRouterRunTaskSweep({ service: stack.service, maxParallelTasks: 8, pageSize: 8, leaseOwner: 'sweep_b' })]);

        const executedKeys = [...a.results, ...b.results].map((x) => x.key);
        expect(new Set(executedKeys).size).toBe(executedKeys.length);
        expect(new Set(executedKeys)).toEqual(new Set(keys));
        // One inference per task: the transactional claim is what makes that true, not the sweep loop.
        expect(stack.fake.callCount).toBe(keys.length);
      });
    });

    // MARK: 3 — Crash reclamation
    describe('crash reclamation', () => {
      it('should reclaim and complete a RUNNING task whose lease has gone stale', async () => {
        const stack = await buildStack();
        const document = stack.collections.openRouterRunTaskCollection.documentAccessor().loadDocumentForId('crashed');

        await document.accessor.set({
          s: OpenRouterRunTaskState.RUNNING,
          qat: new Date(Date.now() - MS_IN_HOUR),
          sat: new Date(Date.now() - MS_IN_HOUR),
          lat: new Date(Date.now() - MS_IN_HOUR),
          lo: 'a_sweep_that_died',
          at: 1,
          pk: TEST_PROMPT_KEY,
          pv: 1,
          in: [{ role: 'user', content: 'unfinished work' }]
        });

        const result = await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        expect(result.completed).toBe(1);
        expect((await stack.taskData('crashed'))?.s).toBe(OpenRouterRunTaskState.COMPLETE);
      });

      it('should NOT reclaim a RUNNING task whose lease is still fresh', async () => {
        const stack = await buildStack();
        const document = stack.collections.openRouterRunTaskCollection.documentAccessor().loadDocumentForId('healthy');

        await document.accessor.set({
          s: OpenRouterRunTaskState.RUNNING,
          qat: new Date(),
          lat: new Date(),
          lo: 'a_live_sweep',
          at: 1,
          pk: TEST_PROMPT_KEY,
          pv: 1,
          in: []
        });

        const result = await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });
        expect(result.executed).toBe(0);
      });
    });

    // MARK: 5 — StateAccessor round-trip
    describe('state accessor round trip', () => {
      it('should continue an interrupted multi-step run rather than restart it', async () => {
        // Turn 1 parks on a deferred tool; the resumed turn must carry the whole prior conversation,
        // because OpenRouter has no `previous_response_id` to carry it for us.
        const stack = await buildStack({
          tools: [deferredTool],
          reply: (_body, index) => (index === 0 ? { toolCalls: [{ callId: 'call_1', name: DEFERRED_TOOL_NAME, arguments: { subject: 'resume' } }] } : { text: 'continued' })
        });

        await stack.service.enqueueRunTask({ key: 'multistep', promptKey: TEST_PROMPT_KEY, input: 'please review this' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const parked = await stack.taskData('multistep');
        expect(parked?.s).toBe(OpenRouterRunTaskState.AWAITING_ASYNC_TOOLS);
        expect((parked?.msg ?? []).length).toBeGreaterThan(0);

        await stack.service.resolveDeferredTool({ key: 'multistep', taskId: 'call_1', output: { approved: true } });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        expect(stack.fake.callCount).toBe(2);

        const resumedInput = JSON.stringify(stack.fake.requests[1]['input']);
        // Continued: the original ask and the tool result are both on the second request.
        expect(resumedInput).toContain('please review this');
        expect(resumedInput).toContain('function_call_output');
        // …and the original ask appears exactly once, so the conversation was continued, not replayed.
        expect(resumedInput.split('please review this').length - 1).toBe(1);
      });
    });

    // MARK: 6 — Deferred tool resume
    describe('deferred tool resume', () => {
      it('should park at AWAITING_ASYNC_TOOLS and complete once resolved from another context', async () => {
        const stack = await buildStack({
          tools: [deferredTool],
          reply: (_body, index) => (index === 0 ? { toolCalls: [{ callId: 'call_defer', name: DEFERRED_TOOL_NAME, arguments: { subject: 'hiring' } }] } : { text: 'the reviewer approved it' })
        });

        await stack.service.enqueueRunTask({ key: 'deferred', promptKey: TEST_PROMPT_KEY, input: 'ask the reviewer' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const parked = await stack.taskData('deferred');
        expect(parked?.s).toBe(OpenRouterRunTaskState.AWAITING_ASYNC_TOOLS);
        expect(parked?.ptc?.map((x) => x.taskId)).toEqual(['call_defer']);
        // The lease is released while parked, so a crashed sweep does not hold a paused run hostage.
        expect(parked?.lat).toBeFalsy();

        // A sweep in between must NOT pick it back up: nothing has been resolved yet.
        const idle = await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });
        expect(idle.executed).toBe(0);

        // Resolution arrives from a separate context — a webhook, a worker, a human.
        const resolution = await stack.service.resolveDeferredTool({ key: 'deferred', taskId: 'call_defer', output: { decision: 'approve' } });
        expect(resolution.resolved).toBe(true);
        expect(resolution.ready).toBe(true);
        expect((await stack.taskData('deferred'))?.s).toBe(OpenRouterRunTaskState.QUEUED);

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const finished = await stack.taskData('deferred');
        expect(finished?.s).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(finished?.o).toBe('the reviewer approved it');
        // The pause data is cleared once replayed, so a later sweep cannot resume the same run again.
        expect(finished?.ptc ?? []).toEqual([]);
        expect(finished?.utr ?? []).toEqual([]);

        const resumedInput = JSON.stringify(stack.fake.requests[1]['input']);
        // The externally-produced output is on the wire — the thing the SDK's own resume API cannot do.
        expect(resumedInput).toContain('approve');
      });

      it('should park a run on a manual tool that does not require approval', async () => {
        // @openrouter/agent 1.x pauses on any manual tool call; @openrouter/sdk <=1.5.56 completed the run without it.
        const stack = await buildStack({
          tools: [signalTool],
          reply: (_body, index) => (index === 0 ? { toolCalls: [{ callId: 'call_signal', name: SIGNAL_TOOL_NAME, arguments: { subject: 'shipment' } }] } : { text: 'the signal arrived' })
        });

        await stack.service.enqueueRunTask({ key: 'signal', promptKey: TEST_PROMPT_KEY, input: 'wait for the signal' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const parked = await stack.taskData('signal');
        expect(parked?.s).toBe(OpenRouterRunTaskState.AWAITING_ASYNC_TOOLS);
        expect(parked?.ptc?.map((x) => x.taskId)).toEqual(['call_signal']);
        expect(stack.fake.callCount).toBe(1);
      });

      it('should treat a replayed resolution as a no-op', async () => {
        // Resolutions come from outside this process and can be delivered more than once.
        const stack = await buildStack({
          tools: [deferredTool],
          reply: (_body, index) => (index === 0 ? { toolCalls: [{ callId: 'call_dupe', name: DEFERRED_TOOL_NAME, arguments: { subject: 'x' } }] } : { text: 'done' })
        });

        await stack.service.enqueueRunTask({ key: 'dupe', promptKey: TEST_PROMPT_KEY, input: 'ask' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const first = await stack.service.resolveDeferredTool({ key: 'dupe', taskId: 'call_dupe', output: 1 });
        const second = await stack.service.resolveDeferredTool({ key: 'dupe', taskId: 'call_dupe', output: 1 });

        expect(first.resolved).toBe(true);
        expect(second.resolved).toBe(false);
        expect((await stack.taskData('dupe'))?.utr?.length).toBe(1);
      });

      it('should preserve the ORIGINAL qat when a resume returns the task to QUEUED', async () => {
        // `qat` is write-once, and both things that read it depend on that. It is the task's retention age,
        // so a rolling value would let a run cycling through tool resolutions keep pushing its own age
        // forward and never age out. And it is the claim order: a run waiting on a tool since yesterday
        // should be claimed ahead of one queued a minute ago, not sent to the back of the line.
        const stack = await buildStack({
          tools: [deferredTool],
          reply: (_body, index) => (index === 0 ? { toolCalls: [{ callId: 'call_qat', name: DEFERRED_TOOL_NAME, arguments: { subject: 'x' } }] } : { text: 'done' })
        });

        await stack.service.enqueueRunTask({ key: 'stable_qat', promptKey: TEST_PROMPT_KEY, input: 'ask' });
        const enqueuedAt = (await stack.taskData('stable_qat'))?.qat;
        expect(enqueuedAt).toBeInstanceOf(Date);

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });
        expect((await stack.taskData('stable_qat'))?.s).toBe(OpenRouterRunTaskState.AWAITING_ASYNC_TOOLS);

        // Enough of a gap that a reset would be visible.
        await new Promise((resolve) => setTimeout(resolve, 25));
        await stack.service.resolveDeferredTool({ key: 'stable_qat', taskId: 'call_qat', output: 1 });

        const resumed = await stack.taskData('stable_qat');
        expect(resumed?.s).toBe(OpenRouterRunTaskState.QUEUED);
        expect(resumed?.qat?.getTime()).toBe(enqueuedAt?.getTime());
      });
    });

    // MARK: 7 — Prompt versioning
    describe('prompt versioning', () => {
      it('should serve activeVersion to an unpinned caller and the pinned version to a pinned one', async () => {
        const collections = buildCollections();
        const promptService = openRouterPromptService({ collections });
        const actionsContext = { ...firebaseServerActionsContext(), ...collections, firestoreContext: f.firestoreContext, openRouterPromptService: promptService };
        const actions = openRouterPromptServerActions(actionsContext);

        const promptDocument = await actions.createOpenRouterPrompt({ key: 'versioned', name: 'Versioned' });
        const promptModelKey = firestoreModelKey(openRouterPromptIdentity, 'versioned');

        const publishV1 = await actions.createOpenRouterPromptVersion({ prompt: promptModelKey, instructions: 'version one', config: TEST_MODEL_CONFIG as Record<string, unknown>, activate: true });
        const v1 = await publishV1(promptDocument);
        expect(v1.version).toBe(1);
        expect(v1.activated).toBe(true);

        expect((await promptService.resolvePrompt({ promptKey: 'versioned' })).instructions).toBe('version one');

        const publishV2 = await actions.createOpenRouterPromptVersion({ prompt: promptModelKey, instructions: 'version two', config: TEST_MODEL_CONFIG as Record<string, unknown>, activate: true });
        const v2 = await publishV2(promptDocument);
        expect(v2.version).toBe(2);

        // The publish action clears the cache, so the promotion is visible immediately rather than after
        // the cache window — the whole point of `clearCachedPrompt`.
        expect((await promptService.resolvePrompt({ promptKey: 'versioned' })).instructions).toBe('version two');
        // A pinned caller is unaffected by the promotion. This is what OpenRouter Presets cannot do.
        expect((await promptService.resolvePrompt({ promptKey: 'versioned', version: 1 })).instructions).toBe('version one');
      });

      it('should edit the head version in place, and lock it once the next version exists', async () => {
        const collections = buildCollections();
        const promptService = openRouterPromptService({ collections });
        const actionsContext = { ...firebaseServerActionsContext(), ...collections, firestoreContext: f.firestoreContext, openRouterPromptService: promptService };
        const actions = openRouterPromptServerActions(actionsContext);

        const promptDocument = await actions.createOpenRouterPrompt({ key: 'editable', name: 'Editable' });
        const promptModelKey = firestoreModelKey(openRouterPromptIdentity, 'editable');
        const versionAccessor = collections.openRouterPromptVersionCollectionFactory(promptDocument).documentAccessor();

        const createV1 = await actions.createOpenRouterPromptVersion({ prompt: promptModelKey, instructions: 'first draft', config: TEST_MODEL_CONFIG as Record<string, unknown>, activate: true });
        await createV1(promptDocument);

        const v1Document = versionAccessor.loadDocumentForId(openRouterPromptVersionId(1));
        expect((await promptService.resolvePrompt({ promptKey: 'editable', version: 1 })).instructions).toBe('first draft');

        // The head version is editable, so iterating on a prompt does not mint a version per keystroke.
        // Only `instructions` is sent: the stored config has to survive the patch AND be what the edit is
        // validated against, or an edit this small would be refused for naming no model.
        const editV1 = await actions.updateOpenRouterPromptVersion({ instructions: 'second draft' });
        await editV1(v1Document);

        const editedV1 = await v1Document.snapshotData();
        expect(editedV1?.i).toBe('second draft');
        expect(editedV1?.c).toEqual(TEST_MODEL_CONFIG);
        // Visible immediately rather than after the cache window — a pinned resolution of the head version
        // is no longer cached forever, precisely because the head can still move.
        expect((await promptService.resolvePrompt({ promptKey: 'editable', version: 1 })).instructions).toBe('second draft');

        const createV2 = await actions.createOpenRouterPromptVersion({ prompt: promptModelKey, instructions: 'version two', config: TEST_MODEL_CONFIG as Record<string, unknown> });
        await createV2(promptDocument);

        // v1 stopped being the head, so it is now what every run that cites it said it was.
        expect((await v1Document.snapshotData())?.lk).toBe(true);

        const editLocked = await actions.updateOpenRouterPromptVersion({ instructions: 'rewriting history' });
        await expect(editLocked(v1Document)).rejects.toThrow('is locked');
        expect((await v1Document.snapshotData())?.i).toBe('second draft');

        // ...and the new head takes over as the editable one.
        const v2Document = versionAccessor.loadDocumentForId(openRouterPromptVersionId(2));
        expect((await v2Document.snapshotData())?.lk).toBeUndefined();

        const editV2 = await actions.updateOpenRouterPromptVersion({ instructions: 'version two, amended' });
        await editV2(v2Document);
        expect((await v2Document.snapshotData())?.i).toBe('version two, amended');
      });

      it('should record the resolved version on the run task at enqueue, not at dispatch', async () => {
        // A promotion between enqueue and dispatch must not change what a queued run is going to say.
        const stack = await buildStack({ promptKey: 'pinned-at-enqueue' });
        await stack.service.enqueueRunTask({ key: 'pinned_run', promptKey: 'pinned-at-enqueue', input: 'hello' });
        expect((await stack.taskData('pinned_run'))?.pv).toBe(1);
      });

      it('should surface a config warning rather than refusing to publish', async () => {
        const collections = buildCollections();
        const promptService = openRouterPromptService({ collections });
        const actionsContext = { ...firebaseServerActionsContext(), ...collections, firestoreContext: f.firestoreContext, openRouterPromptService: promptService };
        const actions = openRouterPromptServerActions(actionsContext);

        const promptDocument = await actions.createOpenRouterPrompt({ key: 'warned', name: 'Warned' });
        const publish = await actions.createOpenRouterPromptVersion({
          prompt: firestoreModelKey(openRouterPromptIdentity, 'warned'),
          // No pinned pdf engine: OpenRouter falls back to mistral-ocr silently, which is a warning and
          // not an error precisely because it produces a wrong answer rather than a failure.
          config: { model: 'openai/gpt-5.1', plugins: [{ id: 'file-parser' }] },
          activate: true
        });

        const result = await publish(promptDocument);
        expect(result.warnings.length).toBeGreaterThan(0);
        expect(result.warnings.join(' ')).toContain('mistral-ocr');
      });
    });

    // MARK: 7b — Code-defined prompts
    describe('prompt definitions', () => {
      const DEFINED_KEY = 'defined-prompt';

      function definition(version: number, instructions: string): OpenRouterPromptDefinition {
        return { promptKey: DEFINED_KEY, version, name: 'Defined', instructions, config: TEST_MODEL_CONFIG };
      }

      function buildServiceWithDefinition(version: number, instructions: string) {
        const collections = buildCollections();
        const promptService = openRouterPromptService({ collections, definitions: [definition(version, instructions)], cacheDuration: 1 });
        const actionsContext = { ...firebaseServerActionsContext(), ...collections, firestoreContext: f.firestoreContext, openRouterPromptService: promptService };

        return { promptService, actions: openRouterPromptServerActions(actionsContext) };
      }

      it('should serve a definition when nothing has been seeded', async () => {
        // The failure this exists for: an unseeded environment threw OpenRouterPromptResolutionError, which
        // is classified permanent, so the caller had no retry that could ever succeed.
        const { promptService } = buildServiceWithDefinition(1, 'from code');
        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY })).instructions).toBe('from code');
        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY })).version).toBe(1);
        // The definition is NOT a stored prompt, and must not pretend to be one.
        expect(await promptService.loadPrompt(DEFINED_KEY)).toBeUndefined();
      });

      it('should prefer the stored version once it is published at the definition version', async () => {
        const { promptService, actions } = buildServiceWithDefinition(1, 'from code');
        const promptDocument = await actions.createOpenRouterPrompt({ key: DEFINED_KEY, name: 'Defined' });

        const publish = await actions.createOpenRouterPromptVersion({ prompt: firestoreModelKey(openRouterPromptIdentity, DEFINED_KEY), instructions: 'from store', config: TEST_MODEL_CONFIG as Record<string, unknown>, activate: true });
        expect((await publish(promptDocument)).version).toBe(1);

        // Equal versions hand it to the store, which is what makes seeding take over authoring.
        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY })).instructions).toBe('from store');
      });

      it('should prefer the definition when its version is ahead of the stored one', async () => {
        // Drift control: bumping the definition's version is what lets code win back an environment that
        // was already seeded at a lower version.
        const { promptService, actions } = buildServiceWithDefinition(2, 'from newer code');
        const promptDocument = await actions.createOpenRouterPrompt({ key: DEFINED_KEY, name: 'Defined' });

        const publish = await actions.createOpenRouterPromptVersion({ prompt: firestoreModelKey(openRouterPromptIdentity, DEFINED_KEY), instructions: 'from store', config: TEST_MODEL_CONFIG as Record<string, unknown>, activate: true });
        await publish(promptDocument);

        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY })).instructions).toBe('from newer code');
        // The stored version is still readable by a caller that names it.
        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY, version: 1 })).instructions).toBe('from store');
      });

      it('should not let a newer definition overtake a store-locked prompt', async () => {
        // The lever's whole point: the prompt's content is maintained at runtime, so code bumping its
        // version must not decide what is served.
        const { promptService, actions } = buildServiceWithDefinition(2, 'from newer code');
        const promptDocument = await actions.createOpenRouterPrompt({ key: DEFINED_KEY, name: 'Defined' });

        const publish = await actions.createOpenRouterPromptVersion({ prompt: firestoreModelKey(openRouterPromptIdentity, DEFINED_KEY), instructions: 'from store', config: TEST_MODEL_CONFIG as Record<string, unknown>, activate: true });
        await publish(promptDocument);

        // Unlocked, code wins — the control for the assertion below.
        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY })).instructions).toBe('from newer code');

        const lock = await actions.updateOpenRouterPrompt({ key: firestoreModelKey(openRouterPromptIdentity, DEFINED_KEY), storeLocked: true });
        await lock(promptDocument);
        promptService.clearCachedPrompt(DEFINED_KEY);

        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY })).instructions).toBe('from store');
      });

      it('should still stand in with a definition when a store-locked prompt has nothing published', async () => {
        // Deliberately LENIENT. The lock prevents being overwritten, not being served — otherwise a
        // fresh emulator or a never-seeded project could not serve the prompt at all.
        const { promptService, actions } = buildServiceWithDefinition(1, 'from code');
        const promptDocument = await actions.createOpenRouterPrompt({ key: DEFINED_KEY, name: 'Defined' });
        const lock = await actions.updateOpenRouterPrompt({ key: firestoreModelKey(openRouterPromptIdentity, DEFINED_KEY), storeLocked: true });
        await lock(promptDocument);

        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY })).instructions).toBe('from code');
      });

      it('should skip a store-locked prompt when seeding, and say so', async () => {
        const { promptService, actions } = buildServiceWithDefinition(2, 'from newer code');
        const promptDocument = await actions.createOpenRouterPrompt({ key: DEFINED_KEY, name: 'Defined' });

        const publish = await actions.createOpenRouterPromptVersion({ prompt: firestoreModelKey(openRouterPromptIdentity, DEFINED_KEY), instructions: 'from store', config: TEST_MODEL_CONFIG as Record<string, unknown>, activate: true });
        await publish(promptDocument);

        const lock = await actions.updateOpenRouterPrompt({ key: firestoreModelKey(openRouterPromptIdentity, DEFINED_KEY), storeLocked: true });
        await lock(promptDocument);
        promptService.clearCachedPrompt(DEFINED_KEY);

        const result = await actions.seedOpenRouterPrompts({ promptKeys: [DEFINED_KEY] });

        expect(result.versionsPublished).toBe(0);
        expect(result.skipped).toBe(1);
        // Reported rather than silent: a definition that never lands otherwise looks exactly like a
        // seed that ran and had nothing to do.
        expect(result.warnings.some((x) => x.includes('store-locked'))).toBe(true);
        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY })).instructions).toBe('from store');
      });

      it('should set the lock from a definition, but only when it creates the prompt', async () => {
        const collections = buildCollections();
        const lockedDefinition: OpenRouterPromptDefinition = { promptKey: 'locked-on-create', version: 1, name: 'Locked', instructions: 'from code', config: TEST_MODEL_CONFIG, storeLocked: true };
        const promptService = openRouterPromptService({ collections, definitions: [lockedDefinition], cacheDuration: 1 });
        const actionsContext = { ...firebaseServerActionsContext(), ...collections, firestoreContext: f.firestoreContext, openRouterPromptService: promptService };
        const actions = openRouterPromptServerActions(actionsContext);

        const created = await actions.seedOpenRouterPrompts({ promptKeys: ['locked-on-create'] });
        expect(created.promptsCreated).toBe(1);
        expect((await promptService.loadPrompt('locked-on-create'))?.sl).toBe(true);

        // And the lock it just set takes effect: a second seed of the same definition is now refused.
        const again = await actions.seedOpenRouterPrompts({ promptKeys: ['locked-on-create'] });
        expect(again.skipped).toBe(1);
      });

      it('should serve a definition to a pinned caller when that version was never stored', async () => {
        // This is what lets a run enqueued against a definition still dispatch: enqueue records the
        // definition's version, and dispatch re-resolves pinned to it.
        const { promptService } = buildServiceWithDefinition(3, 'from code');
        expect((await promptService.resolvePrompt({ promptKey: DEFINED_KEY, version: 3 })).instructions).toBe('from code');

        await expect(promptService.resolvePrompt({ promptKey: DEFINED_KEY, version: 2 })).rejects.toThrow(OpenRouterPromptResolutionError);
      });
    });

    // MARK: 8 — Signed URL freshness
    describe('signed url freshness', () => {
      it('should mint a NEW signed url on a retry rather than replay an expired one', async () => {
        let clock = Date.parse('2026-01-01T00:00:00Z');
        const stack = await buildStack({
          maxAttempts: 3,
          reply: (_body, index) => (index === 0 ? { error: { code: 'server_error', message: 'upstream unavailable' } } : { text: 'parsed' })
        });

        stack.storage.now = () => clock;

        await stack.service.enqueueRunTask({
          key: 'with_file',
          promptKey: TEST_PROMPT_KEY,
          input: 'parse the attached resume',
          files: [{ storagePath: 'resumes/candidate.pdf', filename: 'candidate.pdf' }]
        });

        // `maxPages: 1` models two separate scheduler ticks: without it a single sweep would claim the
        // requeued task again on its next page and retry it immediately, inside the same wall clock.
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5, maxPages: 1 });
        expect((await stack.taskData('with_file'))?.s).toBe(OpenRouterRunTaskState.QUEUED);

        // Well past any sane signed-url lifetime.
        clock += MS_IN_HOUR * 6;
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5, maxPages: 1 });

        expect((await stack.taskData('with_file'))?.s).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(stack.storage.signed.length).toBe(2);
        expect(stack.storage.signed[0]).not.toBe(stack.storage.signed[1]);

        const firstUrl = urlsInRequest(stack.fake.requests[0]);
        const secondUrl = urlsInRequest(stack.fake.requests[1]);

        expect(firstUrl).toContain(stack.storage.signed[0]);
        expect(secondUrl).toContain(stack.storage.signed[1]);
        // The stale url is nowhere on the retry — the failure mode this test exists for.
        expect(secondUrl).not.toContain(stack.storage.signed[0]);
      });

      it('should never persist a signed url on the run task', async () => {
        const stack = await buildStack();

        await stack.service.enqueueRunTask({
          key: 'no_stored_url',
          promptKey: TEST_PROMPT_KEY,
          input: 'go',
          files: [{ storagePath: 'resumes/candidate.pdf', filename: 'candidate.pdf' }]
        });

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const task = await stack.taskData('no_stored_url');
        expect(JSON.stringify(task?.fp)).not.toContain('storage.example.com');
      });
    });

    // MARK: 8b — Inline (base64) file attachment
    describe('inline file attachment', () => {
      const INLINE_PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]); // "%PDF-1.7"
      const INLINE_PDF_BASE64 = Buffer.from(INLINE_PDF_BYTES).toString('base64');

      it('should send the file as file_data with no file_url at all', async () => {
        // The whole reason inline mode exists: OpenRouter dereferences a `file_url` from the public
        // internet, which cannot reach an object living in the Firebase storage emulator. This asserts
        // against the body the fake fetcher received — i.e. after the SDK's outbound serialization, which
        // is the only place the answer is real.
        const stack = await buildStack({ fileAttachmentMode: 'inlineData' });
        stack.storage.putObject('resumes/candidate.pdf', { bytes: INLINE_PDF_BYTES, contentType: 'application/pdf' });

        await stack.service.enqueueRunTask({
          key: 'inlined',
          promptKey: TEST_PROMPT_KEY,
          input: 'is this a resume?',
          files: [{ storagePath: 'resumes/candidate.pdf', filename: 'candidate.pdf' }]
        });

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        expect((await stack.taskData('inlined'))?.s).toBe(OpenRouterRunTaskState.COMPLETE);

        const body = JSON.stringify(stack.fake.requests[0]);
        expect(body).toContain(`data:application/pdf;base64,${INLINE_PDF_BASE64}`);
        expect(body).toContain('file_data');
        // Both halves matter: sending a url alongside the data leaves it undefined which one wins, and a
        // url is exactly what does not work here.
        expect(body).not.toContain('file_url');
        expect(stack.storage.signed.length).toBe(0);
      });

      it('should store only the path on the run task, never the base64', async () => {
        // `fp` is written once at enqueue and re-read on every attempt. Inlining there would put the whole
        // file into a document with a 1 MiB ceiling, and re-pay for it on every read.
        const stack = await buildStack({ fileAttachmentMode: 'inlineData' });
        stack.storage.putObject('resumes/candidate.pdf', { bytes: INLINE_PDF_BYTES, contentType: 'application/pdf' });

        await stack.service.enqueueRunTask({
          key: 'inlined_not_stored',
          promptKey: TEST_PROMPT_KEY,
          input: 'go',
          files: [{ storagePath: 'resumes/candidate.pdf', filename: 'candidate.pdf' }]
        });

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const task = await stack.taskData('inlined_not_stored');
        expect(task?.fp).toEqual([{ storagePath: 'resumes/candidate.pdf', filename: 'candidate.pdf' }]);
        expect(JSON.stringify(task?.fp)).not.toContain(INLINE_PDF_BASE64);
      });

      it('should keep the base64 out of the conversation a state-accessor save persists', async () => {
        // With tools in play the SDK persists the whole assembled conversation through the state accessor.
        // Unstripped, that writes the file into `msg` on every save — and then replays a stale copy of it
        // on the resume, since `load()` re-points parts it can still find.
        const stack = await buildStack({
          fileAttachmentMode: 'inlineData',
          tools: [deferredTool],
          reply: (_body, index) => (index === 0 ? { toolCalls: [{ callId: 'call_inline', name: DEFERRED_TOOL_NAME, arguments: { subject: 'resume' } }] } : { text: 'reviewed' })
        });

        stack.storage.putObject('resumes/candidate.pdf', { bytes: INLINE_PDF_BYTES, contentType: 'application/pdf' });

        await stack.service.enqueueRunTask({
          key: 'inlined_state',
          promptKey: TEST_PROMPT_KEY,
          input: 'review the attached resume',
          files: [{ storagePath: 'resumes/candidate.pdf', filename: 'candidate.pdf' }]
        });

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const parked = await stack.taskData('inlined_state');
        expect(parked?.s).toBe(OpenRouterRunTaskState.AWAITING_ASYNC_TOOLS);
        expect((parked?.msg ?? []).length).toBeGreaterThan(0);
        expect(JSON.stringify(parked?.msg)).not.toContain(INLINE_PDF_BASE64);
        // The filename survives, because that is the key `load()` rejoins the fresh attachment on.
        expect(JSON.stringify(parked?.msg)).toContain('candidate.pdf');

        // …and the resume still carries the file, re-read for the new attempt rather than replayed.
        await stack.service.resolveDeferredTool({ key: 'inlined_state', taskId: 'call_inline', output: { approved: true } });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        expect((await stack.taskData('inlined_state'))?.s).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(JSON.stringify(stack.fake.requests[1])).toContain(INLINE_PDF_BASE64);
      });
    });

    // MARK: 9 — Annotation reuse
    describe('annotation reuse', () => {
      it('should resubmit the cached parse instead of the file, so the pdf is not parsed again', async () => {
        const stack = await buildStack();

        await stack.collections.openRouterRunTaskCollection
          .documentAccessor()
          .loadDocumentForId('annotated')
          .accessor.set({
            s: OpenRouterRunTaskState.QUEUED,
            qat: new Date(),
            at: 1,
            pk: TEST_PROMPT_KEY,
            pv: 1,
            in: [{ role: 'user', content: 'summarize the attached resume' }],
            fp: [{ storagePath: 'resumes/candidate.pdf', filename: 'candidate.pdf' }],
            fa: [{ hash: 'sha256:already-parsed', filename: 'candidate.pdf', content: 'PARSED RESUME TEXT' }]
          });

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const body = JSON.stringify(stack.fake.requests[0]);
        // The parse rides along as text, which the SDK's request schema preserves…
        expect(body).toContain('PARSED RESUME TEXT');
        expect(body).toContain('sha256:already-parsed');
        // …and the document itself is NOT re-attached, which is the only thing that actually prevents a
        // re-parse: an echo the provider is free to ignore cannot.
        expect(body).not.toContain('input_file');
        expect(body).not.toContain('storage.example.com');
      });

      it('should still attach a file whose parse is not cached', async () => {
        const stack = await buildStack();

        await stack.service.enqueueRunTask({
          key: 'uncached',
          promptKey: TEST_PROMPT_KEY,
          input: 'summarize this',
          files: [{ storagePath: 'resumes/other.pdf', filename: 'other.pdf' }]
        });

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });
        expect(JSON.stringify(stack.fake.requests[0])).toContain('storage.example.com');
      });
    });

    // MARK: Non-blocking + immediate kickoff
    describe('non-blocking enqueue', () => {
      it('should return from enqueueRunTask in milliseconds with the task still QUEUED', async () => {
        // The whole objective: the owning checkpoint writes one document and returns. If this ever
        // starts waiting on inference, the migration has lost the thing it was for.
        const stack = await buildStack({ reply: { text: 'slow', delayMs: 750 } });

        const startedAt = Date.now();
        const result = await stack.service.enqueueRunTask({ key: 'nonblocking', promptKey: TEST_PROMPT_KEY, input: 'long running work' });
        const elapsed = Date.now() - startedAt;

        expect(result.created).toBe(true);
        expect(result.task.s).toBe(OpenRouterRunTaskState.QUEUED);
        expect(elapsed).toBeLessThan(500);
        expect(stack.fake.callCount).toBe(0);
      });

      it('should reuse an existing run rather than restart it when a checkpoint is re-entered', async () => {
        const stack = await buildStack();

        const first = await stack.service.enqueueRunTask({ key: 'idempotent', promptKey: TEST_PROMPT_KEY, input: 'once' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });
        const second = await stack.service.enqueueRunTask({ key: 'idempotent', promptKey: TEST_PROMPT_KEY, input: 'once' });

        expect(first.created).toBe(true);
        expect(second.created).toBe(false);
        expect(second.task.s).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(stack.fake.callCount).toBe(1);
      });
    });

    describe('immediate kickoff', () => {
      it('should invoke the terminal-state handler as soon as a run finishes', async () => {
        // The in-process replacement for OpenAI's completion webhook: the owning NotificationTask is
        // expedited here, without an inbound round-trip and without waiting for the next natural sweep.
        const stack = await buildStack();

        await stack.service.enqueueRunTask({ key: 'kickoff_ok', promptKey: TEST_PROMPT_KEY, input: 'go' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        expect(stack.terminal.map((x) => x.key)).toEqual(['kickoff_ok']);
        expect(stack.terminal[0].state).toBe(OpenRouterRunTaskState.COMPLETE);
      });

      it('should invoke the terminal-state handler on a definitive failure but not on a retry', async () => {
        const stack = await buildStack({ maxAttempts: 2, reply: { error: { code: 'server_error', message: 'nope' } } });

        await stack.service.enqueueRunTask({ key: 'kickoff_fail', promptKey: TEST_PROMPT_KEY, input: 'go' });

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5, maxPages: 1 });
        // First attempt requeued — the owning work is not done, so nothing is expedited.
        expect(stack.terminal).toEqual([]);
        expect((await stack.taskData('kickoff_fail'))?.s).toBe(OpenRouterRunTaskState.QUEUED);

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5, maxPages: 1 });
        expect((await stack.taskData('kickoff_fail'))?.s).toBe(OpenRouterRunTaskState.FAILED);
        expect(stack.terminal.map((x) => x.state)).toEqual([OpenRouterRunTaskState.FAILED]);
      });

      it('should spend exactly maxAttempts attempts before failing', async () => {
        // The claim increments the attempt counter, so an off-by-one here spends the budget a tick early
        // and fails a task with a retry still owed to it.
        const stack = await buildStack({ maxAttempts: 3, reply: { error: { code: 'server_error', message: 'nope' } } });

        await stack.service.enqueueRunTask({ key: 'attempt_budget', promptKey: TEST_PROMPT_KEY, input: 'go' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const task = await stack.taskData('attempt_budget');
        expect(task?.s).toBe(OpenRouterRunTaskState.FAILED);
        expect(task?.at).toBe(3);
        expect(stack.fake.callCount).toBe(3);
        expect(task?.e?.message).toBe('nope');
      });

      it('should fail an unknown failure at once when the host refuses it', async () => {
        const stack = await buildStack({ maxAttempts: 3, reply: { throws: new Error('unrecognised') }, isRetryableUnknownError: () => false });

        await stack.service.enqueueRunTask({ key: 'unknown_refused', promptKey: TEST_PROMPT_KEY, input: 'go' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const task = await stack.taskData('unknown_refused');
        expect(task?.s).toBe(OpenRouterRunTaskState.FAILED);
        expect(task?.at).toBe(1);
        // the SDK wraps a thrown fetch error as its `UnexpectedClientError`, which the classifier reads as `unknown`
        expect(task?.e?.message).toContain('unrecognised');
      });

      it('should requeue an unknown failure by default', async () => {
        const stack = await buildStack({ maxAttempts: 3, reply: { throws: new Error('unrecognised') } });

        await stack.service.enqueueRunTask({ key: 'unknown_default', promptKey: TEST_PROMPT_KEY, input: 'go' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5, maxPages: 1 });

        const task = await stack.taskData('unknown_default');
        expect(task?.s).toBe(OpenRouterRunTaskState.QUEUED);
        expect(task?.at).toBe(1);
      });
    });

    describe('decision runs', () => {
      it('should dispatch a decision run to the systemone route and store its answers', async () => {
        const stack = await buildStack({ promptKey: 'decision-run', questions: TEST_DECISION_QUESTIONS, decisionReply: { answers: TEST_DECISION_ANSWERS } });

        await stack.service.enqueueRunTask({ key: 'decide_ok', promptKey: 'decision-run', state: TEST_DECISION_STATE });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        // The URL, not just the body: a decision answered off `/responses` would produce a perfectly
        // shaped failure with nothing pointing at the route as the cause.
        expect(stack.urls()[0]).toBe('https://openrouter.ai/api/v1/systemone');
        expect(Object.keys(stack.fake.requests[0]).sort()).toEqual(['model', 'questions', 'session_id', 'state', 'trace']);
        expect(stack.fake.requests[0]['model']).toBe(OPENROUTER_JEV_1_13_MODEL_ID);

        const task = await stack.taskData('decide_ok');
        expect(task?.s).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(task?.an?.['urgent']).toEqual({ type: 'noul', noul: 0.9 });
        // Answers land on `an`, never on the completion arm's `o` / `j`.
        expect(task?.o).toBeFalsy();
        expect(task?.u?.cost).toBeGreaterThan(0);
      });

      it('should merge a run`s own questions over the version`s stored ones', async () => {
        const stack = await buildStack({ promptKey: 'decision-merge', questions: TEST_DECISION_QUESTIONS, decisionReply: { answers: { ...TEST_DECISION_ANSWERS, extra: { type: 'noul', noul: 0.1 } } } });

        await stack.service.enqueueRunTask({ key: 'decide_merge', promptKey: 'decision-merge', state: TEST_DECISION_STATE, questions: { extra: llmNoulQuestion('`ticket.body` mentions a date.') } });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        expect(Object.keys(stack.fake.requests[0]['questions'] as object).sort()).toEqual(['extra', 'team', 'urgent']);
        expect((await stack.taskData('decide_merge'))?.s).toBe(OpenRouterRunTaskState.COMPLETE);
      });

      it('should fail a run whose reply left the declared answer space, without spending retries on it', async () => {
        // A membership fault is a defect in the reply, not a transient one — asking again three times
        // reaches the same answer three times.
        const stack = await buildStack({ promptKey: 'decision-fault', questions: TEST_DECISION_QUESTIONS, maxAttempts: 3, decisionReply: { answers: { urgent: { type: 'noul', noul: 0.9 }, team: { type: 'choice', choice: 'nonexistent-team' } } } });

        await stack.service.enqueueRunTask({ key: 'decide_fault', promptKey: 'decision-fault', state: TEST_DECISION_STATE });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const task = await stack.taskData('decide_fault');
        expect(task?.s).toBe(OpenRouterRunTaskState.FAILED);
        expect(task?.at).toBe(1);
        expect(stack.fake.callCount).toBe(1);
        expect(task?.e?.message).toContain('choice-off-option');
      });

      it('should fail a decision run whose 200 reply the SDK cannot decode, without spending retries on it', async () => {
        // No `usage`, which the SDK's decision response schema requires: the SDK throws a real ResponseValidationError
        // for a 2xx it was billed for. Asking again would bill the same call for the same undecodable answer.
        const stack = await buildStack({ promptKey: 'decision-undecodable', questions: TEST_DECISION_QUESTIONS, maxAttempts: 3, decisionReply: { rawBody: { id: 'gen_dec_0', model: 'typesafe/jev-1.13-20260917', answers: {} } } });

        await stack.service.enqueueRunTask({ key: 'decide_undecodable', promptKey: 'decision-undecodable', state: TEST_DECISION_STATE });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const task = await stack.taskData('decide_undecodable');
        expect(task?.s).toBe(OpenRouterRunTaskState.FAILED);
        expect(task?.at).toBe(1);
        expect(stack.fake.callCount).toBe(1);
        // The stored code and message are what the run already stored for this error; only its classification moved.
        expect(task?.e?.code).toBe('ResponseValidationError');
        expect(task?.e?.message).toBe('Response validation failed');
      });
    });

    describe('immediate execution', () => {
      it('should finish a run inside the enqueue call, with no sweep at all', async () => {
        const stack = await buildStack();

        const result = await stack.service.enqueueRunTask({ key: 'immediate_ok', promptKey: TEST_PROMPT_KEY, input: 'go', immediate: true });

        expect(result.created).toBe(true);
        expect(result.execution?.state).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(stack.fake.callCount).toBe(1);
        // The document is written either way, so a consumer's readRunTask contract does not change shape
        // depending on whether the inline attempt happened to succeed.
        expect((await stack.taskData('immediate_ok'))?.s).toBe(OpenRouterRunTaskState.COMPLETE);
      });

      it('should leave a retryable failure QUEUED for the sweep rather than throwing out of the enqueue', async () => {
        // The case the flag exists for: OpenRouter is down, and the run has to survive this process.
        let callIndex = 0;
        const stack = await buildStack({
          maxAttempts: 3,
          reply: () => {
            callIndex += 1;
            return callIndex === 1 ? { status: 503 } : { text: 'recovered' };
          }
        });

        const result = await stack.service.enqueueRunTask({ key: 'immediate_retry', promptKey: TEST_PROMPT_KEY, input: 'go', immediate: true });

        expect(result.execution?.state).toBe(OpenRouterRunTaskState.QUEUED);
        expect((await stack.taskData('immediate_retry'))?.s).toBe(OpenRouterRunTaskState.QUEUED);

        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const task = await stack.taskData('immediate_retry');
        expect(task?.s).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(task?.o).toBe('recovered');
      });

      it("should leave a 503 QUEUED even when the client's own SDK retry is on", async () => {
        // The production client sets no retryConfig, so the SDK's default backoff would absorb the 503 inside this
        // attempt and COMPLETE with two calls. The request's own `retries: none` keeps it one attempt, so the run
        // task's classifier sees the 503 and the sweep owns the retry. A fast backoff fails a regression in ms.
        const fastSdkBackoff: NonNullable<RequestOptions['retries']> = { strategy: 'backoff', backoff: { initialInterval: 1, maxInterval: 5, exponent: 1, maxElapsedTime: 200 }, retryConnectionErrors: true };
        let callIndex = 0;
        const stack = await buildStack({
          maxAttempts: 3,
          sdkRetryConfig: fastSdkBackoff,
          reply: () => {
            callIndex += 1;
            return callIndex === 1 ? { status: 503 } : { text: 'recovered' };
          }
        });

        const result = await stack.service.enqueueRunTask({ key: 'immediate_sdk_retry_on', promptKey: TEST_PROMPT_KEY, input: 'go', immediate: true });

        expect(result.execution?.state).toBe(OpenRouterRunTaskState.QUEUED);
        expect(stack.fake.callCount).toBe(1);
      });

      it('should fail a deterministic error on the first attempt rather than queueing it', async () => {
        // Three sweep ticks would only reach the same 400 more slowly.
        const stack = await buildStack({ maxAttempts: 3, reply: { status: 400 } });

        const result = await stack.service.enqueueRunTask({ key: 'immediate_permanent', promptKey: TEST_PROMPT_KEY, input: 'go', immediate: true });

        expect(result.execution?.state).toBe(OpenRouterRunTaskState.FAILED);

        const task = await stack.taskData('immediate_permanent');
        expect(task?.s).toBe(OpenRouterRunTaskState.FAILED);
        expect(task?.at).toBe(1);
      });

      it('should not run a task it did not win the lease on', async () => {
        const stack = await buildStack();

        await stack.service.enqueueRunTask({ key: 'immediate_idempotent', promptKey: TEST_PROMPT_KEY, input: 'go', immediate: true });
        // Re-entering the checkpoint reuses the finished run, so there is nothing claimable and nothing
        // is asked a second time.
        const second = await stack.service.enqueueRunTask({ key: 'immediate_idempotent', promptKey: TEST_PROMPT_KEY, input: 'go', immediate: true });

        expect(second.created).toBe(false);
        expect(second.execution).toBeUndefined();
        expect(stack.fake.callCount).toBe(1);
      });

      it('should run a decision immediately too', async () => {
        const stack = await buildStack({ promptKey: 'decision-immediate', questions: TEST_DECISION_QUESTIONS, decisionReply: { answers: TEST_DECISION_ANSWERS } });

        const result = await stack.service.enqueueRunTask({ key: 'decide_now', promptKey: 'decision-immediate', state: TEST_DECISION_STATE, immediate: true });

        expect(result.execution?.state).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(result.execution?.decision?.answers['urgent']).toEqual({ type: 'noul', noul: 0.9 });
        expect(stack.urls()[0]).toBe('https://openrouter.ai/api/v1/systemone');
      });
    });

    // MARK: Retention
    describe('retention', () => {
      const OVER_AGE = new Date(Date.now() - OPENROUTER_RUN_TASK_MAX_AGE - MS_IN_HOUR);
      const IN_AGE = new Date(Date.now() - MS_IN_HOUR);

      interface SeedTaskConfig {
        readonly stack: TestStack;
        readonly key: string;
        readonly state: OpenRouterRunTaskState;
        readonly qat: Date;
        readonly overrides?: Partial<OpenRouterRunTask>;
      }

      async function seedTask(config: SeedTaskConfig) {
        const { stack, key, state, qat, overrides } = config;

        await stack.collections.openRouterRunTaskCollection
          .documentAccessor()
          .loadDocumentForId(key)
          .accessor.set({ s: state, qat, at: 1, pk: TEST_PROMPT_KEY, pv: 1, in: [], ...overrides });
      }

      it('should delete an over-age task in EVERY state', async () => {
        // The ceiling is the whole requirement. A run task is a short-lived execution record —
        // NotificationTask owns retrying and durable persistence — so nothing outlives the age, and a task
        // still RUNNING a week after it was queued has been lease-reclaimed and re-attempted for a week,
        // which is the clearest case of all for deleting it.
        const stack = await buildStack();

        await seedTask({ stack, key: 'old_queued', state: OpenRouterRunTaskState.QUEUED, qat: OVER_AGE });
        // A FRESH lease, so nothing else in the system would touch this one.
        await seedTask({ stack, key: 'old_running', state: OpenRouterRunTaskState.RUNNING, qat: OVER_AGE, overrides: { lat: new Date(), lo: 'a_live_sweep' } });
        await seedTask({ stack, key: 'old_complete', state: OpenRouterRunTaskState.COMPLETE, qat: OVER_AGE, overrides: { fat: OVER_AGE, o: 'answered' } });
        await seedTask({ stack, key: 'old_awaiting', state: OpenRouterRunTaskState.AWAITING_ASYNC_TOOLS, qat: OVER_AGE, overrides: { ptc: [{ callId: 'c1', name: 't', taskId: 'k1' }] } });

        const result = await openRouterRunTaskExpirationSweep({ service: stack.service });

        expect(result.deleted).toBe(4);
        expect(result.pages).toBe(1);
        expect(await stack.taskData('old_queued')).toBeUndefined();
        expect(await stack.taskData('old_running')).toBeUndefined();
        expect(await stack.taskData('old_complete')).toBeUndefined();
        expect(await stack.taskData('old_awaiting')).toBeUndefined();
      });

      it('should NOT delete a task still inside its retention age', async () => {
        const stack = await buildStack();

        await seedTask({ stack, key: 'recent_queued', state: OpenRouterRunTaskState.QUEUED, qat: IN_AGE });
        await seedTask({ stack, key: 'recent_complete', state: OpenRouterRunTaskState.COMPLETE, qat: IN_AGE, overrides: { fat: IN_AGE } });

        const result = await openRouterRunTaskExpirationSweep({ service: stack.service });

        expect(result.deleted).toBe(0);
        expect(await stack.taskData('recent_queued')).toBeDefined();
        expect(await stack.taskData('recent_complete')).toBeDefined();
      });

      it('should page through more expired tasks than one page holds', async () => {
        // Proves the cursor-less loop terminates. No cursor is needed because the page just deleted no
        // longer matches the query, so re-running it IS the next page.
        const stack = await buildStack();

        for (let i = 0; i < 7; i += 1) {
          await seedTask({ stack, key: `paged_${i}`, state: OpenRouterRunTaskState.COMPLETE, qat: new Date(OVER_AGE.getTime() + i) });
        }

        const result = await openRouterRunTaskExpirationSweep({ service: stack.service, pageSize: 3 });

        expect(result.deleted).toBe(7);
        expect(result.pages).toBe(3);
        const remaining = await Promise.all(Array.from({ length: 7 }, (_, i) => stack.taskData(`paged_${i}`)));
        remaining.forEach((task) => expect(task).toBeUndefined());
      });

      it('should not abort the drain sweep when a running task is deleted mid-flight', async () => {
        // Traced: the delete lands after executeRunTask already read the task, so its null guard does not
        // fire, and the next `document.update()` throws NOT_FOUND — including the write recordFailure()
        // makes while handling the FIRST throw, which is outside any try. Without the guard that rejection
        // propagates through performTasksInParallel and takes the whole sweep down, discarding every result
        // it had already collected. The sweep must RESOLVE with `failed: 1`, not reject.
        const collections = buildCollections();
        const stack = await buildStack({
          reply: async (_body, index) => {
            if (index === 0) {
              await collections.openRouterRunTaskCollection.documentAccessor().loadDocumentForId('deleted_midflight').accessor.delete();
            }

            return { text: 'answered into the void' };
          }
        });

        await stack.service.enqueueRunTask({ key: 'deleted_midflight', promptKey: TEST_PROMPT_KEY, input: 'go' });
        // A distinct `qat`, so claim order — and therefore which task the index-0 reply belongs to — is
        // deterministic rather than a millisecond race.
        await new Promise((resolve) => setTimeout(resolve, 15));
        await stack.service.enqueueRunTask({ key: 'survivor', promptKey: TEST_PROMPT_KEY, input: 'go' });

        // Serial execution, so the index-0 call is the first-queued task's.
        const result = await openRouterRunTaskSweep({ service: stack.service, maxParallelTasks: 1, pageSize: 5, maxPages: 1 });

        expect(result.failed).toBe(1);
        expect(result.executed).toBe(2);
        expect(await stack.taskData('deleted_midflight')).toBeUndefined();
        // The other task's result survived rather than being discarded with the rejection.
        expect((await stack.taskData('survivor'))?.s).toBe(OpenRouterRunTaskState.COMPLETE);
        // The owning NotificationTask still learns the run is not coming.
        expect(stack.terminal.map((x) => x.key).sort()).toEqual(['deleted_midflight', 'survivor']);
      });
    });

    // MARK: file_search passthrough (the half of the spike that needs no credentials)
    describe('file_search hosted tool', () => {
      async function publishWithConfig(promptKey: string, config: Record<string, unknown>) {
        const collections = buildCollections();
        const promptService = openRouterPromptService({ collections });
        const actionsContext = { ...firebaseServerActionsContext(), ...collections, firestoreContext: f.firestoreContext, openRouterPromptService: promptService };
        const actions = openRouterPromptServerActions(actionsContext);

        const promptDocument = await actions.createOpenRouterPrompt({ key: promptKey, name: promptKey });
        const publish = await actions.createOpenRouterPromptVersion({ prompt: firestoreModelKey(openRouterPromptIdentity, promptKey), config, activate: true });

        return publish(promptDocument);
      }

      it('should send a hosted file_search tool on the wire, in wire case', async () => {
        // Half the file_search spike needs no credentials: before asking whether OpenRouter HONOURS the
        // tool, establish whether our own stack can even send one. This asserts against the body the fake
        // fetcher received — i.e. after the SDK's own outbound serialization, which is where a hosted
        // entry used to be dropped (no client tools) or throw (with them) inside `callModel`.
        const config = { ...TEST_MODEL_CONFIG, tools: [openRouterFileSearchTool(['vs_test_store'], 5)], include: ['file_search_call.results'] };
        const stack = await buildStack({ promptKey: 'file-search', config: config as OpenRouterModelConfig });

        await stack.service.enqueueRunTask({ key: 'file_search_run', promptKey: 'file-search', input: 'quote one sentence from the knowledge base' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        expect((await stack.taskData('file_search_run'))?.s).toBe(OpenRouterRunTaskState.COMPLETE);

        const body = stack.fake.requests[0];
        expect(body['tools']).toEqual([{ type: 'file_search', vector_store_ids: ['vs_test_store'], max_num_results: 5 }]);
        expect(body['include']).toEqual(['file_search_call.results']);
      });

      it('should merge a hosted tool with a converted client tool rather than choosing one', async () => {
        // The two are NOT mutually exclusive. The agent's `callModel` converts the client tool and passes the
        // hosted one — a server tool — through untouched and in order.
        const config = { ...TEST_MODEL_CONFIG, tools: [openRouterFileSearchTool(['vs_test_store'])] };
        const stack = await buildStack({ promptKey: 'file-search-with-client-tool', config: config as OpenRouterModelConfig, tools: [deferredTool] });

        await stack.service.enqueueRunTask({ key: 'merged_tools_run', promptKey: 'file-search-with-client-tool', input: 'go' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        const sentTools = stack.fake.requests[0]['tools'] as { type: string; name?: string }[];
        expect(sentTools.map((x) => x.type)).toEqual(['function', 'file_search']);
        expect(sentTools[0].name).toBe(DEFERRED_TOOL_NAME);
        expect(sentTools[1]).toEqual({ type: 'file_search', vector_store_ids: ['vs_test_store'] });
      });

      it('should call out a file_search tool authored in wire case specifically', async () => {
        // The SDK names the field `vectorStoreIds` and strips anything else during outbound
        // serialization, so the wire-cased spelling yields a tool that searches nothing.
        await expect(publishWithConfig('bad-file-search', { model: 'openai/gpt-5.1', tools: [{ type: 'file_search', vector_store_ids: ['vs_test_store'] }] })).rejects.toThrow(/vectorStoreIds/);
      });
    });

    // MARK: End-to-end against the live API
    // Whether the `live end-to-end` block runs against the real API: `OPENROUTER_LIVE_SPECS` is `1` / `true`
    // (trimmed, any case: `describeIfEnvFlag` from `@dereekb/util/test`). Every other block runs against a fake
    // client and needs no credentials. Never inferred from the key, which Nx always loads from the workspace
    // `.env.local` / `.env` and an empty override cannot blank — the same gate the openrouter package's own live
    // probes use.
    describeIfEnvFlag('OPENROUTER_LIVE_SPECS')('live end-to-end', () => {
      it('should drain a real run and resolve its stored generation id', async () => {
        // The plan's end-to-end bullet, minus the one part this repo cannot reach: no app here consumes
        // the models, so there is no model API for the callModel MCP to drive. Everything else is the
        // real thing — `openRouterPromptServerActions` is exactly what that MCP would call, and the
        // client is a live `OpenRouterCore` rather than the fake.
        const client = new OpenRouterClient({ apiKey: OPENROUTER_LIVE_API_KEY as string });
        // The cap is generous on purpose: a hybrid reasoning model spends output tokens on reasoning
        // first, so a tight one truncates the answer away and leaves `o` empty on an otherwise fine run.
        const stack = await buildStack({ promptKey: 'live-e2e', config: { model: LIVE_TEST_MODEL, maxOutputTokens: 2048 }, client });

        await stack.service.enqueueRunTask({ key: 'live_run', promptKey: 'live-e2e', input: 'Reply with exactly: OK' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 1 });

        const task = await stack.taskData('live_run');
        expect(task?.s, `The live run did not complete: ${JSON.stringify(task?.e)}`).toBe(OpenRouterRunTaskState.COMPLETE);
        expect(task?.o).toBeTruthy();
        expect(task?.u?.totalTokens ?? 0).toBeGreaterThan(0);
        // Cost is reported even on a free model, where it is 0 — its PRESENCE is the assertion.
        expect(task?.u?.cost).toBeDefined();

        const generationId = (task?.gi ?? [])[0];
        expect(generationId).toBeTruthy();

        // A generation is not queryable the instant its response returns, so this is given a few tries
        // before it counts as a failure rather than as a race.
        const generation = await retryLive(() => openRouterGeneration({ client, id: generationId }));
        expect(generation.id).toBe(generationId);
        expect(generation.model).toContain(LIVE_TEST_MODEL.split(':')[0]);
      }, 120_000);
    });

    // MARK: Trace
    describe('trace metadata', () => {
      it('should carry the run task key as a trace attribute on every request', async () => {
        const stack = await buildStack();

        await stack.service.enqueueRunTask({ key: 'traced', promptKey: TEST_PROMPT_KEY, input: 'go' });
        await openRouterRunTaskSweep({ service: stack.service, pageSize: 5 });

        // This is the correlation handle the broadcast webhook reads back off the OTLP span.
        expect(JSON.stringify(stack.fake.requests[0]['trace'])).toContain('traced');
      });
    });
  });
});

// MARK: Webhook reconciliation
describe('openRouter broadcast reconciliation (firestore emulator)', () => {
  adminFirestoreFactory((f) => {
    let collections: { openRouterRunTaskCollection: ReturnType<typeof openRouterRunTaskFirestoreCollection> };

    beforeEach(() => {
      collections = { openRouterRunTaskCollection: openRouterRunTaskFirestoreCollection(f.firestoreContext) };
    });

    async function seedCompletedTask(key: string) {
      const document = collections.openRouterRunTaskCollection.documentAccessor().loadDocumentForId(key);

      await document.accessor.set({
        s: OpenRouterRunTaskState.COMPLETE,
        qat: new Date(),
        fat: new Date(),
        at: 1,
        pk: TEST_PROMPT_KEY,
        pv: 1,
        in: [],
        o: 'the answer',
        gi: ['gen_local'],
        u: { inputTokens: 1, outputTokens: 1, totalTokens: 2, cost: 0.0001 }
      });

      return document;
    }

    it('should land generation id and usage on the run task named by the trace', async () => {
      const document = await seedCompletedTask('broadcast_target');
      const payload = broadcastPayload({ runTaskKey: 'broadcast_target', generationId: 'gen_upstream', cost: 0.0425, promptTokens: 900, completionTokens: 120, totalTokens: 1020 });

      const handled = await handleBroadcastAtController(payload, collections);
      expect(handled).toBe(1);

      const task = await document.snapshotData();
      expect(task?.gi).toEqual(['gen_local', 'gen_upstream']);
      // Cost is finalised server-side, so the broadcast value is the authoritative one.
      expect(task?.u?.cost).toBe(0.0425);
      expect(task?.u?.inputTokens).toBe(900);
      // State is untouched: this is telemetry, and telemetry never moves control flow.
      expect(task?.s).toBe(OpenRouterRunTaskState.COMPLETE);
      expect(task?.o).toBe('the answer');
    });

    it('should leave every task untouched when the trace names nothing we know', async () => {
      const document = await seedCompletedTask('broadcast_untouched');
      const before = await document.snapshotData();

      const unmatched = await handleBroadcastAtController(broadcastPayload({ runTaskKey: 'some_other_run', generationId: 'gen_x', cost: 9.99 }), collections);
      expect(unmatched).toBe(1);

      const after = await document.snapshotData();
      expect(after?.u?.cost).toBe(before?.u?.cost);
      expect(after?.gi).toEqual(before?.gi);
      expect(after?.s).toBe(OpenRouterRunTaskState.COMPLETE);
    });

    it('should leave the task untouched when the trace is dropped entirely', async () => {
      // A broadcast is enabled account-wide and delivered best-effort. A span with no correlation
      // attribute must be a no-op, never a reason to touch a run.
      const document = await seedCompletedTask('broadcast_no_trace');
      const before = await document.snapshotData();

      await handleBroadcastAtController(broadcastPayload({ generationId: 'gen_y', cost: 9.99 }), collections);

      const after = await document.snapshotData();
      expect(after?.u?.cost).toBe(before?.u?.cost);
      expect(after?.gi).toEqual(before?.gi);
    });

    it('should reject a request whose secret does not match', async () => {
      await expect(handleBroadcastAtController(broadcastPayload({ runTaskKey: 'anything' }), collections, 'the-wrong-secret')).rejects.toThrow();
    });
  });
});

// MARK: Helpers
function urlsInRequest(body: Record<string, unknown>): string {
  return JSON.stringify(body['input'] ?? []);
}

interface BroadcastPayloadConfig {
  readonly runTaskKey?: Maybe<string>;
  readonly generationId?: Maybe<string>;
  readonly cost?: Maybe<number>;
  readonly promptTokens?: Maybe<number>;
  readonly completionTokens?: Maybe<number>;
  readonly totalTokens?: Maybe<number>;
}

/**
 * Builds an OTLP/JSON broadcast payload of the shape OpenRouter posts, carrying a `trace: { runTaskKey }`
 * property as a span attribute.
 */
function broadcastPayload(config: BroadcastPayloadConfig) {
  const attributes: { key: string; value: Record<string, unknown> }[] = [];

  if (config.runTaskKey != null) {
    attributes.push({ key: 'runTaskKey', value: { stringValue: config.runTaskKey } });
  }

  if (config.generationId != null) {
    attributes.push({ key: 'gen_ai.response.id', value: { stringValue: config.generationId } });
  }

  if (config.cost != null) {
    attributes.push({ key: 'gen_ai.usage.cost', value: { doubleValue: config.cost } });
  }

  if (config.promptTokens != null) {
    attributes.push({ key: 'gen_ai.usage.prompt_tokens', value: { intValue: String(config.promptTokens) } });
  }

  if (config.completionTokens != null) {
    attributes.push({ key: 'gen_ai.usage.completion_tokens', value: { intValue: String(config.completionTokens) } });
  }

  if (config.totalTokens != null) {
    attributes.push({ key: 'gen_ai.usage.total_tokens', value: { intValue: String(config.totalTokens) } });
  }

  return {
    resourceSpans: [
      {
        resource: { attributes: [{ key: 'service.name', value: { stringValue: 'openrouter' } }] },
        scopeSpans: [{ scope: { name: 'openrouter' }, spans: [{ traceId: 'abc', spanId: 'def', name: 'chat', startTimeUnixNano: '1', endTimeUnixNano: '2', attributes }] }]
      }
    ]
  };
}

const WEBHOOK_SECRET = 'test-webhook-secret';

/**
 * Posts a broadcast payload at the real `@dereekb/nestjs/openrouter` controller, with the reconciler
 * wired in as the span handler.
 *
 * @returns The number of spans the handler claimed.
 */
async function handleBroadcastAtController(payload: ReturnType<typeof broadcastPayload>, collections: Parameters<typeof reconcileOpenRouterRunTaskFromBroadcast>[0]['collections'], secret: string = WEBHOOK_SECRET): Promise<number> {
  const service = new OpenRouterWebhookService({ openrouterWebhook: { webhookSecret: WEBHOOK_SECRET } });
  let handled = 0;

  service.configure(null, (configurer) => {
    configurer.handleAnySpan(async (span) => {
      const key = openRouterRunTaskKeyFromBroadcastAttributes(span.attributes);
      await reconcileOpenRouterRunTaskFromBroadcast({ collections, key, generation: span.generation });
      handled += 1;
      return true;
    });
  });

  const controller = new OpenRouterWebhookController(service);
  const request = { headers: { authorization: `Bearer ${secret}` } } as unknown as Parameters<typeof controller.handleOpenRouterWebhookPost>[0];

  await controller.handleOpenRouterWebhookPost(request, payload);
  return handled;
}
