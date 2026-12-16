/**
 * @module notification.message
 *
 * Defines the message factory pattern for the notification system. A {@link NotificationMessageFunctionFactory}
 * creates per-recipient {@link NotificationMessageFunction} instances that produce channel-specific content
 * (email, text, push, summary) from a {@link NotificationItem}.
 *
 * The server's notification send pipeline calls these factories to expand each notification into concrete messages
 * before dispatching them through the configured delivery channels.
 */
import { type PromiseOrValue, type Building, type Maybe, type WebsiteUrl, type NameEmailPair, type ArrayOrValue, type Seconds, type EmailAddress, type E164PhoneNumber } from '@dereekb/util';
import { type ICalendarIcsString, type ICalendarMethod } from '@dereekb/date';
import { NotificationDeliveryMethod, type NotificationRecipient, type NotificationRecipientWithConfig } from './notification.config';
import { type NotificationTemplateTypeInfo, notificationTemplateTypeInfoDeliveryMethods } from './notification.details';
import { type NotificationSendFlags, type Notification, type NotificationBox } from './notification';
import { type NotificationItem, type NotificationItemMetadata } from './notification.item';
import { type DocumentDataWithIdAndKey, type FirebaseAuthUserId } from '../../common';
import { type NotificationSummaryId } from './notification.id';
import { type NotificationSendEmailMessagesResult, type NotificationSendTextMessagesResult, type NotificationSendNotificationSummaryMessagesResult, type NotificationSendPushMessagesResult } from './notification.send';
import { NOTIFICATION_PUSH_DATA_NOTIFICATION_ID_KEY, NOTIFICATION_PUSH_DATA_TEMPLATE_TYPE_KEY } from './notification.push';

/**
 * Per-recipient context passed to a {@link NotificationMessageFunction} when generating message content.
 */
export interface NotificationMessageInputContext {
  /**
   * Recipient of the notification.
   *
   * The send action sets these fields, per delivery method:
   * - `uid`: on every method, when the recipient is a user (an active box recipient or a listed recipient with a uid). Contact-only recipients have none.
   * - `n`: the recipient's name, when known.
   * - `e`: email messages only.
   * - `t`: text messages only.
   * - `s`: notification summary messages only.
   *
   * Push messages carry only `uid` and `n`; the devices come from the uid. {@link notificationMessageInputContextForDeliveryMethod} builds exactly this.
   */
  readonly recipient: NotificationRecipient;
}

/**
 * Input for {@link notificationMessageInputContextForDeliveryMethod}.
 */
export interface NotificationMessageInputContextForDeliveryMethodInput {
  /**
   * Delivery method the message is built for. Only that method's address is kept.
   */
  readonly method: NotificationDeliveryMethod;
  /**
   * The recipient's uid, when the recipient is a user.
   */
  readonly uid?: Maybe<FirebaseAuthUserId>;
  /**
   * The recipient's name.
   */
  readonly name?: Maybe<string>;
  /**
   * The recipient's email address. Kept only for {@link NotificationDeliveryMethod.EMAIL}.
   */
  readonly emailAddress?: Maybe<EmailAddress>;
  /**
   * The recipient's phone number. Kept only for {@link NotificationDeliveryMethod.TEXT}.
   */
  readonly phoneNumber?: Maybe<E164PhoneNumber>;
  /**
   * The recipient's notification summary id. Kept only for {@link NotificationDeliveryMethod.NOTIFICATION_SUMMARY}.
   */
  readonly notificationSummaryId?: Maybe<NotificationSummaryId>;
}

/**
 * Builds the {@link NotificationMessageInputContext} the send action passes to a {@link NotificationMessageFunction} for one recipient and delivery method.
 *
 * The context carries `uid` (when the recipient is a user), `n`, and only the address of the given method: `e` for email, `t` for text, `s` for
 * notification summary, and none for push. The send action uses this function for every method, so message-function specs should use it too
 * instead of hand-written contexts that can drift from what the sender passes.
 *
 * @param input - The recipient's details and the delivery method.
 * @returns The input context for the message function.
 *
 * @example
 * ```ts
 * const inputContext = notificationMessageInputContextForDeliveryMethod({ method: NotificationDeliveryMethod.TEXT, uid: 'u1', phoneNumber: '+12345678910' });
 * // { recipient: { uid: 'u1', n: undefined, t: '+12345678910' } }
 * ```
 */
export function notificationMessageInputContextForDeliveryMethod(input: NotificationMessageInputContextForDeliveryMethodInput): NotificationMessageInputContext {
  let address: Partial<NotificationRecipient>;

  switch (input.method) {
    case NotificationDeliveryMethod.EMAIL:
      address = { e: input.emailAddress };
      break;
    case NotificationDeliveryMethod.TEXT:
      address = { t: input.phoneNumber };
      break;
    case NotificationDeliveryMethod.NOTIFICATION_SUMMARY:
      address = { s: input.notificationSummaryId };
      break;
    default:
      // push: the devices come from the uid
      address = {};
      break;
  }

  return { recipient: { uid: input.uid, n: input.name, ...address } };
}

/**
 * Arbitrary key used by the sending configuration service for choosing a pre-configured entity.
 *
 * Typically used for customizing the "from" or "replyTo" addresses while maintaining a separation of concerns.
 *
 * @semanticType
 * @semanticTopic identifier
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notification
 */
export type NotificationMessageEntityKey = string;

/**
 * Arbitrary template name/key that is used to configure which template to use by the sending service.
 *
 * @semanticType
 * @semanticTopic identifier
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notification
 */
export type NotificationSendMessageTemplateName = string;

/**
 * Template configuration data for a notification message.
 *
 * This info is used by the sending service to configure the template, but is not passed directly to the template itself.
 */
export type NotificationMessageTemplateConfiguration = Record<string, unknown>;

/**
 * Template variables for a notification message.
 *
 * These variables may be directly passed to the template.
 */
export type NotificationMessageTemplateVariables = Record<string, unknown>;

/**
 * Generic notification message content.
 */
export interface NotificationMessageContent {
  /**
   * Explicit send template name to use, if applicable.
   *
   * The sending service determines how this template is used.
   */
  readonly sendTemplateName?: Maybe<NotificationSendMessageTemplateName>;
  /**
   * The key used to determine who to send it from.
   */
  readonly from?: Maybe<NotificationMessageEntityKey>;
  /**
   * The title/subject of the message for the recipient
   */
  readonly title: string;
  /**
   * The message for the recipient
   */
  readonly openingMessage?: Maybe<string>;
  /**
   * Bolded/Highlighted information
   */
  readonly boldHighlight?: Maybe<string>;
  /**
   * Second paragraph. Comes after the main message and bold content.
   */
  readonly closingMessage?: Maybe<string>;
  /**
   * The associated action.
   */
  readonly action?: Maybe<string>;
  /**
   * Url the action goes to.
   */
  readonly actionUrl?: Maybe<WebsiteUrl>;
  /**
   * Arbitrary template configuration data used by the sending service for configuration.
   */
  readonly templateConfig?: Maybe<NotificationMessageTemplateConfiguration>;
  /**
   * Arbitrary template data that may be directly passed to the template.
   */
  readonly templateVariables?: Maybe<NotificationMessageTemplateVariables>;
}

/**
 * The iTIP method a {@link NotificationMessageCalendarAttachment} may carry.
 *
 * Deliberately the whole of {@link ICalendarMethod}, including its open string branch. A notification
 * USUALLY speaks as the organizer -- PUBLISH for an informational copy, REQUEST for an invitation or an
 * update to one, ADD for extra instances of a recurring event, CANCEL to withdraw one, and DECLINECOUNTER
 * to reject a proposed change -- but an app that sends ON BEHALF of an attendee has an equally real use
 * for the attendee-to-organizer methods: REPLY to RSVP, REFRESH to ask for the latest copy, and COUNTER
 * to propose one. Narrowing to the organizer set would put that behind a library change, and closing the
 * union would also drop the `X-` extension methods {@link ICalendarMethod} intentionally leaves room for.
 *
 * The invariant worth enforcing is not WHICH method but that it agrees with the METHOD property inside
 * the payload, which no type can express -- so this alias exists to document the choice rather than to
 * constrain it.
 */
export type NotificationMessageCalendarAttachmentMethod = ICalendarMethod;

/**
 * A rendered iTIP calendar payload for a single recipient, for the sending service to bundle as a calendar
 * MIME part on the outgoing email.
 *
 * Produced by a {@link NotificationMessageCalendarAttachmentFactory} at SEND time and never stored: it is
 * not on `NotificationItem.d`, because the item is re-embedded verbatim into `NotificationSummary.n[]`
 * (capped at 1000 items) and `NotificationWeek.n[]`, which each share a single 1 MiB document — an ICS
 * blob in `d` would consume the summary's whole budget. Store the IDENTIFIERS in `d` and render the ICS
 * from the message factory, which is async and holds the notification document.
 */
export interface NotificationMessageCalendarAttachment {
  /**
   * The rendered ICS document.
   */
  readonly ics: ICalendarIcsString;
  /**
   * The iTIP method the document carries. Duplicated onto the part's Content-Type by the sending service,
   * as RFC 6047 requires, and it MUST agree with the METHOD property inside {@link ics}.
   */
  readonly method: NotificationMessageCalendarAttachmentMethod;
  /**
   * File name of the part. Defaults to "invite.ics" when the sending service is given none.
   */
  readonly filename?: Maybe<string>;
}

/**
 * The file name given to a {@link NotificationMessageCalendarAttachment} that carries none.
 */
export const DEFAULT_NOTIFICATION_MESSAGE_CALENDAR_ATTACHMENT_FILENAME = 'invite.ics';

/**
 * Input for a {@link NotificationMessageCalendarAttachmentFactory}.
 */
export interface NotificationMessageCalendarAttachmentFactoryInput {
  /**
   * The message the part is being built for.
   */
  readonly message: NotificationMessage;
  /**
   * The address the sending service has resolved for this recipient, and the address the payload's
   * ATTENDEE must name.
   *
   * Load-bearing for a REQUEST: a client only renders an invitation inline when it finds ITS OWN address
   * in the ATTENDEE, which is why the payload is built here rather than once per notification.
   */
  readonly recipient: NameEmailPair;
}

/**
 * Renders the iTIP calendar payload for one recipient of a message.
 *
 * A factory rather than a value because the payload is per-recipient and transient: it is never
 * serialized, it is only meaningful to a sending service that delivers email, and the ATTENDEE varies by
 * recipient. Deferring the render to the sending service means one of these can be built once per
 * notification, closing over the event, and the ICS is only produced for the recipients that actually
 * receive an email.
 *
 * Return `undefined` to send the email without a calendar part.
 */
export type NotificationMessageCalendarAttachmentFactory = (input: NotificationMessageCalendarAttachmentFactoryInput) => PromiseOrValue<Maybe<NotificationMessageCalendarAttachment>>;

export interface NotificationMessageEmailContent extends NotificationMessageContent {
  /**
   * Email subject. If not defined, defaults to the title.
   */
  readonly subject?: string;
  /**
   * Email action prompt. If not defined, defaults to the title.
   */
  readonly prompt?: string;
  /**
   * Entity key to send the email from.
   */
  readonly from?: Maybe<NotificationMessageEntityKey>;
  /**
   * Entity key(s) to cc.
   */
  readonly cc?: Maybe<ArrayOrValue<NotificationMessageEntityKey>>;
  /**
   * Entity key(s) to bcc.
   */
  readonly bcc?: Maybe<ArrayOrValue<NotificationMessageEntityKey>>;
  /**
   * Entity key to reply to.
   */
  readonly replyTo?: Maybe<NotificationMessageEntityKey>;
  /**
   * A name/email pair to reply to.
   *
   * If the "replyTo" is present, this value acts as a fallback if the entity key returns no match.
   */
  readonly replyToEmail?: Maybe<NameEmailPair>;
  /**
   * Renders an iTIP calendar payload to bundle onto the email as a calendar MIME part.
   *
   * Opt-in per sending service, like every other field here: a builder that does not call it simply sends
   * the email without the invite. A builder that DOES call it must give each recipient the payload names a
   * request of its own, since attachments live on the request rather than the recipient.
   */
  readonly calendarAttachmentFactory?: Maybe<NotificationMessageCalendarAttachmentFactory>;
}

export interface NotificationMessageNotificationSummaryContent {}

/**
 * Urgency of a web push, passed to the push service as the `Urgency` header.
 */
export type NotificationMessagePushUrgency = 'very-low' | 'low' | 'normal' | 'high';

/**
 * Content specific for a push notification. Every field is optional; see {@link resolveNotificationMessagePushContent} for the fallbacks.
 */
export interface NotificationMessagePushContent {
  /**
   * Notification title. Falls back to `(textContent ?? content).title`.
   */
  readonly title?: Maybe<string>;
  /**
   * Notification body. Falls back to `(textContent ?? content).openingMessage`.
   */
  readonly body?: Maybe<string>;
  /**
   * Link opened when the notification is clicked. Falls back to `(textContent ?? content).actionUrl`, then `content.actionUrl`.
   *
   * A relative link is resolved against the push service's base url. A link on another origin falls back to the base url,
   * because the browser's messaging service worker only opens same-origin links.
   */
  readonly link?: Maybe<WebsiteUrl>;
  /**
   * Icon url. Falls back to the push service's default icon.
   */
  readonly icon?: Maybe<WebsiteUrl>;
  /**
   * Large image url.
   */
  readonly image?: Maybe<WebsiteUrl>;
  /**
   * Tag that replaces an earlier notification with the same tag instead of stacking.
   */
  readonly tag?: Maybe<string>;
  /**
   * Extra string data delivered with the push. The library's own keys (`dbxNid`, `dbxType`) win over keys with the same name.
   */
  readonly data?: Maybe<Record<string, string>>;
  /**
   * How long the push service keeps an undelivered push, in seconds. Falls back to the push service's default.
   */
  readonly ttl?: Maybe<Seconds>;
  /**
   * Push urgency. Falls back to the push service's default.
   */
  readonly urgency?: Maybe<NotificationMessagePushUrgency>;
}

/**
 * Flags controlling whether a generated {@link NotificationMessage} should be delivered.
 */
export enum NotificationMessageFlag {
  /**
   * Normal delivery — message has content and should be sent.
   */
  NONE = 0,
  /**
   * Message factory produced no content for this recipient. Delivery is skipped.
   */
  NO_CONTENT = 1,
  /**
   * Explicitly suppress delivery. Used when the factory determines the notification should not be sent.
   */
  DO_NOT_SEND = 2
}

/**
 * Expanded notification content for a single recipient, produced by a {@link NotificationMessageFunction}.
 *
 * Contains the base content plus optional channel-specific overrides for email, text, and notification summary.
 * The `flag` field can suppress delivery if the factory determined no content or opted out.
 */
export interface NotificationMessage<D extends NotificationItemMetadata = {}> {
  /**
   * Delivery control flag. When set to `NO_CONTENT` or `DO_NOT_SEND`, this message is skipped.
   */
  readonly flag?: NotificationMessageFlag | undefined;
  /**
   * Associated item used to generate the content.
   *
   * Is required for sending NotificationSummary messages.
   */
  readonly item?: NotificationItem<D>;
  /**
   * The input context used to generate the message.
   */
  readonly inputContext: NotificationMessageInputContext;
  /**
   * The output content.
   */
  readonly content: NotificationMessageContent;
  /**
   * Content specific for an email.
   */
  readonly emailContent?: NotificationMessageEmailContent | undefined;
  /**
   * Content specific for a text.
   */
  readonly textContent?: NotificationMessageContent | undefined;
  /**
   * Content specific for notification summaries.
   */
  readonly notificationSummaryContent?: NotificationMessageNotificationSummaryContent | undefined;
  /**
   * Content specific for a push notification.
   */
  readonly pushContent?: NotificationMessagePushContent | undefined;
}

/**
 * Configuration input for a {@link NotificationMessageFunctionFactory}, providing the notification context
 * needed to create a per-recipient message function.
 */
export interface NotificationMessageFunctionFactoryConfig<D extends NotificationItemMetadata = {}> {
  /**
   * The notification item containing content and metadata.
   */
  readonly item: NotificationItem<D>;
  /**
   * Parent NotificationBox context (model key for the box's associated model).
   */
  readonly notificationBox: Pick<NotificationBox, 'm'>;
  /**
   * Full Notification document data with its Firestore ID and key.
   */
  readonly notification: DocumentDataWithIdAndKey<Notification>;
}

/**
 * Async factory that creates a {@link NotificationMessageFunction} for a specific notification.
 *
 * Registered per-template-type in the application's notification configuration. The server calls this
 * factory once per notification, then invokes the returned function once per recipient.
 */
export type NotificationMessageFunctionFactory<D extends NotificationItemMetadata = {}> = (config: NotificationMessageFunctionFactoryConfig<D>) => Promise<NotificationMessageFunction>;

/**
 * Details passed to {@link NotificationMessageFunctionExtras} lifecycle callbacks after a send attempt.
 */
export interface NotificationMessageFunctionExtrasCallbackDetails {
  readonly success: boolean;
  readonly updatedSendFlags: NotificationSendFlags;
  readonly sendEmailsResult?: Maybe<NotificationSendEmailMessagesResult>;
  readonly sendTextsResult?: Maybe<NotificationSendTextMessagesResult>;
  readonly sendNotificationSummaryResult?: Maybe<NotificationSendNotificationSummaryMessagesResult>;
  readonly sendPushNotificationsResult?: Maybe<NotificationSendPushMessagesResult>;
}

/**
 * Callback function invoked by the send pipeline with delivery results.
 */
export type NotificationMessageFunctionExtrasCallbackFunction = (callbackDetails: NotificationMessageFunctionExtrasCallbackDetails) => PromiseOrValue<unknown>;

/**
 * Optional extensions attached to a {@link NotificationMessageFunction} to customize delivery behavior.
 *
 * Allows message factories to inject additional recipients and hook into the send lifecycle
 * for side effects like logging, analytics, or cascading updates.
 */
export interface NotificationMessageFunctionExtras {
  /**
   * Additional recipients appended to every notification using this message function.
   * Useful for always-CC recipients like admin accounts or audit logs.
   */
  readonly globalRecipients?: Maybe<NotificationRecipientWithConfig[]>;
  /**
   * Maximum number of distinct people the notification may reach after recipient expansion.
   *
   * People are counted across every channel (email, text, notification summary), so one person reached by
   * text and in-app counts once. When the expanded recipients exceed this limit nothing is sent on any channel
   * and every channel's send state is set to `NotificationSendState.NO_TRY`.
   *
   * Use this for message functions whose content must only ever reach a single person (or a small fixed group).
   */
  readonly maxRecipients?: Maybe<number>;
  /**
   * Called after each send attempt (whether successful or not) with the delivery results.
   */
  readonly onSendAttempted?: NotificationMessageFunctionExtrasCallbackFunction;
  /**
   * Called when all channels have completed delivery and the notification is marked done.
   */
  readonly onSendSuccess?: NotificationMessageFunctionExtrasCallbackFunction;
}

/**
 * Core message generation function that produces a {@link NotificationMessage} for a single recipient.
 */
export type NotificationMessageFunctionWithoutExtras = (inputContext: NotificationMessageInputContext) => Promise<NotificationMessage>;

/**
 * Combined message function type: a callable that generates per-recipient content,
 * plus optional {@link NotificationMessageFunctionExtras} for delivery customization.
 *
 * Created by {@link notificationMessageFunction} or returned from a {@link NotificationMessageFunctionFactory}.
 */
export type NotificationMessageFunction = NotificationMessageFunctionWithoutExtras & NotificationMessageFunctionExtras;

/**
 * Creates a {@link NotificationMessageFunction} by attaching optional {@link NotificationMessageFunctionExtras}
 * (global recipients, lifecycle callbacks) to a base message generation function.
 *
 * @param fn - Base function that generates message content per recipient.
 * @param extras - Optional delivery customization (global recipients, send callbacks)
 * @returns A {@link NotificationMessageFunction} with the extras attached.
 *
 * @example
 * ```ts
 * const msgFn = notificationMessageFunction(
 *   async (ctx) => ({
 *     inputContext: ctx,
 *     content: { title: 'New comment', openingMessage: 'Someone commented on your post' }
 *   }),
 *   { globalRecipients: [adminRecipient] }
 * );
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function notificationMessageFunction(fn: NotificationMessageFunctionWithoutExtras, extras?: NotificationMessageFunctionExtras): NotificationMessageFunction {
  if (extras) {
    const fnWithExtras = fn as Building<NotificationMessageFunction>;
    fnWithExtras.globalRecipients = extras.globalRecipients;
    fnWithExtras.maxRecipients = extras.maxRecipients;
    fnWithExtras.onSendAttempted = extras.onSendAttempted;
    fnWithExtras.onSendSuccess = extras.onSendSuccess;
    fn = fnWithExtras as NotificationMessageFunction;
  }

  return fn;
}

/**
 * Creates a {@link NotificationMessageFunctionFactory} that always returns `NO_CONTENT` messages.
 *
 * Useful as a placeholder factory for template types that should not produce deliverable content.
 *
 * @returns A factory that produces no-content message functions.
 *
 * @example
 * ```ts
 * const factory = noContentNotificationMessageFunctionFactory();
 * const msgFn = await factory(config);
 * const msg = await msgFn(inputContext);
 * // msg.flag === NotificationMessageFlag.NO_CONTENT
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function noContentNotificationMessageFunctionFactory<D extends NotificationItemMetadata = {}>(): NotificationMessageFunctionFactory<D> {
  return async (_config: NotificationMessageFunctionFactoryConfig<D>) => {
    // const { item } = config;
    return async (inputContext: NotificationMessageInputContext) => {
      const result: NotificationMessage = {
        flag: NotificationMessageFlag.NO_CONTENT,
        inputContext,
        content: {
          title: 'n/a'
        }
      };

      return result;
    };
  };
}

/**
 * Returns the delivery methods that a message has channel-specific content for, but that its template type does not list in
 * `userConfigurableDeliveryMethods` or `forcedDeliveryMethods`. For example, `textContent` returned for a template type that is not SMS-ready
 * (does not list TEXT).
 *
 * The shared `content` is used by every delivery method, so only `emailContent`, `textContent`, `notificationSummaryContent` and `pushContent` are checked.
 *
 * @param message - The message returned by a {@link NotificationMessageFunction}.
 * @param templateTypeInfo - The info of the message's template type.
 * @returns The delivery methods the message has content for that the template type does not list, in canonical order.
 */
export function notificationMessageUnlistedDeliveryMethods(message: Pick<NotificationMessage, 'emailContent' | 'textContent' | 'notificationSummaryContent' | 'pushContent'>, templateTypeInfo: Pick<NotificationTemplateTypeInfo, 'userConfigurableDeliveryMethods' | 'forcedDeliveryMethods'>): NotificationDeliveryMethod[] {
  const listed = new Set(notificationTemplateTypeInfoDeliveryMethods(templateTypeInfo));
  const contentDeliveryMethods: [unknown, NotificationDeliveryMethod][] = [
    [message.emailContent, NotificationDeliveryMethod.EMAIL],
    [message.textContent, NotificationDeliveryMethod.TEXT],
    [message.notificationSummaryContent, NotificationDeliveryMethod.NOTIFICATION_SUMMARY],
    [message.pushContent, NotificationDeliveryMethod.PUSH]
  ];

  return contentDeliveryMethods.filter(([content, method]) => content != null && !listed.has(method)).map(([, method]) => method);
}

// MARK: Push
/**
 * Default time to live for a push, in seconds (1 day). Notifications are time-sensitive, so an undelivered push expires.
 */
export const DEFAULT_NOTIFICATION_PUSH_TTL_SECONDS: Seconds = 86400;

/**
 * Default urgency for a push.
 */
export const DEFAULT_NOTIFICATION_PUSH_URGENCY: NotificationMessagePushUrgency = 'normal';

/**
 * Configuration for {@link resolveNotificationMessagePushContent}.
 */
export interface ResolveNotificationMessagePushContentConfig {
  /**
   * The app's base url. Relative links resolve against it, and links on another origin fall back to it.
   */
  readonly baseUrl: WebsiteUrl;
  /**
   * Icon used when the message has none.
   */
  readonly defaultIcon?: Maybe<WebsiteUrl>;
  /**
   * Time to live used when the message has none. Defaults to {@link DEFAULT_NOTIFICATION_PUSH_TTL_SECONDS}.
   */
  readonly defaultTtl?: Maybe<Seconds>;
  /**
   * Urgency used when the message has none. Defaults to {@link DEFAULT_NOTIFICATION_PUSH_URGENCY}.
   */
  readonly defaultUrgency?: Maybe<NotificationMessagePushUrgency>;
}

/**
 * Push content with every fallback applied, ready to be turned into a push service message.
 */
export interface ResolvedNotificationMessagePushContent {
  readonly title: string;
  readonly body?: Maybe<string>;
  /**
   * Absolute link on the base url's origin.
   */
  readonly link: WebsiteUrl;
  readonly icon?: Maybe<WebsiteUrl>;
  readonly image?: Maybe<WebsiteUrl>;
  readonly tag?: Maybe<string>;
  /**
   * The message's `pushContent.data` plus the notification id (`dbxNid`) and template type (`dbxType`) when the message has an item.
   */
  readonly data: Record<string, string>;
  readonly ttl: Seconds;
  readonly urgency: NotificationMessagePushUrgency;
}

/**
 * Resolves a link for a push: relative links resolve against the base url, and links on another origin (or invalid links) fall back to the base url.
 *
 * @param link - The link to resolve.
 * @param baseUrl - The app's base url.
 * @returns An absolute link on the base url's origin.
 */
export function resolveNotificationPushLink(link: Maybe<string>, baseUrl: WebsiteUrl): WebsiteUrl {
  let result: WebsiteUrl = baseUrl;

  if (link) {
    try {
      const base = new URL(baseUrl);
      const resolved = new URL(link, base);

      if (resolved.origin === base.origin) {
        result = resolved.toString();
      }
    } catch {
      // invalid link: use the base url
    }
  }

  return result;
}

/**
 * Resolves the content of a push for a message.
 *
 * Mirrors how texts read `textContent ?? content`:
 * - `title`: `pushContent.title`, else `(textContent ?? content).title`
 * - `body`: `pushContent.body`, else `(textContent ?? content).openingMessage`
 * - `link`: `pushContent.link`, else `(textContent ?? content).actionUrl`, else `content.actionUrl`; resolved with {@link resolveNotificationPushLink}
 *
 * @param message - The message to push.
 * @param config - The base url and defaults.
 * @returns The resolved push content.
 */
export function resolveNotificationMessagePushContent(message: Pick<NotificationMessage, 'content' | 'textContent' | 'pushContent' | 'item'>, config: ResolveNotificationMessagePushContentConfig): ResolvedNotificationMessagePushContent {
  const { baseUrl, defaultIcon, defaultTtl, defaultUrgency } = config;
  const { content, textContent, pushContent, item } = message;
  const fallbackContent = textContent ?? content;

  const data: Record<string, string> = { ...pushContent?.data };

  if (item) {
    data[NOTIFICATION_PUSH_DATA_NOTIFICATION_ID_KEY] = item.id;
    data[NOTIFICATION_PUSH_DATA_TEMPLATE_TYPE_KEY] = item.t;
  }

  return {
    title: pushContent?.title || fallbackContent.title,
    body: pushContent?.body ?? fallbackContent.openingMessage,
    link: resolveNotificationPushLink(pushContent?.link ?? fallbackContent.actionUrl ?? content.actionUrl, baseUrl),
    icon: pushContent?.icon ?? defaultIcon,
    image: pushContent?.image,
    tag: pushContent?.tag,
    data,
    ttl: pushContent?.ttl ?? defaultTtl ?? DEFAULT_NOTIFICATION_PUSH_TTL_SECONDS,
    urgency: pushContent?.urgency ?? defaultUrgency ?? DEFAULT_NOTIFICATION_PUSH_URGENCY
  };
}
