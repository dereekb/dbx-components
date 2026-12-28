import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@dereekb/vitest';
import { type OpenTestComponentInput, openTestPage, type TestEditorPage, testRectOf } from '../test/component';
import { addTestText, setTestText, type TestEdit } from '../test/page';
import { type DbxEditorSaveMode } from './editor.session';

// The page: a (0-50), b (60-110), row (120-220) with c (10-190) and d (200-380) side by side, e (230-280).
describe('proposals on the page', () => {
  const opened: TestEditorPage[] = [];
  let scrolled: Element[] = [];

  async function open(proposals: readonly (readonly TestEdit[])[], saveMode: DbxEditorSaveMode = 'manual', input?: OpenTestComponentInput): Promise<TestEditorPage> {
    const x = await openTestPage(saveMode, input);
    opened.push(x);
    proposals.forEach((edits) => x.server.editByOther(edits, 'claude', true));
    await x.settle();
    return x;
  }

  const all = (x: TestEditorPage, selector: string) => Array.from(x.element.querySelectorAll<HTMLElement>(selector));
  const placesOf = (x: TestEditorPage) => all(x, 'dbx-editor-proposal-mark').map(({ style }) => ['left', 'top'].map((y) => Number.parseFloat(style.getPropertyValue(`--dbx-editor-proposal-${y}-current`))));
  const linesOf = (x: TestEditorPage) => all(x, '.dbx-editor-proposal-line').map(({ style }) => [style.left, style.top, style.width, style.height].map((y) => Number.parseFloat(y)));
  const proposedOf = (x: TestEditorPage) => all(x, '.dbx-editor-selectable-proposed').map((y) => y.id || y.className.split(' ')[0]);
  const rowsOf = (x: TestEditorPage) => all(x, '.dbx-editor-change-list .dbx-editor-row').map((y) => (y.textContent ?? '').replaceAll(/\s+/g, ' ').trim());

  beforeEach(() => {
    scrolled = [];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return testRectOf(this);
    });
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
  });

  afterEach(() => {
    opened.splice(0).forEach((x) => {
      x.fixture.destroy();
      x.element.remove();
    });
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('should mark a new section where it would land', async () => {
    const x = await open([[addTestText('n', 'b')]]);
    expect(linesOf(x)).toEqual([[0, 55, 400, 0]]);
    expect(placesOf(x)).toEqual([[0, 40]]);
    expect(x.button('Proposal by claude: section.add')?.textContent).toContain('claude');
    expect(proposedOf(x)).toEqual([]);
  });

  it('should mark a section that moves at both places', async () => {
    const x = await open([[{ op: 'section.move', section: 'e', container: 'row', before: 'd' }]]);
    expect(linesOf(x)).toEqual([[195, 130, 0, 80]]);
    expect(proposedOf(x)).toEqual(['e']);
  });

  it('should mark a change at the thing itself, or at what holds it when that is not drawn', async () => {
    const x = await open([[setTestText('e', 'E2')]]);
    expect(linesOf(x)).toEqual([]);
    expect(placesOf(x)).toEqual([[0, 200]]); // above e, which begins at 230
    expect(proposedOf(x)).toEqual(['e']);
  });

  it('should mark something new at the page when the source cannot say where things are', async () => {
    const x = await open([[addTestText('n', 'e')]], 'manual', { hasNoPlaces: true });
    expect(linesOf(x)).toEqual([]);
    expect(placesOf(x)).toEqual([[0, 0]]);
  });

  it('should put marks that would cover each other one below the other', async () => {
    const x = await open([[setTestText('e', 'E2')], [setTestText('e', 'E3')], [addTestText('n', 'e')]]);
    expect(placesOf(x)).toEqual([
      [0, 200],
      [0, 228],
      [0, 256]
    ]);
  });

  it('should leave one that does not fit any more to the list, with the reason', async () => {
    const x = await open([[setTestText('b', 'B2')]]);
    await x.session.commit({ edits: [{ op: 'section.remove', section: 'b' }] });
    await x.settle();
    expect(placesOf(x)).toEqual([]);
    expect(x.text('.dbx-editor-entry-list-pending')).toContain('It does not fit any more: That section is not on the page any more.');
  });

  it('should open, show the page as it would be, and accept without a move', async () => {
    const x = await open([[addTestText('n', 'b')], [setTestText('e', 'E2')]]);
    await x.press('Proposal by claude: section.add');
    expect(x.button('Proposal by claude: section.add')?.getAttribute('aria-expanded')).toBe('true');
    expect(x.text('.dbx-editor-proposal-card')).toContain('"op":"section.add"');

    await x.press('Show on the page');
    expect(x.layout).toBe('a n b row(c d) e');
    expect(placesOf(x)).toHaveLength(1);
    expect(linesOf(x)).toEqual([]);
    expect(proposedOf(x)).toEqual(['n']);
    expect(x.text('.dbx-editor-bar-status')).toContain('Shows a proposal by claude');
    expect(x.element.querySelector('.dbx-editor-grip')).toBeNull();
    await expectNoA11yViolations(x.one('.dbx-editor-marks'));

    await x.press('Accept section.add');
    expect(x.layout).toBe('a n b row(c d) e');
    expect(x.session.statusSignal().unsaved).toHaveLength(1);
    expect(placesOf(x)).toHaveLength(1); // the other one
    expect(document.activeElement).not.toBe(document.body);
  });

  it('should decline', async () => {
    const x = await open([[setTestText('e', 'E2')]]);
    await x.press('Proposal by claude');
    await x.press('Decline section.set');
    expect(placesOf(x)).toEqual([]);
    expect(x.server.entries$.value.map((y) => y.state)).toEqual(['declined']);
  });

  it('should have one open at a time, and say what it holds in the words of the app', async () => {
    const x = await open([[setTestText('e', 'E2')], [setTestText('a', 'A2')]]);
    const [first, second] = all(x, '.dbx-editor-proposal-button');
    first.click();
    await x.settle();
    second.click();
    await x.settle();
    expect(all(x, '.dbx-editor-proposal-button').map((y) => y.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
    second.click();
    await x.settle();
    expect(all(x, '.dbx-editor-proposal-card')).toHaveLength(0);
  });

  it('should open above its button when there is room in sight, and stay on that side while something scrolls', async () => {
    let shift = 0;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = Number.parseFloat(this.closest<HTMLElement>('dbx-editor-proposal-mark')?.style.getPropertyValue('--dbx-editor-proposal-top-current') ?? '');
      const own = this.matches('.dbx-editor-proposal-button') ? new DOMRect(0, top, 100, 24) : this.matches('.dbx-editor-proposal-card') ? new DOMRect(0, 0, 300, 150) : testRectOf(this);
      return new DOMRect(own.x, own.y - shift, own.width, own.height);
    });

    const isAbove = () => x.one('.dbx-editor-proposal-card').classList.contains('dbx-editor-proposal-card-above');
    const x = await open([[{ op: 'section.move', section: 'e', before: 'a' }], [setTestText('e', 'E2')]]);
    await x.press('Proposal by claude: section.set'); // the button is at 200
    expect(isAbove()).toBe(true);

    shift = 100; // the page scrolls, and now it would not fit
    window.dispatchEvent(new Event('scroll'));
    await x.settle();
    expect(isAbove()).toBe(true);

    await x.press('Proposal by claude: section.set');
    await x.press('Proposal by claude: section.set');
    expect(isAbove()).toBe(false);

    shift = 0;
    await x.press('Proposal by claude: section.move'); // at the top of the page
    expect(isAbove()).toBe(false);
  });

  it('should choose the side again when the page is drawn with the proposal', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = Number.parseFloat(this.closest<HTMLElement>('dbx-editor-proposal-mark')?.style.getPropertyValue('--dbx-editor-proposal-top-current') ?? '');
      return this.matches('.dbx-editor-proposal-button') ? new DOMRect(0, top, 100, 24) : this.matches('.dbx-editor-proposal-card') ? new DOMRect(0, 0, 300, 100) : testRectOf(this);
    });

    const isAbove = () => x.one('.dbx-editor-proposal-card').classList.contains('dbx-editor-proposal-card-above');
    const x = await open([[{ op: 'section.move', section: 'e', before: 'a' }]], 'manual', { hasNoPlaces: true });
    await x.press('Proposal by claude');
    expect([placesOf(x), isAbove()]).toEqual([[[0, 200]], true]); // above e

    await x.press('Show on the page');
    expect([x.layout, placesOf(x), isAbove()]).toEqual(['e a b row(c d)', [[0, 0]], false]);
    await x.press('Stop showing');
    expect(isAbove()).toBe(true);
  });

  it('should go out with Escape: first the show, then the card, then the selection', async () => {
    const x = await open([[addTestText('n', 'b')]]);
    x.session.setSelection(['b']);
    await x.press('Proposal by claude');
    await x.press('Show on the page');
    const button = x.button('Stop showing') as HTMLElement;
    button.focus();
    await x.key('Escape', {}, button);
    expect(x.layout).toBe('a b row(c d) e');
    expect(all(x, '.dbx-editor-proposal-card')).toHaveLength(1);

    await x.key('Escape', {}, x.button('Show on the page') as HTMLElement);
    expect(all(x, '.dbx-editor-proposal-card')).toHaveLength(0);
    expect(document.activeElement).toBe(x.button('Proposal by claude'));
    expect(x.selected).toEqual(['b']);

    await x.key('Escape');
    expect(x.selected).toEqual([]);
  });

  it('should end the show with Escape wherever the focus is', async () => {
    const x = await open([[addTestText('n', 'b')]]);
    x.session.setSelection(['b']);
    await x.session.showProposal('e-1');
    const event = await x.key('Escape');
    expect([event.defaultPrevented, x.layout, x.selected]).toEqual([true, 'a b row(c d) e', ['b']]);
  });

  it('should run a tool and a move on the document, and not on what is on show', async () => {
    const seen: string[] = [];
    const x = await open([[addTestText('n', 'b')]], 'manual', {
      tools: [
        {
          name: 'look',
          label: 'Look',
          kinds: ['text'],
          edits: ({ document }) => {
            seen.push(document.sections.map((y) => y.id).join(' '));
            return [setTestText('b', 'B2')];
          }
        }
      ]
    });
    x.session.setSelection(['b']);
    await x.session.showProposal('e-1');
    await x.settle();
    await x.press('Look');
    expect(seen).toEqual(['a b row c d e']);
    expect(x.layout).toBe('a b row(c d) e');

    await x.session.showProposal('e-1');
    await x.settle();
    x.one('#b').focus();
    await x.key('ArrowUp', { altKey: true }, x.one('#b'));
    await x.settle();
    expect(x.layout).toBe('b a row(c d) e');
  });

  // MARK: Change list
  it('should list what differs from the saved page, and select it', async () => {
    const x = await open([]);
    expect(x.text('.dbx-editor-change-list')).toContain('Nothing changed since the last save.');
    await x.session.commit({ edits: [setTestText('d', 'D2'), { op: 'section.remove', section: 'a' }, addTestText('n')] });
    await x.settle();

    const rows = rowsOf(x);
    expect(rows).toHaveLength(3);
    expect(rows.find((y) => y.startsWith('heading a'))).toBe('heading aRemoved');
    expect(rows.find((y) => y.startsWith('text n'))).toBe('text nAdded Select');
    expect(rows.find((y) => y.includes('Before: D'))).toMatch(/^textIn text dBefore: D Now: D2/);

    await x.press('Select text n');
    expect(x.selected).toEqual(['n']);
    expect(scrolled.at(-1)?.id).toBe('n');
    await x.press('Publish');
    expect(rowsOf(x)).toEqual([]);
  });

  it('should bring what differs into view when it is only drawn once it is selected', async () => {
    const x = await open([]);
    x.fixture.componentInstance.isPaged.set(true);
    await x.session.commit({ edits: [setTestText('e', 'E2')] });
    await x.settle();
    expect(x.element.querySelector('#e')).toBeNull();

    await x.press('Select text');
    expect(x.selected).toEqual(['e/text']);
    expect(scrolled.at(-1)?.id).toBe('e');
  });
});
