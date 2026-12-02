import { describe, expect, it } from 'vitest';
import { dbxFirebaseMessagingServiceWorkerConfigFromSearch, dbxFirebaseMessagingServiceWorkerUrl, dbxFirebasePushLinkForPayload, dbxFirebasePushPayloadFromFcmMessageData, isDbxFirebasePushWorkerMessage } from './push.worker';

const ORIGIN = 'https://app.example.com';
const CONFIG = { apiKey: 'key&1', projectId: 'project', messagingSenderId: '123', appId: '1:123:web:abc' };

describe('dbxFirebaseMessagingServiceWorkerUrl()', () => {
  it('should build a url that round-trips through the config parser', () => {
    const url = dbxFirebaseMessagingServiceWorkerUrl('/dbx-firebase-messaging-sw.js', CONFIG);
    expect(url.startsWith('/dbx-firebase-messaging-sw.js?')).toBe(true);
    expect(dbxFirebaseMessagingServiceWorkerConfigFromSearch(url.slice(url.indexOf('?')))).toEqual(CONFIG);
  });

  it('should return undefined when a config value is missing', () => {
    expect(dbxFirebaseMessagingServiceWorkerConfigFromSearch('?apiKey=a&projectId=b&messagingSenderId=c')).toBeUndefined();
    expect(dbxFirebaseMessagingServiceWorkerConfigFromSearch('')).toBeUndefined();
  });
});

describe('dbxFirebasePushLinkForPayload()', () => {
  it('should prefer fcmOptions.link over click_action', () => {
    expect(dbxFirebasePushLinkForPayload({ fcmOptions: { link: '/a' }, notification: { click_action: '/b' } }, ORIGIN)).toBe(`${ORIGIN}/a`);
    expect(dbxFirebasePushLinkForPayload({ notification: { click_action: '/b' } }, ORIGIN)).toBe(`${ORIGIN}/b`);
  });

  it('should resolve relative links against the origin', () => {
    expect(dbxFirebasePushLinkForPayload({ fcmOptions: { link: 'jobs/1?x=1#y' } }, ORIGIN)).toBe(`${ORIGIN}/jobs/1?x=1#y`);
  });

  it('should return undefined for another origin or no link', () => {
    expect(dbxFirebasePushLinkForPayload({ fcmOptions: { link: 'https://evil.example.com/a' } }, ORIGIN)).toBeUndefined();
    expect(dbxFirebasePushLinkForPayload({}, ORIGIN)).toBeUndefined();
  });
});

describe('isDbxFirebasePushWorkerMessage()', () => {
  it('should accept dbx-firebase worker messages', () => {
    expect(isDbxFirebasePushWorkerMessage({ dbxFirebasePush: 1, type: 'click', payload: {}, link: `${ORIGIN}/a` })).toBe(true);
    expect(isDbxFirebasePushWorkerMessage({ dbxFirebasePush: 1, type: 'received', payload: {} })).toBe(true);
  });

  it('should reject Firebase SDK messages and other values', () => {
    expect(isDbxFirebasePushWorkerMessage({ isFirebaseMessaging: true, messageType: 'push-received' })).toBe(false);
    expect(isDbxFirebasePushWorkerMessage({ dbxFirebasePush: 1, type: 'other', payload: {} })).toBe(false);
    expect(isDbxFirebasePushWorkerMessage(null)).toBe(false);
    expect(isDbxFirebasePushWorkerMessage('x')).toBe(false);
  });
});

describe('dbxFirebasePushPayloadFromFcmMessageData()', () => {
  it('should map the SDK internal message to a payload', () => {
    const payload = dbxFirebasePushPayloadFromFcmMessageData({
      from: '123',
      fcmMessageId: 'm1',
      collapse_key: 'c1',
      notification: { title: 'Title', body: 'Body', click_action: '/b' },
      data: { dbxNid: 'n1' }
    });

    expect(payload?.messageId).toBe('m1');
    expect(payload?.collapseKey).toBe('c1');
    expect(payload?.notification?.title).toBe('Title');
    expect(payload?.notification?.body).toBe('Body');
    expect(payload?.data).toEqual({ dbxNid: 'n1' });
    expect(payload?.fcmOptions?.link).toBe('/b');
  });

  it('should return undefined for non-objects', () => {
    expect(dbxFirebasePushPayloadFromFcmMessageData(undefined)).toBeUndefined();
    expect(dbxFirebasePushPayloadFromFcmMessageData('x')).toBeUndefined();
  });
});
