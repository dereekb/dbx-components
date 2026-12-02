import { type Maybe } from '@dereekb/util';
import { DEFAULT_DBX_FIREBASE_PUSH_PROMPT_BACKOFF_DAYS, DEFAULT_DBX_FIREBASE_PUSH_PROMPT_MAX_DISMISSALS } from './push.config';

/**
 * Input for {@link dbxFirebasePushPromptVisibility}.
 */
export interface DbxFirebasePushPromptVisibilityInput {
  readonly dismissals: number;
  readonly lastDismissedAt?: Maybe<Date>;
  readonly now: Date;
  readonly backoffDays?: Maybe<readonly number[]>;
  readonly maxDismissals?: Maybe<number>;
}

/**
 * Result of {@link dbxFirebasePushPromptVisibility}.
 */
export interface DbxFirebasePushPromptVisibility {
  readonly show: boolean;
  /**
   * When the prompt may be shown again, while it is backed off.
   */
  readonly nextShowAt?: Maybe<Date>;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Decides whether the push prompt is shown, backing off after each dismissal and stopping after the max.
 *
 * @param input - The dismissal history.
 * @returns Whether to show the prompt, and when it may show again.
 */
export function dbxFirebasePushPromptVisibility(input: DbxFirebasePushPromptVisibilityInput): DbxFirebasePushPromptVisibility {
  const { dismissals, lastDismissedAt, now } = input;
  const backoffDays = input.backoffDays?.length ? input.backoffDays : DEFAULT_DBX_FIREBASE_PUSH_PROMPT_BACKOFF_DAYS;
  const maxDismissals = input.maxDismissals ?? DEFAULT_DBX_FIREBASE_PUSH_PROMPT_MAX_DISMISSALS;

  let result: DbxFirebasePushPromptVisibility;

  if (dismissals <= 0 || !lastDismissedAt) {
    result = { show: true };
  } else if (dismissals >= maxDismissals) {
    result = { show: false };
  } else {
    const days = backoffDays[Math.min(dismissals, backoffDays.length) - 1];
    const nextShowAt = new Date(lastDismissedAt.getTime() + days * MS_PER_DAY);
    result = nextShowAt.getTime() <= now.getTime() ? { show: true } : { show: false, nextShowAt };
  }

  return result;
}
