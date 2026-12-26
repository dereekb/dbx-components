#!/usr/bin/env node
/**
 * Lets a terminal look into the open editor page of the demo (/doc/extension/editor), once somebody has turned on its switch.
 *
 * It is two things in one file, and an example of both for an app of its own:
 *
 * - `serve` is the host. It stays open, and knows the pages that let an agent look.
 * - everything else is a command. It asks the host, prints the answer and ends.
 *
 * The host listens on this computer only. What a page answers is never kept or logged, since it can hold text that nobody has saved yet.
 */
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';

const HELP = `Looks into the open editor page of the demo. Turn on its switch "An agent can see this page" first.

  node apps/demo/editor-tab.mjs [read]             what is open, selected and not saved
  node apps/demo/editor-tab.mjs select <address…>  selects these, the main one last. With none, nothing is selected
  node apps/demo/editor-tab.mjs show [proposal]    draws the page with a proposal. With none, the document again
  node apps/demo/editor-tab.mjs serve              the host that the page and the commands need. Leave it open

  --document <id>  the document it is about. Without it, the one used last
  --tab <name>     the page to ask. Without it, the one used last
  --json           the whole answer as JSON
  --full           cuts nothing
  --port <number>  where the host is. Without it 9011, where the demo's dev server looks

Exit codes: 0 done, 1 refused, 2 wrong use, 3 no host, 4 no open page, 5 the page did not answer in time`;

const DEFAULT_PORT = 9011;
const BASE_PATH = '/editor-tab';
const BEAT_TIME = 5000; // a page takes a host that is silent for longer as gone
const MAX_BODY_LENGTH = 8 * 1024 * 1024;
const ASK_TIMEOUT = 20000; // longer than the host waits for its pages
const EXIT_CODES = { EDITOR_TAB_BAD_REQUEST: 2, EDITOR_TAB_NONE: 4, EDITOR_TAB_GONE: 4, EDITOR_TAB_OFF: 4, EDITOR_TAB_SILENT: 5 };

/**
 * Loads `@dereekb/dbx-web/editor-tab` from its source, so that nothing has to be built first. An app imports it by its name.
 *
 * @returns Its exports.
 */
async function loadEditorTab() {
  const entry = fileURLToPath(new URL('../../packages/dbx-web/editor-tab/src/index.ts', import.meta.url));
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', write: false });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
}

// MARK: Host
function isThisComputer(url) {
  let result = false;

  try {
    result = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  } catch {
    // no address at all
  }

  return result;
}

/**
 * Whether a request may come in. A page of another site must not reach the host, also when its name was pointed at this computer.
 *
 * @param request - The request.
 * @returns True when it comes from this computer.
 */
function isAllowed({ headers, method }) {
  const { host, origin } = headers;
  const isJson = headers['content-type']?.startsWith('application/json') ?? false;
  return isThisComputer(`http://${host}`) && (origin == null || isThisComputer(origin)) && (method !== 'POST' || isJson);
}

/**
 * Reads a body to its end, also when it is too large. A page never sees the answer to a request that is cut off.
 *
 * @param request - The request.
 * @returns The body. None = it is too large.
 */
async function readBody(request) {
  const parts = [];
  let length = 0;

  for await (const part of request) {
    length += part.length;

    if (length <= MAX_BODY_LENGTH) {
      parts.push(part);
    }
  }

  return length <= MAX_BODY_LENGTH ? Buffer.concat(parts).toString('utf8') : undefined;
}

function readJson(body) {
  let result;

  try {
    result = JSON.parse(body);
  } catch {
    // the desk refuses it
  }

  return result;
}

async function serve(port) {
  const { DbxEditorTabDesk } = await loadEditorTab();
  const streams = new Map(); // the page of each open stream

  const write = (stream, data) => stream.write(`data: ${JSON.stringify(data)}\n\n`);
  const desk = new DbxEditorTabDesk({
    send: (question) => streams.forEach((tab, stream) => (question.to == null || question.to === tab) && write(stream, question))
  });

  const openStream = (request, response, tab) => {
    const unfollow = desk.follow(tab);
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform' });
    write(response, {});
    streams.set(response, tab);

    request.on('close', () => {
      streams.delete(response);
      unfollow();
    });
  };

  const answer = (response, status, body) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };

  const server = http.createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? '/', 'http://localhost');
    const route = `${request.method} ${pathname}`;
    const tab = searchParams.get('tab');
    const body = request.method === 'POST' ? await readBody(request).catch(() => '') : '';

    if (!isAllowed(request)) {
      answer(response, 403, { message: 'Only from this computer.' });
    } else if (body == null) {
      answer(response, 413, { message: 'Too large.' });
    } else if (route === `GET ${BASE_PATH}/stream` && tab) {
      openStream(request, response, tab);
    } else if (route === `POST ${BASE_PATH}/message`) {
      answer(response, desk.receive(readJson(body)) ? 200 : 400, {});
    } else if (route === `POST ${BASE_PATH}/ask`) {
      answer(response, 200, await desk.ask(readJson(body)));
    } else {
      answer(response, 404, { message: 'There is nothing here.' });
    }
  });

  setInterval(() => streams.forEach((_, stream) => write(stream, {})), BEAT_TIME).unref();

  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is taken. A host may be running already.` : e.message);
    process.exitCode = 3;
  });
  server.listen(port, '127.0.0.1', () => console.log(`Waiting for pages on http://127.0.0.1:${port}. End it with Ctrl and C.`));
}

// MARK: Command
async function ask(port, body, { isJson, isFull }) {
  const [{ dbxEditorTabReplyText }, response] = await Promise.all([loadEditorTab(), fetch(`http://127.0.0.1:${port}${BASE_PATH}/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ASK_TIMEOUT) }).catch(() => undefined)]);

  if (response?.ok) {
    const reply = await response.json();
    const text = isJson ? JSON.stringify(reply, null, 2) : dbxEditorTabReplyText(reply, { isFull });

    if (reply.ok || isJson) {
      console.log(text);
    } else {
      console.error(text);
    }

    process.exitCode = reply.ok ? 0 : (EXIT_CODES[reply.refusal.code] ?? 1);
  } else {
    console.error(`No host answers on port ${port}. Start one with: node apps/demo/editor-tab.mjs serve`);
    process.exitCode = 3;
  }
}

function readCommand() {
  let result;

  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { document: { type: 'string' }, tab: { type: 'string' }, port: { type: 'string' }, json: { type: 'boolean' }, full: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } }
    });
    const [name = 'read', ...rest] = positionals;
    const port = Number(values.port ?? DEFAULT_PORT);
    const mostArguments = { read: 0, serve: 0, show: 1, select: Number.POSITIVE_INFINITY }[name];
    const isKnown = mostArguments != null && rest.length <= mostArguments && Number.isInteger(port) && port > 0;
    result = isKnown || values.help ? { name, rest, port, values } : undefined;
  } catch (e) {
    console.error(e.message);
  }

  return result;
}

const command = readCommand();

if (command == null) {
  console.error(HELP);
  process.exitCode = 2;
} else if (command.values.help) {
  console.log(HELP);
} else if (command.name === 'serve') {
  await serve(command.port);
} else {
  const { name: type, rest, port, values } = command;
  const { document, tab, json: isJson, full: isFull } = values;
  const request = { type, document, ...(type === 'select' ? { addresses: rest } : undefined), ...(type === 'show' ? { proposal: rest[0] } : undefined) };
  await ask(port, { tab, request }, { isJson, isFull });
}
