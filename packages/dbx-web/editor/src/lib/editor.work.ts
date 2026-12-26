import { type WorkUsingObservable } from '@dereekb/rxjs';
import { from, map } from 'rxjs';
import { type DbxEditorRefused } from './editor';

/**
 * An answer of the editor that did not refuse.
 */
export type DbxEditorAccepted<R> = Exclude<R, DbxEditorRefused>;

/**
 * Makes the handler of a `dbxAction` out of a call of the editor.
 *
 * A refusal is an answer for the editor, and an error for an action. So the sentence of the refusal shows at the control that made the edit, through `dbx-error` or a snackbar.
 *
 * @param run - Calls the editor with the value of the action.
 * @returns The work for `[dbxActionHandler]`.
 *
 * @example
 * ```ts
 * readonly handleHide = dbxEditorWork((section: DbxEditorAddress) => this.session.commit({ label: 'Hide', edits: [{ op: 'section.hide', section, hidden: true }] }));
 * ```
 */
export function dbxEditorWork<T, R extends { readonly ok: boolean }>(run: (value: T) => Promise<R>): WorkUsingObservable<T, DbxEditorAccepted<R>> {
  return (value) =>
    from(run(value)).pipe(
      map((result) => {
        if (!result.ok) {
          throw (result as unknown as DbxEditorRefused).refusal;
        }

        return result as DbxEditorAccepted<R>;
      })
    );
}
