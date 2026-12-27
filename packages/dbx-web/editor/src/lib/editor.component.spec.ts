import { ChangeDetectionStrategy, Component, inject, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorResult, type LoadingState } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { expectNoA11yViolations } from '@dereekb/vitest';
import { MatDialog } from '@angular/material/dialog';
import { NEVER, of, Subject } from 'rxjs';
import { join } from 'node:path';
import { compileString } from 'sass';
import { type OpenTestComponentInput, openTestPage, type TestEditorPage, TestPageComponent } from '../test/component';
import { setTestText, TEST_PAGE, type TestPage } from '../test/page';
import { TestServer } from '../test/server';
import { type DbxEditorSnapshot } from './editor';
import { type DbxEditorSaveMode, DbxEditorSession } from './editor.session';

/**
 * Where the style of the editor is, which an app gets with the one of dbx-web.
 */
const EDITOR_STYLE_PATH = join(import.meta.dirname, '../../../src/lib/extension/editor');

/**
 * The HTML of an element without what the editor may put on it. Classes, `tabindex` and the like do not count, everything else does.
 *
 * @param element - The element.
 * @returns The HTML.
 */
function plainHtml(element: Element): string {
  const copy = element.cloneNode(true) as Element;

  copy.querySelectorAll('.dbx-editor-selectable').forEach((x) => {
    // the link has these two itself
    (x.classList.contains('own') ? [] : ['tabindex', 'aria-current']).concat('aria-describedby').forEach((y) => x.removeAttribute(y));
    [...x.classList].filter((y) => y.startsWith('dbx-editor-')).forEach((y) => x.classList.remove(y));

    if (x.classList.length === 0) {
      x.removeAttribute('class');
    }
  });

  return copy.innerHTML.replaceAll('class=""', '').replaceAll(/_ng(host|content)-[\w-]+=""/g, '');
}

describe('[dbxEditor] and its parts', () => {
  const opened: TestEditorPage[] = [];

  async function open(saveMode: DbxEditorSaveMode, input?: OpenTestComponentInput): Promise<TestEditorPage> {
    const page = await openTestPage(saveMode, input);
    opened.push(page);
    return page;
  }

  function commitText(x: TestEditorPage, section: string, value: string) {
    return x.session.commit({ label: `Edit ${section}`, edits: [setTestText(section, value)] });
  }

  afterEach(() => {
    opened.splice(0).forEach((x) => x.fixture.destroy());
    vi.restoreAllMocks();
  });

  // MARK: What you see is what you get
  describe('the page', () => {
    function drawWithoutEditor(): HTMLElement {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
      const fixture = TestBed.createComponent(TestPageComponent);
      fixture.componentRef.setInput('page', TEST_PAGE);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('should have the same HTML with an editor around it and without', async () => {
      const x = await open('manual');
      x.session.setSelection(['a', 'c']);
      await x.settle();

      const withEditor = x.one('dbx-test-page').cloneNode(true) as Element;
      expect(withEditor.querySelectorAll('.dbx-editor-selectable-selected')).toHaveLength(2);

      const without = drawWithoutEditor();
      expect(without.innerHTML).not.toContain('dbx-editor-');
      expect(without.querySelectorAll('[tabindex]')).toHaveLength(1); // the link's own
      expect(plainHtml(withEditor)).toBe(plainHtml(without));
    });

    it('should mark only what the document knows', async () => {
      const x = await open('manual');
      expect(x.element.querySelectorAll('.dbx-editor-selectable')).toHaveLength(8);
      expect([...x.element.querySelectorAll('dbx-test-page > p')].at(-1)?.getAttributeNames()).toEqual([]);
    });

    it('should leave attributes alone that an element has itself', async () => {
      const x = await open('manual');
      x.session.setSelection(['a/text']);
      await x.settle();
      expect([x.one('.own').getAttribute('tabindex'), x.one('.own').getAttribute('aria-current')]).toEqual(['-1', 'page']);

      x.session.setSelection([]);
      await x.settle();
      expect([x.one('.own').getAttribute('tabindex'), x.one('.own').getAttribute('aria-current')]).toEqual(['-1', 'page']);
      expect(x.element.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
    });

    it('should mark for a moment what a change and an Undo reached', async () => {
      const x = await open('manual');
      await commitText(x, 'e', 'E1');
      await x.settle(5);
      expect(x.one('#e').classList).toContain('dbx-editor-selectable-touched'); // the text of e is drawn as e
      expect(x.element.querySelectorAll('.dbx-editor-selectable-touched')).toHaveLength(1);

      await x.session.undo();
      await commitText(x, 'a', 'A1');
      await x.settle(5);
      expect(x.one('#a > span').classList).toContain('dbx-editor-selectable-touched');
      expect(x.one('#e').classList).not.toContain('dbx-editor-selectable-touched');
    });

    it('should mark what somebody else changed as news, and nothing of its own', async () => {
      const x = await open('manual');
      const marked = (name: string) => Array.from(x.element.querySelectorAll(`.dbx-editor-selectable-${name}`)).map((y) => y.id || y.parentElement?.id);
      await commitText(x, 'b', 'B1');
      await x.settle(5);
      expect([marked('touched'), marked('news')]).toEqual([['b'], []]);

      x.server.editByOther([setTestText('e', 'Ana'), setTestText('b', 'Ana')]);
      await x.settle(5);
      expect([marked('touched'), marked('news')]).toEqual([['b', 'e'], ['e']]); // b still shows the own change

      await commitText(x, 'e', 'E1');
      await x.settle(5);
      expect([marked('touched'), marked('news')]).toEqual([['e'], []]);
    });
  });

  // MARK: Selecting
  describe('selecting', () => {
    it('should select the innermost thing by click', async () => {
      const x = await open('manual');
      await x.click('#a > span');
      expect(x.selected).toEqual(['a/text']);
      expect(x.one('#a > span').getAttribute('aria-current')).toBe('true');
      expect(x.one('#a > span').classList).toContain('dbx-editor-selectable-main');
      expect(x.text('.dbx-editor-tool-panel-label')).toBe('text');

      await x.click('#d');
      expect(x.selected).toEqual(['d']);
      await x.click('#row');
      expect(x.selected).toEqual(['row']);
    });

    it.each([{ shiftKey: true }, { metaKey: true }, { ctrlKey: true }])('should add with %o, and take out again', async (init) => {
      const x = await open('manual');
      await x.click('#b');
      await x.click('#e', init);
      expect(x.selected).toEqual(['b', 'e']);
      expect(x.text('.dbx-editor-tool-panel-label')).toBe('2 selected');
      await x.click('#b', init);
      expect(x.selected).toEqual(['e']);
    });

    it('should not follow a link of the page, nor let it hear of the click', async () => {
      const x = await open('manual');
      const onLink = vi.fn();
      x.one('#b a').addEventListener('click', onLink);

      const event = await x.click('#b a');
      expect(event.defaultPrevented).toBe(true);
      expect(onLink).not.toHaveBeenCalled();
      expect(x.selected).toEqual(['b']);
    });

    it('should select nothing by a click beside everything, but not by one in the bar or the panel', async () => {
      const x = await open('manual');
      await x.click('#b');
      await x.click('.dbx-editor-bar');
      await x.click('.dbx-editor-tool-panel');
      expect(x.selected).toEqual(['b']);
      await x.click('dbx-test-page');
      expect(x.selected).toEqual([]);
    });

    it('should leave the selection alone for a click in a part that selects by itself', async () => {
      const x = await openTestPage('manual');
      x.session.setSelection(['b']);
      await x.click('.own-box');
      expect(x.selected).toEqual(['b']);

      await x.click('.own-selection');
      expect(x.selected).toEqual(['b']);
    });

    it('should select what has the focus with Enter and Space', async () => {
      const x = await open('manual');
      const event = await x.key('Enter', {}, x.one('#b'));
      expect(event.defaultPrevented).toBe(true);
      expect(x.selected).toEqual(['b']);
      await x.key(' ', { shiftKey: true }, x.one('#e'));
      expect(x.selected).toEqual(['b', 'e']);
      await x.key('Enter', {}, x.one('#d a')); // a thing inside of it has the focus
      expect(x.selected).toEqual(['b', 'e']);
    });

    it('should mark what the pointer is over', async () => {
      const x = await open('manual');
      x.one('#d').dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
      await x.settle(1);
      expect([...x.element.querySelectorAll('.dbx-editor-selectable-hovered')].map((y) => y.id)).toEqual(['d']);
      x.one('.dbx-editor').dispatchEvent(new MouseEvent('pointerleave'));
      await x.settle(1);
      expect(x.element.querySelectorAll('.dbx-editor-selectable-hovered')).toHaveLength(0);
    });
  });

  // MARK: Keys
  describe('[dbxEditorKeys]', () => {
    it('should undo and redo', async () => {
      const x = await open('manual');
      await commitText(x, 'b', 'B1');

      const event = await x.key('z', { metaKey: true });
      expect(event.defaultPrevented).toBe(true);
      expect(x.text('#b')).toBe('B More');
      await x.key('Z', { ctrlKey: true, shiftKey: true });
      expect(x.text('#b')).toBe('B1 More');
      await x.key('z', { ctrlKey: true });
      await x.key('y', { ctrlKey: true });
      expect(x.text('#b')).toBe('B1 More');
    });

    it('should leave undo to the browser while somebody types', async () => {
      const x = await open('manual');
      await commitText(x, 'b', 'B1');
      const editable = x.one('#b');
      editable.setAttribute('contenteditable', 'plaintext-only');

      for (const target of [x.one('.field'), editable, x.one('#b a')]) {
        const event = await x.key('z', { metaKey: true }, target);
        expect(event.defaultPrevented).toBe(false);
      }

      expect(x.text('#b')).toBe('B1 More');
    });

    it('should end the draft and save, also while somebody types', async () => {
      const x = await open('manual');
      x.session.beginDraft({ label: 'Type' }).update([setTestText('b', 'B2')]);
      const event = await x.key('s', { metaKey: true }, x.one('.field'));
      await x.settle();
      expect(event.defaultPrevented).toBe(true);
      expect(x.server.page.sections.find((y) => y.id === 'b')?.slots['text']).toBe('B2');
    });

    it('should drop the draft with Escape, then go out one level at a time', async () => {
      const x = await open('manual');
      x.session.setSelection(['d']);
      x.session.beginDraft().update([setTestText('d', 'D9')]);
      await x.settle();
      expect(x.text('#d')).toBe('D9 More');

      await x.key('Escape');
      expect([x.text('#d'), x.selected]).toEqual(['D More', ['d']]);
      await x.key('Escape');
      expect(x.selected).toEqual(['row']);
      await x.key('Escape');
      expect(x.selected).toEqual([]);
    });

    it('should keep the selection for Escape in a field of the panel', async () => {
      const x = await open('manual');
      x.session.setSelection(['d']);
      await x.key('Escape', {}, x.one('.field'));
      expect(x.selected).toEqual(['d']);
    });

    it('should leave a key alone that is handled already', async () => {
      const x = await open('manual');
      x.session.setSelection(['d']);
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      event.preventDefault();
      document.body.dispatchEvent(event);
      expect(x.selected).toEqual(['d']);
    });
  });

  // MARK: Frame
  describe('<dbx-editor-frame>', () => {
    it('should show a load that failed, and load again', async () => {
      const loads = [of(errorResult({ message: 'You are offline.' }) as LoadingState<DbxEditorSnapshot<TestPage>>), new TestServer(TEST_PAGE).source().snapshot$];
      const snapshot$ = new Subject<LoadingState<DbxEditorSnapshot<TestPage>>>();
      const subscribe = vi.spyOn(snapshot$, 'subscribe').mockImplementation(((observer: never) => loads.shift()?.subscribe(observer)) as never);
      const x = await open('manual', { snapshot$ });

      expect(x.text('.dbx-editor-frame-canvas')).toContain('You are offline.');
      expect(x.element.querySelector('#b')).toBeNull();
      await x.press('Reload');
      expect(subscribe).toHaveBeenCalledTimes(2);
      expect(x.text('#b')).toBe('B More');
    });

    it('should show that it loads, with no page yet', async () => {
      const x = await open('manual', { snapshot$: NEVER });
      expect(x.element.querySelector('dbx-loading mat-progress-spinner, dbx-loading mat-spinner')).not.toBeNull();
      expect(x.element.querySelector('.dbx-editor-frame-page')).toBeNull();
    });
  });

  // MARK: Sizes
  describe('the sizes of <dbx-editor-frame>', () => {
    let measure: Maybe<() => void>;
    let rects: Record<string, DOMRect>;

    /**
     * Opens the editor inside an element that can scroll.
     */
    async function openInScroller(scroller: { readonly clientHeight: number; readonly scrollHeight: number }): Promise<{ readonly x: TestEditorPage; readonly frame: HTMLElement; readonly scroller: Record<'clientHeight' | 'scrollHeight', number> }> {
      const sizes = { ...scroller };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return Object.entries(rects).find(([selector]) => this.matches(selector))?.[1] ?? new DOMRect();
      });
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: () => void) {
            this.callback = callback;
          }

          private readonly callback: () => void;

          observe(element: Element): void {
            measure = element.matches('.dbx-editor-frame') ? this.callback : measure;
          }

          unobserve(): void {
            // nothing to stop
          }

          disconnect(): void {
            // nothing to stop
          }
        }
      );

      const x = await open('manual');
      const element = x.element;
      element.style.overflowY = 'auto';
      Object.defineProperty(element, 'clientHeight', { get: () => sizes.clientHeight });
      Object.defineProperty(element, 'scrollHeight', { get: () => sizes.scrollHeight });
      return { x, frame: x.one('.dbx-editor-frame'), scroller: sizes };
    }

    async function remeasure(x: TestEditorPage): Promise<void> {
      measure?.();
      await x.settle();
    }

    beforeEach(() => {
      measure = undefined;
      rects = { '.dbx-editor-frame-canvas': new DOMRect(0, 50, 700, 900), '.dbx-editor-frame-panel': new DOMRect(712, 50, 300, 400), '.dbx-editor-bar-messages': new DOMRect(712, 50, 300, 40) };
    });

    afterEach(() => vi.unstubAllGlobals());

    it('should tell whether the panel is beside the page or under it', async () => {
      const { x, frame } = await openInScroller({ clientHeight: 0, scrollHeight: 0 });
      const sizes = () => [frame.classList.contains('dbx-editor-frame-stacked'), ...['messages-height', 'panel-width'].map((y) => frame.style.getPropertyValue(`--dbx-editor-${y}-current`))];
      await remeasure(x);
      expect(sizes()).toEqual([false, '40px', '300px']); // the panel makes room for the messages, which are as wide

      rects['.dbx-editor-frame-panel'] = new DOMRect(0, 960, 700, 400);
      await remeasure(x);
      expect(sizes()).toEqual([true, '0px', '700px']);
    });

    it('should measure what scrolls around it, once that did scroll', async () => {
      const { x, frame, scroller } = await openInScroller({ clientHeight: 600, scrollHeight: 600 });
      const view = () => frame.style.getPropertyValue('--dbx-editor-view-height-current');
      await remeasure(x);
      expect(view()).toBe(''); // it may as well grow with what is in it

      scroller.scrollHeight = 2000;
      await remeasure(x);
      expect(view()).toBe('600px');

      scroller.scrollHeight = 600; // the panel fits now
      await remeasure(x);
      expect(view()).toBe('600px');
    });

    it('should scroll the panel to the tools of another selection, but not away from somebody in it', async () => {
      const { x } = await openInScroller({ clientHeight: 0, scrollHeight: 0 });
      const panel = x.one('.dbx-editor-frame-panel');
      const scrollAndSelect = async (section: string) => {
        panel.scrollTop = 500;
        x.session.setSelection([section]);
        await x.settle();
        return panel.scrollTop;
      };

      rects['.dbx-editor-tool-panel'] = new DOMRect(712, -450, 300, 200);
      expect(await scrollAndSelect('b')).toBe(0);
      expect(await scrollAndSelect('b')).toBe(500); // the same one again

      x.one('.field').focus();
      expect(await scrollAndSelect('a')).toBe(500);

      x.one('.field').blur();
      rects['.dbx-editor-tool-panel'] = new DOMRect(712, 60, 300, 200);
      expect(await scrollAndSelect('b')).toBe(500); // it is in sight

      rects['.dbx-editor-tool-panel'] = new DOMRect(712, -450, 300, 200);
      rects['.dbx-editor-frame-panel'] = new DOMRect(0, 960, 700, 400);
      await remeasure(x);
      expect(await scrollAndSelect('a')).toBe(500); // under the page nothing scrolls
    });
  });

  // MARK: Bar
  describe('<dbx-editor-bar>', () => {
    it('should name what Undo and Redo do', async () => {
      const x = await open('manual');
      expect([x.button('Undo')?.disabled, x.button('Redo')?.disabled]).toEqual([true, true]);
      await commitText(x, 'b', 'B1');
      await x.settle();
      expect(x.button('Undo')?.getAttribute('aria-label')).toBe('Undo Edit b');
      await x.press('Undo Edit b');
      expect(x.text('#b')).toBe('B More');
      await x.press('Redo Edit b');
      expect(x.text('#b')).toBe('B1 More');
    });

    it('should count what is unsaved and save it with the text of the app', async () => {
      const x = await open('manual');
      expect(x.button('Publish')?.disabled).toBe(true);
      await commitText(x, 'b', 'B1');
      await commitText(x, 'e', 'E1');
      await x.settle();
      expect(x.text('.dbx-editor-bar-status')).toContain('2 unsaved changes');
      await x.press('Publish');
      expect(x.server.writes).toBe(1);
      expect(x.text('.dbx-editor-bar-status')).toMatch(/^Saved at /);
    });

    it('should have no save button when each change is saved', async () => {
      const x = await open('each');
      x.server.saveMs = 40;
      expect(x.button('Publish')).toBeUndefined();
      const saved = commitText(x, 'b', 'B1');
      await x.settle(10);
      expect(x.text('.dbx-editor-bar-status')).toContain('Saving…');
      await saved;
      await x.settle();
      expect(x.text('.dbx-editor-bar-status')).not.toContain('Saving…');
    });

    it.each<DbxEditorSaveMode>(['manual', 'each'])('should show a save that failed and try it again in %s mode', async (mode) => {
      const x = await open(mode);
      x.server.troubles.push('fail-before');
      await commitText(x, 'b', 'B1');
      await x.session.save();

      if (mode === 'each') {
        x.server.troubles.push('fail-before');
        await x.session.save();
      }

      await x.settle();

      if (x.session.statusSignal().save === 'failed') {
        expect(x.text('.dbx-editor-bar-error')).toContain('offline');
        await x.press('Retry');
      }

      expect(x.element.querySelector('.dbx-editor-bar-error')).toBeNull();
      expect(x.server.page.sections.find((y) => y.id === 'b')?.slots['text']).toBe('B1');
    });

    it('should say who saved last, and what a change went over', async () => {
      const x = await open('manual');
      await commitText(x, 'b', 'B1');
      x.server.editByOther([setTestText('b', 'Ana')]);
      await x.settle();
      expect(x.text('.dbx-editor-bar-status')).toMatch(/Saved at .* by ana$/);
      expect(x.text('.dbx-editor-bar-replaced .dbx-editor-bar-message-text')).toMatch(/^Your change went over an edit ana saved at .*\. Undo brings it back\.$/);
      await x.press('Undo Edit b');
      expect(x.text('#b')).toBe('Ana More');
      expect(x.element.querySelector('.dbx-editor-bar-replaced')).toBeNull();
    });

    it('should put away what only informs, until it goes over something else', async () => {
      const x = await open('manual');
      const messages = () => x.element.querySelectorAll('.dbx-editor-bar-replaced').length;
      await commitText(x, 'b', 'B1');
      x.server.editByOther([setTestText('b', 'Ana')]);
      await x.settle();
      expect(messages()).toBe(1);

      await x.press('Put this message away');
      expect([messages(), x.session.statusSignal().replaced.length]).toEqual([0, 1]);

      x.server.editByOther([setTestText('b', 'Ana again')]);
      await x.settle();
      expect(messages()).toBe(1);
    });

    it('should say everything that is cut off in a title', async () => {
      const x = await open('manual');
      await commitText(x, 'b', 'B1');
      await x.session.save();
      await commitText(x, 'b', 'B2');
      await x.settle();
      expect(x.one('.dbx-editor-bar-status').title).toMatch(/^1 unsaved change, Saved at /);
    });
  });

  // MARK: Leaving
  describe('leaving', () => {
    function isTabHeld(): boolean {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }

    it('should warn before the tab closes only while something is unsaved', async () => {
      const add = vi.spyOn(window, 'addEventListener');
      const x = await open('manual');
      const listens = () => add.mock.calls.filter(([type]) => type === 'beforeunload').length;
      expect([listens(), isTabHeld()]).toEqual([0, false]);

      await commitText(x, 'b', 'B1');
      await x.settle();
      expect([listens(), isTabHeld()]).toEqual([1, true]);

      await x.session.save();
      await x.settle();
      expect(isTabHeld()).toBe(false);
    });

    it('should warn for an open draft too', async () => {
      const x = await open('each');
      const draft = x.session.beginDraft();
      await x.settle();
      expect(isTabHeld()).toBe(true);
      draft.cancel();
      await x.settle();
      expect(isTabHeld()).toBe(false);
    });

    it('should let a page change through when nothing is unsaved', async () => {
      const x = await open('manual');
      expect(await x.transitions.leave()).toBe(true);
    });

    it('should ask before a page change in manual mode, after a save too', async () => {
      const x = await open('manual');
      const openDialog = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of('stay'), close: () => undefined } as never);
      await commitText(x, 'b', 'B1');
      await x.settle();
      await x.press('Publish');
      expect(await x.transitions.leave()).toBe(true);

      await commitText(x, 'b', 'B2');
      await x.settle();
      expect(await x.transitions.leave()).toBe(false);
      expect(openDialog).toHaveBeenCalledTimes(1);
    });

    it('should save and go on when each change is saved', async () => {
      const x = await open('each');
      const openDialog = vi.spyOn(TestBed.inject(MatDialog), 'open');
      x.session.beginDraft().update([setTestText('b', 'B1')]);
      await x.settle();
      expect(await x.transitions.leave()).toBe(true);
      expect(x.server.page.sections.find((y) => y.id === 'b')?.slots['text']).toBe('B1');
      expect(openDialog).not.toHaveBeenCalled();
    });

    it('should ask when the save before a page change does not get through', async () => {
      const x = await open('each');
      const openDialog = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of('stay'), close: () => undefined } as never);
      x.server.troubles.push('fail-before', 'fail-before', 'fail-before');
      x.session.beginDraft().update([setTestText('b', 'B1')]);
      await x.settle();
      expect(await x.transitions.leave()).toBe(false);
      expect(openDialog).toHaveBeenCalledTimes(1);
    });
  });

  // MARK: Tools
  describe('<dbx-editor-tool-panel>', () => {
    it('should show the tools that take the selection', async () => {
      const x = await open('manual');
      expect(x.text('.dbx-editor-tool-panel')).toBe('Select something on the page.');
      await x.click('#b');
      expect([x.button('Hide') != null, x.button('Break') != null]).toEqual([true, false]);
      await x.click('#row');
      expect(x.button('Hide')).toBeUndefined();
    });

    it('should make one change of a button', async () => {
      const x = await open('manual');
      x.session.setSelection(['b', 'e']);
      await x.settle();
      await x.press('Hide');
      expect(x.session.statusSignal().unsaved).toEqual([
        {
          type: 'edit',
          by: 'person',
          label: 'Hide',
          edits: [
            { op: 'section.hide', section: 'b', hidden: true },
            { op: 'section.hide', section: 'e', hidden: true }
          ]
        }
      ]);
    });

    it('should show two tools with one name, each with its own edits', async () => {
      const x = await open('manual', {
        tools: [
          { name: 'section.set', label: 'Say yes', kinds: ['text'], edits: () => [setTestText('b', 'Yes')] },
          { name: 'section.set', label: 'Say no', kinds: ['text', 'heading'], edits: () => [setTestText('b', 'No')] }
        ]
      });
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await x.click('#b');
      await x.press('Say no');
      expect([x.text('#b'), x.button('Say yes') != null, error.mock.calls, warn.mock.calls]).toEqual(['No More', true, [], []]);
    });

    it('should show the sentence of a refusal at its button, until something else is selected', async () => {
      const x = await open('manual');
      x.session.setSelection(['a']);
      await x.settle();
      await x.press('Break');
      expect(x.element.querySelectorAll('.dbx-editor-tool-button dbx-error-view')).toHaveLength(1);
      await x.click('#b');
      await x.click('#a');
      expect(x.element.querySelectorAll('.dbx-editor-tool-button dbx-error-view')).toHaveLength(0);
    });

    it('should make a component anew for each selection', async () => {
      const made: string[] = [];

      @Component({ template: '<p class="custom">Custom</p>', changeDetection: ChangeDetectionStrategy.OnPush })
      class TestToolComponent {
        constructor() {
          made.push(
            inject(DbxEditorSession)
              .selectionSignal()
              .map((x) => x.address)
              .join()
          );
        }
      }

      const x = await open('manual', { tools: [{ name: 'custom', label: 'Custom', kinds: ['text'], component: { componentClass: TestToolComponent } }] });
      await x.click('#b');
      await commitText(x, 'b', 'B1');
      await x.settle();
      await x.click('#e');
      expect(made).toEqual(['b', 'e']);
      expect(x.text('.custom')).toBe('Custom');
    });
  });

  describe('a tool that shows nothing', () => {
    const isTextShown = signal(false);
    let style: HTMLStyleElement;

    beforeEach(() => {
      const { css } = compileString(`@use 'editor'; @include editor.core();`, { loadPaths: [EDITOR_STYLE_PATH] });
      isTextShown.set(false);
      style = document.head.appendChild(document.createElement('style'));
      style.textContent = css;
    });

    afterEach(() => style.remove());

    it('should take no place in the panel, until it has something to show', async () => {
      @Component({
        template: `
          @if (isTextShown()) {
            <p>Now there is</p>
          }
        `
      })
      class TestEmptyToolComponent {
        readonly isTextShown = isTextShown;
      }

      @Component({
        template: `
          Only a text
        `
      })
      class TestTextToolComponent {}

      const x = await open('manual', {
        tools: [
          { name: 'empty', label: 'Empty', kinds: ['text'], component: { componentClass: TestEmptyToolComponent } },
          { name: 'text', label: 'Text', kinds: ['text'], component: { componentClass: TestTextToolComponent } }
        ]
      });
      await x.click('#b');
      const shown = () => Array.from(x.element.querySelectorAll('.dbx-editor-tool-component'), (y) => [y.getAttribute('aria-label'), getComputedStyle(y).display !== 'none']);
      expect(shown()).toEqual([
        ['Empty', false],
        ['Text', true]
      ]);

      isTextShown.set(true);
      await x.settle();
      expect(shown()).toEqual([
        ['Empty', true],
        ['Text', true]
      ]);
    });
  });

  // MARK: Lists
  describe('<dbx-editor-entry-list>', () => {
    it('should accept, decline and take back', async () => {
      const x = await open('manual');
      x.server.editByOther([setTestText('b', 'B by agent')], 'claude', true);
      x.server.editByOther([setTestText('e', 'E by agent')], 'claude', true);
      x.server.editByOther([setTestText('a', 'A by ana')]);
      await x.settle();
      expect(x.element.querySelectorAll('.dbx-editor-entry-list-pending .dbx-editor-row')).toHaveLength(2);
      expect(x.text('.dbx-editor-entry-list-pending')).toContain('By claude at');
      expect(x.text('.dbx-editor-entry-list-pending')).toContain('B by agent');

      await x.press('Accept');
      expect(x.text('#b')).toBe('B by agent More');
      expect(x.text('.dbx-editor-entry-list-pending')).toContain('Not saved yet');
      expect(x.element.querySelectorAll('.dbx-editor-entry-list-pending button')).toHaveLength(2); // of the other one

      await x.press('Decline');
      expect(x.server.pending).toHaveLength(1);
      expect(x.text('.dbx-editor-entry-list-recent')).toContain('Declined');

      const undo = x.one('.dbx-editor-entry-list-recent button');
      expect(undo.getAttribute('aria-label')).toBe('Undo section.set');
      undo.click();
      await x.settle();
      expect(x.text('#a > span')).toBe('A');
    });

    it('should say what an entry replaced', async () => {
      const x = await open('manual');
      await commitText(x, 'b', 'B1');
      x.server.editByOther([setTestText('b', 'Ana')]);
      await x.settle();
      await x.press('Publish');
      expect(x.text('.dbx-editor-entry-list-recent')).toMatch(/Replaced an edit ana saved at/);
    });
  });

  describe('<dbx-editor-problem-list>', () => {
    it('should keep what was typed until it is discarded', async () => {
      const x = await open('manual');
      expect(x.text('.dbx-editor-problem-list')).toBe('');
      await commitText(x, 'b', 'typed with care');
      x.server.editByOther([{ op: 'section.remove', section: 'b' }]);
      await x.settle();
      expect(x.text('.dbx-editor-problem-list-title')).toBe('1 change does not fit any more');
      expect(x.text('.dbx-editor-problem-list .dbx-editor-row')).toContain('typed with care');
      await x.press('Discard Edit b');
      expect(x.text('.dbx-editor-problem-list')).toBe('');
    });
  });

  // MARK: Accessibility
  it.each<DbxEditorSaveMode>(['manual', 'each'])('should have no accessibility violations in %s mode', async (mode) => {
    const x = await open(mode);
    // both come from dbx-list itself: its host is a `list` with no list items in it, and each one brings a `navigation` landmark with no name
    const options = { rules: { 'aria-required-children': { enabled: false }, 'landmark-unique': { enabled: false } } };
    await expectNoA11yViolations(x.element, options);

    await commitText(x, 'b', 'B1');
    x.server.editByOther([setTestText('e', 'E1')], 'claude', true);
    x.server.editByOther([{ op: 'section.remove', section: 'b' }]);
    x.session.setSelection(['a']);
    await x.settle();
    await x.press('Break');
    await expectNoA11yViolations(x.element, options);
  });
});
