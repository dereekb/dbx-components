import { Directive, ElementRef, inject, Renderer2 } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { setDbxEditorAttributeFunction } from './editor.attribute';
import { DbxEditorCanvas } from './editor.canvas';

/**
 * Marks the element that holds the whole page. `dbx-editor-frame` brings it, so only an app with a frame of its own needs it.
 *
 * Inside it a click beside everything selects nothing, and a click on a link does not follow the link. It takes the focus when nothing on it is left that could. With no `[dbxEditor]` around it, it does nothing.
 *
 * @example
 * ```html
 * <div [dbxEditor]="source">
 *   <dbx-editor-bar></dbx-editor-bar>
 *   <div style="position: relative">
 *     <main dbxEditorPage><app-page [page]="page()"></app-page></main>
 *     <dbx-editor-marks></dbx-editor-marks>
 *   </div>
 * </div>
 * ```
 */
@Directive({
  selector: '[dbxEditorPage]'
})
export class DbxEditorPageDirective {
  constructor() {
    const canvas = inject(DbxEditorCanvas, { optional: true });

    if (canvas != null) {
      const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
      setDbxEditorAttributeFunction(inject(Renderer2), element)('tabindex', '-1');
      canvas.setPageElement(element);
      clean(() => canvas.setPageElement(undefined));
    }
  }
}
