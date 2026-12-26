import { CdkDrag, CdkDragPreview, CdkDropList } from '@angular/cdk/drag-drop';
import { afterRenderEffect, Component, DestroyRef, DOCUMENT, type ElementRef, inject, NgZone, signal, untracked, viewChild } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { clean } from '@dereekb/dbx-core';
import { DbxErrorComponent } from '@dereekb/dbx-web';
import { areEqualPOJOValues, type ErrorInput, type Maybe, type Pixels } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { type DbxEditorArrangeRect } from './editor.arrange';
import { DbxEditorArranger } from './editor.arranger';
import { DbxEditorCanvas, type DbxEditorCanvasPart, type DbxEditorCanvasRefusal } from './editor.canvas';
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
 * What the editor draws on top of the page: a grip with the name of a section, the line where it would land, and below a thing why it is not as somebody wanted it. That can be a move, a text or the place of a box.
 *
 * `dbx-editor-frame` brings it. An app with a frame of its own puts it after the page, in an element with `position: relative` that holds both.
 *
 * It is a layer, so nothing on the page changes its size or its place, not during a drag either: the grip is what is dragged, and the section stays where it is until it is dropped.
 *
 * The grip is on the section under the pointer, or else on the selected one. While the pointer is inside the selected section it stays there, so that a section full of others can be taken too. A section that is scrolled out of its list has none.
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
        @for (refusal of refusalsSignal(); track $index) {
          <div class="dbx-editor-refusal" [style.--dbx-editor-refusal-left-current.px]="refusal.left" [style.top.px]="refusal.top + refusal.height" [style.--dbx-editor-refusal-width-current.px]="refusal.width">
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
  private readonly _refusalsSignal = signal<readonly DbxEditorMarkRefusal[]>([]);
  /**
   * Counts what moves the page without a render of ours: scrolling, and anything that changes its size.
   */
  private readonly _shiftCountSignal = signal(0);

  readonly gripSignal = this._gripSignal.asReadonly();
  readonly lineSignal = this._lineSignal.asReadonly();
  readonly refusalsSignal = this._refusalsSignal.asReadonly();

  constructor() {
    // the marks are measured once the page is drawn, never while it is
    afterRenderEffect({
      read: () => {
        this._session.documentSignal();
        this._shiftCountSignal();
        untracked(() => this.arranger.refresh());
        this._gripSignal.set(this._measureGrip());
        this._refusalsSignal.set(this._canvas.refusalsSignal().flatMap((x) => this._measureRefusal(x) ?? []));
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
   * A click on the grip that drags nothing selects its section, and gives it the focus that the press took away.
   */
  selectGrip(): void {
    const address = this.gripSignal()?.address;

    if (address != null) {
      this._session.setSelection([address]);

      if (this._canvas.hasNoFocus()) {
        this._canvas.focusOn(address, this._canvas.isInPanel(this._canvas.sectionOf(address)?.element));
      }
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
      const rect = section.element.getBoundingClientRect();
      const view = this._viewAround(section.element);
      // taking the grip out would end its drag
      const shown = this.arranger.isDragging() ? rect : { left: Math.max(rect.left, view.left), top: Math.max(rect.top, view.top), right: Math.min(rect.right, view.right), bottom: Math.min(rect.bottom, view.bottom) };
      const box = this._boxOf(shown);
      const isInside = box.top < GRIP_ROOM || shown.top - view.top < GRIP_ROOM;
      const isCut = shown.top !== rect.top || shown.bottom !== rect.bottom || shown.left !== rect.left || shown.right !== rect.right;
      const hasRoom = !isCut || (box.width >= GRIP_ROOM && box.height >= (isInside ? GRIP_ROOM : 1));

      if (hasRoom) {
        result = { ...box, address, label: this.arranger.labelOf(address), isInside };
      }
    }

    return result;
  }

  /**
   * What can be seen of an element when everything around it that scrolls or clips is counted. What is around this layer too cuts the grip by itself.
   *
   * @param element - The element.
   * @returns The box in the window. It has no end where nothing cuts.
   */
  private _viewAround(element: HTMLElement): DbxEditorArrangeRect {
    const layer = this.layer().nativeElement;
    let view: DbxEditorArrangeRect = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    let around = element.parentElement;

    while (around != null && !around.contains(layer)) {
      const { overflowX, overflowY } = getComputedStyle(around);
      const rect = around.getBoundingClientRect();

      // some environments give no value for one that is not set
      if ((overflowX || 'visible') !== 'visible') {
        view = { ...view, left: Math.max(view.left, rect.left), right: Math.min(view.right, rect.right) };
      }

      if ((overflowY || 'visible') !== 'visible') {
        view = { ...view, top: Math.max(view.top, rect.top), bottom: Math.min(view.bottom, rect.bottom) };
      }

      around = around.parentElement;
    }

    return view;
  }

  private _gripSection(): Maybe<DbxEditorCanvasPart> {
    const dragged = this._sectionOf(this.arranger.draggedSignal());
    const hovered = this._sectionOf(this._canvas.hoveredSignal());
    const selected = this._sectionOf(this._session.selectionSignal().at(-1)?.address);
    const isInSelected = hovered != null && selected?.element.contains(hovered.element) === true;

    return dragged ?? (isInSelected ? selected : (hovered ?? selected));
  }

  private _sectionOf(address: Maybe<DbxEditorAddress>): Maybe<DbxEditorCanvasPart> {
    return address == null ? undefined : this._canvas.sectionOf(address);
  }

  private _measureRefusal({ address, error, element, place }: DbxEditorCanvasRefusal): Maybe<DbxEditorMarkRefusal> {
    const section = this._canvas.sectionOf(address);
    const ownElement = section?.addressSignal() === address ? section.element : this._canvas.elementOf(address);
    let rect: Maybe<DbxEditorArrangeRect> = (element?.isConnected ? element : ownElement)?.getBoundingClientRect();

    if (rect == null && place != null) {
      rect = this._canvas.rectInWindow(place);
    }

    return rect == null ? undefined : { ...this._boxOf(rect), error };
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
