import { TestBed } from '@angular/core/testing';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Messaging } from 'firebase/messaging';
import { type Maybe } from '@dereekb/util';
import { DBX_FIREBASE_APP_OPTIONS_TOKEN } from '../../../firebase/firebase.options';
import { FIREBASE_APP_TOKEN } from '../../../firebase/firebase.tokens';
import { DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE, DbxFirebasePushNotificationsConfig } from './push.config';
import { DBX_FIREBASE_MESSAGING_API_LOADER, type DbxFirebaseMessagingApi } from './push.messaging';
import { DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT, DbxFirebaseMessagingService, dbxFirebasePushAnswerWithin } from './push.messaging.service';

const VAPID_KEY = 'test-vapid-key';
const SCOPE = new URL(DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE, document.baseURI).href;

function never<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/**
 * Settles the promise into its error code, so a rejection under fake timers is never unhandled.
 */
function outcomeOf(promise: Promise<unknown>): Promise<string> {
  return promise.then(
    () => 'ok',
    (e: { readonly code?: string }) => e.code ?? String(e)
  );
}

interface FakePushSubscription {
  readonly endpoint: string;
  unsubscribe(): Promise<boolean>;
}

/**
 * The browser's half: one push subscription per worker registration.
 *
 * - A new subscription gets a new endpoint: https://www.w3.org/TR/push-api/ "The push endpoint of a deactivated push subscription MUST NOT be
 *   reused for a new push subscription."
 * - `subscribe()` needs an active worker: chromium push_manager.cc "Subscription failed - no active Service Worker".
 */
class FakeServiceWorkerRegistration {
  static endpoints = 0;

  active: Maybe<object> = {};
  installing: Maybe<EventTarget & { state: string }> = null;
  waiting = null;
  subscription: Maybe<FakePushSubscription> = null;

  readonly update = vi.fn(() => Promise.resolve());
  readonly unsubscribe = vi.fn(() => {
    this.subscription = null;
    return Promise.resolve(true);
  });

  readonly pushManager = {
    getSubscription: vi.fn(() => Promise.resolve(this.subscription)),
    subscribe: vi.fn((_options: PushSubscriptionOptionsInit): Promise<Maybe<FakePushSubscription>> => {
      let result: Promise<Maybe<FakePushSubscription>>;

      if (this.active) {
        FakeServiceWorkerRegistration.endpoints += 1;
        this.subscription = { endpoint: `endpoint-${FakeServiceWorkerRegistration.endpoints}`, unsubscribe: this.unsubscribe };
        result = Promise.resolve(this.subscription);
      } else {
        result = Promise.reject(new Error('Subscription failed - no active Service Worker'));
      }

      return result;
    })
  };

  constructor(readonly scope: string) {}
}

/**
 * The SDK's half, modelled on `@firebase/messaging` 0.13.4 `dist/esm/index.esm.js` and `@firebase/installations` 0.6.25:
 *
 * - `register()` runs its calls one after another, and does not contact FCM while its record has the current FID and is under 7 days old
 *   (`:1137-1157`). It reports the FID either way.
 * - `unregister()` keeps its record when FCM refuses the delete, and never drops the browser's subscription (`:1753-1768`).
 * - Deleting the installation makes the next FID a new one (installations `:975-999`, `:514-520`).
 */
class FakeFirebaseSdk {
  fids = 1;
  record: Maybe<{ readonly fid: string }>;
  /**
   * What FCM has on file: the endpoint each FID was registered with.
   */
  readonly fcm = new Map<string, string>();
  registeredListener: Maybe<(fid: string) => void>;

  refuseUnregister = false;
  refuseDeleteInstallation = false;
  /**
   * Awaited inside the next register() call, before it contacts FCM.
   */
  registerGate: Maybe<Promise<void>>;

  private _chain: Promise<void> = Promise.resolve();

  readonly register: Mock<DbxFirebaseMessagingApi['register']> = vi.fn((_messaging, options) => {
    const registration = options?.serviceWorkerRegistration as unknown as FakeServiceWorkerRegistration;
    const gate = this.registerGate;
    this.registerGate = undefined;

    this._chain = this._chain
      .catch(() => undefined)
      .then(async () => {
        const fid = this.fid;
        await gate;

        if (this.record?.fid !== fid) {
          this.fcm.set(fid, (registration.subscription as FakePushSubscription).endpoint);
          this.record = { fid };
        }

        this.registeredListener?.(fid);
      });

    return this._chain;
  });

  readonly unregister: Mock<DbxFirebaseMessagingApi['unregister']> = vi.fn(async () => {
    if (this.refuseUnregister) {
      throw Object.assign(new Error('refused'), { code: 'messaging/fid-unregister-failed' });
    }

    this.fcm.delete(this.record?.fid ?? this.fid);
    this.record = undefined;
  });

  readonly deleteInstallation: Mock<DbxFirebaseMessagingApi['deleteInstallation']> = vi.fn(async () => {
    if (this.refuseDeleteInstallation) {
      throw Object.assign(new Error('refused'), { code: 'installations/request-failed' });
    }

    this.fids += 1;
  });

  readonly api: DbxFirebaseMessagingApi = {
    isSupported: () => Promise.resolve(true),
    getMessaging: () => ({}) as Messaging,
    register: this.register,
    unregister: this.unregister,
    deleteInstallation: this.deleteInstallation,
    onRegistered: (_messaging, next) => {
      this.registeredListener = next;
      return () => undefined;
    },
    onUnregistered: () => () => undefined,
    onMessage: () => () => undefined
  };

  get fid(): string {
    return `fid-${this.fids}`;
  }
}

describe('dbxFirebasePushAnswerWithin()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should pass the answer on and clear its timer', async () => {
    expect(await dbxFirebasePushAnswerWithin(Promise.resolve(1), 1000, () => new Error('late'))).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('should pass a rejection on and clear its timer', async () => {
    await expect(dbxFirebasePushAnswerWithin(Promise.reject(new Error('refused')), 1000, () => new Error('late'))).rejects.toThrow('refused');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('should reject with the error when there is no answer in time', async () => {
    const result = dbxFirebasePushAnswerWithin(never(), 1000, () => new Error('late')).catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toBe('late');
  });
});

describe('DbxFirebaseMessagingService', () => {
  let registration: FakeServiceWorkerRegistration;
  let registrations: FakeServiceWorkerRegistration[];
  let register: Mock<() => Promise<FakeServiceWorkerRegistration>>;
  let sdk: FakeFirebaseSdk;
  let apiLoader: Mock<() => Promise<DbxFirebaseMessagingApi>>;
  let service: DbxFirebaseMessagingService;

  function endpoint(): Maybe<string> {
    return registration.subscription?.endpoint;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    registration = new FakeServiceWorkerRegistration(SCOPE);
    registrations = [];
    register = vi.fn(async () => {
      registrations.push(registration);
      return registration;
    });

    Object.defineProperty(navigator, 'serviceWorker', { value: { register, getRegistrations: () => Promise.resolve(registrations), addEventListener: vi.fn(), removeEventListener: vi.fn() }, configurable: true });

    sdk = new FakeFirebaseSdk();
    apiLoader = vi.fn(() => Promise.resolve(sdk.api));

    TestBed.configureTestingModule({
      providers: [
        { provide: FIREBASE_APP_TOKEN, useValue: {} },
        { provide: DBX_FIREBASE_APP_OPTIONS_TOKEN, useValue: { apiKey: 'apiKey', projectId: 'projectId', messagingSenderId: 'senderId', appId: 'appId', vapidKey: VAPID_KEY } },
        { provide: DbxFirebasePushNotificationsConfig, useValue: {} },
        { provide: DBX_FIREBASE_MESSAGING_API_LOADER, useValue: apiLoader },
        DbxFirebaseMessagingService
      ]
    });

    service = TestBed.inject(DbxFirebaseMessagingService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (navigator as unknown as Record<string, unknown>)['serviceWorker'];
  });

  describe('register()', () => {
    it('should subscribe the browser and register the FID with FCM', async () => {
      expect(await service.register()).toBe('fid-1');
      expect(registration.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) });
      expect(sdk.fcm).toEqual(new Map([['fid-1', endpoint()]]));
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should keep an existing subscription', async () => {
      await service.register();
      await service.register();
      expect(registration.pushManager.subscribe).toHaveBeenCalledTimes(1);
    });

    it('should wait for the worker to become active', async () => {
      const worker = Object.assign(new EventTarget(), { state: 'installing' });
      registration.active = null;
      registration.installing = worker;

      const fid = service.register();
      await vi.advanceTimersByTimeAsync(1000);
      expect(registration.pushManager.subscribe).not.toHaveBeenCalled();

      registration.active = worker;
      worker.state = 'activated';
      worker.dispatchEvent(new Event('statechange'));
      expect(await fid).toBe('fid-1');
    });

    it('should reject when the worker fails to install, and register it again on the next attempt', async () => {
      const worker = Object.assign(new EventTarget(), { state: 'installing' });
      registration.active = null;
      registration.installing = worker;

      const outcome = outcomeOf(service.register());
      await vi.advanceTimersByTimeAsync(0);
      worker.state = 'redundant';
      worker.dispatchEvent(new Event('statechange'));
      expect(await outcome).toBe('failed-service-worker-registration');

      registration.active = {};
      expect(await service.register()).toBe('fid-1');
      expect(register).toHaveBeenCalledTimes(2);
    });

    it('should load the SDK again after a failed load', async () => {
      apiLoader.mockRejectedValueOnce(new Error('chunk load failed'));
      await expect(service.register()).rejects.toThrow('chunk load failed');
      expect(await service.register()).toBe('fid-1');
    });

    it('should end when subscribe() never settles, and work on the next attempt', async () => {
      registration.pushManager.subscribe.mockReturnValueOnce(never());

      const outcome = outcomeOf(service.register());
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);
      expect(await outcome).toBe('registration-timeout');
      expect(sdk.register).not.toHaveBeenCalled();

      expect(await service.register()).toBe('fid-1');
    });

    it('should end when the SDK never settles, and wait for that call before the next change', async () => {
      const gate = deferred();
      sdk.registerGate = gate.promise;

      const first = outcomeOf(service.register());
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);
      expect(await first).toBe('registration-timeout');

      // still hung: the next attempt ends the same way, without another SDK call
      const second = outcomeOf(service.register());
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);
      expect(await second).toBe('registration-timeout');
      expect(sdk.register).toHaveBeenCalledTimes(1);

      gate.resolve();
      expect(await service.register()).toBe('fid-1');
    });

    it('should not take the FID of an earlier call that finished late for its own', async () => {
      const gate = deferred();
      sdk.registerGate = gate.promise;

      const first = outcomeOf(service.register());
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);
      expect(await first).toBe('registration-timeout');

      const retry = service.reset().then(() => service.register());
      await vi.advanceTimersByTimeAsync(1000);
      expect(sdk.unregister).not.toHaveBeenCalled();

      gate.resolve();
      expect(await retry).toBe('fid-2');
      expect(sdk.fcm).toEqual(new Map([['fid-2', endpoint()]]));
    });
  });

  describe('reset()', () => {
    it('should make the next registration use a new FID and a new subscription', async () => {
      await service.register();
      const oldEndpoint = endpoint();

      await service.reset();
      expect(endpoint()).toBeUndefined();
      expect(await service.register()).toBe('fid-2');

      expect(endpoint()).not.toBe(oldEndpoint);
      expect(sdk.fcm).toEqual(new Map([['fid-2', endpoint()]]));
    });

    it('should still replace the registration when FCM refuses the delete', async () => {
      await service.register();
      sdk.refuseUnregister = true;

      await service.reset();
      expect(await service.register()).toBe('fid-2');
      expect(sdk.fcm.get('fid-2')).toBe(endpoint());
    });

    it('should still replace the registration when deleting the installation is refused', async () => {
      await service.register();
      const oldEndpoint = endpoint();
      sdk.refuseDeleteInstallation = true;

      await service.reset();
      expect(await service.register()).toBe('fid-1');
      expect(endpoint()).not.toBe(oldEndpoint);
      expect(sdk.fcm).toEqual(new Map([['fid-1', endpoint()]]));
    });

    it('should reject when both are refused', async () => {
      await service.register();
      sdk.refuseUnregister = true;
      sdk.refuseDeleteInstallation = true;
      expect(await outcomeOf(service.reset())).toBe('registration-reset-failed');
    });

    it('should unsubscribe before it deletes the installation', async () => {
      await service.register();
      await service.reset();
      expect(registration.unsubscribe.mock.invocationCallOrder[0]).toBeLessThan(sdk.deleteInstallation.mock.invocationCallOrder[0]);
    });

    it('should end when an unsubscribe never settles, without deleting the installation', async () => {
      await service.register();
      registration.unsubscribe.mockReturnValueOnce(never());

      const outcome = outcomeOf(service.reset());
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);
      expect(await outcome).toBe('registration-timeout');
      expect(sdk.deleteInstallation).not.toHaveBeenCalled();
    });

    it("should never touch another worker's subscription", async () => {
      const other = new FakeServiceWorkerRegistration(new URL('/', document.baseURI).href);
      await other.pushManager.subscribe({ userVisibleOnly: true });
      registrations.push(other);

      expect(await service.hasPushSubscription()).toBe(false);
      await service.register();
      expect(await service.hasPushSubscription()).toBe(true);

      await service.reset();
      expect(await service.hasPushSubscription()).toBe(false);
      expect(other.unsubscribe).not.toHaveBeenCalled();
    });
  });

  describe('stop()', () => {
    it('should unregister and unsubscribe, and keep the FID', async () => {
      await service.register();
      expect(await service.stop()).toBe(true);
      expect(sdk.fcm.size).toBe(0);
      expect(endpoint()).toBeUndefined();
      expect(sdk.deleteInstallation).not.toHaveBeenCalled();
    });

    it('should still unsubscribe when FCM refuses the delete', async () => {
      await service.register();
      sdk.refuseUnregister = true;
      expect(await service.stop()).toBe(false);
      expect(endpoint()).toBeUndefined();
    });
  });

  describe('updateServiceWorker()', () => {
    it('should only warn when the update never settles', async () => {
      registration.update.mockReturnValueOnce(never());
      const outcome = outcomeOf(service.updateServiceWorker());
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);
      expect(await outcome).toBe('ok');
      expect(console.warn).toHaveBeenCalled();
    });
  });
});
