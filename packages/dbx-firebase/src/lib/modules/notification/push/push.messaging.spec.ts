import { TestBed } from '@angular/core/testing';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type FirebaseApp, deleteApp, initializeApp } from 'firebase/app';
import { type Functions, getFunctions, httpsCallable } from 'firebase/functions';
import { DBX_FIREBASE_APP_OPTIONS_TOKEN } from '../../../firebase/firebase.options';
import { FIREBASE_APP_TOKEN } from '../../../firebase/firebase.tokens';
import { DbxFirebasePushNotificationsConfig } from './push.config';
import { disableFirebaseFunctionsMessagingToken } from './push.messaging';
import { DbxFirebaseMessagingService } from './push.messaging.service';

const APP_OPTIONS = { apiKey: 'apiKey', projectId: 'projectId', messagingSenderId: 'senderId', appId: 'appId' };

/**
 * Runs against the real `firebase/functions` and `firebase/messaging`, since the workaround depends on how the two are wired together inside
 * the SDK. A failure after a firebase upgrade means callables may replace the FID registration with a legacy token again, which makes FCM answer
 * `UNREGISTERED` for every push device.
 */
describe('disableFirebaseFunctionsMessagingToken()', () => {
  let app: FirebaseApp;
  let functions: Functions;
  let registerWorker: Mock<() => Promise<never>>;
  let fetchMock: Mock<typeof fetch>;

  beforeEach(() => {
    // the SDK's getToken() starts by registering its default worker, so a call to this shows that it ran
    registerWorker = vi.fn(() => Promise.reject(new Error('no default worker')));
    fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ result: 'ok' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    Object.defineProperty(navigator, 'serviceWorker', { value: { register: registerWorker, getRegistrations: () => Promise.resolve([]), addEventListener: vi.fn(), removeEventListener: vi.fn() }, configurable: true });
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('fetch', fetchMock);

    app = initializeApp(APP_OPTIONS, `push-messaging-${crypto.randomUUID()}`);
    functions = getFunctions(app); // created before messaging loads, as in an app

    TestBed.configureTestingModule({
      providers: [{ provide: FIREBASE_APP_TOKEN, useValue: app }, { provide: DBX_FIREBASE_APP_OPTIONS_TOKEN, useValue: APP_OPTIONS }, { provide: DbxFirebasePushNotificationsConfig, useValue: {} }, DbxFirebaseMessagingService]
    });
  });

  afterEach(async () => {
    TestBed.resetTestingModule();
    await deleteApp(app);
    vi.unstubAllGlobals();
    delete (navigator as unknown as Record<string, unknown>)['serviceWorker'];
  });

  async function callFunction(): Promise<Headers> {
    await httpsCallable(functions, 'callModel')({});
    return new Headers(fetchMock.mock.calls[0][1]?.headers);
  }

  it('should stop callables from requesting a legacy messaging token once the service loads messaging', async () => {
    await TestBed.inject(DbxFirebaseMessagingService).api();

    const headers = await callFunction();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(registerWorker).not.toHaveBeenCalled();
    expect(headers.has('Firebase-Instance-ID-Token')).toBe(false);
  });

  it('should be needed: the SDK requests a legacy messaging token for a callable without it', async () => {
    await import('firebase/messaging');
    // a later app gets the components of every loaded SDK module right away
    functions = getFunctions(app);

    await callFunction();

    expect(registerWorker).toHaveBeenCalledTimes(1);
  });

  it('should ignore an app without messaging', () => {
    expect(() => disableFirebaseFunctionsMessagingToken({} as FirebaseApp)).not.toThrow();
  });
});
