// Push lab: tests real browser push end to end, without the demo app or its API. See README.md.
//
//   node tools/push-lab/push-lab.mjs            serve http://localhost:9019 for any local browser
//   node tools/push-lab/push-lab.mjs --chrome   also run every case in a disposable Chrome profile, then exit
//   ... --config=<file.json>                 use another Firebase project: { firebase: { apiKey, projectId, appId, messagingSenderId }, vapidKey }
//   ... --long                                  with --chrome: keep retrying each case for up to 15 minutes
import { build } from 'esbuild';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const labDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(labDir, '../..');
const outDir = join(root, '.tmp/push-lab');
const port = 9019;
const origin = `http://localhost:${port}`;
const useChrome = process.argv.includes('--chrome');
const long = process.argv.includes('--long');

mkdirSync(outDir, { recursive: true });

// MARK: Config
function readValue(file, key) {
  const match = new RegExp(`\\b${key}: '([^']+)'`).exec(readFileSync(join(root, file), 'utf8'));
  if (!match) throw new Error(`push-lab: no ${key} in ${file}`);
  return match[1];
}

const clientConfigFile = 'components/demo-firebase/src/lib/firebase.ts';
const environmentFile = 'apps/demo/src/environments/base.ts';
const configFile = process.argv.find((x) => x.startsWith('--config='))?.slice('--config='.length);
const demoConfig = () => ({
  firebase: {
    apiKey: readValue(clientConfigFile, 'apiKey'),
    projectId: readValue(clientConfigFile, 'projectId'),
    appId: readValue(clientConfigFile, 'appId'),
    messagingSenderId: readValue(environmentFile, 'messagingSenderId')
  },
  vapidKey: readValue(environmentFile, 'vapidKey')
});
const config = configFile ? JSON.parse(readFileSync(resolve(configFile), 'utf8')) : demoConfig();
const { projectId } = config.firebase;

// MARK: Bundles
const senderFile = join(outDir, 'sender.mjs');
const shared = { bundle: true, tsconfig: join(root, 'tsconfig.base.json'), logLevel: 'warning' };
const [page] = await Promise.all([
  build({ ...shared, entryPoints: [join(labDir, 'lab.ts')], write: false, platform: 'browser', format: 'iife', target: 'es2022' }),
  build({ ...shared, entryPoints: [join(root, 'packages/firebase-server/src/lib/messaging/fcm.http.ts')], outfile: senderFile, platform: 'node', format: 'esm', external: ['firebase-admin', 'firebase-admin/*'] })
]);
const { fcmHttpV1Sender } = await import(senderFile);

// MARK: Sending
// The library's own sender, authorized as the signed-in gcloud user. Its fetch is wrapped to keep FCM's raw answer.
let lastResponse;
const sender = fcmHttpV1Sender({
  projectId,
  quotaProjectId: projectId,
  getAccessToken: async () => {
    const { stdout } = await promisify(execFile)('gcloud', ['auth', 'print-access-token']);
    return { access_token: stdout.trim(), expires_in: 1800 };
  },
  fetch: async (url, init) => {
    const response = await fetch(url, init);
    lastResponse = { status: response.status, raw: await response.clone().text() };
    return response;
  }
});

async function send({ target, probeId }) {
  lastResponse = undefined;
  const [result] = await sender.send([
    {
      ...(target.token ? { token: target.token } : { fid: target.fid }),
      data: { dbxProbe: probeId },
      webpush: { headers: { TTL: '300', Urgency: 'high' }, notification: { title: 'Push lab', body: 'Test push' }, fcmOptions: { link: origin } }
    }
  ]);
  return { status: lastResponse?.status ?? 0, code: result.success ? 'OK' : result.error.code, raw: lastResponse?.raw ?? result.error?.message ?? '' };
}

// MARK: Server
function report(body) {
  const file = join(outDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify(body, null, 2));

  if (body.permission !== 'granted') console.log(`\nNothing ran: notification permission is ${body.permission}.`);
  body.results.forEach((x) => {
    console.log(`\n${x.name}${x.error ? ` — FAILED: ${x.error}` : ''}\n  registration calls: ${x.requests.join(', ') || 'none'}`);
    x.sends.forEach((s) => console.log(`  +${s.afterSeconds}s  ${s.status} ${s.code}  ${s.arrivedMs != null ? `arrived in ${s.arrivedMs}ms` : 'did not arrive'}${s.status === 200 ? '' : `\n    ${s.raw.replace(/\s+/g, ' ')}`}`));
  });
  console.log(`\nSaved ${file}`);
}

async function readJson(request) {
  let text = '';
  for await (const chunk of request) text += chunk;
  return JSON.parse(text);
}

let autoRunClaimed = false;
let finish;
const finished = new Promise((resolvePromise) => (finish = resolvePromise));

const server = createServer(async (request, response) => {
  const reply = (type, body, status = 200) => response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
  const { pathname } = new URL(request.url, origin);

  try {
    // it sends with your gcloud login, so only this page may call it
    if (request.headers.host !== `localhost:${port}` || (request.method === 'POST' && request.headers.origin !== origin)) {
      reply('text/plain', 'Forbidden', 403);
    } else if (request.method === 'POST') {
      const body = await readJson(request);
      let result = {};

      if (pathname === '/send') result = await send(body);
      else if (pathname === '/claim') {
        result = { claimed: !autoRunClaimed };
        autoRunClaimed = true;
      } else if (pathname === '/log') console.log(body.text);
      else if (pathname === '/report') report(body);

      reply('application/json', JSON.stringify(result));
      if (pathname === '/report') finish();
    } else if (pathname === '/') reply('text/html', readFileSync(join(labDir, 'index.html')));
    else if (pathname === '/lab.js') reply('text/javascript', page.outputFiles[0].text);
    else if (pathname === '/config') reply('application/json', JSON.stringify(config));
    else if (pathname === '/dbx-firebase-messaging-sw.js') reply('text/javascript', readFileSync(join(root, 'packages/dbx-firebase/src/assets/dbx-firebase-messaging-sw.js')));
    else reply('text/plain', 'Not found', 404);
  } catch (e) {
    console.error(e);
    reply('application/json', JSON.stringify({ status: 0, code: 'LAB_ERROR', raw: String(e?.message ?? e) }), 500);
  }
});

await new Promise((resolvePromise, reject) => server.once('error', reject).listen(port, 'localhost', resolvePromise));
console.log(`Push lab: ${origin} (Firebase project ${projectId})`);

// MARK: Chrome
async function runChrome() {
  const executable = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const profile = mkdtempSync(join(tmpdir(), 'push-lab-chrome-'));
  const chrome = spawn(executable, [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });

  try {
    const portFile = join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !existsSync(portFile); i += 1) await new Promise((r) => setTimeout(r, 200));
    const [debugPort, path] = readFileSync(portFile, 'utf8').trim().split('\n');
    const socket = new WebSocket(`ws://127.0.0.1:${debugPort}${path}`);
    await new Promise((resolvePromise, reject) => {
      socket.onopen = resolvePromise;
      socket.onerror = () => reject(new Error('push-lab: could not connect to Chrome'));
    });

    // the permission lasts as long as this connection
    socket.send(JSON.stringify({ id: 1, method: 'Browser.grantPermissions', params: { origin, permissions: ['notifications'] } }));
    socket.send(JSON.stringify({ id: 2, method: 'Target.createTarget', params: { url: `${origin}/?auto=${long ? 'long' : 'short'}` } }));

    const limit = (long ? 90 : 10) * 60 * 1000;
    let timer;
    await Promise.race([finished, new Promise((_, reject) => (timer = setTimeout(() => reject(new Error('push-lab: timed out')), limit)))]).finally(() => clearTimeout(timer));
    socket.close();
  } finally {
    const exited = new Promise((r) => chrome.once('exit', r));
    chrome.kill();
    await exited;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

if (useChrome) {
  try {
    await runChrome();
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
