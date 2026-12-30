import { Injectable, type OnDestroy, type Signal, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { type BrowserAgentInfo, browserAgentInfoLabel, getCurrentBrowserAgentInfo } from '@dereekb/browser';
import { SimpleStorageAccessorFactory } from '@dereekb/dbx-core';
import { DbxAnalyticsService } from '@dereekb/dbx-analytics';
import {
  type FirebaseAuthUserId,
  type FirestoreModelKey,
  NOTIFICATION_USER_PUSH_DEVICE_NOT_FOUND_ERROR_CODE,
  NotificationDeliveryMethod,
  NotificationFirestoreCollections,
  NotificationFunctions,
  type NotificationPushDeviceId,
  NotificationPushDevicePlatform,
  NotificationPushDeviceTargetKind,
  type NotificationTemplateType,
  type NotificationUser,
  type NotificationUserHealthCheckResult
} from '@dereekb/firebase';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { BehaviorSubject, type Observable, Subscription, distinctUntilChanged, filter, firstValueFrom, fromEvent, map, shareReplay } from 'rxjs';
import { DbxFirebaseAuthService } from '../../../auth/service/firebase.auth.service';
import { DBX_FIREBASE_PUSH_DISABLED_ANALYTICS_EVENT, DBX_FIREBASE_PUSH_ENABLED_ANALYTICS_EVENT, DBX_FIREBASE_PUSH_PERMISSION_DENIED_ANALYTICS_EVENT, type DbxFirebasePushPlacement, dbxFirebasePushAnalyticsEventData } from './push.analytics';
import { DEFAULT_DBX_FIREBASE_PUSH_REFRESH_INTERVAL_HOURS, DbxFirebasePushNotificationsConfig } from './push.config';
import { type DbxFirebasePushDeviceMemory, type DbxFirebasePushDeviceState, type DbxFirebasePushEnableInput, dbxFirebasePushDeviceStateType, dbxFirebasePushErrorMessage, dbxFirebasePushInstallRequired, dbxFirebasePushTestOutcome } from './push.device';
import { DbxFirebaseMessagingService, DbxFirebasePushError, dbxFirebasePushAnswerWithin } from './push.messaging.service';

/**
 * Local storage prefix of the push device memory.
 */
export const DBX_FIREBASE_PUSH_STORAGE_PREFIX = 'dbxpush';

/**
 * Storage key of the {@link DbxFirebasePushDeviceMemory}.
 */
export const DBX_FIREBASE_PUSH_DEVICE_MEMORY_STORAGE_KEY = 'device';

/**
 * Longest label sent for a device, matching the server's limit.
 */
export const DBX_FIREBASE_PUSH_DEVICE_LABEL_MAX_LENGTH = 100;

/**
 * How long turning on push waits for the person to answer the browser's permission prompt.
 */
export const DBX_FIREBASE_PUSH_PERMISSION_TIMEOUT: Milliseconds = 60000;

/**
 * How {@link DbxFirebasePushDeviceService} turns push on.
 */
interface DbxFirebasePushEnableMode {
  /**
   * Whether to replace whatever is left of an earlier registration instead of reusing it.
   */
  readonly startOver: boolean;
  /**
   * Whether to also update the service worker first and check push delivery after.
   */
  readonly reconfigure: boolean;
}

/**
 * Small async key/value store used by the push services.
 */
export interface DbxFirebasePushStorage {
  get<T>(key: string): Promise<Maybe<T>>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * Creates the push storage from a SimpleStorageAccessorFactory, or an in-memory store when none is provided.
 *
 * @param factory - The storage accessor factory, if available.
 * @returns The push storage.
 */
export function dbxFirebasePushStorage(factory: Maybe<SimpleStorageAccessorFactory>): DbxFirebasePushStorage {
  let storage: DbxFirebasePushStorage;

  if (factory) {
    const accessor = factory.createStorageAccessor<unknown>({ prefix: DBX_FIREBASE_PUSH_STORAGE_PREFIX });
    storage = {
      get: <T>(key: string) => firstValueFrom(accessor.get(key)).catch(() => undefined) as Promise<Maybe<T>>,
      set: <T>(key: string, value: T) => firstValueFrom(accessor.set(key, value), { defaultValue: undefined }),
      remove: (key: string) => firstValueFrom(accessor.remove(key), { defaultValue: undefined })
    };
  } else {
    const map = new Map<string, unknown>();
    storage = {
      get: <T>(key: string) => Promise.resolve(map.get(key) as Maybe<T>),
      set: <T>(key: string, value: T) => Promise.resolve(void map.set(key, value)),
      remove: (key: string) => Promise.resolve(void map.delete(key))
    };
  }

  return storage;
}

/**
 * Whether this browser has the APIs push needs, without loading the SDK.
 *
 * @returns True when service workers, the Push API and the Notification API exist.
 */
export function dbxFirebasePushBrowserSupportsPush(): boolean {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/**
 * The current notification permission, or `denied` when the Notification API is missing.
 *
 * @returns The permission.
 */
export function dbxFirebasePushCurrentPermission(): NotificationPermission {
  return typeof Notification === 'undefined' ? 'denied' : Notification.permission;
}

/**
 * Whether the NotificationUser has push turned off account-wide (PUSH in `gc.dm`).
 *
 * @param notificationUser - The NotificationUser.
 * @returns True when push is off account-wide.
 */
export function dbxFirebaseNotificationUserPushDisabledGlobally(notificationUser: Pick<NotificationUser, 'gc'>): boolean {
  return notificationUser.gc?.dm?.includes(NotificationDeliveryMethod.PUSH) ?? false;
}

/**
 * Registers the current browser as a push device for the signed-in user, and keeps that registration in sync.
 *
 * Handles enabling from a click, the silent refresh on load, FID rotation, logout, user switches and permission changes. Provided only when the app configures push.
 */
@Injectable()
export class DbxFirebasePushDeviceService implements OnDestroy {
  readonly messagingService = inject(DbxFirebaseMessagingService);
  readonly config = inject(DbxFirebasePushNotificationsConfig);
  readonly authService = inject(DbxFirebaseAuthService);
  readonly notificationFunctions = inject(NotificationFunctions);
  readonly notificationFirestoreCollections = inject(NotificationFirestoreCollections);
  readonly analyticsService = inject(DbxAnalyticsService, { optional: true });
  readonly storage: DbxFirebasePushStorage = dbxFirebasePushStorage(inject(SimpleStorageAccessorFactory, { optional: true }));

  readonly agentInfo: BrowserAgentInfo = getCurrentBrowserAgentInfo();
  readonly label: string = (this.config.deviceLabel ?? browserAgentInfoLabel)(this.agentInfo).slice(0, DBX_FIREBASE_PUSH_DEVICE_LABEL_MAX_LENGTH);
  readonly refreshInterval = (this.config.refreshIntervalHours ?? DEFAULT_DBX_FIREBASE_PUSH_REFRESH_INTERVAL_HOURS) * 60 * 60 * 1000;

  private _supported: Maybe<boolean> = dbxFirebasePushBrowserSupportsPush() ? undefined : false;
  private _uid: Maybe<FirebaseAuthUserId>;
  private _memory: Maybe<DbxFirebasePushDeviceMemory>;
  private _working = 0;
  private _error: Maybe<string>;
  private _explicitRegister = false;
  /**
   * The last FID the SDK reported.
   */
  private _latestFid: Maybe<string>;
  private _initialized = false;
  private _queue: Promise<unknown> = Promise.resolve();
  private _removeLogOutHook?: () => void;
  private readonly _subscription = new Subscription();

  private readonly _state = new BehaviorSubject<DbxFirebasePushDeviceState>(this._computeState());

  /**
   * The current browser's push state.
   */
  readonly state$: Observable<DbxFirebasePushDeviceState> = this._state.asObservable();
  readonly stateSignal: Signal<DbxFirebasePushDeviceState> = toSignal(this.state$, { requireSync: true });

  /**
   * This browser's device id while it is registered for the signed-in user.
   */
  readonly currentDeviceId$: Observable<Maybe<NotificationPushDeviceId>> = this.state$.pipe(
    map((x) => (x.type === 'registered' ? x.deviceId : undefined)),
    distinctUntilChanged(),
    shareReplay(1)
  );

  /**
   * Starts watching the signed-in user, FID changes, permission changes and the app becoming visible, and registers the before-logout hook. Called once by the app initializer.
   */
  init(): void {
    if (!this._initialized) {
      this._initialized = true;

      this._subscription.add(
        this.authService.currentUid$.pipe(distinctUntilChanged()).subscribe((uid) => {
          void this._enqueue(() => this._onUid(uid ?? undefined));
        })
      );

      this._subscription.add(
        this.messagingService.registered$.subscribe((fid) => {
          this._latestFid = fid;

          if (!this._explicitRegister) {
            void this._enqueue(() => this._onRotatedFid());
          }
        })
      );

      this._removeLogOutHook = this.authService.registerBeforeLogOutHook((context) => this._enqueue(() => this._beforeLogOut(context.uid)));
      this._watchPermission();
      this._watchVisibility();
    }
  }

  ngOnDestroy(): void {
    this._subscription.unsubscribe();
    this._removeLogOutHook?.();
    this._state.complete();
  }

  /**
   * The current device id, when this browser is registered for the signed-in user.
   *
   * @returns The device id.
   */
  currentDeviceId(): Maybe<NotificationPushDeviceId> {
    const state = this._state.value;
    return state.type === 'registered' ? state.deviceId : undefined;
  }

  /**
   * Requests notification permission. Call it as the first statement of a click handler, before anything is awaited, so Safari keeps the user gesture.
   *
   * @returns The permission the user chose.
   */
  requestPermission(): Promise<NotificationPermission> {
    return typeof Notification === 'undefined' ? Promise.resolve('denied') : Notification.requestPermission();
  }

  /**
   * Turns on push for this browser: asks permission, registers with FCM, then registers the device for the signed-in user.
   *
   * Call from a click. Pass the `permission` promise from {@link requestPermission} when it was already requested synchronously.
   *
   * Unless this browser is already registered, whatever is left of an earlier registration is replaced rather than reused.
   *
   * @param input - Placement, opt-in types and the permission request.
   * @returns The resulting state.
   */
  enable(input: DbxFirebasePushEnableInput & { readonly permission?: Maybe<Promise<NotificationPermission>> } = {}): Promise<DbxFirebasePushDeviceState> {
    // the permission must be requested before anything is awaited
    const permissionPromise = input.permission ?? this.requestPermission();

    return this._enqueue(() => {
      const startOver = this._state.value.type !== 'registered'; // read before _working$() clears the last error
      return this._working$(() => this._enable(input, permissionPromise, { startOver, reconfigure: false }));
    });
  }

  /**
   * Re-registers this browser from scratch: updates the service worker, replaces the push subscription and the FID, registers again and checks
   * push delivery. The device gets a new id. Call from a click.
   *
   * @param input - Placement and opt-in types.
   * @returns The resulting state.
   */
  reconfigure(input: DbxFirebasePushEnableInput & { readonly permission?: Maybe<Promise<NotificationPermission>> } = {}): Promise<DbxFirebasePushDeviceState> {
    const permissionPromise = input.permission ?? this.requestPermission();
    return this._enqueue(() => this._working$(() => this._enable(input, permissionPromise, { startOver: true, reconfigure: true })));
  }

  /**
   * Turns off push for this browser: removes the device, unregisters from FCM and drops the browser's push subscription.
   *
   * @param placement - Where push was turned off, for analytics.
   * @returns The resulting state.
   */
  disable(placement?: Maybe<DbxFirebasePushPlacement>): Promise<DbxFirebasePushDeviceState> {
    return this._enqueue(() =>
      this._working$(async () => {
        const uid = this._uid;
        const memory = this._memory;
        const deviceId = memory?.uid === uid ? memory?.deviceId : undefined;

        if (uid && deviceId) {
          await this._removeDevice(uid, deviceId);
        }

        await this.messagingService.stop().catch((e: unknown) => console.warn('DbxFirebasePushDeviceService: turning off push failed.', e));

        if (memory) {
          // remembered, so the next enable() starts over and replaces the device if its removal failed
          await this._writeMemory({ uid: memory.uid, deviceId: memory.deviceId, registered: false });
        }

        this._sendEvent(DBX_FIREBASE_PUSH_DISABLED_ANALYTICS_EVENT, placement);
      })
    );
  }

  /**
   * Sends a delivery-check test push to this browser. When it finds the device gone, this browser's state changes to `grantedNotRegistered`.
   *
   * Resolves whether or not the test was sent; see {@link dbxFirebasePushTestOutcome}.
   *
   * @returns The health check result.
   */
  async sendTest(): Promise<NotificationUserHealthCheckResult> {
    const uid = this._uid;
    const deviceId = this.currentDeviceId();

    if (!uid || !deviceId) {
      throw new DbxFirebasePushError('unsupported-browser', 'This browser is not registered for push notifications.');
    }

    const result = await this.notificationFunctions.notificationUser.invokeNotificationUser.healthCheck({ key: this.notificationUserKey(uid), sendProbe: true, methods: [NotificationDeliveryMethod.PUSH], probeTargets: [deviceId] });
    await this.applyTestResult(deviceId, result);
    return result;
  }

  /**
   * Updates this browser's state from the result of a test push to one device: when the test found the device gone and it is this browser's,
   * the browser is no longer registered.
   *
   * @param deviceId - The device the test was sent to.
   * @param result - The health check result.
   */
  async applyTestResult(deviceId: NotificationPushDeviceId, result: NotificationUserHealthCheckResult): Promise<void> {
    if (dbxFirebasePushTestOutcome(result).type === 'removed') {
      await this._enqueue(async () => {
        const memory = this._memory;

        // this browser may have registered again while the test was running
        if (memory?.registered && memory.deviceId === deviceId) {
          await this._writeMemory({ ...memory, registered: false });
        }
      });
    }
  }

  /**
   * The label sent for this browser, such as "Chrome on macOS".
   *
   * @returns The label.
   */
  labelForCurrentBrowser(): string {
    return this.label;
  }

  /**
   * Reads a value from the push storage, scoped to the signed-in user.
   *
   * @param key - The key.
   * @returns The stored value.
   */
  readUserValue<T>(key: string): Promise<Maybe<T>> {
    return this._uid ? this.storage.get<T>(`${key}_${this._uid}`) : Promise.resolve(undefined);
  }

  /**
   * Writes a value to the push storage, scoped to the signed-in user.
   *
   * @param key - The key.
   * @param value - The value.
   */
  async writeUserValue<T>(key: string, value: T): Promise<void> {
    if (this._uid) {
      await this.storage.set(`${key}_${this._uid}`, value);
    }
  }

  /**
   * Sends a push analytics event, when the app provides analytics.
   *
   * @param name - The event name.
   * @param placement - Where push was offered.
   */
  sendAnalyticsEvent(name: string, placement?: Maybe<DbxFirebasePushPlacement>): void {
    this._sendEvent(name, placement);
  }

  // MARK: Internal
  private async _enable(input: DbxFirebasePushEnableInput, permissionPromise: Promise<NotificationPermission>, mode: DbxFirebasePushEnableMode): Promise<void> {
    const { startOver, reconfigure } = mode;
    const permission = await dbxFirebasePushAnswerWithin(permissionPromise, DBX_FIREBASE_PUSH_PERMISSION_TIMEOUT, () => new DbxFirebasePushError('permission-timeout', 'Your browser is still waiting for your answer. Allow notifications in its prompt, which may be an icon next to the address bar, then try again.'));
    const uid = this._uid;

    if (permission !== 'granted') {
      if (permission === 'denied') {
        this._sendEvent(DBX_FIREBASE_PUSH_PERMISSION_DENIED_ANALYTICS_EVENT, input.placement);
      }
    } else if (uid) {
      if (!(await this.messagingService.isSupported())) {
        this._supported = false;
        throw new DbxFirebasePushError('unsupported-browser', "This browser doesn't support push notifications.");
      }

      if (reconfigure) {
        await this.messagingService.updateServiceWorker();
      }

      const fid = await this._register(startOver);
      await this.notificationFunctions.notificationUser.createNotificationUser({ uid });

      const previousDeviceId = this._memory?.uid === uid ? this._memory.deviceId : undefined;
      const optInTemplateTypes = input.optInTemplateTypes ?? this.config.optInTemplateTypes;
      await this._registerDevice(uid, fid, previousDeviceId, optInTemplateTypes ?? undefined, this.label);
      this._sendEvent(DBX_FIREBASE_PUSH_ENABLED_ANALYTICS_EVENT, input.placement);

      if (reconfigure) {
        await this.notificationFunctions.notificationUser.invokeNotificationUser.healthCheck({ key: this.notificationUserKey(uid), methods: [NotificationDeliveryMethod.PUSH] }).catch(() => undefined);
      }
    } else {
      throw new DbxFirebasePushError('unsupported-browser', 'Sign in to turn on push notifications.');
    }
  }

  private async _onUid(uid: Maybe<FirebaseAuthUserId>): Promise<void> {
    let memory = await this._readMemory();
    this._uid = uid;
    this._error = undefined;

    if (memory && uid && memory.uid !== uid && memory.registered) {
      // a different user signed in without logOut(); stop the previous user's pushes
      await this._safeUnregister();
      memory = { ...memory, registered: false, restoreOnLogin: true };
      await this._writeMemory(memory);
    }

    this._memory = memory;
    this._update();

    if (uid && memory?.uid === uid && this._canSync()) {
      await this._working$(() => this._loadPath(uid, memory), true).catch(() => undefined);
    }
  }

  /**
   * Whether this browser can sync its registration in the background.
   */
  private _canSync(): boolean {
    return Boolean(this.messagingService.vapidKey) && this._supported !== false && !dbxFirebasePushInstallRequired(this.agentInfo);
  }

  /**
   * Starts over when the browser lost its push subscription while the app stayed open. A resumed Home Screen app does not load again, and
   * the server cannot tell: FCM still accepts pushes to a lost subscription.
   */
  private async _onVisible(): Promise<void> {
    const uid = this._uid;
    const memory = this._memory;

    if (uid && memory?.uid === uid && memory.registered && this._canSync() && !(await this.messagingService.hasPushSubscription())) {
      await this._working$(() => this._loadPath(uid, memory), true);
    }
  }

  private async _loadPath(uid: FirebaseAuthUserId, memory: DbxFirebasePushDeviceMemory): Promise<void> {
    const permission = dbxFirebasePushCurrentPermission();

    if (memory.registered) {
      if (permission === 'granted') {
        const notificationUser = await this._readNotificationUser(uid);
        const stillListed = notificationUser?.pd?.some((x) => x.i === memory.deviceId) ?? false;

        if (stillListed) {
          const fid = await this._register();
          await this._syncFid(uid, fid, memory, notificationUser);
        } else {
          // removed elsewhere; keep it removed
          await this._safeUnregister();
          await this._writeMemory({ ...memory, registered: false });
        }
      } else {
        // permission was revoked
        if (memory.deviceId) {
          await this._removeDevice(uid, memory.deviceId);
        }

        await this._writeMemory({ ...memory, registered: false });
      }
    } else if (memory.restoreOnLogin && permission === 'granted') {
      const notificationUser = await this._readNotificationUser(uid);

      if (notificationUser && !dbxFirebaseNotificationUserPushDisabledGlobally(notificationUser)) {
        const fid = await this._register();
        await this._registerDevice(uid, fid, memory.deviceId, undefined, this.label);
      } else {
        await this._writeMemory({ ...memory, restoreOnLogin: false });
      }
    }
  }

  private async _onRotatedFid(): Promise<void> {
    const uid = this._uid;
    const memory = this._memory;
    // read when its turn comes: a register() we gave up on can report an old FID while a retry is already getting a new one
    const fid = this._latestFid;

    if (uid && fid && memory?.uid === uid && memory.registered && memory.fid !== fid) {
      await this._working$(async () => {
        const notificationUser = await this._readNotificationUser(uid);
        await this._syncFid(uid, fid, memory, notificationUser);
      }, true).catch(() => undefined);
    }
  }

  /**
   * Refreshes the device when the FID is unchanged, or silently re-registers it on FID rotation.
   */
  private async _syncFid(uid: FirebaseAuthUserId, fid: string, memory: DbxFirebasePushDeviceMemory, notificationUser: Maybe<NotificationUser>): Promise<void> {
    if (memory.fid === fid) {
      const refreshedAt = memory.refreshedAt ? new Date(memory.refreshedAt).getTime() : 0;

      if (memory.deviceId && Date.now() - refreshedAt >= this.refreshInterval) {
        try {
          await this.notificationFunctions.notificationUser.updateNotificationUser.updatePushDevice({ key: this.notificationUserKey(uid), deviceId: memory.deviceId });
          await this._writeMemory({ ...memory, refreshedAt: new Date().toISOString() });
        } catch (e) {
          if (this._errorCode(e) === NOTIFICATION_USER_PUSH_DEVICE_NOT_FOUND_ERROR_CODE) {
            // removed elsewhere; do not re-register
            await this._writeMemory({ ...memory, registered: false });
          } else {
            console.warn('DbxFirebasePushDeviceService: device refresh failed.', e);
          }
        }
      }
    } else if (notificationUser && !dbxFirebaseNotificationUserPushDisabledGlobally(notificationUser)) {
      // FID rotation; carry the previous device's name over
      const previousLabel = notificationUser.pd?.find((x) => x.i === memory.deviceId)?.n;
      await this._registerDevice(uid, fid, memory.deviceId, undefined, previousLabel ?? this.label);
    } else {
      await this._writeMemory({ ...memory, registered: false });
    }
  }

  private async _beforeLogOut(uid: Maybe<FirebaseAuthUserId>): Promise<void> {
    const memory = this._memory;

    if (uid && memory?.uid === uid && memory.registered) {
      if (memory.deviceId) {
        await this._removeDevice(uid, memory.deviceId);
      }

      await this._safeUnregister();
      await this._writeMemory({ ...memory, registered: false, restoreOnLogin: true });
    }
  }

  private async _registerDevice(uid: FirebaseAuthUserId, fid: string, previousDeviceId: Maybe<NotificationPushDeviceId>, optInTemplateTypes: Maybe<readonly NotificationTemplateType[]>, label: string): Promise<void> {
    const result = await this.notificationFunctions.notificationUser.updateNotificationUser.registerPushDevice({
      key: this.notificationUserKey(uid),
      target: fid,
      kind: NotificationPushDeviceTargetKind.FID,
      platform: NotificationPushDevicePlatform.WEB,
      label,
      origin: typeof window === 'undefined' ? undefined : window.location.origin,
      previousDeviceId,
      optInTemplateTypes: optInTemplateTypes?.length ? [...optInTemplateTypes] : undefined
    });

    await this._writeMemory({ uid, deviceId: result.deviceId, fid, registered: true, refreshedAt: new Date().toISOString(), restoreOnLogin: false });
  }

  /**
   * Registers with FCM, after clearing what is left of an earlier registration when `startOver` is set. A browser that lost its push
   * subscription always starts over: nothing sent to its old registration can arrive.
   *
   * @param startOver - Whether to replace what is left of an earlier registration.
   * @returns The FID the SDK registered.
   */
  private async _register(startOver = false): Promise<string> {
    const hasSubscription = await this.messagingService.hasPushSubscription();
    const anythingLeft = this._memory != null || hasSubscription;

    if (anythingLeft && (startOver || !hasSubscription)) {
      await this.messagingService.reset();
    }

    this._explicitRegister = true;

    try {
      return await this.messagingService.register();
    } finally {
      this._explicitRegister = false;
    }
  }

  private async _removeDevice(uid: FirebaseAuthUserId, deviceId: NotificationPushDeviceId): Promise<void> {
    await this.notificationFunctions.notificationUser.updateNotificationUser.removePushDevice({ key: this.notificationUserKey(uid), deviceId }).catch((e: unknown) => console.warn('DbxFirebasePushDeviceService: device removal failed.', e));
  }

  private async _safeUnregister(): Promise<void> {
    await this.messagingService.unregister().catch((e: unknown) => console.warn('DbxFirebasePushDeviceService: unregister failed.', e));
  }

  private _readNotificationUser(uid: FirebaseAuthUserId): Promise<Maybe<NotificationUser>> {
    return this.notificationFirestoreCollections.notificationUserCollection.documentAccessor().loadDocumentForId(uid).snapshotData();
  }

  /**
   * The NotificationUser key for a user.
   *
   * @param uid - The user id.
   * @returns The NotificationUser key.
   */
  notificationUserKey(uid: FirebaseAuthUserId): FirestoreModelKey {
    return this.notificationFirestoreCollections.notificationUserCollection.documentAccessor().loadDocumentForId(uid).key;
  }

  private _errorCode(e: unknown): Maybe<string> {
    return (e as Maybe<{ readonly code?: Maybe<string> }>)?.code;
  }

  private _watchPermission(): void {
    const permissions = typeof navigator === 'undefined' ? undefined : navigator.permissions;

    permissions
      ?.query({ name: 'notifications' as PermissionName })
      .then((status) => {
        status.onchange = () => {
          void this._enqueue(async () => {
            const uid = this._uid;
            const memory = this._memory;

            if (uid && memory?.uid === uid && memory.registered && dbxFirebasePushCurrentPermission() !== 'granted') {
              await this._working$(() => this._loadPath(uid, memory), true).catch(() => undefined);
            } else {
              this._update();
            }
          });
        };
      })
      .catch(() => undefined);
  }

  private _watchVisibility(): void {
    if (typeof document !== 'undefined') {
      this._subscription.add(
        fromEvent(document, 'visibilitychange')
          .pipe(filter(() => document.visibilityState === 'visible'))
          .subscribe(() => void this._enqueue(() => this._onVisible()).catch(() => undefined))
      );
    }
  }

  private _readMemory(): Promise<Maybe<DbxFirebasePushDeviceMemory>> {
    return this.storage.get<DbxFirebasePushDeviceMemory>(DBX_FIREBASE_PUSH_DEVICE_MEMORY_STORAGE_KEY);
  }

  private async _writeMemory(memory: Maybe<DbxFirebasePushDeviceMemory>): Promise<void> {
    this._memory = memory;

    if (memory) {
      await this.storage.set(DBX_FIREBASE_PUSH_DEVICE_MEMORY_STORAGE_KEY, memory);
    } else {
      await this.storage.remove(DBX_FIREBASE_PUSH_DEVICE_MEMORY_STORAGE_KEY);
    }

    this._update();
  }

  private _sendEvent(name: string, placement: Maybe<DbxFirebasePushPlacement>): void {
    this.analyticsService?.sendEventData(name, { ...dbxFirebasePushAnalyticsEventData(placement, this.agentInfo) });
  }

  private _enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this._queue.then(fn, fn);
    this._queue = next.catch(() => undefined);
    return next;
  }

  /**
   * Runs an operation while marking the state as working. A failed explicit operation sets the error state; a failed silent one is only logged.
   */
  private async _working$(fn: () => Promise<void>, silent = false): Promise<DbxFirebasePushDeviceState> {
    this._working += 1;
    this._error = undefined;
    this._update();

    try {
      await fn();
    } catch (e) {
      if (silent) {
        console.warn('DbxFirebasePushDeviceService: a background push sync failed.', e);
      } else {
        this._error = dbxFirebasePushErrorMessage(e);
      }

      throw e;
    } finally {
      this._working -= 1;
      this._update();
    }

    return this._state.value;
  }

  private _update(): void {
    if (!this._state.closed) {
      this._state.next(this._computeState());
    }
  }

  private _computeState(): DbxFirebasePushDeviceState {
    const uid = this._uid;
    const memory = this._memory;
    const permission = dbxFirebasePushCurrentPermission();
    const hasVapidKey = Boolean(this.messagingService.vapidKey);
    const registered = uid != null && memory?.uid === uid && memory.registered;
    const baseType = dbxFirebasePushDeviceStateType({ hasVapidKey, supported: this._supported, installRequired: dbxFirebasePushInstallRequired(this.agentInfo), permission, registered });
    // a failure never hides a state the user cannot act on (no key, unsupported browser, Home Screen install needed)
    const type = this._error && baseType !== 'disabled' && baseType !== 'unsupported' && baseType !== 'installRequired' ? 'error' : baseType;

    return {
      type,
      reason: hasVapidKey ? undefined : 'missingVapidKey',
      permission,
      uid,
      deviceId: registered ? memory?.deviceId : undefined,
      label: this.label,
      error: this._error,
      working: this._working > 0
    };
  }
}
