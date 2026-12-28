import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DbxEditorCanvas } from './editor.canvas';

const NO_END = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };

// each element says in `data-box` where it is: left, top, width and height. jsdom knows no short form of `overflow-x` and `overflow-y`
describe('DbxEditorCanvas', () => {
  let canvas: DbxEditorCanvas;

  function draw(html: string): void {
    document.body.innerHTML = html;

    document.querySelectorAll<HTMLElement>('[data-container]').forEach((element) => {
      const { container, pointerOnly } = element.dataset;
      canvas.registerContainer({ element, addressSignal: signal(container), isPointerOnlySignal: signal(pointerOnly != null) });
    });
    document.querySelectorAll<HTMLElement>('[data-section]').forEach((element) => {
      canvas.register({ element, addressSignal: signal(element.dataset['section']) });
      canvas.registerSection(element);
    });
  }

  function one(id: string): HTMLElement {
    return document.getElementById(id) as HTMLElement;
  }

  beforeEach(() => {
    canvas = TestBed.configureTestingModule({ providers: [DbxEditorCanvas] }).inject(DbxEditorCanvas);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const [left, top, width, height] = (this.getAttribute('data-box') ?? '0 0 0 0').split(' ').map(Number);
      return new DOMRect(left, top, width, height);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    document.body.removeAttribute('style');
    document.documentElement.removeAttribute('style');
  });

  describe('a thing that is drawn twice', () => {
    beforeEach(() =>
      draw(`
        <main id="page" data-container=""><p id="a" data-section="a"></p><p id="b" data-section="b"><i id="in-b"></i></p></main>
        <div id="panel" tabindex="-1">
          <ul data-container=""><li id="row-a" data-section="a" tabindex="0"></li><li id="row-b" data-section="b" tabindex="0"></li></ul>
        </div>`)
    );

    const sectionOf = (address: string, near?: string) => canvas.sectionOf(address, near == null ? undefined : one(near))?.element.id;

    it('should be the first one, and then the nearest to what was used last', () => {
      expect([sectionOf('a'), sectionOf('b')]).toEqual(['a', 'b']);
      canvas.setUsed(one('row-a'));
      expect([sectionOf('a'), sectionOf('b')]).toEqual(['row-a', 'row-b']);
      canvas.setUsed(one('in-b'));
      expect([sectionOf('a'), sectionOf('b')]).toEqual(['a', 'b']);
      expect(sectionOf('a', 'row-b')).toBe('row-a');
    });

    it('should still know where that was when its element is gone', () => {
      canvas.setUsed(one('row-a'));
      one('row-a').remove();
      expect(sectionOf('b')).toBe('row-b');
    });

    it('should have the focus there, while a proposal goes to the first one', () => {
      canvas.setUsed(one('row-b'));
      canvas.focusOn('a');
      expect([document.activeElement?.id, canvas.elementOf('a')?.id]).toEqual(['row-a', 'a']);
    });

    it('should be under the pointer where the element is, and by the same rule without one', () => {
      canvas.setHovered('b', one('row-b'));
      expect(canvas.hoveredSection()?.element.id).toBe('row-b');
      canvas.setHovered('b');
      expect(canvas.hoveredSection()?.element.id).toBe('b');
      canvas.setHovered(undefined, one('row-b'));
      expect(canvas.hoveredSection()).toBeUndefined();
    });

    it('should tell how far each container is, for the keys', () => {
      expect(canvas.layout().map((x) => x.distance)).toEqual([0, 0]);
      canvas.setUsed(one('row-a'));
      expect(canvas.layout().map((x) => x.distance)).toEqual([3, 1]);
    });
  });

  describe('scrollers()', () => {
    const size = (id: string, shown: number, whole: number) => {
      Object.defineProperties(id === '' ? document.documentElement : one(id), { clientHeight: { value: shown, configurable: true }, scrollHeight: { value: whole, configurable: true } });
    };

    afterEach(() => {
      ['clientHeight', 'scrollHeight'].forEach((x) => delete (document.documentElement as unknown as Record<string, unknown>)[x]);
      delete (document as unknown as Record<string, unknown>)['scrollingElement'];
    });

    beforeEach(() => {
      Object.defineProperty(document, 'scrollingElement', { value: document.documentElement, configurable: true }); // jsdom has none
      draw(`
        <div id="app" style="overflow-x: hidden; overflow-y: auto" data-box="0 50 1000 600">
          <section data-box="0 -400 1000 1400">
            <header id="bar" data-box="0 50 1000 40"></header>
            <main id="page" data-container="" data-box="0 -300 600 1200"></main>
            <aside id="clip" style="overflow-x: hidden; overflow-y: hidden" data-box="600 90 400 500">
              <ul id="list" data-container="" style="overflow-x: hidden; overflow-y: auto" data-box="600 90 400 200">
                <li data-container="row" data-section="row" data-box="600 2000 400 30"></li>
              </ul>
            </aside>
          </section>
        </div>`);
      size('app', 600, 1400);
      size('clip', 500, 900);
      size('list', 200, 2500);
    });

    const scrollers = () => canvas.scrollers().map(({ element, view, isScrollingX, isScrollingY }) => [element.id, [view.left, view.top, view.right, view.bottom], isScrollingX, isScrollingY]);

    it('should be what somebody can scroll, the innermost first, with what can be seen of it', () => {
      expect(scrollers()).toEqual([
        ['list', [600, 90, 1000, 290], false, true],
        ['app', [0, 50, 1000, 650], false, true]
      ]);
    });

    it('should begin below the bar once the page scrolls under that', () => {
      canvas.setBarElement(one('bar'));
      expect([canvas.barEdge(), scrollers().at(-1)?.[1]]).toEqual([90, [0, 90, 1000, 650]]);
      expect(canvas.scrollers().map((x) => x.top)).toEqual([90, 50]); // its own edge, which the bar covers

      one('bar').dataset['box'] = '0 -400 1000 40'; // at its own place, so it covers nothing
      expect([canvas.barEdge(), scrollers().at(-1)?.[1]]).toEqual([undefined, [0, 50, 1000, 650]]);
    });

    it('should have the window last, unless that is told not to scroll', () => {
      size('', window.innerHeight, 3000);
      expect(scrollers().at(-1)).toEqual(['', [0, 0, window.innerWidth, window.innerHeight], false, true]);
      document.body.style.overflowY = 'hidden'; // it counts for the window
      expect(scrollers().map((x) => x[0])).toEqual(['list', 'app']);
    });

    it('should know the box around every place in it, without what a list has scrolled away', () => {
      expect(canvas.containersBoxIn(one('app'))).toEqual({ left: 0, top: -300, right: 1000, bottom: 900 });
      expect(canvas.containersBoxIn(one('list'))).toBeUndefined(); // it is a container, so all of it counts
      expect(canvas.containersBoxIn(one('bar'))).toBeUndefined();
    });
  });

  describe('viewAround()', () => {
    it('should count everything around that scrolls or clips, each way for itself', () => {
      draw(`
        <div style="overflow-y: auto" data-box="0 100 400 300">
          <div data-box="0 0 400 900">
            <div id="list" style="overflow-x: hidden" data-box="50 0 200 900"><p id="row"></p></div>
          </div>
        </div>`);
      expect(canvas.viewAround(one('row'))).toEqual({ left: 50, top: 100, right: 250, bottom: 400 });
      expect(canvas.viewAround(one('list'))).toEqual({ ...NO_END, top: 100, bottom: 400 }); // it does not cut itself
    });

    it('should stop at what holds another element too', () => {
      draw(`
        <div style="overflow-x: hidden; overflow-y: hidden" data-box="0 100 400 300">
          <div style="overflow-x: hidden; overflow-y: hidden" data-box="0 150 400 100"><p id="row"></p></div>
          <div id="layer"></div>
        </div>`);
      expect(canvas.viewAround(one('row'), one('layer'))).toEqual({ left: 0, top: 150, right: 400, bottom: 250 });
      expect(canvas.viewAround(one('layer'), one('layer'))).toEqual(NO_END);
    });

    it('should leave out what scrolls in the window', () => {
      draw('<p id="row"></p>');
      document.body.style.overflowX = 'auto';
      document.body.style.overflowY = 'auto';
      document.body.dataset['box'] = '0 0 400 200';
      expect(canvas.viewAround(one('row'))).toEqual(NO_END);

      document.documentElement.style.overflowY = 'hidden'; // now the body scrolls by itself
      expect(canvas.viewAround(one('row'))).toEqual({ left: 0, top: 0, right: 400, bottom: 200 });
    });
  });

  describe('layout()', () => {
    it('should say what can be seen in a container, and whether only the pointer reaches it', () => {
      draw(`
        <main data-container="" data-box="0 0 400 900"><p data-section="a" data-box="0 0 400 50"></p></main>
        <ul data-container="" style="overflow-y: auto" data-box="500 0 200 100">
          <li data-section="a" data-box="500 0 200 60"></li>
          <li data-section="row" data-container="row" data-pointer-only data-box="500 60 200 60"></li>
        </ul>`);
      const view = { ...NO_END, top: 0, bottom: 100 };
      expect(canvas.layout().map((x) => [x.address, x.view, x.isPointerOnly, x.items.map((y) => y.address)])).toEqual([
        [undefined, NO_END, false, ['a']],
        [undefined, view, false, ['a', 'row']],
        ['row', view, true, []]
      ]);
    });

    it('should not hide an empty container that clips and has no height', () => {
      draw('<div data-container="row" style="overflow-x: hidden; overflow-y: hidden" data-box="0 120 400 0"></div>');
      expect(canvas.layout()[0].view).toEqual(NO_END);
    });
  });
});
