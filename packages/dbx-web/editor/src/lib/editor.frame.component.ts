import { afterRenderEffect, Component, computed, DOCUMENT, ElementRef, inject, input, NgZone, signal, untracked, viewChild } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { DbxErrorReloadComponent, DbxLoadingComponent, DbxResizedDirective, type ResizedEvent } from '@dereekb/dbx-web';
import { type Work } from '@dereekb/rxjs';
import { areEqualPOJOValues, type Maybe, type Pixels } from '@dereekb/util';
import { of } from 'rxjs';
import { DbxEditorCanvas } from './editor.canvas';
import { DbxEditorDirective } from './editor.directive';
import { DbxEditorMarksComponent } from './editor.marks.component';
import { DbxEditorPageDirective } from './editor.page.directive';
import { DbxEditorSession } from './editor.session';
import { type DbxEditorChangeTextFunction } from './editor.text';

let _dbxEditorFrameCount = 0;

/**
 * How large the parts of a {@link DbxEditorFrameComponent} are.
 */
interface DbxEditorFrameSizes {
  readonly isStacked: boolean;
  readonly panelWidth?: Maybe<Pixels>;
  readonly messagesHeight: Pixels;
  /**
   * How much can be seen of what scrolls around the frame. None = the window scrolls.
   */
  readonly viewHeight?: Maybe<Pixels>;
}

/**
 * Lays an editor out: the bar on top, the page on the left, and the panel on the right. On a narrow screen the panel goes under the page.
 *
 * The page is drawn as it is. The frame adds nothing to it, and scrolls with the app's own page.
 *
 * Beside the page, the panel is as high as what can be seen of the page, also in an app that scrolls inside an element, and scrolls by itself. Under the page it has its full height. The class `dbx-editor-frame-stacked` and `isStackedSignal` say which of the two it is.
 *
 * It shows that the document loads, and a load that failed with Reload. Once the document is here, the page stays on show.
 *
 * Slots: `bar`, `panel`, and everything else is the page.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-frame
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-bar, editor-tool-panel, editor-entry-list, editor-problem-list
 * @dbxWebMinimalExample ```html
 * <dbx-editor-frame [dbxEditor]="source">Body</dbx-editor-frame>
 * ```
 *
 * @example
 * ```html
 * <dbx-editor-frame [dbxEditor]="source" #editor="dbxEditor" dbxEditorKeys>
 *   <dbx-editor-bar bar></dbx-editor-bar>
 *   <app-page [page]="editor.session.documentSignal()"></app-page>
 *   <dbx-editor-tool-panel panel [tools]="tools"></dbx-editor-tool-panel>
 * </dbx-editor-frame>
 * ```
 */
@Component({
  selector: 'dbx-editor-frame',
  exportAs: 'dbxEditorFrame',
  template: `
    <div #bar class="dbx-editor-frame-bar" (dbxResized)="onBarResized($event)"><ng-content select="[bar]"></ng-content></div>
    <div class="dbx-editor-frame-body">
      <div #canvas class="dbx-editor-frame-canvas">
        <dbx-loading [loading]="isLoadingSignal()" [error]="errorSignal()">
          <div class="dbx-editor-frame-page" dbxEditorPage><ng-content></ng-content></div>
          <dbx-editor-marks [changeText]="changeText()"></dbx-editor-marks>
          <dbx-error-reload error [message]="errorMessageSignal()" [reloadHandler]="handleReload"></dbx-error-reload>
        </dbx-loading>
      </div>
      <div #panel class="dbx-editor-frame-panel" role="region" [attr.aria-label]="panelLabelSignal()" tabindex="-1"><ng-content select="[panel]"></ng-content></div>
    </div>
    <div class="cdk-visually-hidden" [id]="helpId">Press Enter to select. Press Escape to select what holds it. Press Alt with the up or down arrow key to move a section. Press Control or Command with X to hold a section, and with V to put it behind another one.</div>
  `,
  host: {
    class: 'dbx-editor-frame',
    '[class.dbx-editor-frame-stacked]': 'isStackedSignal()',
    '[style.--dbx-editor-bar-height-current.px]': 'barHeightSignal()',
    '[style.--dbx-editor-messages-height-current.px]': 'messagesHeightSignal()',
    '[style.--dbx-editor-panel-width-current.px]': 'panelWidthSignal()',
    '[style.--dbx-editor-view-height-current.px]': 'viewHeightSignal()'
  },
  imports: [DbxEditorMarksComponent, DbxEditorPageDirective, DbxErrorReloadComponent, DbxLoadingComponent, DbxResizedDirective]
})
export class DbxEditorFrameComponent {
  readonly session = inject(DbxEditorSession);
  /**
   * Says what a proposal holds, for its mark on the page. Defaults to its edits as JSON, since the editor cannot read them.
   */
  readonly changeText = input<Maybe<DbxEditorChangeTextFunction>>();

  readonly helpId = `dbx-editor-help-${(_dbxEditorFrameCount += 1)}`;

  readonly barElement = viewChild.required<ElementRef<HTMLElement>>('bar');
  readonly canvasElement = viewChild.required<ElementRef<HTMLElement>>('canvas');
  readonly panelElement = viewChild.required<ElementRef<HTMLElement>>('panel');

  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _editor = inject(DbxEditorDirective, { optional: true });
  private readonly _canvas = inject(DbxEditorCanvas);
  private readonly _document = inject(DOCUMENT);
  private readonly _messagesElementSignal = signal<Maybe<HTMLElement>>(undefined);
  private readonly _sizesSignal = signal<DbxEditorFrameSizes>({ isStacked: false, messagesHeight: 0 }, { equal: areEqualPOJOValues });
  /**
   * What scrolls around the frame, once it was seen to scroll.
   */
  private _viewElement: Maybe<HTMLElement>;

  private readonly _barHeightSignal = signal(0);
  /**
   * The panel stops below the bar when the page scrolls.
   */
  readonly barHeightSignal = this._barHeightSignal.asReadonly();
  /**
   * Whether the panel is under the page, since there is no room beside it.
   */
  readonly isStackedSignal = computed(() => this._sizesSignal().isStacked);
  /**
   * The panel makes room for the messages of the bar, which lie over it. Under the page it has no need to.
   */
  readonly messagesHeightSignal = computed(() => {
    const { isStacked, messagesHeight } = this._sizesSignal();
    return isStacked ? 0 : messagesHeight;
  });
  /**
   * The messages of the bar are as wide as the panel, wherever it is.
   */
  readonly panelWidthSignal = computed(() => this._sizesSignal().panelWidth);
  readonly viewHeightSignal = computed(() => this._sizesSignal().viewHeight);

  /**
   * Set until the document is here for the first time. A load that fails later shows in the bar.
   */
  readonly errorSignal = computed(() => {
    const { value, error } = this.session.loadingStateSignal();
    return value == null ? error : undefined;
  });
  readonly isLoadingSignal = computed(() => {
    const { value, error } = this.session.loadingStateSignal();
    return value == null && error == null;
  });
  /**
   * With several editors on one screen, each panel is told apart by its document.
   */
  readonly panelLabelSignal = computed(() => {
    const label = this._editor?.label();
    return label ? `Tools, ${label}` : 'Tools';
  });
  readonly errorMessageSignal = computed(() => this.errorSignal()?.message || 'The document could not be loaded.');

  readonly handleReload: Work = () => {
    this.session.reload();
    return of(true); // what the load is doing shows in place of the button
  };

  constructor() {
    const canvas = this._canvas;
    canvas.setHelpId(this.helpId);
    clean(() => {
      canvas.setHelpId(undefined);
      canvas.setPanelElement(undefined);
      canvas.setBarElement(undefined);
    });

    afterRenderEffect(() => {
      canvas.setPanelElement(this.panelElement().nativeElement);
      canvas.setBarElement(this.barElement().nativeElement);
    });
    this._watchSizes();
  }

  onBarResized(event: ResizedEvent): void {
    this._barHeightSignal.set(event.newRect.height);
  }

  /**
   * Sets the element that lies over the top of the panel, so that the panel makes room for it. The bar does it for its messages.
   *
   * @param messagesElement - The element.
   */
  setMessagesElement(messagesElement: Maybe<HTMLElement>): void {
    this._messagesElementSignal.set(messagesElement);
  }

  /**
   * Scrolls the panel so that a part of it is in sight. It never scrolls the page, so under the page it does nothing.
   *
   * Nor does it while somebody is busy in another part of the panel, or drags a section there: a list would jump away under the pointer.
   *
   * @param element - The part.
   */
  showInPanel(element: HTMLElement): void {
    const panel = this.panelElement().nativeElement;
    const hovered = Array.from(panel.querySelectorAll(':hover')).at(-1); // the innermost one
    const dragged = this._canvas.draggedSignal();
    const isDraggedInPanel = dragged != null && this._canvas.isInPanel(this._canvas.sectionOf(dragged)?.element);
    const isBusyElsewhere = [this._document.activeElement, hovered].some((x) => x != null && panel.contains(x) && !element.contains(x) && !x.contains(element));

    if (!this.isStackedSignal() && !isBusyElsewhere && !isDraggedInPanel) {
      const shown = panel.getBoundingClientRect();
      const { top, bottom } = element.getBoundingClientRect();

      if (top < shown.top || bottom > shown.bottom) {
        panel.scrollTop += top - shown.top - (Number.parseFloat(getComputedStyle(panel).paddingTop) || 0);
      }
    }
  }

  private _watchSizes(): void {
    inject(NgZone).runOutsideAngular(() => {
      const observer = new ResizeObserver(() => this._measureSizes(observer));

      afterRenderEffect({
        read: (onCleanup) => {
          const elements = [this._element, this.canvasElement().nativeElement, this.panelElement().nativeElement, this._messagesElementSignal(), this._viewElement];
          elements.forEach((x) => x != null && observer.observe(x));
          this._measureSizes(observer);
          onCleanup(() => observer.disconnect());
        }
      });

      clean(() => observer.disconnect());
    });
  }

  private _measureSizes(observer: ResizeObserver): void {
    const canvas = this.canvasElement().nativeElement.getBoundingClientRect();
    const panel = this.panelElement().nativeElement.getBoundingClientRect();
    const viewElement = this._findViewElement();

    if (viewElement != null && viewElement !== this._viewElement) {
      observer.observe(viewElement);
    }

    this._viewElement = viewElement;
    this._sizesSignal.set({
      isStacked: panel.left < canvas.right - 1 && panel.right > canvas.left + 1, // one is over the other
      panelWidth: panel.width || undefined,
      messagesHeight: untracked(this._messagesElementSignal)?.getBoundingClientRect().height ?? 0,
      viewHeight: viewElement?.clientHeight
    });
  }

  /**
   * Finds the nearest element around the frame that scrolls.
   *
   * One that only could scroll, but grows with what is in it, does not count. One that did scroll counts for good: the panel is made to fit into it, so then it may have nothing left to scroll.
   *
   * @returns The element. None = the window scrolls.
   */
  private _findViewElement(): Maybe<HTMLElement> {
    const { body, documentElement } = this._document;
    let around = this._element.parentElement;
    let result: Maybe<HTMLElement>;

    while (result == null && around != null && around !== body && around !== documentElement) {
      const canScroll = ['auto', 'scroll'].includes(getComputedStyle(around).overflowY);

      if (canScroll && (around === this._viewElement || around.scrollHeight > around.clientHeight)) {
        result = around;
      }

      around = around.parentElement;
    }

    return result;
  }
}
