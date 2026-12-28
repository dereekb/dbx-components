import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type OpenTestComponentInput, openTestPage, type TestEditorPage, testRectOf } from '../test/component';
import { setTestText } from '../test/page';
import { DBX_EDITOR_TOUCHED_TIME } from './editor.directive';

// The page: a (0-50) with its text in it, b (60-110), row (120-220) with c (10-190) and d (200-380) side by side, e (230-280).
describe('the flash of a change', () => {
  const opened: TestEditorPage[] = [];
  const rects: Record<string, DOMRect> = {};

  async function open(input?: OpenTestComponentInput): Promise<TestEditorPage> {
    const x = await openTestPage('manual', input);
    opened.push(x);
    return x;
  }

  const flashes = (x: TestEditorPage) => Array.from(x.element.querySelectorAll<HTMLElement>('.dbx-editor-marks-layer > .dbx-editor-flash'));
  const boxesOf = (x: TestEditorPage) => flashes(x).map(({ style }) => [style.left, style.top, style.width, style.height].map((y) => Number.parseFloat(y)));
  const newsOf = (x: TestEditorPage) => flashes(x).map((y) => y.classList.contains('dbx-editor-flash-news'));

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const own = Object.keys(rects).find((y) => this.matches(y));
      return own == null ? testRectOf(this) : rects[own];
    });
  });

  afterEach(() => {
    opened.splice(0).forEach((x) => x.fixture.destroy());
    Object.keys(rects).forEach((x) => delete rects[x]);
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('should lie over what a change reached, as large and as round, and go again', async () => {
    const x = await open();
    x.one('#b').style.borderRadius = '8px';
    await x.session.commit({ edits: [setTestText('b', 'B1')] });
    await x.settle(5);
    expect(boxesOf(x)).toEqual([[0, 60, 400, 50]]);
    expect(newsOf(x)).toEqual([false]);
    expect(flashes(x)[0].style.borderRadius).toBe('8px');
    expect(x.one('#b').classList).toContain('dbx-editor-selectable-touched');

    await x.settle(DBX_EDITOR_TOUCHED_TIME);
    expect(flashes(x)).toEqual([]);
  });

  it('should have another color where somebody else changed something', async () => {
    const x = await open();
    await x.session.commit({ edits: [setTestText('b', 'B1')] });
    x.server.editByOther([setTestText('e', 'Ana')]);
    await x.settle(5);
    expect(boxesOf(x)).toEqual([
      [0, 60, 400, 50],
      [0, 230, 400, 50]
    ]);
    expect(newsOf(x)).toEqual([false, true]);

    // a change on top of it is no news any more, so it begins anew with the other color
    const before = flashes(x)[1];
    await x.session.commit({ edits: [setTestText('e', 'E1')] });
    await x.settle(5);
    expect(boxesOf(x)).toEqual([[0, 230, 400, 50]]);
    expect(newsOf(x)).toEqual([false]);
    expect(flashes(x)[0]).not.toBe(before);
  });

  it('should show once what lies in something that has the same color', async () => {
    const x = await open();
    await x.session.commit({
      edits: [
        { op: 'section.hide', section: 'row', hidden: true },
        { op: 'section.set', section: 'c', slot: 'photo', value: 'p2' }
      ]
    });
    await x.settle(5);
    expect(boxesOf(x)).toEqual([[0, 120, 400, 100]]);

    x.server.editByOther([setTestText('d', 'Ana')]);
    await x.settle(5);
    expect(boxesOf(x)).toEqual([
      [0, 120, 400, 100],
      [200, 130, 180, 80]
    ]);
    expect(newsOf(x)).toEqual([false, true]);
  });

  it('should cover only what can be seen of a thing', async () => {
    const x = await open();
    const sections = x.one('.sections');
    sections.style.overflowX = 'hidden';
    sections.style.overflowY = 'auto';
    rects['.sections'] = new DOMRect(0, 80, 400, 100);
    await x.session.commit({
      edits: [setTestText('b', 'B1'), setTestText('e', 'E1')]
    });
    await x.settle(5);
    expect(boxesOf(x)).toEqual([[0, 80, 400, 30]]); // e is scrolled out of it
  });

  it('should be in every place of the page where a thing is drawn', async () => {
    const x = await open({ listIn: 'page' });
    await x.session.commit({ edits: [setTestText('b', 'B1')] });
    await x.settle(5);
    expect(boxesOf(x)).toEqual([
      [0, 60, 400, 50],
      [500, 30, 200, 30]
    ]);
  });

  it('should leave a row in the panel to its own color', async () => {
    const x = await open({ listIn: 'panel' });
    await x.session.commit({ edits: [setTestText('b', 'B1')] });
    await x.settle(5);
    expect(boxesOf(x)).toEqual([[0, 60, 400, 50]]);
    expect(x.one('[data-row="b"]').classList).toContain('dbx-editor-selectable-touched');
  });
});
