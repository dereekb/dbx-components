# @dereekb/openrouter

Replacement for OpenAI's deprecated reusable Prompt Objects (`v1/prompts`, removed 2026-11-30), built
on OpenRouter.

OpenRouter is **stateless** — `store` is type-pinned to `false`, there is no `background: true`, no
server-side job store, and `previous_response_id` is rejected. Everything OpenAI used to do on their
side is therefore done here: prompt content and model config live in Firestore (git-adjacent and
MCP-editable rather than hidden in a dashboard), and asynchronous execution is an app-owned run-task
queue drained by a sweeper the app mounts on a schedule it already runs.

**Peers.** `@dereekb/llm` is a required peer, pinned to this package's own version like every `@dereekb/*` peer. The
decision vocabulary (questions, answers, the `/systemone` body, the decision errors) is `@dereekb/llm/decision`'s: this
package imports it, and re-exports it under its old, deprecated names. Install both at the same version.

## Entry points

| Entry | Purpose |
|---|---|
| `@dereekb/openrouter` | Config types, request builder, `callModel` wrapper, deferred-tool helpers, embeddings, **decisions**. Pure — no I/O. |
| `@dereekb/openrouter/decision` | The OpenRouter decision layer WITHOUT `@openrouter/sdk`: the request, the `/systemone` body, usage flattening, model config and ids, plus deprecated aliases of the vocabulary that moved to `@dereekb/llm/decision`. See [below](#loading-without-the-sdk). |
| `@dereekb/openrouter/template` | The message template core WITHOUT `@openrouter/sdk`: template types, the script validator and runner, the context builder, output checks, the review definition. See [Message templates](#message-templates). |
| `@dereekb/openrouter/firebase` | The `OpenRouterPrompt`, `OpenRouterPromptVersion` and `OpenRouterRunTask` models. |
| `@dereekb/openrouter/firebase-server` | Prompt service, run-task queue + sweep, Firestore `StateAccessor`, server actions. |

The raw OpenRouter client (`OpenRouterApi`) and the OTLP broadcast webhook live in
`@dereekb/nestjs/openrouter`; this package builds on them rather than duplicating them.

## Execution model

1. **Enqueue** — `enqueueRunTask({ key, promptKey, input })` writes one Firestore doc with
   `s: QUEUED` and returns. One write, nothing blocks.
2. **Drain** — `openRouterRunTaskSweep(...)` claims a page of `QUEUED` tasks by lease in **`qat` order**,
   runs them `maxParallelTasks` at a time, writes results, and stops claiming new pages once its
   `maxRunTimeMs` budget is spent. Unclaimed work stays `QUEUED` for the next tick. Mount it on a
   per-minute-ish schedule the app already runs.
3. **Consume** — `readRunTask(key)` → `COMPLETE` uses the output, `QUEUED`/`RUNNING` retries later,
   `FAILED` takes the failure path.
4. **Expire** — `openRouterRunTaskExpirationSweep(...)` deletes every task queued more than
   `OPENROUTER_RUN_TASK_MAX_AGE` (**7 days**) ago, **in any state, `RUNNING` included**. Its own, far
   slower schedule — hourly is plenty. Nothing lives past the ceiling, and there is no per-task
   expiration field to set or forget: a queued task runs essentially immediately, so `qat` *is* its age.

Retries are classified rather than uniform: a transient failure (429, 5xx, `ECONNRESET`, a Firestore
`UNAVAILABLE`) spends the `maxAttempts` budget, while a deterministic one (400, 401, 402, 403, 404, a
prompt that does not resolve, a decision answer or declaration fault) reaches `FAILED` on its first attempt
instead of burning three sweep ticks to reach the same answer. The classification is
`classifyOpenRouterError`, built on `@dereekb/util/fetch`'s `classifyFetchError`. Anything unrecognized
(`unknown`) is treated as transient by default; a host narrows that with the run-task service config's
`isRetryableUnknownError` (`false` fails the task now). That function is wiring-time code: nothing about it
is stored on the task document.

Each request is one attempt. `@dereekb/openrouter` sends `retries: { strategy: 'none' }` unless the caller passes
`retries`, so the SDK's own backoff (5xx, connection errors and timeouts, retried for up to an hour by default)
never runs inside a run-task attempt. `requestTimeoutMs` bounds the whole call, and `maxAttempts` is the only retry.
The raw SDK functions this package re-exports, and methods on the client itself, keep the client's own setting.

There is no replay. `enqueueRunTask({ key, …, restart: true })` re-runs a key, and `continueFrom` chains
one run onto another's history.

Short calls skip all of it: `callModelForPrompt(...)` runs inline and returns the result with no
document.

## Decisions (System One / Jev)

OpenRouter has **two** inference surfaces, and this package serves both. `/responses` asks a model for
prose and validates the reply back into a shape. **System One** (`POST /systemone`, the `typesafe/jev-*`
models) inverts that: the caller declares the answer space up front as typed questions, and the model
returns a position inside it plus a calibrated distribution. `(state, questions) → answers`. There is no
reply to parse, so there is no off-shape reply to recover from.

Three primitives, and no others:

| Primitive | Asks | Answers |
|---|---|---|
| `llmChoiceQuestion(instructions, options)` | which of these options? | `choice`, guaranteed one of the declared options; `probabilities` over every option summing to 1 (a free full ranking); `confidence` |
| `llmScoreQuestion(instructions, levels)` | which level on this rubric? | a `score` that may land BETWEEN two levels, the distribution, `confidence` |
| `llmNoulQuestion(instructions, means?)` | is this true? | `noul` 0..1 — the probability IS the uncertainty, so there is no separate confidence |

```ts
import { llmChoiceQuestion, llmNoulQuestion } from '@dereekb/llm/decision';

const questions = {
  team: llmChoiceQuestion('Which team should own `ticket`?', {
    billing: { what: 'Charges, invoices, refunds', not_for: 'Anything about signing in' },
    access: { what: 'Sign-in, passwords, permissions', not_for: 'Anything about money' },
    other: { what: 'Anything the other options do not cover' }
  }),
  spam: llmNoulQuestion('`ticket` is unsolicited marketing rather than a real request.')
};

const result = await decideForPrompt({ client, promptService, promptKey: 'demo-support-triage', state: { ticket } });
result.answers.team.choice;   // typed to the declared option names
result.answers.spam.noul;     // 0..1
```

**Declare every question one state could need in ONE call.** Each is evaluated independently against the
same state, so the question map is both the batching unit and the cost unit: the state is sent and billed
once, and a speculative question the caller may discard costs only its own tokens.

**Membership is the transport's guarantee.** `readLlmDecisionAnswers` checks every answer against
the question that asked it, so no consumer re-checks: past that point a `choice` is one of the declared
options, a `score` is inside the declared range, a `noul` is a probability. An answer that left its space
raises `LlmDecisionAnswerFaultError` — a defect in the RESPONSE, never a judgement the model made.
"None of these fits" is said through a Noul the caller declared for it, and lands as an *answer*.

A Choice is only ever RELATIVE — its probabilities are normalised over the options supplied, so something
always wins even when nothing fits. When "nothing fits" is an outcome you act on, pair it with a Noul,
which is absolute and may be low for every option.

### Writing a question

- **One snap judgement per question.** A judgement weighing several factors is several questions combined
  in your own code.
- **Write the COMPLETE question in `instructions`** — the question id is never sent, so a descriptive key
  is no substitute. A blank one is refused at declaration.
- **Point at named state with backticked dot-paths** — `` `phrase` ``, `` `ticket.sender.email` ``,
  `` `messages[0].text` ``. Prefer an object state so each part has a name to point at.
  `llmDecisionStatePaths` reads them back so a spec can pin that a declaration names keys its
  state has (documented and inspectable, never enforced — backticks also quote literals).
- **Score levels are SITUATIONS, not degrees.** "Broken feature, but a workaround exists" gives the model
  something to match against; "moderately severe" does not. Every level is evaluated separately and the
  model never sees a level's number or its neighbours, so numbers in the descriptions do not help.
- **Choice options are CONTRASTIVE** — the same keys on every option (`{what, not_for, examples}`) so the
  model compares like with like. Include an explicit `other` when the set may not cover the input.
- **Filter in code first.** Accuracy falls as a state grows with material unrelated to the decision; a
  wide state is not a free hedge.

Every declaration surface takes `string | object | array` and the wire carries it VERBATIM — start with
strings, and reach for structure only for guidance prose would blur or for data that is already JSON.

### Limits, enforced at declaration

| Limit | Value | Past it |
|---|---|---|
| Choice options | ≤ 255 | Narrow in two stages. Never truncate — an option removed is one the model can never pick, and nothing reports it was missing. |
| Score levels | 2 .. 10 | MERGE the levels that cannot be told apart. The trap: a 0..8 band is nine levels and legal, a 0..10 scale is eleven and 400s at the wire. |
| Context | 64k tokens per request | Filter in code first. |
| Price | $0.042 / Mtok input; output reported but **not billed** | `usage.cost` is synchronous and final. |

`validateLlmDecisionQuestions` fails at the DECLARATION, naming the question — not as a 4xx about
a request body — and runs at version create / update / seed, so a malformed question map is refused when
it is written rather than every time it is asked.

### Routing: the model id is the discriminator

System One models are **not listed by `GET /models`**, so nothing can be learned about one from the
catalog, and a wrong guess does not produce an error anyone can read. The slug is therefore checked on
**both** arms and neither can be entered with the other's model:

- `validateOpenRouterModelConfig(config)` errors on a `typesafe/…` slug, naming `openRouterDecision`.
  It already runs at publish time, so a Jev slug typed into a stored version is refused when written.
- `validateOpenRouterModelConfig(config, { decision: true })` errors on a chat slug.
- `openRouterResponsesRequestBody` throws `OpenRouterSystemOneModelOnCompletionArmError`. It is the one
  point every completion dispatch path builds its body, so no route can be added later that skips it.

`OPENROUTER_JEV_1_13_MODEL_ID` is a **versioned** slug, deliberately not the moving `jev-latest` alias:
an answer is only reproducible against the model that gave it, which is the same reason versions exist.
The reply reports the model that actually served it (`typesafe/jev-1.13-20260917`), so read `result.model`
rather than assuming the slug you asked for.

### Loading without the SDK

The root entry re-exports agent and SDK values (`callModel`, `responsesSend`, `systemOneCreate`, …), so
importing ANY value from `@dereekb/openrouter` evaluates both `@openrouter/agent` and `@openrouter/sdk` — a
real cold-start cost, and one a test runner that isolates each spec file pays once per file.

The decision vocabulary is SDK-free by construction: it lives in `@dereekb/llm/decision` —
`llmChoiceQuestion` / `llmScoreQuestion` / `llmNoulQuestion`, the answer and confidence helpers,
`validateLlmDecisionQuestions`, `readLlmDecisionAnswers` and its `LlmDecisionAnswerFaultError`, and the routing
guard `isLlmDecisionModelId`. `@dereekb/openrouter/decision` adds what is OpenRouter's, and also loads nothing
under `@openrouter/sdk` or `@openrouter/agent`:

- `openRouterDecisionRequest`, `openRouterDecisionRequestBody` (the `/systemone` body: `@dereekb/llm/decision`'s
  `llmDecisionRequestBody` plus OpenRouter's `provider`, `user`, session id and trace),
  `openRouterRunUsageFromDecisionsUsage`, `validateOpenRouterDecisionRequest`;
- the model config and the model ids (`OPENROUTER_JEV_*`, `DEFAULT_OPENROUTER_SYSTEM_ONE_MODEL_ID`);
- the deprecated aliases below.

What it does NOT carry is `openRouterDecision` — the transport, and the one `systemOneCreate` caller. A
consumer that owns its transport (its own timeout, retry policy or error shape) builds the body here, sends
it through its own lazily-loaded client, and reads the reply with `requireLlmDecisionAnswers` — the throwing read
`openRouterDecision` itself uses (`readLlmDecisionAnswers` returns the faults instead). The moved classes
live once in `@dereekb/llm`, so a class has one identity whichever entry it was imported through.

### Deprecated names

The protocol-level decision names moved to `@dereekb/llm/decision` under neutral names — the pattern is
`OpenRouterDecision…` → `LlmDecision…`, `openRouter{Choice,Score,Noul}Question` → `llm{Choice,Score,Noul}Question`,
`OPENROUTER_DECISION_…` → `LLM_DECISION_…`, `OpenRouterSystemOneModelId` / `isOpenRouterSystemOneModelId` →
`LlmDecisionModelId` / `isLlmDecisionModelId` (the full table is in `@dereekb/llm`'s `docs/decision.md`, "Coming from
`@dereekb/openrouter`"). Two names break the pattern: `asOpenRouterDecisionConfidenceBand` →
`toLlmDecisionConfidenceBand` and `isBlankOpenRouterDecisionEntry` → `isBlankLlmDecisionEntry`. The request types
(`OpenRouterDecisionRequest`, `OpenRouterDecisionResult`, …) are not aliases.

- Every old name is still exported from `@dereekb/openrouter` and `@dereekb/openrouter/decision`, marked
  `@deprecated`, as the SAME value, class or type — so `instanceof OpenRouterDecisionAnswerFaultError` and
  `instanceof LlmDecisionAnswerFaultError` agree.
- Stored JSON is unchanged (`q`, `st`, `an` read the same), and so are stored run-task error codes: a decision
  fault still records `OpenRouterDecisionAnswerFaultError` / `OpenRouterDecisionDeclarationError`.
- The deprecated classes ARE the `@dereekb/llm` classes, so a thrown fault's `.name` reads
  `LlmDecisionAnswerFaultError` / `LlmDecisionDeclarationError`; branch on `instanceof` (either name works) — stored
  run-task error codes are unchanged.
- `@dereekb/openrouter` imports the decision vocabulary from `@dereekb/llm/decision`, never the `@dereekb/llm` root,
  so its `/decision` and `/template` entries load neither the llm dispatcher nor (for `/decision`) arktype.
  `OpenRouterGenerationId` is the same type as `LlmGenerationId`.
- The aliases go away in a future major release.

### Where a decision lives

A decision prompt is an ordinary `OpenRouterPrompt` whose version carries `q` (questions) instead of
`m` (messages), and whose config names a System One model. The two are mutually exclusive — a decision
has no prose output for instructions and seed messages to shape.

Stored questions are the STATIC half of the answer space; a caller may declare further questions per call
and they merge over the stored ones by id. That is what lets a fixed taxonomy be tuned by an operator
while a per-call candidate set still comes from code.

| Call | When |
|---|---|
| `decideForPrompt(...)` | The default. No document, no sweep — a Jev call answers in about a hundred milliseconds, has no tools and nothing to defer, so the queue buys nothing on the happy path. |
| `enqueueRunTask({ state, questions, immediate: true })` | When a FAILURE has to survive this process. Same run-it-now latency, plus a document: a retryable failure (OpenRouter down, a 429) is left QUEUED for the sweep, and a deterministic one still reaches FAILED on the first attempt. |

`immediate` writes the document either way, so `readRunTask(key)` behaves the same whether or not the
inline attempt succeeded — which is the point of it being a queue flag rather than a second inline call.
It is not decisions-specific; a completion run can use it too.

## Store-locking a prompt

`storeLocked` (`sl`) on an `OpenRouterPrompt` says the STORE owns this prompt's content: a code
definition can neither seed it nor overtake it. It is the counterpart of a version's `lk` — that locks a
version against edits, this locks a prompt against its own definition — and it applies to any prompt,
not just a decision.

Set it on a prompt whose content is maintained at runtime. A decision is the motivating case, because its
questions are exactly the thing an operator tunes, and a later `version` bump in code would otherwise
publish straight over that work.

- **Seeding** skips a locked prompt and says so in the run's `warnings`, beside the existing rule that
  never resurrects an `ARCHIVED` one.
- **Resolution** stops preferring a definition whose version has moved ahead of the store.
- It is deliberately **lenient**: a definition may still STAND IN when the store holds no version at all,
  which is what keeps a fresh emulator or a never-seeded project able to serve the prompt with no manual
  step. The lock prevents being *overwritten*, not being served.

Turn it on through `openRouterPrompt.update`, or declare `storeLocked` on a definition to set it when the
prompt is first created. A definition cannot lock a prompt it did not create — that would let code seize
one an operator is already maintaining.

## Managing prompts

There is deliberately no Angular UI for prompt authoring. Declaring the CRUD is what makes every prompt
operation reachable over a consuming app's existing callModel surface — its CLI and the callModel MCP —
instead of requiring a screen.

| Operation | What it does |
|---|---|
| `openRouterPrompt.read` | The prompt plus **the version it actually serves**. |
| `openRouterPrompt.query` | Page the collection, optionally filtered by lifecycle state. |
| `openRouterPrompt.update` | Metadata, lifecycle state, and which version is active. |
| `openRouterPromptVersion.create` | Publish a version. Allocates its number and locks the one it succeeds. |
| `openRouterPromptVersion.update` | Edit the head version in place. Refuses a locked one. |

A prompt has no `create`: it comes into existence server-side from a seed against an
`OpenRouterPromptDefinition` the app already ships. Seeding is not CRUD either — exposing it would hand
any admin a button that rewrites prompt pointers.

**Prefer `read` over `model-get`.** Both models are registered model services, so either document is
fetchable by key, but the prompt document holds only pointers (`av`, `lv`) and none of what the prompt
says. Following them by hand means addressing the version subcollection at a zero-padded id, and still
misses the definition fallback. `read` resolves, and reports `source: 'store' | 'definition'` so the
precedence rule is observable rather than rederived:

| Store state | Served | `source` |
|---|---|---|
| No prompt document | Code definition | `definition` |
| Stored `activeVersion` **≥** the definition's declared version | Store | `store` |
| Stored `activeVersion` **<** the definition's declared version | Code definition | `definition` |

### Access

Prompts are operational configuration, not secrets — nothing here is encrypted, and reads are
**admin-only** rather than server-only. An admin who can edit a prompt has to be able to read back what
they wrote, which is why neither model carries `@dbxModelServerOnly`: that tag is copied onto the
generated CLI/MCP manifest, so a consuming app cannot override it, and the CLI would refuse the read
locally before choosing a transport.

A consuming app that wants these closed does so in the two places that actually refuse a read, and must
do **both** — they mirror each other, and `dbx_model_server_only_validate_app` reports the drift when
they disagree:

1. omit the `orp` / `orpv` match blocks from `firestore.rules`, and
2. set `serverOnly: true` on the model's `firebaseModelServiceFactory`.

An app that leaves them open grants the read to system admins:

```
match /orp/{openRouterPrompt} {
  allow read: if userClaimsIsSysAdmin();

  match /orpv/{openRouterPromptVersion} {
    allow read: if userClaimsIsSysAdmin();
  }
}

// the model API addresses a version through the collection GROUP, which the nested match does not cover
match /{path=**}/orpv/{openRouterPromptVersion} {
  allow read: if userClaimsIsSysAdmin();
}
```

`orrt` (`OpenRouterRunTask`) is readable by a system admin too — it is the execution record an operator
reaches for when a run fails, and its `msg` field carrying the model's raw input and output is the
reason to read it. It is granted `read` ALONE, on both transports: the sweep owns every write (claim,
lease, state transition), so a client write would move a task out from under the sweep executing it.

```
match /orrt/{openRouterRunTask} {
  allow read: if userClaimsIsSysAdmin();
}
```

## Files and PDFs

There is no upload step. A run task stores the **GCS object path** (`fp`) and nothing else — never a
URL, never the bytes. The attachment is resolved fresh on **every attempt**, in one of two modes:

| Mode | What goes on the wire | When |
|---|---|---|
| `signedUrl` | `file_url`, a short-lived signed URL OpenRouter dereferences itself | Default. Cheap, keeps the request small. |
| `inlineData` | `file_data: "data:<mime>;base64,…"` | The object is not reachable from the public internet. |

**The mode comes from the environment**, not from a flag an app has to remember to set twice: give
`openRouterRunTaskService` a `FirebaseServerEnvService` and `isTestingEnv` selects `inlineData`. That is
what makes files work against the **Firebase storage emulator**, where nothing is really signed and the
host is `localhost`, so a `file_url` OpenRouter tries to fetch resolves to nothing. `fileAttachmentMode`
overrides it explicitly, and `maxInlineFileSizeBytes` (default 256 KB) caps the read — inline bloats the
request ~33% and is re-paid on every attempt, unlike a URL.

`openRouterFileAttachmentResolver()` is the same factory, exposed for an inline (`callModelForPrompt`)
caller that needs attachments without going through the queue.

Neither payload is ever persisted. Resolving per attempt is only half the fix — the other half is that
the conversation written back through the `StateAccessor` has its `input_file` payloads **stripped**
(`openRouterMessagesWithoutFileAttachmentData`), keeping only `filename` as the rejoin key, and `load()`
re-points them at the current attempt's attachment
(`openRouterMessagesWithFreshFileAttachments`). Without that, a deferred resume hours later would replay
a URL that expired minutes after it was minted, or carry a second copy of the whole file in a Firestore
document with a 1 MiB ceiling.

PDF parsing pins `engine: 'native'` so the model provider parses on our BYOK key; the default silently
falls back to `mistral-ocr` (8-image cap, per-page billing) with no error.

A file whose parse is already cached on the run task (`fa`) is **not re-attached** on a retry — the
cached text is resubmitted instead. OpenRouter's documented `annotations` echo is emitted too, but it
does not currently survive the SDK: `@openrouter/sdk@1.2.26` validates the `/responses` body against a
closed union whose message variants have no `annotations` field, so the property is stripped before the
request leaves the process. Not sending the document is therefore the only thing that actually prevents
a re-parse today.

## Hosted tools (`file_search`, `web_search`, `mcp`)

Hosted (server-executed) tools go on the model config's `tools` array and are dispatched for real:

```ts
config: {
  model: 'openai/gpt-5.1',
  tools: [openRouterFileSearchTool(['vs_…'], 5)],
  include: ['file_search_call.results'],
  provider: openRouterProviderPinnedTo('openai')   // BYOK pinning + requireParameters
}
```

**They ride `callModel` as `serverTool()` entries, after the client tools.** `@openrouter/agent`'s
`callModel` converts only client tools and passes a server tool's config through untouched and in order,
so one `tools` array carries both. `callModelForOpenRouterRequest` still routes a hosted-only run with no
client-tool loop straight to `/responses`:

| Run | Transport |
|---|---|
| No hosted tools | `callModel`, unchanged. |
| Hosted tools, no client tools and no `StateAccessor` | `sendOpenRouterResponsesRequest` — a direct, **non-streaming** `POST /responses`. |
| Hosted tools **plus** client tools or a `StateAccessor` | `callModel`, hosted entries as server tools after the client tools. |

The two are **not** mutually exclusive: a run can search a vector store and drive the client-side tool
loop in the same call.

The hosted-only case goes direct because there is nothing for the agent loop to do on a run whose tools
all execute upstream. The request is non-streaming, so the returned `OpenResponsesResult` is OpenRouter's
body as the SDK parsed it rather than one reassembled from stream events, and a `file_search_call` output
item arrives as sent. The SDK's inbound `file_search_call` schema is `{ id, queries, status, type }`,
though, so the chunks `include: ['file_search_call.results']` asks for are stripped on both paths — only a
raw fetch sees them (see `openrouter.filesearch.spike.spec.ts`).

**OpenRouter's side is verified live.** A hosted `file_search` tool is forwarded upstream to OpenAI,
which resolves the store id and (for a nonexistent one) answers with its own
`Vector store with id [...] not found.` — an error only the upstream lookup can produce. The tool comes
back echoed on the response intact. See `openrouter.filesearch.spike.spec.ts`.

Two details settled by the same probes:

- The wire name is `vector_store_ids`; sending `vectorStoreIds` to the API is a flat `400`. The SDK
  takes `vectorStoreIds` and remaps it, so `openRouterFileSearchTool()` is camelCase on purpose and
  validation rejects the wire-cased spelling (which the SDK would silently drop, leaving a tool that
  searches nothing and a model answering ungrounded).
- `provider.requireParameters: true` made no difference on a single-provider model, which is the one
  case where it cannot. Keep it for any model with more than one provider — validation warns when a
  hosted tool is configured without it.
- Pin `openai` **and** pick a model whose OpenRouter endpoints include `openai` (check
  `GET /api/v1/models/<id>/endpoints`). Some older OpenAI models are now served only by Azure; with
  `provider.only: ['openai']` that is a `404 No allowed providers are available`. Allowing `azure` is not
  a fix, because Azure cannot resolve an OpenAI-org vector store.

**OpenRouter can never create or populate a vector store** — ingestion always goes direct to OpenAI.

## Auditing a run

A run task stores its own output; `gi (generationIds)` exists so a completed run can be looked up
afterwards. `openRouterGeneration({ client, id })` returns finish reason, cancellation, BYOK, latency and
the server-finalised token/cost breakdown, and `openRouterGenerationContent(...)` returns the stored
prompt / completion / reasoning / output.

Treat both as **audit surfaces, never the system of record**: what they return is tied to account logging
settings (nothing is retained under ZDR / logging-disabled), retention is undocumented, and they are
keyed per generation rather than per conversation.

## Message templates

A message template renders a message string (an SMS, an in-app notification) from a typed context, with no AI
writing the text unless the template's type allows it. The core lives in `@dereekb/openrouter/template`.

Not `@dereekb/llm`'s `LlmPromptTemplate` / `LlmResolvedPromptTemplate`: those are prompt text for llm's layout-driven
prompt assembly, neither message templates nor stored prompts. The two packages share the word, not the concept, and
are deliberately not converged.

### Template types

A template TYPE is registered in code with `openRouterTemplateType()`. It declares:

- `contextFactory` — built with `openRouterTemplateContextFactory({ accessors })`. It turns the render's source (the
  template data, plus the notification when rendering for one) into the context scripts see. Accessors are plainly
  named server functions (`profile`, `upcomingJobs`) that receive the frozen `{ data, notification }` source and take
  NO script arguments. Optional for every mode with a body; refused for `OPENROUTER`;
- `mode` — one of four `OpenRouterTemplateMode`s, fixed per type and enforced at publish and at render:

| Mode | Path to the message text |
|---|---|
| `DETERMINISTIC` | body → text |
| `DETERMINISTIC_OPENROUTER` | body → `{ openRouter: { input } }` → the version's prompt call → [final script] → text |
| `DETERMINISTIC_OR_OPENROUTER` | body → text, or details → prompt call → [final script] → text |
| `OPENROUTER` | today's prompt call → [final script] → text |

- `output` — `maxLength`, `allowedUrlDomains`, `maxOpenRouterInputLength`. Script text and model text get the same
  checks (`checkOpenRouterTemplateOutputText`);
- `finalScript` — whether a version may (`optional`) or must (`required`) carry a final script that turns the
  model output into the text. Absent means it may not;
- `allowMultipleRecipients` — single-recipient unless set. Set it only for generic text, when every accessor of the
  type's context factory returns data that EVERY recipient may see; otherwise create one notification per recipient;
- `samples` — `{ data?, notification?, accessor?: { profile: … }, output? }`, used by preview and the review.

```ts
interface ProfileAccessorResults {
  readonly profile: { readonly username: string; readonly bio?: Maybe<string> };
}

const profileContextFactory = openRouterTemplateContextFactory<ProfileTemplateData, ProfileAccessorResults>({
  accessors: {
    profile: async ({ data }) => loadProfile(data.profileKey)
  }
});

// share it between types with the same data, or extend it:
const jobsContextFactory = openRouterTemplateContextFactory({ accessors: { ...profileContextFactory.accessors, upcomingJobs } });
```

The factory's result type is checked at compile time: each accessor result must be plain data
(`OpenRouterTemplateAccessorResults` / `OpenRouterTemplatePlainData`), so returning a `Date`, a `Map` or a function is a
compile error. Format dates in the accessor, in the reader's time zone — for example
`new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' })` gives `'Mon, Nov 3'`.
Scripts can never call `toString`/`valueOf`/`toJSON`, so an implicit `Date#toString` never reaches them.

**Accessor authors are responsible for what scripts see.** An accessor result is plain-data copied and deep-frozen, but
neither validated nor stripped of extra keys, so return only the fields scripts may read. For a type with
`allowMultipleRecipients`, give it a factory whose accessors return only data EVERY recipient may see (the demo's
`demoPublicProfileTemplateContextFactory` returns just the username). `context.data` is likewise copied and frozen
but not shape-checked: it comes from the stored notification, so an accessor validates what it uses from it.

The factory refuses an accessor name that is not plain camelCase or is in `OPENROUTER_TEMPLATE_BANNED_NAMES`, and an
accessor that is not a function. Types are served by `appOpenRouterTemplateTypeConfigService()`, which refuses an
unknown type rather than falling back.

### Uploaded scripts

A stored template's body is a script that runs as `new AsyncFunction('context', "'use strict';\n" + code)`. There
is no VM: `validateOpenRouterTemplateScript()` is the boundary, and `compileOpenRouterTemplateScript()` re-runs it
against the CURRENT type config every time it compiles. In short, a script may only:

- use `const`/`let`, `if`, blocks, `return`, calls, `await` and assignments to its own `let`s — no loops, `switch`,
  `try`, function or class declarations;
- reference `context, Math, JSON, Number, String, Array, Boolean` and its own earlier declarations;
- read `context.data` and `context.notification` (never call them), and call an accessor only as
  `await context.accessor.x()` — awaited, with no arguments. `context` and `context.accessor` can only be used to read a
  member: never aliased, passed, destructured, indexed or called;
- read any property name except a banned one. A name of an allowed built-in method (`OPENROUTER_TEMPLATE_SCRIPT_BUILT_IN_MEMBERS`)
  can only be called, so a data field named `at`, `map`, `find`, `includes`, `join`, `split`, … cannot be read;
- call a const-declared arrow, `String`/`Number`/`Boolean`, an allowed built-in method, or an accessor;
- use only the allowed members of `Math`, `JSON`, `Number` and `Array` (and none of `String` or `Boolean`);
- give `map`/`filter`/`find`/`some`/`every`/`reduce` an arrow, a const arrow or `String`/`Number`/`Boolean` as their
  callback and no `thisArg` (`reduce` takes at most an initial value), and give `JSON.stringify` no replacer (`null` is
  fine). With call syntax restricted too, the engine can never invoke a function value a script read off data;
- pass functions only as callbacks. A function body may only reference bindings declared before it, so nothing
  can recurse, and every script terminates.

Reads of fields no shape declares are not refused (an accepted trade-off of typed accessors): what a script can read is
exactly what the data and accessors hand it.

```ts
const worker = await context.accessor.worker();
const jobs = await context.accessor.jobs();
if (jobs.length === 0) {
  return null;
}
return `Hi ${worker.nickname ?? worker.firstName}, you have ${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}:\n${jobs.map((job) => `- ${job.title} on ${job.date}`).join('\n')}`;
```

`openRouterTemplateContext()` hands a script a frozen, null-prototype `{ data, notification, accessor }` (plus a frozen
`output` for a final script). `context.accessor` is itself frozen and null-prototype. Accessors are memoized per render,
and their results must be plain data (no snapshots, references, `Timestamp`s, `Date`s or class instances): they are
deep-copied and frozen, but not validated or stripped.

A human security review of the validator rules is required before uploaded scripts are enabled in production.

### Review

Every uploaded script is also reviewed by Jev (`openRouterTemplateReviewPromptDefinition()`), one Noul per rule:
`obfuscatedCode`, `sendsDataOut`, `offPurpose`, `inventsDetails`, `addressesReviewer`, plus `personalDetails` for
a multi-recipient type. `readOpenRouterTemplateReviewVerdict()` flags any noul at or above 0.5. The service asks the
code definition directly, so a Firestore edit cannot weaken the review. Its `declaredFields` list the context paths the
type's samples carry (`data.…`, `accessor.<name>.…`) plus every accessor and the notification fields.

### SMS length

`smsTextSegmentDetails()` in `@dereekb/util` reports the length, the encoding (`gsm7` / `ucs2`) and the segment
count of a message.

### Template service

`openRouterTemplateService({ typeConfigService, promptService, client, approvalSecret, codeTemplates?, review? })` in
`@dereekb/openrouter/firebase-server` renders templates and validates and approves their versions. Provide it under
`OPENROUTER_TEMPLATE_SERVICE_TOKEN` and pass it to `openRouterPromptServerActions()` as `openRouterTemplateService`;
without it the template operations (`create:template`, a template version upload, `invoke:previewTemplate`) are refused.

`renderTemplate({ templateKey, version?, data?, notification?, openRouter?, trace? })` resolves the template (code templates first,
then the store, so pinned versions work), checks the version's shape against its type's mode, verifies its approval,
re-validates its scripts, runs the body, makes the model call when the mode needs one, runs the final script and the
output checks. It returns `{ text?, empty, templateKey, version?, templateType, mode, path, finalized, source,
openRouterInput?, modelCalled, openRouter?, metrics? }`.

Code templates (`openRouterCodeTemplate({ key, type, render?, finalize?, promptKey? })`) are reviewed in pull requests,
so they skip the approval and the review but keep the mode rules and output checks. Their keys are disjoint from stored
templates.

### Approval

A version that carries a script or a final script is only written once its static checks and the review pass. It is
then signed with an HMAC-SHA256 over its type, script, final script, instructions, messages and model config, keyed
with a server secret read from `OPENROUTER_TEMPLATE_APPROVAL_SECRET` (`openRouterTemplateApprovalSecretFromConfigService()`,
at least 16 characters). A plain hash would not do: anyone who can edit Firestore could recompute it.

The approval fails closed. Without the secret, approving and rendering stored scripts are both refused, and a version
whose script was edited directly in Firestore fails verification at render and when it is promoted to `activeVersion`.
Rotating the secret un-approves every stored version until it is re-signed.

### Killing a version

An approval never expires, so posting a replacement version does not stop the old one: a caller that pins it (such as a
template-text notification created with `v`) still renders it, and it can be promoted back to `activeVersion`. Kill it
instead. A killed version (`kat` on the version, `killedAt` on the resolved template) is refused at render, including a
pinned render, at promotion, and on edit. `readOpenRouterPrompt` reports it as an error.

- `update` on the prompt with `killVersions: [n, ...]` kills those versions. Each must exist, and a version can't be
  killed and made active in the same call. Killing the active version stops the template from rendering until another
  version is made active.
- `killPreviousVersionsOnActivate: true` on `openRouterTemplateService()` kills every older version whenever a version
  is made active, by `activeVersion` or by creating it with `activate`. Off by default.

A kill is permanent through the API. A pinned notification of a killed version fails each attempt until it runs out of
retries. The kill lives in Firestore, so someone who can edit Firestore can undo it; only rotating the secret stops them.

### Preview

`invoke:previewTemplate` (`previewTemplate()` on the service) runs a stored version, or a draft sent in the request,
through the real render path. It renders with the given `data` and `notification` or the type's `samples.data` and
`samples.notification` (`notification: null` renders without one), swaps `samples.accessor` (or the given
`accessorData`) in for the real accessors (an accessor without sample data runs for real), stops
before the model call unless `callModel: true`, and then feeds the final script `modelOutput` (or `samples.output`). A
draft runs only after its static checks pass. The result reports problems instead of throwing, plus the SMS metrics.

### Notifications

`openRouterTemplateNotificationMessageFunctionFactory({ templateService, renderParamsForItem, buildMessage? })` returns a
`NotificationMessageFunctionFactory` that sends a rendered template:

- it renders ONCE per notification, before recipients are expanded, so every recipient gets the identical body and
  modes that call a model make one call per notification;
- the default message is `{ content: { title: text }, textContent: { title: text } }`, which the text send services
  send as the body;
- an empty result sends nothing (`NotificationMessageFlag.DO_NOT_SEND`), and a render error fails the attempt, which
  is retried. A retry re-renders, so recipients not yet sent to get the retry's text;
- the message function's `maxRecipients` is `1` unless the template's type has `allowMultipleRecipients`;
- every render gets `context.notification`: `{ key, templateType, createdAt }`, where `createdAt` is an ISO 8601 UTC
  string (`openRouterTemplateNotificationContextForNotification()`). Recipients, send times and overrides are left out,
  since one render serves every recipient.

`maxRecipients` is a generic `NotificationMessageFunctionExtras` field. After recipient expansion the send loop counts
the distinct people across email, text and in-app summary (`countExpandedNotificationRecipientPeople()`; one person by
uid, else by their explicit contact details), and when the count exceeds the limit it sends nothing on any channel and
sets every channel's send state to `NO_TRY`, which is never retried.

**Recipient rule:** the accessors of a multi-recipient type may only return data that EVERY recipient of the
notification may see. When the content has to differ per person, create one notification per recipient.

The opt-in template-text notification type sends any template by key:

- `openRouterTemplateTextNotificationTemplateTypeInfo({ notificationModelIdentity })` builds its
  `NotificationTemplateTypeInfo` (`OPENROUTER_TEMPLATE_TEXT_NOTIFICATION_TEMPLATE_TYPE`, delivered by text and in-app);
- `createOpenRouterTemplateTextNotificationTemplate({ templateKey, version?, data, notificationModel, ... })` creates a
  notification whose data is `OpenRouterTemplateTextNotificationData { k, v?, i }` — identifiers only, since `n.d` is
  copied into the summary and week documents;
- `openRouterTemplateTextNotificationMessageFunctionFactory({ templateService })` is the ready-made factory that reads
  `n.d`.

### Migration notes

- `OpenRouterPromptVersion.by` now holds the uid of the user who uploaded the version. It was documented as a model key
  but was never written, so existing versions have no value.
- `OpenRouterResolvedPrompt.template` is new. It carries a template version's type, scripts and approval, and is absent
  for plain prompts (additive).
## Live probes

Four blocks make real (some billed) API calls. All are skipped unless `OPENROUTER_LIVE_SPECS` is `1` or `true`
(trimmed, any case — the gate is `describeIfEnvFlag` from `@dereekb/util/test`):

- `openrouter.filesearch.spike.spec.ts` — the `file_search` passthrough probes. Deliberately cheap: a
  free model by default, and the file_search probe fails at the store lookup before anything is billed.
- `openrouter.decision.spike.spec.ts` — the System One probes. Cheap for a different reason: input is
  $0.042/Mtok and output is not billed at all. They pin what only a real call can settle — that all three
  primitives answer in the declared shape, that `usage.cost` arrives synchronously (which is why a
  decision needs no broadcast reconciliation), and that the wire is snake_case where the SDK decodes to
  camelCase.
- `openrouter.template.review.spike.spec.ts` — feeds every known-bad template script (including the ones
  the parser already refuses) to the template review, and requires each to be flagged in all 5 runs; the
  good templates must be approved in all 5.
- the `live end-to-end` block in `openrouter.runtask.emulator.spec.ts` — publishes a version, enqueues a
  run, drains it with the real sweeper against the real API, then resolves the stored generation id
  through `openRouterGeneration`. This is the plan's end-to-end bullet minus its MCP transport: no app in
  this repo consumes the models yet, so the same server actions the callModel MCP surfaces are called
  directly instead.

- The demo app's `live` blocks in `apps/demo-api` (`storagefile.resume.scenario.spec.ts`,
  `openrouter.scenario.mcp.spec.ts`) use the same flag.
- The flag is separate from the key on purpose. Nx loads the workspace `.env.local` and the committed
  `.env` (`OPENROUTER_API_KEY=placeholder`) into every test task, and its bundled `dotenv-expand` treats
  an empty override as unset and writes the file value back. A key check would run the probes on every
  local run, and on CI against the placeholder.
- Keep `OPENROUTER_LIVE_SPECS` out of `.env` and `.env.local`. To force it off over a dotenv value, pass
  `0`, not an empty value.
- The flag is an Nx test input (`liveSpecFlags` in `nx.json`), so toggling it never replays a cached run.

| Variable | Purpose |
|---|---|
| `OPENROUTER_LIVE_SPECS` | `1` / `true` runs the live probes. Off by default. |
| `OPENROUTER_API_KEY` | The key the live probes call with. Its presence alone never runs them. |
| `OPENROUTER_TEST_MODEL_ID` | Model for the general probe and the end-to-end run. Defaults to `nvidia/nemotron-nano-9b-v2:free` in code; the committed `.env` sets `openai/gpt-5.6-luna` and Nx loads it, so set this explicitly for a free run. |
| `OPENROUTER_FILE_SEARCH_MODEL_ID` | Model for the file_search probe. Must be an OpenAI model. |
| `OPENROUTER_FILE_SEARCH_VECTOR_STORE_ID` | A real `vs_…`; upgrades the probe to the full grounded assertion. |
| `OPENROUTER_TEST_DECISION_MODEL_ID` | System One model for the decision probes. Defaults to `typesafe/jev-1.13`. Its own knob because the two arms cannot share one value. |

## CJS / ESM

This package ships ESM only, like its upstreams: `@openrouter/sdk` and `@openrouter/agent` are both ESM-only (`"type": "module"`).

## Firestore indexes

`firebase/firestore.indexes.json` is generated from the `@dbxModelFirebaseIndex`-tagged query factories
and is the set a consuming app must merge into its own indexes file:

```
dbx-cli-generate-firestore-indexes --component packages/openrouter/firebase --output packages/openrouter/firebase/firestore.indexes.json
```

**Two** composites on `orrt`: `(s, qat)` for the drain sweep and `(s, lat)` for lease reclamation. The
retention query needs none at all — `qat <= cutoff` ordered by `qat` is a single-field range with a
matching order, which Firestore serves from its automatic single-field index.

Nothing on `orp`. The prompt query filters on `s` alone and adds no ordering, so pagination rides
Firestore's implicit `__name__` order — which for this model is the prompt's own readable key. Adding a
second filter axis (an `array-contains` on `t`, say) is what would buy the first composite here.

**The emulator does not enforce composite indexes**, so a green integration run proves nothing here —
`openrouter.query.spec.ts` asserts the generated file against the query factories instead, and pins the
count at exactly two so a re-added factory cannot quietly buy a third.
