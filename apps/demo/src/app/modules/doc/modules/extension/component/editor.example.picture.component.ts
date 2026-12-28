import { Component, computed, input } from '@angular/core';
import { DbxEditorBoxesDirective, DbxEditorContainerDirective, DbxEditorOwnSelectionDirective, DbxEditorSectionDirective, DbxEditorSelectableDirective } from '@dereekb/dbx-web/editor';
import { DbxLayoutBoxesCanvasComponent, DbxLayoutBoxesZoomButtonsComponent } from '@dereekb/dbx-web/layout-boxes';
import { type Maybe } from '@dereekb/util';
import { DOC_FORM_LAYOUT_BOXES_SCENE_IMAGE_URL, docFormLayoutBoxStyle } from '../../form/component/layoutboxes.example';
import { DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BOXES, docExtensionEditorExampleBoxesOf, type DocExtensionEditorExamplePicture, docExtensionEditorExamplePictureItems } from './editor.example.picture';

/**
 * The example picture with its boxes. With an editor around, the boxes can be moved and resized. Without one it only shows them. It can be zoomed either way.
 */
@Component({
  selector: 'doc-extension-editor-example-picture',
  template: `
    <dbx-layout-boxes-canvas #boxes [items]="itemsSignal()" [canvas]="canvas" [imageUrl]="imageUrl" [itemStyle]="itemStyle" [minSide]="0.005" zoomable [dbxEditorBoxes]="boxesConfig"></dbx-layout-boxes-canvas>
    <div class="doc-editor-picture-zoom">
      <dbx-layout-boxes-zoom-buttons [canvas]="boxes" dbxEditorOwnSelection></dbx-layout-boxes-zoom-buttons>
    </div>
    <ul class="doc-editor-picture-labels">
      @for (box of boxesSignal(); track box.id) {
        <li [dbxEditorSelectable]="box.id">{{ box.label }}</li>
      }
    </ul>
  `,
  styles: `
    .doc-editor-picture-zoom {
      display: flex;
      justify-content: flex-end;
    }

    .doc-editor-picture-labels {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1.5rem;
      margin: 0;
      padding: 0 1.5rem 1rem;
      list-style: none;
    }
  `,
  imports: [DbxEditorBoxesDirective, DbxEditorOwnSelectionDirective, DbxEditorSelectableDirective, DbxLayoutBoxesCanvasComponent, DbxLayoutBoxesZoomButtonsComponent]
})
export class DocExtensionEditorExamplePictureComponent {
  readonly picture = input<Maybe<DocExtensionEditorExamplePicture>>();

  readonly canvas = { width: 16, height: 9 };
  readonly imageUrl = DOC_FORM_LAYOUT_BOXES_SCENE_IMAGE_URL;
  readonly itemStyle = docFormLayoutBoxStyle;
  readonly boxesConfig = DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BOXES;

  readonly boxesSignal = computed(() => {
    const picture = this.picture();
    return picture == null ? [] : docExtensionEditorExampleBoxesOf(picture);
  });
  readonly itemsSignal = computed(() => {
    const picture = this.picture();
    return picture == null ? [] : docExtensionEditorExamplePictureItems(picture);
  });
}

/**
 * A list of the boxes for the panel. A row stands for the same thing as its box, and can be moved like a section of a page. The list scrolls by itself.
 */
@Component({
  selector: 'doc-extension-editor-example-box-list',
  template: `
    <p class="dbx-hint">Boxes in order</p>
    <ol class="doc-editor-box-list" dbxEditorContainer aria-label="Boxes in order">
      @for (box of boxesSignal(); track box.id) {
        <li class="doc-editor-box-row" [dbxEditorSection]="box.id">{{ box.label }}</li>
      }
    </ol>
  `,
  styles: `
    .doc-editor-box-list {
      max-height: 6.5rem;
      margin: 0;
      padding: 2px;
      overflow-y: auto;
      list-style: none;
    }

    .doc-editor-box-row {
      padding: 0.5rem 0.75rem;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
  `,
  imports: [DbxEditorContainerDirective, DbxEditorSectionDirective]
})
export class DocExtensionEditorExampleBoxListComponent {
  readonly picture = input<Maybe<DocExtensionEditorExamplePicture>>();

  readonly boxesSignal = computed(() => {
    const picture = this.picture();
    return picture == null ? [] : docExtensionEditorExampleBoxesOf(picture);
  });
}
