import { CdkDrag, CdkDragPreview, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, computed, effect, type ElementRef, inject, viewChild } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { clean } from '@dereekb/dbx-core';
import { DbxButtonComponent } from '@dereekb/dbx-web';
import { areEqualPOJOValues } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { DbxEditorArranger } from './editor.arranger';
import { DbxEditorSession } from './editor.session';

/**
 * A section on the shelf.
 */
interface DbxEditorShelfItem {
  readonly address: DbxEditorAddress;
  readonly label: string;
}

/**
 * Holds sections on their way to another place. A section is dropped here, then the person scrolls or opens another page of the document, and drags it from here to its new place.
 *
 * `dbx-editor-bar` brings it, so only an app with a bar of its own needs it. Put it there in an element that hangs below the bar as a layer.
 *
 * During a drag it shows where to drop a section, as a layer over what is above it. While something is held, it shows a row with each one by name. During a drag that row cannot be seen, so that it covers no place of the page.
 *
 * What is held stays on the page, dimmed, until it is put down. So there is nothing to save or to undo until then, and putting it down is one change. A drag from here that ends beside every place, or where nothing takes the section, leaves it held.
 *
 * The same works without a pointer: Cmd or Ctrl with X holds the section that has the focus, and with V puts the first one that is held behind it. `dbx-editor-move-buttons` has a button for each.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-shelf
 * @dbxWebCategory misc
 * @dbxWebRelated editor-bar, editor-section, editor-move-buttons
 * @dbxWebMinimalExample ```html
 * <dbx-editor-shelf></dbx-editor-shelf>
 * ```
 *
 * @example
 * ```html
 * <header style="position: relative">
 *   <app-bar></app-bar>
 *   <div style="position: absolute; top: 100%; right: 0; width: 22rem"><dbx-editor-shelf></dbx-editor-shelf></div>
 * </header>
 * ```
 */
@Component({
  selector: 'dbx-editor-shelf',
  template: `
    @if (isDraggingSignal()) {
      <!-- hidden from screen readers, since only a pointer can drop something here -->
      <div #zone class="dbx-editor-shelf-zone" aria-hidden="true" [class.dbx-editor-shelf-zone-over]="arranger.isOverShelfSignal()">
        <mat-icon class="dbx-editor-grip-icon">inventory_2</mat-icon>
        <span class="dbx-editor-grip-label">Drop here to hold it</span>
      </div>
    }
    @if (itemsSignal().length > 0) {
      <div class="dbx-editor-shelf-row" role="group" aria-label="Held" [class.dbx-editor-shelf-row-hidden]="isDraggingSignal()" cdkDropList cdkDropListSortingDisabled cdkDropListAutoScrollDisabled>
        <span class="dbx-editor-shelf-title" aria-hidden="true">Held</span>
        @for (item of itemsSignal(); track item.address) {
          <div class="dbx-editor-shelf-item">
            <!-- the @if takes the grip out for one render, which ends its drag -->
            @if (!arranger.isGripOutSignal()) {
              <div class="dbx-editor-grip" aria-hidden="true" cdkDrag (cdkDragStarted)="arranger.startHeld(item.address)" (cdkDragMoved)="arranger.dragTo($event.pointerPosition)" (cdkDragEnded)="arranger.drop($event.dropPoint)">
                <mat-icon class="dbx-editor-grip-icon">drag_indicator</mat-icon>
                <span class="dbx-editor-grip-label">{{ item.label }}</span>
                <ng-template cdkDragPreview>
                  <div class="dbx-editor-grip dbx-editor-grip-preview">
                    <span class="dbx-editor-grip-label">{{ item.label }}</span>
                  </div>
                </ng-template>
              </div>
            }
            <dbx-button icon="close" [ariaLabel]="'Let go of ' + item.label" (buttonClick)="arranger.letGo(item.address)"></dbx-button>
          </div>
        }
      </div>
    }
  `,
  host: {
    class: 'dbx-editor-shelf'
  },
  imports: [CdkDrag, CdkDragPreview, CdkDropList, DbxButtonComponent, MatIcon]
})
export class DbxEditorShelfComponent {
  private readonly _session = inject(DbxEditorSession);

  readonly arranger = inject(DbxEditorArranger);

  readonly zoneElement = viewChild<ElementRef<HTMLElement>>('zone');

  readonly isDraggingSignal = computed(() => this.arranger.draggedSignal() != null);
  readonly itemsSignal = computed<readonly DbxEditorShelfItem[]>(
    () => {
      this._session.documentSignal(); // a label depends on the document
      return this.arranger.heldSignal().map((address) => ({ address, label: this.arranger.labelOf(address) }));
    },
    { equal: areEqualPOJOValues }
  );

  constructor() {
    effect(() => this.arranger.setShelfElement(this.zoneElement()?.nativeElement));
    clean(() => this.arranger.setShelfElement(undefined));
  }
}
