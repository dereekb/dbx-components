import { describe, expect, it } from 'vitest';
import { type E164PhoneNumber } from '@dereekb/util';
import { NotificationDeliveryMethod } from './notification.config';
import { notificationMessageUnlistedDeliveryMethods, resolveNotificationMessagePushContent, DEFAULT_NOTIFICATION_PUSH_TTL_SECONDS, DEFAULT_NOTIFICATION_PUSH_URGENCY, notificationMessageInputContextForDeliveryMethod } from './notification.message';
import { NOTIFICATION_PUSH_DATA_NOTIFICATION_ID_KEY, NOTIFICATION_PUSH_DATA_TEMPLATE_TYPE_KEY } from './notification.push';

const { EMAIL, TEXT, NOTIFICATION_SUMMARY } = NotificationDeliveryMethod;
const CONTENT = { title: 'Title' };

describe('notificationMessageUnlistedDeliveryMethods()', () => {
  it('should return the delivery methods the message has content for that the template type does not list', () => {
    const result = notificationMessageUnlistedDeliveryMethods({ emailContent: CONTENT, textContent: CONTENT, notificationSummaryContent: {} }, { userConfigurableDeliveryMethods: [EMAIL] });
    expect(result).toEqual([TEXT, NOTIFICATION_SUMMARY]);
  });

  it('should return nothing when the template type lists every delivery method the message has content for', () => {
    const result = notificationMessageUnlistedDeliveryMethods({ emailContent: CONTENT }, { userConfigurableDeliveryMethods: [EMAIL] });
    expect(result).toEqual([]);
  });

  it('should compare against the default delivery methods when the template type lists none', () => {
    const result = notificationMessageUnlistedDeliveryMethods({ emailContent: CONTENT, textContent: CONTENT, notificationSummaryContent: {} }, {});
    expect(result).toEqual([TEXT]);
  });

  it('should compare against only the forced delivery methods when the template type forces methods and lists none', () => {
    const result = notificationMessageUnlistedDeliveryMethods({ emailContent: CONTENT, textContent: CONTENT, notificationSummaryContent: {} }, { forcedDeliveryMethods: [EMAIL] });
    expect(result).toEqual([TEXT, NOTIFICATION_SUMMARY]);
  });

  it('should count forced delivery methods as listed', () => {
    const result = notificationMessageUnlistedDeliveryMethods({ emailContent: CONTENT, notificationSummaryContent: {} }, { userConfigurableDeliveryMethods: [NOTIFICATION_SUMMARY], forcedDeliveryMethods: [EMAIL] });
    expect(result).toEqual([]);
  });

  it('should ignore delivery methods the message has no content for', () => {
    const result = notificationMessageUnlistedDeliveryMethods({}, { userConfigurableDeliveryMethods: [] });
    expect(result).toEqual([]);
  });
});

describe('resolveNotificationMessagePushContent()', () => {
  const baseUrl = 'https://app.example.com';
  const item = { id: 'n1', cat: new Date(), t: 'GBE_C' };

  it('should prefer pushContent over textContent over content', () => {
    const result = resolveNotificationMessagePushContent(
      {
        content: { title: 'Content', openingMessage: 'Content body', actionUrl: '/content' },
        textContent: { title: 'Text', openingMessage: 'Text body', actionUrl: '/text' },
        pushContent: { title: 'Push', body: 'Push body', link: '/push' }
      },
      { baseUrl }
    );

    expect(result.title).toBe('Push');
    expect(result.body).toBe('Push body');
    expect(result.link).toBe('https://app.example.com/push');
  });

  it('should fall back to textContent, then content', () => {
    const textResult = resolveNotificationMessagePushContent({ content: { title: 'Content', actionUrl: '/content' }, textContent: { title: 'Text', openingMessage: 'Text body' } }, { baseUrl });
    expect(textResult.title).toBe('Text');
    expect(textResult.body).toBe('Text body');
    expect(textResult.link).toBe('https://app.example.com/content');

    const contentResult = resolveNotificationMessagePushContent({ content: { title: 'Content', openingMessage: 'Content body', actionUrl: '/content' } }, { baseUrl });
    expect(contentResult.title).toBe('Content');
    expect(contentResult.body).toBe('Content body');
  });

  it('should fall back to the base url for a link on another origin', () => {
    const result = resolveNotificationMessagePushContent({ content: { title: 'T', actionUrl: 'https://evil.example.com/x' } }, { baseUrl });
    expect(result.link).toBe(baseUrl);
  });

  it('should keep an absolute link on the same origin', () => {
    const result = resolveNotificationMessagePushContent({ content: { title: 'T', actionUrl: 'https://app.example.com/jobs/1' } }, { baseUrl });
    expect(result.link).toBe('https://app.example.com/jobs/1');
  });

  it('should apply the default icon, ttl and urgency', () => {
    const defaults = resolveNotificationMessagePushContent({ content: { title: 'T' } }, { baseUrl });
    expect(defaults.ttl).toBe(DEFAULT_NOTIFICATION_PUSH_TTL_SECONDS);
    expect(defaults.urgency).toBe(DEFAULT_NOTIFICATION_PUSH_URGENCY);

    const configured = resolveNotificationMessagePushContent({ content: { title: 'T' } }, { baseUrl, defaultIcon: 'https://app.example.com/icon.png', defaultTtl: 60, defaultUrgency: 'high' });
    expect(configured.icon).toBe('https://app.example.com/icon.png');
    expect(configured.ttl).toBe(60);
    expect(configured.urgency).toBe('high');
  });

  it('should carry the notification id and template type and keep pushContent.data', () => {
    const result = resolveNotificationMessagePushContent({ content: { title: 'T' }, pushContent: { data: { jobId: 'j1', [NOTIFICATION_PUSH_DATA_NOTIFICATION_ID_KEY]: 'ignored' } }, item }, { baseUrl });
    expect(result.data).toEqual({ jobId: 'j1', [NOTIFICATION_PUSH_DATA_NOTIFICATION_ID_KEY]: 'n1', [NOTIFICATION_PUSH_DATA_TEMPLATE_TYPE_KEY]: 'GBE_C' });
  });
});

describe('notificationMessageUnlistedDeliveryMethods() push', () => {
  it('should report PUSH for pushContent on a type without PUSH', () => {
    const result = notificationMessageUnlistedDeliveryMethods({ pushContent: { title: 'T' } }, { userConfigurableDeliveryMethods: [EMAIL] });
    expect(result).toEqual([NotificationDeliveryMethod.PUSH]);
  });
});

describe('notificationMessageInputContextForDeliveryMethod()', () => {
  const uid = 'u1';
  const name = 'Name';
  const emailAddress = 'test@example.com';
  const phoneNumber: E164PhoneNumber = '+12345678910';
  const notificationSummaryId = 'ns1';
  const all = { uid, name, emailAddress, phoneNumber, notificationSummaryId };

  it('should keep the uid, name and email address for email', () => {
    const result = notificationMessageInputContextForDeliveryMethod({ ...all, method: NotificationDeliveryMethod.EMAIL });
    expect(result).toEqual({ recipient: { uid, n: name, e: emailAddress } });
  });

  it('should keep the uid, name and phone number for text', () => {
    const result = notificationMessageInputContextForDeliveryMethod({ ...all, method: NotificationDeliveryMethod.TEXT });
    expect(result).toEqual({ recipient: { uid, n: name, t: phoneNumber } });
  });

  it('should keep the uid, name and notification summary id for notification summary', () => {
    const result = notificationMessageInputContextForDeliveryMethod({ ...all, method: NotificationDeliveryMethod.NOTIFICATION_SUMMARY });
    expect(result).toEqual({ recipient: { uid, n: name, s: notificationSummaryId } });
  });

  it('should keep only the uid and name for push', () => {
    const result = notificationMessageInputContextForDeliveryMethod({ ...all, method: NotificationDeliveryMethod.PUSH });
    expect(result).toEqual({ recipient: { uid, n: name } });
  });

  it('should leave the uid unset for a contact-only recipient', () => {
    const result = notificationMessageInputContextForDeliveryMethod({ method: NotificationDeliveryMethod.TEXT, phoneNumber });
    expect(result.recipient.uid).toBeUndefined();
    expect(result.recipient.t).toBe(phoneNumber);
  });

  it("should drop another method's address", () => {
    const result = notificationMessageInputContextForDeliveryMethod({ method: NotificationDeliveryMethod.EMAIL, uid, emailAddress, phoneNumber });
    expect(result.recipient.t).toBeUndefined();
    expect(result.recipient.e).toBe(emailAddress);
  });
});
