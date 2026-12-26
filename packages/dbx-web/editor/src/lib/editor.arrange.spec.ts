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

interface TestContainerInput extends Partial<Omit<DbxEditorArrangeContainer, 'items' | 'rect'>> {
  readonly width?: number;
  readonly height: number;
  /**
   * The left, top, width and height of each section.
   */
  readonly items: Readonly<Record<string, readonly [number, number, number, number]>>;
}

function containerOf({ width, height, items, ...more }: TestContainerInput): DbxEditorArrangeContainer {
  return { rect: rect(0, 0, width ?? 400, height), items: Object.entries(items).map(([address, x]) => ({ address, rect: rect(...x) })), ...more };
}

function asRtl(container: DbxEditorArrangeContainer): DbxEditorArrangeContainer {
  const { right } = container.rect;
  return { ...container, isRtl: true, items: container.items.map((x) => ({ ...x, rect: { ...x.rect, left: right - x.rect.right, right: right - x.rect.left } })) };
}

/**
 * How much of a section leads to each place.
 *
 * @param container - What holds it.
 * @param address - The section.
 * @returns The percent by what comes right after the place.
 */
function sharesOf(container: DbxEditorArrangeContainer, address: string): Readonly<Record<string, number>> {
  const { left, top, right, bottom } = container.items.find((x) => x.address === address)?.rect ?? container.rect;
  const counts: Record<string, number> = {};
  let all = 0;

  for (let x = left + 0.5; x < right; x += 5) {
    for (let y = top + 0.5; y < bottom; y += 5) {
      const before = dbxEditorDropPlaceAt({ address: 'new', point: { x, y }, containers: [container], takes: TAKES_ALL })?.before ?? 'end';
      counts[before] = (counts[before] ?? 0) + 1;
      all += 1;
    }
  }

  return Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, Math.round((value / all) * 100)]));
}

const TALL_FIRST = containerOf({ height: 330, items: { tall: [0, 0, 195, 330], b: [205, 0, 195, 100], c: [205, 115, 195, 100], d: [205, 230, 195, 100] } });
const TALL_LAST = containerOf({ height: 330, items: { b: [0, 0, 195, 100], c: [0, 115, 195, 100], d: [0, 230, 195, 100], tall: [205, 0, 195, 330] } });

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
  });

  it('should say which place it was when nothing takes the section', () => {
    expect(placeAt(40, 140, { takes: () => false })).toMatchObject({ container: 'row', before: 'c', isRefused: true });
    expect(placeAt(40, 140, { takes: PAGE_ONLY })?.isRefused).toBe(false);
    expect(at(900, 140, { takes: () => false })).toBe('none');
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

  it('should ask the container that the pointer is in before one that is only near', () => {
    const footer: DbxEditorArrangeContainer = { address: 'footer', rect: rect(0, 410, 400, 60), items: [{ address: 'f', rect: rect(0, 410, 400, 60) }] };
    expect([at(200, 415, { containers: [PAGE, footer] }), at(200, 402, { containers: [PAGE, footer] })]).toEqual(['footer<f', 'page<end']);
  });

  it('should leave the rim of an empty container to what is around it', () => {
    const containers = [PAGE, { ...ROW, items: [] }];
    expect([at(200, 124, { containers }), at(200, 170, { containers }), at(200, 216, { containers })]).toEqual(['page<row', 'row<end', 'page<e']);
  });

  it('should not find what is scrolled out of its list', () => {
    const view = rect(0, 0, 200, 200);
    const items = Array.from({ length: 10 }, (_, i) => ({ address: `r${i}`, rect: rect(0, i * 50, 200, 50) }));
    const containers: readonly DbxEditorArrangeContainer[] = [
      { rect: rect(0, 0, 200, 500), view, items },
      { address: 'r5', within: 'r5', rect: rect(0, 250, 200, 50), view, items: [] }
    ];
    expect([at(100, 275, { containers }), at(100, 210, { containers }), at(100, 190, { containers })]).toEqual(['none', 'page<r4', 'page<r4']);
  });

  // MARK: Layouts
  describe('with a tall section beside a stack', () => {
    it.each<[string, (container: DbxEditorArrangeContainer) => DbxEditorArrangeContainer]>([
      ['left', (x) => x],
      ['right', asRtl]
    ])('should give each place half of a section, read from the %s', (_name, turn) => {
      const first = turn(TALL_FIRST);
      const last = turn(TALL_LAST);
      const half = expect.closeTo(50, -1); // the sizes do not divide evenly
      expect(['tall', 'b', 'c', 'd'].map((x) => sharesOf(first, x))).toEqual([
        { tall: half, b: half },
        { b: 50, c: 50 },
        { c: 50, d: 50 },
        { d: 50, end: 50 }
      ]);
      expect(['tall', 'd'].map((x) => sharesOf(last, x))).toEqual([
        { tall: half, end: half },
        { d: 50, tall: 50 }
      ]);
    });

    it('should draw a line down beside the tall one, and one across in the stack', () => {
      const containers = [TALL_FIRST];
      expect([placeAt(150, 300, { containers })?.line, placeAt(300, 60, { containers })?.line, placeAt(300, 320, { containers })?.line]).toEqual([rect(200, 0, 0, 330), rect(205, 107.5, 195, 0), rect(205, 330, 195, 0)]);
    });

    it('should still do so between sections as wide as the page', () => {
      const containers = [containerOf({ height: 460, items: { top: [0, 0, 400, 50], tall: [0, 60, 195, 330], b: [205, 60, 195, 160], c: [205, 230, 195, 160], last: [0, 400, 400, 50] } })];
      expect([at(20, 200, { containers }), at(180, 380, { containers }), at(300, 380, { containers }), at(300, 40, { containers }), at(300, 410, { containers })]).toEqual(['page<tall', 'page<b', 'page<last', 'page<tall', 'page<last']);
    });
  });

  it('should follow columns that are read downwards', () => {
    const containers = [containerOf({ height: 320, items: { a: [0, 0, 195, 100], b: [0, 110, 195, 100], c: [0, 220, 195, 100], d: [205, 0, 195, 150], e: [205, 160, 195, 150] } })];
    const input = { containers, dragged: 'new' };
    expect([at(100, 10, input), at(100, 90, input), at(100, 310, input), at(300, 10, input), at(300, 140, input), at(300, 300, input)]).toEqual(['page<a', 'page<b', 'page<d', 'page<d', 'page<e', 'page<end']);
  });

  it('should take the smaller one of two that lie on each other', () => {
    const containers = [containerOf({ height: 500, items: { large: [0, 0, 400, 300], small: [280, 20, 100, 100], next: [0, 310, 400, 100] } })];
    expect([at(290, 30, { containers }), at(370, 110, { containers }), at(20, 20, { containers }), at(200, 290, { containers }), at(200, 400, { containers })]).toEqual(['page<small', 'page<next', 'page<large', 'page<small', 'page<end']);
  });

  it('should reach every place where nothing can be split', () => {
    const container = containerOf({ height: 300, items: { a: [0, 0, 100, 140], tall: [110, 0, 180, 300], b: [300, 0, 100, 140], c: [0, 160, 100, 140], d: [300, 160, 100, 140] } });
    const places = container.items.flatMap((x) => Object.keys(sharesOf(container, x.address)));
    expect(Array.from(new Set(places)).sort((a, b) => a.localeCompare(b))).toEqual(['a', 'b', 'c', 'd', 'end', 'tall']);
    expect(Math.min(...Object.values(sharesOf(container, 'tall')))).toBeGreaterThanOrEqual(45);
  });

  it('should bear sections that lie on each other a little, and one that has no height', () => {
    const containers = [containerOf({ height: 160, items: { a: [0, 0, 400, 52], none: [0, 50, 400, 0], b: [0, 50, 400, 52], c: [0, 100, 400, 52] } })];
    const input = { containers, dragged: 'new' };
    expect([at(300, 5, input), at(300, 60, input), at(20, 95, input), at(20, 145, input)]).toEqual(['page<a', 'page<b', 'page<c', 'page<end']);
  });
});

describe('dbxEditorPlacesInOrder()', () => {
  it('should go into each container and out again', () => {
    expect(dbxEditorPlacesInOrder(WIDE).map(textOf)).toEqual(['page<a', 'page<b', 'page<row', 'row<c', 'row<d', 'row<end', 'page<e', 'page<end']);
    expect(dbxEditorPlacesInOrder(TWO).map(textOf)).toEqual(['page<a', 'page<row', 'row/left<c', 'row/left<end', 'row/right<end', 'page<end']);
  });
});

describe('dbxEditorNextPlace()', () => {
  interface Next {
    readonly isSameLevel?: boolean;
    readonly containers?: readonly DbxEditorArrangeContainer[];
    readonly takes?: DbxEditorPlaceTakesFunction;
  }

  function next(address: string, direction: DbxEditorArrangeDirection, input?: Next): string {
    const place = dbxEditorNextPlace({ address, direction, isSameLevel: input?.isSameLevel, containers: input?.containers ?? WIDE, takes: input?.takes ?? TAKES_ALL });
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

  it('should pass a container that takes by pointer only, and still move what is in it', () => {
    const containers = [PAGE, { ...ROW, isPointerOnly: true }];
    expect([next('b', 1, { containers }), next('e', -1, { containers }), next('c', 1, { containers }), next('c', -1, { containers })]).toEqual(['page<e', 'page<row', 'row<end', 'page<row']);
  });

  describe('with the page and a list that has the same sections', () => {
    function listAt(distance?: number): readonly DbxEditorArrangeContainer[] {
      return [
        { ...containerOf({ height: 200, items: { a: [500, 0, 100, 20], b: [500, 30, 100, 20], row: [500, 60, 100, 20], e: [500, 90, 100, 20] } }), distance },
        { address: 'row', within: 'row', isPointerOnly: true, distance, rect: rect(500, 60, 100, 20), items: [] }
      ];
    }

    function pageAt(distance?: number): readonly DbxEditorArrangeContainer[] {
      return WIDE.map((x) => ({ ...x, distance }));
    }

    it('should not go round', () => {
      const orders = [
        [...pageAt(4), ...listAt(1)],
        [...listAt(1), ...pageAt(4)],
        [...pageAt(), ...listAt()]
      ];
      expect(orders.map((containers) => [next('e', 1, { containers }), next('a', -1, { containers }), next('a', 1, { containers })])).toEqual(orders.map(() => ['none', 'none', 'page<row']));
    });

    it('should follow the one that was used last', () => {
      expect(next('b', 1, { containers: [...pageAt(4), ...listAt(1)] })).toBe('page<e'); // past the row, which takes by pointer only there
      expect(next('b', 1, { containers: [...pageAt(1), ...listAt(4)] })).toBe('row<c');
    });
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
    ['down beside a tall one', [TALL_FIRST], { before: 'tall' }, rect(0, 0, 0, 330)],
    ['across in the stack beside a tall one', [TALL_FIRST], { before: 'c' }, rect(205, 107.5, 195, 0)],
    ['down after a tall one that is the last', [TALL_LAST], {}, rect(400, 0, 0, 330)],
    ['at the end when what it goes before is not on the screen', WIDE, { before: 'hidden' }, rect(0, 280, 400, 0)],
    ['nowhere when the container is not on the screen', WIDE, { container: 'gone' }, undefined]
  ])('should put the line %s', (_name, containers, place, expected) => {
    expect(dbxEditorLineOf(containers, place)).toEqual(expected);
  });
});
