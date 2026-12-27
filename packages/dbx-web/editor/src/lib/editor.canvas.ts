import { computed, DOCUMENT, inject, Injectable, type Signal, signal } from '@angular/core';
import { type ErrorInput, type Maybe, type Pixels } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { type DbxEditorArrangeContainer, type DbxEditorArrangeItem, type DbxEditorArrangeRect, dbxEditorRectAround, dbxEditorRectIntersection } from './editor.arrange';
import { DbxEditorSession } from './editor.session';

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
  /**
   * Whether it takes sections by pointer only. None = by key and by button too.
   */
  readonly isPointerOnlySignal?: Maybe<Signal<Maybe<boolean>>>;
}

/**
 * Why something on the page is not as somebody wanted it, such as a move, a text or the place of a box. `<dbx-editor-marks>` shows it below the thing.
 */
export interface DbxEditorCanvasRefusal {
  readonly address: DbxEditorAddress;
  readonly error: ErrorInput;
  /**
   * The element it is about. Defaults to the one that stands for the address.
   */
  readonly element?: Maybe<HTMLElement>;
  /**
   * Where to show it when the element is gone, measured from the corner of the page. See `rectOnPage()`.
   */
  readonly place?: Maybe<DbxEditorArrangeRect>;
  /**
   * Whether to show it at `place` although the element is there, since that is out of sight.
   */
  readonly isAtPlace?: Maybe<boolean>;
}

/**
 * Something around the sections of an editor that scrolls.
 */
export interface DbxEditorCanvasScroller {
  readonly element: Element;
  /**
   * What can be seen of what lies in it, in the window. The bar covers a part of it once the page scrolls below that.
   */
  readonly view: DbxEditorArrangeRect;
  /**
   * Its own upper edge in the window, which the bar may cover. It is the one of `view` when nothing does.
   */
  readonly top: Pixels;
  readonly isScrollingX: boolean;
  readonly isScrollingY: boolean;
}

/**
 * Removes what was registered in a {@link DbxEditorCanvas}, such as a {@link DbxEditorCanvasPart} or a {@link DbxEditorCanvasContainer}.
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

/**
 * Whether what an element says about its overflow counts for the window, and not for itself. That is so for the root, and for the body as long as the root says nothing.
 *
 * @param element - The element.
 * @returns True when the element itself cuts nothing.
 */
function isDbxEditorWindowScroller(element: Element): boolean {
  const { documentElement } = element.ownerDocument;
  return element === documentElement || element === dbxEditorWindowOverflowElement(element.ownerDocument);
}

/**
 * The element that says how the window scrolls.
 *
 * @param document - The document of the window.
 * @returns The body as long as the root says nothing, or else the root.
 */
function dbxEditorWindowOverflowElement(document: Document): HTMLElement {
  const { documentElement, body } = document;
  return isDbxEditorOverflowVisible(getComputedStyle(documentElement).overflowY) ? body : documentElement;
}

function isDbxEditorOverflowVisible(overflow: Maybe<string>): boolean {
  return (overflow || 'visible') === 'visible'; // some environments give no value for one that is not set
}

/**
 * What an element leaves of what can be seen, when it scrolls or clips.
 *
 * @param element - The element.
 * @param view - What can be seen of the element itself.
 * @returns What can be seen of what lies in it.
 */
function cutDbxEditorView(element: Element, view: DbxEditorArrangeRect): DbxEditorArrangeRect {
  const { overflowX, overflowY } = getComputedStyle(element);
  const isCutX = !isDbxEditorOverflowVisible(overflowX);
  const isCutY = !isDbxEditorOverflowVisible(overflowY);
  let { left, top, right, bottom } = view;

  if ((isCutX || isCutY) && !isDbxEditorWindowScroller(element)) {
    const rect = element.getBoundingClientRect();

    if (isCutX) {
      left = Math.max(left, rect.left);
      right = Math.min(right, rect.right);
    }

    if (isCutY) {
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
  }

  return { left, top, right, bottom };
}

/**
 * Whether somebody can scroll an element one way.
 *
 * @param element - The element. The root stands for the window.
 * @param overflow - What it says about its overflow that way.
 * @param size - How large it is, and what is in it.
 * @returns True when more is in it than it shows. One that only clips does not count.
 */
function isDbxEditorScrolling(element: Element, overflow: string, size: readonly [Pixels, Pixels]): boolean {
  const [shown, whole] = size;
  const canScroll = element === element.ownerDocument.scrollingElement ? !['hidden', 'clip'].includes(overflow) : ['auto', 'scroll'].includes(overflow);
  return canScroll && whole > shown;
}

function elementsAroundDbxEditorElement(element: Maybe<Element>): readonly Element[] {
  const result: Element[] = [];

  for (let around = element; around != null; around = around.parentElement) {
    result.push(around);
  }

  return result;
}

/**
 * How far an element is from another one.
 *
 * @param element - The element.
 * @param path - The other one with everything around it, the innermost first.
 * @returns How many of these do not hold the element.
 */
function distanceFromDbxEditorPath(element: Element, path: readonly Element[]): number {
  const index = path.findIndex((x) => x.contains(element));
  return index === -1 ? path.length : index;
}

function shiftDbxEditorRect({ left, top, right, bottom }: DbxEditorArrangeRect, x: number, y: number): DbxEditorArrangeRect {
  return { left: left + x, top: top + y, right: right + x, bottom: bottom + y };
}

function compareDbxEditorCanvasElements(a: HTMLElement, b: HTMLElement): number {
  return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

/**
 * Knows which elements of the page stand for what in the document, and what is marked on them.
 *
 * `[dbxEditor]` provides one for each editor. The page directives inject it as optional: when there is none, there is no editor around, and they do nothing.
 *
 * A thing may be drawn more than once, such as on the page and as a row of a list. Then the one nearest to what was used last counts: for the grip, the focus and the keys. So somebody who works in the list goes on there. Used is what was pressed, had the focus or was dragged.
 */
@Injectable()
export class DbxEditorCanvas {
  private readonly _document = inject(DOCUMENT);
  private readonly _session = inject(DbxEditorSession, { optional: true });

  private readonly _partsSignal = signal<ReadonlyMap<HTMLElement, DbxEditorCanvasPart>>(new Map());
  private readonly _sectionElementsSignal = signal<ReadonlySet<HTMLElement>>(new Set());
  private readonly _containersSignal = signal<ReadonlyMap<HTMLElement, DbxEditorCanvasContainer>>(new Map());
  private readonly _ownSelectionElements = new Set<Element>();
  private readonly _refusalSourcesSignal = signal<readonly Signal<Maybe<DbxEditorCanvasRefusal>>[]>([]);
  private readonly _unappliedSources = new Set<() => Maybe<string>>();
  private readonly _pageElementSignal = signal<Maybe<HTMLElement>>(undefined);
  private readonly _panelElementSignal = signal<Maybe<HTMLElement>>(undefined);
  private readonly _barElementSignal = signal<Maybe<HTMLElement>>(undefined);
  /**
   * What was used last with everything around it, the innermost first. So it says where that was, also once the element itself is drawn anew.
   */
  private readonly _usedPathSignal = signal<readonly Element[]>([]);
  private readonly _helpIdSignal = signal<Maybe<string>>(undefined);
  private readonly _hoveredSignal = signal<Maybe<DbxEditorAddress>>(undefined);
  private readonly _hoveredElementSignal = signal<Maybe<Element>>(undefined);
  private readonly _draggedSignal = signal<Maybe<DbxEditorAddress>>(undefined);
  private readonly _heldSourceSignal = signal<Maybe<Signal<readonly DbxEditorAddress[]>>>(undefined);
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
   * What is held on the shelf, on its way to another place.
   */
  readonly heldSignal: Signal<ReadonlySet<DbxEditorAddress>> = computed(() => new Set(this._heldSourceSignal()?.()));
  /**
   * What somebody else changed a moment ago.
   */
  readonly newsSignal = this._newsSignal.asReadonly();
  /**
   * What the last change reached, and what is in `newsSignal`.
   */
  readonly touchedSignal: Signal<ReadonlySet<DbxEditorAddress>> = computed(() => new Set([...Array.from(this._ownTouchedSignal()), ...Array.from(this._newsSignal())]));
  /**
   * Everything that was refused and is still on show.
   */
  readonly refusalsSignal: Signal<readonly DbxEditorCanvasRefusal[]> = computed(() => this._refusalSourcesSignal().flatMap((x) => x() ?? []));

  /**
   * What the pending proposals touch, or only the one that is on show. For something that is not drawn itself, what holds it is in it too.
   */
  readonly proposedSignal: Signal<ReadonlySet<DbxEditorAddress>> = computed(() => {
    const proposals = this._session?.proposalsSignal() ?? [];
    const shown = proposals.filter((x) => x.isShown);
    this._session?.documentSignal(); // what holds a thing depends on the document
    return new Set((shown.length > 0 ? shown : proposals).flatMap(({ result }) => (result.ok ? result.touched.flatMap((x) => [x, this.drawnAddressOf(x) ?? x]) : [])));
  });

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
   * @param isInPanel - Which one to take of a thing that is drawn on the page and in a list of the panel. None = the first.
   * @returns The first element that stands for it.
   */
  elementOf(address: DbxEditorAddress, isInPanel?: Maybe<boolean>): Maybe<HTMLElement> {
    const elements = this.parts()
      .filter((x) => x.addressSignal() === address)
      .map((x) => x.element);
    return elements.find((x) => isInPanel != null && this.isInPanel(x) === isInPanel) ?? elements[0];
  }

  /**
   * The element that stands for a thing. Of several, the nearest to what was used last.
   *
   * @param address - The thing.
   * @returns The element. None = it is not drawn.
   */
  nearestElementOf(address: DbxEditorAddress): Maybe<HTMLElement> {
    return this._nearestOf(this.parts().filter((x) => x.addressSignal() === address))?.element;
  }

  /**
   * The thing itself when it is drawn, or else the nearest thing around it that is.
   *
   * @param address - The thing.
   * @returns The address of what is drawn. None = nothing of it is, or the address names nothing.
   */
  drawnAddressOf(address: DbxEditorAddress): Maybe<DbxEditorAddress> {
    let result: Maybe<DbxEditorAddress> = address;

    while (result != null && this.elementOf(result) == null) {
      result = this._session?.nodeOf(result)?.parent;
    }

    return result;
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
   * Whether an element lies in the panel with the tools.
   *
   * @param target - The element.
   * @returns True when it does. A row of a list there can stand for something on the page too, so `isInPage()` may be true as well.
   */
  isInPanel(target: Maybe<EventTarget>): boolean {
    return target instanceof Element && this._panelElementSignal()?.contains(target) === true;
  }

  /**
   * Whether a box lies over the panel with the tools.
   *
   * @param rect - The box in the window.
   * @returns True when its lower left corner does.
   */
  isOverPanel(rect: DbxEditorArrangeRect): boolean {
    const { left, bottom } = rect;
    const panel = this._panelElementSignal()?.getBoundingClientRect();
    return panel != null && left >= panel.left && left <= panel.right && bottom >= panel.top && bottom <= panel.bottom;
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
   * The section that a thing is, or that holds it.
   *
   * @param address - The thing. It may be drawn more than once, such as a box on a picture with a row in a list.
   * @param near - Which one to take then: the nearest to this element. None = the nearest to what was used last.
   * @returns The section.
   */
  sectionOf(address: DbxEditorAddress, near?: Maybe<Element>): Maybe<DbxEditorCanvasPart> {
    const isIt = (x: DbxEditorCanvasPart) => x.addressSignal() === address;
    return this._nearestOf(this.sections().filter(isIt), near) ?? this.sectionAround(this._nearestOf(this.parts().filter(isIt), near)?.element);
  }

  /**
   * The section under the pointer.
   *
   * @returns The section. None = the pointer is on none.
   */
  hoveredSection(): Maybe<DbxEditorCanvasPart> {
    const address = this._hoveredSignal();
    const element = this._hoveredElementSignal();
    const nearest = address == null ? undefined : this.sectionOf(address);
    return element?.isConnected ? this.sectionAround(element) : nearest;
  }

  /**
   * Remembers what somebody works with. Of a thing that is drawn more than once, the one nearest to it counts from now on.
   *
   * @param element - What was pressed, has the focus or is dragged.
   */
  setUsed(element: Element): void {
    if (this._usedPathSignal()[0] !== element) {
      this._usedPathSignal.set(elementsAroundDbxEditorElement(element));
    }
  }

  private _nearestOf(parts: readonly DbxEditorCanvasPart[], near?: Maybe<Element>): Maybe<DbxEditorCanvasPart> {
    const path = near == null ? this._usedPathSignal() : elementsAroundDbxEditorElement(near);
    const distances = parts.map((x) => distanceFromDbxEditorPath(x.element, path));
    return parts[distances.indexOf(Math.min(...distances))]; // the first of several that are as near
  }

  /**
   * Reads what is on the screen right now: every container with its sections, in reading order.
   *
   * @returns The containers.
   */
  layout(): readonly DbxEditorArrangeContainer[] {
    const containers = this._containersSignal();
    const usedPath = this._usedPathSignal();
    const views = new Map<Element, DbxEditorArrangeRect>(); // a list has many rows, and what is around them is the same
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
      .map(({ element, addressSignal, isPointerOnlySignal }) => {
        const items = itemsByContainer.get(element) ?? [];

        return {
          address: addressSignal() || undefined, // the attribute with no value is an empty text
          within: this.sectionAround(element)?.addressSignal(),
          isRtl: getComputedStyle(element).direction === 'rtl',
          isPointerOnly: isPointerOnlySignal?.() === true,
          distance: distanceFromDbxEditorPath(element, usedPath),
          rect: element.getBoundingClientRect(),
          view: this._viewIn(items.length === 0 ? element.parentElement : element, undefined, views), // an empty one that clips may have no height to look through
          items
        };
      });
  }

  /**
   * Everything that scrolls around a container of sections, and each container that scrolls itself, the innermost first. The window is the last.
   *
   * @returns What has more in it than it shows.
   */
  scrollers(): readonly DbxEditorCanvasScroller[] {
    const { defaultView, scrollingElement } = this._document;
    const depths = new Map<Element, number>();
    const views = new Map<Element, DbxEditorArrangeRect>();
    const barEdge = this.barEdge();

    Array.from(this._containersSignal().keys()).forEach((x) => {
      const path = elementsAroundDbxEditorElement(x);
      path.forEach((y, i) => depths.set(y, path.length - i));
    });

    return Array.from(depths)
      .sort(([, a], [, b]) => b - a)
      .map(([x]) => x)
      .filter((x) => x === scrollingElement || !isDbxEditorWindowScroller(x))
      .flatMap((element) => {
        const { overflowX, overflowY } = getComputedStyle(element === scrollingElement ? dbxEditorWindowOverflowElement(this._document) : element);
        const isScrollingX = isDbxEditorScrolling(element, overflowX, [element.clientWidth, element.scrollWidth]);
        const isScrollingY = isDbxEditorScrolling(element, overflowY, [element.clientHeight, element.scrollHeight]);
        let result: readonly DbxEditorCanvasScroller[] = [];

        if (isScrollingX || isScrollingY) {
          const inWindow = { left: 0, top: 0, right: defaultView?.innerWidth ?? Infinity, bottom: defaultView?.innerHeight ?? Infinity };
          const uncovered = dbxEditorRectIntersection(inWindow, this._viewIn(element, undefined, views));
          const isBarInIt = barEdge != null && element.contains(this._barElementSignal() ?? null);
          const view = isBarInIt ? dbxEditorRectIntersection({ ...inWindow, top: barEdge }, uncovered) : uncovered;
          result = [{ element, view, top: uncovered.top, isScrollingX, isScrollingY }];
        }

        return result;
      });
  }

  /**
   * The box around every container in something that scrolls. Beyond it there is no place for a section.
   *
   * @param scroller - What scrolls.
   * @returns The box in the window. None = it is a container itself, so all that is in it counts, or there is none in it.
   */
  containersBoxIn(scroller: Element): Maybe<DbxEditorArrangeRect> {
    const containers = this._containersSignal();
    const views = new Map<Element, DbxEditorArrangeRect>();
    const boxes = Array.from(containers.keys())
      .filter((x) => scroller !== x && scroller.contains(x))
      .map((x) => dbxEditorRectIntersection(x.getBoundingClientRect(), this._viewIn(x.parentElement, scroller, views))) // a row of a list may be scrolled out of that
      .filter(({ left, top, right, bottom }) => right >= left && bottom >= top && (right > left || bottom > top));

    return boxes.length === 0 || containers.has(scroller as HTMLElement) ? undefined : dbxEditorRectAround(boxes);
  }

  /**
   * The lower edge of the bar while it lies over the page, since that scrolls below it.
   *
   * @returns The edge in the window. None = there is no bar, or it covers nothing.
   */
  barEdge(): Maybe<Pixels> {
    const bar = this._barElementSignal();
    const rect = bar?.getBoundingClientRect();
    const aroundTop = bar?.parentElement?.getBoundingClientRect().top;
    return rect != null && aroundTop != null && rect.top > aroundTop + 1 ? rect.bottom : undefined;
  }

  /**
   * What can be seen of an element, when everything around it that scrolls or clips is counted. The window itself is not.
   *
   * @param element - The element.
   * @param until - Where to stop: at the first element around that holds this one too. None = at the window.
   * @returns The box in the window. It has no end where nothing cuts.
   */
  viewAround(element: HTMLElement, until?: Maybe<HTMLElement>): DbxEditorArrangeRect {
    return this._viewIn(element.parentElement, until, new Map());
  }

  /**
   * What can be seen of what lies in an element.
   *
   * @param element - The element. None = the window.
   * @param until - Where to stop, as in {@link viewAround}.
   * @param views - What is known already, by element. It is filled on the way.
   * @returns The box in the window.
   */
  private _viewIn(element: Maybe<Element>, until: Maybe<Element>, views: Map<Element, DbxEditorArrangeRect>): DbxEditorArrangeRect {
    let view: DbxEditorArrangeRect = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };

    if (element != null && (until == null || !element.contains(until))) {
      view = views.get(element) ?? cutDbxEditorView(element, this._viewIn(element.parentElement, until, views));
      views.set(element, view);
    }

    return view;
  }

  // MARK: Focus
  /**
   * Whether nothing has the focus, so that it can be given away without taking it from somebody.
   *
   * @returns True when it is on the whole document only.
   */
  hasNoFocus(): boolean {
    const { activeElement, body } = this._document;
    return activeElement == null || activeElement === body;
  }

  /**
   * Gives the focus to a thing, or to what holds it when it is not drawn itself. With neither, the page as a whole gets it. Nothing scrolls.
   *
   * @param address - The thing. None = the page. Of one that is drawn more than once, the nearest to what was used last has it.
   */
  focusOn(address: Maybe<DbxEditorAddress>): void {
    const drawn = address == null ? undefined : this.drawnAddressOf(address);
    const element = drawn == null ? undefined : this.nearestElementOf(drawn);
    (element ?? this._pageElementSignal())?.focus({ preventScroll: true });
  }

  /**
   * Gives the focus to the panel with the tools, so that Tab goes on there. Nothing scrolls.
   */
  focusOnPanel(): void {
    this._panelElementSignal()?.focus({ preventScroll: true });
  }

  /**
   * Scrolls to a thing on the page, or to what holds it when it is not drawn itself. It does nothing when that is in sight already, and never moves the focus.
   *
   * @param address - The thing.
   */
  bringIntoView(address: DbxEditorAddress): void {
    const drawn = this.drawnAddressOf(address);
    const element = drawn == null ? undefined : this.elementOf(drawn, false);
    element?.scrollIntoView({ block: 'nearest' });
  }

  // MARK: Unapplied
  /**
   * Adds something that may hold a text which somebody typed and has not applied yet, such as a tool of the panel with a form.
   *
   * @param source - Answers what it is called while it holds one. It is asked only when somebody wants to know.
   * @returns Removes it again.
   */
  registerUnapplied(source: () => Maybe<string>): DbxEditorCanvasUnregisterFunction {
    this._unappliedSources.add(source);
    return () => {
      this._unappliedSources.delete(source);
    };
  }

  /**
   * What holds a text right now that somebody typed and has not applied yet. Such a text is not in the document, and is gone when another thing is selected.
   *
   * @returns What each is called.
   */
  unapplied(): readonly string[] {
    return Array.from(this._unappliedSources).flatMap((x) => x() ?? []);
  }

  // MARK: Refusals
  /**
   * Shows why something is not as somebody wanted it, for as long as the signal has a value.
   *
   * @param refusalSignal - What was refused. None = nothing.
   * @returns Removes it again.
   */
  registerRefusal(refusalSignal: Signal<Maybe<DbxEditorCanvasRefusal>>): DbxEditorCanvasUnregisterFunction {
    this._refusalSourcesSignal.update((x) => [...x, refusalSignal]);
    return () => this._refusalSourcesSignal.update((x) => x.filter((y) => y !== refusalSignal));
  }

  /**
   * Measures a box in the window from the corner of the page. So it stays at its place on the page when that scrolls.
   *
   * @param rect - The box in the window.
   * @returns The box on the page.
   */
  rectOnPage(rect: DbxEditorArrangeRect): DbxEditorArrangeRect {
    const page = this._pageElementSignal()?.getBoundingClientRect();
    return shiftDbxEditorRect(rect, -(page?.left ?? 0), -(page?.top ?? 0));
  }

  /**
   * The other way around than {@link rectOnPage}.
   *
   * @param rect - The box on the page.
   * @returns The box in the window.
   */
  rectInWindow(rect: DbxEditorArrangeRect): DbxEditorArrangeRect {
    const page = this._pageElementSignal()?.getBoundingClientRect();
    return shiftDbxEditorRect(rect, page?.left ?? 0, page?.top ?? 0);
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
   * Sets the element with the tools. It needs a `tabindex`, so that it can have the focus.
   *
   * @param panelElement - The element.
   */
  setPanelElement(panelElement: Maybe<HTMLElement>): void {
    this._panelElementSignal.set(panelElement);
  }

  /**
   * Sets the element with the bar, which stays in sight while the page scrolls below it.
   *
   * @param barElement - The element. It lies at the upper edge of the one around it, as long as nothing has scrolled.
   */
  setBarElement(barElement: Maybe<HTMLElement>): void {
    this._barElementSignal.set(barElement);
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
   * @param element - The element that stands for it there. None = the nearest to what was used last.
   */
  setHovered(address: Maybe<DbxEditorAddress>, element?: Maybe<Element>): void {
    this._hoveredSignal.set(address);
    this._hoveredElementSignal.set(address == null ? undefined : element);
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
   * Sets what says which sections are held.
   *
   * @param heldSignal - Their addresses.
   */
  setHeldSource(heldSignal: Signal<readonly DbxEditorAddress[]>): void {
    this._heldSourceSignal.set(heldSignal);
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
