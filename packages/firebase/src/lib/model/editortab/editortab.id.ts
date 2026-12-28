import { type Maybe } from '@dereekb/util';
import { type DbxEditorTabQuestionId } from '@dereekb/util/editor-tab';
import { type FirestoreModelId } from '../../common/firestore/collection/collection';

/**
 * The id of an `EditorTabAsk`. Firestore makes it, from letters and digits only.
 */
export type EditorTabAskId = FirestoreModelId;

/**
 * Finds the ask that a question belongs to.
 *
 * The desk of an ask names its questions `<ask>-<count>`, so a page only has to send back the id of the question.
 *
 * @param question - The id of the question, as a page sent it.
 * @returns The id of the ask. None = no server made this id.
 *
 * @example
 * ```ts
 * editorTabAskIdForQuestion('Zb3kP0-2'); // 'Zb3kP0'
 * editorTabAskIdForQuestion('etu/someone'); // undefined
 * ```
 */
export function editorTabAskIdForQuestion(question: DbxEditorTabQuestionId): Maybe<EditorTabAskId> {
  return /^([A-Za-z0-9]+)-\d+$/.exec(question)?.[1];
}
