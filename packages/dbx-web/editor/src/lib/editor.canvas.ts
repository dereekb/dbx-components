import { computed, Injectable, type Signal, signal } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { type DbxEditorArrangeContainer, type DbxEditorArrangeItem } from './editor.arrange';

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
 * One element of the page that holds sections.
 */
export interface DbxEditorCanvasContainer {
  readonly element: HTMLElement;
  /**
   * What the element stands for. None = the document itself.
   */
  readonly addressSignal: Signal<Maybe<DbxEditorAddress>>;
}

/**
 * Removes a {@link DbxEditorCanvasPart}, a section or a {@link DbxEditorCanvasContainer} from its canvas.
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
 * Whether an element is one that the editor draws on top of the page, such as the grip of a section.
 *
 * @param target - The element.
 * @returns True when it lies in `<dbx-editor-marks>`.
 */
export function isDbxEditorMark(target: Maybe<EventTarget>): boolean {
  return target instanceof Element && target.closest('.dbx-editor-marks') != null;
}

function compareDbxEditorCanvasElements(a: HTMLElement, b: HTMLElement): number {
  return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

/**
 * Knows which elements of the page stand for what in the document, and what is marked on them.
 *
 * `[dbxEditor]` provides one for each editor. The page directives inject it as optional: when there is none, there is no editor around, and they do nothing.
 */
@Injectable()
export class DbxEditorCanvas {
  private readonly _partsSignal = signal<ReadonlyMap<HTMLElement, DbxEditorCanvasPart>>(new Map());
  private readonly _sectionElementsSignal = signal<ReadonlySet<HTMLElement>>(new Set());
  private readonly _containersSignal = signal<ReadonlyMap<HTMLElement, DbxEditorCanvasContainer>>(new Map());
  private readonly _ownSelectionElements = new Set<Element>();
  private readonly _pageElementSignal = signal<Maybe<HTMLElement>>(undefined);
  private readonly _helpIdSignal = signal<Maybe<string>>(undefined);
  private readonly _hoveredSignal = signal<Maybe<DbxEditorAddress>>(undefined);
  private readonly _draggedSignal = signal<Maybe<DbxEditorAddress>>(undefined);
  private readonly _ownTouchedSignal = signal<ReadonlySet<DbxEditorAddress>>(new Set());
  private readonly _newsSignal = signal<ReadonlySet<DbxEditorAddress>>(new Set());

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
   * What somebody else changed a moment ago.
   */
  readonly newsSignal = this._newsSignal.asReadonly();
  /**
   * What the last change reached, and what is in `newsSignal`.
   */
  readonly touchedSignal: Signal<ReadonlySet<DbxEditorAddress>> = computed(() => new Set([...Array.from(this._ownTouchedSignal()), ...Array.from(this._newsSignal())]));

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
      .sort((a, b) => compareDbxEditorCanvasElements(a.element, b.element));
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

  /**
   * Adds an element that decides itself what a click on it selects.
   *
   * @param element - The element.
   * @returns Removes it again.
   */
  registerOwnSelection(element: Element): DbxEditorCanvasUnregisterFunction {
    this._ownSelectionElements.add(element);
    return () => {
      this._ownSelectionElements.delete(element);
    };
  }

  /**
   * Whether an element lies in one that decides itself what a click selects.
   *
   * @param target - The element.
   * @returns True when the editor must leave the selection alone.
   */
  hasOwnSelection(target: Maybe<EventTarget>): boolean {
    return target instanceof Element && Array.from(this._ownSelectionElements).some((x) => x.contains(target));
  }

  // MARK: Arranging
  /**
   * Says that the part of an element is a section, so that it can be moved.
   *
   * @param element - The element. It is a part as well.
   * @returns Takes it back.
   */
  registerSection(element: HTMLElement): DbxEditorCanvasUnregisterFunction {
    this._sectionElementsSignal.update((elements) => new Set(elements).add(element));

    return () =>
      this._sectionElementsSignal.update((elements) => {
        const next = new Set(elements);
        next.delete(element);
        return next;
      });
  }

  /**
   * Adds a container.
   *
   * @param container - The container. An element is one container at most. It may be a section too.
   * @returns Removes it again.
   */
  registerContainer(container: DbxEditorCanvasContainer): DbxEditorCanvasUnregisterFunction {
    this._containersSignal.update((containers) => new Map(containers).set(container.element, container));

    return () =>
      this._containersSignal.update((containers) => {
        const next = new Map(containers);

        if (next.get(container.element) === container) {
          next.delete(container.element);
        }

        return next;
      });
  }

  /**
   * The parts that are sections, in the order they have on the page right now.
   *
   * @returns The sections.
   */
  sections(): readonly DbxEditorCanvasPart[] {
    const elements = this._sectionElementsSignal();
    return this.parts().filter((x) => elements.has(x.element));
  }

  /**
   * The innermost section around an element, or the element's own.
   *
   * @param target - The element.
   * @returns The section.
   */
  sectionAround(target: Maybe<EventTarget>): Maybe<DbxEditorCanvasPart> {
    const elements = this._sectionElementsSignal();
    let part = this.partAround(target);

    while (part != null && !elements.has(part.element)) {
      part = this.partAround(part.element.parentElement);
    }

    return part;
  }

  /**
   * Reads what is on the screen right now: every container with its sections, in reading order.
   *
   * @returns The containers.
   */
  layout(): readonly DbxEditorArrangeContainer[] {
    const containers = this._containersSignal();
    const itemsByContainer = new Map<Element, DbxEditorArrangeItem[]>();

    this.sections().forEach(({ element, addressSignal }) => {
      const address = addressSignal();
      let around = element.parentElement;

      while (around != null && !containers.has(around)) {
        around = around.parentElement;
      }

      if (around != null && address != null) {
        const items = itemsByContainer.get(around) ?? [];
        items.push({ address, rect: element.getBoundingClientRect() });
        itemsByContainer.set(around, items);
      }
    });

    return Array.from(containers.values())
      .sort((a, b) => compareDbxEditorCanvasElements(a.element, b.element))
      .map(({ element, addressSignal }) => ({
        address: addressSignal() || undefined, // the attribute with no value is an empty text
        within: this.sectionAround(element)?.addressSignal(),
        isRtl: getComputedStyle(element).direction === 'rtl',
        rect: element.getBoundingClientRect(),
        items: itemsByContainer.get(element) ?? []
      }));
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
   * Sets what the last change that was made here reached. That is no news any more.
   *
   * @param addresses - The things.
   */
  setTouched(addresses: readonly DbxEditorAddress[]): void {
    this._ownTouchedSignal.set(new Set(addresses));

    if (addresses.some((x) => this._newsSignal().has(x))) {
      this.setNews(Array.from(this._newsSignal()).filter((x) => !addresses.includes(x)));
    }
  }

  /**
   * Sets what somebody else changed.
   *
   * @param addresses - The things.
   */
  setNews(addresses: readonly DbxEditorAddress[]): void {
    this._newsSignal.set(new Set(addresses));
  }
}
