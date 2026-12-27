import { DestroyRef, Directive, ElementRef, forwardRef, inject, input, NgZone } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { clean, type DbxActionContextBaseSource, DbxActionContextObserver } from '@dereekb/dbx-core';
import { type Maybe } from '@dereekb/util';
import { DbxEditorCanvas } from './editor.canvas';

/**
 * What somebody chooses in, and types nothing.
 */
const DBX_EDITOR_CHOICE_INPUT_TYPES: ReadonlySet<string> = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);

const DBX_EDITOR_TEXT_FIELD_SELECTOR = 'input, textarea, [contenteditable]';

/**
 * The field that somebody types a text into, around an element or the element itself.
 *
 * @param target - The element.
 * @returns The field. None = it is no text, or a `[dbxEditorText]`: that one is a draft of the document, and commits itself.
 */
function dbxEditorToolFieldOf(target: Maybe<EventTarget>): Maybe<HTMLElement> {
  const field = target instanceof Element ? target.closest<HTMLElement>(DBX_EDITOR_TEXT_FIELD_SELECTOR) : undefined;
  const isText = field != null && field.getAttribute('contenteditable') !== 'false' && !(field instanceof HTMLInputElement && DBX_EDITOR_CHOICE_INPUT_TYPES.has(field.type));
  return isText && !field.classList.contains('dbx-editor-text') ? field : undefined;
}

function dbxEditorToolFieldText(field: HTMLElement): string {
  return (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : field.textContent) ?? '';
}

interface DbxEditorToolField {
  /**
   * What it held before somebody typed.
   */
  before: string;
  /**
   * How often somebody has typed in it.
   */
  count: number;
  /**
   * Whether somebody has typed in it, and no action has gone through since.
   */
  isTyped: boolean;
}

/**
 * The fields that an action took, as they were when it began.
 */
type DbxEditorToolTakenFields = ReadonlyMap<HTMLElement, { readonly count: number; readonly text: string }>;

/**
 * Knows whether a tool of the panel holds a text that somebody typed and has not applied yet. The panel puts it around each component of the app, so that a tool needs nothing of its own.
 *
 * A text counts from the first key until one of these:
 *
 * - Its field is gone, or holds again what it held before.
 * - An action of the tool has gone through. A `[dbxAction]` with a field inside of its element counts for those inside. One with none, such as on an `ng-container` or on its button, counts for the fields that are inside of no other action. What is typed while the action works is newer, and still counts.
 *
 * A `[dbxEditorText]` counts only while its text is refused, since it commits itself otherwise. What is chosen without a key is no text.
 */
@Directive({
  selector: '[dbxEditorToolFields]',
  providers: [{ provide: DbxActionContextObserver, useExisting: forwardRef(() => DbxEditorToolFieldsDirective) }]
})
export class DbxEditorToolFieldsDirective implements DbxActionContextObserver {
  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _destroyRef = inject(DestroyRef);

  private readonly _fields = new Map<HTMLElement, DbxEditorToolField>();
  private readonly _actionNodes = new Set<Node>();

  /**
   * What the tool is called.
   */
  readonly label = input.required<string>({ alias: 'dbxEditorToolFields' });

  constructor() {
    const element = this._element;
    const canvas = inject(DbxEditorCanvas, { optional: true });

    // the fields are the app's own, so their events are read before anything can stop them
    inject(NgZone).runOutsideAngular(() => {
      ['focusin', 'beforeinput'].forEach((x) => element.addEventListener(x, (event) => this._onBefore(event), { capture: true }));
      element.addEventListener('input', (event) => this._onInput(event), { capture: true });
    });

    if (canvas != null) {
      clean(canvas.registerUnapplied(() => (this.hasUnapplied() ? this.label() : undefined)));
    }
  }

  /**
   * Whether there is such a text right now.
   *
   * @returns True when there is.
   */
  hasUnapplied(): boolean {
    this._forgetGone();
    return Array.from(this._fields).some(([field, { before, isTyped }]) => isTyped && dbxEditorToolFieldText(field) !== before) || this._element.querySelector('.dbx-editor-text-refused') != null;
  }

  // MARK: DbxActionContextObserver
  onActionContext(source: DbxActionContextBaseSource, node: Node): void {
    let taken: DbxEditorToolTakenFields = new Map();

    this._actionNodes.add(node);
    clean(() => this._actionNodes.delete(node)); // with the action, and not with the tool

    // an action may be gone before its work is through
    source.triggered$.pipe(takeUntilDestroyed(this._destroyRef)).subscribe(() => (taken = this._typedFieldsOf(node)));
    source.success$.pipe(takeUntilDestroyed(this._destroyRef)).subscribe(() => {
      taken.forEach(({ count, text }, field) => {
        const known = this._fields.get(field);

        if (known?.count === count) {
          known.isTyped = false;
        } else if (known != null) {
          // what was typed since is measured by what is in the document now
          known.before = text;
          known.isTyped = dbxEditorToolFieldText(field) !== text;
        }
      });
      taken = new Map();
    });
  }

  /**
   * The fields with typed text that an action takes.
   *
   * @param node - Where the action is.
   * @returns The fields as they are now. None for an action in a layer above the page.
   */
  private _typedFieldsOf(node: Node): DbxEditorToolTakenFields {
    this._forgetGone();

    const isInTool = this._element.contains(node);
    const actionNodes = Array.from(this._actionNodes);
    const hasFieldInside = node instanceof Element && Array.from(node.querySelectorAll(DBX_EDITOR_TEXT_FIELD_SELECTOR)).some((x) => dbxEditorToolFieldOf(x) != null);
    const isTaken = (field: HTMLElement) => (hasFieldInside ? node.contains(field) : !actionNodes.some((x) => x.contains(field)));
    return new Map(Array.from(this._fields).flatMap(([field, { count, isTyped }]) => (isInTool && isTyped && isTaken(field) ? [[field, { count, text: dbxEditorToolFieldText(field) }] as const] : [])));
  }

  // MARK: Typing
  private _onBefore({ target }: Event): void {
    const field = dbxEditorToolFieldOf(target);

    // a form may give the field another value at any time before somebody types
    if (field != null && this._fields.get(field)?.isTyped !== true) {
      this._fields.set(field, { before: dbxEditorToolFieldText(field), count: this._fields.get(field)?.count ?? 0, isTyped: false });
    }
  }

  private _onInput({ target }: Event): void {
    const field = dbxEditorToolFieldOf(target);

    if (field != null) {
      const { before, count } = this._fields.get(field) ?? { before: '', count: 0 }; // something may write into a field that never had the focus
      this._fields.set(field, { before, count: count + 1, isTyped: dbxEditorToolFieldText(field) !== before });
    }
  }

  private _forgetGone(): void {
    const element = this._element;
    Array.from(this._fields.keys())
      .filter((x) => !element.contains(x))
      .forEach((x) => this._fields.delete(x));
  }
}
