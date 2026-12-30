import { describe, expect, it } from 'vitest';
import { FcmNotificationHealthCheckIssueCode, KnownNotificationHealthCheckIssueCode, NotificationDeliveryMethod, type NotificationHealthCheckIssue, NotificationHealthCheckStatus, type NotificationUserHealthCheckResult } from '@dereekb/firebase';
import { dbxFirebasePushTestOutcome } from './push.device';

function issue(c: string, input: Partial<NotificationHealthCheckIssue> = {}): NotificationHealthCheckIssue {
  return { c, s: NotificationHealthCheckStatus.ERROR, m: `${c} message.`, ...input };
}

function healthCheckResult(issues: NotificationHealthCheckIssue[], method = NotificationDeliveryMethod.PUSH): NotificationUserHealthCheckResult {
  return {
    healthCheck: { at: new Date(), s: NotificationHealthCheckStatus.ERROR, is: [], m: [{ me: method, s: NotificationHealthCheckStatus.ERROR, is: issues }] },
    probesDispatched: 1,
    probesResolved: 0
  };
}

describe('dbxFirebasePushTestOutcome()', () => {
  const { DEVICE_UNREGISTERED, SENDER_MISMATCH, PROBE_TARGET_NOT_FOUND, DEVICE_FAILING, QUOTA_EXCEEDED, CREDENTIAL_ERROR, PROBE_NOT_ACKNOWLEDGED } = FcmNotificationHealthCheckIssueCode;
  const { NO_DELIVERY_TARGET, PROBE_PENDING, PROBE_DISPATCH_FAILED, PROBE_DELIVERED, SEND_SERVICE_HEALTH_CHECK_UNAVAILABLE, SEND_SERVICE_NOT_CONFIGURED, METHOD_NOT_SENT_BY_ANY_TEMPLATE, METHOD_DISABLED_FOR_TEMPLATE } = KnownNotificationHealthCheckIssueCode;

  it.each([DEVICE_UNREGISTERED, SENDER_MISMATCH, PROBE_TARGET_NOT_FOUND, NO_DELIVERY_TARGET])('should be removed on %s', (code) => {
    const outcome = dbxFirebasePushTestOutcome(healthCheckResult([issue(PROBE_DISPATCH_FAILED), issue(code)]));
    expect(outcome.type).toBe('removed');
    expect(outcome.message).toContain('no longer registered');
  });

  it('should be sent while the test waits for the browser', () => {
    expect(dbxFirebasePushTestOutcome(healthCheckResult([issue(PROBE_PENDING)]))).toEqual({ type: 'sent', message: "Test sent. It should arrive in a few seconds. If it doesn't, press Reconfigure." });
  });

  it("should be sent when another of the user's devices is failing", () => {
    expect(dbxFirebasePushTestOutcome(healthCheckResult([issue(DEVICE_FAILING), issue(PROBE_PENDING)])).type).toBe('sent');
  });

  it.each([CREDENTIAL_ERROR, QUOTA_EXCEEDED, PROBE_NOT_ACKNOWLEDGED, PROBE_DISPATCH_FAILED, PROBE_DELIVERED, SEND_SERVICE_HEALTH_CHECK_UNAVAILABLE, SEND_SERVICE_NOT_CONFIGURED, METHOD_NOT_SENT_BY_ANY_TEMPLATE, METHOD_DISABLED_FOR_TEMPLATE])('should be failed with the message and fix of %s', (code) => {
    expect(dbxFirebasePushTestOutcome(healthCheckResult([issue(DEVICE_FAILING), issue(code, { f: 'Do this.' })]))).toEqual({ type: 'failed', message: `${code} message. Do this.` });
  });

  it('should prefer the cause of a failed dispatch over the dispatch failure itself', () => {
    expect(dbxFirebasePushTestOutcome(healthCheckResult([issue(PROBE_DISPATCH_FAILED), issue(QUOTA_EXCEEDED)])).message).toBe(`${QUOTA_EXCEEDED} message.`);
  });

  it('should be failed without a known issue, or without a push result', () => {
    const failed = { type: 'failed', message: 'The test could not be sent.' };
    expect(dbxFirebasePushTestOutcome(healthCheckResult([issue(DEVICE_FAILING)]))).toEqual(failed);
    expect(dbxFirebasePushTestOutcome(healthCheckResult([issue(PROBE_PENDING)], NotificationDeliveryMethod.EMAIL))).toEqual(failed);
  });
});
