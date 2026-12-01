import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@dereekb/util';
import { addNotificationUserPushDevice, notificationPushDeviceIdForTarget, NotificationPushDevicePlatform, type NotificationUserPushDevice, removeNotificationUserPushDevices } from './notification.push';
import { notificationUserConverter } from './notification';

function device(i: string, ratMs: number, cat = new Date(0)): NotificationUserPushDevice {
  return { i, p: NotificationPushDevicePlatform.WEB, cat, rat: new Date(ratMs) };
}

describe('notificationPushDeviceIdForTarget()', () => {
  it('should equal the sha256 hex of the target', () => {
    const target = 'fid-abc';
    const result = notificationPushDeviceIdForTarget(target);
    expect(result).toBe(sha256Hex(target));
    expect(result).toMatch(/^[0-9a-f]{64}$/);
    expect(notificationPushDeviceIdForTarget(target)).toBe(result);
  });
});

describe('addNotificationUserPushDevice()', () => {
  it('should append a new device', () => {
    const result = addNotificationUserPushDevice({ pd: [device('a', 1)], device: device('b', 2) });
    expect(result.pd.map((x) => x.i)).toEqual(['a', 'b']);
    expect(result.evictedDeviceIds).toEqual([]);
  });

  it('should add to an undefined list', () => {
    const result = addNotificationUserPushDevice({ pd: undefined, device: device('a', 1) });
    expect(result.pd.map((x) => x.i)).toEqual(['a']);
  });

  it('should replace a device with the same id and keep its cat', () => {
    const originalCat = new Date(100);
    const result = addNotificationUserPushDevice({ pd: [device('a', 1, originalCat)], device: { ...device('a', 5, new Date(500)), n: 'Chrome' } });
    expect(result.pd).toHaveLength(1);
    expect(result.pd[0].cat).toEqual(originalCat);
    expect(result.pd[0].rat).toEqual(new Date(5));
    expect(result.pd[0].n).toBe('Chrome');
  });

  it('should evict the least recently refreshed device past the max', () => {
    const result = addNotificationUserPushDevice({ pd: [device('a', 3), device('b', 1), device('c', 2)], device: device('d', 4), max: 3 });
    expect(result.evictedDeviceIds).toEqual(['b']);
    expect(result.pd.map((x) => x.i).sort()).toEqual(['a', 'c', 'd']);
  });

  it('should keep only the added device with a max of 1', () => {
    const result = addNotificationUserPushDevice({ pd: [device('a', 3), device('b', 1)], device: device('c', 0), max: 1 });
    expect(result.pd.map((x) => x.i)).toEqual(['c']);
    expect(result.evictedDeviceIds.sort()).toEqual(['a', 'b']);
  });
});

describe('removeNotificationUserPushDevices()', () => {
  it('should remove the listed ids and ignore unknown ids', () => {
    const result = removeNotificationUserPushDevices([device('a', 1), device('b', 2)], ['a', 'z']);
    expect(result.map((x) => x.i)).toEqual(['b']);
  });

  it('should return an empty list for an undefined list', () => {
    expect(removeNotificationUserPushDevices(undefined, ['a'])).toEqual([]);
  });
});

describe('NotificationUser push fields', () => {
  it('should round-trip pd and pdc without a target', () => {
    const pd = [{ ...device('a', 1000, new Date(10)), n: 'Chrome', o: 'https://example.com' }];
    const data = notificationUserConverter.mapFunctions.to({ uid: 'u', b: [], x: [], gc: { c: {} }, dc: { c: {} }, bc: [], pd, pdc: 1 });
    expect(data.pdc).toBe(1);
    expect(JSON.stringify(data.pd)).not.toContain('tg');

    const result = notificationUserConverter.mapFunctions.from(data);
    expect(result.pd?.[0].i).toBe('a');
    expect(result.pd?.[0].rat).toEqual(new Date(1000));
    expect(result.pd?.[0].cat).toEqual(new Date(10));
    expect(result.pdc).toBe(1);
  });

  it('should store an empty array when the last device is removed', () => {
    const data = notificationUserConverter.mapFunctions.to({ uid: 'u', b: [], x: [], gc: { c: {} }, dc: { c: {} }, bc: [], pd: [], pdc: 0 });
    expect(data.pd).toEqual([]);
    expect(data.pdc).toBe(0);
  });
});
