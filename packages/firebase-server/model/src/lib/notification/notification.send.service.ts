import {
  type FirebaseAuthUserId,
  type NotificationSummaryIdForUidFunction,
  type NotificationMessage,
  type NotificationPushDeviceId,
  type NotificationSendEmailMessagesResult,
  type NotificationSendNotificationSummaryMessagesResult,
  type NotificationSendPushMessagesResult,
  type NotificationSendTextMessagesResult
} from '@dereekb/firebase';
import { type NotificationSendMessagesInstance } from './notification.send';
import { type NotificationEmailSendServiceHealthCheckService, type NotificationPushSendServiceHealthCheckService, type NotificationSummarySendServiceHealthCheckService, type NotificationTextSendServiceHealthCheckService } from './notification.healthcheck.service';
import { type E164PhoneNumber, type Maybe } from '@dereekb/util';

/**
 * Provides a reference to a NotificationSendService instance.
 */
export interface NotificationSendServiceRef {
  readonly notificationSendService: NotificationSendService;
}

/**
 * Abstract service that orchestrates notification delivery across multiple channels (email, SMS, notification summaries, push).
 *
 * Implementations provide the channel-specific send services and optionally a function to derive
 * {@link NotificationSummaryId} values from UIDs for in-app notification storage.
 *
 * Used by {@link NotificationServerActions} during the `sendNotification` flow to build
 * and dispatch messages to all applicable channels.
 */
export abstract class NotificationSendService {
  /**
   * NotificationSummaryIdForUidFunction if this app should/will create NotificationSummary values for each user.
   *
   * If not defined, then notifications sent to recipients with UIDs are not stored as NotificationSummary values, and the in-app
   * notification summary channel is not sent.
   */
  abstract readonly notificationSummaryIdForUidFunction?: Maybe<NotificationSummaryIdForUidFunction>;
  /**
   * NotificationEmailSendService instance, if emails are configured for this server.
   */
  abstract readonly emailSendService?: Maybe<NotificationEmailSendService>;
  /**
   * NotificationTextSendService instance, if texts are configured for this server.
   */
  abstract readonly textSendService?: Maybe<NotificationTextSendService>;
  /**
   * NotificationSummarySendService instance, if in-app notification summaries are configured for this server.
   */
  abstract readonly notificationSummarySendService?: Maybe<NotificationSummarySendService>;
  /**
   * NotificationPushSendService instance, if push notifications are configured for this server.
   *
   * Absent means push is not sent: a notification's push state (`ps`) stays `NO_TRY`, devices can't be registered, and the delivery check
   * reports push as not configured.
   */
  abstract readonly pushSendService?: Maybe<NotificationPushSendService>;
}

/**
 * Service dedicated to sending notification email messages.
 */
export interface NotificationEmailSendService {
  /**
   * Creates a NotificationSendInstance from the input messages.
   *
   * Can throw an error if the messages cannot be sent or generated properly due to a configuration error.
   */
  buildSendInstanceForEmailNotificationMessages(notificationMessages: NotificationMessage[]): Promise<NotificationSendMessagesInstance<NotificationSendEmailMessagesResult>>;
  /**
   * Optional. Contributes provider-specific diagnostics for the email channel to a notification
   * delivery health check.
   *
   * When absent, a health check reports only what it can determine from configuration and send history.
   */
  readonly healthCheckService?: Maybe<NotificationEmailSendServiceHealthCheckService>;
}

/**
 * Service dedicated to sending notification text messages.
 */
export interface NotificationTextSendService {
  /**
   * Creates a NotificationSendInstance from the input messages.
   *
   * Can throw an error if the messages cannot be sent or generated properly due to a configuration error.
   */
  buildSendInstanceForTextNotificationMessages(notificationMessages: NotificationMessage[]): Promise<NotificationSendMessagesInstance<NotificationSendTextMessagesResult>>;
  /**
   * Optional. Contributes provider-specific diagnostics for the text/SMS channel to a notification
   * delivery health check.
   *
   * When absent, a health check reports only what it can determine from configuration and send history.
   */
  readonly healthCheckService?: Maybe<NotificationTextSendServiceHealthCheckService>;
  /**
   * Optional. Texts the opt-in confirmation after a user opts in to texts, or changes the texting number they are opted in with.
   *
   * Called best-effort by `updateNotificationUser` after the update commits. No confirmation is sent when absent.
   */
  readonly sendTextOptInConfirmation?: Maybe<NotificationTextOptInConfirmationFunction>;
}

/**
 * Request for a {@link NotificationTextOptInConfirmationFunction}.
 */
export interface NotificationTextOptInConfirmationRequest {
  /**
   * The NotificationUser who opted in.
   */
  readonly uid: FirebaseAuthUserId;
  /**
   * The number to text the confirmation to.
   */
  readonly to: E164PhoneNumber;
}

/**
 * Texts an opt-in confirmation to a NotificationUser's texting number. See {@link NotificationTextSendService.sendTextOptInConfirmation}.
 */
export type NotificationTextOptInConfirmationFunction = (request: NotificationTextOptInConfirmationRequest) => Promise<NotificationSendTextMessagesResult>;

/**
 * Service dedicated to sending/updating NotificationSummary values in the system for the input messages.
 */
export interface NotificationSummarySendService {
  /**
   * Creates a NotificationSendInstance from the input messages.
   *
   * Can throw an error if the messages cannot be sent or generated properly due to a configuration error.
   */
  buildSendInstanceForNotificationSummaryMessages(notificationMessages: NotificationMessage[]): Promise<NotificationSendMessagesInstance<NotificationSendNotificationSummaryMessagesResult>>;
  /**
   * Optional. Contributes diagnostics for the in-app notification summary channel to a notification
   * delivery health check.
   *
   * When absent, a health check reports only what it can determine from configuration and send history.
   */
  readonly healthCheckService?: Maybe<NotificationSummarySendServiceHealthCheckService>;
}

/**
 * A push request: one message for one recipient, sent to each of the recipient's devices.
 *
 * A uid recipient has several devices, so push takes the device ids with each message rather than one address per message.
 */
export interface NotificationPushSendRequest {
  readonly message: NotificationMessage;
  readonly deviceIds: NotificationPushDeviceId[];
}

/**
 * Service dedicated to sending push notifications.
 */
export interface NotificationPushSendService {
  /**
   * Creates a NotificationSendInstance from the input requests.
   *
   * Can throw an error if the requests cannot be sent or generated properly due to a configuration error.
   */
  buildSendInstanceForPushNotificationMessages(requests: NotificationPushSendRequest[]): Promise<NotificationSendMessagesInstance<NotificationSendPushMessagesResult>>;
  /**
   * Optional. Contributes provider-specific diagnostics for the push channel to a notification delivery health check.
   */
  readonly healthCheckService?: Maybe<NotificationPushSendServiceHealthCheckService>;
}
