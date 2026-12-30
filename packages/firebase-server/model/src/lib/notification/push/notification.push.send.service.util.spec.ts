import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { NotificationPushDevicePlatform, NotificationPushDeviceTargetKind } from '@dereekb/firebase';
import { FcmErrorCode } from '@dereekb/firebase-server';
import { type NotificationPushDevice } from './notification.push.device';
import { logNotificationPushRejections, type NotificationPushRejection } from './notification.push.send.service.util';

const NOW = new Date('2026-12-29T12:00:00.000Z');
const TARGET = 'secret-push-target';

function secondsBeforeNow(seconds: number): Date {
  return new Date(NOW.getTime() - seconds * 1000);
}

function rejection(input: Partial<NotificationPushRejection> = {}, deviceInput: Partial<NotificationPushDevice> = {}): NotificationPushRejection {
  const device: NotificationPushDevice = {
    uid: 'user1',
    k: NotificationPushDeviceTargetKind.FID,
    tg: TARGET,
    p: NotificationPushDevicePlatform.WEB,
    n: 'Safari on iPadOS',
    cat: secondsBeforeNow(100),
    rat: secondsBeforeNow(27),
    sc: 0,
    fc: 0,
    ...deviceInput
  };

  return { deviceId: 'device1', device, code: FcmErrorCode.UNREGISTERED, removed: true, ...input };
}

describe('logNotificationPushRejections()', () => {
  let warn: MockInstance<typeof console.warn>;

  function lines(): string[] {
    return warn.mock.calls.map((x) => String(x[0]));
  }

  function details(line: string): unknown {
    return JSON.parse(line.slice(line.indexOf('{')));
  }

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should log nothing without rejections', () => {
    logNotificationPushRejections({ source: 'notification', rejections: [], now: NOW });
    expect(warn).not.toHaveBeenCalled();
  });

  it('should log the code, device and ages of a removed device', () => {
    logNotificationPushRejections({ source: 'test', rejections: [rejection({}, { lsat: secondsBeforeNow(50) })], now: NOW });

    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toContain('removing its device');
    expect(details(lines()[0])).toEqual({
      code: FcmErrorCode.UNREGISTERED,
      source: 'test',
      deviceId: 'device1',
      uid: 'user1',
      label: 'Safari on iPadOS',
      platform: NotificationPushDevicePlatform.WEB,
      registeredSecondsAgo: 100,
      refreshedSecondsAgo: 27,
      lastSuccessSecondsAgo: 50
    });
  });

  it('should log null for a device that never received a push and has no label', () => {
    logNotificationPushRejections({ source: 'test', rejections: [rejection({}, { n: undefined })], now: NOW });
    expect(details(lines()[0])).toMatchObject({ label: null, lastSuccessSecondsAgo: null });
  });

  it('should log a removed device once when several pushes to it were rejected', () => {
    logNotificationPushRejections({ source: 'notification', rejections: [rejection(), rejection(), rejection({ deviceId: 'device2' })], now: NOW });
    expect(lines().map((x) => (details(x) as { deviceId: string }).deviceId)).toEqual(['device1', 'device2']);
  });

  it('should group the rejections of kept devices in one line with a count per code', () => {
    const kept = [FcmErrorCode.QUOTA_EXCEEDED, FcmErrorCode.THIRD_PARTY_AUTH_ERROR, FcmErrorCode.QUOTA_EXCEEDED].map((code, i) => rejection({ code, deviceId: `kept${i}`, removed: false }));
    logNotificationPushRejections({ source: 'notification', rejections: kept, now: NOW });

    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toContain('3 push(es)');
    expect(details(lines()[0])).toEqual({ source: 'notification', codes: { [FcmErrorCode.QUOTA_EXCEEDED]: 2, [FcmErrorCode.THIRD_PARTY_AUTH_ERROR]: 1 } });
  });

  it('should never log the push target', () => {
    logNotificationPushRejections({ source: 'notification', rejections: [rejection(), rejection({ deviceId: 'kept', code: FcmErrorCode.UNAVAILABLE, removed: false })], now: NOW });
    expect(lines()).toHaveLength(2);
    lines().forEach((x) => expect(x).not.toContain(TARGET));
  });
});
