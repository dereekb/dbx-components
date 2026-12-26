import { Directive, ElementRef, inject } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { DbxEditorCanvas } from './editor.canvas';

/**
 * Marks a part of the page that decides itself what a click on it selects, such as a picture with boxes that lie on each other.
 *
 * `[dbxEditor]` then leaves the selection alone for every click inside of it. The part calls `setSelection` of the `DbxEditorSession`.
 *
 * It does nothing when no editor is around.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-own-selection
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-selectable, layout-boxes-canvas
 * @dbxWebMinimalExample ```html
 * <div dbxEditorOwnSelection>Body</div>
 * ```
 *
 * @example
 * ```html
 * <dbx-layout-boxes-canvas dbxEditorOwnSelection [items]="boxes()" [selectedId]="selectedId()" (selectedIdChange)="select($event)"></dbx-layout-boxes-canvas>
 * ```
 */
@Directive({
  selector: '[dbxEditorOwnSelection]'
})
export class DbxEditorOwnSelectionDirective {
  constructor() {
    const canvas = inject(DbxEditorCanvas, { optional: true });

    if (canvas != null) {
      clean(canvas.registerOwnSelection(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement));
    }
  }
}
