import { LiveAnnouncer } from '@angular/cdk/a11y';
import { afterNextRender, computed, DestroyRef, DOCUMENT, inject, Injectable, Injector, NgZone, signal } from '@angular/core';
import { areEqualPOJOValues, type ErrorInput, type Maybe, type Pixels } from '@dereekb/util';
import { type DbxEditorAddress, type DbxEditorPlace } from './editor';
import { type DbxEditorArrangeContainer, type DbxEditorArrangeDirection, type DbxEditorArrangePoint, type DbxEditorArrangeRect, type DbxEditorDropPlace, dbxEditorDropPlaceAt, dbxEditorNextPlace, type DbxEditorPlaceTakesFunction } from './editor.arrange';
import { DbxEditorCanvas, type DbxEditorCanvasRefusal } from './editor.canvas';
import { dbxEditorDragScroll } from './editor.scroll';
import { DbxEditorSession } from './editor.session';

/**
 * How much room why a move did not work needs below its section.
 */
const REFUSAL_ROOM: Pixels = 48;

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

// MARK: Arranger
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
   * Whether it was let go. The place stays marked until the answer is here.
   */
  readonly isDropped?: Maybe<boolean>;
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
 * Why a move did not work shows below the section, or where it was dropped when the section is out of sight or gone. That is so for a place that takes no section too: it is not offered during the drag, and a drop there says why. A drop beside every container gives the drag up, without a word.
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
  private readonly _scroll = dbxEditorDragScroll({ canvas: this._canvas, window: this._document.defaultView, zone: inject(NgZone), pointOf: () => this._dragSignal()?.point });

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
   * Why the last move did not work, until the next one or the next click on the page.
   */
  readonly refusalSignal = this._refusalSignal.asReadonly();
  /**
   * Whether the grip has to go for one render. That is how a drag is ended from outside: the CDK has no way of its own.
   */
  readonly isGripOutSignal = this._isGripOutSignal.asReadonly();

  constructor() {
    this._canvas.registerRefusal(this._refusalSignal);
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

    this.clearRefusal();
    this._dragSignal.set({ address, label: this.labelOf(address), from: this._rectOf(address) });
    this._session.setSelection([address]);
    this._canvas.setHovered(undefined);
    this._canvas.setDragged(address);
    this._document.addEventListener('keydown', this._onKeydown, { capture: true });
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
      const place = dbxEditorDropPlaceAt({ address, point, containers: this._canvas.layout(), takes: this._takes(address) });
      this._dragSignal.set({ ...drag, point, place });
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
   * Lets the section go, and moves it to the place under the pointer. Where nothing takes it, it says why. With no place there, or where it is already, nothing is changed. The section has the focus afterwards, unless somebody went on elsewhere.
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
      const { address, place } = drag;

      if (place == null || place.isCurrent) {
        this._endDrag();
        this._focusOnDragged(address);
      } else {
        const dropped: DbxEditorArrangerDrag = { ...drag, isDropped: true };
        const droppedAt = this._droppedAt(drag); // before the page scrolls
        this._stopListening();
        this._dragSignal.set(dropped);

        try {
          await this._run(() => this._move(this._addressNow(address), place, droppedAt));
        } finally {
          if (this._dragSignal() === dropped) {
            this._endDrag();
          }
        }

        if (!this._destroyRef.destroyed) {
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
      // the places are read from the page, so it has to be the document again
      if (this._session.proposalsSignal().some((x) => x.isShown)) {
        void this._session.showProposal();
        await this._whenRendered();
      }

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
        await this._move(section, place, this._rectOf(section));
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

  private _run(move: () => Promise<void>): Promise<void> {
    const result = this._moves.then(() => (this._destroyRef.destroyed ? undefined : move()));
    this._moves = result.catch(() => undefined); // one that broke does not hold up the next
    return result;
  }

  /**
   * Makes the change, and shows how it went.
   *
   * @param address - The section.
   * @param place - Where it goes.
   * @param refusedAt - Where to say on the page why it did not work, when the section is out of sight or gone by then.
   */
  private async _move(address: DbxEditorAddress, place: DbxEditorPlace, refusedAt: Maybe<DbxEditorArrangeRect>): Promise<void> {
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
        canvas.sectionOf(moved)?.element.scrollIntoView({ block: 'nearest' });
        this._announce(this._movedText(moved, holderBefore));
      } else if (!isThere) {
        this._refusalSignal.set({ address, error, place: refusedAt, isAtPlace: this._isOutOfSight(address) });
      }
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
    return bottom >= (this._canvas.barEdge() ?? 0) && bottom + REFUSAL_ROOM <= (this._document.defaultView?.innerHeight ?? Infinity);
  }

  /**
   * Where a section was dropped: at the line, or below the pointer when the line runs down or is out of sight.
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
      result = this._canvas.rectOnPage(isAtLine ? line : { ...line, top: point.y, bottom: point.y });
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
   * Says where a section is now, such as "Heading moved into Columns, before Photo, 1 of 3".
   *
   * @param address - The section.
   * @param holderBefore - What held it before.
   * @returns The text.
   */
  private _movedText(address: DbxEditorAddress, holderBefore: Maybe<DbxEditorArrangeContainer>): string {
    const holder = this._holderOf(address);
    const text = `${this.labelOf(address)} moved`;
    let result = text;

    if (holder != null) {
      const { items, address: container, within } = holder;
      const index = items.findIndex((x) => x.address === address);
      const next = items[index + 1]?.address;
      const holderAddress = container != null && this._session.nodeOf(container) != null ? container : within;
      const holderText = holderAddress == null ? 'the page' : this.labelOf(holderAddress);
      const isSameHolder = holderBefore?.address === container;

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
  }

  /**
   * While a drag runs, Escape belongs to it: neither the open draft nor the selection goes, and it works without `[dbxEditorKeys]`.
   *
   * @param event - The key press.
   */
  private readonly _onKeydown = (event: KeyboardEvent) => {
    const address = this.draggedSignal();

    if (event.key === 'Escape' && address != null) {
      event.preventDefault();
      event.stopPropagation();
      this.cancel();
      this._focusOnDragged(address);
    }
  };
}
