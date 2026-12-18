/**
 * @module notetree.api.error
 *
 * Error codes raised by the NoteTree server actions.
 */

/**
 * Thrown when an owner's model type has no registered NoteTree config.
 *
 * Thrown by `initializeNoteTree`, `createNoteTreeNote` and `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_NOT_REGISTERED_ERROR_CODE = 'NOTE_TREE_NOT_REGISTERED';

/**
 * Thrown when an owner key cannot key a NoteTree: an odd segment count, an empty segment, or a segment containing `_`.
 *
 * Thrown by `initializeNoteTree` and `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_INVALID_OWNER_KEY_ERROR_CODE = 'NOTE_TREE_INVALID_OWNER_KEY';

/**
 * Thrown when the app's `loadOwner` hook reports that the owner does not exist.
 *
 * Thrown by `initializeNoteTree`.
 */
export const NOTE_TREE_OWNER_NOT_FOUND_ERROR_CODE = 'NOTE_TREE_OWNER_NOT_FOUND';

/**
 * Thrown when a note is written before its tree root exists. Run `initializeNoteTree` first.
 *
 * Thrown by `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_NOT_INITIALIZED_ERROR_CODE = 'NOTE_TREE_NOT_INITIALIZED';

/**
 * Thrown when a note type is not registered on the tree's config.
 *
 * Thrown by `createNoteTreeNote`, `updateNoteTreeNote`, `deleteNoteTreeNote` and `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_NOTE_TYPE_NOT_REGISTERED_ERROR_CODE = 'NOTE_TREE_NOTE_TYPE_NOT_REGISTERED';

/**
 * Thrown when a subject key is not allowed for the note type: an invalid key, a model type outside the type's
 * `subjectIdentities`, a subject outside the owner, or a reserved character in the subject's id.
 *
 * Thrown by `createNoteTreeNote` and `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_INVALID_SUBJECT_ERROR_CODE = 'NOTE_TREE_INVALID_SUBJECT';

/**
 * Thrown when the app's `loadSubject` hook reports that the subject does not exist.
 *
 * Thrown by `createNoteTreeNote`, `updateNoteTreeNote` and `deleteNoteTreeNote`.
 */
export const NOTE_TREE_SUBJECT_NOT_FOUND_ERROR_CODE = 'NOTE_TREE_SUBJECT_NOT_FOUND';

/**
 * Thrown when the app's `loadSubject` hook reports the subject as write-locked for the note type and change.
 *
 * Thrown by `createNoteTreeNote`, `updateNoteTreeNote` and `deleteNoteTreeNote`.
 */
export const NOTE_TREE_SUBJECT_WRITE_LOCKED_ERROR_CODE = 'NOTE_TREE_SUBJECT_WRITE_LOCKED';

/**
 * Thrown when a note body is empty, whitespace-only, or longer than the type's `maxBodyLength`.
 *
 * Thrown by `createNoteTreeNote`, `updateNoteTreeNote` and `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_NOTE_BODY_INVALID_ERROR_CODE = 'NOTE_TREE_NOTE_BODY_INVALID';

/**
 * Thrown when the actor may not make the change: a create without `createNote`, or an edit or delete the type's policy refuses.
 *
 * Thrown by `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE = 'NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED';

/**
 * Thrown when the note to update or delete does not exist, belongs to another tree, or does not match the given
 * subject and type.
 *
 * Thrown by `updateNoteTreeNote`, `deleteNoteTreeNote` and `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_NOTE_NOT_FOUND_ERROR_CODE = 'NOTE_TREE_NOTE_NOT_FOUND';

/**
 * Thrown when a note create would push its period doc's packed index past `NOTE_TREE_PERIOD_MAX_PACKED_LENGTH`.
 *
 * Thrown by `prepareNoteTreeNoteWriteInTransaction`.
 */
export const NOTE_TREE_PERIOD_FULL_ERROR_CODE = 'NOTE_TREE_PERIOD_FULL';
