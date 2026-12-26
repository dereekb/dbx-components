import { LiveAnnouncer } from '@angular/cdk/a11y';
import { afterNextRender, computed, DestroyRef, DOCUMENT, inject, Injectable, Injector, signal } from '@angular/core';
import { areEqualPOJOValues, type ErrorInput, type Maybe } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { type DbxEditorArrangeContainer, type DbxEditorArrangeDirection, type DbxEditorArrangePoint, type DbxEditorDropPlace, dbxEditorDropPlaceAt, dbxEditorNextPlace, type DbxEditorPlace, type DbxEditorPlaceTakesFunction } from './editor.arrange';
import { DbxEditorCanvas } from './editor.canvas';
import { DbxEditorSession } from './editor.session';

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
   * Where the pointer is.
   */
  readonly point?: Maybe<DbxEditorArrangePoint>;
  /**
   * The place under the pointer. None = nothing there takes the section.
   */
  readonly place?: Maybe<DbxEditorDropPlace>;
  /**
   * Whether it was let go. The place stays marked until the answer is here.
   */
  readonly isDropped?: Maybe<boolean>;
}

/**
 * Why the last move did not work.
 */
export interface DbxEditorArrangerRefusal {
  readonly address: DbxEditorAddress;
  readonly error: ErrorInput;
}

/**
 * Moves the sections of a page, by pointer, by key and by button.
 *
 * `[dbxEditor]` provides it. Each move is one `session.move()`, so it is one change and one step of Undo. The source's `editsForMove` alone decides which places take a section.
 *
 * Afterwards it tells a screen reader where the section is now, brings it into view, and gives it the focus back when moving it lost the focus.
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
  private readonly _refusalSignal = signal<Maybe<DbxEditorArrangerRefusal>>(undefined);
  private readonly _isGripOutSignal = signal(false);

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
   * The place that is marked. None = there is none, or the section is there already.
   */
  readonly placeSignal = computed<Maybe<DbxEditorDropPlace>>(
    () => {
      const place = this._dragSignal()?.place;
      return place?.isCurrent ? undefined : place;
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
    this._destroyRef.onDestroy(() => this._listenForEscape(false));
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
   */
  start(address: DbxEditorAddress): void {
    this.clearRefusal();
    this._dragSignal.set({ address });
    this._session.setSelection([address]);
    this._canvas.setHovered(undefined);
    this._canvas.setDragged(address);
    this._listenForEscape(true);
  }

  /**
   * Looks up the place under the pointer.
   *
   * @param point - Where the pointer is.
   */
  dragTo(point: DbxEditorArrangePoint): void {
    const address = this.draggedSignal();

    if (address != null) {
      const place = dbxEditorDropPlaceAt({ address, point, containers: this._canvas.layout(), takes: this._takes(address) });
      this._dragSignal.set({ address, point, place });
    }
  }

  /**
   * Looks up the place again, since the page scrolled or changed under the pointer. A drag of a section that is gone ends.
   */
  refresh(): void {
    const drag = this._dragSignal();

    if (drag != null && !drag.isDropped) {
      if (this._session.nodeOf(drag.address) == null) {
        this.cancel();
      } else if (drag.point != null) {
        this.dragTo(drag.point);
      }
    }
  }

  /**
   * Lets the section go, and moves it to the place under the pointer. With no place there, or where it is already, nothing happens.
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
      } else {
        const dropped: DbxEditorArrangerDrag = { ...drag, isDropped: true };
        this._listenForEscape(false);
        this._dragSignal.set(dropped);

        try {
          await this._run(() => this._move(address, place));
        } finally {
          if (this._dragSignal() === dropped) {
            this._endDrag();
          }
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
      const selected = this._session.selectionSignal().at(-1)?.address;
      const place = this._nextPlace(address, direction, isSameLevel === true);
      this.clearRefusal();

      if (selected == null || this._canvas.sectionAround(this._canvas.elementOf(selected))?.addressSignal() !== address) {
        this._session.setSelection([address]);
      }

      if (place == null) {
        this._announce(`${this.labelOf(address)} cannot go further ${direction === 1 ? 'down' : 'up'}`);
      } else {
        await this._move(address, place);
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
   */
  private async _move(address: DbxEditorAddress, place: DbxEditorPlace): Promise<void> {
    const { container, before } = place;
    const canvas = this._canvas;
    const holderBefore = this._holderOf(address);
    const focusedElement = this._document.activeElement;
    const focused = canvas.elementOf(address)?.contains(focusedElement) ? canvas.partAround(focusedElement)?.addressSignal() : undefined;
    let error: Maybe<ErrorInput>;

    canvas.setDragged(address); // it stays marked until the answer is here

    try {
      const result = await this._session.move({ address, container, before }, 'shown');
      error = result.ok ? undefined : result.refusal;
    } catch (e) {
      error = (e as Maybe<Error>) ?? { code: 'EDITOR_MOVE_FAILED', message: 'It could not be moved.' };
    }

    if (!this._destroyRef.destroyed) {
      if (!this.isDragging()) {
        canvas.setDragged(undefined);
      }

      if (error == null) {
        await this._whenRendered();
        this._showMoved(address, focused);
        this._announce(this._movedText(address, holderBefore));
      } else {
        this._refusalSignal.set({ address, error });
      }
    }
  }

  /**
   * Angular moves the element of a section or makes it anew, and either way it can lose the focus.
   *
   * @param address - The section.
   * @param focused - What had the focus in it.
   */
  private _showMoved(address: DbxEditorAddress, focused: Maybe<DbxEditorAddress>): void {
    const element = this._canvas.elementOf(address);
    const { activeElement, body } = this._document;

    if (focused != null && (activeElement == null || activeElement === body)) {
      (this._canvas.elementOf(focused) ?? element)?.focus({ preventScroll: true });
    }

    element?.scrollIntoView({ block: 'nearest' });
  }

  private _whenRendered(): Promise<void> {
    return new Promise((resolve) => {
      afterNextRender({ read: () => resolve() }, { injector: this._injector });
    });
  }

  private _holderOf(address: DbxEditorAddress): Maybe<DbxEditorArrangeContainer> {
    return this._canvas.layout().find((x) => x.items.some((y) => y.address === address));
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
    this._listenForEscape(false);
    this._dragSignal.set(undefined);
    this._canvas.setDragged(undefined);
  }

  /**
   * While a drag runs, Escape belongs to it: neither the open draft nor the selection goes, and it works without `[dbxEditorKeys]`.
   *
   * @param isListening - Whether a drag runs.
   */
  private _listenForEscape(isListening: boolean): void {
    this._document.removeEventListener('keydown', this._onKeydown, { capture: true });

    if (isListening) {
      this._document.addEventListener('keydown', this._onKeydown, { capture: true });
    }
  }

  private readonly _onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.cancel()) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
}
