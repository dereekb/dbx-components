import { afterNextRender, Directive, DOCUMENT, effect, inject, Injector, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DbxRouterService } from '@dereekb/dbx-core';
import { type DbxEditorAddress, DbxEditorCanvas, DbxEditorSession } from '@dereekb/dbx-web/editor';
import { type Maybe } from '@dereekb/util';
import { map } from 'rxjs';

/**
 * The query param that names the selected section. The state of the page declares it as a dynamic one, so the page stays when it changes.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_PARAM = 'section';

/**
 * Keeps the selected section in the URL, so that a link leads to it. Put it inside of `[dbxEditor]`.
 *
 * It selects what the URL names once, when the document is here. From then on the URL follows the selection, also while something is not published: the editor's bar only holds a change of the URL that leaves the page.
 */
@Directive({
  selector: '[docExtensionEditorExampleUrl]'
})
export class DocExtensionEditorExampleUrlDirective {
  private readonly _routerService = inject(DbxRouterService);
  private readonly _session = inject(DbxEditorSession);
  private readonly _canvas = inject(DbxEditorCanvas);
  private readonly _injector = inject(Injector);
  private readonly _document = inject(DOCUMENT);

  private readonly _namedSignal = toSignal(this._routerService.params$.pipe(map((x) => x[DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_PARAM] as Maybe<DbxEditorAddress>)));
  private readonly _isReadSignal = signal(false);

  constructor() {
    effect(() => {
      const isReady = this._session.documentSignal() != null && !this._isReadSignal();

      if (isReady) {
        untracked(() => this._selectNamed());
        this._isReadSignal.set(true);
      }
    });

    effect(() => {
      const selected = this._session.selectionSignal().at(-1)?.address ?? null;

      if (this._isReadSignal() && selected !== untracked(() => this._namedSignal() ?? null)) {
        void this._routerService.updateParams({ [DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_PARAM]: selected });
      }
    });
  }

  private _selectNamed(): void {
    const named = this._namedSignal();

    if (named != null && this._session.setSelection([named]).length === 0) {
      const show = () => this._canvas.bringIntoView(named);

      afterNextRender(
        () => {
          show();

          if (this._document.readyState !== 'complete') {
            this._document.defaultView?.addEventListener('load', show, { once: true }); // the styles still arrive, and the page grows with them
          }
        },
        { injector: this._injector }
      );
    }
  }
}
