import { type BrowserAgentInfo } from '@dereekb/browser';
import { type Maybe } from '@dereekb/util';

/**
 * A place in the app where push is offered, such as `notification-settings`.
 */
export type DbxFirebasePushPlacement = string;

export const DBX_FIREBASE_PUSH_PROMPT_SHOWN_ANALYTICS_EVENT = 'Push Prompt Shown';
export const DBX_FIREBASE_PUSH_PROMPT_ACCEPTED_ANALYTICS_EVENT = 'Push Prompt Accepted';
export const DBX_FIREBASE_PUSH_PROMPT_DISMISSED_ANALYTICS_EVENT = 'Push Prompt Dismissed';
export const DBX_FIREBASE_PUSH_PERMISSION_DENIED_ANALYTICS_EVENT = 'Push Permission Denied';
export const DBX_FIREBASE_PUSH_ENABLED_ANALYTICS_EVENT = 'Push Enabled';
export const DBX_FIREBASE_PUSH_DISABLED_ANALYTICS_EVENT = 'Push Disabled';

/**
 * Data sent with every push analytics event.
 */
export interface DbxFirebasePushAnalyticsEventData {
  readonly placement?: DbxFirebasePushPlacement;
  readonly os: string;
  readonly browser: string;
  readonly device: string;
  readonly standalone: boolean;
}

/**
 * Builds the data sent with a push analytics event.
 *
 * @param placement - Where push was offered.
 * @param agentInfo - The current browser's agent info.
 * @returns The event data.
 */
export function dbxFirebasePushAnalyticsEventData(placement: Maybe<DbxFirebasePushPlacement>, agentInfo: BrowserAgentInfo): DbxFirebasePushAnalyticsEventData {
  const data: DbxFirebasePushAnalyticsEventData = {
    os: agentInfo.os,
    browser: agentInfo.browser,
    device: agentInfo.device,
    standalone: agentInfo.isStandalone
  };

  return placement ? { ...data, placement } : data;
}
