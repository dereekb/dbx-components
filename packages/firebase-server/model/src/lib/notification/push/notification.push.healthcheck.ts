/**
 * @module notification.push.healthcheck
 *
 * The PUSH delivery check. FCM accepting a push does not prove the browser showed it, so a test push (probe) carries its id in
 * `data.dbxProbe` and stays PENDING until the browser acknowledges it with `healthCheck({ verifyPendingProbesOnly: true, acknowledgedProbeIds })`.
 * No acknowledgement within the timeout gives UNKNOWN (`fcmProbeNotAcknowledged`), never ERROR.
 */
import { type Maybe, type Minutes, filterUndefinedValues } from '@dereekb/util';
import {
  FcmNotificationHealthCheckIssueCode,
  KnownNotificationHealthCheckIssueCode,
  NOTIFICATION_PUSH_DATA_PROBE_ID_KEY,
  type NotificationHealthCheckIssue,
  type NotificationHealthCheckProbe,
  NotificationHealthCheckStatus,
  type NotificationPushDeviceId,
  notificationHealthCheckIssue,
  resolveNotificationPushLink,
  untrackableNotificationHealthCheckProbe
} from '@dereekb/firebase';
import { type FcmSendResult, FcmErrorCode, isFcmConfigurationError, isFcmTargetGoneError, FcmApiErrorStatus } from '@dereekb/firebase-server';
import { type NotificationPushSendServiceHealthCheckService, type NotificationSendServiceHealthCheckRequest, type NotificationSendServiceHealthCheckResponse } from '../notification.healthcheck.service';
import type { NotificationPushSendServiceInternals } from './notification.push.send.service';
import { fcmMessageTargetForNotificationPushDevice, logNotificationPushRejections, type NotificationPushRejection } from './notification.push.send.service.util';
import { type NotificationPushDevice } from './notification.push.device';

/**
 * Default minutes to wait for the browser to acknowledge a test push.
 */
export const DEFAULT_NOTIFICATION_PUSH_PROBE_TIMEOUT_MINUTES: Minutes = 3;

/**
 * Window in which a successful push counts as recent.
 */
export const NOTIFICATION_PUSH_RECENT_DELIVERY_SUCCESS_DAYS = 30;

/**
 * Time to live of a test push, in seconds.
 */
export const NOTIFICATION_PUSH_PROBE_TTL_SECONDS = 300;

/**
 * Default test push title.
 */
export const DEFAULT_NOTIFICATION_PUSH_PROBE_TITLE = 'Test notification';

/**
 * Default test push body.
 */
export const DEFAULT_NOTIFICATION_PUSH_PROBE_BODY = 'Push notifications are working on this device.';

// MARK: Probe Resolution
/**
 * Input for {@link resolveNotificationPushHealthCheckProbe}.
 */
export interface ResolveNotificationPushHealthCheckProbeInput {
  readonly pendingProbe: NotificationHealthCheckProbe;
  readonly acknowledgedProbeIds?: Maybe<string[]>;
  readonly now: Date;
  readonly timeoutMinutes?: Maybe<Minutes>;
}

/**
 * Result of {@link resolveNotificationPushHealthCheckProbe}.
 */
export interface ResolveNotificationPushHealthCheckProbeResult {
  readonly issues: NotificationHealthCheckIssue[];
  readonly probe: NotificationHealthCheckProbe;
  /**
   * True when the browser acknowledged the probe.
   */
  readonly acknowledged: boolean;
}

/**
 * Resolves a pending push probe:
 * - acknowledged → OK + `probeDelivered`
 * - not acknowledged and younger than the timeout → still PENDING + `probePending`
 * - not acknowledged at or past the timeout → UNKNOWN + `fcmProbeNotAcknowledged`
 *
 * @param input - The pending probe, the acknowledged ids, the time and the timeout.
 * @returns The findings and the updated probe.
 */
export function resolveNotificationPushHealthCheckProbe(input: ResolveNotificationPushHealthCheckProbeInput): ResolveNotificationPushHealthCheckProbeResult {
  const { pendingProbe, acknowledgedProbeIds, now } = input;
  const timeoutMinutes = input.timeoutMinutes ?? DEFAULT_NOTIFICATION_PUSH_PROBE_TIMEOUT_MINUTES;
  const acknowledged = pendingProbe.id !== '' && (acknowledgedProbeIds?.includes(pendingProbe.id) ?? false);
  const probeAgeMinutes = (now.getTime() - pendingProbe.at.getTime()) / (60 * 1000);

  let result: ResolveNotificationPushHealthCheckProbeResult;

  if (acknowledged) {
    result = {
      issues: [
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.PROBE_DELIVERED, NotificationHealthCheckStatus.OK, {
          message: 'This device showed the test notification we sent.',
          data: { acknowledgedAt: now }
        })
      ],
      probe: { ...pendingProbe, s: NotificationHealthCheckStatus.OK, d: 'Shown' },
      acknowledged
    };
  } else if (probeAgeMinutes >= timeoutMinutes) {
    result = {
      issues: [
        notificationHealthCheckIssue(FcmNotificationHealthCheckIssueCode.PROBE_NOT_ACKNOWLEDGED, NotificationHealthCheckStatus.UNKNOWN, {
          message: "Firebase accepted the test notification, but this browser didn't confirm it showed it.",
          fix: 'Check that notifications are allowed for this site in your browser and system settings. If they are, turn push notifications off and on again from this device, then send another test.',
          data: { dispatchedAt: pendingProbe.at, timeoutMinutes }
        })
      ],
      probe: { ...pendingProbe, s: NotificationHealthCheckStatus.UNKNOWN, d: 'Not acknowledged' },
      acknowledged
    };
  } else {
    result = {
      issues: [
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.PROBE_PENDING, NotificationHealthCheckStatus.PENDING, {
          message: 'We sent a test notification and are waiting for this browser to confirm it showed it.',
          fix: 'Keep this page open. The result appears here as soon as the notification arrives.',
          data: { dispatchedAt: pendingProbe.at }
        })
      ],
      probe: pendingProbe,
      acknowledged
    };
  }

  return result;
}

/**
 * The cause issue for a failed push, if the error has a specific one.
 *
 * @param code - The FCM error code.
 * @returns The issue, or undefined for a generic failure.
 */
export function notificationPushFailureCauseIssue(code: string): Maybe<NotificationHealthCheckIssue> {
  let issue: Maybe<NotificationHealthCheckIssue>;

  if (code === FcmErrorCode.UNREGISTERED || code === FcmApiErrorStatus.NOT_FOUND) {
    issue = notificationHealthCheckIssue(FcmNotificationHealthCheckIssueCode.DEVICE_UNREGISTERED, NotificationHealthCheckStatus.ERROR, {
      message: 'A device stopped accepting push notifications, so it was removed.',
      fix: 'Turn push notifications back on from that device.',
      data: { code }
    });
  } else if (code === FcmErrorCode.SENDER_ID_MISMATCH) {
    issue = notificationHealthCheckIssue(FcmNotificationHealthCheckIssueCode.SENDER_MISMATCH, NotificationHealthCheckStatus.ERROR, {
      message: 'A device was registered with a different version of the app, so it was removed.',
      fix: 'Turn push notifications back on from that device.',
      data: { code }
    });
  } else if (isFcmConfigurationError(code)) {
    issue = notificationHealthCheckIssue(FcmNotificationHealthCheckIssueCode.CREDENTIAL_ERROR, NotificationHealthCheckStatus.ERROR, {
      message: 'The push notification service rejected our credentials, so push notifications are failing for everyone.',
      fix: 'Contact support with this report.',
      data: { code }
    });
  } else if (code === FcmErrorCode.QUOTA_EXCEEDED) {
    issue = notificationHealthCheckIssue(FcmNotificationHealthCheckIssueCode.QUOTA_EXCEEDED, NotificationHealthCheckStatus.WARNING, {
      message: 'Too many push notifications were sent at once. They resume shortly.',
      fix: 'Try again in a few minutes.',
      data: { code }
    });
  }

  return issue;
}

// MARK: Service
/**
 * Creates the PUSH {@link NotificationPushSendServiceHealthCheckService}. Built by `notificationPushSendService()`.
 *
 * - Every run: per-device diagnostics — `fcmDeviceFailing` (WARNING) when a device's last failure is newer than its last success, and
 *   `fcmRecentDeliverySuccess` (OK) for a success in the last 30 days.
 * - A pending probe is resolved by {@link resolveNotificationPushHealthCheckProbe}; an acknowledgement stamps `lpat` on the probed devices.
 * - With `sendProbe` and nothing pending, a visible test push is sent to `probeTargets` (or every device) with `data.dbxProbe`.
 *   Devices FCM reports gone are removed.
 *
 * @param internals - The push send service internals.
 * @returns The health check service.
 */
export function notificationPushSendServiceHealthCheckService(internals: NotificationPushSendServiceInternals): NotificationPushSendServiceHealthCheckService {
  const { baseUrl, defaults, probe: probeConfig, dryRun, notificationPushDeviceCollection, loadDevices, sendMessages, removeNotificationPushDevices } = internals;
  const timeoutMinutes = probeConfig?.timeoutMinutes ?? DEFAULT_NOTIFICATION_PUSH_PROBE_TIMEOUT_MINUTES;

  async function stampProbeAcknowledged(deviceIds: NotificationPushDeviceId[], now: Date) {
    await Promise.all(
      deviceIds.map((x) =>
        notificationPushDeviceCollection
          .documentAccessor()
          .loadDocumentForId(x)
          .update({ lpat: now })
          .catch(() => undefined)
      )
    );
  }

  function deviceDiagnostics(devices: NotificationPushDevice[], deviceIds: NotificationPushDeviceId[], now: Date): NotificationHealthCheckIssue[] {
    const issues: NotificationHealthCheckIssue[] = [];
    const recentCutoff = now.getTime() - NOTIFICATION_PUSH_RECENT_DELIVERY_SUCCESS_DAYS * 24 * 60 * 60 * 1000;
    let newestSuccess: Maybe<Date>;

    devices.forEach((device, i) => {
      if (device.lfat && (!device.lsat || device.lfat.getTime() > device.lsat.getTime())) {
        issues.push(
          notificationHealthCheckIssue(FcmNotificationHealthCheckIssueCode.DEVICE_FAILING, NotificationHealthCheckStatus.WARNING, {
            message: `The last push notification to ${device.n ?? 'one of your devices'} failed.`,
            fix: 'Send a test to that device. If it keeps failing, turn push notifications off and on again from it.',
            data: filterUndefinedValues({ deviceId: deviceIds[i], code: device.lfc, at: device.lfat })
          })
        );
      }

      if (device.lsat && (!newestSuccess || device.lsat.getTime() > newestSuccess.getTime())) {
        newestSuccess = device.lsat;
      }
    });

    if (newestSuccess && newestSuccess.getTime() >= recentCutoff) {
      issues.push(
        notificationHealthCheckIssue(FcmNotificationHealthCheckIssueCode.RECENT_DELIVERY_SUCCESS, NotificationHealthCheckStatus.OK, {
          message: 'A recent push notification to your devices was accepted for delivery.',
          data: { at: newestSuccess }
        })
      );
    }

    return issues;
  }

  async function dispatchProbe(probeDeviceIds: NotificationPushDeviceId[], devicesById: Map<NotificationPushDeviceId, NotificationPushDevice>, uid: string, now: Date): Promise<NotificationSendServiceHealthCheckResponse> {
    const probeId = `push_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const entries = probeDeviceIds.map((deviceId) => ({ deviceId, device: devicesById.get(deviceId) as NotificationPushDevice }));

    const messages = entries.map(({ device }) => ({
      ...fcmMessageTargetForNotificationPushDevice(device),
      data: { [NOTIFICATION_PUSH_DATA_PROBE_ID_KEY]: probeId },
      webpush: {
        headers: { TTL: String(NOTIFICATION_PUSH_PROBE_TTL_SECONDS), Urgency: 'high' },
        notification: { title: probeConfig?.title ?? DEFAULT_NOTIFICATION_PUSH_PROBE_TITLE, body: probeConfig?.body ?? DEFAULT_NOTIFICATION_PUSH_PROBE_BODY, icon: defaults?.icon },
        fcmOptions: { link: resolveNotificationPushLink(undefined, baseUrl) }
      }
    }));

    let results: FcmSendResult[];

    try {
      results = await sendMessages(messages);
    } catch (e) {
      results = messages.map(() => ({ success: false, error: { code: FcmErrorCode.UNAVAILABLE, message: (e as Error)?.message ?? 'Push send failed' } }));
    }

    const accepted = entries.filter((_, i) => results[i]?.success);
    const tg = probeDeviceIds.join(',');
    const issues: NotificationHealthCheckIssue[] = [];
    let probe: NotificationHealthCheckProbe;

    const rejections: NotificationPushRejection[] = [];

    entries.forEach(({ deviceId, device }, i) => {
      const result = results[i];

      if (result && !result.success) {
        const { code } = result.error;
        rejections.push({ deviceId, device, code, removed: isFcmTargetGoneError(code) });
      }
    });

    logNotificationPushRejections({ source: 'test', rejections, now });

    // devices FCM reports gone are removed, whatever happened to the others
    const goneDeviceIds = rejections.filter((x) => x.removed).map((x) => x.deviceId);

    if (goneDeviceIds.length > 0) {
      await removeNotificationPushDevices({ uid, deviceIds: goneDeviceIds }).catch((e) => console.error('notificationPushSendServiceHealthCheckService(): failed to remove gone devices.', e));
    }

    const failureCodes = new Set<string>();

    results.forEach((x) => {
      if (!x.success) {
        failureCodes.add(x.error.code);
      }
    });

    failureCodes.forEach((code) => {
      const causeIssue = notificationPushFailureCauseIssue(code);

      if (causeIssue) {
        issues.push(causeIssue);
      }
    });

    if (accepted.length === 0) {
      issues.unshift(
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.PROBE_DISPATCH_FAILED, NotificationHealthCheckStatus.ERROR, {
          message: 'The test notification could not be sent.',
          fix: 'Turn push notifications off and on again from this device, then send another test.',
          data: { codes: Array.from(failureCodes) }
        })
      );

      probe = untrackableNotificationHealthCheckProbe({ at: now, s: NotificationHealthCheckStatus.ERROR, tg, d: 'Could not be sent' });
    } else if (dryRun) {
      issues.unshift(
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.PROBE_DELIVERED, NotificationHealthCheckStatus.UNKNOWN, {
          message: 'The test notification was validated but not sent, because push notifications are in test mode.',
          data: { dryRun: true }
        })
      );

      probe = untrackableNotificationHealthCheckProbe({ at: now, s: NotificationHealthCheckStatus.UNKNOWN, tg, d: 'Not sent, push is in test mode' });
    } else {
      const firstMessageName = (results.find((x) => x.success) as Maybe<{ readonly messageId: string }>)?.messageId;

      issues.unshift(
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.PROBE_PENDING, NotificationHealthCheckStatus.PENDING, {
          message: 'We sent a test notification and are waiting for this browser to confirm it showed it.',
          fix: 'Keep this page open. The result appears here as soon as the notification arrives.',
          data: { dispatchedAt: now, devices: accepted.length }
        })
      );

      probe = { id: probeId, at: now, s: NotificationHealthCheckStatus.PENDING, tg, d: firstMessageName };
    }

    return { issues, probe };
  }

  return {
    supportsProbe: true,
    runHealthCheck: async (request: NotificationSendServiceHealthCheckRequest<NotificationPushDeviceId[]>): Promise<NotificationSendServiceHealthCheckResponse> => {
      const { target, uid, sendProbe, pendingProbe, probeTargets, acknowledgedProbeIds, now } = request;
      const deviceIds = target ?? [];
      const devicesById = await loadDevices(deviceIds);
      const knownDeviceIds = deviceIds.filter((x) => devicesById.has(x));
      const knownDevices = knownDeviceIds.map((x) => devicesById.get(x) as NotificationPushDevice);

      const issues: NotificationHealthCheckIssue[] = deviceDiagnostics(knownDevices, knownDeviceIds, now);
      let probe: Maybe<NotificationHealthCheckProbe>;

      if (pendingProbe) {
        const resolved = resolveNotificationPushHealthCheckProbe({ pendingProbe, acknowledgedProbeIds, now, timeoutMinutes });
        issues.push(...resolved.issues);
        probe = resolved.probe;

        if (resolved.acknowledged) {
          const probedDeviceIds = pendingProbe.tg ? pendingProbe.tg.split(',').filter((x) => devicesById.has(x)) : [];
          await stampProbeAcknowledged(probedDeviceIds, now);
        }
      } else if (sendProbe) {
        const probeDeviceIds = probeTargets?.length ? knownDeviceIds.filter((x) => probeTargets.includes(x)) : knownDeviceIds;

        if (probeDeviceIds.length === 0) {
          issues.push(
            notificationHealthCheckIssue(FcmNotificationHealthCheckIssueCode.PROBE_TARGET_NOT_FOUND, NotificationHealthCheckStatus.WARNING, {
              message: "This device isn't one of your registered push devices, so no test notification was sent.",
              fix: 'Turn push notifications on from this device first.',
              data: { requested: probeTargets?.length ?? 0 }
            })
          );
        } else {
          const response = await dispatchProbe(probeDeviceIds, devicesById, uid, now);
          issues.push(...response.issues);
          probe = response.probe;
        }
      }

      return { issues, probe };
    }
  };
}
