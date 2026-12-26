import { CdkDrag, CdkDragPreview, CdkDropList } from '@angular/cdk/drag-drop';
import { afterRenderEffect, Component, DestroyRef, DOCUMENT, type ElementRef, inject, NgZone, signal, untracked, viewChild } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { clean } from '@dereekb/dbx-core';
import { DbxErrorComponent } from '@dereekb/dbx-web';
import { areEqualPOJOValues, type ErrorInput, type Maybe, type Pixels } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { type DbxEditorArrangeRect } from './editor.arrange';
import { DbxEditorArranger } from './editor.arranger';
import { DbxEditorCanvas, type DbxEditorCanvasPart } from './editor.canvas';
import { DbxEditorSession } from './editor.session';

/**
 * How much room the grip needs above its section. With less, it lies on the section.
 */
const GRIP_ROOM: Pixels = 28;

/**
 * A box, measured from the corner of the layer.
 */
interface DbxEditorMarkBox {
  readonly left: Pixels;
  readonly top: Pixels;
  readonly width: Pixels;
  readonly height: Pixels;
}

interface DbxEditorMarkGrip extends DbxEditorMarkBox {
  readonly address: DbxEditorAddress;
  readonly label: string;
  readonly isInside: boolean;
}

interface DbxEditorMarkRefusal extends DbxEditorMarkBox {
  readonly error: ErrorInput;
}

/**
 * What the editor draws on top of the page to move its sections: a grip with the name of the section, the line where it would land, and why the last move did not work.
 *
 * `dbx-editor-frame` brings it. An app with a frame of its own puts it after the page, in an element with `position: relative` that holds both.
 *
 * It is a layer, so nothing on the page changes its size or its place, not during a drag either: the grip is what is dragged, and the section stays where it is until it is dropped.
 *
 * The grip is on the section under the pointer, or else on the selected one. While the pointer is inside the selected section it stays there, so that a section full of others can be taken too.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-marks
 * @dbxWebCategory misc
 * @dbxWebRelated editor-frame, editor-section, editor-container
 * @dbxWebMinimalExample ```html
 * <dbx-editor-marks></dbx-editor-marks>
 * ```
 *
 * @example
 * ```html
 * <div style="position: relative">
 *   <main dbxEditorPage><app-page [page]="page()"></app-page></main>
 *   <dbx-editor-marks></dbx-editor-marks>
 * </div>
 * ```
 */
@Component({
  selector: 'dbx-editor-marks',
  template: `
    <div #layer class="dbx-editor-marks-layer" cdkDropList cdkDropListSortingDisabled>
      @if (gripSignal(); as grip) {
        <div class="dbx-editor-mark" [class.dbx-editor-mark-inside]="grip.isInside" [style.left.px]="grip.left" [style.top.px]="grip.top" [style.width.px]="grip.width">
          <!-- the @if takes the grip out for one render, which ends its drag -->
          @if (!arranger.isGripOutSignal()) {
            <!-- hidden from screen readers and from Tab, since the keys and the move buttons do the same -->
            <div class="dbx-editor-grip" aria-hidden="true" cdkDrag (cdkDragStarted)="arranger.start(grip.address)" (cdkDragMoved)="arranger.dragTo($event.pointerPosition)" (cdkDragEnded)="arranger.drop($event.dropPoint)" (click)="selectGrip()">
              <mat-icon class="dbx-editor-grip-icon">drag_indicator</mat-icon>
              <span class="dbx-editor-grip-label">{{ grip.label }}</span>
              <ng-template cdkDragPreview>
                <div class="dbx-editor-grip dbx-editor-grip-preview">
                  <span class="dbx-editor-grip-label">{{ grip.label }}</span>
                </div>
              </ng-template>
            </div>
          }
        </div>
      }
      @if (lineSignal(); as line) {
        <div class="dbx-editor-drop-line" [style.left.px]="line.left" [style.top.px]="line.top" [style.width.px]="line.width" [style.height.px]="line.height"></div>
      }
      <div role="alert">
        @if (refusalSignal(); as refusal) {
          <div class="dbx-editor-move-refusal" [style.left.px]="refusal.left" [style.top.px]="refusal.top + refusal.height" [style.max-width.px]="refusal.width">
            <dbx-error [error]="refusal.error"></dbx-error>
          </div>
        }
      </div>
    </div>
  `,
  host: {
    class: 'dbx-editor-marks'
  },
  imports: [CdkDrag, CdkDragPreview, CdkDropList, DbxErrorComponent, MatIcon]
})
export class DbxEditorMarksComponent {
  private readonly _session = inject(DbxEditorSession);
  private readonly _canvas = inject(DbxEditorCanvas);

  readonly arranger = inject(DbxEditorArranger);

  readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer');

  private readonly _gripSignal = signal<Maybe<DbxEditorMarkGrip>>(undefined, { equal: areEqualPOJOValues });
  private readonly _lineSignal = signal<Maybe<DbxEditorMarkBox>>(undefined, { equal: areEqualPOJOValues });
  private readonly _refusalSignal = signal<Maybe<DbxEditorMarkRefusal>>(undefined);
  /**
   * Counts what moves the page without a render of ours: scrolling, and anything that changes its size.
   */
  private readonly _shiftCountSignal = signal(0);

  readonly gripSignal = this._gripSignal.asReadonly();
  readonly lineSignal = this._lineSignal.asReadonly();
  readonly refusalSignal = this._refusalSignal.asReadonly();

  constructor() {
    // the marks are measured once the page is drawn, never while it is
    afterRenderEffect({
      read: () => {
        this._session.documentSignal();
        this._shiftCountSignal();
        untracked(() => this.arranger.refresh());
        this._gripSignal.set(this._measureGrip());
        this._refusalSignal.set(this._measureRefusal());
      }
    });

    // apart from the rest: once a section is let go, its line stays on the page and does not follow the pointer
    afterRenderEffect({
      read: () => {
        const place = this.arranger.placeSignal();
        this._lineSignal.set(place == null ? undefined : this._boxOf(place.line));
      }
    });

    afterRenderEffect(() => {
      if (this.arranger.isGripOutSignal()) {
        this.arranger.putGripBack();
      }
    });

    this._watchShifts();
    inject(DestroyRef).onDestroy(() => this.arranger.cancel());
  }

  /**
   * A click on the grip that drags nothing selects its section.
   */
  selectGrip(): void {
    const address = this.gripSignal()?.address;

    if (address != null) {
      this._session.setSelection([address]);
    }
  }

  private _watchShifts(): void {
    const { defaultView } = inject(DOCUMENT);
    const onShift = () => this._shiftCountSignal.update((x) => x + 1);

    inject(NgZone).runOutsideAngular(() => {
      const observer = new ResizeObserver(onShift);

      // a section that changes its size moves the ones after it, also when the page as a whole stays as large
      afterRenderEffect({
        read: (onCleanup) => {
          [this.layer().nativeElement, ...this._canvas.sections().map((x) => x.element)].forEach((x) => observer.observe(x));
          onCleanup(() => observer.disconnect());
        }
      });

      // in the capture phase, since the scrolling of an element inside the page does not bubble
      defaultView?.addEventListener('scroll', onShift, { capture: true, passive: true });

      clean(() => {
        observer.disconnect();
        defaultView?.removeEventListener('scroll', onShift, { capture: true });
      });
    });
  }

  private _measureGrip(): Maybe<DbxEditorMarkGrip> {
    const section = this._gripSection();
    const address = section?.addressSignal();
    let result: Maybe<DbxEditorMarkGrip>;

    if (section != null && address != null) {
      const box = this._boxOf(section.element.getBoundingClientRect());
      result = { ...box, address, label: this.arranger.labelOf(address), isInside: box.top < GRIP_ROOM };
    }

    return result;
  }

  private _gripSection(): Maybe<DbxEditorCanvasPart> {
    const dragged = this._sectionOf(this.arranger.draggedSignal());
    const hovered = this._sectionOf(this._canvas.hoveredSignal());
    const selected = this._sectionOf(this._session.selectionSignal().at(-1)?.address);
    const isInSelected = hovered != null && selected?.element.contains(hovered.element) === true;

    return dragged ?? (isInSelected ? selected : (hovered ?? selected));
  }

  private _sectionOf(address: Maybe<DbxEditorAddress>): Maybe<DbxEditorCanvasPart> {
    return address == null ? undefined : this._canvas.sectionAround(this._canvas.elementOf(address));
  }

  private _measureRefusal(): Maybe<DbxEditorMarkRefusal> {
    const refusal = this.arranger.refusalSignal();
    const element = refusal == null ? undefined : this._canvas.elementOf(refusal.address);
    return refusal == null || element == null ? undefined : { ...this._boxOf(element.getBoundingClientRect()), error: refusal.error };
  }

  /**
   * Turns a box in the window into one in the layer.
   *
   * @param rect - The box in the window.
   * @returns The box in the layer.
   */
  private _boxOf(rect: DbxEditorArrangeRect): DbxEditorMarkBox {
    const origin = this.layer().nativeElement.getBoundingClientRect();
    return { left: rect.left - origin.left, top: rect.top - origin.top, width: rect.right - rect.left, height: rect.bottom - rect.top };
  }
}
