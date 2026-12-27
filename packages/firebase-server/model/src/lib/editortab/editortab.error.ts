import { EDITOR_TAB_ANSWER_TOO_LARGE_ERROR_CODE, EDITOR_TAB_MESSAGE_INVALID_ERROR_CODE } from '@dereekb/firebase';
import { badRequestError } from '@dereekb/firebase-server';

/**
 * Creates an error indicating that what a page sent is no message of a page.
 *
 * It does not say what came, since that may hold what somebody has not saved.
 *
 * @returns A bad-request HttpsError with the EDITOR_TAB_MESSAGE_INVALID error code.
 */
export function editorTabMessageInvalidError() {
  return badRequestError({
    message: 'That is no message of an editor page.',
    code: EDITOR_TAB_MESSAGE_INVALID_ERROR_CODE
  });
}

/**
 * Creates an error indicating that an answer does not fit.
 *
 * @param maxAnswersSize - How many bytes the answers to one question may have.
 * @returns A bad-request HttpsError with the EDITOR_TAB_ANSWER_TOO_LARGE error code.
 */
export function editorTabAnswerTooLargeError(maxAnswersSize: number) {
  return badRequestError({
    message: 'The answers to this question are too large.',
    code: EDITOR_TAB_ANSWER_TOO_LARGE_ERROR_CODE,
    data: { maxAnswersSize }
  });
}
