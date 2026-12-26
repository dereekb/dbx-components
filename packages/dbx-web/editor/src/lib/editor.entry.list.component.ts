import { Component, computed, inject, input } from '@angular/core';
import { DbxListEmptyContentComponent } from '@dereekb/dbx-web';
import { type ListLoadingState, successResult } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorEntryState, type DbxEditorListedEntry } from './editor';
import { type DbxEditorRow, type DbxEditorRowAction, DbxEditorRowListComponent } from './editor.row.list.component';
import { DbxEditorSession } from './editor.session';
import { dbxEditorAuthorName, type DbxEditorChangeTextFunction, dbxEditorReplacedText, dbxEditorTimeText, defaultDbxEditorChangeText } from './editor.text';
import { dbxEditorWork } from './editor.work';

/**
 * Config of a {@link DbxEditorEntryListComponent}. The individual inputs take precedence.
 */
export interface DbxEditorEntryListComponentConfig<E = unknown, U = unknown> {
  /**
   * Says what an entry holds. Defaults to its edits as JSON, since the editor cannot read them.
   */
  readonly changeText?: Maybe<DbxEditorChangeTextFunction<E, U>>;
}

const DBX_EDITOR_ENTRY_STATE_TEXTS: Readonly<Record<DbxEditorEntryState, Maybe<string>>> = {
  pending: undefined,
  applied: undefined,
  declined: 'Declined',
  undone: 'Taken back'
};

/**
 * The edits the app keeps beside the document: the proposals that wait for a person, with Accept and Decline, and the recent ones, with Undo.
 *
 * A proposal is marked on the page too, unless it does not fit any more. Then only this list has it, with the reason.
 *
 * Undo here takes back any of them, whoever made it, while Undo in the bar only takes back what was done in this editor. The entries keep the order the document source gives them.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-entry-list
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-frame, editor-problem-list, list
 * @dbxWebMinimalExample ```html
 * <dbx-editor-entry-list></dbx-editor-entry-list>
 * ```
 *
 * @example
 * ```html
 * <dbx-editor-entry-list [changeText]="changeText"></dbx-editor-entry-list>
 * ```
 */
@Component({
  selector: 'dbx-editor-entry-list',
  template: `
    <div class="dbx-editor-list-title">Proposals</div>
    <dbx-editor-row-list class="dbx-editor-entry-list-pending" [state]="pendingStateSignal()">
      <dbx-list-empty-content empty><span class="dbx-hint">No proposals are waiting.</span></dbx-list-empty-content>
    </dbx-editor-row-list>
    <div class="dbx-editor-list-title">Recent edits</div>
    <dbx-editor-row-list class="dbx-editor-entry-list-recent" [state]="recentStateSignal()">
      <dbx-list-empty-content empty><span class="dbx-hint">No edits yet.</span></dbx-list-empty-content>
    </dbx-editor-row-list>
  `,
  host: {
    class: 'dbx-editor-entry-list'
  },
  imports: [DbxEditorRowListComponent, DbxListEmptyContentComponent]
})
export class DbxEditorEntryListComponent<E = unknown, U = unknown> {
  private readonly _session = inject(DbxEditorSession) as DbxEditorSession<unknown, E, U>;

  readonly config = input<Maybe<DbxEditorEntryListComponentConfig<E, U>>>();
  readonly changeText = input<Maybe<DbxEditorChangeTextFunction<E, U>>>();

  readonly changeTextSignal = computed<DbxEditorChangeTextFunction<E, U>>(() => {
    const config = this.config();
    return this.changeText() ?? config?.changeText ?? defaultDbxEditorChangeText;
  });

  readonly pendingStateSignal = computed(() => this._stateOf((x) => x.state === 'pending'));
  readonly recentStateSignal = computed(() => this._stateOf((x) => x.state !== 'pending'));

  private _stateOf(filter: (entry: DbxEditorListedEntry<E, U>) => boolean): ListLoadingState<DbxEditorRow> {
    return successResult(
      this._session
        .entriesSignal()
        .filter(filter)
        .map((x) => this._rowOf(x))
    );
  }

  private _rowOf(entry: DbxEditorListedEntry<E, U>): DbxEditorRow {
    const { id, state, by, at, label, edits, replaced, isWaiting } = entry;
    const proposed = this._session.proposalsSignal().find((x) => x.entry.id === id)?.result;
    const name = dbxEditorAuthorName(by);
    const atWord = name == null ? 'At' : 'at';
    const madeText = [...(name == null ? [] : ['By', name]), ...(at == null ? [] : [atWord, dbxEditorTimeText(at)])].join(' ');
    const lines = [madeText, DBX_EDITOR_ENTRY_STATE_TEXTS[state], replaced == null ? undefined : `Replaced ${dbxEditorReplacedText(replaced)}`, isWaiting === true ? 'Not saved yet' : undefined, proposed?.ok === false ? `It does not fit any more: ${proposed.refusal.message}` : undefined].filter((x): x is string =>
      Boolean(x)
    );

    return {
      id,
      title: label || 'Edit',
      lines,
      content: this.changeTextSignal()({ type: 'edit', by, label, edits }),
      actions: isWaiting === true ? [] : this._actionsOf(entry)
    };
  }

  private _actionsOf(entry: DbxEditorListedEntry<E, U>): readonly DbxEditorRowAction[] {
    let result: readonly DbxEditorRowAction[] = [];

    if (entry.state === 'pending') {
      result = [
        { text: 'Accept', isMain: true, handler: dbxEditorWork(() => this._session.accept(entry)) },
        { text: 'Decline', handler: dbxEditorWork(() => this._session.decline(entry)) }
      ];
    } else if (entry.state === 'applied') {
      result = [{ text: 'Undo', handler: dbxEditorWork(() => this._session.revert(entry)) }];
    }

    return result;
  }
}
