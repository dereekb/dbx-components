import { describe, expect, it } from 'vitest';
import { FcmApiErrorStatus, FcmErrorCode, type FcmSendResult } from '@dereekb/firebase-server';
import { classifyNotificationPushSendResults, type NotificationPushSendEntry } from './notification.push.send.service';

function ok(): FcmSendResult {
  return { success: true, messageId: 'm' };
}

function fail(code: string): FcmSendResult {
  return { success: false, error: { code, message: `${code} message` } };
}

describe('classifyNotificationPushSendResults()', () => {
  const a1: NotificationPushSendEntry = { deviceId: 'a1', uid: 'a' };
  const a2: NotificationPushSendEntry = { deviceId: 'a2', uid: 'a' };
  const b1: NotificationPushSendEntry = { deviceId: 'b1', uid: 'b' };

  it('should report successes', () => {
    const result = classifyNotificationPushSendResults([a1, b1], [ok(), ok()]);
    expect(result.success).toEqual(['a1', 'b1']);
    expect(result.failed).toEqual([]);
    expect(result.configErrorCode).toBeUndefined();
    expect(result.payloadErrorCode).toBeUndefined();
  });

  it.each([FcmErrorCode.UNREGISTERED, FcmErrorCode.SENDER_ID_MISMATCH, FcmApiErrorStatus.NOT_FOUND])('should remove and ignore a device on %s', (code) => {
    const result = classifyNotificationPushSendResults([a1, b1], [fail(code), ok()]);
    expect(result.removed).toEqual(['a1']);
    expect(result.ignored).toEqual(['a1']);
    expect(result.removedByUid.get('a')).toEqual(['a1']);
    expect(result.deviceFailures).toEqual([]);
  });

  it('should remove a device on INVALID_ARGUMENT when the same recipient succeeded on another device', () => {
    const result = classifyNotificationPushSendResults([a1, a2], [fail(FcmErrorCode.INVALID_ARGUMENT), ok()]);
    expect(result.removed).toEqual(['a1']);
    expect(result.payloadErrorCode).toBeUndefined();
  });

  it('should keep a device and record a payload failure on INVALID_ARGUMENT otherwise', () => {
    const result = classifyNotificationPushSendResults([a1, b1], [fail(FcmErrorCode.INVALID_ARGUMENT), ok()]);
    expect(result.removed).toEqual([]);
    expect(result.ignored).toEqual(['a1']);
    expect(result.deviceFailures).toEqual([{ deviceId: 'a1', code: FcmErrorCode.INVALID_ARGUMENT }]);
    expect(result.payloadErrorCode).toBeUndefined();
  });

  it('should set payloadErrorCode only when every push failed on the payload', () => {
    const result = classifyNotificationPushSendResults([a1, b1], [fail(FcmErrorCode.INVALID_ARGUMENT), fail(FcmErrorCode.INVALID_ARGUMENT)]);
    expect(result.payloadErrorCode).toBe(FcmErrorCode.INVALID_ARGUMENT);
    expect(result.payloadErrorMessages).toHaveLength(2);
  });

  it.each([FcmErrorCode.THIRD_PARTY_AUTH_ERROR, FcmApiErrorStatus.UNAUTHENTICATED, FcmApiErrorStatus.PERMISSION_DENIED])('should set configErrorCode and keep the device on %s', (code) => {
    const result = classifyNotificationPushSendResults([a1], [fail(code)]);
    expect(result.configErrorCode).toBe(code);
    expect(result.removed).toEqual([]);
    expect(result.deviceFailures).toEqual([]);
  });

  it.each([FcmErrorCode.QUOTA_EXCEEDED, FcmErrorCode.UNAVAILABLE, FcmErrorCode.INTERNAL, FcmErrorCode.UNSPECIFIED_ERROR])('should fail and record the failure on %s', (code) => {
    const result = classifyNotificationPushSendResults([a1, b1], [fail(code), ok()]);
    expect(result.failed).toEqual(['a1']);
    expect(result.success).toEqual(['b1']);
    expect(result.deviceFailures).toEqual([{ deviceId: 'a1', code }]);
  });
});
