import { type Maybe, type Pixels } from '@dereekb/util';
import { type DbxEditorAddress, type DbxEditorPlace } from './editor';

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
  readonly rect: DbxEditorArrangeRect;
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
 * @returns The place. None = nothing there takes the section.
 */
export function dbxEditorDropPlaceAt(input: DbxEditorDropPlaceAtInput): Maybe<DbxEditorDropPlace> {
  const { address, point, containers, takes } = input;
  const under = containers.filter((x) => !isInSection(containers, x, address) && isUnder(x, point)).sort((a, b) => depthOf(containers, b) - depthOf(containers, a));
  let result: Maybe<DbxEditorDropPlace>;

  for (const container of under) {
    const place = placeIn(container, point, address);

    if (place.isCurrent || takes(place)) {
      result = place;
      break;
    }
  }

  return result;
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

function isUnder(container: DbxEditorArrangeContainer, point: DbxEditorArrangePoint): boolean {
  const { rect, within, items } = container;
  let inset: Pixels;

  if (within == null) {
    inset = -PAGE_RIM;
  } else if (items.length === 0) {
    inset = -CONTAINER_RIM; // it may have no height at all
  } else {
    inset = Math.min(CONTAINER_RIM, (rect.bottom - rect.top) / 4);
  }

  return isInRect(rect, point, inset);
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

interface VisualRow {
  readonly items: readonly DbxEditorArrangeItem[];
  readonly top: Pixels;
  readonly bottom: Pixels;
}

/**
 * Sections side by side share a row. The rows are read from the screen, so nobody has to say which way a container runs, also when it wraps or stacks on a phone.
 *
 * @param items - The sections of one container.
 * @returns The rows, from the top.
 */
function rowsOf(items: readonly DbxEditorArrangeItem[]): readonly VisualRow[] {
  const rows: DbxEditorArrangeItem[][] = [];

  items.forEach((item) => {
    const row = rows.at(-1);
    const last = row?.at(-1)?.rect;

    if (row != null && last != null && isBeside(last, item.rect)) {
      row.push(item);
    } else {
      rows.push([item]);
    }
  });

  return rows.map((row) => ({ items: row, top: Math.min(...row.map((x) => x.rect.top)), bottom: Math.max(...row.map((x) => x.rect.bottom)) }));
}

/**
 * Whether two boxes lie side by side: they share more than half of the height of the one that is less tall.
 *
 * @param a - One box.
 * @param b - The other.
 * @returns True when they do.
 */
function isBeside(a: DbxEditorArrangeRect, b: DbxEditorArrangeRect): boolean {
  const shared = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return shared > Math.min(a.bottom - a.top, b.bottom - b.top) / 2;
}

function distanceToRow(row: VisualRow, y: Pixels): Pixels {
  return Math.max(row.top - y, y - row.bottom, 0);
}

interface PlaceInContainerInput {
  /**
   * The sections of the container, and its rows.
   */
  readonly items: readonly DbxEditorArrangeItem[];
  readonly rows: readonly VisualRow[];
  /**
   * The row under the pointer.
   */
  readonly row: VisualRow;
  readonly point: DbxEditorArrangePoint;
  readonly isRtl: boolean;
}

interface PlaceInContainer {
  /**
   * Which section of the container it goes before.
   */
  readonly index: number;
  readonly line: DbxEditorArrangeRect;
}

function placeIn(container: DbxEditorArrangeContainer, point: DbxEditorArrangePoint, dragged: DbxEditorAddress): DbxEditorDropPlace {
  const { address, items, rect, isRtl } = container;
  let result: DbxEditorDropPlace;

  if (items.length === 0) {
    result = { container: address, before: undefined, line: rect, isCurrent: false };
  } else {
    const rows = rowsOf(items);
    const near = rows.reduce((a, b) => (distanceToRow(b, point.y) < distanceToRow(a, point.y) ? b : a));
    const { index, line } = (near.items.length === 1 ? placeBetweenRows : placeInRow)({ items, rows, row: near, point, isRtl: isRtl === true });
    const own = items.findIndex((x) => x.address === dragged);
    result = { container: address, before: items[index]?.address, line, isCurrent: own >= 0 && (index === own || index === own + 1) };
  }

  return result;
}

/**
 * The place above or below a section that has its row for itself. The line runs across, half way to the neighbor.
 *
 * @param input - The container and the pointer.
 * @returns The place.
 */
function placeBetweenRows(input: PlaceInContainerInput): PlaceInContainer {
  const { items, rows, row, point } = input;
  const item = row.items[0];
  const { left, right, top, bottom } = item.rect;
  const isAfter = point.y > (top + bottom) / 2;
  const at = rows.indexOf(row);
  const edge = isAfter ? bottom : top;
  const neighbor = isAfter ? rows[at + 1]?.top : rows[at - 1]?.bottom;
  const y = (edge + (neighbor ?? edge)) / 2;

  return { index: items.indexOf(item) + (isAfter ? 1 : 0), line: { left, right, top: y, bottom: y } };
}

/**
 * The place between two sections side by side. The line runs down, half way between them.
 *
 * @param input - The container and the pointer.
 * @returns The place.
 */
function placeInRow(input: PlaceInContainerInput): PlaceInContainer {
  const { items, row, point, isRtl } = input;
  const fromLeft = isRtl ? [...row.items].reverse() : row.items;
  const passed = fromLeft.filter((x) => point.x > (x.rect.left + x.rect.right) / 2).length;
  const left = fromLeft[passed - 1]?.rect.right;
  const right = fromLeft[passed]?.rect.left;
  const x = ((left ?? right) + (right ?? left)) / 2;

  return { index: items.indexOf(row.items[0]) + (isRtl ? row.items.length - passed : passed), line: { left: x, right: x, top: row.top, bottom: row.bottom } };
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
  let result = container?.rect;

  if (container != null && item != null) {
    const isRtl = container.isRtl === true;
    const isAfter = before == null;
    const { left, right, top, bottom } = item.rect;
    const point: DbxEditorArrangePoint = { x: isAfter === isRtl ? left : right, y: isAfter ? bottom : top }; // the edge of the section that the place is at
    const rows = rowsOf(items);
    const row = rows.find((x) => x.items.includes(item)) as VisualRow;
    result = (row.items.length === 1 ? placeBetweenRows : placeInRow)({ items, rows, row, point, isRtl }).line;
  }

  return result;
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
 * Finds the next place up or down that takes a section.
 *
 * @param input - The section, the direction, and what is on the page.
 * @returns The place. None = there is none that way.
 */
export function dbxEditorNextPlace(input: DbxEditorNextPlaceInput): Maybe<DbxEditorPlace> {
  const { address, direction, isSameLevel, containers, takes } = input;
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
