import { type FirestoreQueryConstraint, orderBy } from '../../common/firestore/query/constraint';
import { whereDateIsOnOrBefore } from '../../common/firestore/query/constraint.template';
import { type EditorTabAsk, type EditorTabUser } from './editortab';

/**
 * Returns query constraints for the EditorTabUser documents of which every page and question is over.
 *
 * @param now - The current time.
 * @returns Firestore query constraints for the documents that nobody needs any more.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel EditorTabUser
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory cleanup
 *
 * @example
 * ```ts
 * const constraints = editorTabUsersOverQuery(new Date());
 * ```
 */
export function editorTabUsersOverQuery(now: Date): FirestoreQueryConstraint[] {
  return [orderBy<EditorTabUser>('e', 'asc'), whereDateIsOnOrBefore<EditorTabUser>('e', now)];
}

/**
 * Returns query constraints for the EditorTabAsk documents that a server left behind when it died in the middle of an ask.
 *
 * @param now - The current time.
 * @returns Firestore query constraints for the asks that nobody waits for any more.
 *
 * @dbxModelFirebaseIndex
 * @dbxModelFirebaseIndexModel EditorTabAsk
 * @dbxModelFirebaseIndexScope COLLECTION
 * @dbxModelFirebaseIndexCategory cleanup
 *
 * @example
 * ```ts
 * const constraints = editorTabAsksOverQuery(new Date());
 * ```
 */
export function editorTabAsksOverQuery(now: Date): FirestoreQueryConstraint[] {
  return [orderBy<EditorTabAsk>('e', 'asc'), whereDateIsOnOrBefore<EditorTabAsk>('e', now)];
}
