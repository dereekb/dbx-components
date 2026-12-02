import { describe, expect, it } from 'vitest';
import { dbxFirebasePushNotificationFromPayload, notificationItemForDbxFirebasePushNotification } from './push.notification';

describe('dbxFirebasePushNotificationFromPayload()', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('should extract the dbx data keys, notification and link', () => {
    const push = dbxFirebasePushNotificationFromPayload(
      {
        messageId: 'm1',
        notification: { title: 'Title', body: 'Body', icon: 'i.png', image: 'img.png' },
        fcmOptions: { link: 'https://example.com/a' },
        data: { dbxNid: 'n1', dbxType: 'GBE_L', dbxProbe: 'p1', other: 'x' }
      },
      'foreground',
      now
    );

    expect(push.source).toBe('foreground');
    expect(push.receivedAt).toBe(now);
    expect(push.messageId).toBe('m1');
    expect(push.notificationId).toBe('n1');
    expect(push.templateType).toBe('GBE_L');
    expect(push.probeId).toBe('p1');
    expect(push.title).toBe('Title');
    expect(push.body).toBe('Body');
    expect(push.icon).toBe('i.png');
    expect(push.image).toBe('img.png');
    expect(push.link).toBe('https://example.com/a');
    expect(push.data['other']).toBe('x');
  });

  it('should prefer the given link', () => {
    const push = dbxFirebasePushNotificationFromPayload({ fcmOptions: { link: 'https://example.com/a' } }, 'click', now, 'https://example.com/b');
    expect(push.link).toBe('https://example.com/b');
    expect(push.data).toEqual({});
  });
});

describe('notificationItemForDbxFirebasePushNotification()', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('should map the push to an item without metadata', () => {
    const item = notificationItemForDbxFirebasePushNotification(dbxFirebasePushNotificationFromPayload({ messageId: 'm1', notification: { title: 'T', body: 'B' }, data: { dbxNid: 'n1', dbxType: 'X' } }, 'foreground', now));
    expect(item).toEqual({ id: 'n1', t: 'X', s: 'T', g: 'B', cat: now });
    expect(item.d).toBeUndefined();
  });

  it('should fall back to the message id, then a time-based id, and an empty type', () => {
    expect(notificationItemForDbxFirebasePushNotification(dbxFirebasePushNotificationFromPayload({ messageId: 'm1' }, 'foreground', now)).id).toBe('m1');
    const item = notificationItemForDbxFirebasePushNotification(dbxFirebasePushNotificationFromPayload({}, 'foreground', now));
    expect(item.id).toBe(`push_${now.getTime()}`);
    expect(item.t).toBe('');
  });
});
