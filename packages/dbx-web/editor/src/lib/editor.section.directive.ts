import { booleanAttribute, Directive, ElementRef, inject, input, Renderer2 } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { DbxEditorCanvas } from './editor.canvas';
import { DbxEditorSelectableDirective } from './editor.selectable.directive';

/**
 * Makes an element of the page stand for a section: a thing that can be selected, and moved within its `[dbxEditorContainer]` and into another one.
 *
 * It is a `[dbxEditorSelectable]` too, so an element has one of the two. With no `[dbxEditor]` around it, it does nothing at all.
 *
 * A person moves a section by the grip that shows on top of it, in a list of the panel with the mouse anywhere on its row, with Alt and the up or down arrow, by way of the shelf, or with `dbx-editor-move-buttons`. Each way asks the document source's `editsForMove` which places take it, and makes one change.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-section
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-container, editor-selectable, editor-shelf, editor-move-buttons
 * @dbxWebMinimalExample ```html
 * <p [dbxEditorSection]="section.id">{{ section.text }}</p>
 * ```
 *
 * @example
 * ```html
 * <main dbxEditorContainer>
 *   @for (section of sections(); track section.id) {
 *     <p [dbxEditorSection]="section.id">{{ section.text }}</p>
 *   }
 * </main>
 * ```
 */
@Directive({
  selector: '[dbxEditorSection]',
  hostDirectives: [{ directive: DbxEditorSelectableDirective, inputs: ['dbxEditorSelectable: dbxEditorSection'] }]
})
export class DbxEditorSectionDirective {
  constructor() {
    const canvas = inject(DbxEditorCanvas, { optional: true });

    if (canvas != null) {
      const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
      inject(Renderer2).addClass(element, 'dbx-editor-section');
      clean(canvas.registerSection(element));
    }
  }
}

/**
 * Makes an element of the page hold sections. A `[dbxEditorSection]` belongs to the nearest container around it, and one without any cannot be moved.
 *
 * With no address it is the document itself. An element can be a section and a container, such as a row of columns. With no `[dbxEditor]` around it, it does nothing at all.
 *
 * It does not say what it takes: the document source's `editsForMove` does, for a person and for an agent alike. Nor does it say which way it runs. That is read from the screen, so a row that stacks on a phone needs nothing.
 *
 * With `dbxEditorContainerPointerOnly` it takes a section only when it is dropped there. The arrow keys and the move buttons go past it, so that a section does not land in it by surprise, such as in a row of a list that stands for a whole page. They still move a section that lies in it. By key, a section that is held goes into it with Cmd or Ctrl and V, when the element stands for something that can have the focus. Offer the same move in another way too, such as with a tool, for somebody who can neither drag nor use a keyboard.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-container
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-section
 * @dbxWebMinimalExample ```html
 * <main dbxEditorContainer>Body</main>
 * ```
 *
 * @example
 * ```html
 * <section class="columns" [dbxEditorSection]="row.id" [dbxEditorContainer]="row.id">
 *   @for (section of sectionsIn(row.id); track section.id) {
 *     <p [dbxEditorSection]="section.id">{{ section.text }}</p>
 *   }
 * </section>
 * ```
 *
 * @example
 * ```html
 * <li [dbxEditorContainer]="page.id" dbxEditorContainerPointerOnly>{{ page.name }}</li>
 * ```
 */
@Directive({
  selector: '[dbxEditorContainer]'
})
export class DbxEditorContainerDirective {
  /**
   * What holds the sections. None = the document itself.
   */
  readonly address = input<Maybe<DbxEditorAddress>>(undefined, { alias: 'dbxEditorContainer' });
  /**
   * Whether it takes sections by pointer only. Defaults to false.
   */
  readonly pointerOnly = input(false, { alias: 'dbxEditorContainerPointerOnly', transform: booleanAttribute });

  constructor() {
    const canvas = inject(DbxEditorCanvas, { optional: true });

    if (canvas != null) {
      clean(canvas.registerContainer({ element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement, addressSignal: this.address, isPointerOnlySignal: this.pointerOnly }));
    }
  }
}
