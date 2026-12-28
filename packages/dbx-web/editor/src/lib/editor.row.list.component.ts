import { Component, type Type } from '@angular/core';
import {
  AbstractDbxListViewDirective,
  AbstractDbxListWrapperDirective,
  AbstractDbxValueListViewItemComponent,
  DbxActionModule,
  DbxActionSnackbarErrorDirective,
  DbxButtonComponent,
  DbxClickToCopyTextComponent,
  type DbxListView,
  DbxListWrapperComponentImportsModule,
  type DbxValueAsListItem,
  DbxValueListViewComponentImportsModule,
  type DbxValueListViewConfig,
  DEFAULT_DBX_VALUE_LIST_COMPONENT_CONFIGURATION_TEMPLATE,
  DEFAULT_LIST_WRAPPER_COMPONENT_CONFIGURATION_TEMPLATE,
  provideDbxListView
} from '@dereekb/dbx-web';
import { type Work } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { of } from 'rxjs';

/**
 * A button of a {@link DbxEditorRow}.
 */
export interface DbxEditorRowAction {
  readonly text: string;
  readonly isMain?: Maybe<boolean>;
  readonly handler: Work;
}

/**
 * One change, as the lists of an editor show it.
 */
export interface DbxEditorRow {
  readonly id: string;
  readonly title: string;
  readonly lines: readonly string[];
  /**
   * What the change holds. It can be copied, so that nothing somebody typed is lost.
   */
  readonly content?: Maybe<string>;
  readonly actions: readonly DbxEditorRowAction[];
}

/**
 * The list behind the entry list and the problem list of an editor. Only the buttons of its rows can be clicked.
 */
@Component({
  selector: 'dbx-editor-row-list',
  template: DEFAULT_LIST_WRAPPER_COMPONENT_CONFIGURATION_TEMPLATE,
  imports: [DbxListWrapperComponentImportsModule],
  host: {
    class: 'dbx-editor-row-list dbx-list-auto-height dbx-list-no-hover-effects'
  }
})
export class DbxEditorRowListComponent extends AbstractDbxListWrapperDirective<DbxEditorRow> {
  constructor() {
    super({ componentClass: DbxEditorRowListViewComponent as Type<DbxListView<DbxEditorRow>> });
  }
}

/**
 * The view of a {@link DbxEditorRowListComponent}.
 */
@Component({
  selector: 'dbx-editor-row-list-view',
  template: DEFAULT_DBX_VALUE_LIST_COMPONENT_CONFIGURATION_TEMPLATE,
  imports: [DbxValueListViewComponentImportsModule],
  providers: provideDbxListView(DbxEditorRowListViewComponent),
  host: {
    class: 'dbx-list-item-p0'
  }
})
export class DbxEditorRowListViewComponent extends AbstractDbxListViewDirective<DbxEditorRow> {
  readonly config: DbxValueListViewConfig<DbxValueAsListItem<DbxEditorRow>> = {
    componentClass: DbxEditorRowListViewItemComponent,
    mapValuesToItemValues: (values) => of(values.map((x) => ({ ...x, itemValue: x, key: x.id })))
  };
}

/**
 * One row of a {@link DbxEditorRowListComponent}.
 */
@Component({
  selector: 'dbx-editor-row-list-view-item',
  template: `
    @let row = itemValueSignal();
    <div class="dbx-editor-row">
      <div class="dbx-editor-row-title">{{ row.title }}</div>
      @for (line of row.lines; track $index) {
        <div class="dbx-hint dbx-editor-row-line">{{ line }}</div>
      }
      @if (row.content; as content) {
        <dbx-click-to-copy-text class="dbx-editor-row-content" [copyText]="content">{{ content }}</dbx-click-to-copy-text>
      }
      @if (row.actions.length > 0) {
        <div class="dbx-editor-row-actions dbx-button-wrap-group">
          @for (action of row.actions; track action.text) {
            <dbx-button dbxAction dbxActionValue dbxActionSnackbarError dbxActionButton [dbxActionHandler]="action.handler" [stroked]="action.isMain === true" [text]="action.text" [ariaLabel]="action.text + ' ' + row.title"></dbx-button>
          }
        </div>
      }
    </div>
  `,
  imports: [DbxActionModule, DbxActionSnackbarErrorDirective, DbxButtonComponent, DbxClickToCopyTextComponent]
})
export class DbxEditorRowListViewItemComponent extends AbstractDbxValueListViewItemComponent<DbxEditorRow> {}
