import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { Subject } from 'rxjs';
import { DbxRouterService, DbxUIRouterService } from '@dereekb/dbx-core';
import { NotificationDeliveryMethod, NotificationFunctions } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { DbxFirebasePushNotificationDialogComponent } from './component/push.notification.dialog.component';
import { DbxFirebasePushNotificationSnackbarComponent } from './component/push.notification.snackbar.component';
import { DbxFirebasePushNotificationsConfig } from './push.config';
import { DbxFirebasePushDeviceService } from './push.device.service';
import { type DbxFirebasePushNotificationHandlerEntry } from './push.handler';
import { DbxFirebaseMessagingService } from './push.messaging.service';
import { type DbxFirebasePushNotification, DBX_FIREBASE_PUSH_NOTIFICATION_PROBE_ID_DATA_KEY, DBX_FIREBASE_PUSH_NOTIFICATION_TEMPLATE_TYPE_DATA_KEY } from './push.notification';
import { DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_MAX, DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_TTL, DBX_FIREBASE_PUSH_TEST_RECEIVED_MESSAGE, DbxFirebasePushNotificationService } from './push.notification.service';
import { DbxFirebasePushNotificationPopupService } from './push.popup.service';
import { type DbxFirebasePushPayload, type DbxFirebasePushWorkerMessage } from './push.worker';

const UID = 'user1';
const ORIGIN = 'https://app.example.com';
const TYPE = 'guestbook';
const OTHER_TYPE = 'news';

function notificationUserKey(uid: string): string {
  return `notificationUser/${uid}`;
}

function push(input: Partial<DbxFirebasePushNotification> = {}): DbxFirebasePushNotification {
  return { source: 'foreground', receivedAt: new Date(), templateType: TYPE, title: 'Hello', body: 'World', data: {}, ...input };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe('DbxFirebasePushNotificationService', () => {
  let foregroundMessages: Subject<DbxFirebasePushPayload>;
  let workerMessages: Subject<DbxFirebasePushWorkerMessage>;
  let deviceUid: ReturnType<typeof signal<Maybe<string>>>;
  let healthCheck: ReturnType<typeof vi.fn>;
  let snackBar: { open: ReturnType<typeof vi.fn>; openFromComponent: ReturnType<typeof vi.fn> };
  let matDialog: { open: ReturnType<typeof vi.fn> };
  let locationAssign: Mock<(url: string | URL) => void>;
  let visibility: DocumentVisibilityState;

  let service: DbxFirebasePushNotificationService;

  function configure(input: { readonly config?: Partial<DbxFirebasePushNotificationsConfig>; readonly router?: Maybe<object> } = {}): DbxFirebasePushNotificationService {
    TestBed.configureTestingModule({
      providers: [
        { provide: DbxFirebaseMessagingService, useValue: { foregroundMessages$: foregroundMessages, workerMessages$: workerMessages } },
        { provide: DbxFirebasePushDeviceService, useValue: { stateSignal: () => ({ uid: deviceUid() }), notificationUserKey } },
        { provide: DbxFirebasePushNotificationsConfig, useValue: input.config ?? {} },
        { provide: NotificationFunctions, useValue: { notificationUser: { invokeNotificationUser: { healthCheck } } } },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: MatDialog, useValue: matDialog },
        ...(input.router ? [{ provide: DbxRouterService, useValue: input.router }] : []),
        DbxFirebasePushNotificationPopupService,
        DbxFirebasePushNotificationService
      ]
    });

    service = TestBed.inject(DbxFirebasePushNotificationService);
    service.init();
    return service;
  }

  function uiRouterService() {
    const url = vi.fn();
    // the injector calls ngOnDestroy on reset; the prototype's would complete subjects this stub never created
    const router = Object.assign(Object.create(DbxUIRouterService.prototype) as object, { uiRouter: { urlService: { url } }, ngOnDestroy: () => undefined });
    return { router, url };
  }

  beforeEach(() => {
    foregroundMessages = new Subject();
    workerMessages = new Subject();
    deviceUid = signal<Maybe<string>>(UID);
    healthCheck = vi.fn(() => Promise.resolve({}));
    snackBar = { open: vi.fn(), openFromComponent: vi.fn() };
    matDialog = { open: vi.fn(() => ({ afterClosed: () => new Subject<void>() })) };
    locationAssign = vi.fn<(url: string | URL) => void>();
    visibility = 'visible';

    // jsdom's window.location cannot be redefined, so the service reads it through _windowLocation()
    vi.spyOn(DbxFirebasePushNotificationService.prototype as unknown as { _windowLocation: () => Pick<Location, 'origin' | 'assign'> }, '_windowLocation').mockReturnValue({ origin: ORIGIN, assign: locationAssign });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    delete (document as unknown as Record<string, unknown>)['visibilityState'];
  });

  describe('handler registry', () => {
    const typeHandler: DbxFirebasePushNotificationHandlerEntry = { notificationTemplateType: TYPE };
    const defaultHandler: DbxFirebasePushNotificationHandlerEntry = { notificationTemplateType: '' };

    it('should prefer the type entry over the default entry', () => {
      configure();
      service.registerDefaultHandler(defaultHandler);
      service.registerHandler(typeHandler);

      expect(service.handlerForType(TYPE)).toBe(typeHandler);
      expect(service.handlerForType(OTHER_TYPE)).toBe(defaultHandler);
      expect(service.handlerForType(undefined)).toBe(defaultHandler);
    });

    it('should not replace an existing entry with override false', () => {
      configure();
      const replacement: DbxFirebasePushNotificationHandlerEntry = { notificationTemplateType: TYPE };

      expect(service.registerHandler(typeHandler)).toBe(true);
      expect(service.registerHandler(replacement, false)).toBe(false);
      expect(service.handlerForType(TYPE)).toBe(typeHandler);
      expect(service.registerHandler(replacement)).toBe(true);
      expect(service.handlerForType(TYPE)).toBe(replacement);
    });

    it('should register the config handlers', () => {
      configure({ config: { handlers: [typeHandler] } });
      expect(service.handlerForType(TYPE)).toBe(typeHandler);
    });

    it("should build the item with the handler's toNotificationItem", () => {
      configure();
      service.registerHandler({ notificationTemplateType: TYPE, toNotificationItem: (x) => ({ id: 'custom', cat: new Date(), t: x.templateType ?? '', s: 'Custom' }) });
      expect(service.itemForPushNotification(push()).s).toBe('Custom');
      expect(service.itemForPushNotification(push({ templateType: OTHER_TYPE, notificationId: 'n1' })).id).toBe('n1');
    });
  });

  describe('foreground', () => {
    it('should emit and show a snackbar in a visible tab', async () => {
      configure();
      const received: DbxFirebasePushNotification[] = [];
      service.notifications$.subscribe((x) => received.push(x));

      foregroundMessages.next({ messageId: 'm1', notification: { title: 'Hi' }, data: { [DBX_FIREBASE_PUSH_NOTIFICATION_TEMPLATE_TYPE_DATA_KEY]: TYPE } });
      await flush();

      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({ source: 'foreground', messageId: 'm1', title: 'Hi', templateType: TYPE });
      expect(snackBar.openFromComponent).toHaveBeenCalledTimes(1);

      const [component, snackbarConfig] = snackBar.openFromComponent.mock.calls[0];
      expect(component).toBe(DbxFirebasePushNotificationSnackbarComponent);
      expect(snackbarConfig.duration).toBe(8000);
      expect(snackbarConfig.data.item).toMatchObject({ id: 'm1', t: TYPE, s: 'Hi' });
    });

    it('should not show a snackbar in a hidden tab', async () => {
      configure();
      visibility = 'hidden';
      await service.handle(push());
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();
    });

    it("should show nothing for a type whose foreground is 'none'", async () => {
      configure({ config: { snackbarDuration: 1000 } });
      service.registerHandler({ notificationTemplateType: TYPE, foreground: 'none' });

      await service.handle(push());
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();

      await service.handle(push({ templateType: OTHER_TYPE }));
      expect(snackBar.openFromComponent).toHaveBeenCalledTimes(1);
      expect(snackBar.openFromComponent.mock.calls[0][1].duration).toBe(1000);
    });

    it("should show nothing when the config's foreground is 'none'", async () => {
      configure({ config: { foreground: 'none' } });
      await service.handle(push());
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();
    });

    it('should call a foreground function instead of the snackbar', async () => {
      const foreground = vi.fn();
      configure();
      service.registerHandler({ notificationTemplateType: TYPE, foreground });

      const item = push();
      await service.handle(item);
      expect(foreground).toHaveBeenCalledWith(item);
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();
    });

    it("should show a dialog for a type whose foreground is 'dialog'", async () => {
      configure();
      service.registerHandler({ notificationTemplateType: TYPE, foreground: 'dialog' });

      await service.handle(push());
      expect(matDialog.open).toHaveBeenCalledTimes(1);
      expect(matDialog.open.mock.calls[0][0]).toBe(DbxFirebasePushNotificationDialogComponent);
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();

      await service.handle(push({ templateType: OTHER_TYPE }));
      expect(matDialog.open).toHaveBeenCalledTimes(1);
      expect(snackBar.openFromComponent).toHaveBeenCalledTimes(1);
    });

    it('should show the popup a foreground function returns, for that push only', async () => {
      configure({ config: { foreground: (x) => (x.data['urgent'] ? 'dialog' : 'snackbar') } });

      await service.handle(push());
      expect(matDialog.open).not.toHaveBeenCalled();
      expect(snackBar.openFromComponent).toHaveBeenCalledTimes(1);

      await service.handle(push({ data: { urgent: '1' } }));
      expect(matDialog.open).toHaveBeenCalledTimes(1);
      expect(snackBar.openFromComponent).toHaveBeenCalledTimes(1);
    });

    it('should not show a dialog in a hidden tab', async () => {
      configure({ config: { foreground: 'dialog' } });
      visibility = 'hidden';
      await service.handle(push());
      expect(matDialog.open).not.toHaveBeenCalled();
    });

    it('should open the push from a popup shown with showPopup()', async () => {
      const onClick = vi.fn(() => true);
      configure();
      service.registerHandler({ notificationTemplateType: TYPE, onClick });

      const item = push();
      service.showPopup(item, 'dialog');
      await matDialog.open.mock.calls[0][1].data.open();
      expect(onClick).toHaveBeenCalledWith(item);
    });

    it('should run onReceived and keep going when a handler throws', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const onReceived = vi.fn(() => {
        throw new Error('handler failed');
      });

      configure();
      service.registerHandler({ notificationTemplateType: TYPE, onReceived });

      await expect(service.handle(push())).resolves.toBeUndefined();
      expect(onReceived).toHaveBeenCalled();
    });
  });

  describe('background', () => {
    it('should run onReceived without a snackbar for a forwarded push', async () => {
      const onReceived = vi.fn();
      configure();
      service.registerHandler({ notificationTemplateType: TYPE, onReceived });

      workerMessages.next({ dbxFirebasePush: 1, type: 'received', payload: { notification: { title: 'Bg' }, data: { [DBX_FIREBASE_PUSH_NOTIFICATION_TEMPLATE_TYPE_DATA_KEY]: TYPE } } });
      await flush();

      expect(onReceived).toHaveBeenCalledWith(expect.objectContaining({ source: 'background', title: 'Bg' }));
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();
    });

    it('should filter notificationsForTypes$', async () => {
      configure();
      const received: DbxFirebasePushNotification[] = [];
      service.notificationsForTypes$([TYPE]).subscribe((x) => received.push(x));

      await service.handle(push({ source: 'background' }));
      await service.handle(push({ source: 'background', templateType: OTHER_TYPE }));
      expect(received.map((x) => x.templateType)).toEqual([TYPE]);
    });
  });

  describe('click', () => {
    it('should skip navigation when onClick handles it', async () => {
      const { router, url } = uiRouterService();
      configure({ router });
      service.registerHandler({ notificationTemplateType: TYPE, onClick: () => true });

      await service.handle(push({ source: 'click', link: `${ORIGIN}/a` }));
      expect(url).not.toHaveBeenCalled();
      expect(locationAssign).not.toHaveBeenCalled();
    });

    it('should navigate in-app through the UIRouter url service', async () => {
      const { router, url } = uiRouterService();
      configure({ router });
      const clicks: DbxFirebasePushNotification[] = [];
      service.clicks$.subscribe((x) => clicks.push(x));

      workerMessages.next({ dbxFirebasePush: 1, type: 'click', payload: { data: {} }, link: `${ORIGIN}/demo/app/notification?x=1#top` });
      await flush();

      expect(clicks).toHaveLength(1);
      expect(url).toHaveBeenCalledWith('/demo/app/notification?x=1#top', false);
      expect(locationAssign).not.toHaveBeenCalled();
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();
    });

    it('should navigate through another DbxRouterService with go()', async () => {
      const go = vi.fn(() => Promise.resolve(true));
      configure({ router: { go } });

      await service.handle(push({ source: 'click', link: '/demo/app' }));
      expect(go).toHaveBeenCalledWith({ ref: '/demo/app' });
    });

    it('should use the window location without a router', async () => {
      configure();
      await service.handle(push({ source: 'click', link: '/demo/app' }));
      expect(locationAssign).toHaveBeenCalledWith(`${ORIGIN}/demo/app`);
    });

    it('should use the window location for a link on another origin', async () => {
      const { router, url } = uiRouterService();
      configure({ router });

      await service.handle(push({ source: 'click', link: 'https://other.example.com/page' }));
      expect(url).not.toHaveBeenCalled();
      expect(locationAssign).toHaveBeenCalledWith('https://other.example.com/page');
    });

    it("should use the config's navigate when it handles the link", async () => {
      const navigate = vi.fn(() => true);
      const { router, url } = uiRouterService();
      configure({ router, config: { navigate } });

      const item = push({ source: 'click', link: `${ORIGIN}/a` });
      await service.handle(item);
      expect(navigate).toHaveBeenCalledWith(`${ORIGIN}/a`, item);
      expect(url).not.toHaveBeenCalled();
    });
  });

  describe('probes', () => {
    function probePush(probeId: string, source: DbxFirebasePushNotification['source'] = 'foreground'): DbxFirebasePushNotification {
      return push({ source, probeId, data: { [DBX_FIREBASE_PUSH_NOTIFICATION_PROBE_ID_DATA_KEY]: probeId } });
    }

    it('should acknowledge a probe once and show the test snackbar instead of the item', async () => {
      configure();

      await service.handle(probePush('p1'));
      await service.handle(probePush('p1', 'background'));

      expect(healthCheck).toHaveBeenCalledTimes(1);
      expect(healthCheck).toHaveBeenCalledWith({ key: notificationUserKey(UID), verifyPendingProbesOnly: true, methods: [NotificationDeliveryMethod.PUSH], acknowledgedProbeIds: ['p1'] });
      expect(snackBar.open).toHaveBeenCalledWith(DBX_FIREBASE_PUSH_TEST_RECEIVED_MESSAGE, undefined, { duration: 8000 });
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();
      expect(service.receivedProbeIds()).toEqual(['p1']);
    });

    it('should swallow acknowledgement errors', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      healthCheck.mockRejectedValue(new Error('offline'));
      configure();

      await expect(service.handle(probePush('p1'))).resolves.toBeUndefined();
      await flush();
      expect(warn).toHaveBeenCalled();
      expect(service.receivedProbeIds()).toEqual(['p1']);
    });

    it('should remember but not acknowledge a probe while signed out', async () => {
      deviceUid.set(undefined);
      configure();

      await service.handle(probePush('p1'));
      expect(healthCheck).not.toHaveBeenCalled();
      expect(service.receivedProbeIds()).toEqual(['p1']);
    });

    it('should not show the test snackbar in a hidden tab', async () => {
      configure();
      visibility = 'hidden';
      await service.handle(probePush('p1'));
      expect(snackBar.open).not.toHaveBeenCalled();
    });

    it('should keep the last 20 probe ids for 10 minutes', async () => {
      configure();

      for (let i = 0; i < DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_MAX + 5; i += 1) {
        await service.handle(probePush(`p${i}`, 'background'));
      }

      const ids = service.receivedProbeIds();
      expect(ids).toHaveLength(DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_MAX);
      expect(ids[0]).toBe('p5');
      expect(ids[ids.length - 1]).toBe(`p${DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_MAX + 4}`);
      expect(service.receivedProbeIds(Date.now() + DBX_FIREBASE_PUSH_RECEIVED_PROBE_IDS_TTL + 1)).toEqual([]);
    });
  });
});
