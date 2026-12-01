/**
 * @module fcm.memory
 *
 * In-memory {@link FcmSender} for tests. There is no FCM emulator, so specs swap this in to see what would have been sent
 * and to script FCM's responses.
 */
import { type Maybe } from '@dereekb/util';
import { type FcmMessage, type FcmSender, type FcmSendOptions, type FcmSendResult } from '@dereekb/firebase-server';

/**
 * A message recorded by a {@link MemoryFcmSender}.
 */
export interface MemoryFcmSenderSentMessage {
  readonly message: FcmMessage;
  readonly dryRun: boolean;
}

/**
 * Decides the result for one message.
 */
export type MemoryFcmSenderResponseFunction = (message: FcmMessage, index: number) => FcmSendResult;

/**
 * An in-memory {@link FcmSender} that records every message and answers with a configurable result.
 */
export interface MemoryFcmSender extends FcmSender {
  /**
   * Every message sent since the last {@link reset}, in send order.
   */
  readonly sent: MemoryFcmSenderSentMessage[];
  /**
   * Sets how the sender answers. Defaults to success with a fake message name.
   */
  respondWith(fn: Maybe<MemoryFcmSenderResponseFunction>): void;
  /**
   * Clears the recorded messages and restores the default response.
   */
  reset(): void;
}

/**
 * Creates a {@link MemoryFcmSender}.
 *
 * @returns The sender.
 */
export function memoryFcmSender(): MemoryFcmSender {
  const sent: MemoryFcmSenderSentMessage[] = [];
  let count = 0;

  const defaultResponse: MemoryFcmSenderResponseFunction = () => {
    count += 1;
    return { success: true, messageId: `projects/memory/messages/${count}` };
  };

  let respond: MemoryFcmSenderResponseFunction = defaultResponse;

  return {
    sent,
    respondWith(fn) {
      respond = fn ?? defaultResponse;
    },
    reset() {
      sent.splice(0, sent.length);
      respond = defaultResponse;
    },
    async send(messages: FcmMessage[], options?: Maybe<FcmSendOptions>) {
      const dryRun = Boolean(options?.dryRun);
      return messages.map((message, i) => {
        sent.push({ message, dryRun });
        return respond(message, i);
      });
    }
  };
}
