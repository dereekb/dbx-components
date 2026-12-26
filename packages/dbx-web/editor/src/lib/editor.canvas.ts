import { Injectable, type Signal, signal } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';

/**
 * One element of the page that stands for a thing in the document.
 */
export interface DbxEditorCanvasPart {
  readonly element: HTMLElement;
  /**
   * What the element stands for. None = nothing at the moment, such as an address that names nothing any more.
   */
  readonly addressSignal: Signal<Maybe<DbxEditorAddress>>;
}

/**
 * Removes a {@link DbxEditorCanvasPart} from its canvas.
 */
export type DbxEditorCanvasUnregisterFunction = () => void;

/**
 * Whether an element is one that somebody types in, so that its keys belong to it.
 *
 * @param target - The target of a key event.
 * @returns True for an input, a textarea, a select, and anything inside `contenteditable`.
 */
export function isDbxEditorTypingTarget(target: Maybe<EventTarget>): boolean {
  const editable = target instanceof Element ? target.closest('input, textarea, select, [contenteditable]') : undefined;
  return editable != null && editable.getAttribute('contenteditable') !== 'false';
}

/**
 * Knows which elements of the page stand for what in the document, and what is marked on them.
 *
 * `[dbxEditor]` provides one for each editor. The page directives inject it as optional: when there is none, there is no editor around, and they do nothing.
 */
@Injectable()
export class DbxEditorCanvas {
  private readonly _partsSignal = signal<ReadonlyMap<HTMLElement, DbxEditorCanvasPart>>(new Map());
  private readonly _pageElementSignal = signal<Maybe<HTMLElement>>(undefined);
  private readonly _helpIdSignal = signal<Maybe<string>>(undefined);
  private readonly _hoveredSignal = signal<Maybe<DbxEditorAddress>>(undefined);
  private readonly _draggedSignal = signal<Maybe<DbxEditorAddress>>(undefined);
  private readonly _touchedSignal = signal<ReadonlySet<DbxEditorAddress>>(new Set());

  /**
   * The element around the whole page, when there is one. See `[dbxEditorPage]`.
   */
  readonly pageElementSignal = this._pageElementSignal.asReadonly();
  /**
   * The id of the hidden text that tells a screen reader what the keys do.
   */
  readonly helpIdSignal = this._helpIdSignal.asReadonly();
  /**
   * What the pointer is over.
   */
  readonly hoveredSignal = this._hoveredSignal.asReadonly();
  /**
   * What is being dragged.
   */
  readonly draggedSignal = this._draggedSignal.asReadonly();
  /**
   * What the last change reached.
   */
  readonly touchedSignal = this._touchedSignal.asReadonly();

  // MARK: Parts
  /**
   * Adds a part.
   *
   * @param part - The part. An element is one part at most.
   * @returns Removes it again.
   */
  register(part: DbxEditorCanvasPart): DbxEditorCanvasUnregisterFunction {
    this._partsSignal.update((parts) => new Map(parts).set(part.element, part));

    return () =>
      this._partsSignal.update((parts) => {
        const next = new Map(parts);

        if (next.get(part.element) === part) {
          next.delete(part.element);
        }

        return next;
      });
  }

  /**
   * The parts, in the order they have on the page right now.
   *
   * @returns The parts that stand for something.
   */
  parts(): readonly DbxEditorCanvasPart[] {
    return Array.from(this._partsSignal().values())
      .filter((x) => x.addressSignal() != null)
      .sort((a, b) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  /**
   * The part an element itself is.
   *
   * @param element - The element.
   * @returns The part. None = it is no part, or it stands for nothing at the moment.
   */
  partOf(element: Maybe<EventTarget>): Maybe<DbxEditorCanvasPart> {
    const part = this._partsSignal().get(element as HTMLElement);
    return part?.addressSignal() == null ? undefined : part;
  }

  /**
   * The innermost part around an element, or the element's own.
   *
   * @param target - The element.
   * @returns The part.
   */
  partAround(target: Maybe<EventTarget>): Maybe<DbxEditorCanvasPart> {
    let element: Maybe<Element> = target instanceof Element ? target : undefined;
    let part = this.partOf(element);

    while (part == null && element != null) {
      element = element.parentElement;
      part = this.partOf(element);
    }

    return part;
  }

  /**
   * The element that stands for a thing.
   *
   * @param address - The thing.
   * @returns The first element on the page that stands for it.
   */
  elementOf(address: DbxEditorAddress): Maybe<HTMLElement> {
    return this.parts().find((x) => x.addressSignal() === address)?.element;
  }

  /**
   * Whether an element belongs to the page, and not to the bar or the panel.
   *
   * @param target - The element.
   * @returns True when it lies in the page, or in a part.
   */
  isInPage(target: Maybe<EventTarget>): boolean {
    return target instanceof Element && (this._pageElementSignal()?.contains(target) === true || this.partAround(target) != null);
  }

  // MARK: Setup
  /**
   * Sets the element around the page.
   *
   * @param pageElement - The element.
   */
  setPageElement(pageElement: Maybe<HTMLElement>): void {
    this._pageElementSignal.set(pageElement);
  }

  /**
   * Sets which text describes the parts to a screen reader.
   *
   * @param helpId - The id of its element.
   */
  setHelpId(helpId: Maybe<string>): void {
    this._helpIdSignal.set(helpId);
  }

  // MARK: Marks
  /**
   * Sets what the pointer is over.
   *
   * @param address - The thing.
   */
  setHovered(address: Maybe<DbxEditorAddress>): void {
    this._hoveredSignal.set(address);
  }

  /**
   * Sets what is being dragged.
   *
   * @param address - The thing.
   */
  setDragged(address: Maybe<DbxEditorAddress>): void {
    this._draggedSignal.set(address);
  }

  /**
   * Sets what the last change reached.
   *
   * @param addresses - The things.
   */
  setTouched(addresses: readonly DbxEditorAddress[]): void {
    this._touchedSignal.set(new Set(addresses));
  }
}
