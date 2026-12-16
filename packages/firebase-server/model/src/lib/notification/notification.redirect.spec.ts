import { describe, expect, it } from 'vitest';
import { type NotificationRedirectEntryFirestoreCollection } from '@dereekb/firebase';
import { DEFAULT_NOTIFICATION_SHORT_LINK_PATH, notificationShortLinkBaseUrl, notificationShortLinkFactory } from './notification.redirect';

describe('notificationShortLinkBaseUrl()', () => {
  const clientUrl = 'https://app.example.com';

  it('should fall back to the client url and the default short link path', () => {
    expect(notificationShortLinkBaseUrl({ clientUrl })).toBe(`${clientUrl}${DEFAULT_NOTIFICATION_SHORT_LINK_PATH}`);
  });

  it('should use a custom short link path', () => {
    expect(notificationShortLinkBaseUrl({ clientUrl, path: '/demo/app/s' })).toBe(`${clientUrl}/demo/app/s`);
  });

  it('should drop a trailing slash on the client url', () => {
    expect(notificationShortLinkBaseUrl({ clientUrl: `${clientUrl}/` })).toBe(`${clientUrl}/s`);
  });

  it('should fall back when the short link url is empty or blank', () => {
    expect(notificationShortLinkBaseUrl({ shortLinkUrl: '', clientUrl })).toBe(`${clientUrl}/s`);
    expect(notificationShortLinkBaseUrl({ shortLinkUrl: '   ', clientUrl })).toBe(`${clientUrl}/s`);
    expect(notificationShortLinkBaseUrl({ shortLinkUrl: null, clientUrl })).toBe(`${clientUrl}/s`);
  });

  it('should use the short link url as-is', () => {
    expect(notificationShortLinkBaseUrl({ shortLinkUrl: 'https://hsub.co', clientUrl })).toBe('https://hsub.co');
  });

  it('should drop a trailing slash on the short link url', () => {
    expect(notificationShortLinkBaseUrl({ shortLinkUrl: 'https://hsub.co/', clientUrl })).toBe('https://hsub.co');
  });

  it('should build short links on the short domain', () => {
    const baseUrl = notificationShortLinkBaseUrl({ shortLinkUrl: 'https://hsub.co', clientUrl });
    const factory = notificationShortLinkFactory({ notificationRedirectEntryCollection: {} as NotificationRedirectEntryFirestoreCollection, baseUrl });
    expect(factory.urlForId('j-a8Kd02Lm')).toBe('https://hsub.co/j-a8Kd02Lm');
  });
});
