import { computed, Directive, effect, ElementRef, inject, input, Renderer2 } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { areEqualPOJOValues, type Maybe } from '@dereekb/util';
import { type DbxEditorAddress, type DbxEditorNode } from './editor';
import { setDbxEditorAttributeFunction } from './editor.attribute';
import { DbxEditorCanvas } from './editor.canvas';
import { DbxEditorSession } from './editor.session';

/**
 * Makes an element of the page stand for one thing in the document, so that it can be selected by click and by keyboard.
 *
 * With no `[dbxEditor]` around it, it does nothing at all. So the same template draws the page for its readers and in the editor.
 *
 * With an editor, it only sets classes and attributes, and none of them changes the size or the place of anything:
 *
 * - `dbx-editor-selectable`, and beside it `-selected`, `-main` (the last one selected), `-hovered`, `-touched` (what a change reached a moment ago. On the page `dbx-editor-marks` flashes over it), `-news` (when that was somebody else's), `-proposed` (what a pending proposal would change), `-dragged` and `-held` (what waits on the shelf for its new place)
 * - `tabindex`, `aria-current` and `aria-describedby`. One that the element has itself is left alone.
 *
 * Use `[dbxEditorSection]` in its place for something that can be moved.
 *
 * It never sets a role, so a heading stays a heading. An address that names nothing in the document cannot be selected.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-selectable
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-frame, editor-section
 * @dbxWebMinimalExample ```html
 * <h2 [dbxEditorSelectable]="section.id">{{ section.text }}</h2>
 * ```
 *
 * @example
 * ```html
 * <section [dbxEditorSelectable]="section.id">
 *   <h2 [dbxEditorSelectable]="section.id + '/title'">{{ section.title }}</h2>
 *   <p [dbxEditorSelectable]="section.id + '/text'">{{ section.text }}</p>
 * </section>
 * ```
 */
@Directive({
  selector: '[dbxEditorSelectable]',
  exportAs: 'dbxEditorSelectable'
})
export class DbxEditorSelectableDirective {
  /**
   * What the element stands for. None = nothing, and the element is left alone.
   */
  readonly address = input<Maybe<DbxEditorAddress>>(undefined, { alias: 'dbxEditorSelectable' });

  constructor() {
    const canvas = inject(DbxEditorCanvas, { optional: true });

    // no host bindings: one that is null would take away an attribute the app set itself
    if (canvas != null) {
      this._connect(canvas);
    }
  }

  private _connect(canvas: DbxEditorCanvas): void {
    const session = inject(DbxEditorSession);
    const renderer = inject(Renderer2);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const setAttribute = setDbxEditorAttributeFunction(renderer, element);

    const nodeSignal = computed<Maybe<DbxEditorNode>>(
      () => {
        const address = this.address();
        session.documentSignal(); // what an address names depends on the document
        return address == null ? undefined : session.nodeOf(address);
      },
      { equal: areEqualPOJOValues }
    );
    const addressSignal = computed(() => nodeSignal()?.address);

    const setClass = (name: string, isSet: boolean) => {
      if (isSet) {
        renderer.addClass(element, name);
      } else {
        renderer.removeClass(element, name);
      }
    };

    effect(() => {
      const address = addressSignal();
      const selection = session.selectionSignal();
      const isSelectable = address != null;
      const isSelected = isSelectable && selection.some((x) => x.address === address);

      setClass('dbx-editor-selectable', isSelectable);
      setClass('dbx-editor-selectable-selected', isSelected);
      setClass('dbx-editor-selectable-main', isSelected && selection.at(-1)?.address === address);
      setAttribute('tabindex', isSelectable ? '0' : undefined);
      setAttribute('aria-current', isSelected ? 'true' : undefined);
      setAttribute('aria-describedby', isSelectable ? canvas.helpIdSignal() : undefined);
    });

    effect(() => {
      const address = addressSignal();

      setClass('dbx-editor-selectable-hovered', address != null && canvas.hoveredSignal() === address);
      setClass('dbx-editor-selectable-touched', address != null && canvas.touchedSignal().has(address));
      setClass('dbx-editor-selectable-news', address != null && canvas.newsSignal().has(address));
      setClass('dbx-editor-selectable-proposed', address != null && canvas.proposedSignal().has(address));
      setClass('dbx-editor-selectable-dragged', address != null && canvas.draggedSignal() === address);
      setClass('dbx-editor-selectable-held', address != null && canvas.heldSignal().has(address));
    });

    clean(canvas.register({ element, addressSignal }));
  }
}
