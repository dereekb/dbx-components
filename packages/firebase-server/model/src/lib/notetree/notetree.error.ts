import {
  type FirestoreModelKey,
  NOTE_TREE_INVALID_OWNER_KEY_ERROR_CODE,
  NOTE_TREE_INVALID_SUBJECT_ERROR_CODE,
  NOTE_TREE_NOT_INITIALIZED_ERROR_CODE,
  NOTE_TREE_NOT_REGISTERED_ERROR_CODE,
  NOTE_TREE_NOTE_BODY_INVALID_ERROR_CODE,
  NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE,
  NOTE_TREE_NOTE_NOT_FOUND_ERROR_CODE,
  NOTE_TREE_NOTE_TYPE_NOT_REGISTERED_ERROR_CODE,
  NOTE_TREE_OWNER_NOT_FOUND_ERROR_CODE,
  NOTE_TREE_PERIOD_FULL_ERROR_CODE,
  NOTE_TREE_SUBJECT_NOT_FOUND_ERROR_CODE,
  NOTE_TREE_SUBJECT_WRITE_LOCKED_ERROR_CODE,
  type NoteTreeNoteChange,
  type NoteTreeNoteTypeCode,
  type NoteTreePeriodCode,
  type NoteTreeSubjectKey
} from '@dereekb/firebase';
import { badRequestError, forbiddenError, notFoundError, preconditionConflictError } from '@dereekb/firebase-server';

/**
 * Creates an error indicating no NoteTree config is registered for the owner's model type.
 *
 * @param ownerKey - The owner key that has no registered config.
 * @returns A bad-request HttpsError with the NOTE_TREE_NOT_REGISTERED error code.
 */
export function noteTreeNotRegisteredError(ownerKey: FirestoreModelKey) {
  return badRequestError({
    message: `No NoteTree config is registered for the owner "${ownerKey}".`,
    code: NOTE_TREE_NOT_REGISTERED_ERROR_CODE,
    data: { ownerKey }
  });
}

/**
 * Creates an error indicating the owner key cannot become a NoteTree id.
 *
 * @param ownerKey - The invalid owner key.
 * @returns A bad-request HttpsError with the NOTE_TREE_INVALID_OWNER_KEY error code.
 */
export function noteTreeInvalidOwnerKeyError(ownerKey: FirestoreModelKey) {
  return badRequestError({
    message: `"${ownerKey}" is not a valid NoteTree owner key.`,
    code: NOTE_TREE_INVALID_OWNER_KEY_ERROR_CODE,
    data: { ownerKey }
  });
}

/**
 * Creates an error indicating the owner model does not exist, so its tree cannot be initialized.
 *
 * @param ownerKey - The owner key that was not found.
 * @returns A not-found HttpsError with the NOTE_TREE_OWNER_NOT_FOUND error code.
 */
export function noteTreeOwnerNotFoundError(ownerKey: FirestoreModelKey) {
  return notFoundError({
    message: `The NoteTree owner "${ownerKey}" does not exist.`,
    code: NOTE_TREE_OWNER_NOT_FOUND_ERROR_CODE,
    data: { ownerKey }
  });
}

/**
 * Creates an error indicating a note write reached a tree whose root does not exist yet.
 *
 * Callers run `initializeNoteTree` before preparing a note write.
 *
 * @param ownerKey - The owner key of the missing tree.
 * @returns A precondition-conflict HttpsError with the NOTE_TREE_NOT_INITIALIZED error code.
 */
export function noteTreeNotInitializedError(ownerKey: FirestoreModelKey) {
  return preconditionConflictError({
    message: `The NoteTree for "${ownerKey}" has not been initialized.`,
    code: NOTE_TREE_NOT_INITIALIZED_ERROR_CODE,
    data: { ownerKey }
  });
}

/**
 * Creates an error indicating the note type is not registered on the tree's config.
 *
 * @param type - The unregistered note type code.
 * @returns A bad-request HttpsError with the NOTE_TREE_NOTE_TYPE_NOT_REGISTERED error code.
 */
export function noteTreeNoteTypeNotRegisteredError(type: NoteTreeNoteTypeCode) {
  return badRequestError({
    message: `The note type "${type}" is not registered on this NoteTree.`,
    code: NOTE_TREE_NOTE_TYPE_NOT_REGISTERED_ERROR_CODE,
    data: { type }
  });
}

/**
 * Creates an error indicating the subject key is malformed, of a model type the note type does not allow, or outside the owner.
 *
 * @param subjectKey - The rejected subject key.
 * @returns A bad-request HttpsError with the NOTE_TREE_INVALID_SUBJECT error code.
 */
export function noteTreeInvalidSubjectError(subjectKey: NoteTreeSubjectKey) {
  return badRequestError({
    message: `"${subjectKey}" is not a valid subject for this note type.`,
    code: NOTE_TREE_INVALID_SUBJECT_ERROR_CODE,
    data: { subjectKey }
  });
}

/**
 * Creates an error indicating the app's `loadSubject` hook found no subject.
 *
 * @param subjectKey - The subject key that was not found.
 * @returns A not-found HttpsError with the NOTE_TREE_SUBJECT_NOT_FOUND error code.
 */
export function noteTreeSubjectNotFoundError(subjectKey: NoteTreeSubjectKey) {
  return notFoundError({
    message: `The note subject "${subjectKey}" does not exist.`,
    code: NOTE_TREE_SUBJECT_NOT_FOUND_ERROR_CODE,
    data: { subjectKey }
  });
}

/**
 * Creates an error indicating the app's write lock refuses note changes of this type on the subject.
 *
 * @param subjectKey - The locked subject key.
 * @param type - The note type the lock applies to.
 * @returns A precondition-conflict HttpsError with the NOTE_TREE_SUBJECT_WRITE_LOCKED error code.
 */
export function noteTreeSubjectWriteLockedError(subjectKey: NoteTreeSubjectKey, type: NoteTreeNoteTypeCode) {
  return preconditionConflictError({
    message: `Notes of type "${type}" can no longer be changed on "${subjectKey}".`,
    code: NOTE_TREE_SUBJECT_WRITE_LOCKED_ERROR_CODE,
    data: { subjectKey, type }
  });
}

/**
 * Creates an error indicating the note body is empty, whitespace-only, or longer than the type allows.
 *
 * @param maxBodyLength - The type's maximum body length.
 * @returns A bad-request HttpsError with the NOTE_TREE_NOTE_BODY_INVALID error code.
 */
export function noteTreeNoteBodyInvalidError(maxBodyLength: number) {
  return badRequestError({
    message: `The note body must not be empty and must be at most ${maxBodyLength} characters.`,
    code: NOTE_TREE_NOTE_BODY_INVALID_ERROR_CODE,
    data: { maxBodyLength }
  });
}

/**
 * Creates an error indicating the type's policy or the caller's roles refuse the change.
 *
 * @param change - The refused change.
 * @returns A forbidden HttpsError with the NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED error code.
 */
export function noteTreeNoteChangeNotAllowedError(change: NoteTreeNoteChange) {
  return forbiddenError({
    message: `You are not allowed to ${change} this note.`,
    code: NOTE_TREE_NOTE_CHANGE_NOT_ALLOWED_ERROR_CODE,
    data: { change }
  });
}

/**
 * Creates an error indicating the note does not exist, or does not belong to the given subject and type.
 *
 * @returns A not-found HttpsError with the NOTE_TREE_NOTE_NOT_FOUND error code.
 */
export function noteTreeNoteNotFoundError() {
  return notFoundError({
    message: `The note does not exist.`,
    code: NOTE_TREE_NOTE_NOT_FOUND_ERROR_CODE
  });
}

/**
 * Creates an error indicating the period's packed subject index would grow past its size guard.
 *
 * @param periodCode - The full period's code.
 * @returns A precondition-conflict HttpsError with the NOTE_TREE_PERIOD_FULL error code.
 */
export function noteTreePeriodFullError(periodCode: NoteTreePeriodCode) {
  return preconditionConflictError({
    message: `The NoteTree period "${periodCode}" is full.`,
    code: NOTE_TREE_PERIOD_FULL_ERROR_CODE,
    data: { periodCode }
  });
}
