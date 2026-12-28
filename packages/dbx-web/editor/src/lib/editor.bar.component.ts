import { afterRenderEffect, Component, computed, Directive, DOCUMENT, effect, ElementRef, inject, input, Renderer2, signal, viewChild } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { clean, cleanSubscription, DbxActionContextStoreSourceInstance } from '@dereekb/dbx-core';
import { DbxActionModule, DbxActionSnackbarErrorDirective, type DbxActionTransitionSafetyIsLeavingFunction, type DbxActionTransitionSafetyType, DbxActionTransitionSafetyDirective, DbxButtonComponent, DbxButtonSpacerDirective, DbxErrorComponent, DbxErrorSnackbarService } from '@dereekb/dbx-web';
import { type Maybe, type ReadableError } from '@dereekb/util';
import { TransitionService } from '@uirouter/core';
import { combineLatest, filter } from 'rxjs';
import { dbxEditorRefused, type DbxEditorReplaced } from './editor';
import { setDbxEditorAttributeFunction } from './editor.attribute';
import { DbxEditorDirective } from './editor.directive';
import { DbxEditorFrameComponent } from './editor.frame.component';
import { type DbxEditorCommitResult, DbxEditorSession } from './editor.session';
import { DbxEditorShelfComponent } from './editor.shelf.component';
import { dbxEditorAuthorName, dbxEditorReplacedText, dbxEditorTimeText } from './editor.text';
import { dbxEditorWork } from './editor.work';

/**
 * The text of the save button of a {@link DbxEditorBarComponent}.
 */
export const DEFAULT_DBX_EDITOR_BAR_SAVE_TEXT = 'Save';

/**
 * A change of the URL that stays on the same state, with only dynamic params changed, leaves nothing.
 *
 * @param transition - The page change.
 * @returns Whether it leaves the editor.
 */
export const DEFAULT_DBX_EDITOR_BAR_IS_LEAVING: DbxActionTransitionSafetyIsLeavingFunction = (transition) => !transition.dynamic();

/**
 * Config of a {@link DbxEditorBarComponent}. The individual inputs take precedence.
 */
export interface DbxEditorBarComponentConfig {
  /**
   * The text of the save button, such as "Publish". Defaults to {@link DEFAULT_DBX_EDITOR_BAR_SAVE_TEXT}.
   */
  readonly saveText?: Maybe<string>;
  /**
   * Says which page changes leave the document, so that they wait for what is unsaved. The others are let through. Defaults to {@link DEFAULT_DBX_EDITOR_BAR_IS_LEAVING}.
   *
   * An app whose document is itself named by a dynamic param has to set this. Otherwise another document opens without a question.
   */
  readonly isLeaving?: Maybe<DbxActionTransitionSafetyIsLeavingFunction>;
}

/**
 * A message that only informs, so it can be put away.
 */
interface DbxEditorBarReplacedMessage {
  readonly text: string;
  readonly replaced: readonly DbxEditorReplaced[];
}

/**
 * Keeps "is modified" of an action equal to whether the editor has something unsaved.
 *
 * The action cannot know by itself: it forgets that it was modified when a save works, also when something was edited during that save.
 */
@Directive({
  selector: '[dbxEditorUnsavedAction]'
})
export class DbxEditorUnsavedActionDirective {
  constructor() {
    const session = inject(DbxEditorSession);
    const source = inject(DbxActionContextStoreSourceInstance, { host: true });

    cleanSubscription(
      combineLatest([session.hasUnsaved$, source.isModified$])
        .pipe(filter(([hasUnsaved, isModified]) => hasUnsaved !== isModified))
        .subscribe(([hasUnsaved]) => source.setIsModified(hasUnsaved))
    );
  }
}

/**
 * Undo, Redo and saving, and how the document is doing: what is unsaved, when it was last saved and by whom, a save that failed, a change that went over somebody else's, and unsaved changes that an earlier visit left in this browser.
 *
 * It also warns before unsaved changes are lost: when the tab closes, and when a page change inside the app would leave the editor. In `each` mode a page change waits for the save instead, and asks only when that does not work.
 *
 * A page change that stays on the same state and only changes dynamic params, such as the section that is selected, leaves nothing and is let through. When a dynamic param names the document itself, say so with `isLeaving`, or another document opens without a question.
 *
 * What is put into it shows after the buttons.
 *
 * While several editors are open, the bar of the one that the keys go to has a thick line and a keyboard icon. With a `dbxEditorLabel`, the name of the document is read out with the bar, and the question before unsaved changes are lost names it.
 *
 * It never changes its height, so what is below it stays where it is. The messages hang below it as a layer: over the panel, which makes room for them, or over the top of the page when the panel is under it. What only informs has a button that puts it away.
 *
 * During a drag its end is a place to hold a section for later, and what is held hangs below it too. See `dbx-editor-shelf`.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-bar
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-frame, editor-keys, editor-shelf
 * @dbxWebMinimalExample ```html
 * <dbx-editor-bar></dbx-editor-bar>
 * ```
 *
 * @example
 * ```html
 * <dbx-editor-bar saveText="Publish"></dbx-editor-bar>
 * ```
 *
 * @example
 * ```ts
 * // the document is named by the dynamic param `id`: <dbx-editor-bar [isLeaving]="isLeaving"></dbx-editor-bar>
 * readonly isLeaving: DbxActionTransitionSafetyIsLeavingFunction = (transition) => !transition.dynamic() || 'id' in transition.paramsChanged();
 * ```
 */
@Component({
  selector: 'dbx-editor-bar',
  template: `
    <div class="dbx-editor-bar-row">
      <dbx-button dbxAction dbxActionValue dbxActionSnackbarError dbxActionButton [dbxActionButtonEcho]="false" [dbxActionDisabled]="undoDisabledSignal()" [dbxActionHandler]="handleUndo" icon="undo" [ariaLabel]="undoLabelSignal()" [attr.title]="undoLabelSignal()"></dbx-button>
      <dbx-button-spacer></dbx-button-spacer>
      <dbx-button dbxAction dbxActionValue dbxActionSnackbarError dbxActionButton [dbxActionButtonEcho]="false" [dbxActionDisabled]="redoDisabledSignal()" [dbxActionHandler]="handleRedo" icon="redo" [ariaLabel]="redoLabelSignal()" [attr.title]="redoLabelSignal()"></dbx-button>
      <dbx-button-spacer></dbx-button-spacer>
      @if (isManualSignal()) {
        <dbx-button dbxAction dbxActionValue [dbxActionErrorHandler]="handleSaveError" dbxActionButton [dbxActionDisabled]="saveDisabledSignal()" [dbxActionHandler]="handleSave" raised color="primary" [text]="saveTextSignal()"></dbx-button>
        <dbx-button-spacer></dbx-button-spacer>
      }
      <ng-content></ng-content>
      <div class="dbx-editor-bar-end">
        <!-- always here, so its room is kept. It can be seen only in the active one of several editors -->
        <mat-icon class="dbx-editor-bar-keys" aria-hidden="false" [attr.aria-label]="keysText" [attr.title]="keysText">keyboard</mat-icon>
        <div class="dbx-editor-bar-status dbx-hint" role="status" [attr.title]="statusTextsSignal().join(', ')">
          @for (text of statusTextsSignal(); track $index) {
            <span class="dbx-editor-bar-status-text">{{ text }}</span>
          }
        </div>
      </div>
    </div>
    <div #messages class="dbx-editor-bar-messages">
      <dbx-editor-shelf></dbx-editor-shelf>
      <div class="dbx-editor-bar-messages-list" role="status">
        @if (statusSignal().error; as error) {
          <div class="dbx-editor-bar-message dbx-editor-bar-error">
            <dbx-error [error]="error"></dbx-error>
            <dbx-button-spacer></dbx-button-spacer>
            <dbx-button dbxAction dbxActionValue [dbxActionErrorHandler]="handleSaveError" dbxActionButton [dbxActionHandler]="handleRetry" stroked icon="refresh" text="Retry"></dbx-button>
          </div>
        }
        @if (backupTextSignal(); as text) {
          <div class="dbx-editor-bar-message dbx-editor-bar-backup">
            <span class="dbx-editor-bar-message-text">{{ text }}</span>
            <dbx-button-spacer></dbx-button-spacer>
            <dbx-button dbxAction dbxActionValue dbxActionSnackbarError dbxActionButton [dbxActionHandler]="handleRestore" stroked text="Restore" ariaLabel="Restore the unsaved changes"></dbx-button>
            <dbx-button-spacer></dbx-button-spacer>
            <dbx-button (buttonClick)="session.discardBackup()" text="Discard" ariaLabel="Discard the unsaved changes"></dbx-button>
          </div>
        }
        @for (message of replacedMessagesSignal(); track message.text) {
          <div class="dbx-editor-bar-message dbx-editor-bar-replaced">
            <span class="dbx-editor-bar-message-text">{{ message.text }}</span>
            <dbx-button icon="close" ariaLabel="Put this message away" (buttonClick)="putAway(message)"></dbx-button>
          </div>
        }
      </div>
    </div>
    @if (hasRouter) {
      <!-- an action of its own: an old success of the save button would let a page change through -->
      <ng-container
        dbxAction
        dbxActionValue
        [dbxActionErrorHandler]="handleLeaveError"
        [dbxActionHandler]="handleLeave"
        [dbxActionTransitionSafety]="transitionSafetySignal()"
        [dbxActionTransitionSafetyPrompt]="leavePromptSignal()"
        [dbxActionTransitionSafetyIsLeaving]="isLeavingSignal()"
        dbxEditorUnsavedAction></ng-container>
    }
  `,
  host: {
    class: 'dbx-editor-bar'
  },
  imports: [DbxActionModule, DbxActionSnackbarErrorDirective, DbxActionTransitionSafetyDirective, DbxButtonComponent, DbxButtonSpacerDirective, DbxEditorUnsavedActionDirective, DbxEditorShelfComponent, DbxErrorComponent, MatIcon]
})
export class DbxEditorBarComponent {
  private readonly _errorSnackbar = inject(DbxErrorSnackbarService);
  private readonly _editor = inject(DbxEditorDirective, { optional: true });

  readonly session = inject(DbxEditorSession);
  /**
   * An app without a router has no page changes to wait for.
   */
  readonly hasRouter = inject(TransitionService, { optional: true }) != null;

  readonly config = input<Maybe<DbxEditorBarComponentConfig>>();
  readonly saveText = input<Maybe<string>>();
  readonly isLeaving = input<Maybe<DbxActionTransitionSafetyIsLeavingFunction>>();

  readonly statusSignal = this.session.statusSignal;
  readonly keysText = 'The keys go to this editor';

  readonly saveTextSignal = computed(() => {
    const config = this.config();
    return this.saveText() ?? config?.saveText ?? DEFAULT_DBX_EDITOR_BAR_SAVE_TEXT;
  });
  readonly isLeavingSignal = computed<DbxActionTransitionSafetyIsLeavingFunction>(() => {
    const config = this.config();
    return this.isLeaving() ?? config?.isLeaving ?? DEFAULT_DBX_EDITOR_BAR_IS_LEAVING;
  });
  readonly isManualSignal = computed(() => this.statusSignal().saveMode === 'manual');
  readonly transitionSafetySignal = computed<DbxActionTransitionSafetyType>(() => (this.isManualSignal() ? 'dialog' : 'auto'));

  /**
   * Each of several editors asks by itself, so the question names its document.
   */
  readonly leavePromptSignal = computed<Maybe<string>>(() => {
    const label = this._editor?.label();
    return label ? `You have unsaved changes in "${label}".` : undefined;
  });

  readonly undoDisabledSignal = computed(() => this.statusSignal().undo == null);
  readonly redoDisabledSignal = computed(() => this.statusSignal().redo == null);
  readonly undoLabelSignal = computed(() => ['Undo', this.statusSignal().undo].join(' ').trim());
  readonly redoLabelSignal = computed(() => ['Redo', this.statusSignal().redo].join(' ').trim());
  readonly saveDisabledSignal = computed(() => {
    const { unsaved, isDrafting } = this.statusSignal();
    return unsaved.length === 0 && !isDrafting;
  });

  readonly statusTextsSignal = computed<readonly string[]>(() => {
    const { save, unsaved, savedAt, savedBy } = this.statusSignal();
    const count = unsaved.length;
    const by = dbxEditorAuthorName(savedBy);
    const shown = this.session.proposalsSignal().find((x) => x.isShown);
    const texts: string[] = [];

    if (shown != null) {
      const author = dbxEditorAuthorName(shown.entry.by);
      texts.push(author == null ? 'Shows a proposal' : `Shows a proposal by ${author}`);
    }

    if (save === 'saving') {
      texts.push('Saving…');
    } else if (count > 0) {
      texts.push(`${count} unsaved change${count === 1 ? '' : 's'}`);
    }

    if (savedAt != null) {
      texts.push(['Saved at', dbxEditorTimeText(savedAt), ...(by == null ? [] : ['by', by])].join(' '));
    }

    return texts;
  });

  readonly backupTextSignal = computed<Maybe<string>>(() => {
    const { backup } = this.statusSignal();
    let result: Maybe<string>;

    if (backup != null) {
      const at = dbxEditorTimeText(backup.at);
      result = backup.visits > 1 ? `Unsaved changes from ${backup.visits} earlier visits, the last from ${at}, are still in this browser.` : `Unsaved changes from ${at} are still in this browser.`;
    }

    return result;
  });

  private readonly _putAwaySignal = signal<ReadonlySet<DbxEditorReplaced>>(new Set());
  /**
   * What the own changes went over, without what was put away. The same text shows once.
   */
  readonly replacedMessagesSignal = computed<readonly DbxEditorBarReplacedMessage[]>(() => {
    const putAway = this._putAwaySignal();
    const byText = new Map<string, DbxEditorReplaced[]>();

    this.statusSignal()
      .replaced.filter((x) => !putAway.has(x))
      .forEach((x) => {
        const text = `Your change went over ${dbxEditorReplacedText(x)}. Undo brings it back.`;
        byText.set(text, [...(byText.get(text) ?? []), x]);
      });

    return Array.from(byText).map(([text, replaced]) => ({ text, replaced }));
  });

  readonly messagesElement = viewChild.required<ElementRef<HTMLElement>>('messages');

  // MARK: Handlers
  readonly handleUndo = dbxEditorWork(() => this.session.undo());
  readonly handleRedo = dbxEditorWork(() => this.session.redo());
  readonly handleSave = dbxEditorWork(() => this._save());
  readonly handleRestore = dbxEditorWork(() => this.session.restoreBackup());
  readonly handleRetry = dbxEditorWork(async () => {
    let result: DbxEditorCommitResult;

    if (this.statusSignal().save === 'failed') {
      result = await this._save();
    } else {
      this.session.reload(); // it is the load that failed
      result = { ok: true, touched: [], isSaved: true };
    }

    return result;
  });
  /**
   * Lets a page change through only when nothing is left that would be lost.
   */
  readonly handleLeave = dbxEditorWork(async () => {
    const result = await this._save();
    return result.ok && this.session.hasUnsavedSignal() ? dbxEditorRefused({ code: 'EDITOR_STILL_UNSAVED', message: 'Some changes are not saved yet.' }) : result;
  });
  /**
   * The bar shows a save that did not get through by itself, for as long as it lasts.
   *
   * @param error - Why the save did not work.
   * @returns Nothing.
   */
  readonly handleSaveError = (error: Maybe<ReadableError>) => {
    if (error != null && this.statusSignal().save !== 'failed') {
      this._errorSnackbar.showSnackbarError(error);
    }
  };
  /**
   * The dialog that asks whether to leave shows the error.
   *
   * @returns Nothing.
   */
  readonly handleLeaveError = () => undefined;

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    const frame = inject(DbxEditorFrameComponent, { optional: true });

    if (frame != null) {
      afterRenderEffect(() => frame.setMessagesElement(this.messagesElement().nativeElement));
      clean(() => frame.setMessagesElement(undefined));
    }

    const setAttribute = setDbxEditorAttributeFunction(inject(Renderer2), inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);

    effect(() => {
      const label = this._editor?.label() || undefined;
      setAttribute('role', label == null ? undefined : 'group');
      setAttribute('aria-label', label);
    });

    // only while something is unsaved: a page that always listens is kept out of the browser's cache for going back
    effect((onCleanup) => {
      if (this.session.hasUnsavedSignal() && window != null) {
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
          event.preventDefault();
          // eslint-disable-next-line @typescript-eslint/no-deprecated -- browsers from before 2023 only look at this
          event.returnValue = true;
        };

        window.addEventListener('beforeunload', onBeforeUnload);
        onCleanup(() => window.removeEventListener('beforeunload', onBeforeUnload));
      }
    });
  }

  /**
   * Puts a message away. It comes back when the own changes go over something else.
   *
   * @param message - The message.
   */
  putAway(message: DbxEditorBarReplacedMessage): void {
    const { replaced } = this.statusSignal();
    this._putAwaySignal.update((x) => new Set([...Array.from(x).filter((y) => replaced.includes(y)), ...message.replaced]));
  }

  /**
   * Saves, and refuses when no answer came. For a button that is not a success.
   *
   * @returns The answer.
   */
  private async _save(): Promise<DbxEditorCommitResult> {
    const result = await this.session.save();
    const { error } = this.statusSignal();
    return result.ok && !result.isSaved ? dbxEditorRefused({ code: error?.code ?? 'EDITOR_NOT_SAVED', message: error?.message ?? 'The changes are not saved yet.' }) : result;
  }
}
