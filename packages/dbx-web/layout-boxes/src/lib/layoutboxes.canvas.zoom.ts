import { type Maybe, type Vector } from '@dereekb/util';
import { type DbxLayoutBoxesZoom } from './layoutboxes';
import { boundDbxLayoutBoxesZoom } from './layoutboxes.geometry';

/**
 * The part of a `MouseEvent` or `Touch` that says where it is on the screen.
 */
export type DbxLayoutBoxesScreenPoint = Pick<MouseEvent, 'clientX' | 'clientY'>;

/**
 * How many pixels one line of a wheel counts, for the browsers that count in lines.
 */
const WHEEL_LINE_HEIGHT = 16;

/**
 * The most pixels that one step of a wheel counts. A mouse wheel moves by 100 and more at once, a pinch by a few.
 */
const MAX_WHEEL_DELTA = 25;

/**
 * A point of the picture, and where in the view it has to be.
 */
interface DbxLayoutBoxesCanvasZoomAnchor {
  /**
   * The point, as fractions of the picture.
   */
  readonly point: Vector;
  /**
   * Its distance from the top left of the view, in pixels.
   */
  readonly offset: Vector;
}

/**
 * Where the view was scrolled to for an anchor.
 */
interface DbxLayoutBoxesCanvasZoomSettled extends DbxLayoutBoxesCanvasZoomAnchor {
  readonly scrollLeft: number;
  readonly scrollTop: number;
}

/**
 * Two fingers on the canvas.
 */
interface DbxLayoutBoxesCanvasPinch {
  readonly distance: number;
  readonly zoom: DbxLayoutBoxesZoom;
  readonly point: Vector;
}

/**
 * Input for {@link DbxLayoutBoxesCanvasZoom}.
 */
export interface DbxLayoutBoxesCanvasZoomConfig {
  /**
   * The element that does not grow with the zoom.
   */
  readonly canvasElement: HTMLElement;
  /**
   * The element that scrolls. None before the first render.
   */
  readonly viewElement: () => Maybe<HTMLElement>;
  /**
   * The element that is as large as the zoomed picture. None before the first render.
   */
  readonly stageElement: () => Maybe<HTMLElement>;
  readonly zoom: () => DbxLayoutBoxesZoom;
  readonly setZoom: (zoom: DbxLayoutBoxesZoom) => void;
  /**
   * The middle of what the zoom is about when no pointer says so, as fractions of the picture. None = the middle of what is in view.
   */
  readonly center: () => Maybe<Vector>;
}

/**
 * Zooms the picture of a canvas and keeps one point of it in its place.
 *
 * The zoom is drawn later than it is set. So where the point has to be is kept here, and {@link onRendered} scrolls to it.
 */
export class DbxLayoutBoxesCanvasZoom {
  private _anchor: Maybe<DbxLayoutBoxesCanvasZoomAnchor>;
  private _settled: Maybe<DbxLayoutBoxesCanvasZoomSettled>;
  private _pinch: Maybe<DbxLayoutBoxesCanvasPinch>;
  /**
   * The zoom the picture is drawn at now.
   */
  private _drawnZoom: DbxLayoutBoxesZoom = 1;

  constructor(private readonly _config: DbxLayoutBoxesCanvasZoomConfig) {}

  /**
   * The place of the whole picture on the screen, also of what is scrolled out of view.
   *
   * @returns The rect.
   */
  stageRect(): DOMRect {
    const stage = this._drawnZoom === 1 ? undefined : this._config.stageElement();
    return (stage ?? this._config.canvasElement).getBoundingClientRect();
  }

  /**
   * Turns a point on the screen into one of the picture.
   *
   * @param at - The point on the screen.
   * @returns The point as fractions of the picture, or `undefined` when the picture has no size.
   */
  pointOf(at: DbxLayoutBoxesScreenPoint): Maybe<Vector> {
    const { left, top, width, height } = this.stageRect();
    return width > 0 && height > 0 ? { x: (at.clientX - left) / width, y: (at.clientY - top) / height } : undefined;
  }

  /**
   * Sets the zoom. The point stays where it is on the screen.
   *
   * @param zoom - The zoom.
   * @param at - The point on the screen. None = the center of the config, or of what is in view.
   */
  zoomTo(zoom: DbxLayoutBoxesZoom, at?: Maybe<DbxLayoutBoxesScreenPoint>): void {
    const next = boundDbxLayoutBoxesZoom(zoom);

    if (next !== this._config.zoom()) {
      this._anchor = this._anchorAt(at);
      this._config.setZoom(next);
    }
  }

  /**
   * To call when the zoom was set and is not drawn yet, whoever set it.
   */
  beforeRender(): void {
    if (this._anchor == null && this._config.zoom() !== this._drawnZoom) {
      this._anchor = this._anchorAt(undefined);
    }
  }

  /**
   * To call when the zoom is drawn.
   */
  onRendered(): void {
    this._drawnZoom = this._config.zoom();
    this._scrollToAnchor();
  }

  /**
   * Brings a part of the picture into view when nothing of it can be seen. It scrolls only the canvas, not the page.
   *
   * @param center - The middle of the part, as fractions of the picture.
   * @param size - Its size.
   */
  show(center: Vector, size: Vector): void {
    const view = this._config.viewElement()?.getBoundingClientRect();
    const stage = this.stageRect();

    if (view != null && this._drawnZoom > 1) {
      const x = stage.left + center.x * stage.width;
      const y = stage.top + center.y * stage.height;
      const [halfWidth, halfHeight] = [(size.x * stage.width) / 2, (size.y * stage.height) / 2];
      const isInView = x + halfWidth > view.left && x - halfWidth < view.right && y + halfHeight > view.top && y - halfHeight < view.bottom;

      if (!isInView) {
        this._anchor = { point: center, offset: { x: view.width / 2, y: view.height / 2 } };
        this._scrollToAnchor();
      }
    }
  }

  /**
   * Zooms with Ctrl or Cmd and the wheel. A pinch on a trackpad comes as the same event.
   *
   * @param event - The event.
   */
  onWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) {
      const delta = event.deltaMode === 0 ? event.deltaY : event.deltaY * WHEEL_LINE_HEIGHT;
      event.preventDefault(); // at the smallest and the largest zoom too, or the browser would zoom the page there
      this.zoomTo(this._config.zoom() * Math.exp(-Math.min(Math.max(delta, -MAX_WHEEL_DELTA), MAX_WHEEL_DELTA) / 100), event);
    }
  }

  /**
   * Follows how many fingers there are.
   *
   * @param event - A finger that was put down or taken away.
   * @returns Whether two fingers are on the canvas.
   */
  onTouches(event: TouchEvent): boolean {
    const fingers = this._fingersOf(event);
    const point = fingers.length === 2 ? this.pointOf(middleOf(fingers)) : undefined;
    this._pinch = point == null ? undefined : { distance: distanceOf(fingers), zoom: this._config.zoom(), point };
    return this._pinch != null;
  }

  /**
   * Zooms and moves the picture along with two fingers.
   *
   * @param event - The move.
   */
  onTouchMove(event: TouchEvent): void {
    const pinch = this._pinch;
    const view = this._config.viewElement()?.getBoundingClientRect();
    const fingers = this._fingersOf(event);

    // what cannot be cancelled is a scroll of the browser that has begun already
    if (pinch != null && view != null && event.cancelable && fingers.length === 2) {
      const { clientX, clientY } = middleOf(fingers);
      const zoom = boundDbxLayoutBoxesZoom((pinch.zoom * distanceOf(fingers)) / Math.max(pinch.distance, 1));
      event.preventDefault();
      this._anchor = { point: pinch.point, offset: { x: clientX - view.left, y: clientY - view.top } };

      if (zoom === this._drawnZoom && zoom === this._config.zoom()) {
        this._scrollToAnchor();
      } else {
        this._config.setZoom(zoom);
      }
    }
  }

  /**
   * The fingers on the canvas. Each may be on another box, so the ones on the target of the event are not enough.
   *
   * @param event - The event.
   * @returns The fingers.
   */
  private _fingersOf(event: TouchEvent): readonly Touch[] {
    return Array.from(event.touches).filter((x) => this._config.canvasElement.contains(x.target as Node));
  }

  private _anchorAt(at: Maybe<DbxLayoutBoxesScreenPoint>): Maybe<DbxLayoutBoxesCanvasZoomAnchor> {
    const view = this._config.viewElement()?.getBoundingClientRect();
    let result: Maybe<DbxLayoutBoxesCanvasZoomAnchor>;

    if (view != null) {
      const stage = this.stageRect();
      const center = this._config.center();
      const [x, y] = [stage.left + (center?.x ?? 0) * stage.width, stage.top + (center?.y ?? 0) * stage.height];
      const isCenterInView = center != null && x >= view.left && x <= view.right && y >= view.top && y <= view.bottom;
      const middle = isCenterInView ? { clientX: x, clientY: y } : { clientX: view.left + view.width / 2, clientY: view.top + view.height / 2 };
      const { clientX, clientY } = at ?? middle;
      const offset = { x: clientX - view.left, y: clientY - view.top };
      const point = this._settledPointAt(offset) ?? this.pointOf({ clientX, clientY });
      result = point == null ? undefined : { point, offset };
    }

    return result;
  }

  /**
   * The point that the last zoom kept at the same place. The browser rounds where it scrolls to, which would add up over the steps of a wheel.
   *
   * @param offset - The place in the view.
   * @returns The point, or `undefined` when it is another place, or the view was scrolled since.
   */
  private _settledPointAt(offset: Vector): Maybe<Vector> {
    const settled = this._settled;
    const view = this._config.viewElement();
    const isSame = settled?.offset.x === offset.x && settled.offset.y === offset.y && settled.scrollLeft === view?.scrollLeft && settled.scrollTop === view.scrollTop;
    return isSame ? settled?.point : undefined;
  }

  private _scrollToAnchor(): void {
    const anchor = this._anchor;
    const view = this._config.viewElement();
    this._anchor = undefined;

    if (anchor != null && view != null) {
      const { width, height } = this.stageRect();
      const [left, top] = [anchor.point.x * width - anchor.offset.x, anchor.point.y * height - anchor.offset.y];
      view.scrollLeft = left;
      view.scrollTop = top;
      const { scrollLeft, scrollTop } = view;
      // at an edge of the picture the point could not stay
      this._settled = Math.abs(scrollLeft - left) <= 1 && Math.abs(scrollTop - top) <= 1 ? { ...anchor, scrollLeft, scrollTop } : undefined;
    }
  }
}

function middleOf([a, b]: readonly Touch[]): DbxLayoutBoxesScreenPoint {
  return { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 };
}

function distanceOf([a, b]: readonly Touch[]): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
