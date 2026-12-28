import { type DbxEditorTabChange, type DbxEditorTabEditor } from '@dereekb/dbx-web/editor-tab';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorChange } from './editor';
import { type DbxEditorSession } from './editor.session';

/**
 * Input of {@link dbxEditorTabEditorOf}.
 */
export interface DbxEditorTabEditorInput {
  readonly session: DbxEditorSession;
  /**
   * The name of the document.
   */
  readonly label?: Maybe<string>;
  /**
   * Whether it is the editor that was used last.
   */
  readonly isActive: boolean;
  /**
   * What holds a text that somebody typed and has not applied yet.
   */
  readonly unapplied?: Maybe<readonly string[]>;
}

function dbxEditorTabChangeOf(change: DbxEditorChange<unknown>): DbxEditorTabChange {
  const { type, by, label } = change;
  return type === 'edit' ? { type, by, label, edits: change.edits } : { type, by, label, entry: change.entry.id, edits: change.entry.edits };
}

/**
 * Says how one editor is right now, from what its session knows. The document itself and the data for Undo are not in it.
 *
 * @param input - The editor.
 * @returns What a page tells about it.
 */
export function dbxEditorTabEditorOf(input: DbxEditorTabEditorInput): DbxEditorTabEditor {
  const { session, label, isActive, unapplied } = input;
  const loadingState = session.loadingStateSignal();
  const { value: snapshot } = loadingState;
  const { saveMode, save, error, savedAt, savedBy, unsaved, isDrafting, problems, backup } = session.statusSignal();
  const missingState = loadingState.loading === true || loadingState.error == null ? 'loading' : 'failed';

  return {
    document: session.id ?? '',
    label,
    isActive,
    state: snapshot == null ? missingState : 'ready',
    revision: snapshot?.revision,
    savedAt: savedAt?.toISOString(),
    savedBy,
    saveMode,
    save,
    error: (error ?? loadingState.error)?.message,
    selection: session.selectionSignal().map(({ address, kind, label, parent }) => ({ address, kind, label, parent })),
    unsaved: unsaved.map(dbxEditorTabChangeOf),
    isDrafting,
    unapplied: unapplied ?? [],
    problems: problems.map((x) => ({ change: dbxEditorTabChangeOf(x.change), reason: x.refusal.message })),
    proposals: session.proposalsSignal().map(({ entry, isShown, result }) => ({ id: entry.id, by: entry.by, label: entry.label, isShown, reason: result.ok ? undefined : result.refusal.message })),
    backup: backup == null ? undefined : { at: backup.at.toISOString(), changes: backup.changes.length }
  };
}
