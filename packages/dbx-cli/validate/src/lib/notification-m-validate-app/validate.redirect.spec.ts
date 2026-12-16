import { describe, expect, it } from 'vitest';
import { readNotificationRedirectEntryFirestoreRulesFacts } from './extract.redirect.js';
import { checkNotificationRedirectEntryFirestoreRule } from './rules.redirect.js';
import type { AppNotificationsInspection, Violation } from './types.js';

const CODE = 'NOTIF_REDIRECT_ENTRY_RULE_DENIES_MISSING_ENTRY';

function rulesWithNreBlock(block: string): string {
  return `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /nb/{notificationBox} {
      allow read: if resourceIsOwnedByAuthOwnershipKey();
    }

    match /nre/{notificationRedirectEntry} {
${block}
    }
  }
}
`;
}

function codesFor(text: string | undefined): string[] {
  const violations: Violation[] = [];
  const inspection = { workspace: { firestoreRules: { path: 'firestore.rules', text } } } as unknown as AppNotificationsInspection;
  checkNotificationRedirectEntryFirestoreRule(inspection, violations);
  return violations.map((x) => x.code);
}

describe('NOTIF_REDIRECT_ENTRY_RULE_DENIES_MISSING_ENTRY', () => {
  it('should be clean for the demo rule', () => {
    const text = rulesWithNreBlock(`      // A short link. Opened by its id only, so list is denied.
      allow get: if request.auth != null && (resource == null || resource.data.get('o', null) == null || resourceIsOwnedByAuthOwnershipKey());
      allow list: if false;`);
    expect(codesFor(text)).toEqual([]);
  });

  it('should be clean for an admin-or-owner rule that reads missing entries', () => {
    const text = rulesWithNreBlock(`      allow get: if isAdmin() || (request.auth != null && resource == null) || resourceIsOwnedByAuthOwnershipKey();
      allow list: if false;`);
    expect(codesFor(text)).toEqual([]);
  });

  it('should warn for an owner-only rule without resource == null', () => {
    const text = rulesWithNreBlock(`      allow get: if request.auth != null && resourceIsOwnedByAuthOwnershipKey();
      allow list: if false;`);
    expect(codesFor(text)).toEqual([CODE]);
  });

  it('should warn when resource == null only appears in a comment', () => {
    const text = rulesWithNreBlock(`      // TODO: allow resource == null
      /* resource == null */
      allow read: if resourceIsOwnedByAuthOwnershipKey();`);
    expect(codesFor(text)).toEqual([CODE]);
  });

  it('should be clean when the block denies reads outright', () => {
    const text = rulesWithNreBlock(`      allow read: if false;`);
    expect(codesFor(text)).toEqual([]);
  });

  it('should be clean when there is no nre block', () => {
    const text = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /nb/{notificationBox} {
      allow read: if resourceIsOwnedByAuthOwnershipKey();
    }
  }
}
`;
    expect(codesFor(text)).toEqual([]);
  });

  it('should be clean when the rules file could not be read', () => {
    expect(codesFor(undefined)).toEqual([]);
  });

  it('should only read the nre block', () => {
    const text = `match /nre/{notificationRedirectEntry} {
  allow get: if request.auth != null && resourceIsOwnedByAuthOwnershipKey();
}
match /other/{id} {
  allow get: if resource == null;
}`;
    const facts = readNotificationRedirectEntryFirestoreRulesFacts('firestore.rules', text);
    expect(facts.hasMatch).toBe(true);
    expect(facts.readDeniedOutright).toBe(false);
    expect(facts.allowsMissingEntryRead).toBe(false);
  });
});
