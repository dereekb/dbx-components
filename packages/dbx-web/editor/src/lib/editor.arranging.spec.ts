import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';
import { expectNoA11yViolations } from '@dereekb/vitest';
import { type OpenTestComponentInput, openTestPage, type TestEditorPage, testRectOf } from '../test/component';
import { addTestText, setTestText, TEST_PAGE, type TestEdit } from '../test/page';
import { TestServer } from '../test/server';
import { type DbxEditorChange, dbxEditorRefused } from './editor';
import { type DbxEditorSaveMode } from './editor.session';

// The page: a (0-50), b (60-110), row (120-220) with c (10-190) and d (200-380) side by side, e (230-280).
describe('arranging', () => {
  const opened: TestEditorPage[] = [];
  let scrolled: Element[] = [];

  async function open(saveMode: DbxEditorSaveMode = 'manual', input?: OpenTestComponentInput): Promise<TestEditorPage> {
    const page = await openTestPage(saveMode, input);
    opened.push(page);
    return page;
  }

  async function openWithSelected(section: string, saveMode?: DbxEditorSaveMode, input?: OpenTestComponentInput): Promise<TestEditorPage> {
    const page = await open(saveMode, input);
    page.session.setSelection([section]);
    await page.settle();
    return page;
  }

  function editsOf(x: TestEditorPage): readonly TestEdit[][] {
    const edits: TestEdit[][] = [];
    x.session.changes$.subscribe((change: DbxEditorChange<TestEdit>) => edits.push(change.type === 'edit' ? [...change.edits] : []));
    return edits;
  }

  function line(x: TestEditorPage): readonly number[] | undefined {
    const style = x.element.querySelector<HTMLElement>('.dbx-editor-drop-line')?.style;
    return style == null ? undefined : [style.left, style.top, style.width, style.height].map((y) => Number.parseFloat(y));
  }

  function grip(x: TestEditorPage): string {
    return x.text('.dbx-editor-grip .dbx-editor-grip-label');
  }

  async function hover(x: TestEditorPage, selector: string): Promise<void> {
    x.one(selector).dispatchEvent(new Event('pointerover', { bubbles: true }));
    await x.settle(5);
  }

  async function moveKey(x: TestEditorPage, selector: string, init: KeyboardEventInit): Promise<KeyboardEvent> {
    x.one(selector).focus();
    const event = await x.key(init.key as string, { altKey: true, ...init }, x.one(selector));
    await x.settle();
    return event;
  }

  beforeEach(() => {
    scrolled = [];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return testRectOf(this);
    });
    // jsdom has none
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
  });

  afterEach(() => {
    opened.splice(0).forEach((x) => x.fixture.destroy());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  // MARK: Grip
  describe('the grip', () => {
    it('should be on the section under the pointer, or else on the selected one', async () => {
      const x = await open();
      expect(x.element.querySelector('.dbx-editor-grip')).toBeNull();

      await hover(x, '#b');
      expect(grip(x)).toBe('text b');

      await hover(x, '#a > span'); // a slot in it
      expect(grip(x)).toBe('heading a');

      x.session.setSelection(['e']);
      await hover(x, '.sections');
      expect(grip(x)).toBe('text e');
    });

    it('should stay when the pointer goes onto it', async () => {
      const x = await open();
      await hover(x, '#b');
      await hover(x, '.dbx-editor-grip');
      expect(grip(x)).toBe('text b');

      x.one('.dbx-editor-grip').click();
      await x.settle();
      expect(x.selected).toEqual(['b']);
    });

    it('should stay on a selected section while the pointer is on what it holds', async () => {
      const x = await openWithSelected('row');
      await hover(x, '#c');
      expect(grip(x)).toBe('columns row');

      x.session.setSelection(['c']);
      await x.settle();
      expect(grip(x)).toBe('photo c');
    });

    it('should lie on the upper edge of its section, and inside of it where there is no room above', async () => {
      const x = await openWithSelected('b');
      const mark = x.one('.dbx-editor-mark');
      expect([mark.style.left, mark.style.top, mark.style.width]).toEqual(['0px', '60px', '400px']);
      expect(mark.classList).not.toContain('dbx-editor-mark-inside');

      x.session.setSelection(['a']);
      await x.settle();
      expect(x.one('.dbx-editor-mark').classList).toContain('dbx-editor-mark-inside');
    });
  });

  // MARK: Pointer
  describe('by pointer', () => {
    it('should move a section within its container, as one change and one step of Undo', async () => {
      const x = await open();
      const edits = editsOf(x);
      await hover(x, '#a');
      await x.drag([200, 105]);
      expect([x.selected, line(x)]).toEqual([['a'], [0, 115, 400, 0]]); // the panel shows what is dragged
      expect(x.one('#a').classList).toContain('dbx-editor-selectable-dragged');
      expect(document.querySelector('.cdk-drag-preview')?.textContent?.trim()).toBe('heading a');

      await x.release(200, 105);
      expect([x.layout, line(x)]).toEqual(['b a row(c d) e', undefined]);
      expect(edits).toEqual([[{ op: 'section.move', section: 'a', container: undefined, before: 'row' }]]);
      expect(x.one('#a').classList).not.toContain('dbx-editor-selectable-dragged');
      expect(document.querySelectorAll('.cdk-drag-preview, .cdk-drag-placeholder')).toHaveLength(0);

      await x.session.undo();
      expect([x.layout, x.session.statusSignal().undo]).toEqual(['a b row(c d) e', undefined]);
    });

    it('should move a section into another container and out again', async () => {
      const x = await openWithSelected('e');
      await x.drag([210, 170]);
      expect(line(x)).toEqual([195, 130, 0, 80]);
      await x.release(210, 170);
      expect(x.layout).toBe('a b row(c e d)');

      await x.drag([200, 65]);
      await x.release(200, 65);
      expect(x.layout).toBe('a e b row(c d)');

      await x.session.undo();
      await x.session.undo();
      expect(x.layout).toBe('a b row(c d) e');
    });

    it('should leave the page as it is until the section is let go', async () => {
      const x = await openWithSelected('a');
      const html = () => x.one('.sections').innerHTML.replaceAll(/ class="[^"]*"/g, '');
      const before = html();
      await x.drag([200, 105], [40, 170], [380, 170], [200, 275]);
      expect(line(x)).toEqual([0, 280, 400, 0]);
      expect(html()).toBe(before);
      await x.key('Escape');
    });

    it('should do nothing where the section is already, nor beside the page', async () => {
      const x = await openWithSelected('b');
      const edits = editsOf(x);
      await x.drag([200, 40]);
      expect(line(x)).toBeUndefined();
      await x.release(200, 40);

      await x.drag([200, 275], [900, 900]);
      expect(line(x)).toBeUndefined();
      await x.release(900, 900);
      expect([x.layout, edits]).toEqual(['a b row(c d) e', []]);
    });

    it('should not offer a place that does not take the section, but the next one out', async () => {
      const two = { sections: [...TEST_PAGE.sections, { id: 'row2', kind: 'columns' as const, order: 5, slots: {} }] };
      const x = await openWithSelected('row2', 'manual', { server: new TestServer(two) });
      await x.drag([40, 140]); // columns do not go into columns
      expect(line(x)).toEqual([0, 115, 400, 0]);
      await x.release(40, 140);
      expect(x.layout).toBe('a b row2() row(c d) e');
    });

    it('should end the drag with Escape, and leave the draft and the selection alone', async () => {
      const x = await openWithSelected('b');
      x.session.beginDraft().update([setTestText('b', 'typed')]);
      await x.drag([200, 275]);
      const event = await x.key('Escape');
      await x.settle();
      expect([event.defaultPrevented, line(x), x.selected, x.session.statusSignal().isDrafting]).toEqual([true, undefined, ['b'], true]);
      expect(document.querySelectorAll('.cdk-drag-preview, .cdk-drag-placeholder')).toHaveLength(0);

      await x.release(200, 275);
      expect(x.layout).toBe('a b row(c d) e');

      await x.key('Escape'); // with no drag it is the key of the draft again
      expect(x.session.statusSignal().isDrafting).toBe(false);

      await x.drag([200, 275]);
      await x.release(200, 275);
      expect(x.layout).toBe('a row(c d) e b');
    });

    it('should follow the page when somebody else changes it during the drag', async () => {
      const x = await openWithSelected('b');
      await x.drag([200, 275]);
      expect(line(x)).toEqual([0, 280, 400, 0]);

      x.server.editByOther([addTestText('n', 'a')]);
      await x.settle();
      expect(line(x)).toEqual([0, 285, 400, 0]); // the page went down under the pointer, which did not move
      expect(grip(x)).toBe('text b');

      await x.release(200, 275);
      expect(x.layout).toBe('n a row(c d) b e');
    });

    it('should end the drag of a section that somebody else removed', async () => {
      const x = await openWithSelected('b');
      const edits = editsOf(x);
      await x.drag([200, 275]);
      x.server.editByOther([{ op: 'section.remove', section: 'b' }]);
      await x.settle();
      expect([line(x), document.querySelectorAll('.cdk-drag-preview').length]).toEqual([undefined, 0]);

      await x.release(200, 275);
      expect([x.layout, edits]).toEqual(['a row(c d) e', []]);
      expect(x.text('[role=alert] .dbx-editor-refusal')).toContain('text b was removed meanwhile, so it cannot be moved.');
      expect(x.one('.dbx-editor-refusal').style.top).toBe('280px'); // the last place under the pointer, since b is not there any more
    });

    it('should say where the section was when it is gone before the answer of a key', async () => {
      const x = await openWithSelected('b', 'manual', { applyMs: 60 });
      void x.session.commit({ edits: [{ op: 'section.remove', section: 'b' }] });
      await moveKey(x, '#b', { key: 'ArrowUp' });
      await x.settle(150);
      expect(x.layout).toBe('a row(c d) e');
      expect(x.text('.dbx-editor-refusal')).toContain('It cannot go there.');
      expect(x.one('.dbx-editor-refusal').style.top).toBe('110px'); // the lower edge of where b was
    });

    it('should give the focus to the section after a drop, a drag that was given up, and a click on the grip', async () => {
      const x = await openWithSelected('b');
      await x.drag([200, 275]);
      await x.release(200, 275);
      expect([x.layout, document.activeElement?.id]).toEqual(['a row(c d) e b', 'b']);

      (document.activeElement as HTMLElement).blur();
      await x.drag([200, 45]);
      await x.key('Escape');
      expect(document.activeElement?.id).toBe('b');
      await x.release(200, 45);

      (document.activeElement as HTMLElement).blur();
      await x.click('.dbx-editor-grip');
      expect(document.activeElement?.id).toBe('b');

      x.one('.field').focus();
      await x.drag([200, 45]);
      await x.release(200, 45);
      expect(document.activeElement?.className).toContain('field'); // somebody went on elsewhere
    });

    it('should keep the place marked until the answer is here', async () => {
      const x = await openWithSelected('b', 'manual', { applyMs: 60 });
      await x.drag([200, 275]);
      await x.release(200, 275);
      expect([x.layout, line(x)]).toEqual(['a b row(c d) e', [0, 280, 400, 0]]);
      expect(x.one('#b').classList).toContain('dbx-editor-selectable-dragged');

      await x.settle(100);
      expect([x.layout, line(x)]).toEqual(['a row(c d) e b', undefined]);
      expect(x.one('#b').classList).not.toContain('dbx-editor-selectable-dragged');
    });

    it('should show why a drop was refused beside the section, until the next click', async () => {
      const x = await openWithSelected('b', 'manual', { applyMs: 60 });
      void x.session.commit({ edits: [{ op: 'section.remove', section: 'e' }] }); // still on its way when the section is dropped
      await x.drag([200, 235]);
      await x.release(200, 235);
      await x.settle(150);
      expect([x.layout, line(x)]).toEqual(['a b row(c d)', undefined]);
      expect(x.text('[role=alert] .dbx-editor-refusal')).toContain('It cannot go there.');

      await x.click('#a');
      expect(x.element.querySelector('.dbx-editor-refusal')).toBeNull();
    });
  });

  // MARK: Refused places
  describe('on a place that takes no section', () => {
    const full = () => dbxEditorRefused({ code: 'full', message: 'There is no room.' });
    const long = () => new TestServer({ sections: [...TEST_PAGE.sections, ...Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, kind: 'text' as const, order: 10 + i, slots: { text: `T${i}` } }))] });

    it.each([
      ['with the sentence of the app', full, 'There is no room.'],
      ['with one of its own when the app has none', () => undefined, 'It cannot go there.']
    ])('should not offer it, and say why at the drop, %s', async (_name, editsForMove, expected) => {
      const x = await openWithSelected('b', 'manual', { editsForMove });
      await x.drag([200, 275]);
      expect([line(x), x.element.querySelector('.dbx-editor-refusal')]).toEqual([undefined, null]);

      await x.release(200, 275);
      expect(x.text('[role=alert] .dbx-editor-refusal')).toContain(expected);
      expect(x.one('.dbx-editor-refusal').style.top).toBe('110px'); // below b
      expect([x.layout, x.session.statusSignal().undo, document.activeElement?.id]).toEqual(['a b row(c d) e', undefined, 'b']);
      expect(x.one('#b').classList).not.toContain('dbx-editor-selectable-dragged');

      await x.drag([200, 45]);
      expect(x.element.querySelector('.dbx-editor-refusal')).toBeNull(); // the next drag begins anew
      await x.key('Escape');
      await x.release(200, 45);
      expect(x.element.querySelector('.dbx-editor-refusal')).toBeNull();
    });

    it('should show it where the section was dropped when that one is out of sight', async () => {
      const x = await openWithSelected('t19', 'manual', { server: long(), editsForMove: full });
      expect(testRectOf(x.one('#t19')).top).toBeGreaterThan(window.innerHeight);

      await x.drag([200, 105]);
      await x.release(200, 105);
      expect(x.text('.dbx-editor-refusal')).toContain('There is no room.');
      expect(x.one('.dbx-editor-refusal').style.top).toBe('115px'); // the line between b and the row

      await x.drag([210, 170]);
      await x.release(210, 170);
      expect(x.one('.dbx-editor-refusal').style.top).toBe('170px'); // below the pointer, since the line in the row runs down
    });

    it('should show it in sight when the section was dropped at the lower edge of the window', async () => {
      vi.stubGlobal('innerHeight', 300);
      const x = await openWithSelected('t19', 'manual', { server: long(), editsForMove: full });
      await x.drag([200, 290]);
      await x.release(200, 290);
      expect(x.text('.dbx-editor-refusal')).toContain('There is no room.');
      expect(x.one('.dbx-editor-refusal').style.top).toBe('246px'); // 6 below that it begins, and it is 48 high
    });

    it('should say nothing beside every container, nor where the section is already', async () => {
      const x = await openWithSelected('b', 'manual', { editsForMove: () => dbxEditorRefused({ code: 'there', message: 'It is there already.', isAlreadyDone: true }) });
      await x.drag([900, 900]);
      await x.release(900, 900);
      expect(x.element.querySelector('.dbx-editor-refusal')).toBeNull();

      await x.drag([200, 275]);
      await x.release(200, 275);
      expect([x.element.querySelector('.dbx-editor-refusal'), x.layout]).toEqual([null, 'a b row(c d) e']);
    });
  });

  // MARK: Pointer only
  describe('with a row that takes by pointer only', () => {
    it('should take a section that is dropped in it', async () => {
      const x = await openWithSelected('e', 'manual', { isRowPointerOnly: true });
      await x.drag([210, 170]);
      expect(line(x)).toEqual([195, 130, 0, 80]);
      await x.release(210, 170);
      expect(x.layout).toBe('a b row(c e d)');
    });

    it('should be passed by key and by button, and let out what is in it', async () => {
      const x = await openWithSelected('b', 'manual', { isRowPointerOnly: true });
      await moveKey(x, '#b', { key: 'ArrowDown' });
      expect(x.layout).toBe('a row(c d) b e');

      await x.press('Move up');
      expect(x.layout).toBe('a b row(c d) e');

      await moveKey(x, '#c', { key: 'ArrowDown' });
      expect(x.layout).toBe('a b row(d c) e');
      await moveKey(x, '#c', { key: 'ArrowDown' });
      expect(x.layout).toBe('a b row(d) c e');
    });
  });

  // MARK: Keyboard
  describe('by keyboard', () => {
    it('should go through a container and out of it, one step of Undo for each press', async () => {
      const x = await open();
      const seen: string[] = [];

      for (let i = 0; i < 5; i += 1) {
        await moveKey(x, '#a', { key: 'ArrowDown' });
        seen.push(x.layout);
      }

      expect(seen).toEqual(['b a row(c d) e', 'b row(a c d) e', 'b row(c a d) e', 'b row(c d a) e', 'b row(c d) a e']);
      expect(x.selected).toEqual(['a']); // the panel shows what is moved

      await moveKey(x, '#a', { key: 'ArrowUp' });
      expect(x.layout).toBe('b row(c d a) e');

      for (let i = 0; i < 6; i += 1) {
        await x.session.undo();
      }

      expect([x.layout, x.session.statusSignal().undo]).toEqual(['a b row(c d) e', undefined]);
    });

    it('should step over containers with Shift', async () => {
      const x = await open();
      await moveKey(x, '#b', { key: 'ArrowDown', shiftKey: true });
      expect(x.layout).toBe('a row(c d) b e');
    });

    it('should name the edit that an agent would send', async () => {
      const x = await open();
      const edits = editsOf(x);
      await moveKey(x, '#b', { key: 'ArrowDown' });
      expect(edits).toEqual([[{ op: 'section.move', section: 'b', container: 'row', before: 'c' }]]);
    });

    it('should leave the key alone for a held key, while somebody types, and beside a section', async () => {
      const x = await open();
      expect((await moveKey(x, '#a', { key: 'ArrowDown', repeat: true })).defaultPrevented).toBe(true); // the page does not scroll either
      expect((await moveKey(x, '.field', { key: 'ArrowDown' })).defaultPrevented).toBe(false);

      x.one('#a').setAttribute('contenteditable', 'true');
      expect((await moveKey(x, '#a', { key: 'ArrowDown' })).defaultPrevented).toBe(false);
      x.one('#a').removeAttribute('contenteditable');

      expect((await moveKey(x, '#a', { key: 'ArrowDown', altKey: false })).defaultPrevented).toBe(false);
      expect((await moveKey(x, '#a', { key: 'ArrowDown', metaKey: true })).defaultPrevented).toBe(false);
      expect(x.layout).toBe('a b row(c d) e');
    });

    it('should count each of several quick presses', async () => {
      const x = await open('manual', { applyMs: 30 });
      const press = () => x.one('#a').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
      press();
      press();
      press();
      await x.settle(300);
      expect([x.layout, x.session.statusSignal().unsaved.length]).toEqual(['b row(c a d) e', 3]);
    });

    it('should keep the focus on the section, bring it into view, and say where it is', async () => {
      const x = await open();
      const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce');
      await moveKey(x, '#b', { key: 'ArrowDown' });
      expect(document.activeElement).toBe(x.one('#b')); // its element is another one now
      expect(scrolled.at(-1)).toBe(x.one('#b'));

      await moveKey(x, '#b', { key: 'ArrowDown' });
      await moveKey(x, '#b', { key: 'ArrowDown' });
      await moveKey(x, '#b', { key: 'ArrowDown' });
      await moveKey(x, '#b', { key: 'ArrowDown' });
      await moveKey(x, '#b', { key: 'ArrowDown' });

      expect(announce.mock.calls.map((y) => y[0])).toEqual([
        'text b moved into columns row, before photo c, 1 of 3', //
        'text b moved, before text d, 2 of 3',
        'text b moved, at the end, 3 of 3',
        'text b moved into the page, before text e, 3 of 4',
        'text b moved, at the end, 4 of 4',
        'text b cannot go further down'
      ]);
    });

    it('should give the focus back to the thing in the section that had it', async () => {
      const x = await open();
      x.session.setSelection(['a/text']);
      await x.settle();
      await moveKey(x, '#a > span', { key: 'ArrowDown' });
      await moveKey(x, '#a > span', { key: 'ArrowUp' });
      expect([x.layout, x.selected]).toEqual(['a b row(c d) e', ['a/text']]);
      expect(document.activeElement).toBe(x.one('#a > span'));
    });
  });

  // MARK: Buttons
  describe('<dbx-editor-move-buttons>', () => {
    it('should show while one section is selected, and move it both ways', async () => {
      const x = await open();
      expect(x.button('Move up')).toBeUndefined();

      x.session.setSelection(['a/text']); // a thing in a section moves the section
      await x.settle();
      expect([x.button('Move up')?.disabled, x.button('Move down')?.disabled]).toEqual([true, false]);

      await x.press('Move down');
      await x.press('Move down');
      expect(x.layout).toBe('b row(a c d) e');

      await x.press('Move up');
      expect([x.layout, x.button('Move up')?.disabled]).toEqual(['b a row(c d) e', false]);

      x.session.setSelection(['a', 'e']);
      await x.settle();
      expect(x.button('Move up')).toBeUndefined();
    });

    it('should not take the focus away from the button', async () => {
      const x = await openWithSelected('b');
      x.button('Move down')?.focus();
      await x.press('Move down');
      expect(document.activeElement).toBe(x.button('Move down'));
    });
  });

  // MARK: Accessibility
  it('should have no accessibility violations with a grip, a drop line and a refusal on show', async () => {
    // both come from dbx-list itself, see editor.component.spec.ts
    const options = { rules: { 'aria-required-children': { enabled: false }, 'landmark-unique': { enabled: false } } };
    const x = await openWithSelected('b', 'manual', { applyMs: 60 });
    void x.session.commit({ edits: [{ op: 'section.remove', section: 'e' }] });
    await x.drag([200, 235]);
    await x.release(200, 235);
    await x.settle(150);
    expect(x.element.querySelector('.dbx-editor-refusal')).not.toBeNull();
    await expectNoA11yViolations(x.element, options);

    await x.drag([200, 45]);
    expect(line(x)).toBeUndefined();
    await x.dragTo([200, 10]);
    expect(line(x)).toBeDefined();
    await expectNoA11yViolations(x.element, options);
    await x.key('Escape');
  });
});
