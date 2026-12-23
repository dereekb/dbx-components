import { type Maybe } from '@dereekb/util';
import { type FirestoreModelId, type FirestoreModelKey, type TwoWayFlatFirestoreModelKey, FIRESTORE_COLLECTION_NAME_SEPARATOR, twoWayFlatFirestoreModelKey } from '../../common';

/**
 * @module notetree.id
 *
 * Identity types and id helpers for the NoteTree model.
 *
 * A NoteTree's id IS its owner's two-way flat key (`gb/abc` → `gb_abc`, `sg/abc/sgs/def` → `sg_abc_sgs_def`), the same
 * mechanism {@link NotificationBox} uses. Security rules recover the owner's ids by splitting the `{noteTree}` path
 * variable on `_`, which is why no segment of an owner key may contain `_`.
 */

/**
 * Separator between the segments of a two-way flat key. Also the separator between a single note's type code and
 * its subject's flat key.
 */
export const NOTE_TREE_ID_SEPARATOR = '_';

/**
 * Firestore document id of a NoteTree: the owner's {@link TwoWayFlatFirestoreModelKey}.
 */
export type NoteTreeId = TwoWayFlatFirestoreModelKey;

/**
 * Full Firestore key of a NoteTree (`nt/<noteTreeId>`).
 */
export type NoteTreeKey = FirestoreModelKey;

/**
 * Firestore document id of a NoteTreePeriod. Always the period's {@link NoteTreePeriodCode}.
 */
export type NoteTreePeriodId = NoteTreePeriodCode;

/**
 * Firestore document id of a NoteTreeNote.
 *
 * Single-mode notes use the deterministic {@link noteTreeSingleNoteId}; thread notes use auto ids.
 */
export type NoteTreeNoteId = FirestoreModelId;

/**
 * Full Firestore key of a NoteTreeNote (`nt/<noteTreeId>/ntn/<noteId>`).
 */
export type NoteTreeNoteKey = FirestoreModelKey;

/**
 * Full key of the model a note is attached to (its "subject"). Always an even number of segments.
 */
export type NoteTreeSubjectKey = FirestoreModelKey;

/**
 * Collection path prefix of a subject key: everything before its last `/` (`gb/abc/gbe/xyz` → `gb/abc/gbe`).
 *
 * Stored once per period doc in its append-only `k` table, so the packed subject entries only carry the index and id.
 *
 * @semanticType
 * @semanticTopic identifier
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notetree
 */
export type NoteTreeSubjectKeyPrefix = string;

/**
 * Single-character code of a note type registered on a tree config. Matches {@link NOTE_TREE_NOTE_TYPE_CODE_REGEX}.
 *
 * Also a key of a period doc's `g` map, so it can never contain `.`.
 *
 * @semanticType
 * @semanticTopic identifier
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notetree
 */
export type NoteTreeNoteTypeCode = string;

/**
 * Code of a note period: `yyyy-MM` for month periods, or the string form of a YearWeekCode (e.g. `'202647'`) for week periods.
 *
 * @semanticType
 * @semanticTopic identifier
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notetree
 */
export type NoteTreePeriodCode = string;

/**
 * Packed list of the subjects of one note type that have notes in a period: comma-separated `<prefixIdx>:<id>[.<count>]`
 * entries, where `prefixIdx` indexes the period's `k` table and `count` is written only when it is not 1.
 *
 * @example '0:uidA,0:uidB.3,1:xyz'
 *
 * @semanticType
 * @semanticTopic string
 * @semanticTopic dereekb-firebase:notetree
 */
export type NoteTreePackedSubjects = string;

/**
 * Pattern every {@link NoteTreeNoteTypeCode} must match: exactly one ASCII letter or digit.
 */
export const NOTE_TREE_NOTE_TYPE_CODE_REGEX = /^[a-zA-Z0-9]$/;

/**
 * Characters a subject's id (its last key segment) may not contain. They separate the packed subject entries in a
 * period doc (`<prefixIdx>:<id>[.<count>]`, joined by `,`).
 */
export const NOTE_TREE_SUBJECT_ID_RESERVED_CHARACTERS: readonly string[] = [',', ':', '.'];

/**
 * Returns true when the input is a valid {@link NoteTreeNoteTypeCode}.
 *
 * @param input - The candidate code.
 * @returns Whether the input is exactly one ASCII letter or digit.
 */
export function isNoteTreeNoteTypeCode(input: string): input is NoteTreeNoteTypeCode {
  return NOTE_TREE_NOTE_TYPE_CODE_REGEX.test(input);
}

/**
 * Splits a model key into its segments and returns them only when it has an even, non-zero count of non-empty segments.
 *
 * @param key - The key to split.
 * @returns The segments, or undefined when the key is not a well-formed model key.
 */
function noteTreeModelKeySegments(key: string): Maybe<string[]> {
  const segments = key.split(FIRESTORE_COLLECTION_NAME_SEPARATOR);
  const isValid = segments.length >= 2 && segments.length % 2 === 0 && segments.every((x) => x.length > 0);
  return isValid ? segments : undefined;
}

/**
 * Returns true when the key can own a NoteTree: an even number of non-empty segments, none containing `_`.
 *
 * An `_` would break both the security rules' split of the tree id and the round trip back to the owner key. Auto ids
 * and Firebase uids never contain one, but collection names can (e.g. `oidc_e`).
 *
 * @param ownerKey - The candidate owner key.
 * @returns Whether a NoteTree can be keyed by this owner.
 */
export function isValidNoteTreeOwnerKey(ownerKey: FirestoreModelKey): boolean {
  const segments = noteTreeModelKeySegments(ownerKey);
  return segments?.every((x) => !x.includes(NOTE_TREE_ID_SEPARATOR)) ?? false;
}

/**
 * Returns the {@link NoteTreeId} of the tree owned by the given model.
 *
 * @param ownerKey - The owner's model key.
 * @returns The owner's two-way flat key.
 * @throws {Error} When the owner key fails {@link isValidNoteTreeOwnerKey}.
 *
 * @example
 * ```ts
 * noteTreeIdForOwner('sg/abc/sgs/def'); // 'sg_abc_sgs_def'
 * ```
 */
export function noteTreeIdForOwner(ownerKey: FirestoreModelKey): NoteTreeId {
  if (!isValidNoteTreeOwnerKey(ownerKey)) {
    throw new Error(`noteTreeIdForOwner(): invalid NoteTree owner key "${ownerKey}". Owner keys need an even number of non-empty segments, none containing "${NOTE_TREE_ID_SEPARATOR}".`);
  }

  return twoWayFlatFirestoreModelKey(ownerKey);
}

/**
 * Recovers the owner's model key from a {@link NoteTreeId}.
 *
 * Throws on an odd segment count: a trailing odd segment is reserved for a possible future "kind" suffix (a second
 * tree per owner), so today such an id is invalid rather than silently misread.
 *
 * @param noteTreeId - The tree id.
 * @returns The owner's model key.
 * @throws {Error} When the id does not decode to a valid owner key.
 *
 * @example
 * ```ts
 * inferNoteTreeOwnerKey('gb_abc'); // 'gb/abc'
 * ```
 */
export function inferNoteTreeOwnerKey(noteTreeId: NoteTreeId): FirestoreModelKey {
  const segments = noteTreeModelKeySegments(noteTreeId.split(NOTE_TREE_ID_SEPARATOR).join(FIRESTORE_COLLECTION_NAME_SEPARATOR));

  if (segments == null) {
    throw new Error(`inferNoteTreeOwnerKey(): "${noteTreeId}" is not a NoteTree id. Expected an even number of non-empty "${NOTE_TREE_ID_SEPARATOR}"-separated segments.`);
  }

  return segments.join(FIRESTORE_COLLECTION_NAME_SEPARATOR);
}

/**
 * Returns true when the key can be a note subject: an even number of non-empty segments, and an id (last segment)
 * free of {@link NOTE_TREE_SUBJECT_ID_RESERVED_CHARACTERS}.
 *
 * @param subjectKey - The candidate subject key.
 * @returns Whether notes can be attached to this key.
 */
export function isValidNoteTreeSubjectKey(subjectKey: FirestoreModelKey): boolean {
  const segments = noteTreeModelKeySegments(subjectKey);
  let isValid = false;

  if (segments != null) {
    const id = segments[segments.length - 1];
    isValid = NOTE_TREE_SUBJECT_ID_RESERVED_CHARACTERS.every((x) => !id.includes(x));
  }

  return isValid;
}

/**
 * Returns the deterministic id of the single note of a type for a subject: `<type>_<twoWayFlat(subjectKey)>`.
 *
 * Single-mode notes use it so a create can upsert without a query, a client can `get` the note directly, and a
 * transaction can read it by id.
 *
 * @param type - The note type code.
 * @param subjectKey - The subject's model key.
 * @returns The note id.
 *
 * @example
 * ```ts
 * noteTreeSingleNoteId('m', 'gb/abc/gbe/xyz'); // 'm_gb_abc_gbe_xyz'
 * ```
 */
export function noteTreeSingleNoteId(type: NoteTreeNoteTypeCode, subjectKey: NoteTreeSubjectKey): NoteTreeNoteId {
  return `${type}${NOTE_TREE_ID_SEPARATOR}${twoWayFlatFirestoreModelKey(subjectKey)}`;
}
