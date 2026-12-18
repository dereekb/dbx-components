/**
 * @module notification.send.memory
 *
 * In-memory email and text send services for send-path specs. Message functions still run; nothing leaves the process.
 */
import { type E164PhoneNumber, type EmailAddress, filterMaybeArrayValues } from '@dereekb/util';
import { type NotificationMessage } from '@dereekb/firebase';
import { type NotificationEmailSendService, type NotificationTextSendService } from '@dereekb/firebase-server/model';

/**
 * A send service that records every message it is asked to send.
 */
export interface MemoryNotificationSendService<S> {
  /**
   * The send service to swap onto a `NotificationSendService`.
   */
  readonly service: S;
  /**
   * Every message the service sent since the last {@link reset}, in send order.
   */
  readonly messages: NotificationMessage[];
  /**
   * Clears the recorded messages.
   */
  reset(): void;
}

/**
 * An in-memory {@link NotificationTextSendService}.
 */
export type MemoryNotificationTextSendService = MemoryNotificationSendService<NotificationTextSendService>;

/**
 * An in-memory {@link NotificationEmailSendService}.
 */
export type MemoryNotificationEmailSendService = MemoryNotificationSendService<NotificationEmailSendService>;

/**
 * Creates an in-memory text send service that records every message and reports each `inputContext.recipient.t` as sent.
 *
 * Swap it onto the app's `NotificationSendService` for a spec, and restore the original afterward:
 *
 * @returns The service and the messages it recorded.
 *
 * @example
 * ```ts
 * let texts: MemoryNotificationTextSendService;
 * let originalTextSendService: Maybe<NotificationTextSendService>;
 *
 * beforeEach(() => {
 *   texts = memoryNotificationTextSendService();
 *   originalTextSendService = f.notificationSendService.textSendService;
 *   (f.notificationSendService as { textSendService: Maybe<NotificationTextSendService> }).textSendService = texts.service;
 * });
 *
 * afterEach(() => {
 *   (f.notificationSendService as { textSendService: Maybe<NotificationTextSendService> }).textSendService = originalTextSendService;
 * });
 * ```
 */
export function memoryNotificationTextSendService(): MemoryNotificationTextSendService {
  const messages: NotificationMessage[] = [];

  const service: NotificationTextSendService = {
    async buildSendInstanceForTextNotificationMessages(input: NotificationMessage[]) {
      return async () => {
        messages.push(...input);
        return { success: filterMaybeArrayValues(input.map((x) => x.inputContext.recipient.t)) as E164PhoneNumber[], failed: [], ignored: [] };
      };
    }
  };

  return {
    service,
    messages,
    reset() {
      messages.length = 0;
    }
  };
}

/**
 * Creates an in-memory email send service that records every message and reports each `inputContext.recipient.e` as sent.
 *
 * Swap it onto the app's `NotificationSendService` the same way as {@link memoryNotificationTextSendService}, using `emailSendService`.
 *
 * @returns The service and the messages it recorded.
 */
export function memoryNotificationEmailSendService(): MemoryNotificationEmailSendService {
  const messages: NotificationMessage[] = [];

  const service: NotificationEmailSendService = {
    async buildSendInstanceForEmailNotificationMessages(input: NotificationMessage[]) {
      return async () => {
        messages.push(...input);
        return { success: filterMaybeArrayValues(input.map((x) => x.inputContext.recipient.e)) as EmailAddress[], failed: [], ignored: [] };
      };
    }
  };

  return {
    service,
    messages,
    reset() {
      messages.length = 0;
    }
  };
}
