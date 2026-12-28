import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';
import { type Maybe } from '@dereekb/util';
import { expectNoA11yViolations } from '@dereekb/vitest';
import { type OpenTestComponentInput, openTestPage, type TestEditorPage, testRectOf } from '../test/component';
import { addTestText, setTestText, TEST_PAGE, type TestEdit, testEditsForMove, type TestPage, testPageNodeOf } from '../test/page';
import { TestServer } from '../test/server';
import { type DbxEditorAddress, type DbxEditorChange, type DbxEditorMove, dbxEditorRefused } from './editor';

// The page: a (0-50), b (60-110), row (120-220) with c (10-190) and d (200-380) side by side, e (230-280). The place to drop something on the shelf: 500 to 700, -60 to -10.
describe('the shelf', () => {
  const opened: TestEditorPage[] = [];
  const ON_SHELF = [600, -30] as const;

  async function open(input?: OpenTestComponentInput): Promise<TestEditorPage> {
    const x = await openTestPage('manual', input);
    opened.push(x);
    return x;
  }

  function changesOf(x: TestEditorPage): DbxEditorChange<TestEdit>[] {
    const changes: DbxEditorChange<TestEdit>[] = [];
    x.session.changes$.subscribe((change) => changes.push(change as DbxEditorChange<TestEdit>));
    return changes;
  }

  const held = (x: TestEditorPage) => Array.from(x.element.querySelectorAll('.dbx-editor-shelf-item .dbx-editor-grip-label'), (y) => y.textContent);
  const dimmed = (x: TestEditorPage) => Array.from(x.element.querySelectorAll('.dbx-editor-selectable-held'), (y) => y.id);
  const refusal = (x: TestEditorPage) => x.text('[role=alert] .dbx-editor-refusal').replace(/^error/, ''); // without the name of its icon
  const SHELF_GRIP = '.dbx-editor-shelf-item .dbx-editor-grip';

  async function hover(x: TestEditorPage, selector: string): Promise<void> {
    x.one(selector).dispatchEvent(new Event('pointerover', { bubbles: true }));
    await x.settle(5);
  }

  /**
   * Presses Cmd with a key where the focus is, or on an element that gets it first.
   *
   * @param x - The page.
   * @param key - The key.
   * @param selector - The element. None = what has the focus.
   * @returns The key press.
   */
  async function command(x: TestEditorPage, key: string, selector?: Maybe<string>): Promise<KeyboardEvent> {
    if (selector != null) {
      x.one(selector).focus();
    }

    const event = await x.key(key, { metaKey: true }, document.activeElement ?? document.body);
    await x.settle();
    return event;
  }

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return testRectOf(this);
    });
    // jsdom has none
    Element.prototype.scrollIntoView = () => undefined;
  });

  afterEach(() => {
    opened.splice(0).forEach((x) => x.fixture.destroy());
    document.getSelection()?.removeAllRanges();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  // MARK: Pointer
  describe('by pointer', () => {
    it('should hold a section that is dropped on it, and change nothing', async () => {
      const x = await open();
      const changes = changesOf(x);
      expect(x.element.querySelector('.dbx-editor-shelf-zone, .dbx-editor-shelf-row')).toBeNull();

      await hover(x, '#a');
      await x.drag([200, 105]);
      expect(x.one('.dbx-editor-shelf-zone').classList).not.toContain('dbx-editor-shelf-zone-over');
      await x.dragTo(ON_SHELF);
      expect(x.one('.dbx-editor-shelf-zone').classList).toContain('dbx-editor-shelf-zone-over');
      expect(x.element.querySelector('.dbx-editor-drop-line')).toBeNull();

      await x.release(...ON_SHELF);
      expect([held(x), dimmed(x), x.layout, changes]).toEqual([['heading a'], ['a'], 'a b row(c d) e', []]);
      expect([x.session.hasUnsavedSignal(), refusal(x)]).toEqual([false, '']);
      expect(x.element.querySelector('.dbx-editor-shelf-zone')).toBeNull();
    });

    it('should put one down with a drag from there, as one change and one step of Undo', async () => {
      const x = await open();
      const changes = changesOf(x);
      await command(x, 'x', '#a');
      x.session.setSelection(['e']);
      await x.settle();

      await x.dragFrom(SHELF_GRIP, [200, 225]);
      expect(x.selected).toEqual(['e']); // an app may show the page of what is selected
      expect(x.one('.dbx-editor-shelf-row').classList).toContain('dbx-editor-shelf-row-hidden');
      expect(document.querySelector('.cdk-drag-preview')?.textContent?.trim()).toBe('heading a');

      await x.release(200, 225);
      expect([x.layout, x.selected, held(x), dimmed(x)]).toEqual(['b row(c d) a e', ['a'], [], []]);
      expect(changes).toEqual([expect.objectContaining({ type: 'edit', edits: [{ op: 'section.move', section: 'a', container: undefined, before: 'e' }] })]);
      expect(document.querySelectorAll('.cdk-drag-preview, .cdk-drag-placeholder')).toHaveLength(0);

      await x.session.undo();
      await x.settle();
      expect([x.layout, held(x), x.session.statusSignal().undo]).toEqual(['a b row(c d) e', [], undefined]);
    });

    it.each<[string, readonly [number, number]]>([
      ['beside every place', [900, 500]],
      ['on the shelf', ON_SHELF]
    ])('should keep one that is let go %s', async (_, point) => {
      const x = await open();
      await command(x, 'x', '#a');
      await x.dragFrom(SHELF_GRIP, [200, 105], point);
      await x.release(...point);
      expect([x.layout, held(x), refusal(x)]).toEqual(['a b row(c d) e', ['heading a'], '']);
    });

    it('should keep one whose drag ends with Escape, and be ready for the next', async () => {
      const x = await open();
      await command(x, 'x', '#a');
      await x.dragFrom(SHELF_GRIP, [200, 105]);
      await x.key('Escape');
      await x.settle();
      expect([x.layout, held(x), x.element.querySelector('.dbx-editor-drop-line')]).toEqual(['a b row(c d) e', ['heading a'], null]);
      expect(document.querySelectorAll('.cdk-drag-preview, .cdk-drag-placeholder')).toHaveLength(0);

      await x.release(200, 105);
      expect(x.layout).toBe('a b row(c d) e');
      await x.dragFrom(SHELF_GRIP, [200, 105]);
      await x.release(200, 105);
      expect([x.layout, held(x)]).toEqual(['b a row(c d) e', []]);
    });

    it('should keep one that is refused, and say why where it was dropped', async () => {
      const x = await open({ editsForMove: (page: TestPage, move: DbxEditorMove) => (move.before === 'row' ? dbxEditorRefused({ code: 'NO', message: 'Not in front of the columns.' }) : testEditsForMove(page, move)) });
      await command(x, 'x', '#e');
      await x.dragFrom(SHELF_GRIP, [200, 105]);
      await x.release(200, 105);
      expect([x.layout, held(x), refusal(x)]).toEqual(['a b row(c d) e', ['text e'], 'Not in front of the columns.']);
      expect(x.one('.dbx-editor-refusal').style.top).toBe('115px'); // and not at the section, which may be anywhere
    });

    it('should take one off that is put where it is already', async () => {
      const x = await open();
      const changes = changesOf(x);
      await command(x, 'x', '#a');
      await x.dragFrom(SHELF_GRIP, [200, 10]);
      await x.release(200, 10);
      expect([x.layout, held(x), x.selected, changes, refusal(x)]).toEqual(['a b row(c d) e', [], ['a'], [], '']);
    });

    it('should stand still while the pointer is on it, although a list has its edge there', async () => {
      const scrollBy = vi.fn();
      Element.prototype.scrollBy = scrollBy;

      try {
        const x = await open({ listIn: 'page' });
        Object.defineProperties(x.one('.list'), { clientHeight: { value: 90 }, scrollHeight: { value: 120 }, scrollTop: { value: 20 } });
        await hover(x, '#a');
        await x.drag([600, 45], [600, -9]);
        await x.settle(100);
        expect(scrollBy).toHaveBeenCalled(); // right below it

        await x.dragTo([600, -11]);
        scrollBy.mockClear();
        await x.settle(100);
        expect(scrollBy).not.toHaveBeenCalled();
        await x.release(600, -11);
        expect(held(x)).toEqual(['heading a']);
      } finally {
        delete (Element.prototype as Partial<Element>).scrollBy;
      }
    });
  });

  // MARK: Keys
  describe('by key', () => {
    it('should put several down in the order they were held, each as one change', async () => {
      const x = await open();
      const changes = changesOf(x);
      const event = await command(x, 'x', '#a > span'); // a slot in it
      await command(x, 'x', '#b');
      await command(x, 'x', '#b'); // it is held already
      expect([event.defaultPrevented, held(x), changes]).toEqual([true, ['heading a', 'text b'], []]);

      await command(x, 'v', '#e');
      expect([x.layout, held(x), x.selected, document.activeElement?.id]).toEqual(['b row(c d) e a', ['text b'], ['a'], 'a']);
      await command(x, 'v'); // the focus went along
      expect([x.layout, held(x), document.activeElement?.id, changes.length]).toEqual(['row(c d) e a b', [], 'b', 2]);
      expect((await command(x, 'v')).defaultPrevented).toBe(false); // nothing is held any more

      await x.session.undo();
      await x.settle();
      expect(x.layout).toBe('b row(c d) e a');
    });

    it('should say each step to a screen reader', async () => {
      const x = await open();
      const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce');
      await command(x, 'x', '#a');
      await command(x, 'x');
      await command(x, 'v', '#c');
      await command(x, 'x', '#b');
      await x.press('Let go of text b');
      expect(announce.mock.calls.map(([text]) => text)).toEqual(['heading a is held, 1 in all', 'heading a is still held', 'heading a moved into columns row, before text d, 2 of 3', 'text b is held, 1 in all', 'text b is no longer held']);
      expect([held(x), dimmed(x), x.layout]).toEqual([[], [], 'b row(c a d) e']);
    });

    it('should put one into a section that it cannot lie beside, and one that takes by pointer only', async () => {
      const x = await open({ isRowPointerOnly: true, editsForMove: (page: TestPage, move: DbxEditorMove) => (move.container == null ? undefined : testEditsForMove(page, move)) });
      await command(x, 'x', '#a');
      await command(x, 'v', '#row');
      expect([x.layout, held(x), document.activeElement?.id]).toEqual(['b row(c d a) e', [], 'a']);
    });

    it('should say why where nothing takes it, and keep it', async () => {
      const x = await open({ editsForMove: () => undefined });
      await command(x, 'x', '#a');
      await command(x, 'v', '#e');
      expect([held(x), refusal(x), document.activeElement?.id]).toEqual([['heading a'], 'It cannot go there.', 'e']);
      expect(Number.parseFloat(x.one('.dbx-editor-refusal').style.top)).toBe(280); // below the one it was put behind
    });

    it('should say why at a thing that is no section, and always in sight', async () => {
      const x = await open({ editsForMove: () => undefined });
      await command(x, 'x', '#b');
      await command(x, 'v', '.own');
      expect([held(x), refusal(x)]).toEqual([['text b'], 'It cannot go there.']);
      expect(x.one('.dbx-editor-refusal').style.top).toBe('0px'); // that one has no size here. Below b it would be at 110

      vi.stubGlobal('innerHeight', 250);
      await command(x, 'v', '#e');
      expect(x.one('.dbx-editor-refusal').style.top).toBe('196px'); // and not at 280, where nobody sees it
    });

    it('should take one off that is behind that section already, or is that section', async () => {
      const x = await open();
      const changes = changesOf(x);
      await command(x, 'x', '#b');
      await command(x, 'v', '#a');
      expect([held(x), document.activeElement?.id]).toEqual([[], 'b']);
      await command(x, 'x', '#b');
      await command(x, 'v');
      expect([held(x), x.layout, changes]).toEqual([[], 'a b row(c d) e', []]);
    });

    it('should hold the section that is dragged, wherever the focus is', async () => {
      const x = await open();
      const changes = changesOf(x);
      await hover(x, '#a');
      await x.drag([200, 105]);
      const event = await command(x, 'x');
      expect([event.defaultPrevented, held(x), x.layout, changes]).toEqual([true, ['heading a'], 'a b row(c d) e', []]);
      expect(document.querySelectorAll('.cdk-drag-preview, .cdk-drag-placeholder')).toHaveLength(0);
      await x.release(200, 105);
      expect([x.layout, document.activeElement?.id]).toEqual(['a b row(c d) e', 'a']);
    });

    it('should leave both keys to the browser while somebody types or has text selected, and V with nothing held', async () => {
      const x = await open();
      expect((await command(x, 'v', '#a')).defaultPrevented).toBe(false);
      await command(x, 'x', '#a');
      expect((await command(x, 'x', '.field')).defaultPrevented).toBe(false);
      expect((await command(x, 'v')).defaultPrevented).toBe(false);

      x.one('#b').focus(); // first, since it takes the selection away in jsdom
      document.getSelection()?.selectAllChildren(x.one('#b'));
      expect((await command(x, 'x')).defaultPrevented).toBe(false);
      expect((await command(x, 'v')).defaultPrevented).toBe(false);
      expect([x.layout, held(x)]).toEqual(['a b row(c d) e', ['heading a']]);
    });
  });

  // MARK: Buttons
  it('should hold and put down with the buttons, which keep the focus', async () => {
    const x = await open();
    x.session.setSelection(['a']);
    await x.settle();
    expect(x.button('Put')).toBeUndefined();
    await x.press('Hold');
    expect([held(x), x.button('Hold')?.disabled, x.button('Put')]).toEqual([['heading a'], true, undefined]); // not behind itself

    x.session.setSelection(['b']);
    await x.settle();
    await x.press('Hold');
    x.session.setSelection(['e']);
    await x.settle();
    x.button('Put heading a here')?.focus();
    await x.press('Put heading a here');
    expect([x.layout, x.selected]).toEqual(['b row(c d) e a', ['a']]);
    expect(document.activeElement).toBe(x.button('Put text b here'));

    await x.press('Put text b here');
    expect([x.layout, held(x), x.button('Put'), document.activeElement?.id]).toEqual(['row(c d) e a b', [], undefined, 'b']);
  });

  // MARK: What happens meanwhile
  describe('while something is held', () => {
    it('should drop one that somebody else removes, and keep one that they change or move', async () => {
      const x = await open();
      await command(x, 'x', '#a');
      await command(x, 'x', '#c');
      x.server.editByOther([setTestText('a', 'New')]);
      x.server.editByOther([{ op: 'section.move', section: 'c', before: 'a' }]);
      await x.settle();
      await x.session.commit({ edits: [setTestText('c', 'Mine')] }); // a change of its own that moves nothing
      await x.settle();
      expect([x.layout, held(x)]).toEqual(['c a b row(d) e', ['heading a', 'photo c']]);

      x.server.editByOther([{ op: 'section.remove', section: 'a' }]);
      await x.settle();
      expect(held(x)).toEqual(['photo c']);
    });

    it('should let go of one that is moved with the arrow keys, by its grip or by a tool', async () => {
      const x = await open();
      await command(x, 'x', '#a');
      await x.key('ArrowDown', { altKey: true }, x.one('#a'));
      await x.settle();
      expect([x.layout, held(x)]).toEqual(['b a row(c d) e', []]);

      await command(x, 'x', '#a');
      await hover(x, '#a');
      await x.drag([200, 10]);
      await x.release(200, 10);
      expect([x.layout, held(x)]).toEqual(['a b row(c d) e', []]);

      await command(x, 'x', '#a');
      await x.session.commit({ edits: [{ op: 'section.move', section: 'a', container: 'row' }] });
      await x.settle();
      expect([x.layout, held(x)]).toEqual(['b row(c d a) e', []]);
    });

    it('should keep one through other changes and a move that is refused', async () => {
      const x = await open({ editsForMove: () => undefined });
      await command(x, 'x', '#a');
      await x.session.commit({ edits: [addTestText('n', 'a'), setTestText('a', 'New')] });
      await hover(x, '#a');
      await x.drag([200, 225]);
      await x.release(200, 225);
      expect([x.layout, held(x), refusal(x)]).toEqual(['n a b row(c d) e', ['heading a'], 'It cannot go there.']);
    });

    it('should follow one whose address a move of its holder changes', async () => {
      const nodeOf = (page: TestPage, address: DbxEditorAddress) => {
        const node = testPageNodeOf(page, address.split('@')[0]);
        return node == null ? undefined : { ...node, address: address.includes('/') ? address : `${node.address}` };
      };
      const x = await open({ nodeOf });
      await command(x, 'x', '#c');
      await command(x, 'v', '#a');
      expect([x.layout, held(x), x.selected]).toEqual(['a c b row(d) e', [], ['c']]);
    });

    it('should be empty in another document', async () => {
      const x = await open();
      await command(x, 'x', '#a');
      x.fixture.componentInstance.source.set(new TestServer(TEST_PAGE).source({ id: 'other' }));
      await x.settle();
      expect([x.layout, held(x), dimmed(x)]).toEqual(['a b row(c d) e', [], []]);
    });
  });

  // MARK: Accessibility
  it('should have no accessibility violations with something held, and during a drag', async () => {
    // both come from dbx-list itself, see editor.component.spec.ts
    const options = { rules: { 'aria-required-children': { enabled: false }, 'landmark-unique': { enabled: false } } };
    const x = await open();
    await command(x, 'x', '#a');
    await command(x, 'x', '#b');
    await expectNoA11yViolations(x.element, options);
    await x.dragFrom(SHELF_GRIP, [200, 225]);
    await expectNoA11yViolations(x.element, options);
    await x.key('Escape');
  });
});
