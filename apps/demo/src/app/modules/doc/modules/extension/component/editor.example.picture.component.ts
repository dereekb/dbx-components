import { Component, computed, input } from '@angular/core';
import { DbxEditorBoxesDirective, DbxEditorSelectableDirective } from '@dereekb/dbx-web/editor';
import { DbxLayoutBoxesCanvasComponent } from '@dereekb/dbx-web/layout-boxes';
import { type Maybe } from '@dereekb/util';
import { DOC_FORM_LAYOUT_BOXES_SCENE_IMAGE_URL, docFormLayoutBoxStyle } from '../../form/component/layoutboxes.example';
import { DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BOXES, type DocExtensionEditorExamplePicture, docExtensionEditorExamplePictureItems } from './editor.example.picture';

/**
 * The example picture with its boxes. With an editor around, the boxes can be moved and resized. Without one it only shows them.
 */
@Component({
  selector: 'doc-extension-editor-example-picture',
  template: `
    <dbx-layout-boxes-canvas [items]="itemsSignal()" [canvas]="canvas" [imageUrl]="imageUrl" [itemStyle]="itemStyle" [dbxEditorBoxes]="boxesConfig"></dbx-layout-boxes-canvas>
    <ul class="doc-editor-picture-labels">
      @for (box of picture()?.boxes ?? []; track box.id) {
        <li [dbxEditorSelectable]="box.id">{{ box.label }}</li>
      }
    </ul>
  `,
  styles: `
    .doc-editor-picture-labels {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1.5rem;
      margin: 0;
      padding: 1rem 1.5rem;
      list-style: none;
    }
  `,
  imports: [DbxEditorBoxesDirective, DbxEditorSelectableDirective, DbxLayoutBoxesCanvasComponent]
})
export class DocExtensionEditorExamplePictureComponent {
  readonly picture = input<Maybe<DocExtensionEditorExamplePicture>>();

  readonly canvas = { width: 16, height: 9 };
  readonly imageUrl = DOC_FORM_LAYOUT_BOXES_SCENE_IMAGE_URL;
  readonly itemStyle = docFormLayoutBoxStyle;
  readonly boxesConfig = DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BOXES;

  readonly itemsSignal = computed(() => {
    const picture = this.picture();
    return picture == null ? [] : docExtensionEditorExamplePictureItems(picture);
  });
}
