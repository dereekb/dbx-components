import { describe, expect, it } from 'vitest';
import { FcmNotificationHealthCheckIssueCode, KnownNotificationHealthCheckIssueCode, type NotificationHealthCheckProbe, NotificationHealthCheckStatus } from '@dereekb/firebase';
import { resolveNotificationPushHealthCheckProbe } from './notification.push.healthcheck';

describe('resolveNotificationPushHealthCheckProbe()', () => {
  const at = new Date('2026-12-01T12:00:00Z');
  const pendingProbe: NotificationHealthCheckProbe = { id: 'probe1', at, s: NotificationHealthCheckStatus.PENDING, tg: 'd1,d2' };

  function minutesAfter(minutes: number) {
    return new Date(at.getTime() + minutes * 60 * 1000);
  }

  it('should settle an acknowledged probe as delivered', () => {
    const result = resolveNotificationPushHealthCheckProbe({ pendingProbe, acknowledgedProbeIds: ['probe1'], now: minutesAfter(0.1) });
    expect(result.acknowledged).toBe(true);
    expect(result.probe.s).toBe(NotificationHealthCheckStatus.OK);
    expect(result.issues[0].c).toBe(KnownNotificationHealthCheckIssueCode.PROBE_DELIVERED);
    expect(result.issues[0].s).toBe(NotificationHealthCheckStatus.OK);
  });

  it('should stay pending without an acknowledgement under the timeout', () => {
    const result = resolveNotificationPushHealthCheckProbe({ pendingProbe, now: minutesAfter(2) });
    expect(result.probe.s).toBe(NotificationHealthCheckStatus.PENDING);
    expect(result.issues[0].c).toBe(KnownNotificationHealthCheckIssueCode.PROBE_PENDING);
  });

  it('should report UNKNOWN at the timeout', () => {
    const result = resolveNotificationPushHealthCheckProbe({ pendingProbe, now: minutesAfter(3) });
    expect(result.probe.s).toBe(NotificationHealthCheckStatus.UNKNOWN);
    expect(result.issues[0].c).toBe(FcmNotificationHealthCheckIssueCode.PROBE_NOT_ACKNOWLEDGED);
    expect(result.issues[0].s).toBe(NotificationHealthCheckStatus.UNKNOWN);
    expect(result.issues[0].f).toContain('turn push notifications off and on again');
  });

  it('should ignore an acknowledgement of another probe', () => {
    const result = resolveNotificationPushHealthCheckProbe({ pendingProbe, acknowledgedProbeIds: ['other'], now: minutesAfter(1) });
    expect(result.acknowledged).toBe(false);
    expect(result.probe.s).toBe(NotificationHealthCheckStatus.PENDING);
  });
});
