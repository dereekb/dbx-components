/**
 * @module editortab.api.error
 *
 * Error codes raised by the EditorTab server actions. What a page itself refuses is no error: it is in the reply.
 */

/**
 * Thrown when what a page sent is no message of a page.
 *
 * Thrown by `tellEditorTabUser`.
 */
export const EDITOR_TAB_MESSAGE_INVALID_ERROR_CODE = 'EDITOR_TAB_MESSAGE_INVALID';

/**
 * Thrown when an answer, together with the other answers to the same question, does not fit into one document.
 *
 * Thrown by `tellEditorTabUser`. The page then says so in a short answer, which does fit.
 */
export const EDITOR_TAB_ANSWER_TOO_LARGE_ERROR_CODE = 'EDITOR_TAB_ANSWER_TOO_LARGE';
