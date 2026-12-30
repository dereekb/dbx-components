import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY, of } from 'rxjs';
import { FcmNotificationHealthCheckIssueCode, NotificationDeliveryMethod, NotificationHealthCheckStatus, type NotificationUserHealthCheckResult } from '@dereekb/firebase';
import { errorResult, type LoadingState, successResult } from '@dereekb/rxjs';
import { DbxFirebaseAuthService } from '../../../auth/service/firebase.auth.service';
import { DBX_FIREBASE_PUSH_UNNAMED_DEVICE_LABEL } from '../push/push.device';
import { DbxFirebasePushNotificationService } from '../push/push.notification.service';
import { NotificationUserDocumentStore } from './notificationuser.document.store';
import { DBX_FIREBASE_PUSH_REMOVED_DEVICE_LABEL, dbxFirebaseNotificationHealthCheckPushTargetLabelFunction, dbxFirebaseNotificationHealthCheckVerifyParams, DbxFirebaseNotificationUserHealthCheckStore, dbxFirebaseNotificationUserPushDeliveryTarget } from './notificationuser.healthcheck.store';

describe('DbxFirebaseNotificationUserHealthCheckStore', () => {
  const RESULT: NotificationUserHealthCheckResult = {
    healthCheck: {
      at: new Date(),
      s: NotificationHealthCheckStatus.ERROR,
      is: [],
      m: [{ me: NotificationDeliveryMethod.PUSH, s: NotificationHealthCheckStatus.ERROR, is: [{ c: FcmNotificationHealthCheckIssueCode.DEVICE_UNREGISTERED, s: NotificationHealthCheckStatus.ERROR, m: 'gone' }] }]
    },
    probesDispatched: 1,
    probesResolved: 0
  };

  const applyTestResult = vi.fn(() => Promise.resolve());
  let runState: LoadingState<NotificationUserHealthCheckResult>;
  let store: DbxFirebaseNotificationUserHealthCheckStore;

  beforeEach(() => {
    applyTestResult.mockClear();
    runState = successResult(RESULT);

    TestBed.configureTestingModule({
      providers: [
        { provide: NotificationUserDocumentStore, useValue: { currentExists$: EMPTY, data$: EMPTY, healthCheck: () => of(runState) } },
        { provide: DbxFirebaseAuthService, useValue: { isAdmin$: EMPTY, currentUid$: EMPTY } },
        { provide: DbxFirebasePushNotificationService, useValue: { deviceService: { applyTestResult }, receivedProbeIds: () => [] } },
        DbxFirebaseNotificationUserHealthCheckStore
      ]
    });

    store = TestBed.inject(DbxFirebaseNotificationUserHealthCheckStore);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("should pass a single device's test result to the push device service", () => {
    store.runHealthCheck({ sendProbe: true, methods: [NotificationDeliveryMethod.PUSH], probeTargets: ['device1'] });
    expect(applyTestResult).toHaveBeenCalledTimes(1);
    expect(applyTestResult).toHaveBeenCalledWith('device1', RESULT);
  });

  it('should not pass on a test sent to every device, a run without a test, or a failed run', () => {
    store.runHealthCheck({ sendProbe: true, methods: [NotificationDeliveryMethod.PUSH] });
    store.runHealthCheck({ sendProbe: true, methods: [NotificationDeliveryMethod.PUSH], probeTargets: ['device1', 'device2'] });
    store.runHealthCheck({ methods: [NotificationDeliveryMethod.PUSH], probeTargets: ['device1'] });
    runState = errorResult(new Error('offline'));
    store.runHealthCheck({ sendProbe: true, methods: [NotificationDeliveryMethod.PUSH], probeTargets: ['device1'] });
    expect(applyTestResult).not.toHaveBeenCalled();
  });
});

describe('dbxFirebaseNotificationHealthCheckVerifyParams()', () => {
  it('should include the received probe ids when PUSH is being verified', () => {
    const result = dbxFirebaseNotificationHealthCheckVerifyParams([NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.PUSH], ['a', 'b']);
    expect(result).toEqual({ verifyPendingProbesOnly: true, methods: [NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.PUSH], acknowledgedProbeIds: ['a', 'b'] });
  });

  it('should omit the probe ids when PUSH is not being verified', () => {
    const result = dbxFirebaseNotificationHealthCheckVerifyParams([NotificationDeliveryMethod.EMAIL], ['a']);
    expect(result).toEqual({ verifyPendingProbesOnly: true, methods: [NotificationDeliveryMethod.EMAIL] });
    expect('acknowledgedProbeIds' in result).toBe(false);
  });

  it('should omit the probe ids when none were received', () => {
    expect('acknowledgedProbeIds' in dbxFirebaseNotificationHealthCheckVerifyParams([NotificationDeliveryMethod.PUSH], [])).toBe(false);
    expect('acknowledgedProbeIds' in dbxFirebaseNotificationHealthCheckVerifyParams([NotificationDeliveryMethod.PUSH], undefined)).toBe(false);
  });
});

describe('dbxFirebaseNotificationUserPushDeliveryTarget()', () => {
  it('should join the device ids like the server target', () => {
    expect(dbxFirebaseNotificationUserPushDeliveryTarget({ pd: [{ i: 'a' }, { i: 'b' }] as never })).toBe('a,b');
  });

  it('should return null without devices', () => {
    expect(dbxFirebaseNotificationUserPushDeliveryTarget({ pd: [] })).toBeNull();
    expect(dbxFirebaseNotificationUserPushDeliveryTarget({})).toBeNull();
  });
});

describe('dbxFirebaseNotificationHealthCheckPushTargetLabelFunction()', () => {
  const devices = [
    { i: 'a', n: 'Chrome on macOS' },
    { i: 'b', n: 'Safari on iPhone' },
    { i: 'c', n: undefined }
  ];

  it('should label each device id', () => {
    const fn = dbxFirebaseNotificationHealthCheckPushTargetLabelFunction({ devices });
    expect(fn(NotificationDeliveryMethod.PUSH, 'a,b')).toBe('Chrome on macOS, Safari on iPhone');
  });

  it('should use the unnamed label for a device without a name', () => {
    const fn = dbxFirebaseNotificationHealthCheckPushTargetLabelFunction({ devices });
    expect(fn(NotificationDeliveryMethod.PUSH, 'c')).toBe(DBX_FIREBASE_PUSH_UNNAMED_DEVICE_LABEL);
  });

  it('should mark this browser', () => {
    const fn = dbxFirebaseNotificationHealthCheckPushTargetLabelFunction({ devices, currentDeviceId: 'b' });
    expect(fn(NotificationDeliveryMethod.PUSH, 'a,b')).toBe('Chrome on macOS, Safari on iPhone (this browser)');
  });

  it('should label an id that is no longer registered as a removed device', () => {
    const fn = dbxFirebaseNotificationHealthCheckPushTargetLabelFunction({ devices });
    expect(fn(NotificationDeliveryMethod.PUSH, 'a,z')).toBe(`Chrome on macOS, ${DBX_FIREBASE_PUSH_REMOVED_DEVICE_LABEL}`);
  });

  it('should return undefined for other methods', () => {
    const fn = dbxFirebaseNotificationHealthCheckPushTargetLabelFunction({ devices });
    expect(fn(NotificationDeliveryMethod.EMAIL, 'test@example.com')).toBeUndefined();
    expect(fn(NotificationDeliveryMethod.TEXT, '+15555555555')).toBeUndefined();
  });
});
