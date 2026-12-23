import { type ComfyFile, type ComfyGraph, type ComfyHistoryMessage, type ComfyNodeOutputs, type ComfyOutputs, type ComfyUiWorkflow } from '@dereekb/comfyui';
import { type FakeComfyBehaviour, type FakeComfyBox, type FakeComfyBoxConfig, type FakeComfyReply, type FakeComfyRequest, type FakeComfySubmission, type FakeComfyUpload, type FakeComfyView } from './comfyui.test.type';

/**
 * A text in the prompt a busy queue holds. It is someone else's, so nothing may ever show it.
 */
export const FAKE_COMFY_OTHER_PROMPT_TEXT = 'a prompt someone else queued';

/**
 * The 1x1 PNG that a file has as its content by default.
 */
export const FAKE_COMFY_PNG: Uint8Array = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

const GIBIBYTE = 1024 ** 3;
const DEFAULT_CARD_MEMORY = { free: 20 * GIBIBYTE, total: 24 * GIBIBYTE };
const DEFAULT_RAM_MEMORY = { free: 40 * GIBIBYTE, total: 48 * GIBIBYTE };

const HISTORY_PATH = '/history/';
const MODELS_PATH = '/models/';

/**
 * The box behind both ways in: it takes a request, records it and answers.
 */
export interface FakeComfyHandler {
  handle(request: FakeComfyRequest): Promise<FakeComfyReply>;
  /**
   * The box itself, for one way in.
   */
  boxOf(entry: Pick<FakeComfyBox, 'baseUrl' | 'fetch'>): FakeComfyBox;
}

/**
 * What a node that saves or previews writes by default.
 *
 * @param classType - The node's class.
 * @param name - Its file's name, without the extension.
 * @returns The outputs, or undefined for a node that writes nothing.
 */
function defaultNodeOutputsOf(classType: string, name: string): ComfyNodeOutputs | undefined {
  const files = (extension: string, type = 'output'): ComfyFile[] => [{ filename: `${name}_00001_.${extension}`, subfolder: '', type }];
  let outputs: ComfyNodeOutputs | undefined;

  if (classType === 'SaveImage') {
    outputs = { images: files('png') };
  } else if (classType === 'PreviewImage') {
    outputs = { images: files('png', 'temp') };
  } else if (classType === 'SaveVideo') {
    outputs = { images: files('mp4') };
  } else if (classType === 'SaveGLB') {
    outputs = { '3d': files('glb') };
  } else if (classType.startsWith('SaveAudio')) {
    outputs = { audio: files('flac') };
  } else if (classType === 'PreviewAny') {
    outputs = { text: [''] };
  }

  return outputs;
}

function defaultOutputsOf({ promptId, graph, partialTargets }: FakeComfySubmission): ComfyOutputs {
  return Object.fromEntries(
    Object.entries(graph)
      .filter(([nodeId]) => partialTargets == null || partialTargets.includes(nodeId))
      .map(([nodeId, node]) => [nodeId, defaultNodeOutputsOf(node.class_type, `${promptId}-${nodeId}`)] as const)
      .filter(([, outputs]) => outputs != null)
  );
}

function fileKeyOf({ filename, subfolder, type }: ComfyFile): string {
  return JSON.stringify([type ?? 'output', subfolder ?? '', filename]);
}

/**
 * Makes the box.
 *
 * @param config - What it holds and how it behaves.
 * @returns The box, without a way in.
 */
export function makeFakeComfyHandler(config: FakeComfyBoxConfig): FakeComfyHandler {
  const { token, models, memory, startedAt, finishedAt, outputsOf, fileOf } = config;
  const requests: FakeComfyRequest[] = [];
  const uploads: FakeComfyUpload[] = [];
  const submissions: FakeComfySubmission[] = [];
  const outputsByPrompt = new Map<string, ComfyOutputs>();
  const writtenFiles = new Map<string, Pick<FakeComfyView, 'submission' | 'nodeId' | 'title'>>();
  let behaviour: FakeComfyBehaviour = config.behaviour ?? {};
  let queuePolls = 0;
  let promptPolls = new Map<string, number>();

  function setBehaviour(next: FakeComfyBehaviour): void {
    behaviour = next;
    queuePolls = 0;
    promptPolls = new Map();
  }

  function answerPrompt(request: FakeComfyRequest): FakeComfyReply {
    let reply: FakeComfyReply;

    if (behaviour.refusal === undefined) {
      const sent = JSON.parse(request.text ?? '{}') as {
        readonly prompt: ComfyGraph;
        readonly client_id: string;
        readonly partial_execution_targets?: ReadonlyArray<string>;
        readonly extra_data?: { readonly extra_pnginfo?: { readonly workflow?: ComfyUiWorkflow } };
      };
      const partialTargets = sent.partial_execution_targets;
      const workflow = sent.extra_data?.extra_pnginfo?.workflow;
      const submission: FakeComfySubmission = { promptId: `p-${submissions.length + 1}`, graph: sent.prompt, clientId: sent.client_id, ...(partialTargets == null ? {} : { partialTargets }), ...(workflow == null ? {} : { workflow }) };
      const outputs = outputsOf?.(submission) ?? defaultOutputsOf(submission);

      Object.entries(outputs).forEach(([nodeId, nodeOutputs]) => {
        const title = submission.graph[nodeId]?._meta?.title;
        const files = [...(nodeOutputs?.images ?? []), ...(nodeOutputs?.audio ?? []), ...(nodeOutputs?.['3d'] ?? [])];
        files.forEach((file) => writtenFiles.set(fileKeyOf(file), { submission, nodeId, ...(title == null ? {} : { title }) }));
      });

      submissions.push(submission);
      outputsByPrompt.set(submission.promptId, outputs);
      reply = { body: { prompt_id: submission.promptId, number: submissions.length, node_errors: {} } };
    } else {
      reply = { status: 400, body: behaviour.refusal };
    }

    return reply;
  }

  function answerHistory(promptId: string): FakeComfyReply {
    const outputs = outputsByPrompt.get(promptId);
    const polls = (promptPolls.get(promptId) ?? 0) + 1;
    promptPolls.set(promptId, polls);
    const running = behaviour.neverEnds === true || polls <= (behaviour.pendingPolls ?? 0);
    let history: Readonly<Record<string, unknown>> = {};

    if (outputs != null && !running) {
      const { promptError, interrupted } = behaviour;
      const messageOf = (name: string, timestamp: number | undefined, data: Readonly<Record<string, unknown>> = {}): ComfyHistoryMessage => [name, { prompt_id: promptId, ...data, ...(timestamp == null ? {} : { timestamp }) }];
      const started = messageOf('execution_start', startedAt);

      if (promptError != null) {
        const { nodeId, nodeType, exceptionType, message } = promptError;
        const error = messageOf('execution_error', finishedAt, { node_id: nodeId, node_type: nodeType, exception_type: exceptionType, exception_message: message });
        history = { [promptId]: { status: { status_str: 'error', completed: false, messages: [started, error] }, outputs: {} } };
      } else if (interrupted) {
        history = { [promptId]: { status: { status_str: 'error', completed: false, messages: [started, messageOf('execution_interrupted', finishedAt)] }, outputs: {} } };
      } else {
        history = { [promptId]: { status: { status_str: 'success', completed: true, messages: [started, messageOf('execution_success', finishedAt)] }, outputs } };
      }
    }

    return { body: history };
  }

  async function answerUpload(form: FormData | undefined): Promise<FakeComfyReply> {
    const file = form?.get('image');
    const textOf = (field: string): string => {
      const value = form?.get(field);
      return typeof value === 'string' ? value : '';
    };
    let reply: FakeComfyReply;

    if (file instanceof File) {
      const folder = textOf('type') === 'temp' ? 'temp' : 'input';
      const upload: FakeComfyUpload = { name: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()), subfolder: textOf('subfolder'), folder, overwrite: textOf('overwrite') === 'true' };
      uploads.push(upload);
      reply = { body: { name: upload.name, subfolder: upload.subfolder, type: folder } };
    } else {
      reply = { status: 400, body: 'no image' };
    }

    return reply;
  }

  function answerView(query: URLSearchParams): FakeComfyReply {
    const file = { filename: query.get('filename') ?? '', subfolder: query.get('subfolder') ?? '', type: query.get('type') ?? 'output' };
    const written = writtenFiles.get(fileKeyOf(file));
    const content = fileOf?.({ ...file, ...written }) ?? (written == null ? undefined : FAKE_COMFY_PNG);
    return content == null ? { status: 404, body: 'no such file' } : { body: content };
  }

  function answerQueue(): FakeComfyReply {
    queuePolls += 1;
    const busy = queuePolls <= (behaviour.busyPolls ?? 0);
    const otherPrompt = [1, 'other', { '1': { class_type: 'PrimitiveString', inputs: { value: FAKE_COMFY_OTHER_PROMPT_TEXT } } }];
    return { body: { queue_running: busy ? [otherPrompt] : [], queue_pending: [] } };
  }

  function answerMemory(): FakeComfyReply {
    const card = memory?.card === undefined ? DEFAULT_CARD_MEMORY : memory.card;
    const ram = memory?.ram === undefined ? DEFAULT_RAM_MEMORY : memory.ram;
    return { body: { system: ram == null ? {} : { ram_free: ram.free, ram_total: ram.total }, devices: card == null ? [] : [{ name: 'cuda:0', vram_free: card.free, vram_total: card.total }] } };
  }

  async function handle(request: FakeComfyRequest): Promise<FakeComfyReply> {
    requests.push(request);
    const { route, path, authorization } = request;
    const [pathname, search] = path.split('?') as [string, string?];
    const modelFiles = pathname.startsWith(MODELS_PATH) ? models?.[decodeURIComponent(pathname.slice(MODELS_PATH.length))] : undefined;
    let reply = behaviour.answer?.(request);

    if (reply != null) {
      // the spec answered
    } else if (token != null && authorization !== `Bearer ${token}`) {
      reply = { status: 401, body: `unauthorized ${authorization}` };
    } else if (route === 'POST /prompt') {
      reply = answerPrompt(request);
    } else if (route.startsWith(`GET ${HISTORY_PATH}`)) {
      reply = answerHistory(decodeURIComponent(pathname.slice(HISTORY_PATH.length)));
    } else if (route === 'POST /upload/image') {
      reply = await answerUpload(request.form);
    } else if (route === 'GET /view') {
      reply = answerView(new URLSearchParams(search));
    } else if (route === 'GET /queue') {
      reply = answerQueue();
    } else if (route === 'GET /system_stats') {
      reply = answerMemory();
    } else if (modelFiles != null && request.method === 'GET') {
      reply = { body: modelFiles };
    } else {
      reply = { status: 404, body: 'no such route' };
    }

    return reply;
  }

  return {
    handle,
    boxOf: (entry) => ({
      ...entry,
      requests,
      uploads,
      submissions,
      get routes() {
        return requests.map((request) => request.route);
      },
      get behaviour() {
        return behaviour;
      },
      set behaviour(next: FakeComfyBehaviour) {
        setBehaviour(next);
      }
    })
  };
}

/**
 * The bytes or text of a reply's body.
 *
 * @param reply - The reply.
 * @returns The body: a text or bytes as they are, anything else as JSON, and '' for none.
 */
export function fakeComfyReplyBodyOf(reply: FakeComfyReply): string | Uint8Array<ArrayBuffer> {
  const { body } = reply;
  let content: string | Uint8Array<ArrayBuffer>;

  if (typeof body === 'string') {
    content = body;
  } else if (body instanceof Uint8Array) {
    content = new Uint8Array(body);
  } else {
    content = body === undefined ? '' : JSON.stringify(body);
  }

  return content;
}
