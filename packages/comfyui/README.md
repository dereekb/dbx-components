# @dereekb/comfyui

A client for a [ComfyUI](https://github.com/comfyanonymous/ComfyUI) server: run a graph and read what it wrote, upload and
download files, list models, and share the server politely with other people. `@dereekb/comfyui/test` is a fake ComfyUI for
specs.

It has no dependencies and no peer dependencies, on other `@dereekb/*` packages either, so it installs next to any version of
them.

## Quick start

```ts
import { fillComfyGraph, makeComfyClient, type ComfyGraph } from '@dereekb/comfyui';

const comfy = makeComfyClient({ baseUrl: 'http://localhost:8188' });

// a graph exported from ComfyUI with "Export (API)"
declare const authored: ComfyGraph;

const { path } = await comfy.upload({ name: 'photo.png', bytes, mime: 'image/png', subfolder: 'my-app' });

const graph = fillComfyGraph({
  graph: authored,
  fills: [
    { title: 'Photo', classTypes: ['LoadImage'], inputs: { image: path } },
    { title: 'Sampler', classTypes: ['KSampler'], inputs: { seed: 7 } }
  ]
});

const { outputs, timings } = await comfy.run({ graph, label: 'upscale' });

for (const node of Object.values(outputs)) {
  for (const file of node?.images ?? []) {
    const picture = await comfy.download(file);
  }
}
```

`run()` queues the graph and answers when it has finished. `outputs` holds each node's files by node id. `timings.queueMs` is
the wait behind other prompts and `timings.gpuMs` the execution; each is absent when the server does not say.

## The client

| Call | Route | Notes |
|---|---|---|
| `run({ graph, label, timeoutMs, pollMs, partialTargets, workflow, onSubmit, signal })` | `POST /prompt`, `GET /history/<id>` | 10 minutes by default, other people's prompts ahead included. `partialTargets` runs only some output nodes. `onSubmit` tells the prompt's id before the wait |
| `upload({ name, bytes, mime, subfolder, folder, overwrite })` | `POST /upload/image` | Takes any file. `path` in the answer is what `LoadImage`, `LoadAudio` and `LoadVideo` take. `folder: 'temp'` is emptied when ComfyUI starts |
| `download(file)` | `GET /view` | A file as a run's outputs name it |
| `models(folder)` | `GET /models/<folder>` | |
| `queue()` | `GET /queue` | Counts only |
| `waitForEmptyQueue({ timeoutMs, pollMs, onBusy })` | `GET /queue` | |
| `memory()` | `GET /system_stats` | The first card's memory and the machine's own, in bytes |

Every call takes a `signal`. When it aborts, the call throws the signal's own reason.

Settings are the host's: the package reads no environment variable and no file. Give it a `baseUrl`, a `token` when a proxy in
front of ComfyUI wants a bearer token, and a `tokenSource` (a variable's name, a file's path) to be named when that token is
refused.

### Rules it keeps

- **It follows no redirect.** The token goes to the address you gave and to no other.
- **It never shows the token.** Every message and every failure has it removed, also where the server quoted it back. An address
  or a token that cannot be used is refused without being shown.
- **Every request has a time limit, its body included:** `requestTimeoutMs` (30 s), and `transferTimeoutMs` (120 s) for uploads
  and downloads.
- **It uploads under the name you give.** Name a file by the hash of its content, and sending it again changes nothing.

## A shared server

The queue and the card may be someone else's too, so the client reaches the seven routes above and no others. It cannot
interrupt a prompt, free the card's memory or change the queue. A prompt it gives up on, past its limit or on an abort, stays
queued. `GET /queue` answers other people's whole prompts: they are counted and never returned, quoted or logged.

When the work needs the card to itself, wait first:

```ts
await comfy.waitForEmptyQueue({ timeoutMs: 60_000, onBusy: ({ running, pending }) => console.log(`waiting: ${running} running, ${pending} queued`) });

try {
  await comfy.run({ graph });
} catch (error) {
  if (isComfyOutOfMemoryError(error)) {
    // something outside the queue holds the memory: say so, and try again later
  }

  throw error;
}
```

## Errors

Everything the package throws is a `ComfyError`, apart from a caller's abort. Its `failure` says what happened as data:

| `failure.kind` | What happened |
|---|---|
| `address` | The address is not an http(s) URL, or has a login in it. Thrown by `makeComfyClient()` |
| `token` | `unsendable` (thrown by `makeComfyClient()`), `missing` or `refused` (a 401) |
| `unreachable` | Nothing answers. `timedOut` tells a time limit. With an `answer`, a proxy said that ComfyUI is down (502, 503, 504) |
| `redirected` | The address answers with a redirect |
| `http` | Any other error status |
| `not-comfyui` | The answer is not JSON |
| `prompt-refused` | The graph was not queued. `reason` has the first refused node's class, id and reason |
| `prompt-failed` | The prompt failed: the node, the exception, `interrupted`, `outOfMemory` |
| `prompt-timeout` | The prompt did not finish in time. It may still finish on the server |
| `queue-busy` | The queue did not empty in time. Nothing was sent |
| `graph-node` | The graph has no node with that title, or it is of another class |

To throw your own error class, or to add advice, pass `mapError`. It sees every `ComfyError`, those of `makeComfyClient()`
included. Keep the original as the `cause`, and `isComfyOutOfMemoryError()` still works on yours:

```ts
const comfy = makeComfyClient({ baseUrl, mapError: (error) => new MyToolError(error.message, { cause: error }) });
```

## Graphs and workflows

ComfyUI has two formats. The **API format** is what runs: nodes by id, with `class_type` and `inputs`. The **workflow** is what
the editor saves, with the layout.

- `fillComfyGraph()` writes values onto a copy of an API graph. It finds nodes by title and checks their class, so a graph
  somebody edited fails with the title instead of rendering something else. `requireComfyGraphNode()`, `comfyGraphNodeIdOf()`
  and `comfyGraphTitles()` are the lookups behind it. When several nodes share a title, the first one counts.
- `comfyUiWorkflowOf(workflow, graph)` carries a filled graph's values onto its laid-out workflow. Pass the result to
  `run({ workflow })`, and the picture reopens in ComfyUI with its layout and these values. It answers `undefined` when the two no
  longer match.

  Values carry over only onto nodes that have `widgets_values_named`, which newer ComfyUI frontends save (seen in 1.55). Any other
  node keeps the values it was saved with, so save an older workflow again before you rely on this.

## The fake

`@dereekb/comfyui/test` needs Node and no test runner. One scripted ComfyUI has two ways in:

```ts
import { fakeComfyRedirectAnswer, makeFakeComfyBox, startFakeComfyServer } from '@dereekb/comfyui/test';

// no socket: the box's own fetch
const box = makeFakeComfyBox({ token: 'spec', behaviour: { pendingPolls: 2 } });
const comfy = makeComfyClient({ baseUrl: box.baseUrl, token: 'spec', fetch: box.fetch, sleep: async () => undefined });
await comfy.run({ graph });
expect(box.submissions[0].graph).toEqual(graph);

// a real server on 127.0.0.1, for redirects, refused connections and bytes on the wire
const server = await startFakeComfyServer();
server.behaviour = { answer: fakeComfyRedirectAnswer('http://127.0.0.1:1') };
await server.stop();
```

- Each `SaveImage`, `PreviewImage`, `SaveVideo`, `SaveGLB`, `SaveAudio*` and `PreviewAny` node of a prompt answers an output.
  `outputsOf` and `fileOf` answer your own.
- `behaviour` says what the next requests meet: a prompt that takes a while, never ends, fails or is interrupted, a refusal, a
  busy queue, or `answer` for anything else. Assign it at any time.
- `requests`, `routes`, `uploads` and `submissions` record what arrived.

## Where it runs

The root entry uses web standards only (`fetch`, `FormData`, `URL`, `AbortSignal`, `crypto.randomUUID`). It is used and tested in
Node 24; nothing keeps it from a browser, but that is not tested.
