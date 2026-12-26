import { booleanAttribute, Directive, DOCUMENT, inject, input } from '@angular/core';
import { outputToObservable } from '@angular/core/rxjs-interop';
import { cleanSubscription } from '@dereekb/dbx-core';
import { DbxErrorSnackbarService, DbxWindowKeyDownListenerDirective } from '@dereekb/dbx-web';
import { DbxEditorCanvas, isDbxEditorTypingTarget } from './editor.canvas';
import { DbxEditorRegistry } from './editor.registry';
import { type DbxEditorCommitResult, DbxEditorSession } from './editor.session';

/**
 * The keys of an editor, wherever the focus is. Put it on the `[dbxEditor]` element, or inside it.
 *
 * | Key | Does |
 * |---|---|
 * | Cmd or Ctrl with Z | Undo. With Shift, or Ctrl with Y: Redo. While somebody types in a field, both stay the browser's own |
 * | Cmd or Ctrl with S | ends the open draft and saves, also while somebody types |
 * | Escape | ends a drag. Otherwise it draws the page again when that shows a proposal, or drops the open draft. With none open, it selects what holds the selected thing, and at the end nothing. When the focus is on the page, it goes along |
 *
 * The keys that select and move a section belong to `[dbxEditor]`, since they need the focus on the page.
 *
 * A key that something else has handled already is left alone. With several editors on one screen, put it on each of them: the keys go to the one that was used last. When that one has none, no other takes them.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-keys
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-bar
 * @dbxWebMinimalExample ```html
 * <div [dbxEditor]="source" dbxEditorKeys>Body</div>
 * ```
 *
 * @example
 * ```html
 * <div [dbxEditor]="source" [dbxEditorKeys]="isEditing()">Body</div>
 * ```
 */
@Directive({
  selector: '[dbxEditorKeys]',
  hostDirectives: [DbxWindowKeyDownListenerDirective]
})
export class DbxEditorKeysDirective {
  private readonly _session = inject(DbxEditorSession);
  private readonly _canvas = inject(DbxEditorCanvas);
  private readonly _errorSnackbar = inject(DbxErrorSnackbarService);
  private readonly _document = inject(DOCUMENT);
  private readonly _registry = inject(DbxEditorRegistry);

  /**
   * Whether the keys work. Defaults to true.
   */
  readonly enabled = input(true, { alias: 'dbxEditorKeys', transform: booleanAttribute });

  constructor() {
    const listener = inject(DbxWindowKeyDownListenerDirective, { self: true });
    cleanSubscription(outputToObservable(listener.dbxWindowKeyDownListener).subscribe((x) => this._onKeydown(x)));
  }

  private _onKeydown(event: KeyboardEvent): void {
    const active = this._registry.activeSignal();

    if (this.enabled() && !event.defaultPrevented && (active == null || active === this._session)) {
      const isCommand = (event.metaKey || event.ctrlKey) && !event.altKey;
      const isTyping = isDbxEditorTypingTarget(event.target);
      const key = event.key.toLowerCase(); // with Shift the key is `Z`

      if (key === 'escape') {
        this._goOut(event, isTyping);
      } else if (isCommand && key === 's') {
        event.preventDefault();
        void this._run(() => this._session.save(), false); // a save that failed shows in the bar
      } else if (isCommand && !isTyping && key === 'z') {
        event.preventDefault();
        this._undoOrRedo(event.shiftKey);
      } else if (isCommand && !isTyping && key === 'y') {
        event.preventDefault();
        this._undoOrRedo(true);
      }
    }
  }

  private _undoOrRedo(isRedo: boolean): void {
    const status = this._session.statusSignal();

    if (isRedo && status.redo != null) {
      void this._run(() => this._session.redo(), true);
    } else if (!isRedo && (status.undo != null || status.isDrafting)) {
      void this._run(() => this._session.undo(), status.undo != null);
    }
  }

  private _goOut(event: KeyboardEvent, isTyping: boolean): void {
    const main = this._session.selectionSignal().at(-1);

    if (this._session.proposalsSignal().some((x) => x.isShown)) {
      event.preventDefault();
      void this._session.showProposal();
    } else if (this._session.cancelDraft()) {
      event.preventDefault();
    } else if (main != null && (!isTyping || this._canvas.isInPage(event.target))) {
      // Escape in a field of the panel must not close the form somebody is typing in
      const { activeElement } = this._document;
      event.preventDefault();
      this._session.setSelection(main.parent == null ? [] : [main.parent]);

      // the next key must not reach what is not selected any more, such as a box that the arrow keys move
      if (this._canvas.isInPage(activeElement)) {
        this._canvas.focusOn(main.parent, this._canvas.isInPanel(activeElement));
      }
    }
  }

  private async _run(run: () => Promise<DbxEditorCommitResult>, showRefusal: boolean): Promise<void> {
    try {
      const result = await run();

      if (!result.ok && showRefusal) {
        this._errorSnackbar.showSnackbarError(result.refusal);
      }
    } catch (e) {
      this._errorSnackbar.showSnackbarError(e as Error);
    }
  }
}
