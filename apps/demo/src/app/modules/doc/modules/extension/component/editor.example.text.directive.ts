import { Directive, effect, ElementRef, inject, input, Renderer2 } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { type DbxEditorDraft, DbxEditorSession } from '@dereekb/dbx-web/editor';
import { type Maybe } from '@dereekb/util';
import { type DocExtensionEditorExamplePage, type DocExtensionEditorExamplePageEdit, type DocExtensionEditorExampleSection, docExtensionEditorExampleSectionOf } from './editor.example.page';

/**
 * Draws the text of a section. With an editor around, it can be typed in, right on the page.
 *
 * Typing is a draft: it shows in the document with each key, becomes one change when the field is left, and Escape drops it.
 */
@Directive({
  selector: '[docExtensionEditorExampleText]'
})
export class DocExtensionEditorExampleTextDirective {
  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private _draft: Maybe<DbxEditorDraft<DocExtensionEditorExamplePageEdit>>;

  readonly section = input.required<DocExtensionEditorExampleSection>({ alias: 'docExtensionEditorExampleText' });

  constructor() {
    const session = inject(DbxEditorSession, { optional: true }) as Maybe<DbxEditorSession<DocExtensionEditorExamplePage, DocExtensionEditorExamplePageEdit>>;

    // while somebody types, the field is ahead of the document
    effect(() => {
      const text = this.section().text;

      if (this._draft == null) {
        this._write(text);
      }
    });

    if (session != null) {
      this._listenToTyping(session);
    }
  }

  private _hasFocus(): boolean {
    return this._element === this._element.ownerDocument.activeElement;
  }

  /**
   * Shows a text. A caret in the field stays where it is.
   *
   * @param text - The text.
   */
  private _write(text: Maybe<string>): void {
    const next = text ?? '';

    if (this._element.textContent !== next) {
      const selection = this._hasFocus() ? this._element.ownerDocument.getSelection() : undefined;
      const caret = Math.min(selection?.focusOffset ?? 0, next.length);
      this._element.textContent = next;

      if (selection != null && this._element.firstChild != null) {
        selection.collapse(this._element.firstChild, caret);
      }
    }
  }

  private _listenToTyping(session: DbxEditorSession<DocExtensionEditorExamplePage, DocExtensionEditorExamplePageEdit>): void {
    const element = this._element;
    const renderer = inject(Renderer2);
    const typedText = () => element.textContent ?? '';
    const savedText = () => docExtensionEditorExampleSectionOf(session.documentSignal() ?? { sections: [] }, this.section().id)?.text;
    const editsOf = (text: string): readonly DocExtensionEditorExamplePageEdit[] => [{ op: 'section.text', section: this.section().id, text }];

    const beginDraft = () => {
      const textBefore = savedText();
      const draft = session.beginDraft({ label: 'Type text' });

      // a save ends it too. What was typed while that ran is the next draft. When it was dropped, the document has the text from before
      const onEnd = () => {
        if (this._draft === draft) {
          this._draft = undefined;

          if (this._hasFocus() && savedText() !== textBefore && savedText() !== typedText()) {
            queueMicrotask(onInput);
          }
        }
      };

      draft.refusal$.subscribe({ complete: onEnd });
      return draft;
    };

    const onInput = () => {
      this._draft ??= beginDraft();
      this._draft.update(editsOf(typedText()));
    };

    const onLeave = async () => {
      const typed = typedText();
      const ended = await this._draft?.commit('shown');

      if (ended?.ok && !this._hasFocus() && typed !== savedText()) {
        await session.commit({ label: 'Type text', edits: editsOf(typed), answerWhen: 'shown' });
      }

      if (this._draft == null) {
        this._write(savedText());
      }
    };

    const onKeydown = (event: KeyboardEvent) => {
      const isDone = event.key === 'Enter' && this.section().kind === 'heading';

      if (event.key === 'Escape' && this._draft != null) {
        event.preventDefault();
        this._draft.cancel();
        this._write(savedText());
      } else if (event.key === 'Escape' || isDone) {
        event.preventDefault();
        element.closest<HTMLElement>('.dbx-editor-selectable')?.focus();
      }
    };

    renderer.setAttribute(element, 'contenteditable', 'plaintext-only');
    renderer.setAttribute(element, 'role', 'textbox');
    renderer.setAttribute(element, 'aria-label', 'Text');
    renderer.setAttribute(element, 'aria-multiline', 'true');

    const stopListening = [renderer.listen(element, 'input', onInput), renderer.listen(element, 'blur', () => void onLeave()), renderer.listen(element, 'keydown', onKeydown)];

    clean(() => {
      stopListening.forEach((stop) => stop());
      void this._draft?.commit('shown'); // somebody moved the section while it was typed in, so its element is made anew
    });
  }
}
