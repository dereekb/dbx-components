import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FcmNotificationHealthCheckIssueCode, KnownNotificationHealthCheckIssueCode, NotificationDeliveryMethod, NotificationHealthCheckStatus, type NotificationUserHealthCheckResult } from '@dereekb/firebase';
import { type DbxFirebasePushDeviceState } from '../push.device';
import { DbxFirebasePushDeviceService } from '../push.device.service';
import { DbxFirebasePushNotificationDeviceStatusComponent } from './push.notification.device.status.component';

const REGISTERED: DbxFirebasePushDeviceState = { type: 'registered', deviceId: 'device1', label: 'Chrome on macOS', working: false };
const NOT_REGISTERED: DbxFirebasePushDeviceState = { type: 'grantedNotRegistered', label: 'Chrome on macOS', working: false };

function healthCheckResult(code: string): NotificationUserHealthCheckResult {
  return {
    healthCheck: { at: new Date(), s: NotificationHealthCheckStatus.OK, is: [], m: [{ me: NotificationDeliveryMethod.PUSH, s: NotificationHealthCheckStatus.OK, is: [{ c: code, s: NotificationHealthCheckStatus.OK, m: code }] }] },
    probesDispatched: 1,
    probesResolved: 0
  };
}

describe('DbxFirebasePushNotificationDeviceStatusComponent', () => {
  const stateSignal = signal<DbxFirebasePushDeviceState>(REGISTERED);
  const sendTest = vi.fn<() => Promise<NotificationUserHealthCheckResult>>();
  let fixture: ComponentFixture<DbxFirebasePushNotificationDeviceStatusComponent>;

  function text(): string {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  async function runTest(): Promise<void> {
    fixture.componentInstance.sendTest();
    await vi.waitFor(() => expect(fixture.componentInstance.testWorkingSignal()).toBe(false));
  }

  beforeEach(() => {
    stateSignal.set(REGISTERED);
    sendTest.mockReset();
    TestBed.configureTestingModule({
      imports: [DbxFirebasePushNotificationDeviceStatusComponent],
      providers: [{ provide: DbxFirebasePushDeviceService, useValue: { stateSignal, sendTest } }]
    });
    fixture = TestBed.createComponent(DbxFirebasePushNotificationDeviceStatusComponent);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should say the test was sent', async () => {
    sendTest.mockResolvedValue(healthCheckResult(KnownNotificationHealthCheckIssueCode.PROBE_PENDING));
    await runTest();
    expect(text()).toContain('Test sent.');
  });

  it('should show why a test was not sent', async () => {
    sendTest.mockRejectedValue(new Error('Try again in 4 minutes.'));
    await runTest();
    expect(text()).toContain('Try again in 4 minutes.');
  });

  it('should keep the message when the test found the device gone, and clear it once push is on again', async () => {
    sendTest.mockImplementation(async () => {
      stateSignal.set(NOT_REGISTERED); // the service updates the state before it returns the result
      return healthCheckResult(FcmNotificationHealthCheckIssueCode.DEVICE_UNREGISTERED);
    });

    await runTest();
    expect(text()).toContain('no longer registered');
    expect(text()).toContain('Turn on for this browser');

    stateSignal.set({ ...REGISTERED, deviceId: 'device2' });
    expect(text()).not.toContain('no longer registered');
  });
});
