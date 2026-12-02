import { describe, expect, it } from 'vitest';
import { dbxFirebasePushPromptVisibility } from './push.prompt';

const DAY = 24 * 60 * 60 * 1000;

describe('dbxFirebasePushPromptVisibility()', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('should show at zero dismissals', () => {
    expect(dbxFirebasePushPromptVisibility({ dismissals: 0, now }).show).toBe(true);
  });

  it('should hide for 14 days after the first dismissal', () => {
    const lastDismissedAt = new Date(now.getTime() - 13 * DAY);
    const result = dbxFirebasePushPromptVisibility({ dismissals: 1, lastDismissedAt, now });
    expect(result.show).toBe(false);
    expect(result.nextShowAt?.getTime()).toBe(lastDismissedAt.getTime() + 14 * DAY);
    expect(dbxFirebasePushPromptVisibility({ dismissals: 1, lastDismissedAt: new Date(now.getTime() - 14 * DAY), now }).show).toBe(true);
  });

  it('should hide for 60 days after the second dismissal', () => {
    expect(dbxFirebasePushPromptVisibility({ dismissals: 2, lastDismissedAt: new Date(now.getTime() - 59 * DAY), now }).show).toBe(false);
    expect(dbxFirebasePushPromptVisibility({ dismissals: 2, lastDismissedAt: new Date(now.getTime() - 60 * DAY), now }).show).toBe(true);
  });

  it('should never show after 3 dismissals', () => {
    expect(dbxFirebasePushPromptVisibility({ dismissals: 3, lastDismissedAt: new Date(now.getTime() - 1000 * DAY), now }).show).toBe(false);
  });

  it('should use the configured backoff', () => {
    expect(dbxFirebasePushPromptVisibility({ dismissals: 1, lastDismissedAt: new Date(now.getTime() - 2 * DAY), now, backoffDays: [1], maxDismissals: 5 }).show).toBe(true);
    expect(dbxFirebasePushPromptVisibility({ dismissals: 4, lastDismissedAt: new Date(now.getTime() - 2 * DAY), now, backoffDays: [1, 3], maxDismissals: 5 }).show).toBe(false);
  });
});
