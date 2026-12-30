import { TestBed } from '@angular/core/testing';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, throwError } from 'rxjs';
import type { Messaging } from 'firebase/messaging';
import { DbxAnalyticsService } from '@dereekb/dbx-analytics';
import { type SimpleStorageAccessorFactory } from '@dereekb/dbx-core';
import {
  FcmNotificationHealthCheckIssueCode,
  KnownNotificationHealthCheckIssueCode,
  NOTIFICATION_PUSH_NOT_CONFIGURED_ERROR_CODE,
  NOTIFICATION_USER_PUSH_DEVICE_NOT_FOUND_ERROR_CODE,
  NotificationDeliveryMethod,
  NotificationFirestoreCollections,
  NotificationFunctions,
  NotificationHealthCheckStatus,
  NotificationPushDevicePlatform,
  NotificationPushDeviceTargetKind,
  type NotificationUser,
  type NotificationUserHealthCheckResult
} from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { DbxFirebaseAuthService, type DbxFirebaseAuthBeforeLogOutHook } from '../../../auth/service/firebase.auth.service';
import { DBX_FIREBASE_APP_OPTIONS_TOKEN } from '../../../firebase/firebase.options';
import { FIREBASE_APP_TOKEN } from '../../../firebase/firebase.tokens';
import { DBX_FIREBASE_PUSH_DISABLED_ANALYTICS_EVENT, DBX_FIREBASE_PUSH_ENABLED_ANALYTICS_EVENT, DBX_FIREBASE_PUSH_PERMISSION_DENIED_ANALYTICS_EVENT } from './push.analytics';
import { DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE, DbxFirebasePushNotificationsConfig } from './push.config';
import { type DbxFirebasePushDeviceMemory } from './push.device';
import { DBX_FIREBASE_PUSH_DEVICE_MEMORY_STORAGE_KEY, DBX_FIREBASE_PUSH_PERMISSION_TIMEOUT, DBX_FIREBASE_PUSH_STORAGE_PREFIX, DbxFirebasePushDeviceService, dbxFirebasePushStorage } from './push.device.service';
import { DBX_FIREBASE_MESSAGING_API_LOADER, type DbxFirebaseMessagingApi } from './push.messaging';
import { DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT, DbxFirebaseMessagingService } from './push.messaging.service';

const UID = 'user1';
const OTHER_UID = 'user2';
const FID_1 = 'fid-1';
const FID_2 = 'fid-2';
const DEVICE_ID_1 = 'device1';
const DEVICE_ID_2 = 'device2';
const DEVICE_NAME = 'Work Laptop';
const VAPID_KEY = 'test-vapid-key';
const HOUR = 60 * 60 * 1000;

const CHROME_MACOS_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SAFARI_IPHONE_USER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function notificationUserKey(uid: string): string {
  return `notificationUser/${uid}`;
}

function registeredMemory(overrides: Partial<DbxFirebasePushDeviceMemory> = {}): DbxFirebasePushDeviceMemory {
  return { uid: UID, deviceId: DEVICE_ID_1, fid: FID_1, registered: true, refreshedAt: new Date().toISOString(), ...overrides };
}

function listedNotificationUser(overrides: Partial<NotificationUser> = {}): NotificationUser {
  return { pd: [{ i: DEVICE_ID_1, n: DEVICE_NAME }], gc: {}, ...overrides } as unknown as NotificationUser;
}

function testResult(code: string): NotificationUserHealthCheckResult {
  return {
    healthCheck: { at: new Date(), s: NotificationHealthCheckStatus.OK, is: [], m: [{ me: NotificationDeliveryMethod.PUSH, s: NotificationHealthCheckStatus.OK, is: [{ c: code, s: NotificationHealthCheckStatus.OK, m: code }] }] },
    probesDispatched: 1,
    probesResolved: 0
  };
}

/**
 * Lets the service's promise queue and the fake SDK settle.
 */
async function flush(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

// MARK: Browser Stubs
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static requestPermission = vi.fn(() => Promise.resolve(FakeNotification.permission));
}

describe('dbxFirebasePushStorage()', () => {
  it('should fall back to memory storage without a factory', async () => {
    const storage = dbxFirebasePushStorage(undefined);
    expect(await storage.get('a')).toBeUndefined();

    await storage.set('a', { x: 1 });
    expect(await storage.get('a')).toEqual({ x: 1 });

    await storage.remove('a');
    expect(await storage.get('a')).toBeUndefined();
  });

  it('should use the factory with the push prefix', async () => {
    const accessor = { get: vi.fn(() => of({ x: 1 })), set: vi.fn(() => of(undefined)), remove: vi.fn(() => of(undefined)) };
    const factory = { createStorageAccessor: vi.fn(() => accessor) } as unknown as SimpleStorageAccessorFactory;
    const storage = dbxFirebasePushStorage(factory);

    expect(factory.createStorageAccessor).toHaveBeenCalledWith({ prefix: DBX_FIREBASE_PUSH_STORAGE_PREFIX });
    expect(await storage.get('a')).toEqual({ x: 1 });
    await storage.set('a', 2);
    expect(accessor.set).toHaveBeenCalledWith('a', 2);
    await storage.remove('a');
    expect(accessor.remove).toHaveBeenCalledWith('a');
  });

  it('should read a missing or failing value as undefined', async () => {
    const accessor = { get: vi.fn(() => throwError(() => new Error('missing'))), set: vi.fn(() => of(undefined)), remove: vi.fn(() => of(undefined)) };
    const storage = dbxFirebasePushStorage({ createStorageAccessor: () => accessor } as unknown as SimpleStorageAccessorFactory);
    expect(await storage.get('a')).toBeUndefined();
  });
});

describe('DbxFirebasePushDeviceService', () => {
  const definedNavigatorKeys: string[] = [];

  let uid$: BehaviorSubject<Maybe<string>>;
  let logOutHooks: Set<DbxFirebaseAuthBeforeLogOutHook>;
  let authService: { currentUid$: BehaviorSubject<Maybe<string>>; registerBeforeLogOutHook: ReturnType<typeof vi.fn> };

  let nextFid: string;
  let registeredListener: Maybe<(fid: string) => void>;
  let api: { [K in keyof DbxFirebaseMessagingApi]: ReturnType<typeof vi.fn> };

  let pushSubscription: Maybe<{ unsubscribe: ReturnType<typeof vi.fn> }>;
  let unsubscribe: ReturnType<typeof vi.fn>;
  let serviceWorkerRegistration: { scope: string; active: object; update: ReturnType<typeof vi.fn>; pushManager: { getSubscription: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn> } };
  let serviceWorkerContainer: { register: ReturnType<typeof vi.fn>; getRegistrations: ReturnType<typeof vi.fn>; addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn> };
  let permissionStatus: { onchange: Maybe<() => void> };

  let notificationUser: Maybe<NotificationUser>;
  let readNotificationUser: Mock<(uid: string) => Promise<Maybe<NotificationUser>>>;
  let createNotificationUser: ReturnType<typeof vi.fn>;
  let registerPushDevice: ReturnType<typeof vi.fn>;
  let updatePushDevice: ReturnType<typeof vi.fn>;
  let removePushDevice: ReturnType<typeof vi.fn>;
  let healthCheck: ReturnType<typeof vi.fn>;
  let sendEventData: ReturnType<typeof vi.fn>;

  let service: DbxFirebasePushDeviceService;

  function defineNavigatorProperty(key: string, value: unknown) {
    Object.defineProperty(navigator, key, { value, configurable: true });
    definedNavigatorKeys.push(key);
  }

  function configure(input: { readonly vapidKey?: Maybe<string>; readonly config?: Partial<DbxFirebasePushNotificationsConfig> } = {}): DbxFirebasePushDeviceService {
    TestBed.configureTestingModule({
      providers: [
        { provide: FIREBASE_APP_TOKEN, useValue: {} },
        { provide: DBX_FIREBASE_APP_OPTIONS_TOKEN, useValue: { apiKey: 'apiKey', projectId: 'projectId', messagingSenderId: 'senderId', appId: 'appId', vapidKey: 'vapidKey' in input ? input.vapidKey : VAPID_KEY } },
        { provide: DbxFirebasePushNotificationsConfig, useValue: input.config ?? {} },
        { provide: DBX_FIREBASE_MESSAGING_API_LOADER, useValue: () => Promise.resolve(api) },
        { provide: DbxFirebaseAuthService, useValue: authService },
        {
          provide: NotificationFunctions,
          useValue: {
            notificationUser: {
              createNotificationUser,
              updateNotificationUser: { registerPushDevice, updatePushDevice, removePushDevice },
              invokeNotificationUser: { healthCheck }
            }
          }
        },
        {
          provide: NotificationFirestoreCollections,
          useValue: {
            notificationUserCollection: {
              documentAccessor: () => ({ loadDocumentForId: (id: string) => ({ key: notificationUserKey(id), snapshotData: () => readNotificationUser(id) }) })
            }
          }
        },
        { provide: DbxAnalyticsService, useValue: { sendEventData } },
        DbxFirebaseMessagingService,
        DbxFirebasePushDeviceService
      ]
    });

    return TestBed.inject(DbxFirebasePushDeviceService);
  }

  /**
   * Starts the service. With registered memory the browser starts with a push subscription.
   */
  async function start(memory?: Maybe<DbxFirebasePushDeviceMemory>, input?: Parameters<typeof configure>[0]): Promise<DbxFirebasePushDeviceService> {
    service = configure(input);

    if (memory?.registered) {
      pushSubscription = { unsubscribe };
    }

    if (memory) {
      await service.storage.set(DBX_FIREBASE_PUSH_DEVICE_MEMORY_STORAGE_KEY, memory);
    }

    service.init();
    await flush();
    return service;
  }

  function readMemory(): Promise<Maybe<DbxFirebasePushDeviceMemory>> {
    return service.storage.get<DbxFirebasePushDeviceMemory>(DBX_FIREBASE_PUSH_DEVICE_MEMORY_STORAGE_KEY);
  }

  async function logOut(uid: string): Promise<void> {
    await Promise.all([...logOutHooks].map((hook) => hook({ uid })));
    uid$.next(undefined);
    await flush();
  }

  beforeEach(() => {
    FakeNotification.permission = 'granted';
    FakeNotification.requestPermission.mockClear();
    vi.stubGlobal('Notification', FakeNotification);
    vi.stubGlobal('PushManager', class {});

    pushSubscription = null;
    unsubscribe = vi.fn(() => {
      pushSubscription = null;
      return Promise.resolve(true);
    });

    serviceWorkerRegistration = {
      scope: new URL(DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE, document.baseURI).href,
      active: {},
      update: vi.fn(() => Promise.resolve()),
      pushManager: {
        getSubscription: vi.fn(() => Promise.resolve(pushSubscription)),
        subscribe: vi.fn(() => {
          pushSubscription = { unsubscribe };
          return Promise.resolve(pushSubscription);
        })
      }
    };
    serviceWorkerContainer = { register: vi.fn(() => Promise.resolve(serviceWorkerRegistration)), getRegistrations: vi.fn(() => Promise.resolve([serviceWorkerRegistration])), addEventListener: vi.fn(), removeEventListener: vi.fn() };
    permissionStatus = { onchange: undefined };

    defineNavigatorProperty('userAgent', CHROME_MACOS_USER_AGENT);
    defineNavigatorProperty('maxTouchPoints', 0);
    defineNavigatorProperty('serviceWorker', serviceWorkerContainer);
    defineNavigatorProperty('permissions', { query: vi.fn(() => Promise.resolve(permissionStatus)) });

    uid$ = new BehaviorSubject<Maybe<string>>(UID);
    logOutHooks = new Set();
    authService = {
      currentUid$: uid$,
      registerBeforeLogOutHook: vi.fn((hook: DbxFirebaseAuthBeforeLogOutHook) => {
        logOutHooks.add(hook);
        return () => logOutHooks.delete(hook);
      })
    };

    let installations = 1;
    nextFid = FID_1;
    registeredListener = undefined;
    api = {
      isSupported: vi.fn(() => Promise.resolve(true)),
      getMessaging: vi.fn(() => ({}) as Messaging),
      register: vi.fn(() => {
        registeredListener?.(nextFid);
        return Promise.resolve();
      }),
      unregister: vi.fn(() => Promise.resolve()),
      deleteInstallation: vi.fn(() => {
        installations += 1;
        nextFid = `fid-${installations}`;
        return Promise.resolve();
      }),
      onRegistered: vi.fn((_messaging: Messaging, next: (fid: string) => void) => {
        registeredListener = next;
        return () => undefined;
      }),
      onUnregistered: vi.fn(() => () => undefined),
      onMessage: vi.fn(() => () => undefined)
    };

    notificationUser = undefined;
    readNotificationUser = vi.fn((_uid: string) => Promise.resolve(notificationUser));
    createNotificationUser = vi.fn(() => Promise.resolve({}));
    registerPushDevice = vi.fn(() => Promise.resolve({ deviceId: DEVICE_ID_2 }));
    updatePushDevice = vi.fn(() => Promise.resolve({}));
    removePushDevice = vi.fn(() => Promise.resolve({}));
    healthCheck = vi.fn(() => Promise.resolve({}));
    sendEventData = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();

    for (const key of definedNavigatorKeys.splice(0)) {
      delete (navigator as unknown as Record<string, unknown>)[key];
    }
  });

  describe('state', () => {
    it('should be disabled without a vapidKey', async () => {
      await start(undefined, { vapidKey: undefined });
      const state = service.stateSignal();
      expect(state.type).toBe('disabled');
      expect(state.reason).toBe('missingVapidKey');
    });

    it('should be unsupported when the browser lacks the push APIs', async () => {
      vi.unstubAllGlobals();
      vi.stubGlobal('Notification', FakeNotification);
      await start();
      expect(service.stateSignal().type).toBe('unsupported');
    });

    it('should require an install in an iOS Safari tab', async () => {
      defineNavigatorProperty('userAgent', SAFARI_IPHONE_USER_AGENT);
      await start(registeredMemory());
      expect(service.stateSignal().type).toBe('installRequired');
      expect(api.register).not.toHaveBeenCalled();
    });

    it('should be default before permission is asked', async () => {
      FakeNotification.permission = 'default';
      await start();
      expect(service.stateSignal().type).toBe('default');
    });

    it('should be grantedNotRegistered with permission and no registration', async () => {
      await start();
      const state = service.stateSignal();
      expect(state.type).toBe('grantedNotRegistered');
      expect(state.uid).toBe(UID);
      expect(state.label).toBe('Chrome on macOS');
    });

    it('should use the configured device label', async () => {
      await start(undefined, { config: { deviceLabel: (info) => `Custom ${info.os}` } });
      expect(service.labelForCurrentBrowser()).toBe('Custom macos');
    });
  });

  describe('enable()', () => {
    it('should request permission before anything is awaited', async () => {
      await start();
      const promise = service.enable();
      expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
      expect(api.isSupported).not.toHaveBeenCalled();
      await promise;
    });

    it('should register with FCM, create the NotificationUser, then register the device', async () => {
      await start();
      const state = await service.enable({ placement: 'settings', optInTemplateTypes: ['guestbook'] });

      expect(api.register).toHaveBeenCalledWith(expect.anything(), { vapidKey: VAPID_KEY, serviceWorkerRegistration });
      expect(createNotificationUser).toHaveBeenCalledWith({ uid: UID });
      expect(registerPushDevice).toHaveBeenCalledWith({
        key: notificationUserKey(UID),
        target: FID_1,
        kind: NotificationPushDeviceTargetKind.FID,
        platform: NotificationPushDevicePlatform.WEB,
        label: 'Chrome on macOS',
        origin: window.location.origin,
        previousDeviceId: undefined,
        optInTemplateTypes: ['guestbook']
      });

      expect(api.register.mock.invocationCallOrder[0]).toBeLessThan(createNotificationUser.mock.invocationCallOrder[0]);
      expect(createNotificationUser.mock.invocationCallOrder[0]).toBeLessThan(registerPushDevice.mock.invocationCallOrder[0]);

      expect(state.type).toBe('registered');
      expect(state.deviceId).toBe(DEVICE_ID_2);
      expect(service.currentDeviceId()).toBe(DEVICE_ID_2);
      expect(await readMemory()).toMatchObject({ uid: UID, deviceId: DEVICE_ID_2, fid: FID_1, registered: true, restoreOnLogin: false });
      expect(sendEventData).toHaveBeenCalledWith(DBX_FIREBASE_PUSH_ENABLED_ANALYTICS_EVENT, expect.objectContaining({ placement: 'settings' }));
    });

    it('should default the opt-in types to the config', async () => {
      await start(undefined, { config: { optInTemplateTypes: ['news'] } });
      await service.enable();
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ optInTemplateTypes: ['news'] }));
    });

    it('should attach onRegistered before calling register', async () => {
      await start();
      await service.enable();
      expect(api.onRegistered.mock.invocationCallOrder[0]).toBeLessThan(api.register.mock.invocationCallOrder[0]);
    });

    it('should ignore the registered$ emission of its own register', async () => {
      await start();
      await service.enable();
      await flush();
      expect(registerPushDevice).toHaveBeenCalledTimes(1);
      expect(readNotificationUser).not.toHaveBeenCalled();
    });

    it('should stop at denied and send the denied event', async () => {
      FakeNotification.permission = 'default';
      await start();
      FakeNotification.requestPermission.mockImplementationOnce(() => {
        FakeNotification.permission = 'denied';
        return Promise.resolve('denied');
      });

      const state = await service.enable({ placement: 'prompt' });
      expect(state.type).toBe('denied');
      expect(api.register).not.toHaveBeenCalled();
      expect(registerPushDevice).not.toHaveBeenCalled();
      expect(sendEventData).toHaveBeenCalledWith(DBX_FIREBASE_PUSH_PERMISSION_DENIED_ANALYTICS_EVENT, expect.objectContaining({ placement: 'prompt' }));
    });

    it('should become unsupported when the SDK does not support the browser', async () => {
      api.isSupported.mockResolvedValue(false);
      await start();
      await expect(service.enable()).rejects.toMatchObject({ code: 'unsupported-browser' });
      expect(service.stateSignal().type).toBe('unsupported');
      expect(registerPushDevice).not.toHaveBeenCalled();
    });

    it('should report a missing service worker script', async () => {
      serviceWorkerContainer.register.mockRejectedValue(new TypeError("The script has an unsupported MIME type ('text/html')."));
      await start();
      await expect(service.enable()).rejects.toMatchObject({ code: 'failed-service-worker-registration' });

      const state = service.stateSignal();
      expect(state.type).toBe('error');
      expect(state.error).toContain('not found at /dbx-firebase-messaging-sw.js');
    });

    it('should report push not configured on the server', async () => {
      registerPushDevice.mockRejectedValue({ code: NOTIFICATION_PUSH_NOT_CONFIGURED_ERROR_CODE, message: 'not configured' });
      await start();
      await expect(service.enable()).rejects.toBeDefined();

      const state = service.stateSignal();
      expect(state.type).toBe('error');
      expect(state.error).toBe("Push notifications aren't set up on the server.");
      expect(state.working).toBe(false);
    });

    it('should reject when signed out', async () => {
      uid$.next(undefined);
      await start();
      await expect(service.enable()).rejects.toBeDefined();
      expect(api.register).not.toHaveBeenCalled();
    });
  });

  describe('enable() after an earlier registration', () => {
    function expectStartedOver() {
      expect(api.unregister).toHaveBeenCalled();
      expect(unsubscribe).toHaveBeenCalled();
      expect(api.deleteInstallation).toHaveBeenCalled();
      expect(serviceWorkerRegistration.pushManager.subscribe).toHaveBeenCalled();
    }

    it('should not clear anything on a browser that never had push', async () => {
      await start();
      await service.enable();
      expect(api.unregister).not.toHaveBeenCalled();
      expect(api.deleteInstallation).not.toHaveBeenCalled();
    });

    it('should keep the registration while registered', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      const state = await service.enable({ optInTemplateTypes: ['news'] });

      expect(state.type).toBe('registered');
      expect(unsubscribe).not.toHaveBeenCalled();
      expect(api.deleteInstallation).not.toHaveBeenCalled();
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: FID_1, optInTemplateTypes: ['news'] }));
    });

    it('should start over after the server removed the device', async () => {
      notificationUser = listedNotificationUser({ pd: [] });
      await start(registeredMemory());
      expect(service.stateSignal().type).toBe('grantedNotRegistered');
      expect(unsubscribe).not.toHaveBeenCalled();

      await service.enable();
      expectStartedOver();
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: FID_2, previousDeviceId: DEVICE_ID_1 }));
    });

    it('should start over after disable()', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      await service.disable();
      expect(api.deleteInstallation).not.toHaveBeenCalled();

      await service.enable();
      expectStartedOver();
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: FID_2, previousDeviceId: DEVICE_ID_1 }));
    });

    it('should start over after a failed attempt', async () => {
      await start();
      registerPushDevice.mockRejectedValueOnce(new Error('failed'));
      await expect(service.enable()).rejects.toBeDefined();
      expect(service.stateSignal().type).toBe('error');

      const state = await service.enable();
      expect(state.type).toBe('registered');
      expectStartedOver();
      expect(registerPushDevice).toHaveBeenLastCalledWith(expect.objectContaining({ target: FID_2 }));
    });

    it('should start over with a leftover subscription and no memory', async () => {
      pushSubscription = { unsubscribe };
      await start();
      await service.enable();
      expectStartedOver();
    });

    it('should report a registration that could not be cleared', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      api.register.mockClear();
      api.unregister.mockRejectedValue(new Error('refused'));
      api.deleteInstallation.mockRejectedValue(new Error('refused'));

      await expect(service.reconfigure()).rejects.toMatchObject({ code: 'registration-reset-failed' });
      expect(service.stateSignal()).toMatchObject({ type: 'error', error: expect.stringContaining('could not be cleared'), working: false });
      expect(api.register).not.toHaveBeenCalled();
    });
  });

  describe('time limits', () => {
    it('should end in an error when the SDK never settles, and still run the next operation', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await start();
      vi.useFakeTimers();
      api.register.mockReturnValueOnce(new Promise(() => undefined));

      const enabled = service.enable().catch((e: { readonly code: string }) => e);
      const disabled = service.disable();
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);

      // read from the error, not the state: the queued disable() has started by now, and that clears the state's error
      expect(await enabled).toMatchObject({ code: 'registration-timeout', message: expect.stringContaining("didn't finish setting up push notifications") });

      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);
      await disabled;
      expect(service.stateSignal()).toMatchObject({ type: 'grantedNotRegistered', working: false });
    });

    it('should end in an error when the permission prompt is not answered', async () => {
      FakeNotification.permission = 'default';
      await start();
      vi.useFakeTimers();
      FakeNotification.requestPermission.mockReturnValueOnce(new Promise(() => undefined));

      const enabled = service.enable().catch((e: { readonly code: string }) => e.code);
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_PUSH_PERMISSION_TIMEOUT - 1);
      expect(service.stateSignal().working).toBe(true);

      await vi.advanceTimersByTimeAsync(1);
      expect(await enabled).toBe('permission-timeout');
      expect(service.stateSignal()).toMatchObject({ type: 'error', working: false, error: expect.stringContaining('still waiting for your answer') });
      expect(api.register).not.toHaveBeenCalled();
    });

    it('should not replace a newer device with an FID that is reported late', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      vi.useFakeTimers();

      const gate = deferred();
      api.register.mockImplementationOnce(async () => {
        await gate.promise;
        registeredListener?.('late-fid');
      });

      const first = service.reconfigure().catch((e: { readonly code: string }) => e.code);
      await vi.advanceTimersByTimeAsync(DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT);
      expect(await first).toBe('registration-timeout');

      const retry = service.enable();
      await vi.advanceTimersByTimeAsync(1000);
      gate.resolve();
      expect((await retry).type).toBe('registered');
      await vi.advanceTimersByTimeAsync(1000);

      expect(registerPushDevice).toHaveBeenCalledTimes(1);
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: nextFid }));
      expect((await readMemory())?.fid).toBe(nextFid);
    });
  });

  describe('reconfigure()', () => {
    it('should update the worker, start over, register the new FID and run a push health check', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      api.register.mockClear();

      const state = await service.reconfigure();

      expect(serviceWorkerRegistration.update).toHaveBeenCalled();
      expect(api.unregister).toHaveBeenCalled();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
      expect(serviceWorkerRegistration.pushManager.subscribe).toHaveBeenCalledTimes(1);
      expect(api.deleteInstallation.mock.invocationCallOrder[0]).toBeLessThan(api.register.mock.invocationCallOrder[0]);
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: FID_2, previousDeviceId: DEVICE_ID_1 }));
      expect(healthCheck).toHaveBeenCalledWith({ key: notificationUserKey(UID), methods: [NotificationDeliveryMethod.PUSH] });
      expect(state.type).toBe('registered');
    });
  });

  describe('disable()', () => {
    it('should remove the device, unregister, unsubscribe and remember the browser had push', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());

      const state = await service.disable('settings');

      expect(removePushDevice).toHaveBeenCalledWith({ key: notificationUserKey(UID), deviceId: DEVICE_ID_1 });
      expect(api.unregister).toHaveBeenCalled();
      expect(unsubscribe).toHaveBeenCalled();
      expect(await readMemory()).toEqual({ uid: UID, deviceId: DEVICE_ID_1, registered: false });
      expect(state.type).toBe('grantedNotRegistered');
      expect(sendEventData).toHaveBeenCalledWith(DBX_FIREBASE_PUSH_DISABLED_ANALYTICS_EVENT, expect.objectContaining({ placement: 'settings' }));
    });

    it('should still turn off when the removal and unregister fail', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      removePushDevice.mockRejectedValue(new Error('offline'));
      api.unregister.mockRejectedValue(new Error('offline'));

      const state = await service.disable();
      expect(unsubscribe).toHaveBeenCalled();
      expect((await readMemory())?.registered).toBe(false);
      expect(state.type).toBe('grantedNotRegistered');
    });

    it('should not store anything for a browser that never had push', async () => {
      await start();
      await service.disable();
      expect(await readMemory()).toBeUndefined();
    });
  });

  describe('sendTest()', () => {
    it('should send a push probe to this device', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      await service.sendTest();
      expect(healthCheck).toHaveBeenCalledWith({ key: notificationUserKey(UID), sendProbe: true, methods: [NotificationDeliveryMethod.PUSH], probeTargets: [DEVICE_ID_1] });
    });

    it('should stay registered when the test was sent', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      const result = testResult(KnownNotificationHealthCheckIssueCode.PROBE_PENDING);
      healthCheck.mockResolvedValue(result);

      expect(await service.sendTest()).toBe(result);
      expect(service.stateSignal().type).toBe('registered');
    });

    it('should no longer be registered when the test found the device gone', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      const result = testResult(FcmNotificationHealthCheckIssueCode.DEVICE_UNREGISTERED);
      healthCheck.mockResolvedValue(result);

      expect(await service.sendTest()).toBe(result);
      expect(service.stateSignal().type).toBe('grantedNotRegistered');
      expect(await readMemory()).toMatchObject({ deviceId: DEVICE_ID_1, registered: false });
    });

    it('should ignore a test of another device', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      await service.applyTestResult(DEVICE_ID_2, testResult(FcmNotificationHealthCheckIssueCode.DEVICE_UNREGISTERED));
      expect(service.stateSignal().type).toBe('registered');
    });

    it('should reject when this browser is not registered', async () => {
      await start();
      await expect(service.sendTest()).rejects.toBeDefined();
      expect(healthCheck).not.toHaveBeenCalled();
    });
  });

  describe('load', () => {
    it('should refresh a registration older than the refresh interval', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory({ refreshedAt: new Date(Date.now() - 25 * HOUR).toISOString() }));

      expect(api.register).toHaveBeenCalledTimes(1);
      expect(updatePushDevice).toHaveBeenCalledTimes(1);
      expect(updatePushDevice).toHaveBeenCalledWith({ key: notificationUserKey(UID), deviceId: DEVICE_ID_1 });
      expect(registerPushDevice).not.toHaveBeenCalled();

      const memory = await readMemory();
      expect(Date.now() - new Date(memory?.refreshedAt as string).getTime()).toBeLessThan(HOUR);
      expect(service.stateSignal().type).toBe('registered');
    });

    it('should not refresh a registration within the refresh interval', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory({ refreshedAt: new Date(Date.now() - 2 * HOUR).toISOString() }));

      expect(api.register).toHaveBeenCalledTimes(1);
      expect(updatePushDevice).not.toHaveBeenCalled();
      expect(service.stateSignal().type).toBe('registered');
    });

    it('should silently start over when the browser lost its subscription', async () => {
      notificationUser = listedNotificationUser();
      service = configure();
      await service.storage.set(DBX_FIREBASE_PUSH_DEVICE_MEMORY_STORAGE_KEY, registeredMemory());
      service.init();
      await flush();

      expect(api.deleteInstallation).toHaveBeenCalledTimes(1);
      expect(serviceWorkerRegistration.pushManager.subscribe).toHaveBeenCalledTimes(1);
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: FID_2, previousDeviceId: DEVICE_ID_1, label: DEVICE_NAME }));
      expect(service.stateSignal().type).toBe('registered');
    });

    it('should unregister without registering when the device was removed elsewhere', async () => {
      notificationUser = listedNotificationUser({ pd: [] });
      await start(registeredMemory());

      expect(api.register).not.toHaveBeenCalled();
      expect(api.unregister).toHaveBeenCalled();
      expect(registerPushDevice).not.toHaveBeenCalled();
      expect((await readMemory())?.registered).toBe(false);
      expect(service.stateSignal().type).toBe('grantedNotRegistered');
    });

    it('should not re-register when the refresh finds the device gone', async () => {
      notificationUser = listedNotificationUser();
      updatePushDevice.mockRejectedValue({ code: NOTIFICATION_USER_PUSH_DEVICE_NOT_FOUND_ERROR_CODE });
      await start(registeredMemory({ refreshedAt: undefined }));

      expect(updatePushDevice).toHaveBeenCalledTimes(1);
      expect(registerPushDevice).not.toHaveBeenCalled();
      expect((await readMemory())?.registered).toBe(false);
      expect(service.stateSignal().type).toBe('grantedNotRegistered');
    });

    it('should remove the device when permission was revoked', async () => {
      FakeNotification.permission = 'denied';
      notificationUser = listedNotificationUser();
      await start(registeredMemory());

      expect(removePushDevice).toHaveBeenCalledWith({ key: notificationUserKey(UID), deviceId: DEVICE_ID_1 });
      expect(api.register).not.toHaveBeenCalled();
      expect((await readMemory())?.registered).toBe(false);
      expect(service.stateSignal().type).toBe('denied');
    });

    it('should not load anything for another user', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory({ registered: false, uid: OTHER_UID }));
      expect(readNotificationUser).not.toHaveBeenCalled();
      expect(api.register).not.toHaveBeenCalled();
    });

    it('should fail silently when the background sync fails', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      readNotificationUser.mockRejectedValue(new Error('offline'));
      await start(registeredMemory());

      const state = service.stateSignal();
      expect(state.type).toBe('registered');
      expect(state.error).toBeUndefined();
      expect(state.working).toBe(false);
      expect(warn).toHaveBeenCalled();
    });
  });

  describe('becoming visible', () => {
    let visibilityState: DocumentVisibilityState;

    beforeEach(() => {
      visibilityState = 'visible';
      Object.defineProperty(document, 'visibilityState', { get: () => visibilityState, configurable: true });
    });

    afterEach(() => {
      delete (document as unknown as Record<string, unknown>)['visibilityState'];
    });

    async function becomeVisible(): Promise<void> {
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
    }

    async function startRegistered(): Promise<void> {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      registerPushDevice.mockClear();
      readNotificationUser.mockClear();
    }

    it('should start over when the push subscription was lost', async () => {
      await startRegistered();
      pushSubscription = null;
      await becomeVisible();

      expect(api.deleteInstallation).toHaveBeenCalled();
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: FID_2, previousDeviceId: DEVICE_ID_1 }));
    });

    it('should do nothing while the subscription exists', async () => {
      await startRegistered();
      const working: boolean[] = [];
      const subscription = service.state$.subscribe((x) => working.push(x.working));
      await becomeVisible();
      subscription.unsubscribe();

      expect(registerPushDevice).not.toHaveBeenCalled();
      expect(readNotificationUser).not.toHaveBeenCalled();
      expect(working).not.toContain(true);
    });

    it('should do nothing while hidden', async () => {
      await startRegistered();
      pushSubscription = null;
      visibilityState = 'hidden';
      await becomeVisible();

      expect(readNotificationUser).not.toHaveBeenCalled();
      expect(registerPushDevice).not.toHaveBeenCalled();
    });

    it('should do nothing when this browser is not registered', async () => {
      await start(registeredMemory({ registered: false }));
      await becomeVisible();

      expect(readNotificationUser).not.toHaveBeenCalled();
      expect(registerPushDevice).not.toHaveBeenCalled();
    });

    it('should not register a device that was removed elsewhere', async () => {
      await startRegistered();
      notificationUser = listedNotificationUser({ pd: [] });
      pushSubscription = null;
      await becomeVisible();

      expect(registerPushDevice).not.toHaveBeenCalled();
      expect((await readMemory())?.registered).toBe(false);
    });

    it('should do nothing after the service is destroyed', async () => {
      await startRegistered();
      service.ngOnDestroy();
      pushSubscription = null;
      await becomeVisible();

      expect(readNotificationUser).not.toHaveBeenCalled();
    });
  });

  describe('FID rotation', () => {
    it('should re-register a rotated FID found on load with the previous device and its name', async () => {
      nextFid = FID_2;
      notificationUser = listedNotificationUser();
      await start(registeredMemory());

      expect(registerPushDevice).toHaveBeenCalledTimes(1);
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: FID_2, previousDeviceId: DEVICE_ID_1, label: DEVICE_NAME, optInTemplateTypes: undefined }));
      expect(await readMemory()).toMatchObject({ deviceId: DEVICE_ID_2, fid: FID_2, registered: true });
    });

    it('should re-register a rotation reported through registered$', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      expect(registerPushDevice).not.toHaveBeenCalled();

      registeredListener?.(FID_2);
      await flush();

      expect(registerPushDevice).toHaveBeenCalledTimes(1);
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ target: FID_2, previousDeviceId: DEVICE_ID_1, label: DEVICE_NAME }));
      expect(service.currentDeviceId()).toBe(DEVICE_ID_2);
    });

    it('should not re-register while push is off account-wide', async () => {
      nextFid = FID_2;
      notificationUser = listedNotificationUser({ gc: { dm: [NotificationDeliveryMethod.PUSH] } } as Partial<NotificationUser>);
      await start(registeredMemory());

      expect(registerPushDevice).not.toHaveBeenCalled();
      expect((await readMemory())?.registered).toBe(false);
    });
  });

  describe('log out hook', () => {
    it('should register a before-logout hook on init', async () => {
      await start();
      expect(authService.registerBeforeLogOutHook).toHaveBeenCalledTimes(1);
      expect(logOutHooks.size).toBe(1);
    });

    it('should remove the device on log out and restore it silently when the same user logs in', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());

      await logOut(UID);

      expect(removePushDevice).toHaveBeenCalledWith({ key: notificationUserKey(UID), deviceId: DEVICE_ID_1 });
      expect(api.unregister).toHaveBeenCalled();
      expect(await readMemory()).toMatchObject({ uid: UID, registered: false, restoreOnLogin: true });

      uid$.next(UID);
      await flush();

      expect(registerPushDevice).toHaveBeenCalledTimes(1);
      expect(registerPushDevice).toHaveBeenCalledWith(expect.objectContaining({ previousDeviceId: DEVICE_ID_1, optInTemplateTypes: undefined }));
      // the browser subscription survives a log out, so nothing starts over
      expect(unsubscribe).not.toHaveBeenCalled();
      expect(api.deleteInstallation).not.toHaveBeenCalled();
      expect(await readMemory()).toMatchObject({ uid: UID, deviceId: DEVICE_ID_2, registered: true, restoreOnLogin: false });
      expect(service.stateSignal().type).toBe('registered');
    });

    it('should not restore on login while push is off account-wide', async () => {
      notificationUser = listedNotificationUser({ gc: { dm: [NotificationDeliveryMethod.PUSH] } } as Partial<NotificationUser>);
      await start(registeredMemory({ registered: false, restoreOnLogin: true }));

      expect(api.register).not.toHaveBeenCalled();
      expect(registerPushDevice).not.toHaveBeenCalled();
      expect((await readMemory())?.restoreOnLogin).toBe(false);
    });

    it('should do nothing on log out when this browser is not registered', async () => {
      await start();
      await logOut(UID);
      expect(removePushDevice).not.toHaveBeenCalled();
      expect(api.unregister).not.toHaveBeenCalled();
    });
  });

  describe('user switch', () => {
    it('should unregister when a different user signs in while registered for another', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());

      uid$.next(OTHER_UID);
      await flush();

      expect(api.unregister).toHaveBeenCalled();
      expect(removePushDevice).not.toHaveBeenCalled();
      expect(await readMemory()).toMatchObject({ uid: UID, registered: false, restoreOnLogin: true });

      const state = service.stateSignal();
      expect(state.uid).toBe(OTHER_UID);
      expect(state.type).toBe('grantedNotRegistered');
    });
  });

  describe('permission watch', () => {
    it('should remove the device when permission is revoked while registered', async () => {
      notificationUser = listedNotificationUser();
      await start(registeredMemory());
      expect(permissionStatus.onchange).toBeTypeOf('function');

      FakeNotification.permission = 'denied';
      permissionStatus.onchange?.();
      await flush();

      expect(removePushDevice).toHaveBeenCalledWith({ key: notificationUserKey(UID), deviceId: DEVICE_ID_1 });
      expect(service.stateSignal().type).toBe('denied');
    });
  });

  describe('operation queue', () => {
    it('should run operations one at a time, in order', async () => {
      await start();
      const registration = deferred<{ deviceId: string }>();
      registerPushDevice.mockReturnValueOnce(registration.promise);

      const enablePromise = service.enable();
      await flush();
      expect(registerPushDevice).toHaveBeenCalledTimes(1);
      expect(service.stateSignal().working).toBe(true);

      const disablePromise = service.disable();
      await flush();
      expect(removePushDevice).not.toHaveBeenCalled();

      registration.resolve({ deviceId: DEVICE_ID_2 });
      await enablePromise;
      await disablePromise;

      // disable ran after enable finished, so it removed the device enable registered
      expect(removePushDevice).toHaveBeenCalledWith({ key: notificationUserKey(UID), deviceId: DEVICE_ID_2 });
      expect(service.stateSignal().working).toBe(false);
    });

    it('should keep running operations after one fails', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await start();
      registerPushDevice.mockRejectedValueOnce(new Error('failed'));

      await expect(service.enable()).rejects.toBeDefined();
      const state = await service.enable();
      expect(state.type).toBe('registered');
      expect(state.error).toBeUndefined();
    });
  });
});
