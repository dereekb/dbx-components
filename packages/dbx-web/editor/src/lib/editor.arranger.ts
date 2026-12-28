import { LiveAnnouncer } from '@angular/cdk/a11y';
import { afterNextRender, computed, DestroyRef, DOCUMENT, inject, Injectable, Injector, NgZone, signal } from '@angular/core';
import { cleanSubscription } from '@dereekb/dbx-core';
import { areEqualPOJOValues, type ErrorInput, type Maybe, type Pixels } from '@dereekb/util';
import { type DbxEditorAddress, type DbxEditorPlace, type DbxEditorRefusal } from './editor';
import { type DbxEditorArrangeContainer, type DbxEditorArrangeDirection, type DbxEditorArrangePoint, type DbxEditorArrangeRect, DBX_EDITOR_REFUSAL_ROOM, type DbxEditorDropPlace, dbxEditorDropPlaceAt, dbxEditorNextPlace, type DbxEditorPlaceTakesFunction } from './editor.arrange';
import { DbxEditorCanvas, type DbxEditorCanvasRefusal } from './editor.canvas';
import { dbxEditorDragScroll } from './editor.scroll';
import { DbxEditorSession } from './editor.session';

/**
 * How far the preview of a drag reaches from the pointer: it is 28 high, with a margin of 8.
 */
const PREVIEW_ROOM: Pixels = 38;
/**
 * How far beside the pointer the preview begins.
 */
const PREVIEW_MARGIN: Pixels = 8;

// MARK: Keys
/**
 * What a key press does to the section that has the focus.
 */
export interface DbxEditorMoveKey {
  readonly direction: DbxEditorArrangeDirection;
  /**
   * Whether it stays in its container and steps over the others.
   */
  readonly isSameLevel: boolean;
}

/**
 * The keys that move a section, together with Alt.
 */
const MOVE_KEY_DIRECTIONS: Readonly<Record<string, Maybe<DbxEditorArrangeDirection>>> = { ArrowUp: -1, ArrowDown: 1 };

/**
 * Reads a key press that moves a section: Alt with the up or down arrow, and with Shift to stay on its level.
 *
 * @param event - The key press.
 * @returns What it does. None = it is another key.
 */
export function dbxEditorMoveKeyOf(event: KeyboardEvent): Maybe<DbxEditorMoveKey> {
  const direction = event.altKey && !event.metaKey && !event.ctrlKey ? MOVE_KEY_DIRECTIONS[event.key] : undefined;
  return direction == null ? undefined : { direction, isSameLevel: event.shiftKey };
}

/**
 * What a key press does with the shelf.
 *
 * - `hold`: the section that has the focus, or the one that is dragged, is held.
 * - `put`: the first one that is held goes behind the section that has the focus, or into it.
 */
export type DbxEditorShelfKey = 'hold' | 'put';

const SHELF_KEYS: Readonly<Record<string, Maybe<DbxEditorShelfKey>>> = { x: 'hold', v: 'put' };

/**
 * Reads a key press for the shelf: Cmd or Ctrl with X or V.
 *
 * @param event - The key press.
 * @returns What it does. None = it is another key.
 */
export function dbxEditorShelfKeyOf(event: KeyboardEvent): Maybe<DbxEditorShelfKey> {
  const isCommand = (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
  return isCommand ? SHELF_KEYS[event.key.toLowerCase()] : undefined;
}

// MARK: Arranger
/**
 * A section that is held.
 */
interface DbxEditorHeldSection {
  readonly address: DbxEditorAddress;
  /**
   * What held it in the document when it was last looked at. A change made here that gives it another one has moved it.
   */
  readonly parent: Maybe<DbxEditorAddress>;
}

/**
 * A section that is on its way to another place.
 */
export interface DbxEditorArrangerDrag {
  readonly address: DbxEditorAddress;
  /**
   * What the section was called when the drag began.
   */
  readonly label: string;
  /**
   * Where the section was on the page when the drag began.
   */
  readonly from?: Maybe<DbxEditorArrangeRect>;
  /**
   * Where the pointer is.
   */
  readonly point?: Maybe<DbxEditorArrangePoint>;
  /**
   * The place under the pointer, also when nothing there takes the section. None = there is no container.
   */
  readonly place?: Maybe<DbxEditorDropPlace>;
  /**
   * Why nothing at the place takes the section, as a drop there would say it.
   */
  readonly refusal?: Maybe<DbxEditorRefusal>;
  /**
   * Whether it was taken from the shelf, and not from the page.
   */
  readonly isFromShelf?: Maybe<boolean>;
  /**
   * Whether the pointer is on the shelf, so that it is held when it is let go there.
   */
  readonly isOverShelf?: Maybe<boolean>;
  /**
   * Whether it was let go. The place stays marked until the answer is here.
   */
  readonly isDropped?: Maybe<boolean>;
}

/**
 * Input of one move of the {@link DbxEditorArranger}.
 */
interface DbxEditorArrangerMoveInput {
  readonly address: DbxEditorAddress;
  readonly place: DbxEditorPlace;
  /**
   * Where to say on the page why it did not work, when the section is out of sight or gone by then.
   */
  readonly refusedAt: Maybe<DbxEditorArrangeRect>;
  /**
   * Whether the section was held. It is selected once it has its place, and a refusal shows at `refusedAt`, since the section itself may be anywhere.
   */
  readonly isPut?: Maybe<boolean>;
}

/**
 * The code of the refusal when a section is taken out of the document while somebody drags it.
 */
export const DBX_EDITOR_DRAGGED_IS_GONE_CODE = 'EDITOR_DRAGGED_IS_GONE';

/**
 * Moves the sections of a page, by pointer, by key and by button.
 *
 * `[dbxEditor]` provides it. Each move is one `session.move()`, so it is one change and one step of Undo. The source's `editsForMove` alone decides which places take a section.
 *
 * Afterwards it tells a screen reader where the section is now and brings it into view. A section that was dragged by its grip has the focus then, so that the keys go on with it.
 *
 * During a drag, whatever scrolls around the sections does so while the pointer is near one of its edges: a list by itself, what is around it, and the page.
 *
 * A section can also be held, see {@link hold}, and put down later: after scrolling, or on another page of the document. It stays where it is in the document until then, so holding is no change. Putting it down is one move like every other.
 *
 * Why a move did not work shows below the section, or where it was dropped when the section is out of sight or gone. That is so for a place that takes no section too: it is not offered during the drag, the reason shows at the pointer, and a drop there says it. A drop beside every container gives the drag up, without a word. Of a section that was held, it shows where that was put.
 */
@Injectable()
export class DbxEditorArranger {
  private readonly _session = inject(DbxEditorSession);
  private readonly _canvas = inject(DbxEditorCanvas);
  private readonly _announcer = inject(LiveAnnouncer);
  private readonly _injector = inject(Injector);
  private readonly _destroyRef = inject(DestroyRef);
  private readonly _document = inject(DOCUMENT);

  private readonly _dragSignal = signal<Maybe<DbxEditorArrangerDrag>>(undefined);
  private readonly _refusalSignal = signal<Maybe<DbxEditorCanvasRefusal>>(undefined);
  private readonly _isGripOutSignal = signal(false);
  private readonly _scroll = dbxEditorDragScroll({ canvas: this._canvas, window: this._document.defaultView, zone: inject(NgZone), pointOf: () => this._scrollPoint() });
  private readonly _heldSignal = signal<readonly DbxEditorHeldSection[]>([]);
  private readonly _shelfElementSignal = signal<Maybe<HTMLElement>>(undefined);

  /**
   * The moves so far. One runs after the other, since each key press starts from where the one before it left the section.
   */
  private _moves: Promise<void> = Promise.resolve();

  /**
   * The section that is being dragged. None = nothing is, or it was let go.
   */
  readonly draggedSignal = computed<Maybe<DbxEditorAddress>>(() => {
    const drag = this._dragSignal();
    return drag?.isDropped ? undefined : drag?.address;
  });
  /**
   * The place that is marked. None = there is none, it does not take the section, or the section is there already.
   */
  readonly placeSignal = computed<Maybe<DbxEditorDropPlace>>(
    () => {
      const place = this._dragSignal()?.place;
      return place?.isCurrent || place?.isRefused ? undefined : place;
    },
    { equal: areEqualPOJOValues }
  );
  /**
   * Why the place under the pointer does not take the section, as a drop there would say it. Its `place` is what the pointer and the preview cover. None = it does, there is no place, the section is there already, or it was let go.
   */
  readonly refusedPlaceSignal = computed<Maybe<DbxEditorCanvasRefusal>>(
    () => {
      const drag = this._dragSignal();
      const point = drag?.point;
      let result: Maybe<DbxEditorCanvasRefusal>;

      if (drag?.refusal != null && drag.place != null && point != null && !drag.isDropped) {
        const start = point.x + PREVIEW_MARGIN;
        const atPointer: DbxEditorArrangeRect = { left: start, right: start, top: point.y, bottom: point.y + PREVIEW_ROOM };
        const { left, right } = this._canvas.isOverPanel(atPointer) ? drag.place.line : atPointer; // over the panel it is as wide as the row
        result = { address: drag.address, error: drag.refusal, place: this._canvas.rectOnPage({ ...atPointer, left, right }), isAtPlace: true };
      }

      return result;
    },
    { equal: areEqualPOJOValues }
  );
  /**
   * Why the last move did not work, until the next one or the next click on the page.
   */
  readonly refusalSignal = this._refusalSignal.asReadonly();
  /**
   * Whether the grip has to go for one render. That is how a drag is ended from outside: the CDK has no way of its own.
   */
  readonly isGripOutSignal = this._isGripOutSignal.asReadonly();
  /**
   * The sections that are held, in the order they were taken. One that names nothing in the document that is on show is not in it.
   */
  readonly heldSignal = computed<readonly DbxEditorAddress[]>(
    () => {
      this._session.documentSignal(); // what an address names depends on the document
      return this._heldSignal().flatMap((x) => this._session.nodeOf(x.address)?.address ?? []);
    },
    { equal: areEqualPOJOValues }
  );
  /**
   * Whether the pointer is on the shelf during a drag.
   */
  readonly isOverShelfSignal = computed(() => this._dragSignal()?.isOverShelf === true);

  constructor() {
    this._canvas.registerRefusal(this._refusalSignal);
    this._canvas.setHeldSource(this.heldSignal);
    cleanSubscription(this._session.touched$.subscribe(() => this._letGoOfMoved()));
    cleanSubscription(this._session.news$.subscribe(() => this._heldSignal.update((x) => x.map((y) => this._heldSection(y.address))))); // moved by somebody else, so it still waits for its place
    this._destroyRef.onDestroy(() => this._stopListening());
  }

  // MARK: Pointer
  /**
   * Whether a section is being dragged.
   *
   * @returns True from the start of a drag until it is dropped or cancelled.
   */
  isDragging(): boolean {
    return this.draggedSignal() != null;
  }

  /**
   * Begins a drag. The section is selected, so the panel shows it.
   *
   * @param address - The section.
   * @param element - The element that is dragged, when the section is drawn more than once. None = the nearest to what was used last.
   */
  start(address: DbxEditorAddress, element?: Maybe<Element>): void {
    if (element != null) {
      this._canvas.setUsed(element);
    }

    this._startDrag({ address, label: this.labelOf(address), from: this._rectOf(address) });
    this._session.setSelection([address]);
  }

  /**
   * Begins to drag a section that is held, from the shelf. It is selected only once it is put down: an app may show the page of what is selected, and would leave the one it is meant for.
   *
   * @param address - The section.
   */
  startHeld(address: DbxEditorAddress): void {
    // the places are read from the page, so it has to be the document again
    if (this._isProposalShown()) {
      void this._session.showProposal();
    }

    this._startDrag({ address, label: this.labelOf(address), isFromShelf: true });
  }

  /**
   * Looks up the place under the pointer.
   *
   * @param point - Where the pointer is.
   */
  dragTo(point: DbxEditorArrangePoint): void {
    const drag = this._dragSignal();

    if (drag != null && !drag.isDropped) {
      const { address } = drag;
      const isOverShelf = this._isOnShelf(point);
      const place = isOverShelf ? undefined : dbxEditorDropPlaceAt({ address, point, containers: this._canvas.layout(), takes: this._takes(address) });
      this._dragSignal.set({ ...drag, point, place, refusal: this._refusalAt(address, place), isOverShelf });
      this._scroll.start(point);
    }
  }

  /**
   * Looks up the place again, since the page scrolled or changed under the pointer. A drag of a section that is gone ends, and says so.
   */
  refresh(): void {
    const drag = this._dragSignal();

    if (drag != null && !drag.isDropped) {
      const address = this._session.nodeOf(drag.address)?.address;

      if (address == null) {
        this.cancel();
        this._refusalSignal.set({ address: drag.address, error: { code: DBX_EDITOR_DRAGGED_IS_GONE_CODE, message: `${drag.label} was removed meanwhile, so it cannot be moved.` }, place: this._droppedAt(drag) });
      } else {
        // somebody else may have moved it, and it can have another address then
        if (address !== drag.address) {
          this._dragSignal.set({ ...drag, address });
          this._canvas.setDragged(address);
        }

        if (drag.point != null) {
          this.dragTo(drag.point);
        }
      }
    }
  }

  /**
   * Lets the section go, and moves it to the place under the pointer. On the shelf it is held. Where nothing takes it, it says why. With no place there, or where it is already, nothing is changed. The section has the focus afterwards, unless somebody went on elsewhere.
   *
   * One from the shelf stays held, unless it has a place now.
   *
   * @param point - Where the pointer is.
   * @returns Resolves when the answer shows.
   */
  async drop(point?: Maybe<DbxEditorArrangePoint>): Promise<void> {
    if (point != null) {
      this.dragTo(point);
    }

    const drag = this._dragSignal();

    if (drag != null && !drag.isDropped) {
      const { address, place, isFromShelf, isOverShelf } = drag;

      if (place == null || place.isCurrent) {
        this._endDrag();

        if (isOverShelf) {
          this.hold(address);
        } else if (place != null && isFromShelf) {
          this._putDown(address);
        }

        if (place != null || !isFromShelf) {
          this._focusOnDragged(address);
        }
      } else {
        const dropped: DbxEditorArrangerDrag = { ...drag, isDropped: true };
        const droppedAt = this._droppedAt(drag); // before the page scrolls
        this._stopListening();
        this._dragSignal.set(dropped);

        try {
          await this._run(() => this._move({ address: this._addressNow(address), place, refusedAt: droppedAt, isPut: isFromShelf }));
        } finally {
          if (this._dragSignal() === dropped) {
            this._endDrag();
          }
        }

        if (!this._destroyRef.destroyed && !(isFromShelf && this._isHeld(address))) {
          this._focusOnDragged(address);
        }
      }
    }
  }

  /**
   * Ends a drag without moving anything.
   *
   * @returns Whether there was one.
   */
  cancel(): boolean {
    const isDragging = this.isDragging();

    if (isDragging) {
      this._isGripOutSignal.set(true);
      this._endDrag();
    }

    return isDragging;
  }

  /**
   * Says that the page was drawn without the grip, so that it may come back.
   */
  putGripBack(): void {
    this._isGripOutSignal.set(false);
  }

  /**
   * Hides why the last move did not work.
   */
  clearRefusal(): void {
    this._refusalSignal.set(undefined);
  }

  // MARK: Shelf
  /**
   * Sets the element that a section is dropped on to be held. The shelf shows it during a drag.
   *
   * @param shelfElement - The element.
   */
  setShelfElement(shelfElement: Maybe<HTMLElement>): void {
    this._shelfElementSignal.set(shelfElement);
  }

  /**
   * Holds a section, so that it can be put down somewhere else later. The document does not change. One that is held already keeps its turn.
   *
   * @param address - The section.
   */
  hold(address: DbxEditorAddress): void {
    if (this._session.nodeOf(address) != null) {
      const label = this.labelOf(address);

      if (this._isHeld(address)) {
        this._announce(`${label} is still held`);
      } else {
        this._heldSignal.update((x) => [...x, this._heldSection(address)]);
        this._announce(`${label} is held, ${this.heldSignal().length} in all`);
      }
    }
  }

  /**
   * Holds a section no longer. It stays where it is in the document.
   *
   * @param address - The section.
   */
  letGo(address: DbxEditorAddress): void {
    if (this._isHeld(address)) {
      this._takeOffShelf(address);
      this._announce(`${this.labelOf(address)} is no longer held`);
    }
  }

  /**
   * Empties the shelf, since another document is opened.
   */
  letGoOfAll(): void {
    this._heldSignal.set([]);
  }

  /**
   * Puts the first section that is held right behind another one, or into that when it cannot lie beside it, such as a page in a list of pages. It is selected then, and has the focus when that was on the page, so that the next one goes behind it.
   *
   * @param at - The section to put it behind, or something in it.
   * @returns Resolves when the answer shows.
   */
  putHeld(at: DbxEditorAddress): Promise<void> {
    return this._run(async () => {
      await this._showDocument();
      const [address] = this.heldSignal();

      if (address != null) {
        const beside = this._canvas.sectionOf(at)?.addressSignal() ?? at;
        const { place, isCurrent } = this._placeAt(address, beside);
        const focused = this._document.activeElement;
        this.clearRefusal();

        if (isCurrent) {
          this._putDown(address);
        } else {
          await this._move({ address, place, refusedAt: this._refusedAt(beside), isPut: true });
        }

        const { activeElement } = this._document;
        const isSameFocus = activeElement === focused && this._canvas.isInPage(activeElement); // a button in the panel keeps it

        if (!this._destroyRef.destroyed && !this._isHeld(address) && (isSameFocus || this._canvas.hasNoFocus())) {
          this._canvas.focusOn(this._addressNow(address));
        }
      }
    });
  }

  // MARK: Key and button
  /**
   * Whether there is a place up or down that takes a section.
   *
   * @param address - The section.
   * @param direction - Up or down.
   * @returns True when there is.
   */
  canMoveBy(address: DbxEditorAddress, direction: DbxEditorArrangeDirection): boolean {
    return this._nextPlace(address, direction, false) != null;
  }

  /**
   * Moves a section to the next place up or down that takes it: past its neighbor, into a container or out of it.
   *
   * It is selected, unless something in it is.
   *
   * @param address - The section.
   * @param direction - Up or down.
   * @param isSameLevel - Whether it stays in its container and steps over the others.
   * @returns Resolves when the answer shows.
   */
  moveBy(address: DbxEditorAddress, direction: DbxEditorArrangeDirection, isSameLevel?: Maybe<boolean>): Promise<void> {
    return this._run(async () => {
      await this._showDocument();
      const section = this._addressNow(address); // the press before this one may have changed it
      const selected = this._session.selectionSignal().at(-1)?.address;
      const place = this._nextPlace(section, direction, isSameLevel === true);
      this.clearRefusal();

      if (selected == null || this._canvas.sectionOf(selected)?.addressSignal() !== section) {
        this._session.setSelection([section]);
      }

      if (place == null) {
        this._announce(`${this.labelOf(section)} cannot go further ${direction === 1 ? 'down' : 'up'}`);
      } else {
        await this._move({ address: section, place, refusedAt: this._refusedAt(section) });
      }
    });
  }

  // MARK: Labels
  /**
   * What a person calls a thing.
   *
   * @param address - The thing.
   * @returns Its label, or its kind.
   */
  labelOf(address: DbxEditorAddress): string {
    const node = this._session.nodeOf(address);
    return node?.label || node?.kind || address;
  }

  // MARK: Internal
  /**
   * The address a section has by now. An app may have what holds it in the address, so that a move changes it.
   *
   * @param address - The address it had.
   * @returns The one its node names. The same when it names nothing any more.
   */
  private _addressNow(address: DbxEditorAddress): DbxEditorAddress {
    return this._session.nodeOf(address)?.address ?? address;
  }

  private _nextPlace(address: DbxEditorAddress, direction: DbxEditorArrangeDirection, isSameLevel: boolean): Maybe<DbxEditorPlace> {
    return dbxEditorNextPlace({ address, direction, isSameLevel, containers: this._canvas.layout(), takes: this._takes(address) });
  }

  private _takes(address: DbxEditorAddress): DbxEditorPlaceTakesFunction {
    return ({ container, before }) => this._session.canMove({ address, container, before });
  }

  /**
   * Asks why nothing at a place takes a section. It is asked only there, so a place that does costs nothing more.
   *
   * @param address - The section.
   * @param place - The place.
   * @returns Why. None = it does, or the section is there already, which a drop does not say either.
   */
  private _refusalAt(address: DbxEditorAddress, place: Maybe<DbxEditorDropPlace>): Maybe<DbxEditorRefusal> {
    const refusal = place?.isRefused ? this._session.refusalOfMove?.({ address, container: place.container, before: place.before }) : undefined;
    return refusal?.isAlreadyDone ? undefined : refusal;
  }

  private _run(move: () => Promise<void>): Promise<void> {
    const result = this._moves.then(() => (this._destroyRef.destroyed ? undefined : move()));
    this._moves = result.catch(() => undefined); // one that broke does not hold up the next
    return result;
  }

  /**
   * Makes the change, and shows how it went.
   *
   * @param input - The section and its new place.
   */
  private async _move(input: DbxEditorArrangerMoveInput): Promise<void> {
    const { address, place, refusedAt, isPut } = input;
    const { container, before } = place;
    const canvas = this._canvas;
    const holderBefore = this._holderOf(address);
    let error: Maybe<ErrorInput>;
    let isThere = false;

    canvas.setDragged(address); // it stays marked until the answer is here

    try {
      const result = await this._session.move({ address, container, before }, 'shown');

      if (!result.ok) {
        error = result.refusal;
        isThere = result.refusal.isAlreadyDone === true;
      }
    } catch (e) {
      error = (e as Maybe<Error>) ?? { code: 'EDITOR_MOVE_FAILED', message: 'It could not be moved.' };
    }

    if (!this._destroyRef.destroyed) {
      if (!this.isDragging()) {
        canvas.setDragged(undefined);
      }

      if (error == null) {
        await this._whenRendered();
        const moved = this._addressNow(address);
        this._takeOffShelf(moved);

        if (isPut) {
          this._session.setSelection([moved]);
        }

        canvas.sectionOf(moved)?.element.scrollIntoView({ block: 'nearest' });
        this._announce(this._movedText(moved, holderBefore));
      } else if (!isThere) {
        this._refusalSignal.set({ address, error, place: refusedAt, isAtPlace: isPut || this._isOutOfSight(address) });
      } else if (isPut) {
        this._putDown(address);
      }
    }
  }

  private _startDrag(drag: DbxEditorArrangerDrag): void {
    this.clearRefusal();
    this._dragSignal.set(drag);
    this._canvas.setHovered(undefined);
    this._canvas.setDragged(drag.address);
    this._document.addEventListener('keydown', this._onKeydown, { capture: true });
    this._document.addEventListener('dragstart', this._onDragStart, { capture: true });
  }

  /**
   * Where the pointer is for what scrolls. On the shelf it stands still, although that lies at an edge of the page.
   *
   * @returns The point. None = nothing scrolls.
   */
  private _scrollPoint(): Maybe<DbxEditorArrangePoint> {
    const drag = this._dragSignal();
    return drag?.isOverShelf ? undefined : drag?.point;
  }

  private _isOnShelf({ x, y }: DbxEditorArrangePoint): boolean {
    const rect = this._shelfElementSignal()?.getBoundingClientRect();
    return rect != null && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  private _isHeld(address: DbxEditorAddress): boolean {
    return this.heldSignal().includes(this._addressNow(address));
  }

  private _heldSection(address: DbxEditorAddress): DbxEditorHeldSection {
    const node = this._session.nodeOf(address);
    return { address: node?.address ?? address, parent: node?.parent };
  }

  private _takeOffShelf(address: DbxEditorAddress): void {
    const now = this._addressNow(address);
    this._heldSignal.update((x) => (x.some((y) => this._addressNow(y.address) === now) ? x.filter((y) => this._addressNow(y.address) !== now) : x));
  }

  /**
   * Takes what a change made here has moved off the shelf, such as one of a tool. The moves of this class do it themselves.
   */
  private _letGoOfMoved(): void {
    const isMoved = ({ address, parent }: DbxEditorHeldSection) => {
      const node = this._session.nodeOf(address);
      return node != null && (node.parent ?? undefined) !== (parent ?? undefined);
    };

    this._heldSignal.update((x) => (x.some(isMoved) ? x.filter((y) => !isMoved(y)) : x));
  }

  /**
   * Ends the holding of a section that was put where it is already.
   *
   * @param address - The section.
   */
  private _putDown(address: DbxEditorAddress): void {
    this._takeOffShelf(address);
    this._session.setSelection([address]);
    this._announce(`${this.labelOf(address)} stays where it is`);
  }

  /**
   * The place right behind a section, or in it when the other one cannot lie beside it.
   *
   * @param address - The section that is put there.
   * @param at - The section it goes behind.
   * @returns The place, and whether the section is there already. When neither takes it, it is the one behind, so that the document source can say why.
   */
  private _placeAt(address: DbxEditorAddress, at: DbxEditorAddress): { readonly place: DbxEditorPlace; readonly isCurrent: boolean } {
    const containers = this._canvas.layout();
    const takes = this._takes(address);
    const holder = this._holderOf(at);
    const items = holder?.items.map((x) => x.address) ?? [];
    const behind = items[items.indexOf(at) + 1];
    const next = behind === address ? items[items.indexOf(at) + 2] : behind;
    const beside: Maybe<DbxEditorPlace> = holder == null ? undefined : { container: holder.address, before: next };
    const into = containers.find((x) => x.address === at) ?? containers.find((x) => x.within === at && x.address != null);
    const inside: Maybe<DbxEditorPlace> = into == null ? undefined : { container: into.address, before: undefined };
    const place = [beside, inside].find((x) => x != null && takes(x)) ?? beside ?? inside ?? { container: at };

    return { place, isCurrent: address === at || behind === address };
  }

  private _isProposalShown(): boolean {
    return this._session.proposalsSignal().some((x) => x.isShown);
  }

  /**
   * Draws the document again when the page shows a proposal, since the places are read from the page.
   */
  private async _showDocument(): Promise<void> {
    if (this._isProposalShown()) {
      void this._session.showProposal();
      await this._whenRendered();
    }
  }

  /**
   * A press on the grip takes the focus away, since the grip cannot have it. The next key would do nothing.
   *
   * @param address - The section.
   */
  private _focusOnDragged(address: DbxEditorAddress): void {
    if (this._canvas.hasNoFocus()) {
      this._canvas.focusOn(this._addressNow(address));
    }
  }

  private _rectOf(address: DbxEditorAddress): Maybe<DbxEditorArrangeRect> {
    const rect = this._canvas.sectionOf(address)?.element.getBoundingClientRect();
    return rect == null ? undefined : this._canvas.rectOnPage(rect);
  }

  /**
   * Where to say why a section was not put at a thing, or not moved from there: below that, as far as it is in sight.
   *
   * @param address - The thing. It may be a container that is no section.
   * @returns The box on the page.
   */
  private _refusedAt(address: DbxEditorAddress): Maybe<DbxEditorArrangeRect> {
    const element = this._canvas.sectionOf(address)?.element ?? this._canvas.nearestElementOf(address);
    return element == null ? undefined : this._canvas.rectOnPage(this._inWindow(element.getBoundingClientRect()));
  }

  /**
   * Whether there is no room in sight below a section, to say why it was not moved.
   *
   * @param address - The section.
   * @returns True when somebody would have to scroll to read it.
   */
  private _isOutOfSight(address: DbxEditorAddress): boolean {
    const element = this._canvas.sectionOf(address)?.element;
    let result = false;

    if (element != null) {
      const { bottom } = element.getBoundingClientRect();
      const view = this._canvas.viewAround(element);
      result = bottom < view.top || bottom > view.bottom || !this._isInWindow(bottom);
    }

    return result;
  }

  private _isInWindow(bottom: Pixels): boolean {
    return this._nearestInWindow(bottom) === bottom;
  }

  /**
   * Moves the lower edge of a box to where there is room in sight below it.
   *
   * @param rect - The box in the window.
   * @returns The box, as it was when there is room.
   */
  private _inWindow(rect: DbxEditorArrangeRect): DbxEditorArrangeRect {
    const bottom = this._nearestInWindow(rect.bottom);
    return { left: rect.left, right: rect.right, top: Math.min(rect.top, bottom), bottom };
  }

  private _nearestInWindow(bottom: Pixels): Pixels {
    return Math.max(this._canvas.barEdge() ?? 0, Math.min(bottom, (this._document.defaultView?.innerHeight ?? Infinity) - DBX_EDITOR_REFUSAL_ROOM));
  }

  /**
   * Where a section was dropped: at the line, or below the pointer when the line runs down or is out of sight. At the lower edge of the window it is a bit higher, where the reason can be read.
   *
   * @param drag - The drag.
   * @returns The box on the page. Where the section was, when there is no place.
   */
  private _droppedAt(drag: DbxEditorArrangerDrag): Maybe<DbxEditorArrangeRect> {
    const { place, point } = drag;
    let result = drag.from;

    if (place != null) {
      const { line } = place;
      const isAtLine = point == null || (line.top === line.bottom && this._isInWindow(line.bottom));
      result = this._canvas.rectOnPage(this._inWindow(isAtLine ? line : { ...line, top: point.y, bottom: point.y }));
    }

    return result;
  }

  private _whenRendered(): Promise<void> {
    return new Promise((resolve) => {
      afterNextRender({ read: () => resolve() }, { injector: this._injector });
    });
  }

  private _holderOf(address: DbxEditorAddress): Maybe<DbxEditorArrangeContainer> {
    const holders = this._canvas.layout().filter((x) => x.items.some((y) => y.address === address));
    const distance = Math.min(...holders.map((x) => x.distance ?? 0));
    return holders.find((x) => (x.distance ?? 0) === distance);
  }

  /**
   * Says where a section is now, such as "Heading moved into Columns, before Photo, 1 of 3". A thing from outside may have become another one, which nothing on the page holds by its address.
   *
   * @param address - The section.
   * @param holderBefore - What held it before.
   * @returns The text.
   */
  private _movedText(address: DbxEditorAddress, holderBefore: Maybe<DbxEditorArrangeContainer>): string {
    const holder = this._holderOf(address);
    const label = this.labelOf(address);
    let result = `${label} is put down`;

    if (holder != null) {
      const text = `${label} moved`;
      const { items, address: container, within } = holder;
      const index = items.findIndex((x) => x.address === address);
      const next = items[index + 1]?.address;
      const holderAddress = container != null && this._session.nodeOf(container) != null ? container : within;
      const holderText = holderAddress == null ? 'the page' : this.labelOf(holderAddress);
      const isSameHolder = holderBefore != null && holderBefore.address === container;

      result = [isSameHolder ? text : `${text} into ${holderText}`, next == null ? 'at the end' : `before ${this.labelOf(next)}`, `${index + 1} of ${items.length}`].join(', ');
    }

    return result;
  }

  private _announce(text: string): void {
    void this._announcer.announce(text, 'polite');
  }

  private _endDrag(): void {
    this._stopListening();
    this._dragSignal.set(undefined);
    this._canvas.setDragged(undefined);
  }

  private _stopListening(): void {
    this._scroll.stop();
    this._document.removeEventListener('keydown', this._onKeydown, { capture: true });
    this._document.removeEventListener('dragstart', this._onDragStart, { capture: true });
  }

  /**
   * While a drag runs, the browser begins none of its own. The grip is gone from its place by the time the browser looks for something to drag there, so it finds what lies below, such as an image. Its drag would end this one.
   *
   * @param event - The start of the browser's drag.
   */
  private readonly _onDragStart = (event: Event) => {
    event.preventDefault();
  };

  /**
   * While a drag runs, Escape belongs to it: neither the open draft nor the selection goes, and it works without `[dbxEditorKeys]`. So does the key that holds a section, wherever the focus is.
   *
   * @param event - The key press.
   */
  private readonly _onKeydown = (event: KeyboardEvent) => {
    const address = this.draggedSignal();
    const isHolding = dbxEditorShelfKeyOf(event) === 'hold';

    if ((event.key === 'Escape' || isHolding) && address != null) {
      const isFromShelf = this._dragSignal()?.isFromShelf;
      event.preventDefault();
      event.stopPropagation();
      this.cancel();

      if (isHolding) {
        this.hold(address);
      }

      if (!isFromShelf) {
        this._focusOnDragged(address);
      }
    }
  };
}
