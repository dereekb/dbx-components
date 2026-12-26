import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { type DbxEditorDraft, DbxEditorOwnSelectionDirective, DbxEditorSelectableDirective, DbxEditorSession } from '@dereekb/dbx-web/editor';
import { type DbxLayoutBoxesBoxChange, DbxLayoutBoxesCanvasComponent, type DbxLayoutBoxItemId } from '@dereekb/dbx-web/layout-boxes';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { DOC_FORM_LAYOUT_BOXES_SCENE_IMAGE_URL, docFormLayoutBoxStyle } from '../../form/component/layoutboxes.example';
import { type DocExtensionEditorExamplePicture, type DocExtensionEditorExamplePictureEdit, docExtensionEditorExamplePictureItems } from './editor.example.picture';

/**
 * How long the arrow keys rest before their steps become one change.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_KEYS_REST: Milliseconds = 400;

/**
 * A box that is being moved, and its draft.
 */
interface DocExtensionEditorExampleMovingBox extends DbxLayoutBoxesBoxChange {
  readonly draft: DbxEditorDraft<DocExtensionEditorExamplePictureEdit>;
  /**
   * Whether the draft waits for its answer. The next step then begins another one.
   */
  readonly isEnding: boolean;
}

/**
 * The example picture with its boxes. With an editor around, the boxes can be moved and resized. Without one it only shows them.
 */
@Component({
  selector: 'doc-extension-editor-example-picture',
  template: `
    <dbx-layout-boxes-canvas
      dbxEditorOwnSelection
      [items]="itemsSignal()"
      [canvas]="canvas"
      [imageUrl]="imageUrl"
      [itemStyle]="itemStyle"
      [readonly]="!session"
      [selectedId]="selectedIdSignal()"
      (selectedIdChange)="select($event)"
      (boxMove)="drag($event)"
      (boxChange)="drop($event)"
      (boxCancel)="cancel()"></dbx-layout-boxes-canvas>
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
  imports: [DbxEditorOwnSelectionDirective, DbxEditorSelectableDirective, DbxLayoutBoxesCanvasComponent]
})
export class DocExtensionEditorExamplePictureComponent {
  readonly session = inject(DbxEditorSession, { optional: true }) as Maybe<DbxEditorSession<DocExtensionEditorExamplePicture, DocExtensionEditorExamplePictureEdit>>;

  readonly picture = input<Maybe<DocExtensionEditorExamplePicture>>();

  readonly canvas = { width: 16, height: 9 };
  readonly imageUrl = DOC_FORM_LAYOUT_BOXES_SCENE_IMAGE_URL;
  readonly itemStyle = docFormLayoutBoxStyle;

  /**
   * The box stays where the pointer or the last key left it, until its draft has answered.
   */
  private readonly _moving = signal<Maybe<DocExtensionEditorExampleMovingBox>>(undefined);
  private _restTimer: ReturnType<typeof setTimeout> | undefined;

  readonly itemsSignal = computed(() => {
    const picture = this.picture();
    const moving = this._moving();
    const items = picture == null ? [] : docExtensionEditorExamplePictureItems(picture);
    return moving == null ? items : items.map((x) => (x.id === moving.id ? { ...x, box: moving.box } : x));
  });

  readonly selectedIdSignal = computed(() => this.session?.selectionSignal().at(-1)?.address);

  constructor() {
    // an Undo drops the draft too, and then the box goes back at once
    effect(() => {
      const isDropped = this._moving() != null && this.session?.statusSignal().isDrafting === false;

      if (isDropped) {
        untracked(() => this._moving.set(undefined));
      }
    });

    clean(() => this._commit());
  }

  select(id: Maybe<DbxLayoutBoxItemId>): void {
    this.session?.setSelection(id == null ? [] : [id]);
  }

  /**
   * One step of a drag. The edit says where the box is now, so only the newest one counts.
   *
   * @param change - The box.
   */
  drag(change: DbxLayoutBoxesBoxChange): void {
    const { session } = this;
    const moving = this._moving();

    if (session != null && change.id != null) {
      const draft = moving?.id === change.id && !moving.isEnding ? moving.draft : session.beginDraft({ label: 'Move box' });
      draft.update([{ op: 'box.place', id: change.id, box: change.box }]);
      this._moving.set({ ...change, draft, isEnding: false });
    }
  }

  /**
   * The end of a drag, or one step of an arrow key. A key that is held down is one change, once it rests.
   *
   * @param change - The box.
   */
  drop(change: DbxLayoutBoxesBoxChange): void {
    const isDrag = this._moving()?.isEnding === false && this._restTimer == null;
    this.drag(change);

    if (isDrag) {
      this._commit();
    } else {
      clearTimeout(this._restTimer);
      this._restTimer = setTimeout(() => this._commit(), DOC_EXTENSION_EDITOR_EXAMPLE_KEYS_REST);
    }
  }

  cancel(): void {
    this._moving()?.draft.cancel();
    this._moving.set(undefined);
  }

  private _commit(): void {
    const moving = this._moving();

    clearTimeout(this._restTimer);
    this._restTimer = undefined;

    if (moving != null && !moving.isEnding) {
      this._moving.set({ ...moving, isEnding: true });
      void moving.draft.commit('shown').then(() => {
        if (this._moving()?.draft === moving.draft) {
          this._moving.set(undefined);
        }
      });
    }
  }
}
