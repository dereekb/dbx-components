import { type Maybe, type Pixels } from '@dereekb/util';
import { type DbxEditorAddress, type DbxEditorPlace } from './editor';

/**
 * How much room why a move did not work needs below its section: it is 48 high, and begins 6 below.
 */
export const DBX_EDITOR_REFUSAL_ROOM: Pixels = 54;

/**
 * How much of a container's edge still belongs to what is around it. So a section can go beside a container that is as wide as the page.
 */
const CONTAINER_RIM: Pixels = 10;
/**
 * How far beside the page a section can still be dropped, such as below the last one.
 */
const PAGE_RIM: Pixels = 24;

/**
 * A point in the window.
 */
export interface DbxEditorArrangePoint {
  readonly x: Pixels;
  readonly y: Pixels;
}

/**
 * A box in the window.
 */
export interface DbxEditorArrangeRect {
  readonly left: Pixels;
  readonly top: Pixels;
  readonly right: Pixels;
  readonly bottom: Pixels;
}

/**
 * A section as it is on the screen.
 */
export interface DbxEditorArrangeItem {
  readonly address: DbxEditorAddress;
  readonly rect: DbxEditorArrangeRect;
}

/**
 * A container as it is on the screen. Containers and items are in reading order, which is the order of the DOM.
 */
export interface DbxEditorArrangeContainer {
  /**
   * None = the document itself.
   */
  readonly address?: Maybe<DbxEditorAddress>;
  /**
   * The section it lies in. None = it is not in a section, so it is the page or a part of it.
   */
  readonly within?: Maybe<DbxEditorAddress>;
  /**
   * Whether it is read from the right, so that the first of two sections side by side is the one on the right.
   */
  readonly isRtl?: Maybe<boolean>;
  /**
   * Whether it takes sections by pointer only. The keys go past it, unless the section lies in it.
   */
  readonly isPointerOnly?: Maybe<boolean>;
  /**
   * How far it is from what was used last on the page, counted in the elements around that. Of a container that is drawn more than once, the keys go through the nearest.
   */
  readonly distance?: Maybe<number>;
  readonly rect: DbxEditorArrangeRect;
  /**
   * What can be seen of what lies in it, through everything that scrolls or clips, itself too. None = nothing is cut.
   */
  readonly view?: Maybe<DbxEditorArrangeRect>;
  readonly items: readonly DbxEditorArrangeItem[];
}

/**
 * The place under the pointer.
 */
export interface DbxEditorDropPlace extends DbxEditorPlace {
  /**
   * Where to mark it. A line has no width or no height. A container with nothing in it is marked as a whole.
   */
  readonly line: DbxEditorArrangeRect;
  /**
   * Whether the section is there already.
   */
  readonly isCurrent: boolean;
  /**
   * Whether no container under the pointer takes the section. It is then the place in the innermost one, so that the document source can say why.
   */
  readonly isRefused: boolean;
}

/**
 * Whether a place takes the section.
 */
export type DbxEditorPlaceTakesFunction = (place: DbxEditorPlace) => boolean;

export interface DbxEditorDropPlaceAtInput {
  /**
   * The section that is dragged.
   */
  readonly address: DbxEditorAddress;
  readonly point: DbxEditorArrangePoint;
  readonly containers: readonly DbxEditorArrangeContainer[];
  readonly takes: DbxEditorPlaceTakesFunction;
}

/**
 * Which way a section goes by key or by button: `1` is down, `-1` is up.
 */
export type DbxEditorArrangeDirection = -1 | 1;

export interface DbxEditorNextPlaceInput {
  /**
   * The section to move.
   */
  readonly address: DbxEditorAddress;
  readonly direction: DbxEditorArrangeDirection;
  /**
   * Whether it stays in its container and steps over the others.
   */
  readonly isSameLevel?: Maybe<boolean>;
  readonly containers: readonly DbxEditorArrangeContainer[];
  readonly takes: DbxEditorPlaceTakesFunction;
}

// MARK: Pointer
/**
 * Finds the place under the pointer: in the innermost container there that takes the section, else in the next one out.
 *
 * @param input - The section, the pointer, and what is on the screen.
 * @returns The place. None = there is no container.
 */
export function dbxEditorDropPlaceAt(input: DbxEditorDropPlaceAtInput): Maybe<DbxEditorDropPlace> {
  const { address, point, containers, takes } = input;
  const places = containers
    .filter((x) => !isInSection(containers, x, address) && isUnder(x, point))
    .map((container) => ({ container, depth: depthOf(containers, container), away: distanceToRect(container.rect, point) }))
    .sort((a, b) => b.depth - a.depth || a.away - b.away) // the one the pointer is in, before one that is only near
    .map(({ container }) => placeIn(container, point, address));
  const taken = places.find((x) => x.isCurrent || takes(x));

  return taken ?? (places.length === 0 ? undefined : { ...places[0], isRefused: true });
}

/**
 * Whether a point lies in a box.
 *
 * @param rect - The box.
 * @param point - The point.
 * @param inset - By how much the box is smaller on each side. Below zero = larger.
 * @returns True when it does.
 */
function isInRect(rect: DbxEditorArrangeRect, point: DbxEditorArrangePoint, inset: Pixels): boolean {
  return point.x >= rect.left + inset && point.x <= rect.right - inset && point.y >= rect.top + inset && point.y <= rect.bottom - inset;
}

function distanceTo(start: Pixels, end: Pixels, at: Pixels): Pixels {
  return Math.max(start - at, at - end, 0);
}

function distanceToRect(rect: DbxEditorArrangeRect, point: DbxEditorArrangePoint): Pixels {
  return Math.hypot(distanceTo(rect.left, rect.right, point.x), distanceTo(rect.top, rect.bottom, point.y));
}

function isUnder(container: DbxEditorArrangeContainer, point: DbxEditorArrangePoint): boolean {
  const { rect, view, within, items } = container;
  const height = rect.bottom - rect.top;
  const isInView = view == null || isInRect(view, point, within == null ? -PAGE_RIM : 0); // what is scrolled away is not under the pointer
  let inset: Pixels;

  if (within == null) {
    inset = -PAGE_RIM;
  } else if (items.length === 0 && height < CONTAINER_RIM) {
    inset = -CONTAINER_RIM; // it may have no height at all
  } else {
    inset = Math.min(CONTAINER_RIM, height / 4);
  }

  return isInView && isInRect(rect, point, inset);
}

function containerOf(containers: readonly DbxEditorArrangeContainer[], address: Maybe<DbxEditorAddress>): Maybe<DbxEditorArrangeContainer> {
  return address == null ? undefined : containers.find((x) => x.items.some((y) => y.address === address));
}

/**
 * Whether a container lies in a section, or in something inside of it. A section never goes into itself.
 *
 * @param containers - Every container.
 * @param container - The container.
 * @param address - The section.
 * @returns True when it does.
 */
function isInSection(containers: readonly DbxEditorArrangeContainer[], container: DbxEditorArrangeContainer, address: DbxEditorAddress): boolean {
  const around = containerOf(containers, container.within);
  return container.within === address || (around != null && around !== container && isInSection(containers, around, address));
}

function depthOf(containers: readonly DbxEditorArrangeContainer[], container: DbxEditorArrangeContainer): number {
  const around = containerOf(containers, container.within);
  return around == null || around === container ? 0 : 1 + depthOf(containers, around);
}

/**
 * How the sections of a container lie on the screen. It is read from there, so nobody has to say which way a container runs, also when it wraps or stacks on a phone.
 */
interface ArrangeGroup {
  readonly rect: DbxEditorArrangeRect;
  /**
   * The section. None = it is a group of parts.
   */
  readonly item?: Maybe<DbxEditorArrangeItem>;
  /**
   * Whether its parts lie side by side (`x`) or below each other (`y`). None = neither, such as a small picture that lies on a large one.
   */
  readonly axis?: Maybe<'x' | 'y'>;
  readonly parts: readonly ArrangeGroup[];
}

/**
 * Splits sections where everything before lies in front of everything after. Two may lie on each other by half of the smaller one.
 *
 * @param items - The sections, in reading order.
 * @param spanOf - Where a section begins and ends.
 * @returns The parts, in reading order.
 */
function partsOf(items: readonly DbxEditorArrangeItem[], spanOf: (item: DbxEditorArrangeItem) => readonly [Pixels, Pixels]): readonly (readonly DbxEditorArrangeItem[])[] {
  const spans = items.map(spanOf);
  const firstFrom = [...spans];
  const parts: DbxEditorArrangeItem[][] = [];
  let last = spans[0];

  for (let i = spans.length - 2; i >= 0; i -= 1) {
    firstFrom[i] = firstFrom[i + 1][0] < spans[i][0] ? firstFrom[i + 1] : spans[i];
  }

  items.forEach((item, i) => {
    const first = firstFrom[i];

    if (i === 0 || last[1] - first[0] <= Math.min(last[1] - last[0], first[1] - first[0]) / 2) {
      parts.push([item]);
    } else {
      parts[parts.length - 1].push(item);
    }

    last = spans[i][1] > last[1] ? spans[i] : last;
  });

  return parts;
}

/**
 * The smallest box around some others.
 *
 * @param rects - The boxes. One at least.
 * @returns The box.
 */
export function dbxEditorRectAround(rects: readonly DbxEditorArrangeRect[]): DbxEditorArrangeRect {
  return { left: Math.min(...rects.map((x) => x.left)), top: Math.min(...rects.map((x) => x.top)), right: Math.max(...rects.map((x) => x.right)), bottom: Math.max(...rects.map((x) => x.bottom)) };
}

/**
 * What two boxes have in common.
 *
 * @param a - One box.
 * @param b - The other one.
 * @returns The box. Its right edge is left of its left one, or its lower one above its upper one, when they have nothing in common.
 */
export function dbxEditorRectIntersection(a: DbxEditorArrangeRect, b: DbxEditorArrangeRect): DbxEditorArrangeRect {
  return { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
}

/**
 * Reads how sections lie: first which are below each other, then which are side by side, and the same again within each part. So a tall section with a stack beside it is a row of two parts.
 *
 * @param items - The sections, in reading order.
 * @param isRtl - Whether they are read from the right.
 * @returns The group.
 */
function groupOf(items: readonly DbxEditorArrangeItem[], isRtl: boolean): ArrangeGroup {
  const below = partsOf(items, ({ rect }) => [rect.top, rect.bottom]);
  const beside = partsOf(items, ({ rect }) => (isRtl ? [-rect.right, -rect.left] : [rect.left, rect.right]));
  const rect = dbxEditorRectAround(items.map((x) => x.rect));
  let result: ArrangeGroup;

  if (items.length === 1) {
    result = { rect, item: items[0], parts: [] };
  } else if (below.length > 1) {
    result = { rect, axis: 'y', parts: below.map((x) => groupOf(x, isRtl)) };
  } else if (beside.length > 1) {
    result = { rect, axis: 'x', parts: beside.map((x) => groupOf(x, isRtl)) };
  } else {
    result = { rect, parts: items.map((x) => groupOf([x], isRtl)) };
  }

  return result;
}

/**
 * A section, and the group it is a part of.
 */
interface ArrangeSpot {
  readonly part: ArrangeGroup;
  readonly around: ArrangeGroup;
}

/**
 * How far a point is from a part, in the direction that the parts of its group lie.
 *
 * @param axis - The direction. None = in any.
 * @param rect - The part.
 * @param point - The point.
 * @returns The distance.
 */
function distanceAlong(axis: ArrangeGroup['axis'], rect: DbxEditorArrangeRect, point: DbxEditorArrangePoint): Pixels {
  let result: Pixels;

  switch (axis) {
    case 'x':
      result = distanceTo(rect.left, rect.right, point.x);
      break;
    case 'y':
      result = distanceTo(rect.top, rect.bottom, point.y);
      break;
    default:
      result = distanceToRect(rect, point);
      break;
  }

  return result;
}

/**
 * Makes a group the start of a search. One section alone has its places above and below.
 *
 * @param group - The group.
 * @returns The start.
 */
function startOf(group: ArrangeGroup): ArrangeSpot {
  return { part: group, around: { rect: group.rect, axis: 'y', parts: [group] } };
}

/**
 * Goes down to the section that is nearest to the pointer. Of two that lie on each other, the smaller one is on top.
 *
 * @param spot - Where to begin.
 * @param point - Where the pointer is.
 * @returns The section.
 */
function spotAt(spot: ArrangeSpot, point: DbxEditorArrangePoint): ArrangeSpot {
  const { axis, item, parts } = spot.part;
  const sizeOf = ({ rect }: ArrangeGroup) => (rect.right - rect.left) * (rect.bottom - rect.top);
  const [nearest] = parts.map((part) => ({ part, away: distanceAlong(axis, part.rect, point) })).sort((a, b) => a.away - b.away || (axis == null ? sizeOf(a.part) - sizeOf(b.part) : 0));

  return item == null ? spotAt({ part: nearest.part, around: spot.part }, point) : spot;
}

/**
 * Finds a section.
 *
 * @param spot - Where to begin.
 * @param item - The section.
 * @returns It. None = it is not in there.
 */
function spotOf(spot: ArrangeSpot, item: DbxEditorArrangeItem): Maybe<ArrangeSpot> {
  const { part } = spot;
  return part.item === item ? spot : part.parts.map((x) => spotOf({ part: x, around: part }, item)).find((x) => x != null);
}

/**
 * Whether the pointer is on the half of a section that what comes after it is at.
 *
 * @param spot - The section.
 * @param point - Where the pointer is.
 * @param isRtl - Whether the container is read from the right.
 * @returns True for the place after the section.
 */
function isBehind(spot: ArrangeSpot, point: DbxEditorArrangePoint, isRtl: boolean): boolean {
  const { part, around } = spot;
  const { left, top, right, bottom } = part.rect;
  const across = (isRtl ? right - point.x : point.x - left) / (right - left);
  const down = (point.y - top) / (bottom - top);
  let result: boolean;

  if (around.axis == null) {
    result = across + down > 1; // the half to the lower corner
  } else {
    result = (around.axis === 'x' ? across : down) > 0.5;
  }

  return result;
}

/**
 * Where to mark the place before or after a section: half way to its neighbor. It runs down between two that lie side by side, and across between two below each other.
 *
 * @param spot - The section.
 * @param isAfter - Which of the two places.
 * @param isRtl - Whether the container is read from the right.
 * @returns The line.
 */
function lineAt(spot: ArrangeSpot, isAfter: boolean, isRtl: boolean): DbxEditorArrangeRect {
  const { part, around } = spot;
  const { left, right, top, bottom } = part.rect;
  const step = isAfter ? 1 : -1;
  const neighbor = around.axis == null ? undefined : around.parts[around.parts.indexOf(part) + step]?.rect;
  let result: DbxEditorArrangeRect;

  if (around.axis === 'y') {
    const edge = isAfter ? bottom : top;
    const neighborEdge = isAfter ? neighbor?.top : neighbor?.bottom;
    const y = (edge + (neighborEdge ?? edge)) / 2;
    result = { left, right, top: y, bottom: y };
  } else {
    const isAtRight = isAfter !== isRtl;
    const edge = isAtRight ? right : left;
    const neighborEdge = isAtRight ? neighbor?.left : neighbor?.right;
    const x = (edge + (neighborEdge ?? edge)) / 2;
    const { top: from, bottom: to } = around.axis == null ? part.rect : around.rect;
    result = { left: x, right: x, top: from, bottom: to };
  }

  return result;
}

function placeIn(container: DbxEditorArrangeContainer, point: DbxEditorArrangePoint, dragged: DbxEditorAddress): DbxEditorDropPlace {
  const { address, items, rect, view } = container;
  const isRtl = container.isRtl === true;
  const at: DbxEditorArrangePoint = view == null ? point : { x: Math.min(Math.max(point.x, view.left), view.right), y: Math.min(Math.max(point.y, view.top), view.bottom) };
  let result: DbxEditorDropPlace;

  if (items.length === 0) {
    result = { container: address, before: undefined, line: rect, isCurrent: false, isRefused: false };
  } else {
    const spot = spotAt(startOf(groupOf(items, isRtl)), at);
    const isAfter = isBehind(spot, at, isRtl);
    const index = items.indexOf(spot.part.item as DbxEditorArrangeItem) + (isAfter ? 1 : 0);
    const own = items.findIndex((x) => x.address === dragged);
    result = { container: address, before: items[index]?.address, line: lineAt(spot, isAfter, isRtl), isCurrent: own >= 0 && (index === own || index === own + 1), isRefused: false };
  }

  return result;
}

/**
 * Finds where to mark a place that is known, such as the one a proposal moves a section to.
 *
 * @param containers - Every container.
 * @param place - The place. When what it goes before is not on the screen, it counts as the last one.
 * @returns The line, as in {@link DbxEditorDropPlace}. None = the container is not on the screen.
 */
export function dbxEditorLineOf(containers: readonly DbxEditorArrangeContainer[], place: DbxEditorPlace): Maybe<DbxEditorArrangeRect> {
  const container = containers.find((x) => (x.address ?? undefined) === (place.container ?? undefined));
  const items = container?.items ?? [];
  const before = items.find((x) => x.address === place.before);
  const item = before ?? items.at(-1);
  const isRtl = container?.isRtl === true;
  const spot = item == null ? undefined : spotOf(startOf(groupOf(items, isRtl)), item);

  return spot == null ? container?.rect : lineAt(spot, before == null, isRtl);
}

// MARK: Keyboard
/**
 * Every place of the page in reading order, going into each container and out again.
 *
 * @param containers - Every container.
 * @returns The places.
 */
export function dbxEditorPlacesInOrder(containers: readonly DbxEditorArrangeContainer[]): readonly DbxEditorPlace[] {
  const placesOf = (container: DbxEditorArrangeContainer): readonly DbxEditorPlace[] => [
    ...container.items.flatMap((item) => [{ container: container.address, before: item.address }, ...containers.filter((x) => x.within === item.address).flatMap(placesOf)]), //
    { container: container.address, before: undefined }
  ];

  return containers.filter((x) => x.within == null).flatMap(placesOf);
}

/**
 * The containers that the keys go through. Each one counts once, where it is nearest to what was used last. Then those go that only the pointer reaches, unless the section lies in one.
 *
 * So a section that is moved from a list beside the page follows that list, and one that is moved on the page follows the page.
 *
 * @param containers - Every container.
 * @param address - The section.
 * @returns The containers.
 */
function containersForKeys(containers: readonly DbxEditorArrangeContainer[], address: DbxEditorAddress): readonly DbxEditorArrangeContainer[] {
  const nearest = new Map<Maybe<DbxEditorAddress>, DbxEditorArrangeContainer>();

  containers.forEach((x) => {
    const key = x.address ?? undefined;
    const other = nearest.get(key);

    if (other == null || (x.distance ?? 0) < (other.distance ?? 0)) {
      nearest.set(key, x);
    }
  });

  return containers.filter((x) => nearest.get(x.address ?? undefined) === x && (x.isPointerOnly !== true || x.items.some((y) => y.address === address)));
}

/**
 * Finds the next place up or down that takes a section.
 *
 * @param input - The section, the direction, and what is on the page.
 * @returns The place. None = there is none that way.
 */
export function dbxEditorNextPlace(input: DbxEditorNextPlaceInput): Maybe<DbxEditorPlace> {
  const { address, direction, isSameLevel, takes } = input;
  const containers = containersForKeys(input.containers, address);
  const own = containerOf(containers, address);
  let result: Maybe<DbxEditorPlace>;

  if (own != null) {
    const next = own.items[own.items.findIndex((x) => x.address === address) + 1]?.address;
    const places = dbxEditorPlacesInOrder(containers.filter((x) => !isInSection(containers, x, address)));
    const isInOwn = (place: DbxEditorPlace) => place.container === own.address;
    const isHere = (place: DbxEditorPlace) => isInOwn(place) && (place.before === address || place.before === next);
    const here = places.findIndex((x) => isInOwn(x) && x.before === address);
    const ahead = direction === 1 ? places.slice(here + 1) : places.slice(0, here).reverse();

    result = ahead.find((x) => !isHere(x) && (isSameLevel !== true || isInOwn(x)) && takes(x));
  }

  return result;
}
