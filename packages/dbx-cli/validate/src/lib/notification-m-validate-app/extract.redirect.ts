/**
 * Reads the NotificationRedirectEntry (`nre`) firestore rule facts for `NOTIF_REDIRECT_ENTRY_RULE_DENIES_MISSING_ENTRY`.
 *
 * A text heuristic on the comment-stripped rules: it never evaluates rule conditions.
 */

/**
 * Facts about the `match /nre/{...}` block of a rules file.
 */
export interface ExtractedNotificationRedirectEntryFirestoreRules {
  /**
   * Workspace-relative path of the rules file.
   */
  readonly path: string;
  /**
   * Whether the rules file could be read.
   */
  readonly readable: boolean;
  /**
   * Whether the file has a `match /nre/{...}` block.
   */
  readonly hasMatch: boolean;
  /**
   * Whether the block has no `allow get` / `allow read` whose condition is anything but literally `false`.
   */
  readonly readDeniedOutright: boolean;
  /**
   * Whether the block's text contains `resource == null` (or `null == resource`).
   */
  readonly allowsMissingEntryRead: boolean;
}

/**
 * Matches the opening of an explicit `match /nre/{...} {` block in comment-stripped rules text.
 */
const NRE_RULE_MATCH_REGEX = /match\s+\/nre\/\{[^}]+\}\s*\{/;

/**
 * Matches an `allow` statement that grants `get` or `read`, capturing its condition (up to the `;`).
 */
const NRE_ALLOW_READ_REGEX = /allow\s+([a-z,\s]+?)\s*(?::\s*if\s+([^;]*))?;/g;

/**
 * Matches a missing-document check.
 */
const RESOURCE_IS_NULL_REGEX = /resource\s*==\s*null|null\s*==\s*resource/;

/**
 * Reads the `nre` rule facts from a `firestore.rules` text.
 *
 * @param path - Workspace-relative path of the rules file.
 * @param text - The file's text, or `undefined` when it could not be read.
 * @returns The rules facts.
 */
export function readNotificationRedirectEntryFirestoreRulesFacts(path: string, text: string | undefined): ExtractedNotificationRedirectEntryFirestoreRules {
  const stripped = text?.replaceAll(/\/\*[\s\S]*?\*\//g, '').replaceAll(/\/\/[^\n]*/g, '');
  const block = stripped === undefined ? undefined : nreBlockText(stripped);
  let readDeniedOutright = true;

  if (block !== undefined) {
    for (const match of block.matchAll(NRE_ALLOW_READ_REGEX)) {
      const methods = match[1].split(',').map((x) => x.trim());
      const condition = (match[2] ?? 'true').trim();

      if ((methods.includes('get') || methods.includes('read')) && condition !== 'false') {
        readDeniedOutright = false;
      }
    }
  }

  return {
    path,
    readable: text !== undefined,
    hasMatch: block !== undefined,
    readDeniedOutright,
    allowsMissingEntryRead: block !== undefined && RESOURCE_IS_NULL_REGEX.test(block)
  };
}

/**
 * Returns the body of the `match /nre/{...} { ... }` block, matching braces.
 *
 * @param stripped - Comment-stripped rules text.
 * @returns The block body, or `undefined` when there is no block.
 */
function nreBlockText(stripped: string): string | undefined {
  const match = NRE_RULE_MATCH_REGEX.exec(stripped);
  let result: string | undefined;

  if (match) {
    const start = match.index + match[0].length;
    let depth = 1;
    let i = start;

    while (i < stripped.length && depth > 0) {
      const c = stripped[i];

      if (c === '{') {
        depth += 1;
      } else if (c === '}') {
        depth -= 1;
      }

      i += 1;
    }

    result = stripped.substring(start, depth === 0 ? i - 1 : i);
  }

  return result;
}
