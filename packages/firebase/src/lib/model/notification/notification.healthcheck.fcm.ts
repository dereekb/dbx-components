/**
 * @module notification.healthcheck.fcm
 *
 * Issue codes emitted by the Firebase Cloud Messaging (FCM) push health check.
 *
 * These live here, rather than next to the server-side check that emits them, so a browser can ship a
 * first-class presentation for each code without re-declaring the strings. The check itself stays in
 * `@dereekb/firebase-server/model` (`notificationPushSendServiceHealthCheckService`) and imports these codes from here.
 */

/**
 * Issue codes emitted by the FCM push health check.
 *
 * These are FCM-specific and sit alongside the library's own
 * {@link KnownNotificationHealthCheckIssueCode} values.
 */
export enum FcmNotificationHealthCheckIssueCode {
  /**
   * FCM reported the device as unregistered (the browser unsubscribed, or its installation expired). The device was removed.
   */
  DEVICE_UNREGISTERED = 'fcmDeviceUnregistered',
  /**
   * The device was registered under a different Firebase project (e.g. a preview build) than the one sending. The device was removed.
   */
  SENDER_MISMATCH = 'fcmSenderMismatch',
  /**
   * The most recent push to the device failed after its last successful push.
   */
  DEVICE_FAILING = 'fcmDeviceFailing',
  /**
   * FCM rejected the server's credentials or the web push credentials. Pushes fail for everyone until it is fixed.
   */
  CREDENTIAL_ERROR = 'fcmCredentialError',
  /**
   * The FCM sending quota was exceeded. Pushes resume once the quota recovers.
   */
  QUOTA_EXCEEDED = 'fcmQuotaExceeded',
  /**
   * FCM accepted the test push, but the browser did not confirm it showed it before the probe timed out.
   */
  PROBE_NOT_ACKNOWLEDGED = 'fcmProbeNotAcknowledged',
  /**
   * The requested probe targets name none of the user's devices, so no test push was sent.
   */
  PROBE_TARGET_NOT_FOUND = 'fcmProbeTargetNotFound',
  /**
   * A recent push to one of the user's devices was accepted by FCM.
   */
  RECENT_DELIVERY_SUCCESS = 'fcmRecentDeliverySuccess'
}
