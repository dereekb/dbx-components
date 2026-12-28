import { computed, Directive, effect, ElementRef, inject, input, Renderer2, signal, untracked } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorAddress, type DbxEditorRefusal } from './editor';
import { setDbxEditorAttributeFunction } from './editor.attribute';
import { DbxEditorCanvas, type DbxEditorCanvasRefusal } from './editor.canvas';
import { type DbxEditorDraft, DbxEditorSession } from './editor.session';

/**
 * What a change of a text is called when its config does not say.
 */
export const DEFAULT_DBX_EDITOR_TEXT_LABEL = 'Type text';

/**
 * What a text on the page is called to a screen reader when neither its config nor its element says.
 */
export const DEFAULT_DBX_EDITOR_TEXT_FIELD_LABEL = 'Text';

/**
 * How {@link DbxEditorTextDirective} reads and writes one kind of text. Keep the object, since one serves every text of its kind.
 */
export interface DbxEditorTextConfig<D, E> {
  /**
   * The text as a document has it.
   */
  readonly read: (document: D, address: DbxEditorAddress) => Maybe<string>;
  /**
   * The edits that make the text what was typed.
   */
  readonly editsOf: (address: DbxEditorAddress, text: string) => readonly E[];
  /**
   * What the change is called. Defaults to {@link DEFAULT_DBX_EDITOR_TEXT_LABEL}.
   */
  readonly label?: Maybe<string>;
  /**
   * What a text on the page is called to a screen reader. Defaults to {@link DEFAULT_DBX_EDITOR_TEXT_FIELD_LABEL}.
   *
   * It is not used for an `input` or a `textarea`, nor on an element with an `aria-label` of its own.
   */
  readonly fieldLabel?: Maybe<string>;
  /**
   * Whether a typed text says nothing else than the one in the document. Defaults to whether both are equal.
   *
   * A document that keeps no spaces at the ends needs it. Otherwise the space before the next word is gone as soon as it is typed.
   */
  readonly isSame?: Maybe<(typed: string, kept: string) => boolean>;
  /**
   * Whether Enter ends the typing, such as for a heading. Defaults to false.
   */
  readonly isSingleLine?: Maybe<boolean>;
}

type DbxEditorTextField = HTMLInputElement | HTMLTextAreaElement;

/**
 * Lets somebody type a text of the document, right on the page or in a field of the panel.
 *
 * Typing is a draft: it shows in the document with each key, becomes one change when the text is left, and Escape drops it. A text that is typed back to what it was is no change.
 *
 * On an `input` or a `textarea` it reads and writes the value. On any other element it draws the text itself, so leave the element empty. With no `[dbxEditor]` around it, it only draws `dbxEditorTextValue`.
 *
 * - Escape with nothing typed, and Enter with `isSingleLine`, go back to the thing on the page that holds the text.
 * - What was refused stays, with `aria-invalid`, until it is typed again or Escape drops it. So nothing somebody typed is lost. On the page the reason shows below the text. For a field in the panel, show `refusalSignal` beside it.
 * - A text that is typed in when its element goes, or when the address changes, is committed. One that is refused is listed in the problems of the session then, such as when somebody else removed the thing that has the text.
 *
 * The class `dbx-editor-text` keeps a text on the page the same size with an editor around it and without.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor-text
 * @dbxWebCategory misc
 * @dbxWebRelated editor, editor-section, editor-selectable
 * @dbxWebMinimalExample ```html
 * <span [dbxEditorText]="section.id" [dbxEditorTextConfig]="textConfig" [dbxEditorTextValue]="section.text"></span>
 * ```
 *
 * @example
 * ```ts
 * const HEADING_TEXT: DbxEditorTextConfig<Page, PageEdit> = {
 *   read: (page, section) => page.sections.find((x) => x.id === section)?.text,
 *   editsOf: (section, text) => [{ op: 'section.text', section, text }],
 *   isSingleLine: true
 * };
 * ```
 *
 * @example
 * ```html
 * <!-- on the page -->
 * <h2 [dbxEditorSection]="section.id"><span [dbxEditorText]="section.id" [dbxEditorTextConfig]="headingText" [dbxEditorTextValue]="section.text"></span></h2>
 * <!-- in the panel -->
 * <textarea [dbxEditorText]="address()" [dbxEditorTextConfig]="headingText" aria-label="Heading"></textarea>
 * ```
 */
@Directive({
  selector: '[dbxEditorText]',
  exportAs: 'dbxEditorText',
  host: {
    class: 'dbx-editor-text'
  }
})
export class DbxEditorTextDirective<D = unknown, E = unknown> {
  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _session = inject(DbxEditorSession, { optional: true }) as Maybe<DbxEditorSession<D, E>>;
  private readonly _canvas = inject(DbxEditorCanvas, { optional: true });
  /**
   * The element when it is a field that has a value.
   */
  private readonly _field: Maybe<DbxEditorTextField> = this._element.matches('input, textarea') ? (this._element as DbxEditorTextField) : undefined;

  /**
   * What the element stood for when it was last drawn.
   */
  private _drawnAddress: Maybe<DbxEditorAddress>;
  private _draft: Maybe<DbxEditorDraft<E>>;
  /**
   * The draft that was refused, while what was typed is still in the element.
   */
  private _refusedDraft: Maybe<DbxEditorDraft<E>>;
  /**
   * The text before the draft.
   */
  private _before = '';
  /**
   * The newest text the draft has.
   */
  private _taken = '';

  /**
   * The thing in the document that has the text. None = there is none, and nothing can be typed.
   */
  readonly address = input.required<Maybe<DbxEditorAddress>>({ alias: 'dbxEditorText' });
  readonly config = input.required<DbxEditorTextConfig<D, E>>({ alias: 'dbxEditorTextConfig' });
  /**
   * What to draw with no editor around.
   */
  readonly value = input<Maybe<string>>(undefined, { alias: 'dbxEditorTextValue' });

  private readonly _refusalSignal = signal<Maybe<DbxEditorRefusal>>(undefined);
  /**
   * Why what was typed does not fit.
   */
  readonly refusalSignal = this._refusalSignal.asReadonly();

  /**
   * The text as the document on show has it.
   */
  private readonly _shownSignal = computed<string>(() => {
    const address = this.address();
    const value = this.value();
    const { read } = this.config();
    const document = this._session?.documentSignal();
    return (document == null || address == null ? value : read(document, address)) ?? '';
  });

  constructor() {
    // while somebody types, the element is ahead of the document
    effect(() => {
      const address = this.address();
      const text = this._shownSignal();

      untracked(() => {
        if (address !== this._drawnAddress) {
          this._letGo();
          this._drawnAddress = address;
        }

        if (this._draft == null && this._refusalSignal() == null) {
          this._write(text);
        }
      });
    });

    if (this._session != null) {
      this._listen(this._session);
    }
  }

  // MARK: Element
  private _typedText(): string {
    return (this._field == null ? this._element.textContent : this._field.value) ?? '';
  }

  private _hasFocus(): boolean {
    return this._element === this._element.ownerDocument.activeElement;
  }

  private _isSame(typed: string, kept: string): boolean {
    return this.config().isSame?.(typed, kept) ?? typed === kept;
  }

  /**
   * Shows a text. While the caret is in it, the caret stays where it is, and a text that says the same is left alone.
   *
   * @param text - The text.
   */
  private _write(text: string): void {
    const typed = this._typedText();
    const hasFocus = this._hasFocus();

    if (typed !== text && !(hasFocus && this._isSame(typed, text))) {
      if (this._field == null) {
        this._writeOnPage(text, hasFocus);
      } else {
        const { selectionStart, selectionEnd } = this._field;
        this._field.value = text;

        // some kinds of input have no caret that can be set
        if (hasFocus && selectionStart != null) {
          this._field.setSelectionRange(selectionStart, selectionEnd);
        }
      }
    }
  }

  private _writeOnPage(text: string, hasFocus: boolean): void {
    const element = this._element;
    const selection = hasFocus ? element.ownerDocument.getSelection() : undefined;
    let caret = 0;

    if (selection?.focusNode != null && element.contains(selection.focusNode)) {
      const before = element.ownerDocument.createRange();
      before.setStart(element, 0);
      before.setEnd(selection.focusNode, selection.focusOffset);
      caret = before.toString().length;
    }

    element.textContent = text;

    if (selection != null) {
      selection.collapse(element.firstChild ?? element, Math.min(caret, text.length));
    }
  }

  // MARK: Typing
  private _listen(session: DbxEditorSession<D, E>): void {
    const element = this._element;
    const renderer = inject(Renderer2);
    const setAttribute = setDbxEditorAttributeFunction(renderer, element);

    this._markInvalid(renderer);
    this._showRefusal();

    if (this._field == null) {
      effect(() => {
        const { fieldLabel, isSingleLine } = this.config();
        const isEditable = this.address() != null;

        setAttribute('contenteditable', isEditable ? 'plaintext-only' : undefined);
        setAttribute('role', isEditable ? 'textbox' : undefined);
        setAttribute('aria-label', isEditable ? (fieldLabel ?? DEFAULT_DBX_EDITOR_TEXT_FIELD_LABEL) : undefined);
        setAttribute('aria-multiline', isEditable ? `${isSingleLine !== true}` : undefined);
      });
    }

    const stopListening = [renderer.listen(element, 'input', () => this._onInput(session)), renderer.listen(element, 'blur', () => this._onLeave()), renderer.listen(element, 'keydown', (x: KeyboardEvent) => this._onKeydown(x))];

    clean(() => {
      stopListening.forEach((stop) => stop());
      this._letGo(); // somebody moved the text while it was typed in, so its element is made anew
    });
  }

  /**
   * Says that a text is refused, also on a field that something else says is fine, such as `matInput`. With the class, a tool of the panel knows that it holds one.
   *
   * @param renderer - The renderer.
   */
  private _markInvalid(renderer: Renderer2): void {
    const element = this._element;
    let isMarked = false;
    let ownValue: Maybe<string>;

    effect(() => {
      const isInvalid = this._refusalSignal() != null;

      if (isInvalid && !isMarked) {
        ownValue = element.getAttribute('aria-invalid');
        renderer.setAttribute(element, 'aria-invalid', 'true');
        renderer.addClass(element, 'dbx-editor-text-refused');
      } else if (!isInvalid && isMarked) {
        renderer.removeClass(element, 'dbx-editor-text-refused');

        if (ownValue == null) {
          renderer.removeAttribute(element, 'aria-invalid');
        } else {
          renderer.setAttribute(element, 'aria-invalid', ownValue);
        }
      }

      isMarked = isInvalid;
    });
  }

  /**
   * Says why below the text, when it is on the page. A field in the panel has room of its own for that.
   */
  private _showRefusal(): void {
    const element = this._element;
    const canvas = this._canvas;

    if (canvas != null) {
      const refusalSignal = computed<Maybe<DbxEditorCanvasRefusal>>(() => {
        const error = this._refusalSignal();
        const address = error == null ? undefined : this.address(); // it is asked for before the inputs are set
        return error == null || address == null || !canvas.isInPage(element) ? undefined : { address, error, element };
      });

      clean(canvas.registerRefusal(refusalSignal));
    }
  }

  private _onInput(session: DbxEditorSession<D, E>): void {
    const address = this.address();
    const typed = this._typedText();
    const draft = this._draft;

    if (address != null) {
      const isTaken = draft?.update(this.config().editsOf(address, typed)) === true;

      if (!isTaken) {
        // the draft that is being saved right now is below the next one
        const before = draft == null ? this._shownSignal() : this._taken;

        if (this._isSame(typed, before)) {
          this._forgetRefusal();
        } else {
          this._begin(session, { address, typed, before });
        }
      } else if (this._isSame(typed, this._before)) {
        draft?.cancel();
      } else {
        this._taken = typed;
      }
    }
  }

  private _begin(session: DbxEditorSession<D, E>, input: { readonly address: DbxEditorAddress; readonly typed: string; readonly before: string }): void {
    const { label, editsOf } = this.config();
    const draft = session.beginDraft({ label: label ?? DEFAULT_DBX_EDITOR_TEXT_LABEL });
    const ifNewest = (run: () => void) => {
      if (this._draft === draft) {
        run();
      }
    };

    this._draft = draft;
    this._refusedDraft = undefined; // the new one has the whole text
    this._before = input.before;
    this._taken = input.typed;

    draft.refusal$.subscribe({ next: (x) => ifNewest(() => this._refusalSignal.set(x)), complete: () => ifNewest(() => this._onDraftOver()) });
    draft.update(editsOf(input.address, input.typed));
  }

  private _onDraftOver(): void {
    const draft = this._draft;
    this._draft = undefined;

    // what was refused stays, so that nothing somebody typed is lost
    if (this._refusalSignal() == null) {
      this._write(this._shownSignal());
    } else {
      this._refusedDraft = draft;
    }
  }

  private _forgetRefusal(): void {
    this._refusedDraft = undefined;
    this._refusalSignal.set(undefined);
  }

  private _onLeave(): void {
    if (this._draft != null) {
      this._commit(this._draft);
    } else if (this._refusalSignal() == null) {
      this._write(this._shownSignal());
    }
  }

  private _commit(draft: DbxEditorDraft<E>): void {
    // it ends before it answers. When its edits could not be run it stays open, and the answer says why
    void draft.commit('shown').then((x) => {
      if (!x.ok && this._draft === draft) {
        this._refusalSignal.set(x.refusal);
      }
    });
  }

  /**
   * Commits what is typed, for a text that is not shown here any more. The list of problems has it when it is refused, since nothing here can show that then.
   */
  private _letGo(): void {
    const draft = this._draft ?? this._refusedDraft;
    this._draft = undefined;
    this._forgetRefusal();
    draft?.letGo();
  }

  private _onKeydown(event: KeyboardEvent): void {
    const isEscape = event.key === 'Escape';
    const isDone = event.key === 'Enter' && this.config().isSingleLine === true;
    const hasTyped = this._draft != null || this._refusalSignal() != null;

    // the keys that choose a word of an input method end with Enter or Escape too
    if (!event.isComposing) {
      if (isEscape && hasTyped) {
        event.preventDefault();
        this._giveUp();
      } else if (isDone || (isEscape && this._field == null)) {
        event.preventDefault();
        this._goBack();
      }
    }
  }

  private _giveUp(): void {
    this._draft?.cancel();

    if (this._draft == null) {
      this._forgetRefusal();
      this._write(this._shownSignal());
    }
  }

  /**
   * Gives the focus to the thing around the text, which commits it. A field in the panel has none, and keeps the focus.
   */
  private _goBack(): void {
    const around = this._canvas?.partAround(this._element.parentElement)?.element;

    if (around != null) {
      around.focus({ preventScroll: true });
    } else if (this._field == null) {
      this._element.blur();
    } else {
      this._onLeave();
    }
  }
}
