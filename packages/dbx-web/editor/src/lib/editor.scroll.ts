import { type NgZone } from '@angular/core';
import { type Maybe, type Milliseconds, MS_IN_SECOND, type Pixels } from '@dereekb/util';
import { type DbxEditorArrangePoint, type DbxEditorArrangeRect } from './editor.arrange';
import { type DbxEditorCanvas, type DbxEditorCanvasScroller } from './editor.canvas';

/**
 * How near to an edge the pointer has to be, inside or outside of it.
 */
const SCROLL_RIM: Pixels = 48;
/**
 * How far below the edge of the window something begins at most, for what is above it to be only the bars of the app. Up there a pointer still means it.
 */
const SCROLL_APP_BARS: Pixels = 128;
/**
 * The largest part of a small list that is rim, at each end. The rest stays calm.
 */
const SCROLL_RIM_PART = 1 / 4;
/**
 * How far it scrolls in a second at the edge itself.
 */
const SCROLL_SPEED: Pixels = 900;
/**
 * The longest time that counts for one frame, so that a page that hung does not jump.
 */
const SCROLL_FRAME_TIME: Milliseconds = 100;

type DbxEditorScrollAxis = keyof DbxEditorArrangePoint;

/**
 * Input of {@link dbxEditorScrollSpeed}.
 */
export interface DbxEditorScrollSpeedInput {
  /**
   * Where the pointer is.
   */
  readonly at: Pixels;
  /**
   * The first edge of what can be seen: the upper or the left one.
   */
  readonly start: Pixels;
  /**
   * The other edge.
   */
  readonly end: Pixels;
  /**
   * Where the scroller itself begins in the window, when something may lie over its start, such as a bar. In between it scrolls at full speed, and so it does on the bars of the app above it, up to the edge of the window. None = at `start`.
   */
  readonly outerStart?: Maybe<Pixels>;
}

/**
 * How fast something scrolls one way while a section is dragged near its edge. It grows with the square of how deep the pointer is in the rim, so it begins gently.
 *
 * @param input - The pointer and the two edges.
 * @returns The way in a second. It is negative towards the start, and 0 away from both edges.
 */
export function dbxEditorScrollSpeed(input: DbxEditorScrollSpeedInput): Pixels {
  const { at, start, end, outerStart } = input;
  const rim = Math.min(SCROLL_RIM, (end - start) * SCROLL_RIM_PART);
  const depthAtStart = start + rim - at;
  const depthAtEnd = at - (end - rim);
  const depth = Math.max(depthAtStart, depthAtEnd);
  const isBelowAppBars = outerStart != null && outerStart <= SCROLL_APP_BARS;
  const nearFrom = Math.min(start, outerStart ?? start, isBelowAppBars ? 0 : Infinity);
  const isNear = at >= nearFrom - SCROLL_RIM && at <= end + SCROLL_RIM;
  const speed = rim > 0 && depth > 0 && isNear ? SCROLL_SPEED * Math.min(1, depth / rim) ** 2 : 0;
  return speed > 0 && depthAtStart > depthAtEnd ? -speed : speed;
}

function speedOfDbxEditorScroller({ view, top: outerStart, isScrollingX, isScrollingY }: DbxEditorCanvasScroller, { x, y }: DbxEditorArrangePoint, axis: DbxEditorScrollAxis): Pixels {
  const { left, top, right, bottom } = view;
  const isBesideX = x < left || x > right;
  const isBesideY = y < top || y > bottom;
  let speed: Pixels = 0;

  if (axis === 'y' && isScrollingY && !isBesideX) {
    speed = dbxEditorScrollSpeed({ at: y, start: top, end: bottom, outerStart });
  } else if (axis === 'x' && isScrollingX && !isBesideY) {
    speed = dbxEditorScrollSpeed({ at: x, start: left, end: right });
  }

  return speed;
}

/**
 * Something that scrolls, and how fast it does.
 */
interface DbxEditorMovingScroller {
  readonly scroller: DbxEditorCanvasScroller;
  readonly speed: Pixels;
}

/**
 * How far something still has to scroll until the last place for a section is in sight.
 *
 * @param moving - What scrolls. The sign of its speed says to which end.
 * @param box - The box around every place in it. None = everything in it is one.
 * @param axis - Which way.
 * @returns The way.
 */
function dbxEditorWayLeft(moving: DbxEditorMovingScroller, box: Maybe<DbxEditorArrangeRect>, axis: DbxEditorScrollAxis): Pixels {
  let way = Infinity;

  if (box != null) {
    const { scroller, speed } = moving;
    const { view } = scroller;
    const [start, end] = axis === 'y' ? [view.top - box.top, box.bottom - view.bottom] : [view.left - box.left, box.right - view.right];
    way = Math.max(0, Math.ceil(speed > 0 ? end : start));
  }

  return way;
}

/**
 * Scrolls an element at once, also where its style asks for smooth scrolling.
 *
 * @param element - The element.
 * @param axis - Which way.
 * @param by - How far, in whole pixels. A browser drops the rest.
 * @returns Whether it moved. One that did not is at its end.
 */
function scrollDbxEditorElement(element: Element, axis: DbxEditorScrollAxis, by: Pixels): boolean {
  const position = () => (axis === 'y' ? element.scrollTop : element.scrollLeft);
  const before = position();
  element.scrollBy({ [axis === 'y' ? 'top' : 'left']: by, behavior: 'instant' });
  return position() !== before;
}

/**
 * Input of {@link dbxEditorDragScroll}.
 */
export interface DbxEditorDragScrollConfig {
  readonly canvas: DbxEditorCanvas;
  readonly window: Maybe<Window>;
  readonly zone: NgZone;
  /**
   * Where the pointer is. None = nothing is dragged.
   */
  readonly pointOf: () => Maybe<DbxEditorArrangePoint>;
}

/**
 * Scrolls what is under the pointer during a drag.
 */
export interface DbxEditorDragScroll {
  /**
   * Begins, unless it runs already.
   *
   * @param from - Where the pointer is.
   */
  start(from: DbxEditorArrangePoint): void;
  stop(): void;
}

/**
 * Makes what scrolls during a drag: a list of sections, what is around it and the page, for as long as the pointer is near an edge. It goes on while the pointer is held still.
 *
 * The innermost one scrolls first. Once it is at its end, the next one out goes on, if the pointer is near an edge of that too. It stops when the last place for a section is in sight, so what an app has below its editor does not scroll into it.
 *
 * A drag that begins near an edge does not scroll there at once, only when the pointer goes further towards it. So the first row of a list can be taken down without the list running up.
 *
 * It asks for the scrolling only. Whoever listens to the scroll event looks up the place under the pointer again.
 *
 * @param config - The page and the pointer.
 * @returns What starts and stops it.
 */
export function dbxEditorDragScroll(config: DbxEditorDragScrollConfig): DbxEditorDragScroll {
  const { canvas, window, zone, pointOf } = config;
  /**
   * Where the drag began, one way each, for as long as the pointer has not been away from the edges since.
   */
  let from: Partial<DbxEditorArrangePoint> = {};
  /**
   * What was too little for a whole pixel.
   */
  let rest: DbxEditorArrangePoint = { x: 0, y: 0 };
  let frame: Maybe<number>;
  let last: Maybe<Milliseconds>;

  const scroll = (axis: DbxEditorScrollAxis, point: DbxEditorArrangePoint, seconds: number) => {
    const near = canvas
      .scrollers()
      .map((scroller): DbxEditorMovingScroller => ({ scroller, speed: speedOfDbxEditorScroller(scroller, point, axis) }))
      .filter((x) => x.speed !== 0);
    const began = from[axis];
    let isDone = false;

    if (near.length === 0) {
      from = { ...from, [axis]: undefined };
      rest = { ...rest, [axis]: 0 };
    }

    near
      .filter((x) => began == null || x.speed * (point[axis] - began) > 0)
      .forEach((x) => {
        const { element } = x.scroller;
        const wayLeft = isDone ? 0 : dbxEditorWayLeft(x, canvas.containersBoxIn(element), axis);

        if (wayLeft > 0) {
          const way = rest[axis] + x.speed * seconds;
          const pixels = Math.trunc(way);
          isDone = pixels === 0 || scrollDbxEditorElement(element, axis, Math.sign(pixels) * Math.min(Math.abs(pixels), wayLeft));
          rest = { ...rest, [axis]: isDone ? way - pixels : 0 };
        }
      });
  };

  const onFrame = (now: Milliseconds) => {
    const point = pointOf();
    const seconds = Math.min(now - (last ?? now), SCROLL_FRAME_TIME) / MS_IN_SECOND;
    last = now;

    if (point != null) {
      scroll('y', point, seconds);
      scroll('x', point, seconds);
    }

    frame = window?.requestAnimationFrame(onFrame);
  };

  return {
    start: (begin) => {
      if (frame == null) {
        from = begin;
        rest = { x: 0, y: 0 };
        last = undefined;
        frame = zone.runOutsideAngular(() => window?.requestAnimationFrame(onFrame));
      }
    },
    stop: () => {
      if (frame != null) {
        window?.cancelAnimationFrame(frame);
        frame = undefined;
      }
    }
  };
}
