import { describe, expect, it } from 'vitest';
import { type NgZone } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorArrangePoint, type DbxEditorArrangeRect } from './editor.arrange';
import { type DbxEditorCanvas } from './editor.canvas';
import { dbxEditorDragScroll, dbxEditorScrollSpeed } from './editor.scroll';

describe('dbxEditorScrollSpeed()', () => {
  const speedAt = (at: number, start = 100, end = 600) => Math.round(dbxEditorScrollSpeed({ at, start, end }));

  it('should grow with the square of how near the edge is', () => {
    expect([speedAt(600), speedAt(576), speedAt(552), speedAt(350)]).toEqual([900, 225, 0, 0]);
    expect([speedAt(100), speedAt(124), speedAt(148)]).toEqual([-900, -225, 0]);
  });

  it('should be the highest a little outside of it, and nothing further away', () => {
    expect([speedAt(648), speedAt(649), speedAt(52), speedAt(51)]).toEqual([900, 0, -900, 0]);
  });

  it('should be the highest anywhere on a bar that lies over the start, and a little above what scrolls', () => {
    const speedBelowBar = (at: number, outerStart: number) => Math.round(dbxEditorScrollSpeed({ at, start: 84, end: 600, outerStart }));
    expect([0, 20, 36, 84].map((x) => speedBelowBar(x, 0))).toEqual([-900, -900, -900, -900]);
    expect([speedBelowBar(108, 0), speedBelowBar(132, 0), speedBelowBar(600, 0)]).toEqual([-225, 0, 900]);
    expect([speedBelowBar(-48, 0), speedBelowBar(-49, 0)]).toEqual([-900, 0]);
    expect([speedBelowBar(30, 30), speedBelowBar(-18, 30)]).toEqual([-900, -900]); // with a line of the app above it
  });

  it('should go on up to the edge of the window over the bars of an app, and not over more than those', () => {
    const speedBelowTop = (at: number, outerStart: number) => Math.round(dbxEditorScrollSpeed({ at, start: outerStart + 45, end: 900, outerStart }));
    expect([54, 6, 5, 0, -48, -49].map((x) => speedBelowTop(x, 54))).toEqual([-900, -900, -900, -900, -900, 0]);
    expect([speedBelowTop(0, 128), speedBelowTop(0, 129), speedBelowTop(81, 129), speedBelowTop(80, 129)]).toEqual([-900, 0, -900, 0]);
  });

  it('should leave half of a small list calm', () => {
    expect([speedAt(75, 0, 80), speedAt(60, 0, 80), speedAt(40, 0, 80), speedAt(20, 0, 80), speedAt(5, 0, 80)]).toEqual([506, 0, 0, 0, -506]);
  });

  it('should be nothing when there is nothing to see', () => {
    expect([speedAt(100, 100, 100), speedAt(100, 120, 100)]).toEqual([0, 0]);
  });
});

describe('dbxEditorDragScroll()', () => {
  const page: DbxEditorArrangeRect = { left: 0, top: 0, right: 400, bottom: 600 };
  const pageBelowBar: DbxEditorArrangeRect = { ...page, top: 84 };

  class TestScroller {
    scrollTop = 0;
    scrollLeft = 0;
    top: number;
    readonly isScrollingX: boolean;
    readonly isScrollingY = true;
    readonly element = this as unknown as Element;

    constructor(
      readonly view: DbxEditorArrangeRect,
      readonly end: number,
      readonly box?: Maybe<() => DbxEditorArrangeRect>
    ) {
      this.top = view.top;
      this.isScrollingX = view === page;
    }

    scrollBy({ top, left, behavior }: ScrollToOptions): void {
      expect(behavior).toBe('instant');
      this.scrollTop = Math.min(this.end, Math.max(0, this.scrollTop + Math.trunc(top ?? 0)));
      this.scrollLeft = Math.min(this.end, Math.max(0, this.scrollLeft + Math.trunc(left ?? 0)));
    }
  }

  function make(...scrollers: readonly TestScroller[]) {
    let point: Maybe<DbxEditorArrangePoint>;
    let frame: Maybe<FrameRequestCallback>;
    let now = 0;
    const canvas = { scrollers: () => scrollers, containersBoxIn: (x: Element) => (x as unknown as TestScroller).box?.() } as unknown as DbxEditorCanvas;
    const window = {
      requestAnimationFrame: (x: FrameRequestCallback) => {
        frame = x;
        return 1;
      },
      cancelAnimationFrame: () => (frame = undefined)
    } as unknown as Window;
    const scroll = dbxEditorDragScroll({ canvas, window, zone: { runOutsideAngular: (x: () => unknown) => x() } as NgZone, pointOf: () => point });

    return {
      ...scroll,
      isRunning: () => frame != null,
      /**
       * Holds the pointer somewhere for some frames.
       */
      hold: ([x, y]: readonly [number, number], frames = 11, ms = 10) => {
        point = { x, y };

        for (let i = 0; i < frames; i += 1) {
          frame?.((now += ms));
        }
      }
    };
  }

  it('should go on while the pointer is held still, by time and not by frames', () => {
    const one = new TestScroller(page, 5000);
    const other = new TestScroller(page, 5000);
    const often = make(one);
    const seldom = make(other);
    often.start({ x: 200, y: 300 });
    seldom.start({ x: 200, y: 300 });
    often.hold([200, 300], 1);
    seldom.hold([200, 300], 1);
    often.hold([200, 600], 100, 10);
    seldom.hold([200, 600], 20, 50);
    expect([one.scrollTop, other.scrollTop]).toEqual([900, 900]);
  });

  it('should keep what is less than a pixel for the next frame', () => {
    const list = new TestScroller(page, 5000);
    const x = make(list);
    x.start({ x: 200, y: 300 });
    x.hold([200, 300], 1);
    x.hold([200, 560], 100, 10); // 8 deep of 48 is 25 in a second, so a quarter of a pixel each time
    expect(list.scrollTop).toBe(25);
  });

  it('should not jump after a long pause', () => {
    const list = new TestScroller(page, 5000);
    const x = make(list);
    x.start({ x: 200, y: 300 });
    x.hold([200, 300], 1);
    x.hold([200, 600], 1, 3000);
    expect(list.scrollTop).toBe(90);
  });

  it('should scroll the inner one first, and the outer one once that is at its end', () => {
    const list = new TestScroller({ left: 100, top: 400, right: 300, bottom: 600 }, 50);
    const outer = new TestScroller(page, 5000);
    const x = make(list, outer);
    x.start({ x: 200, y: 500 });
    x.hold([200, 500], 1);
    x.hold([200, 600], 5);
    expect([list.scrollTop, outer.scrollTop]).toEqual([45, 0]);
    x.hold([200, 600], 10);
    expect(list.scrollTop).toBe(50);
    expect(outer.scrollTop).toBeGreaterThan(50);

    x.hold([50, 600], 10); // beside the list it is the outer one alone
    x.hold([200, 420], 10); // back up in the list
    expect(list.scrollTop).toBeLessThan(50);
  });

  it('should scroll both ways at once', () => {
    const both = new TestScroller(page, 5000);
    const x = make(both);
    x.start({ x: 200, y: 300 });
    x.hold([200, 300], 1);
    x.hold([400, 600], 10);
    expect([both.scrollLeft, both.scrollTop]).toEqual([90, 90]);
  });

  it('should stop when the last place is in sight', () => {
    const outer: TestScroller = new TestScroller(page, 5000, () => ({ left: 0, top: 100 - outer.scrollTop, right: 400, bottom: 700.5 - outer.scrollTop }));
    const x = make(outer);
    x.start({ x: 200, y: 300 });
    x.hold([200, 300], 1);
    x.hold([200, 600], 100);
    expect(outer.scrollTop).toBe(101); // what is below it stays where it is
    x.hold([200, 0], 100);
    expect(outer.scrollTop).toBe(100);
  });

  it('should go on up to the first place while the pointer is held on the bar, up to the edge', () => {
    const outer: TestScroller = new TestScroller(pageBelowBar, 5000, () => ({ left: 0, top: 184 - outer.scrollTop, right: 400, bottom: 9000 }));
    outer.top = 0;
    outer.scrollTop = 1000;
    const x = make(outer);
    x.start({ x: 200, y: 300 });
    x.hold([200, 300], 1);
    x.hold([200, 0], 10);
    expect(outer.scrollTop).toBe(910); // at full speed
    x.hold([200, 0], 200);
    expect(outer.scrollTop).toBe(100); // the first place is right below the bar
  });

  it('should not scroll at the edge where the drag began, until the pointer goes further or comes back', () => {
    const list = new TestScroller(page, 5000);
    list.scrollTop = 1000;
    const x = make(list);
    x.start({ x: 200, y: 20 });
    x.hold([200, 20]);
    x.hold([200, 30]);
    expect(list.scrollTop).toBe(1000);
    x.hold([200, 10], 1);
    expect(list.scrollTop).toBeLessThan(1000);

    list.scrollTop = 1000;
    x.hold([200, 300], 1);
    x.hold([200, 30]);
    expect(list.scrollTop).toBeLessThan(1000);
  });

  it('should run from the start to the stop', () => {
    const list = new TestScroller(page, 5000);
    const x = make(list);
    expect(x.isRunning()).toBe(false);
    x.start({ x: 200, y: 300 });
    x.start({ x: 200, y: 600 }); // it runs already
    x.hold([200, 300], 1);
    x.hold([200, 600], 5);
    expect([x.isRunning(), list.scrollTop]).toEqual([true, 45]);

    x.stop();
    x.hold([200, 600], 5);
    expect([x.isRunning(), list.scrollTop]).toEqual([false, 45]);
  });
});
