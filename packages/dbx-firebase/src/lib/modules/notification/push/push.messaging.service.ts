import { Injectable, type OnDestroy, inject } from '@angular/core';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import type { Messaging } from 'firebase/messaging';
import { type Observable, Subject, Subscription, firstValueFrom } from 'rxjs';
import { DBX_FIREBASE_APP_OPTIONS_TOKEN } from '../../../firebase/firebase.options';
import { FIREBASE_APP_TOKEN } from '../../../firebase/firebase.tokens';
import { DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE, DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_URL, DbxFirebasePushNotificationsConfig } from './push.config';
import { DBX_FIREBASE_MESSAGING_API_LOADER, type DbxFirebaseMessagingApi, defaultDbxFirebaseMessagingApiLoader } from './push.messaging';
import { DBX_FIREBASE_MESSAGING_SERVICE_WORKER_CONFIG_KEYS, type DbxFirebaseMessagingServiceWorkerConfig, type DbxFirebasePushPayload, type DbxFirebasePushWorkerMessage, dbxFirebaseMessagingServiceWorkerUrl, isDbxFirebasePushWorkerMessage } from './push.worker';

/**
 * How long {@link DbxFirebaseMessagingService} waits for each answer from the browser or the Firebase SDK.
 */
export const DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT: Milliseconds = 20000;

/**
 * Error codes raised by the push services. SDK errors keep their own `messaging/<code>` codes.
 */
export type DbxFirebasePushErrorCode = 'missing-app-config-values' | 'missing-vapid-key' | 'failed-service-worker-registration' | 'unsupported-browser' | 'registration-timeout' | 'registration-reset-failed' | 'permission-timeout';

/**
 * An error raised by the push services.
 */
export class DbxFirebasePushError extends Error {
  constructor(
    readonly code: DbxFirebasePushErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'DbxFirebasePushError';
  }
}

/**
 * Waits for an answer for a limited time. The call behind the answer is not cancelled, so it may still finish later.
 *
 * @param answer - The answer to wait for.
 * @param limit - How long to wait.
 * @param error - Creates the error to reject with when there is no answer in time.
 * @returns The answer.
 */
export function dbxFirebasePushAnswerWithin<T>(answer: Promise<T>, limit: Milliseconds, error: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;

  const noAnswer = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(error()), limit);
  });

  return Promise.race([answer, noAnswer]).finally(() => clearTimeout(timer));
}

/**
 * Waits until a service worker registration has an active worker. `PushManager.subscribe()` is refused without one.
 *
 * @param registration - The service worker registration.
 * @returns Resolves once a worker is active. Rejects when the worker fails to install.
 */
function activeServiceWorker(registration: ServiceWorkerRegistration): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = registration.installing ?? registration.waiting;
    const fail = () => reject(new DbxFirebasePushError('failed-service-worker-registration', 'The push service worker could not be started. Reload the page and try again.'));

    if (registration.active) {
      resolve();
    } else if (worker) {
      const onStateChange = () => {
        if (worker.state === 'activated' || worker.state === 'redundant') {
          worker.removeEventListener('statechange', onStateChange);
          (worker.state === 'activated' ? resolve : fail)();
        }
      };

      worker.addEventListener('statechange', onStateChange);
    } else {
      fail();
    }
  });
}

/**
 * Decodes the base64url VAPID key into the bytes `PushManager.subscribe()` takes.
 *
 * @param vapidKey - The VAPID public key.
 * @returns The key's bytes.
 */
function applicationServerKeyForVapidKey(vapidKey: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(vapidKey.replaceAll('-', '+').replaceAll('_', '/')), (x) => x.codePointAt(0) as number);
}

/**
 * The seam between the push services and the Firebase Messaging SDK and the messaging service worker.
 *
 * Lazy-loads `firebase/messaging` through the {@link DBX_FIREBASE_MESSAGING_API_LOADER}, registers the service worker, wraps the FID APIs and
 * forwards the service worker's own protocol messages. Provided only when the app configures push.
 *
 * Every answer from the browser or the SDK is waited for at most {@link DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT}. No answer ends the whole
 * operation with `registration-timeout`.
 */
@Injectable()
export class DbxFirebaseMessagingService implements OnDestroy {
  readonly firebaseApp = inject(FIREBASE_APP_TOKEN);
  readonly appOptions = inject(DBX_FIREBASE_APP_OPTIONS_TOKEN);
  readonly config = inject(DbxFirebasePushNotificationsConfig);
  readonly apiLoader = inject(DBX_FIREBASE_MESSAGING_API_LOADER, { optional: true }) ?? defaultDbxFirebaseMessagingApiLoader;

  readonly vapidKey: Maybe<string> = this.config.vapidKey ?? this.appOptions.vapidKey;
  readonly serviceWorkerUrl: string = this.config.serviceWorkerUrl ?? DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_URL;
  readonly serviceWorkerScope: string = this.config.serviceWorkerScope ?? DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE;

  private readonly _registered = new Subject<string>();
  private readonly _unregistered = new Subject<string>();
  private readonly _foregroundMessages = new Subject<DbxFirebasePushPayload>();
  private readonly _workerMessages = new Subject<DbxFirebasePushWorkerMessage>();

  private _api: Maybe<Promise<DbxFirebaseMessagingApi>>;
  private _messaging: Maybe<Promise<Messaging>>;
  private _serviceWorkerRegistration: Maybe<Promise<ServiceWorkerRegistration>>;
  /**
   * The last call that changed the registration, settled or not. Never rejects.
   */
  private _lastChange: Promise<unknown> = Promise.resolve();

  /**
   * Emits the FID each time the SDK reports a registration, including FID rotations the SDK re-registers by itself.
   */
  readonly registered$: Observable<string> = this._registered.asObservable();

  /**
   * Emits the FID each time it is unregistered.
   */
  readonly unregistered$: Observable<string> = this._unregistered.asObservable();

  /**
   * Payloads received by this tab while it is visible.
   */
  readonly foregroundMessages$: Observable<DbxFirebasePushPayload> = this._foregroundMessages.asObservable();

  /**
   * Messages posted by the messaging service worker (background pushes and clicks). Listening does not load the SDK.
   */
  readonly workerMessages$: Observable<DbxFirebasePushWorkerMessage> = this._workerMessages.asObservable();

  private readonly _workerMessageListener = (event: MessageEvent) => {
    if (isDbxFirebasePushWorkerMessage(event.data)) {
      this._workerMessages.next(event.data);
    }
  };

  constructor() {
    this._serviceWorkerContainer()?.addEventListener('message', this._workerMessageListener);
  }

  ngOnDestroy(): void {
    this._serviceWorkerContainer()?.removeEventListener('message', this._workerMessageListener);
    this._registered.complete();
    this._unregistered.complete();
    this._foregroundMessages.complete();
    this._workerMessages.complete();
  }

  /**
   * Loads the messaging API once. A failed load is tried again on the next call.
   *
   * @returns The messaging API.
   */
  api(): Promise<DbxFirebaseMessagingApi> {
    this._api ??= this.apiLoader(this.firebaseApp).catch((e: unknown) => {
      this._api = undefined;
      throw e;
    });

    return this._api;
  }

  /**
   * Whether this browser supports push.
   *
   * @returns False when service workers are missing, otherwise the SDK's own check.
   */
  async isSupported(): Promise<boolean> {
    let supported = false;

    if (this._serviceWorkerContainer() != null) {
      const api = await this._answer(this.api());
      supported = await this._answer(api.isSupported());
    }

    return supported;
  }

  /**
   * The Firebase values the service worker needs, read from the app options.
   *
   * @returns The config, or undefined when any value is missing.
   */
  serviceWorkerConfig(): Maybe<DbxFirebaseMessagingServiceWorkerConfig> {
    const options = this.appOptions;
    const config = { apiKey: options.apiKey, projectId: options.projectId, messagingSenderId: options.messagingSenderId, appId: options.appId };
    return DBX_FIREBASE_MESSAGING_SERVICE_WORKER_CONFIG_KEYS.every((key) => config[key]) ? (config as DbxFirebaseMessagingServiceWorkerConfig) : undefined;
  }

  /**
   * Registers the messaging service worker once.
   *
   * @returns The service worker registration.
   */
  serviceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
    this._serviceWorkerRegistration ??= this._registerServiceWorker().catch((e: unknown) => {
      this._serviceWorkerRegistration = undefined;
      throw e;
    });

    return this._serviceWorkerRegistration;
  }

  /**
   * Checks the server for an updated service worker script. A failed or unanswered check is only logged.
   */
  async updateServiceWorker(): Promise<void> {
    const registration = await this._answer(this.serviceWorkerRegistration());
    await this._answer(registration.update()).catch((e: unknown) => console.warn('DbxFirebaseMessagingService: service worker update failed.', e));
  }

  /**
   * Returns the Messaging instance, created once with its listeners attached.
   *
   * @returns The Messaging instance.
   */
  messaging(): Promise<Messaging> {
    this._messaging ??= this.api()
      .then((api) => {
        const messaging = api.getMessaging(this.firebaseApp);
        api.onRegistered(messaging, (fid) => this._registered.next(fid));
        api.onUnregistered(messaging, (fid) => this._unregistered.next(fid));
        api.onMessage(messaging, (payload) => this._foregroundMessages.next(payload));
        return messaging;
      })
      .catch((e: unknown) => {
        this._messaging = undefined;
        throw e;
      });

    return this._messaging;
  }

  /**
   * Whether this browser has a push subscription for the messaging service worker. Does not register the worker.
   *
   * @returns True when there is a subscription. It may be one the push service no longer accepts.
   */
  async hasPushSubscription(): Promise<boolean> {
    return (await this._pushSubscription()) != null;
  }

  /**
   * Registers this browser with Firebase Cloud Messaging. Keeps the existing push subscription and FID, if any; call {@link reset} first to
   * replace them.
   *
   * The SDK requests permission itself only while it is `default`, so callers request it first from the user's click.
   *
   * @returns The FID the SDK registered.
   */
  async register(): Promise<string> {
    const vapidKey = this.vapidKey;

    if (!vapidKey) {
      throw new DbxFirebasePushError('missing-vapid-key', 'Push notifications are not set up for this app: no vapidKey is configured.');
    }

    const serviceWorkerRegistration = await this._answer(this.serviceWorkerRegistration());
    const [api, messaging] = await this._answer(Promise.all([this.api(), this.messaging()]));

    // the SDK only waits for a worker it registered itself
    await this._answer(
      activeServiceWorker(serviceWorkerRegistration).catch((e: unknown) => {
        this._serviceWorkerRegistration = undefined; // register it again on the next attempt
        throw e;
      })
    );

    // Subscribed here, not inside the SDK: it runs its register() calls one after another, so a subscribe() that never settles in there
    // would block every later one until the page reloads.
    const { pushManager } = serviceWorkerRegistration;

    if (!(await this._answer(pushManager.getSubscription()))) {
      await this._answer(pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKeyForVapidKey(vapidKey) }));
    }

    const subscription = new Subscription();
    let fid: Maybe<string>;

    try {
      await this._change(() => {
        // listens from here on, so the FID of an earlier register() that finished late is not taken for this one's
        subscription.add(this._registered.subscribe((x) => (fid = x)));
        return api.register(messaging, { vapidKey, serviceWorkerRegistration });
      });

      fid ??= await this._answer(firstValueFrom(this._registered)); // the FID may arrive after register() resolves
    } finally {
      subscription.unsubscribe();
    }

    return fid;
  }

  /**
   * Deletes this browser's Firebase Cloud Messaging registration. The FID itself and the browser's push subscription survive.
   */
  async unregister(): Promise<void> {
    const [api, messaging] = await this._answer(Promise.all([this.api(), this.messaging()]));
    await this._change(() => api.unregister(messaging));
  }

  /**
   * Deletes the FCM registration and drops the browser's push subscription. The FID survives.
   *
   * @returns Whether FCM accepted the delete.
   */
  async stop(): Promise<boolean> {
    const unregistered = await this._attempt('unregister', () => this.unregister());
    const subscription = await this._pushSubscription();

    if (subscription) {
      await this._change(() => subscription.unsubscribe());
    }

    return unregistered;
  }

  /**
   * Clears everything a new registration could reuse: the FCM registration, the browser's push subscription and the FID.
   *
   * We cannot tell which of them stopped working, so all three are replaced. FCM or the installations service may refuse its part, since
   * either one alone makes the SDK contact FCM again. When both refuse, the SDK would report the old registration as a new one, so this rejects
   * with `registration-reset-failed`.
   */
  async reset(): Promise<void> {
    // Unsubscribed before the FID is deleted: the SDK registers a changed FID by itself in other open tabs, and must not pair it with the
    // old subscription.
    const unregistered = await this.stop();
    const api = await this._answer(this.api());
    const installationDeleted = await this._attempt('deleting the installation', () => this._change(() => api.deleteInstallation(this.firebaseApp)));

    if (!unregistered && !installationDeleted) {
      throw new DbxFirebasePushError('registration-reset-failed', "This browser's old push registration could not be cleared. Check your connection, then try again.");
    }
  }

  // MARK: Internal
  private _answer<T>(answer: Promise<T>): Promise<T> {
    return dbxFirebasePushAnswerWithin(answer, DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT, () => new DbxFirebasePushError('registration-timeout', "Your browser didn't finish setting up push notifications. Reload the page and try again. If that doesn't help, restart the browser."));
  }

  /**
   * Runs a call that changes the registration once the previous one has finished. A call we gave up on still counts: it may finish late
   * and undo what a newer call set up.
   *
   * @param call - Starts the change.
   * @returns The call's answer.
   */
  private async _change<T>(call: () => Promise<T>): Promise<T> {
    await this._answer(this._lastChange);
    const result = call();
    this._lastChange = result.catch(() => undefined);
    return this._answer(result);
  }

  /**
   * Runs a call that may be refused. No answer at all still rejects, so the operation stops at once.
   *
   * @param name - What the call does, for the warning when it is refused.
   * @param call - Starts the call.
   * @returns Whether the call was accepted.
   */
  private async _attempt(name: string, call: () => Promise<unknown>): Promise<boolean> {
    let accepted = false;

    try {
      await call();
      accepted = true;
    } catch (e) {
      if (e instanceof DbxFirebasePushError && e.code === 'registration-timeout') {
        throw e;
      }

      console.warn(`DbxFirebaseMessagingService: ${name} was refused.`, e);
    }

    return accepted;
  }

  /**
   * The browser's push subscription for our own worker. The scope must match exactly: another worker of the app may hold a subscription that
   * is not ours to drop.
   *
   * @returns The subscription, if there is one.
   */
  private async _pushSubscription(): Promise<Maybe<PushSubscription>> {
    const container = this._serviceWorkerContainer();
    let subscription: Maybe<PushSubscription>;

    if (container != null) {
      const scope = new URL(this.serviceWorkerScope, document.baseURI).href;
      const registrations = await this._answer(container.getRegistrations());
      const registration = registrations.find((x) => x.scope === scope);
      subscription = registration ? await this._answer(registration.pushManager.getSubscription()) : undefined;
    }

    return subscription;
  }

  private async _registerServiceWorker(): Promise<ServiceWorkerRegistration> {
    const container = this._serviceWorkerContainer();

    if (container == null) {
      throw new DbxFirebasePushError('unsupported-browser', 'This browser does not support service workers.');
    }

    const config = this.serviceWorkerConfig();

    if (config == null) {
      throw new DbxFirebasePushError('missing-app-config-values', `Push notifications need the Firebase app options ${DBX_FIREBASE_MESSAGING_SERVICE_WORKER_CONFIG_KEYS.join(', ')}.`);
    }

    const url = this.serviceWorkerUrl;

    try {
      return await container.register(dbxFirebaseMessagingServiceWorkerUrl(url, config), { scope: this.serviceWorkerScope, updateViaCache: 'none' });
    } catch (e) {
      throw new DbxFirebasePushError('failed-service-worker-registration', `The push service worker script was not found at ${url}. ${(e as Maybe<Error>)?.message ?? ''}`.trim());
    }
  }

  private _serviceWorkerContainer(): Maybe<ServiceWorkerContainer> {
    return typeof navigator === 'undefined' ? undefined : navigator.serviceWorker;
  }
}
