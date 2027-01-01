import { Injectable, type OnDestroy, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DbxRouterService, DbxUIRouterService } from '@dereekb/dbx-core';
import { NotificationDeliveryMethod, NotificationFunctions, type NotificationItem, type NotificationTemplateType } from '@dereekb/firebase';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { type Observable, Subject, Subscription, filter } from 'rxjs';
import { DEFAULT_DBX_FIREBASE_PUSH_SNACKBAR_DURATION, DbxFirebasePushNotificationsConfig } from './push.config';
import { DbxFirebasePushDeviceService } from './push.device.service';
import { type DbxFirebasePushNotificationHandlerEntry } from './push.handler';
import { DbxFirebaseMessagingService } from './push.messaging.service';
import { type DbxFirebasePushNotification, dbxFirebasePushNotificationFromPayload, notificationItemForDbxFirebasePushNotification } from './push.notification';
import { type DbxFirebasePushNotificationPopup } from './push.popup';
import { DbxFirebasePushNotificationPopupService } from './push.popup.service';
import { type DbxFirebasePushWorkerMessage } from './push.worker';

/**
 * How many received probe ids are kept for {@link DbxFirebasePushNotificationService.receivedProbeIds}.
 */
export const DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_MAX = 20;

/**
 * How long received probe ids are kept for {@link DbxFirebasePushNotificationService.receivedProbeIds}.
 */
export const DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_TTL: Milliseconds = 10 * 60 * 1000;

/**
 * Snackbar text shown when a delivery-check test push arrives in a visible tab.
 */
export const DBX_FIREBASE_PUSH_TEST_RECEIVED_MESSAGE = 'Test notification received';

interface ReceivedProbeId {
  readonly id: string;
  readonly at: number;
}

/**
 * Handles push notifications that reach this browser.
 *
 * Normalizes foreground, background-forwarded and click messages into one {@link DbxFirebasePushNotification} stream, dispatches them to a
 * per-template-type handler registry, shows foreground pushes in a snackbar or dialog, navigates in-app on click and acknowledges
 * delivery-check probes.
 * Provided only when the app configures push.
 */
@Injectable()
export class DbxFirebasePushNotificationService implements OnDestroy {
  readonly messagingService = inject(DbxFirebaseMessagingService);
  readonly deviceService = inject(DbxFirebasePushDeviceService);
  readonly config = inject(DbxFirebasePushNotificationsConfig);
  readonly notificationFunctions = inject(NotificationFunctions);
  readonly popupService = inject(DbxFirebasePushNotificationPopupService);
  readonly snackBar = inject(MatSnackBar);
  readonly dbxRouterService = inject(DbxRouterService, { optional: true });

  private readonly _handlers = new Map<NotificationTemplateType, DbxFirebasePushNotificationHandlerEntry>();
  private _defaultHandler: Maybe<DbxFirebasePushNotificationHandlerEntry>;
  private readonly _notifications = new Subject<DbxFirebasePushNotification>();
  private readonly _subscription = new Subscription();
  private _receivedProbeIds: ReceivedProbeId[] = [];
  private readonly _acknowledgedProbeIds = new Set<string>();
  private _initialized = false;

  /**
   * Every push notification that reaches this browser, from any source.
   */
  readonly notifications$: Observable<DbxFirebasePushNotification> = this._notifications.asObservable();

  /**
   * Push notifications the user clicked.
   */
  readonly clicks$: Observable<DbxFirebasePushNotification> = this.notifications$.pipe(filter((x) => x.source === 'click'));

  constructor() {
    this.config.handlers?.forEach((x) => this.registerHandler(x));
  }

  /**
   * Starts listening to foreground and service worker messages. Called once by the app initializer.
   */
  init(): void {
    if (!this._initialized) {
      this._initialized = true;
      this._subscription.add(this.messagingService.foregroundMessages$.subscribe((payload) => void this.handle(dbxFirebasePushNotificationFromPayload(payload, 'foreground'))));
      this._subscription.add(this.messagingService.workerMessages$.subscribe((message) => void this.handle(this._pushForWorkerMessage(message))));
    }
  }

  ngOnDestroy(): void {
    this._subscription.unsubscribe();
    this._notifications.complete();
  }

  /**
   * Push notifications of the given template types.
   *
   * @param types - The template types.
   * @returns The matching push notifications.
   */
  notificationsForTypes$(types: readonly NotificationTemplateType[]): Observable<DbxFirebasePushNotification> {
    const set = new Set(types);
    return this.notifications$.pipe(filter((x) => x.templateType != null && set.has(x.templateType)));
  }

  /**
   * Registers a handler for its template type.
   *
   * @param entry - The handler.
   * @param override - Whether to replace an existing handler for the type. True by default.
   * @returns True if the handler was registered.
   */
  registerHandler(entry: DbxFirebasePushNotificationHandlerEntry, override = true): boolean {
    const registered = override || !this._handlers.has(entry.notificationTemplateType);

    if (registered) {
      this._handlers.set(entry.notificationTemplateType, entry);
    }

    return registered;
  }

  /**
   * Registers the handler used for types without their own.
   *
   * @param entry - The default handler.
   */
  registerDefaultHandler(entry: DbxFirebasePushNotificationHandlerEntry): void {
    this._defaultHandler = entry;
  }

  /**
   * The handler for a template type, falling back to the default handler.
   *
   * @param type - The template type.
   * @returns The handler, if any.
   */
  handlerForType(type: Maybe<NotificationTemplateType>): Maybe<DbxFirebasePushNotificationHandlerEntry> {
    return (type == null ? undefined : this._handlers.get(type)) ?? this._defaultHandler;
  }

  /**
   * The delivery-check probe ids this browser received recently (the last 20, kept 10 minutes).
   *
   * @param now - The current time.
   * @returns The probe ids.
   */
  receivedProbeIds(now: number = Date.now()): string[] {
    this._receivedProbeIds = this._receivedProbeIds.filter((x) => now - x.at < DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_TTL).slice(-DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_MAX);
    return this._receivedProbeIds.map((x) => x.id);
  }

  /**
   * The NotificationItem rendered for a push: the handler's `toNotificationItem`, or the default mapping.
   *
   * @param push - The push notification.
   * @returns The item.
   */
  itemForPushNotification(push: DbxFirebasePushNotification): NotificationItem {
    const toNotificationItem = this.handlerForType(push.templateType)?.toNotificationItem ?? notificationItemForDbxFirebasePushNotification;
    return toNotificationItem(push);
  }

  /**
   * Shows a push notification in the app.
   *
   * @param push - The push notification.
   * @param popup - The popup to show it in. A snackbar by default.
   */
  showPopup(push: DbxFirebasePushNotification, popup: DbxFirebasePushNotificationPopup = 'snackbar'): void {
    this.popupService.show({ push, item: this.itemForPushNotification(push), open: () => this.openPushNotification(push) }, popup);
  }

  /**
   * Opens a push notification: runs the handler's `onClick`, then navigates to its link unless the handler handled it.
   *
   * @param push - The push notification.
   */
  async openPushNotification(push: DbxFirebasePushNotification): Promise<void> {
    const handled = await this.handlerForType(push.templateType)?.onClick?.(push);

    if (!handled && push.link) {
      await this.navigate(push.link, push);
    }
  }

  /**
   * Navigates to a push notification's link: in-app for a same-origin link, otherwise a full page load.
   *
   * @param link - The link.
   * @param push - The push notification.
   */
  async navigate(link: string, push: DbxFirebasePushNotification): Promise<void> {
    const handled = await this.config.navigate?.(link, push);

    if (!handled) {
      const windowLocation = this._windowLocation();
      const origin = windowLocation.origin;
      const url = new URL(link, origin);

      if (url.origin === origin) {
        const path = `${url.pathname}${url.search}${url.hash}`;
        const router = this.dbxRouterService;

        if (router instanceof DbxUIRouterService) {
          router.uiRouter.urlService.url(path, false);
        } else if (router) {
          await router.go({ ref: path });
        } else {
          windowLocation.assign(url.href);
        }
      } else {
        windowLocation.assign(url.href);
      }
    }
  }

  /**
   * Dispatches a received push: emits it, acknowledges a probe, runs the handler and shows it in the foreground.
   *
   * @param push - The push notification.
   */
  async handle(push: DbxFirebasePushNotification): Promise<void> {
    this._notifications.next(push);

    try {
      if (push.probeId) {
        this._onProbe(push);
      }

      const handler = this.handlerForType(push.templateType);

      if (push.source === 'click') {
        await this.openPushNotification(push);
      } else {
        await handler?.onReceived?.(push);

        if (push.source === 'foreground' && !push.probeId) {
          await this._showForeground(push, handler);
        }
      }
    } catch (e) {
      console.error('DbxFirebasePushNotificationService: a push handler failed.', e);
    }
  }

  private _onProbe(push: DbxFirebasePushNotification): void {
    const probeId = push.probeId as string;
    const uid = this.deviceService.stateSignal().uid;

    if (!this._receivedProbeIds.some((x) => x.id === probeId)) {
      this._receivedProbeIds.push({ id: probeId, at: Date.now() });
    }

    if (uid && !this._acknowledgedProbeIds.has(probeId)) {
      this._acknowledgedProbeIds.add(probeId);
      this.notificationFunctions.notificationUser.invokeNotificationUser
        .healthCheck({ key: this.deviceService.notificationUserKey(uid), verifyPendingProbesOnly: true, methods: [NotificationDeliveryMethod.PUSH], acknowledgedProbeIds: [probeId] })
        .catch((e: unknown) => console.warn('DbxFirebasePushNotificationService: probe acknowledgement failed.', e));
    }

    if (push.source !== 'click' && this._isVisible()) {
      this.snackBar.open(DBX_FIREBASE_PUSH_TEST_RECEIVED_MESSAGE, undefined, { duration: this._snackbarDuration() });
    }
  }

  private async _showForeground(push: DbxFirebasePushNotification, handler: Maybe<DbxFirebasePushNotificationHandlerEntry>): Promise<void> {
    const mode = handler?.foreground ?? this.config.foreground ?? 'snackbar';

    const popup = typeof mode === 'function' ? await mode(push) : mode;

    if (popup && this._isVisible()) {
      this.showPopup(push, popup);
    }
  }

  private _pushForWorkerMessage(message: DbxFirebasePushWorkerMessage): DbxFirebasePushNotification {
    const source = message.type === 'click' ? 'click' : 'background';
    return dbxFirebasePushNotificationFromPayload(message.payload, source, new Date(), message.link);
  }

  private _snackbarDuration(): Milliseconds {
    return this.config.snackbarDuration ?? DEFAULT_DBX_FIREBASE_PUSH_SNACKBAR_DURATION;
  }

  /**
   * The window's location, read through one method so a test can substitute it (jsdom's window.location cannot be redefined).
   *
   * @returns The window's location.
   */
  protected _windowLocation(): Pick<Location, 'origin' | 'assign'> {
    return window.location;
  }

  private _isVisible(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'visible';
  }
}
