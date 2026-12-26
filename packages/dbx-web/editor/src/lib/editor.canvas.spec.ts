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
