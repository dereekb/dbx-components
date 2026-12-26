import { describe, expect, it } from 'vitest';
import { type DbxEditorArrangeContainer, type DbxEditorArrangeDirection, type DbxEditorArrangeRect, type DbxEditorDropPlace, dbxEditorDropPlaceAt, dbxEditorLineOf, dbxEditorNextPlace, dbxEditorPlacesInOrder, type DbxEditorPlaceTakesFunction } from './editor.arrange';
import { type DbxEditorPlace } from './editor';

function rect(...[left, top, width, height]: readonly [number, number, number, number]): DbxEditorArrangeRect {
  return { left, top, right: left + width, bottom: top + height };
}

/**
 * `a` (0-50), `b` (60-110), `row` (120-220) with `c` and `d` side by side, `e` (230-280). 400 wide.
 */
const PAGE: DbxEditorArrangeContainer = {
  rect: rect(0, 0, 400, 400),
  items: [
    { address: 'a', rect: rect(0, 0, 400, 50) },
    { address: 'b', rect: rect(0, 60, 400, 50) },
    { address: 'row', rect: rect(0, 120, 400, 100) },
    { address: 'e', rect: rect(0, 230, 400, 50) }
  ]
};

const ROW: DbxEditorArrangeContainer = {
  address: 'row',
  within: 'row',
  rect: rect(0, 120, 400, 100),
  items: [
    { address: 'c', rect: rect(10, 130, 185, 80) },
    { address: 'd', rect: rect(205, 130, 185, 60) }
  ]
};

const WIDE: readonly DbxEditorArrangeContainer[] = [PAGE, ROW];

const NARROW: readonly DbxEditorArrangeContainer[] = [
  PAGE,
  {
    ...ROW,
    items: [
      { address: 'c', rect: rect(10, 130, 380, 35) },
      { address: 'd', rect: rect(10, 175, 380, 35) }
    ]
  }
];

const RTL: readonly DbxEditorArrangeContainer[] = [
  PAGE,
  {
    ...ROW,
    isRtl: true,
    items: [
      { address: 'c', rect: rect(205, 130, 185, 80) },
      { address: 'd', rect: rect(10, 130, 185, 80) }
    ]
  }
];

/**
 * One section that holds two containers.
 */
const TWO: readonly DbxEditorArrangeContainer[] = [
  {
    rect: rect(0, 0, 400, 300),
    items: [
      { address: 'a', rect: rect(0, 0, 400, 50) },
      { address: 'row', rect: rect(0, 60, 400, 100) }
    ]
  },
  { address: 'row/left', within: 'row', rect: rect(0, 60, 195, 100), items: [{ address: 'c', rect: rect(0, 60, 195, 40) }] },
  { address: 'row/right', within: 'row', rect: rect(205, 60, 195, 100), items: [] }
];

const TAKES_ALL: DbxEditorPlaceTakesFunction = () => true;
const PAGE_ONLY: DbxEditorPlaceTakesFunction = (place) => place.container == null;

function textOf(place: DbxEditorPlace & Partial<DbxEditorDropPlace>): string {
  return `${place.container ?? 'page'}<${place.before ?? 'end'}${place.isCurrent ? ' (here)' : ''}`;
}

describe('dbxEditorDropPlaceAt()', () => {
  interface At {
    readonly dragged?: string;
    readonly containers?: readonly DbxEditorArrangeContainer[];
    readonly takes?: DbxEditorPlaceTakesFunction;
  }

  function placeAt(x: number, y: number, at?: At) {
    return dbxEditorDropPlaceAt({ point: { x, y }, address: at?.dragged ?? 'a', containers: at?.containers ?? WIDE, takes: at?.takes ?? TAKES_ALL });
  }

  function at(x: number, y: number, input?: At): string {
    const place = placeAt(x, y, input);
    return place == null ? 'none' : textOf(place);
  }

  it('should take the upper and the lower half of a section that has its row for itself', () => {
    expect([at(200, 62), at(200, 105), at(200, 235), at(200, 275), at(200, 390)]).toEqual(['page<b (here)', 'page<row', 'page<e', 'page<end', 'page<end']);
  });

  it('should draw the line half way to the neighbor', () => {
    expect(placeAt(200, 105)?.line).toEqual({ left: 0, right: 400, top: 115, bottom: 115 });
    expect(placeAt(200, 275)?.line).toEqual({ left: 0, right: 400, top: 280, bottom: 280 }); // none below
  });

  it('should know the place where the section is already', () => {
    expect([at(200, 10), at(200, 45)]).toEqual(['page<a (here)', 'page<b (here)']);
  });

  it('should take the left and the right half of sections side by side', () => {
    expect([at(40, 170), at(180, 170), at(230, 170), at(380, 170)]).toEqual(['row<c', 'row<d', 'row<d', 'row<end']);
    expect(placeAt(230, 170)?.line).toEqual({ left: 200, right: 200, top: 130, bottom: 210 });
    expect(placeAt(380, 170)?.line).toEqual({ left: 390, right: 390, top: 130, bottom: 210 });
  });

  it('should read from the screen that the same container is stacked on a phone', () => {
    expect([at(200, 140, { containers: NARROW }), at(200, 160, { containers: NARROW }), at(200, 205, { containers: NARROW })]).toEqual(['row<c', 'row<d', 'row<end']);
  });

  it('should leave the rim of a container to the page', () => {
    expect([at(200, 123), at(200, 217)]).toEqual(['page<row', 'page<e']);
  });

  it('should ask the next container out when one does not take the section', () => {
    expect([at(40, 140, { takes: PAGE_ONLY }), at(40, 200, { takes: PAGE_ONLY })]).toEqual(['page<row', 'page<e']);
    expect(at(40, 140, { takes: () => false })).toBe('none');
  });

  it('should never offer a section to itself, nor to what is inside of it', () => {
    expect([at(40, 140, { dragged: 'row' }), at(200, 10, { dragged: 'row' })]).toEqual(['page<row (here)', 'page<a']);

    const inner: DbxEditorArrangeContainer = { address: 'c', within: 'c', rect: rect(10, 130, 185, 80), items: [] };
    expect([at(100, 160, { containers: [...WIDE, inner], dragged: 'row' }), at(100, 160, { containers: [...WIDE, inner] })]).toEqual(['page<row (here)', 'c<end']);
  });

  it('should have no place beside the page, but one right below it', () => {
    expect([at(500, 100), at(200, 410), at(200, 500)]).toEqual(['none', 'page<end', 'none']);
  });

  it('should find an empty container that has no height', () => {
    const containers = [PAGE, { ...ROW, rect: rect(0, 120, 400, 0), items: [] }];
    expect(at(200, 124, { containers })).toBe('row<end');
    expect(placeAt(200, 124, { containers })?.line).toEqual(rect(0, 120, 400, 0));
  });

  it('should follow a grid that wraps', () => {
    const containers = [{ rect: rect(0, 0, 300, 220), items: ['1', '2', '3', '4', '5'].map((address, i) => ({ address, rect: rect((i % 2) * 150, Math.floor(i / 2) * 75, 140, 65) })) }];
    const input = { containers, dragged: '1' };
    expect([at(20, 100, input), at(200, 100, input), at(290, 100, input), at(20, 200, input), at(290, 20, input)]).toEqual(['page<3', 'page<4', 'page<5', 'page<end', 'page<3']);
  });

  it('should read a row from the right', () => {
    expect([at(380, 170, { containers: RTL }), at(20, 170, { containers: RTL })]).toEqual(['row<c', 'row<end']);
  });

  it('should tell two containers in one section apart', () => {
    expect([at(100, 130, { containers: TWO }), at(300, 110, { containers: TWO })]).toEqual(['row/left<end', 'row/right<end']);
  });
});

describe('dbxEditorPlacesInOrder()', () => {
  it('should go into each container and out again', () => {
    expect(dbxEditorPlacesInOrder(WIDE).map(textOf)).toEqual(['page<a', 'page<b', 'page<row', 'row<c', 'row<d', 'row<end', 'page<e', 'page<end']);
    expect(dbxEditorPlacesInOrder(TWO).map(textOf)).toEqual(['page<a', 'page<row', 'row/left<c', 'row/left<end', 'row/right<end', 'page<end']);
  });
});

describe('dbxEditorNextPlace()', () => {
  function next(address: string, direction: DbxEditorArrangeDirection, input?: { readonly isSameLevel?: boolean; readonly takes?: DbxEditorPlaceTakesFunction }): string {
    const place = dbxEditorNextPlace({ address, direction, isSameLevel: input?.isSameLevel, containers: WIDE, takes: input?.takes ?? TAKES_ALL });
    return place == null ? 'none' : textOf(place);
  }

  it('should go down through a container', () => {
    expect(['a', 'b', 'c', 'd', 'e'].map((x) => next(x, 1))).toEqual(['page<row', 'row<c', 'row<end', 'page<e', 'none']);
  });

  it('should go up through a container', () => {
    expect(['e', 'd', 'c', 'b', 'a'].map((x) => next(x, -1))).toEqual(['row<end', 'row<c', 'page<row', 'page<a', 'none']);
  });

  it('should stay on its level when asked to', () => {
    expect([next('b', 1, { isSameLevel: true }), next('e', -1, { isSameLevel: true }), next('d', 1, { isSameLevel: true })]).toEqual(['page<e', 'page<row', 'none']);
  });

  it('should take a container past what is inside of it', () => {
    expect([next('row', 1), next('row', -1)]).toEqual(['page<end', 'page<b']);
  });

  it('should step over a container that does not take it', () => {
    expect([next('b', 1, { takes: PAGE_ONLY }), next('e', -1, { takes: PAGE_ONLY })]).toEqual(['page<e', 'page<row']);
  });

  it('should have none for a section that is in no container', () => {
    expect(next('elsewhere', 1)).toBe('none');
  });
});

describe('dbxEditorLineOf()', () => {
  const RTL: readonly DbxEditorArrangeContainer[] = [PAGE, { ...ROW, isRtl: true, items: [ROW.items[1], ROW.items[0]] }];

  it.each<[string, readonly DbxEditorArrangeContainer[], DbxEditorPlace, DbxEditorArrangeRect | undefined]>([
    ['half way above what it goes before', WIDE, { before: 'b' }, rect(0, 55, 400, 0)],
    ['at the upper edge of the first', WIDE, { before: 'a' }, rect(0, 0, 400, 0)],
    ['below the last', WIDE, {}, rect(0, 280, 400, 0)],
    ['between two side by side', WIDE, { container: 'row', before: 'd' }, rect(200, 130, 0, 80)],
    ['after the last one side by side', WIDE, { container: 'row' }, rect(390, 130, 0, 80)],
    ['before the first one side by side', WIDE, { container: 'row', before: 'c' }, rect(10, 130, 0, 80)],
    ['before the first one from the right', RTL, { container: 'row', before: 'd' }, rect(390, 130, 0, 80)],
    ['after the last one from the right', RTL, { container: 'row' }, rect(10, 130, 0, 80)],
    ['between two that stack on a phone', NARROW, { container: 'row', before: 'd' }, rect(10, 170, 380, 0)],
    ['around a container with nothing in it', [PAGE, { ...ROW, items: [] }], { container: 'row' }, ROW.rect],
    ['at the end when what it goes before is not on the screen', WIDE, { before: 'hidden' }, rect(0, 280, 400, 0)],
    ['nowhere when the container is not on the screen', WIDE, { container: 'gone' }, undefined]
  ])('should put the line %s', (_name, containers, place, expected) => {
    expect(dbxEditorLineOf(containers, place)).toEqual(expected);
  });
});
