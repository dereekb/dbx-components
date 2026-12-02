/**
 * @module notification.push.send.service.util
 *
 * Builds FCM messages for push devices.
 */
import { NotificationPushDeviceTargetKind, type ResolvedNotificationMessagePushContent } from '@dereekb/firebase';
import { type FcmMessage } from '@dereekb/firebase-server';
import { type NotificationPushDevice } from './notification.push.device';

/**
 * Builds the FCM target for a device.
 *
 * @param device - The device.
 * @returns The `fid` or `token` target.
 */
export function fcmMessageTargetForNotificationPushDevice(device: Pick<NotificationPushDevice, 'k' | 'tg'>): { readonly fid: string } | { readonly token: string } {
  return device.k === NotificationPushDeviceTargetKind.TOKEN ? { token: device.tg } : { fid: device.tg };
}

/**
 * Builds the FCM message for one device from resolved push content. Every push carries a visible notification; there are no silent pushes.
 *
 * @param device - The device to send to.
 * @param content - The resolved push content.
 * @returns The FCM message.
 */
export function fcmMessageForNotificationPushContent(device: Pick<NotificationPushDevice, 'k' | 'tg'>, content: ResolvedNotificationMessagePushContent): FcmMessage {
  return {
    ...fcmMessageTargetForNotificationPushDevice(device),
    data: content.data,
    webpush: {
      headers: { TTL: String(content.ttl), Urgency: content.urgency },
      notification: {
        title: content.title,
        body: content.body,
        icon: content.icon,
        image: content.image,
        tag: content.tag
      },
      fcmOptions: { link: content.link }
    }
  } as FcmMessage;
}
