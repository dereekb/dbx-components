/**
 * The push lab page. Registers this browser the way DbxFirebaseMessagingService does (same SDK calls, worker, url and scope), then asks the
 * lab server to send to it at increasing delays, and reports what FCM answered and whether the push arrived.
 */
import { initializeApp } from 'firebase/app';
import { deleteInstallations, getInstallations } from 'firebase/installations';
import { deleteToken, getMessaging, getToken, onMessage, onRegistered, register, unregister } from 'firebase/messaging';
import { dbxFirebaseMessagingServiceWorkerUrl, isDbxFirebasePushWorkerMessage } from '../../packages/dbx-firebase/src/lib/modules/notification/push/push.worker';

interface LabConfig {
  readonly firebase: { readonly apiKey: string; readonly projectId: string; readonly messagingSenderId: string; readonly appId: string };
  readonly vapidKey: string;
}

interface LabTarget {
  readonly fid?: string;
  readonly token?: string;
}

interface LabSend {
  readonly afterSeconds: number;
  readonly status: number;
  readonly code: string;
  readonly raw: string;
  readonly arrivedMs: number | null;
}

interface LabCaseResult {
  readonly name: string;
  readonly error: string | undefined;
  readonly sends: LabSend[];
  readonly requests: string[];
}

const SHORT_DELAYS = [0, 5, 15, 30, 70];
const LONG_DELAYS = [...SHORT_DELAYS, 120, 300, 900];
const STEP_TIMEOUT_MS = 20000;
const ARRIVAL_TIMEOUT_MS = 10000;
const WORKER_SCOPE = '/firebase-cloud-messaging-push-scope';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const element = (id: string) => document.getElementById(id) as HTMLElement;

function log(text: string) {
  element('log').textContent += `${new Date().toISOString().slice(11, 23)} ${text}\n`;
  void nativeFetch('/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
}

function setStatus(text: string) {
  element('status').textContent = text;
}

function withTimeout<T>(label: string, promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    wait(STEP_TIMEOUT_MS).then(() => {
      throw new Error(`${label} did not settle within ${STEP_TIMEOUT_MS / 1000}s`);
    })
  ]);
}

// Record the SDK's own registration calls: method, API and status only, never a target or auth token.
const nativeFetch = window.fetch.bind(window);
let requests: string[] = [];

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
  const response = await nativeFetch(input, init);

  if (url.hostname.endsWith('googleapis.com')) {
    const entry = `${init?.method ?? 'GET'} ${url.hostname.split('.')[0]} ${response.status}`;
    requests.push(entry);
    const reason = response.ok
      ? ''
      : ` ${
          (
            await response
              .clone()
              .json()
              .catch(() => undefined)
          )?.error?.message ?? ''
        }`;
    log(`  ${entry}${reason}`);
  }

  return response;
};

async function main() {
  const config = (await (await nativeFetch('/config')).json()) as LabConfig;
  const app = initializeApp(config.firebase);
  const messaging = getMessaging(app);
  const arrivals = new Map<string, () => void>();
  const arrived = (probeId?: string | null) => {
    if (probeId) {
      arrivals.get(probeId)?.();
    }
  };

  let resolveFid: ((fid: string) => void) | undefined;
  onRegistered(messaging, (fid) => resolveFid?.(fid));
  onMessage(messaging, (payload) => arrived(payload.data?.['dbxProbe']));
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (isDbxFirebasePushWorkerMessage(event.data)) {
      arrived(event.data.payload.data?.['dbxProbe']);
    }
  });

  const serviceWorkerRegistration = await navigator.serviceWorker.register(dbxFirebaseMessagingServiceWorkerUrl('/dbx-firebase-messaging-sw.js', config.firebase), { scope: WORKER_SCOPE, updateViaCache: 'none' });

  async function unsubscribe() {
    await (await serviceWorkerRegistration.pushManager.getSubscription())?.unsubscribe();
  }

  // without a browser subscription nothing reaches FCM, so no later case can work either
  let browserCannotSubscribe = false;

  async function registerFid(): Promise<LabTarget> {
    const fid = new Promise<string>((resolve) => (resolveFid = resolve));
    await withTimeout('register()', register(messaging, { vapidKey: config.vapidKey, serviceWorkerRegistration }));
    return { fid: await withTimeout('onRegistered', fid) };
  }

  async function reset() {
    await unregister(messaging).catch(() => undefined);
    await deleteToken(messaging).catch(() => undefined);
    await unsubscribe();
    await deleteInstallations(getInstallations(app));
    requests = [];
  }

  const cases: { readonly name: string; readonly prepare: () => Promise<LabTarget>; readonly sendAll?: boolean }[] = [
    { name: 'fresh registration', prepare: registerFid },
    {
      name: 'registered twice',
      prepare: async () => {
        await registerFid();
        return registerFid();
      }
    },
    {
      name: 'reconfigured, same subscription (what the app did before it started over)',
      // a registration may also stop working later, so keep sending
      sendAll: true,
      prepare: async () => {
        await registerFid();
        await unregister(messaging);
        return registerFid();
      }
    },
    {
      name: 'reconfigured, new subscription',
      prepare: async () => {
        await registerFid();
        await unregister(messaging);
        await unsubscribe();
        return registerFid();
      }
    },
    {
      name: 'dead subscription (the browser dropped it, FCM was not told)',
      sendAll: true,
      prepare: async () => {
        const target = await registerFid();
        await unsubscribe();
        return target;
      }
    },
    {
      name: 'dead subscription, then started over (what Reconfigure does)',
      // the new subscription must also survive, so keep sending
      sendAll: true,
      prepare: async () => {
        const deadTarget = await registerFid();
        await unsubscribe();
        const dead = await send(deadTarget, 0);
        log(`  the dead subscription answered ${dead.status} ${dead.code}`);
        await reset();
        return registerFid();
      }
    },
    { name: 'legacy FCM token', prepare: async () => ({ token: await withTimeout('getToken()', getToken(messaging, { vapidKey: config.vapidKey, serviceWorkerRegistration })) }) }
  ];

  async function send(target: LabTarget, afterSeconds: number): Promise<LabSend> {
    const probeId = `lab_${crypto.randomUUID()}`;
    const startedAt = performance.now();
    const arrival = new Promise<number>((resolve) => arrivals.set(probeId, () => resolve(Math.round(performance.now() - startedAt))));
    const response = await nativeFetch('/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target, probeId }) });
    const { status, code, raw } = await response.json();
    const arrivedMs = status === 200 ? await Promise.race([arrival, wait(ARRIVAL_TIMEOUT_MS).then(() => null)]) : null;
    arrivals.delete(probeId);
    return { afterSeconds, status, code, raw, arrivedMs };
  }

  async function runCase(name: string, prepare: () => Promise<LabTarget>, delays: number[], sendAll?: boolean): Promise<LabCaseResult> {
    const sends: LabSend[] = [];
    let error: string | undefined;
    log(name);

    try {
      await withTimeout('reset', reset());
      const target = await prepare();
      const registeredAt = performance.now();
      let deliveredInARow = 0;

      for (const delay of delays) {
        // two deliveries in a row settle the case
        if (sendAll || deliveredInARow < 2) {
          await wait(Math.max(0, delay * 1000 - (performance.now() - registeredAt)));
          const result = await send(target, Math.round((performance.now() - registeredAt) / 1000));
          log(`  sent at +${result.afterSeconds}s: ${result.status} ${result.code}, ${result.arrivedMs != null ? `arrived in ${result.arrivedMs}ms` : 'did not arrive'}, tab ${document.visibilityState}`);
          sends.push(result);
          deliveredInARow = result.arrivedMs != null ? deliveredInARow + 1 : 0;
          const row = document.createElement('tr');
          [name, `${result.afterSeconds}s`, `${result.status} ${result.code}`, result.arrivedMs != null ? `${result.arrivedMs}ms` : 'no'].forEach((text) => (row.insertCell().textContent = text));
          element('results').append(row);
        }
      }
    } catch (e) {
      browserCannotSubscribe = (await serviceWorkerRegistration.pushManager.getSubscription()) == null;
      error = `${(e as Error)?.message ?? e}${browserCannotSubscribe ? ' (the browser never created a push subscription, so nothing was sent to FCM)' : ''}`;
      log(`  FAILED: ${error}`);
    }

    return { name, error, sends, requests: [...requests] };
  }

  async function runAllCases(delays: number[], only: string) {
    browserCannotSubscribe = false;
    const askedAt = performance.now();
    log(`asking for permission (currently ${Notification.permission})`);
    setStatus('Waiting for the browser to answer the notification permission request…');
    const permission = await Notification.requestPermission();
    log(`permission: ${permission} after ${Math.round(performance.now() - askedAt)}ms, visibility: ${document.visibilityState}`);
    setStatus('Running. Keep this tab visible.');
    const results: LabCaseResult[] = [];

    if (permission === 'granted') {
      for (const x of cases.filter((x) => x.name.startsWith(only))) {
        if (!browserCannotSubscribe) {
          results.push(await runCase(x.name, x.prepare, delays, x.sendAll));
        }
      }

      await reset().catch(() => undefined);
    }

    await nativeFetch('/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userAgent: navigator.userAgent, permission, results }) });
    log('done');
  }

  // every case replaces this browser's one registration, so two runs at once would delete each other's
  const buttons = [element('run'), element('run-long')] as HTMLButtonElement[];

  async function run(source: string, delays: number[], only = '') {
    log(`started by ${source}`);
    buttons.forEach((x) => (x.disabled = true));
    element('results').replaceChildren();

    try {
      await runAllCases(delays, only);
      setStatus('Done.');
    } catch (e) {
      log(`FAILED: ${(e as Error)?.message ?? e}`);
      setStatus('Failed, see the log.');
    } finally {
      buttons.forEach((x) => (x.disabled = false));
    }
  }

  buttons[0].addEventListener('click', () => void run('click on Run all cases', SHORT_DELAYS));
  buttons[1].addEventListener('click', () => void run('click on Run all cases, up to 15 minutes each', LONG_DELAYS));
  const deadOnly = element('run-dead') as HTMLButtonElement;
  buttons.push(deadOnly);
  deadOnly.addEventListener('click', () => void run('click on Run only the dead subscription cases', SHORT_DELAYS, 'dead subscription'));
  buttons.forEach((x) => (x.disabled = false));
  setStatus('Ready.');

  const auto = new URLSearchParams(location.search).get('auto');

  // cases share this browser's one registration, so a second tab would corrupt the results
  if (auto && (await (await nativeFetch('/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).claimed) {
    await run('auto', auto === 'long' ? LONG_DELAYS : SHORT_DELAYS);
  }
}

main().catch((e) => log(`FAILED: ${(e as Error)?.message ?? e}`));
