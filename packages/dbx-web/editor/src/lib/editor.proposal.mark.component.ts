import { Component, computed, type ElementRef, inject, input, output, viewChild } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { DbxActionModule, DbxActionSnackbarErrorDirective, DbxButtonComponent } from '@dereekb/dbx-web';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorProposal } from './editor';
import { DbxEditorSession } from './editor.session';
import { dbxEditorAuthorName, type DbxEditorChangeTextFunction, dbxEditorTimeText, defaultDbxEditorChangeText } from './editor.text';
import { dbxEditorWork } from './editor.work';

let _dbxEditorProposalMarkCount = 0;

/**
 * The mark of one proposal on the page: a small button with the name of its author. Pressed, it opens with what the proposal holds, and with Show on the page, Accept and Decline.
 *
 * `dbx-editor-marks` puts one at each proposal. Escape draws the page again, and then closes it.
 */
@Component({
  selector: 'dbx-editor-proposal-mark',
  template: `
    @let shown = proposal();
    <button #button type="button" class="dbx-editor-proposal-button" [class.dbx-editor-proposal-button-shown]="shown.isShown" [attr.aria-label]="nameSignal()" [attr.aria-expanded]="isOpen()" [attr.aria-controls]="isOpen() ? cardId : null" [attr.title]="nameSignal()" (click)="toggled.emit()">
      <mat-icon class="dbx-editor-proposal-icon" aria-hidden="true">rate_review</mat-icon>
      <span class="dbx-editor-grip-label">{{ authorSignal() ?? 'Proposal' }}</span>
    </button>
    @if (isOpen()) {
      <div class="dbx-editor-proposal-card" role="group" [id]="cardId" [attr.aria-label]="nameSignal()">
        <div class="dbx-editor-row-title">{{ titleSignal() }}</div>
        @for (line of linesSignal(); track $index) {
          <div class="dbx-hint dbx-editor-row-line">{{ line }}</div>
        }
        @if (contentSignal(); as content) {
          <div class="dbx-editor-row-content">{{ content }}</div>
        }
        <div class="dbx-editor-row-actions dbx-button-wrap-group">
          <dbx-button [icon]="shown.isShown ? 'visibility_off' : 'visibility'" [text]="shown.isShown ? 'Stop showing' : 'Show on the page'" (buttonClick)="toggleShown()"></dbx-button>
          <dbx-button dbxAction dbxActionValue dbxActionSnackbarError dbxActionButton [dbxActionHandler]="handleAccept" stroked text="Accept" [ariaLabel]="'Accept ' + titleSignal()"></dbx-button>
          <dbx-button dbxAction dbxActionValue dbxActionSnackbarError dbxActionButton [dbxActionHandler]="handleDecline" text="Decline" [ariaLabel]="'Decline ' + titleSignal()"></dbx-button>
        </div>
      </div>
    }
  `,
  host: {
    class: 'dbx-editor-proposal',
    '(keydown.escape)': 'goOut($event)'
  },
  imports: [DbxActionModule, DbxActionSnackbarErrorDirective, DbxButtonComponent, MatIcon]
})
export class DbxEditorProposalMarkComponent<D = unknown, E = unknown, U = unknown> {
  private readonly _session = inject(DbxEditorSession) as DbxEditorSession<D, E, U>;

  readonly proposal = input.required<DbxEditorProposal<D, E, U>>();
  readonly isOpen = input<boolean>(false);
  readonly changeText = input<Maybe<DbxEditorChangeTextFunction<E, U>>>();
  /**
   * Somebody wants it open, or closed again.
   */
  readonly toggled = output<void>();

  readonly button = viewChild.required<ElementRef<HTMLElement>>('button');
  readonly cardId = `dbx-editor-proposal-${(_dbxEditorProposalMarkCount += 1)}`;

  readonly authorSignal = computed(() => dbxEditorAuthorName(this.proposal().entry.by));
  readonly titleSignal = computed(() => this.proposal().entry.label || 'Edit');
  readonly nameSignal = computed(() => {
    const author = this.authorSignal();
    return [author == null ? 'Proposal' : `Proposal by ${author}`, this.titleSignal()].join(': ');
  });
  readonly linesSignal = computed<readonly string[]>(() => {
    const { entry, result } = this.proposal();
    const author = this.authorSignal();
    const madeText = [...(author == null ? [] : ['By', author]), ...(entry.at == null ? [] : [author == null ? 'At' : 'at', dbxEditorTimeText(entry.at)])].join(' ');
    return [...(madeText === '' ? [] : [madeText]), ...((result.ok ? result.notes : undefined) ?? [])];
  });
  readonly contentSignal = computed(() => {
    const { by, label, edits } = this.proposal().entry;
    return (this.changeText() ?? defaultDbxEditorChangeText)({ type: 'edit', by, label, edits });
  });

  readonly handleAccept = dbxEditorWork(() => this._session.accept(this.proposal().entry));
  readonly handleDecline = dbxEditorWork(() => this._session.decline(this.proposal().entry));

  toggleShown(): void {
    const { entry, isShown } = this.proposal();
    void this._session.showProposal(isShown ? undefined : entry.id);
  }

  /**
   * Draws the page again when it shows the proposal, and otherwise closes the mark.
   *
   * @param event - The press of Escape.
   */
  goOut(event: Event): void {
    if (this.proposal().isShown) {
      event.preventDefault();
      this.toggleShown();
    } else if (this.isOpen()) {
      event.preventDefault();
      this.button().nativeElement.focus({ preventScroll: true }); // what has the focus may go with the card
      this.toggled.emit();
    }
  }
}
