import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type HttpsError } from 'firebase-functions/https';
import { notificationUserHealthCheckProbeThrottledError, notificationUserHealthCheckThrottledError, notificationUserHealthCheckVerifyThrottledError } from './notification.error';

describe('notification health check throttle errors', () => {
  const now = new Date('2026-12-29T17:02:30.000Z');

  beforeEach(() => {
    vi.useFakeTimers({ now });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function errorAndDetails(error: HttpsError) {
    return { message: error.message, details: JSON.stringify(error.details) };
  }

  it('should show the time left until the next test message, and keep the exact time in the data', () => {
    const { message, details } = errorAndDetails(notificationUserHealthCheckProbeThrottledError(new Date('2026-12-29T17:07:15.000Z')));

    expect(message).toBe('A notification delivery test message was sent too recently. The next one can be sent in 4 minutes 45 seconds.');
    expect(details).toContain('2026-12-29T17:07:15.000Z');
  });

  it('should round up to the next second', () => {
    const { message } = errorAndDetails(notificationUserHealthCheckProbeThrottledError(new Date('2026-12-29T17:02:31.098Z')));
    expect(message).toContain('can be sent in 2 seconds.');
  });

  it('should show at least one second once the time has passed', () => {
    const { message } = errorAndDetails(notificationUserHealthCheckProbeThrottledError(now));
    expect(message).toContain('can be sent in 1 second.');
  });

  it('should show the time left until the next run and verification', () => {
    expect(errorAndDetails(notificationUserHealthCheckThrottledError(new Date('2026-12-29T17:03:30.000Z'))).message).toContain('can be run in 1 minute.');
    expect(errorAndDetails(notificationUserHealthCheckVerifyThrottledError(new Date('2026-12-29T17:02:40.000Z'))).message).toContain('can be run in 10 seconds.');
  });
});
