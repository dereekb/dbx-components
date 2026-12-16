/**
 * NotificationRedirectEntry rule check (`NOTIF_REDIRECT_ENTRY_RULE_DENIES_MISSING_ENTRY`) for `dbx_notification_m_validate_app`.
 */

import { readNotificationRedirectEntryFirestoreRulesFacts } from './extract.redirect.js';
import type { AppNotificationsInspection, Violation } from './types.js';
import { pushViolation } from './violation.js';

/**
 * Warns when the `nre` block grants reads but never lets a signed-in user read a missing entry. Skipped when no rules file is given, the
 * file cannot be read, there is no `nre` block, or the block denies reads outright.
 *
 * @param inspection - The inspection, whose workspace files carry the rules text.
 * @param violations - The mutable violation buffer.
 */
export function checkNotificationRedirectEntryFirestoreRule(inspection: AppNotificationsInspection, violations: Violation[]): void {
  const rulesFile = inspection.workspace?.firestoreRules;

  if (rulesFile) {
    const facts = readNotificationRedirectEntryFirestoreRulesFacts(rulesFile.path, rulesFile.text);

    if (facts.readable && facts.hasMatch && !facts.readDeniedOutright && !facts.allowsMissingEntryRead) {
      pushViolation(violations, {
        code: 'NOTIF_REDIRECT_ENTRY_RULE_DENIES_MISSING_ENTRY',
        severity: 'warning',
        message: `The \`match /nre/{...}\` block in \`${facts.path}\` never lets a signed-in user read a missing NotificationRedirectEntry (no \`resource == null\`), so the short link page shows its "different account" message for every expired link. Use \`allow get: if request.auth != null && (resource == null || resource.data.get('o', null) == null || <owner check>);\`.`,
        side: 'both',
        file: facts.path
      });
    }
  }
}
