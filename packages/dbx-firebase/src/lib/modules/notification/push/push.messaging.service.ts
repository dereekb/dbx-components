import { Injectable, type OnDestroy, inject } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import type { Messaging } from 'firebase/messaging';
import { type Observable, Subject, firstValueFrom, timeout } from 'rxjs';
import { DBX_FIREBASE_APP_OPTIONS_TOKEN } from '../../../firebase/firebase.options';
import { FIREBASE_APP_TOKEN } from '../../../firebase/firebase.tokens';
import { DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_SCOPE, DEFAULT_DBX_FIREBASE_MESSAGING_SERVICE_WORKER_URL, DbxFirebasePushNotificationsConfig } from './push.config';
import { DBX_FIREBASE_MESSAGING_API_LOADER, type DbxFirebaseMessagingApi, defaultDbxFirebaseMessagingApiLoader } from './push.messaging';
import { DBX_FIREBASE_MESSAGING_SERVICE_WORKER_CONFIG_KEYS, type DbxFirebaseMessagingServiceWorkerConfig, type DbxFirebasePushPayload, type DbxFirebasePushWorkerMessage, dbxFirebaseMessagingServiceWorkerUrl, isDbxFirebasePushWorkerMessage } from './push.worker';

/**
 * How long {@link DbxFirebaseMessagingService.register} waits for the SDK to report the FID.
 */
export const DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT = 20000;

/**
 * Error codes raised by the push services. SDK errors keep their own `messaging/<code>` codes.
 */
export type DbxFirebasePushErrorCode = 'missing-app-config-values' | 'missing-vapid-key' | 'failed-service-worker-registration' | 'unsupported-browser' | 'registration-timeout';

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
 * The seam between the push services and the Firebase Messaging SDK and the messaging service worker.
 *
 * Lazy-loads `firebase/messaging` through the {@link DBX_FIREBASE_MESSAGING_API_LOADER}, registers the service worker, wraps the FID APIs and
 * forwards the service worker's own protocol messages. Provided only when the app configures push.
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
   * Loads the messaging API once.
   *
   * @returns The messaging API.
   */
  api(): Promise<DbxFirebaseMessagingApi> {
    this._api ??= this.apiLoader();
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
      const api = await this.api();
      supported = await api.isSupported();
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
   * Checks the server for an updated service worker script.
   */
  async updateServiceWorker(): Promise<void> {
    const registration = await this.serviceWorkerRegistration();
    await registration.update().catch((e: unknown) => console.warn('DbxFirebaseMessagingService: service worker update failed.', e));
  }

  /**
   * Returns the Messaging instance, created once with its listeners attached.
   *
   * @returns The Messaging instance.
   */
  messaging(): Promise<Messaging> {
    this._messaging ??= this.api().then((api) => {
      const messaging = api.getMessaging(this.firebaseApp);
      api.onRegistered(messaging, (fid) => this._registered.next(fid));
      api.onUnregistered(messaging, (fid) => this._unregistered.next(fid));
      api.onMessage(messaging, (payload) => this._foregroundMessages.next(payload));
      return messaging;
    });

    return this._messaging;
  }

  /**
   * Registers this browser with Firebase Cloud Messaging.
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

    const serviceWorkerRegistration = await this.serviceWorkerRegistration();
    const api = await this.api();
    const messaging = await this.messaging();

    // subscribe before register() so the FID it reports is not missed
    const fidPromise = firstValueFrom(this._registered.pipe(timeout({ first: DBX_FIREBASE_MESSAGING_REGISTER_TIMEOUT, with: () => Promise.reject(new DbxFirebasePushError('registration-timeout', 'Timed out waiting for the push registration.')) })));
    fidPromise.catch(() => undefined);

    await api.register(messaging, { vapidKey, serviceWorkerRegistration });
    return fidPromise;
  }

  /**
   * Deletes this browser's Firebase Cloud Messaging registration. The FID itself survives.
   */
  async unregister(): Promise<void> {
    const api = await this.api();
    const messaging = await this.messaging();
    await api.unregister(messaging);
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
