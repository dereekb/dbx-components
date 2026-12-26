import { afterRenderEffect, Component, inject, signal } from '@angular/core';
import { DbxButtonComponent, DbxButtonSpacerDirective } from '@dereekb/dbx-web';
import { areEqualPOJOValues, type Maybe } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { type DbxEditorArrangeDirection } from './editor.arrange';
import { DbxEditorArranger } from './editor.arranger';
import { DbxEditorCanvas } from './editor.canvas';
import { DbxEditorSession } from './editor.session';

interface DbxEditorMoveButtonsState {
  readonly address: DbxEditorAddress;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  readonly canHold: boolean;
  /**
   * What the first section that is held is called. None = nothing is held, or it is the selected one.
   */
  readonly putLabel: Maybe<string>;
}

/**
 * Moves the selected section with "Move up" and "Move down": past its neighbor, into a container and out of it.
 *
 * "Hold" takes it onto the shelf. While another one is held there, a button puts that right behind the selected one, or into it when it cannot lie beside it. See `dbx-editor-shelf`.
 *
 * Put it in the panel of every page that can be arranged. It is the way for somebody who can neither drag nor use a keyboard, such as on a phone.
 *
 * It shows only while one section, or one thing in a section, is selected.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-move-buttons
 * @dbxWebCategory misc
 * @dbxWebRelated editor-section, editor-shelf, editor-tool-panel
 * @dbxWebMinimalExample ```html
 * <dbx-editor-move-buttons></dbx-editor-move-buttons>
 * ```
 *
 * @example
 * ```html
 * <div panel>
 *   <dbx-editor-tool-panel [tools]="tools"></dbx-editor-tool-panel>
 *   <dbx-editor-move-buttons></dbx-editor-move-buttons>
 * </div>
 * ```
 */
@Component({
  selector: 'dbx-editor-move-buttons',
  template: `
    @if (stateSignal(); as state) {
      <dbx-button stroked icon="arrow_upward" text="Move up" [disabled]="!state.canMoveUp" (buttonClick)="move(-1)"></dbx-button>
      <dbx-button-spacer></dbx-button-spacer>
      <dbx-button stroked icon="arrow_downward" text="Move down" [disabled]="!state.canMoveDown" (buttonClick)="move(1)"></dbx-button>
      <dbx-button-spacer></dbx-button-spacer>
      <dbx-button stroked icon="inventory_2" text="Hold" [disabled]="!state.canHold" (buttonClick)="hold()"></dbx-button>
      @if (state.putLabel; as label) {
        <dbx-button-spacer></dbx-button-spacer>
        <dbx-button stroked icon="move_down" [text]="'Put ' + label + ' here'" (buttonClick)="putHeld()"></dbx-button>
      }
    }
  `,
  host: {
    class: 'dbx-editor-move-buttons'
  },
  imports: [DbxButtonComponent, DbxButtonSpacerDirective]
})
export class DbxEditorMoveButtonsComponent {
  private readonly _session = inject(DbxEditorSession);
  private readonly _canvas = inject(DbxEditorCanvas);
  private readonly _arranger = inject(DbxEditorArranger);

  private readonly _stateSignal = signal<Maybe<DbxEditorMoveButtonsState>>(undefined, { equal: areEqualPOJOValues });
  readonly stateSignal = this._stateSignal.asReadonly();

  constructor() {
    // the order of the sections is read from the page, so it has to be drawn first
    afterRenderEffect({
      read: () => {
        this._session.documentSignal();
        this._arranger.heldSignal();
        this._stateSignal.set(this._readState());
      }
    });
  }

  move(direction: DbxEditorArrangeDirection): void {
    const address = this.stateSignal()?.address;

    if (address != null) {
      void this._arranger.moveBy(address, direction);
    }
  }

  hold(): void {
    const address = this.stateSignal()?.address;

    if (address != null) {
      this._arranger.hold(address);
    }
  }

  putHeld(): void {
    const address = this.stateSignal()?.address;

    if (address != null) {
      void this._arranger.putHeld(address);
    }
  }

  private _readState(): Maybe<DbxEditorMoveButtonsState> {
    const selection = this._session.selectionSignal();
    const address = selection.length === 1 ? this._canvas.sectionOf(selection[0].address)?.addressSignal() : undefined;
    const held = this._arranger.heldSignal();

    return address == null
      ? undefined
      : {
          address,
          canMoveUp: this._arranger.canMoveBy(address, -1),
          canMoveDown: this._arranger.canMoveBy(address, 1),
          canHold: !held.includes(address),
          putLabel: held.length === 0 || held[0] === address ? undefined : this._arranger.labelOf(held[0])
        };
  }
}
