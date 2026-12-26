import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { DBX_LAYOUT_BOXES_MAX_ZOOM } from './layoutboxes';
import { type DbxLayoutBoxesCanvasComponent } from './layoutboxes.canvas.component';

/**
 * The buttons that zoom a `dbx-layout-boxes-canvas`: smaller, the whole picture, larger. The one in the middle says how large the picture is drawn.
 *
 * Put them anywhere on the page. The canvas has to be `zoomable`. Inside of the page of an editor for documents, add `dbxEditorOwnSelection`,
 * so that pressing a button leaves the selection as it is.
 *
 * @dbxWebComponent
 * @dbxWebSlug layout-boxes-zoom-buttons
 * @dbxWebCategory misc
 * @dbxWebRelated layout-boxes-canvas
 * @dbxWebMinimalExample ```html
 * <dbx-layout-boxes-zoom-buttons [canvas]="canvas"></dbx-layout-boxes-zoom-buttons>
 * ```
 *
 * @example
 * ```html
 * <dbx-layout-boxes-canvas #canvas [items]="boxes()" [imageUrl]="pictureUrl" zoomable></dbx-layout-boxes-canvas>
 * <dbx-layout-boxes-zoom-buttons [canvas]="canvas"></dbx-layout-boxes-zoom-buttons>
 * ```
 */
@Component({
  selector: 'dbx-layout-boxes-zoom-buttons',
  template: `
    <button mat-icon-button type="button" aria-label="Zoom out" [disabled]="zoomSignal() <= 1" disabledInteractive (click)="canvas().zoomOut()">
      <mat-icon aria-hidden="true">zoom_out</mat-icon>
    </button>
    <button mat-button type="button" class="mat-unthemed dbx-layout-boxes-zoom-buttons-reset" [attr.aria-label]="'Show all. The zoom is ' + percentSignal()" (click)="canvas().resetZoom()">{{ percentSignal() }}</button>
    <button mat-icon-button type="button" aria-label="Zoom in" [disabled]="zoomSignal() >= maxZoom" disabledInteractive (click)="canvas().zoomIn()">
      <mat-icon aria-hidden="true">zoom_in</mat-icon>
    </button>
  `,
  imports: [MatButton, MatIcon, MatIconButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'dbx-layout-boxes-zoom-buttons',
    role: 'group',
    'aria-label': 'Zoom'
  }
})
export class DbxLayoutBoxesZoomButtonsComponent {
  readonly maxZoom = DBX_LAYOUT_BOXES_MAX_ZOOM;

  /**
   * The canvas to zoom.
   */
  readonly canvas = input.required<Pick<DbxLayoutBoxesCanvasComponent, 'zoomSignal' | 'zoomIn' | 'zoomOut' | 'resetZoom'>>();

  readonly zoomSignal = computed(() => this.canvas().zoomSignal());
  readonly percentSignal = computed(() => `${Math.round(this.zoomSignal() * 100)} %`);
}
