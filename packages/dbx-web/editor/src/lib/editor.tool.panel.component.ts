import { afterRenderEffect, Component, computed, ElementRef, inject, input, signal } from '@angular/core';
import { DbxInjectionComponent } from '@dereekb/dbx-core';
import { DbxActionErrorDirective, DbxActionModule, DbxButtonComponent, DbxErrorComponent } from '@dereekb/dbx-web';
import { type Maybe } from '@dereekb/util';
import { DbxEditorFrameComponent } from './editor.frame.component';
import { DbxEditorSession } from './editor.session';
import { type DbxEditorComponentTool, type DbxEditorEditTool, type DbxEditorTool, type DbxEditorToolInput, dbxEditorToolTakesSelection } from './editor.tool';
import { DbxEditorToolFieldsDirective } from './editor.tool.fields.directive';
import { dbxEditorWork } from './editor.work';

/**
 * What a {@link DbxEditorToolPanelComponent} says while nothing is selected.
 */
export const DEFAULT_DBX_EDITOR_TOOL_PANEL_EMPTY_TEXT = 'Select something on the page.';

/**
 * Config of a {@link DbxEditorToolPanelComponent}. The individual inputs take precedence.
 */
export interface DbxEditorToolPanelComponentConfig<D = unknown, E = unknown> {
  /**
   * Every tool of the app. The panel shows the ones that take the selection, in this order.
   */
  readonly tools?: Maybe<readonly DbxEditorTool<D, E>[]>;
  /**
   * What to say while nothing is selected. Defaults to {@link DEFAULT_DBX_EDITOR_TOOL_PANEL_EMPTY_TEXT}.
   */
  readonly emptyText?: Maybe<string>;
}

/**
 * The button of one {@link DbxEditorEditTool}, with what the editor answers below it.
 */
@Component({
  selector: 'dbx-editor-tool-button',
  template: `
    <ng-container dbxAction dbxActionValue [dbxActionHandler]="handleRun">
      <dbx-button dbxActionButton stroked [text]="tool().label" [icon]="tool().icon"></dbx-button>
      <div role="status">
        <dbx-error dbxActionError></dbx-error>
        @for (note of notesSignal(); track $index) {
          <p class="dbx-hint dbx-editor-tool-note">{{ note }}</p>
        }
      </div>
    </ng-container>
  `,
  host: {
    class: 'dbx-editor-tool-button'
  },
  imports: [DbxActionModule, DbxActionErrorDirective, DbxButtonComponent, DbxErrorComponent]
})
export class DbxEditorToolButtonComponent<D = unknown, E = unknown> {
  private readonly _session = inject(DbxEditorSession);

  readonly tool = input.required<DbxEditorEditTool<D, E>>();

  private readonly _notesSignal = signal<readonly string[]>([]);
  readonly notesSignal = this._notesSignal.asReadonly();

  readonly handleRun = dbxEditorWork(async () => {
    const { label, edits } = this.tool();
    this._notesSignal.set([]);
    // the edits are made of the document, and not of a proposal that is on show. It has to wait, since an action holds back what a store tells until its handler is through
    await this._session.showProposal();

    const result = await this._session.commit({ label, edits: edits({ document: this._session.documentSignal() as D, selection: this._session.selectionSignal() }) });

    if (result.ok) {
      this._notesSignal.set(result.notes ?? []);
    }

    return result;
  });
}

interface DbxEditorShownTool<D, E> {
  /**
   * Names the tool together with the selection, so that each selection gets tools of its own. Two tools with one name have different keys.
   */
  readonly key: string;
  readonly tool: DbxEditorTool<D, E>;
  readonly button: Maybe<DbxEditorEditTool<D, E>>;
  readonly component: Maybe<DbxEditorComponentTool<D>['component']>;
}

/**
 * Names what is selected, and shows the tools that take it: a button for a tool with edits, and the app's own component for the rest.
 *
 * Every tool is made anew when another thing is selected. So a form never keeps the values of the thing before it, and a component can read the selection once, when it is made.
 *
 * An agent cannot select another thing while a component holds a text that somebody typed and has not applied yet, see `DbxEditorToolFieldsDirective`. Put `[dbxAction]` around the fields it is about, or on an `ng-container` when there is only one in the component.
 *
 * In a `dbx-editor-frame` with the panel beside the page, the panel then scrolls to it.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-tool-panel
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-frame
 * @dbxWebMinimalExample ```html
 * <dbx-editor-tool-panel [tools]="tools"></dbx-editor-tool-panel>
 * ```
 *
 * @example
 * ```html
 * <dbx-editor-tool-panel [tools]="tools" emptyText="Select a heading, a text or a photo."></dbx-editor-tool-panel>
 * ```
 */
@Component({
  selector: 'dbx-editor-tool-panel',
  template: `
    <div class="dbx-editor-tool-panel-selection" role="status">
      <span class="dbx-editor-tool-panel-label">{{ labelSignal() }}</span>
      @if (kindSignal(); as kind) {
        <span class="dbx-hint dbx-editor-tool-panel-kind">{{ kind }}</span>
      }
    </div>
    @for (shown of toolsSignal(); track shown.key) {
      @if (shown.button; as tool) {
        <dbx-editor-tool-button [tool]="tool"></dbx-editor-tool-button>
      } @else {
        <div class="dbx-editor-tool-component" role="group" [attr.aria-label]="shown.tool.label" [dbxEditorToolFields]="shown.tool.label">
          <dbx-injection [config]="shown.component"></dbx-injection>
        </div>
      }
    }
  `,
  host: {
    class: 'dbx-editor-tool-panel'
  },
  imports: [DbxEditorToolButtonComponent, DbxEditorToolFieldsDirective, DbxInjectionComponent]
})
export class DbxEditorToolPanelComponent<D = unknown, E = unknown> {
  private readonly _session = inject(DbxEditorSession);

  readonly config = input<Maybe<DbxEditorToolPanelComponentConfig<D, E>>>();
  readonly tools = input<Maybe<readonly DbxEditorTool<D, E>[]>>();
  readonly emptyText = input<Maybe<string>>();

  readonly emptyTextSignal = computed(() => {
    const config = this.config();
    return this.emptyText() ?? config?.emptyText ?? DEFAULT_DBX_EDITOR_TOOL_PANEL_EMPTY_TEXT;
  });

  readonly labelSignal = computed(() => {
    const selection = this._session.selectionSignal();
    const emptyText = this.emptyTextSignal();
    return selection.length > 1 ? `${selection.length} selected` : (selection[0]?.label ?? emptyText);
  });

  readonly kindSignal = computed<Maybe<string>>(() => {
    const kinds = new Set(this._session.selectionSignal().map((x) => x.kind));
    return kinds.size === 1 ? Array.from(kinds)[0] : undefined;
  });

  private readonly _selectionKeySignal = computed(() => JSON.stringify(this._session.selectionSignal().map((x) => x.address)));

  readonly toolsSignal = computed<readonly DbxEditorShownTool<D, E>[]>(() => {
    const config = this.config();
    const tools = this.tools() ?? config?.tools ?? [];
    const document = this._session.documentSignal() as Maybe<D>;
    const selection = this._session.selectionSignal();
    const selectionKey = this._selectionKeySignal();
    const countByName = new Map<string, number>();
    let result: readonly DbxEditorShownTool<D, E>[] = [];

    if (document != null) {
      const toolInput: DbxEditorToolInput<D> = { document, selection };

      result = tools
        .map((tool) => {
          const count = countByName.get(tool.name) ?? 0;
          countByName.set(tool.name, count + 1);
          return { tool, key: `${tool.name} ${count} ${selectionKey}` }; // counted among all tools, so it stays when another one with the name goes
        })
        .filter((x) => dbxEditorToolTakesSelection(x.tool, toolInput))
        .map(({ tool, key }) => ({
          key,
          tool,
          button: 'edits' in tool ? tool : undefined,
          component: 'component' in tool ? tool.component : undefined
        }));
    }

    return result;
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const frame = inject(DbxEditorFrameComponent, { optional: true });
    let shownKey = this._selectionKeySignal();

    // the panel keeps its scroll, so the tools of another thing could be out of sight
    afterRenderEffect(() => {
      const key = this._selectionKeySignal();

      if (key !== shownKey) {
        shownKey = key;
        frame?.showInPanel(element);
      }
    });
  }
}
