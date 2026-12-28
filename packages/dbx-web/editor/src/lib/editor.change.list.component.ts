import { afterNextRender, Component, computed, inject, Injector, input } from '@angular/core';
import { DbxListEmptyContentComponent } from '@dereekb/dbx-web';
import { type ListLoadingState, successResult } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorAddress, type DbxEditorDifferenceState, type DbxEditorListedDifference, type DbxEditorRefused, dbxEditorRefused } from './editor';
import { DbxEditorCanvas } from './editor.canvas';
import { type DbxEditorRow, DbxEditorRowListComponent } from './editor.row.list.component';
import { DbxEditorSession } from './editor.session';
import { type DbxEditorDifferenceTextFunction, defaultDbxEditorDifferenceText } from './editor.text';
import { dbxEditorWork } from './editor.work';

/**
 * Config of a {@link DbxEditorChangeListComponent}. The individual inputs take precedence.
 */
export interface DbxEditorChangeListComponentConfig {
  /**
   * Says what is different at a place. Defaults to the values before and now.
   */
  readonly differenceText?: Maybe<DbxEditorDifferenceTextFunction>;
}

const DBX_EDITOR_DIFFERENCE_STATE_TEXTS: Readonly<Record<DbxEditorDifferenceState, Maybe<string>>> = {
  added: 'Added',
  removed: 'Removed',
  changed: undefined
};

/**
 * What the unsaved changes make different from the saved document, such as before it is published. Each row names the thing and what holds it, shows the values before and now, and has Select, which also brings the thing into view.
 *
 * It compares two documents and does not list edits. So a text that was changed three times is one row, and one that was changed back is none. What lies in something that is new or gone is not listed by itself.
 *
 * It needs the `diff` of the document source, and shows nothing about unsaved changes without it.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-change-list
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-frame, editor-bar, editor-entry-list, editor-problem-list, list
 * @dbxWebMinimalExample ```html
 * <dbx-editor-change-list></dbx-editor-change-list>
 * ```
 *
 * @example
 * ```html
 * <dbx-editor-change-list [differenceText]="differenceText"></dbx-editor-change-list>
 * ```
 */
@Component({
  selector: 'dbx-editor-change-list',
  template: `
    @if (hasListSignal()) {
      <div class="dbx-editor-list-title">Unsaved changes</div>
      <dbx-editor-row-list [state]="stateSignal()">
        <dbx-list-empty-content empty><span class="dbx-hint">Nothing changed since the last save.</span></dbx-list-empty-content>
      </dbx-editor-row-list>
    }
  `,
  host: {
    class: 'dbx-editor-change-list'
  },
  imports: [DbxEditorRowListComponent, DbxListEmptyContentComponent]
})
export class DbxEditorChangeListComponent {
  private readonly _session = inject(DbxEditorSession);
  private readonly _canvas = inject(DbxEditorCanvas);
  private readonly _injector = inject(Injector);

  readonly config = input<Maybe<DbxEditorChangeListComponentConfig>>();
  readonly differenceText = input<Maybe<DbxEditorDifferenceTextFunction>>();

  readonly differenceTextSignal = computed<DbxEditorDifferenceTextFunction>(() => {
    const config = this.config();
    return this.differenceText() ?? config?.differenceText ?? defaultDbxEditorDifferenceText;
  });

  /**
   * With unsaved changes and nothing to list, it would be wrong to say that nothing changed.
   */
  readonly hasListSignal = computed(() => this._session.differencesSignal().length > 0 || this._session.statusSignal().unsaved.length === 0);

  readonly stateSignal = computed<ListLoadingState<DbxEditorRow>>(() => {
    const differences = this._session.differencesSignal();
    const newOrGone = new Set(differences.filter((x) => x.state !== 'changed').map((x) => x.at));
    const byAddress = new Map<DbxEditorAddress, DbxEditorListedDifference[]>();

    differences.filter((x) => x.parent == null || !newOrGone.has(x.parent.address)).forEach((x) => byAddress.set(x.at, [...(byAddress.get(x.at) ?? []), x]));
    return successResult(Array.from(byAddress).map(([address, x]) => this._rowOf(address, x)));
  });

  private _rowOf(address: DbxEditorAddress, differences: readonly DbxEditorListedDifference[]): DbxEditorRow {
    const { state, node, parent } = differences[0];
    const lines = [DBX_EDITOR_DIFFERENCE_STATE_TEXTS[state], parent == null ? undefined : `In ${parent.label}`];
    const texts = state === 'changed' ? differences.map((x) => this.differenceTextSignal()(x)) : [];

    return {
      id: address,
      title: node?.label || address,
      lines: lines.filter((x): x is string => x != null),
      content: texts.filter(Boolean).join('\n'),
      actions: state === 'removed' || node == null ? [] : [{ text: 'Select', handler: dbxEditorWork(async () => this._select(address)) }]
    };
  }

  private _select(address: DbxEditorAddress): { readonly ok: true } | DbxEditorRefused {
    void this._session.showProposal(); // the list is about the document, and not about a proposal
    const isSelected = this._session.setSelection([address]).length === 0;

    if (isSelected) {
      // an app may turn its page to what is selected, and that is not drawn yet
      afterNextRender({ read: () => this._canvas.bringIntoView(address) }, { injector: this._injector });
    }

    return isSelected ? { ok: true } : dbxEditorRefused({ code: 'EDITOR_NOTHING_THERE', message: 'It is not there any more.', at: address });
  }
}
