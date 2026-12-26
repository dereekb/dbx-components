import { Component, computed, inject, signal } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { DbxErrorReloadComponent, DbxLoadingComponent, DbxResizedDirective, type ResizedEvent } from '@dereekb/dbx-web';
import { type Work } from '@dereekb/rxjs';
import { of } from 'rxjs';
import { DbxEditorCanvas } from './editor.canvas';
import { DbxEditorMarksComponent } from './editor.marks.component';
import { DbxEditorPageDirective } from './editor.page.directive';
import { DbxEditorSession } from './editor.session';

let _dbxEditorFrameCount = 0;

/**
 * Lays an editor out: the bar on top, the page on the left, and the panel on the right. On a narrow screen the panel goes under the page.
 *
 * The page is drawn as it is. The frame adds nothing to it, and scrolls with the app's own page.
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
  template: `
    <div class="dbx-editor-frame-bar" (dbxResized)="onBarResized($event)"><ng-content select="[bar]"></ng-content></div>
    <div class="dbx-editor-frame-body">
      <div class="dbx-editor-frame-canvas">
        <dbx-loading [loading]="isLoadingSignal()" [error]="errorSignal()">
          <div class="dbx-editor-frame-page" dbxEditorPage><ng-content></ng-content></div>
          <dbx-editor-marks></dbx-editor-marks>
          <dbx-error-reload error [message]="errorMessageSignal()" [reloadHandler]="handleReload"></dbx-error-reload>
        </dbx-loading>
      </div>
      <div class="dbx-editor-frame-panel" role="region" aria-label="Tools"><ng-content select="[panel]"></ng-content></div>
    </div>
    <div class="cdk-visually-hidden" [id]="helpId">Press Enter to select. Press Escape to select what holds it. Press Alt with the up or down arrow key to move a section.</div>
  `,
  host: {
    class: 'dbx-editor-frame',
    '[style.--dbx-editor-bar-height-current.px]': 'barHeightSignal()'
  },
  imports: [DbxEditorMarksComponent, DbxEditorPageDirective, DbxErrorReloadComponent, DbxLoadingComponent, DbxResizedDirective]
})
export class DbxEditorFrameComponent {
  readonly session = inject(DbxEditorSession);
  readonly helpId = `dbx-editor-help-${(_dbxEditorFrameCount += 1)}`;

  private readonly _barHeightSignal = signal(0);
  /**
   * The panel stops below the bar when the page scrolls.
   */
  readonly barHeightSignal = this._barHeightSignal.asReadonly();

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
  readonly errorMessageSignal = computed(() => this.errorSignal()?.message || 'The document could not be loaded.');

  readonly handleReload: Work = () => {
    this.session.reload();
    return of(true); // what the load is doing shows in place of the button
  };

  constructor() {
    const canvas = inject(DbxEditorCanvas);
    canvas.setHelpId(this.helpId);
    clean(() => canvas.setHelpId(undefined));
  }

  onBarResized(event: ResizedEvent): void {
    this._barHeightSignal.set(event.newRect.height);
  }
}
