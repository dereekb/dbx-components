import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type OpenTestComponentInput, openTestPage, type TestEditorPage, type TestListPlace, testRectOf } from '../test/component';
import { testEditsForMove, type TestPage, testPageNodeOf } from '../test/page';
import { type DbxEditorAddress, type DbxEditorMove, dbxEditorRefused } from './editor';

// The page: a (0-50), b (60-110), row (120-220) with c and d, e (230-280). Beside it at 500 a list 90 high with a row of 30 for a, b, row and e, so one of them is out of sight.
describe('arranging with a list of the same sections', () => {
  const opened: TestEditorPage[] = [];
  const rects: Record<string, DOMRect> = {};
  /**
   * How far the page has scrolled. The list stays where it is.
   */
  let pageTop = 0;

  async function open(listIn: TestListPlace, input?: OpenTestComponentInput): Promise<TestEditorPage> {
    const x = await openTestPage('manual', { ...input, listIn });
    Object.defineProperties(x.one('.list'), { clientHeight: { value: 90 }, scrollHeight: { value: 120 } });
    opened.push(x);
    return x;
  }

  const row = (id: string) => `[data-row="${id}"]`;
  const list = (x: TestEditorPage) => Array.from(x.element.querySelectorAll<HTMLElement>('[data-row]'), (y) => y.dataset['row']).join(' ');
  const markOf = (x: TestEditorPage) => ['left', 'top'].map((y) => x.one('.dbx-editor-mark').style.getPropertyValue(y));
  const lineTop = (x: TestEditorPage) => x.element.querySelector<HTMLElement>('.dbx-editor-drop-line')?.style.top;

  function focused(): string {
    const { dataset, id } = document.activeElement as HTMLElement;
    return dataset['row'] == null ? `page ${id}` : `row ${dataset['row']}`;
  }

  async function hover(x: TestEditorPage, selector: string): Promise<void> {
    x.one(selector).dispatchEvent(new Event('pointerover', { bubbles: true }));
    await x.settle(5);
  }

  async function moveKey(x: TestEditorPage, key: string): Promise<void> {
    await x.key(key, { altKey: true }, document.activeElement as HTMLElement);
    await x.settle();
  }

  beforeEach(() => {
    pageTop = 0;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const own = Object.keys(rects).find((y) => this.matches(y));
      const rect = own == null ? testRectOf(this) : rects[own];
      return this.closest('.list') == null && own == null ? new DOMRect(rect.left, rect.top - pageTop, rect.width, rect.height) : rect;
    });
    // jsdom has neither
    Element.prototype.scrollIntoView = () => undefined;
    Element.prototype.scrollBy = function (this: Element, options?: ScrollToOptions | number) {
      this.scrollTop = Math.min(this.scrollHeight - this.clientHeight, Math.max(0, this.scrollTop + ((options as ScrollToOptions).top ?? 0)));
      this.dispatchEvent(new Event('scroll'));
    };
  });

  afterEach(() => {
    opened.splice(0).forEach((x) => x.fixture.destroy());
    Object.keys(rects).forEach((x) => delete rects[x]);
    vi.restoreAllMocks();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    delete (Element.prototype as Partial<Element>).scrollBy;
  });

  // MARK: Rows
  describe('by its row', () => {
    const press = (x: TestEditorPage, selector: string, init?: MouseEventInit) => x.one(selector).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, detail: 1, ...init }));
    const isDragged = (x: TestEditorPage) => x.element.querySelector('.dbx-editor-selectable-dragged') != null;

    it('should be dragged by a mouse anywhere on a row of the panel', async () => {
      const x = await open('panel');
      await hover(x, row('a'));
      await x.dragFrom(row('a'), [600, 58]);
      expect([x.selected, isDragged(x)]).toEqual([['a'], true]);

      await x.release(600, 58);
      expect(list(x)).toBe('b a row e');
    });

    it('should not take the click at the end of the drag for one', async () => {
      const x = await open('panel');
      await hover(x, row('a'));
      await x.dragFrom(row('a'), [600, 58]);
      await x.release(600, 58);

      const click = () => x.one(row('b')).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      click();
      expect(x.selected).toEqual(['a']);
      click();
      expect(x.selected).toEqual(['b']);
    });

    it('should leave a press alone that adds to the selection, or that is on a button in the row', async () => {
      const x = await open('panel');
      await hover(x, row('a'));
      press(x, row('a'), { shiftKey: true });
      await x.dragTo([20, 0], [600, 58]);
      expect(isDragged(x)).toBe(false);
      await x.release(600, 58);

      x.one(row('a')).append(document.createElement('button'));
      press(x, `${row('a')} button`);
      await x.dragTo([20, 0], [600, 58]);
      expect(isDragged(x)).toBe(false);
      await x.release(600, 58);
    });

    it('should not be dragged by its text on the page', async () => {
      const x = await open('page');
      await hover(x, '#a');
      press(x, '#a');
      await x.dragTo([20, 0], [200, 105]);
      expect(isDragged(x)).toBe(false);
      await x.release(200, 105);
    });
  });

  // MARK: Drawn twice
  describe.each<TestListPlace>(['page', 'panel'])('in the %s', (listIn) => {
    it('should have the grip on the one under the pointer', async () => {
      const x = await open(listIn);
      await hover(x, row('b'));
      expect(markOf(x)).toEqual(['500px', '30px']);
      await hover(x, '#b');
      expect(markOf(x)).toEqual(['0px', '60px']);
      await hover(x, row('b')); // the same thing, but another element
      expect(markOf(x)).toEqual(['500px', '30px']);
    });

    it('should have the grip on the one that was used last when nothing is under the pointer', async () => {
      const x = await open(listIn);
      x.one(row('b')).focus();
      x.session.setSelection(['b']);
      await x.settle();
      expect(markOf(x)).toEqual(['500px', '30px']);
      x.one('#a').dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await x.settle();
      expect(markOf(x)).toEqual(['0px', '60px']);
    });

    it('should keep the grip on the selected section around the pointer, also when the row was used last', async () => {
      const x = await open(listIn);
      x.one(row('row')).focus();
      x.session.setSelection(['row']);
      await hover(x, '#c');
      expect(markOf(x)).toEqual(['0px', '120px']);
    });

    it('should go on in the list after a drag there, and stay in it at its end', async () => {
      const x = await open(listIn);
      await hover(x, row('b'));
      await x.drag([600, 65]);
      await x.release(600, 65);
      expect([x.layout, list(x), focused()]).toEqual(['a b row(c d) e', 'a b row e', 'row b']); // where it is already

      (document.activeElement as HTMLElement).blur(); // a press on the grip does that
      await hover(x, row('a'));
      await x.drag([600, 55]);
      await x.release(600, 55);
      expect([x.layout, focused()]).toEqual(['b a row(c d) e', 'row a']);

      await moveKey(x, 'ArrowUp');
      expect([x.layout, focused()]).toEqual(['a b row(c d) e', 'row a']);

      x.one(row('e')).focus();
      await moveKey(x, 'ArrowDown'); // the last place, and not the first one of the other container
      expect([x.layout, focused()]).toEqual(['a b row(c d) e', 'row e']);
    });

    it('should go on on the page after a drag there', async () => {
      const x = await open(listIn);
      x.one(row('e')).focus();
      (document.activeElement as HTMLElement).blur();
      await hover(x, '#b');
      await x.drag([200, 275]);
      await x.release(200, 275);
      expect([x.layout, focused()]).toEqual(['a row(c d) e b', 'page b']);

      await moveKey(x, 'ArrowUp');
      expect([x.layout, focused()]).toEqual(['a row(c d) b e', 'page b']);
    });

    it('should give the focus to the row when its grip is clicked, and to the page when the section left the list', async () => {
      const x = await open(listIn);
      await hover(x, row('b'));
      await x.click('.dbx-editor-grip');
      expect(focused()).toBe('row b');

      (document.activeElement as HTMLElement).blur();
      await x.drag([210, 170]); // into the columns on the page
      await x.release(210, 170);
      expect([x.layout, list(x), focused()]).toEqual(['a row(c b d) e', 'a row e', 'page b']);
    });
  });

  // MARK: Addresses
  describe('when the address names the holder too', () => {
    const idOf = (address: DbxEditorAddress) => address.split('>').at(-1) as string;
    const input: OpenTestComponentInput = {
      hasNoPlaces: true,
      nodeOf: (page: TestPage, address) => {
        const id = idOf(address);
        const node = testPageNodeOf(page, id);
        const container = page.sections.find((x) => x.id === id)?.container;
        return node == null ? undefined : { ...node, address: container == null ? id : `${container}>${id}` };
      },
      editsForMove: (page: TestPage, { address, container, before }: DbxEditorMove) => testEditsForMove(page, { address: idOf(address), container: container == null ? undefined : idOf(container), before: before == null ? undefined : idOf(before) })
    };

    it('should go on with the new address after a drag and after a key', async () => {
      const x = await open('panel', input);
      await hover(x, '#e');
      await x.drag([210, 170]);
      await x.release(210, 170);
      expect([x.layout, x.selected, focused()]).toEqual(['a b row(c e d)', ['row>e'], 'page e']);

      await moveKey(x, 'ArrowDown');
      expect([x.layout, focused()]).toEqual(['a b row(c d e)', 'page e']);
      await moveKey(x, 'ArrowDown');
      expect([x.layout, x.selected, focused()]).toEqual(['a b row(c d) e', ['e'], 'page e']);
    });

    it('should count quick presses, each with the address the one before it left', async () => {
      const x = await open('panel', { ...input, applyMs: 20 });
      x.one('#b').focus();
      const press = () => x.one('#b').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
      press();
      press();
      await x.settle(200);
      expect([x.layout, focused()]).toEqual(['a row(c b d) e', 'page b']);
    });

    it('should go on with a drag when somebody else moves the section', async () => {
      const x = await open('panel', input);
      await hover(x, '#b');
      await x.drag([200, 275]);
      x.server.editByOther([{ op: 'section.move', section: 'b', container: 'row' }]);
      await x.settle();
      expect(x.one('#b').classList).toContain('dbx-editor-selectable-dragged');
      await x.release(200, 215); // below e, which went up
      expect([x.layout, focused()]).toEqual(['a row(c d) e b', 'page b']);
    });
  });

  // MARK: Scrolling
  describe('scrolling', () => {
    it('should scroll the list while the pointer is held near its edge, and take the section to what was out of sight', async () => {
      const x = await open('panel');
      await hover(x, row('a'));
      await x.drag([600, 45], [600, 86]);
      await x.settle(200);
      expect([x.one('.list').scrollTop, x.one('.dbx-editor-frame-panel').scrollTop]).toEqual([30, 0]);
      expect(lineTop(x)).toBe('90px'); // the end of the list

      await x.dragTo([600, 4]);
      await x.settle(200);
      expect(x.one('.list').scrollTop).toBe(0);

      await x.dragTo([600, 45], [600, 86]);
      await x.settle(200);
      await x.release(600, 86);
      expect([x.layout, focused()]).toEqual(['b row(c d) e a', 'row a']);
    });

    it.each([
      ['away from the edge', (x: TestEditorPage) => x.dragTo([600, 45])],
      ['after the drop', (x: TestEditorPage) => x.release(600, 86)],
      ['after Escape', (x: TestEditorPage) => x.key('Escape')]
    ])('should stand still %s', async (_name, end) => {
      const x = await open('panel');
      await hover(x, row('a'));
      await x.drag([600, 45], [600, 86]);
      await end(x);
      await x.settle(20);
      x.one('.list').scrollTop = 0;
      await x.settle(100);
      expect(x.one('.list').scrollTop).toBe(0);
      await x.key('Escape');
      await x.release(600, 86);
    });

    it('should keep the drop line in a list that stays while the page scrolls', async () => {
      const x = await open('panel');
      await hover(x, row('a'));
      await x.drag([600, 55]);
      expect(lineTop(x)).toBe('60px');
      pageTop = 25;
      window.dispatchEvent(new Event('scroll'));
      await x.settle();
      expect(lineTop(x)).toBe('85px'); // the layer went up with the page
      await x.key('Escape');
    });

    it('should hide the grip of a row that is scrolled away during its drag, and not end the drag', async () => {
      const x = await open('panel');
      await hover(x, row('a'));
      await x.drag([600, 45], [600, 86]);
      await x.settle(200);
      expect(x.one('.dbx-editor-mark').classList).toContain('dbx-editor-mark-hidden');
      expect(document.querySelectorAll('.cdk-drag-preview')).toHaveLength(1);
      await x.key('Escape');
    });

    it('should not scroll the panel to the tools when the drag begins in it', async () => {
      const x = await open('panel');
      const panel = x.one('.dbx-editor-frame-panel');
      rects['.dbx-editor-frame-canvas'] = new DOMRect(0, 0, 400, 280);
      rects['.dbx-editor-frame-panel'] = new DOMRect(500, 0, 200, 200);
      rects['.dbx-editor-tool-panel'] = new DOMRect(500, 400, 200, 100);
      await hover(x, row('b'));
      await x.drag([600, 45]);
      expect([x.selected, panel.scrollTop]).toEqual([['b'], 0]);
      await x.key('Escape');

      (document.activeElement as HTMLElement).blur();
      x.session.setSelection(['a']);
      await x.settle();
      expect(panel.scrollTop).toBe(400);
    });
  });

  // MARK: Refusals
  it('should say below the row why it was not moved, and not hold that on the page', async () => {
    const x = await open('panel', { editsForMove: () => dbxEditorRefused({ code: 'full', message: 'There is no room.' }) });
    await hover(x, row('a'));
    await x.drag([600, 55]);
    await x.release(600, 55);
    const refusal = x.one('.dbx-editor-refusal');
    expect(refusal.classList).toContain('dbx-editor-refusal-in-panel');
    expect([refusal.style.getPropertyValue('--dbx-editor-refusal-left-current'), refusal.style.top]).toEqual(['500px', '30px']);

    await hover(x, '#a');
    await x.drag([200, 105]);
    await x.release(200, 105);
    expect(x.one('.dbx-editor-refusal').classList).not.toContain('dbx-editor-refusal-in-panel');
  });
});
