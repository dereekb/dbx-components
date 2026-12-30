/**
 * @module notification.push.send.service.util
 *
 * Builds FCM messages for push devices, and logs the pushes FCM refuses.
 */
import { type Maybe, MS_IN_SECOND, type Seconds } from '@dereekb/util';
import { type NotificationPushDeviceId, NotificationPushDeviceTargetKind, type ResolvedNotificationMessagePushContent } from '@dereekb/firebase';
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

// MARK: Rejections
/**
 * A push FCM did not accept.
 */
export interface NotificationPushRejection {
  readonly deviceId: NotificationPushDeviceId;
  readonly device: Pick<NotificationPushDevice, 'uid' | 'n' | 'p' | 'cat' | 'rat' | 'lsat'>;
  /**
   * The FCM error code.
   */
  readonly code: string;
  /**
   * Whether the answer removes the device.
   */
  readonly removed: boolean;
}

/**
 * Input for {@link logNotificationPushRejections}.
 */
export interface LogNotificationPushRejectionsInput {
  /**
   * What the pushes were sent for: notifications, or a delivery check test.
   */
  readonly source: 'notification' | 'test';
  readonly rejections: readonly NotificationPushRejection[];
  /**
   * The time the ages in the log are counted from. Defaults to now.
   */
  readonly now?: Maybe<Date>;
}

/**
 * Logs the pushes FCM did not accept, never with the push target.
 *
 * - A device the answer removes gets its own line, since its record (with its history) is deleted.
 * - All other rejections share one line with a count per code. Those devices are kept and record their own last failure, and a credentials
 *   error would otherwise log one line per recipient.
 *
 * @param input - The rejections and what they were sent for.
 */
export function logNotificationPushRejections(input: LogNotificationPushRejectionsInput): void {
  const { source, rejections } = input;
  const now = (input.now ?? new Date()).getTime();
  const secondsAgo = (date: Maybe<Date>): Maybe<Seconds> => (date ? Math.round((now - date.getTime()) / MS_IN_SECOND) : null);

  const removedByDeviceId = new Map<NotificationPushDeviceId, NotificationPushRejection>();
  const keptCodes: Record<string, number> = {};
  let keptCount = 0;

  rejections.forEach((x) => {
    if (x.removed) {
      removedByDeviceId.set(x.deviceId, x); // several notifications may have been sent to it at once
    } else {
      keptCodes[x.code] = (keptCodes[x.code] ?? 0) + 1;
      keptCount += 1;
    }
  });

  removedByDeviceId.forEach(({ deviceId, device, code }) => {
    // the fields are picked one by one so the target (tg) cannot reach the log
    const details = {
      code,
      source,
      deviceId,
      uid: device.uid,
      label: device.n ?? null,
      platform: device.p,
      registeredSecondsAgo: secondsAgo(device.cat),
      refreshedSecondsAgo: secondsAgo(device.rat),
      lastSuccessSecondsAgo: secondsAgo(device.lsat)
    };

    console.warn(`notificationPushSendService(): FCM rejected a push, removing its device: ${JSON.stringify(details)}`);
  });

  if (keptCount > 0) {
    console.warn(`notificationPushSendService(): FCM did not accept ${keptCount} push(es), keeping their devices: ${JSON.stringify({ source, codes: keptCodes })}`);
  }
}
