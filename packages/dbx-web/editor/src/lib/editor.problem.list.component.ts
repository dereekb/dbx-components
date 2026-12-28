import { Component, computed, inject, input } from '@angular/core';
import { type ListLoadingState, successResult } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { from, map } from 'rxjs';
import { type DbxEditorRow, DbxEditorRowListComponent } from './editor.row.list.component';
import { DbxEditorSession } from './editor.session';
import { type DbxEditorChangeTextFunction, defaultDbxEditorChangeText } from './editor.text';

/**
 * Config of a {@link DbxEditorProblemListComponent}. The individual inputs take precedence.
 */
export interface DbxEditorProblemListComponentConfig<E = unknown, U = unknown> {
  /**
   * Says what a change holds, above all what somebody typed. Defaults to its edits as JSON, since the editor cannot read them.
   */
  readonly changeText?: Maybe<DbxEditorChangeTextFunction<E, U>>;
}

/**
 * The changes that no longer fit, because the document changed underneath them or because a save refused them. Each one shows why, and what it holds, so that nothing somebody typed is lost.
 *
 * It shows nothing while there are none.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-problem-list
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-frame, editor-entry-list, list
 * @dbxWebMinimalExample ```html
 * <dbx-editor-problem-list></dbx-editor-problem-list>
 * ```
 *
 * @example
 * ```html
 * <dbx-editor-problem-list [changeText]="changeText"></dbx-editor-problem-list>
 * ```
 */
@Component({
  selector: 'dbx-editor-problem-list',
  template: `
    <div role="status">
      @if (countSignal(); as count) {
        <div class="dbx-editor-list-title dbx-editor-problem-list-title">{{ count === 1 ? '1 change does not fit any more' : count + ' changes do not fit any more' }}</div>
      }
    </div>
    @if (countSignal() > 0) {
      <dbx-editor-row-list [state]="stateSignal()"></dbx-editor-row-list>
    }
  `,
  host: {
    class: 'dbx-editor-problem-list'
  },
  imports: [DbxEditorRowListComponent]
})
export class DbxEditorProblemListComponent<E = unknown, U = unknown> {
  private readonly _session = inject(DbxEditorSession) as DbxEditorSession<unknown, E, U>;

  readonly config = input<Maybe<DbxEditorProblemListComponentConfig<E, U>>>();
  readonly changeText = input<Maybe<DbxEditorChangeTextFunction<E, U>>>();

  readonly changeTextSignal = computed<DbxEditorChangeTextFunction<E, U>>(() => {
    const config = this.config();
    return this.changeText() ?? config?.changeText ?? defaultDbxEditorChangeText;
  });

  readonly countSignal = computed(() => this._session.statusSignal().problems.length);

  readonly stateSignal = computed<ListLoadingState<DbxEditorRow>>(() =>
    successResult(
      this._session.statusSignal().problems.map(({ id, change, refusal }) => ({
        id,
        title: change.label || 'Change',
        lines: [refusal.message],
        content: this.changeTextSignal()(change),
        actions: [{ text: 'Discard', handler: () => from(this._session.discard(id)).pipe(map(() => true)) }]
      }))
    )
  );
}
