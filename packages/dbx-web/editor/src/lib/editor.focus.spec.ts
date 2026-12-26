import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component, inject, provideZonelessChangeDetection, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { type Maybe } from '@dereekb/util';
import { type OpenTestComponentInput, openTestPage, type TestEditorPage } from '../test/component';
import { addTestText, setTestText, TEST_PAGE, type TestEdit, type TestPage, testSectionsIn } from '../test/page';
import { TestServer, type TestSource, waitMs } from '../test/server';
import { DbxEditorDirective } from './editor.directive';
import { DbxEditorFrameComponent } from './editor.frame.component';
import { DbxEditorKeysDirective } from './editor.keys.directive';
import { DbxEditorContainerDirective, DbxEditorSectionDirective } from './editor.section.directive';
import { DbxEditorSelectableDirective } from './editor.selectable.directive';
import { type DbxEditorTool } from './editor.tool';

const TOOLS: readonly DbxEditorTool<TestPage, TestEdit>[] = [
  { name: 'section.hide', label: 'Hide', kinds: ['text'], show: ({ document, selection }) => document.sections.some((x) => x.id === selection[0].address && !x.hidden), edits: ({ selection }) => [{ op: 'section.hide', section: selection[0].address, hidden: true }] },
  { name: 'section.remove', label: 'Remove', kinds: ['heading', 'text'], edits: ({ selection }) => [{ op: 'section.remove', section: selection[0].address }] }
];

function active(): string {
  const { activeElement, body } = document;
  let result = activeElement?.id || activeElement?.className || '';

  if (activeElement == null || activeElement === body) {
    result = 'nothing';
  } else if (activeElement.classList.contains('dbx-editor-frame-page')) {
    result = 'page';
  } else if (activeElement.classList.contains('dbx-editor-frame-panel')) {
    result = 'panel';
  }

  return result;
}

describe('the focus in [dbxEditor]', () => {
  const opened: TestEditorPage[] = [];

  async function open(input?: OpenTestComponentInput): Promise<TestEditorPage> {
    const page = await openTestPage('manual', { tools: TOOLS, ...input });
    opened.push(page);
    return page;
  }

  async function select(x: TestEditorPage, section: string): Promise<void> {
    x.session.setSelection([section]);
    await x.settle();
  }

  async function pressWithFocus(x: TestEditorPage, name: string): Promise<void> {
    x.button(name)?.focus();
    await x.press(name);
  }

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'scrollIntoView' as never).mockImplementation((() => undefined) as never);
  });

  afterEach(() => {
    opened.splice(0).forEach((x) => x.fixture.destroy());
    vi.restoreAllMocks();
  });

  // jsdom has no scrollIntoView
  if ((Element.prototype as Partial<Element>).scrollIntoView == null) {
    Element.prototype.scrollIntoView = () => undefined;
  }

  it('should go to the panel when the button of a tool goes and the same thing is selected', async () => {
    const x = await open();
    await select(x, 'b');
    await pressWithFocus(x, 'Hide');
    expect([x.button('Hide'), active(), x.selected]).toEqual([undefined, 'panel', ['b']]);
  });

  it('should go to the page when nothing is left that is selected', async () => {
    const x = await open();
    await select(x, 'b');
    await pressWithFocus(x, 'Remove');
    expect([active(), x.selected]).toEqual(['page', []]);
  });

  it('should go to what a tool selected', async () => {
    const x = await open();
    await select(x, 'b');
    x.button('Remove')?.focus();
    await x.session.commit({ edits: [addTestText('new')] });
    await select(x, 'new');
    expect(active()).toBe('new');
  });

  it('should go to what is selected when a button of the bar goes', async () => {
    const x = await open();
    await select(x, 'c');
    x.server.troubles.push('fail-before');
    await x.session.commit({ edits: [setTestText('b', 'B1')] });
    await x.session.save();
    await x.settle();
    await pressWithFocus(x, 'Retry');
    expect([x.button('Retry'), active()]).toEqual([undefined, 'c']);
  });

  it('should come back to a button that was disabled while it worked', async () => {
    const x = await open({ applyMs: 40 });
    await x.session.commit({ edits: [setTestText('b', 'B1')] });
    await x.session.commit({ edits: [setTestText('b', 'B2')] });
    await x.settle();
    const undo = x.button('Undo') as HTMLButtonElement;
    undo.focus();
    undo.click();
    await x.settle(15);
    expect(undo.disabled).toBe(true);
    undo.blur(); // a browser does it by itself, jsdom does not
    await x.settle(120);
    expect([undo.disabled, document.activeElement === undo]).toEqual([false, true]);
  });

  it('should stay with an element that is moved, and with a thing that is drawn anew', async () => {
    const x = await open();
    const element = x.one('#e');
    element.focus();
    x.server.editByOther([{ op: 'section.move', section: 'e', before: 'a' }]);
    await x.settle();
    expect([x.layout, active(), x.one('#e') === element]).toEqual(['e a b row(c d)', 'e', true]);

    x.server.editByOther([{ op: 'section.move', section: 'e', container: 'row' }]);
    await x.settle();
    expect([x.layout, active(), x.one('#e') === element]).toEqual(['a b row(c d e)', 'e', false]);
  });

  it('should go to what is selected when the thing itself is gone', async () => {
    const x = await open();
    await select(x, 'd');
    x.one('#b').focus();
    x.server.editByOther([{ op: 'section.remove', section: 'b' }]);
    await x.settle();
    expect(active()).toBe('d');
  });

  it('should leave it alone when somebody pressed beside everything', async () => {
    const x = await open();
    x.one('#b').focus();
    x.one('#b').blur(); // what a browser does before the click
    await x.click('.sections');
    x.server.editByOther([{ op: 'section.remove', section: 'b' }]);
    await x.settle();
    expect(active()).toBe('nothing');
  });

  it('should leave it alone when it is outside of the editor', async () => {
    const x = await open();
    const outside = document.body.appendChild(document.createElement('button'));
    outside.className = 'outside';
    x.one('#b').focus();
    outside.focus();
    x.server.editByOther([{ op: 'section.remove', section: 'b' }]);
    await x.settle();
    expect(active()).toBe('outside');
    outside.remove();
    await x.settle();
    expect(active()).toBe('nothing');
  });

  it('should go along with Escape on the page, and from a tool that goes with it', async () => {
    const x = await open();
    await select(x, 'd');
    x.one('#d').focus();
    await x.key('Escape', undefined, x.one('#d'));
    expect([x.selected, active()]).toEqual([['row'], 'row']);
    await x.key('Escape', undefined, x.one('#row'));
    expect([x.selected, active()]).toEqual([[], 'page']);

    await select(x, 'd');
    const button = x.button('Remove') as HTMLButtonElement;
    button.focus();
    await x.key('Escape', undefined, button);
    expect([x.selected, active()]).toEqual([['row'], 'row']);
  });
});

// MARK: List
/**
 * A part of the panel that asks for the frame, as an app's own part may.
 */
@Component({
  selector: 'dbx-test-in-panel',
  template: ''
})
class TestInPanelComponent {
  readonly frame = inject(DbxEditorFrameComponent, { optional: true });
}

/**
 * Sections that are drawn twice: on the page, and as the rows of a list in the panel. Only the rows can be moved.
 */
@Component({
  template: `
    <dbx-editor-frame [dbxEditor]="source()" #editor="dbxEditor" dbxEditorSaveMode="manual" dbxEditorKeys>
      @for (section of sectionsOf(editor.session.documentSignal()); track section.id) {
        <p [id]="section.id" [dbxEditorSelectable]="section.id">{{ section.id }}</p>
      }
      <div panel>
        <ol class="list" style="overflow-y: auto" dbxEditorContainer>
          @for (section of sectionsOf(editor.session.documentSignal()); track section.id) {
            <li [id]="'row-of-' + section.id" [dbxEditorSection]="section.id">{{ section.id }}</li>
          }
        </ol>
        @if (true) {
          <dbx-test-in-panel></dbx-test-in-panel>
        }
      </div>
    </dbx-editor-frame>
  `,
  imports: [DbxEditorContainerDirective, DbxEditorDirective, DbxEditorFrameComponent, DbxEditorKeysDirective, DbxEditorSectionDirective, DbxEditorSelectableDirective, TestInPanelComponent]
})
class TestListEditorComponent {
  readonly source = signal<Maybe<TestSource>>(undefined);

  sectionsOf(page: unknown) {
    return page == null ? [] : testSectionsIn(page as TestPage);
  }
}

describe('a list of the page in the panel', () => {
  let fixture: ComponentFixture<TestListEditorComponent>;
  let scrollTop = 0;

  const one = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const rows = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li')).map((x) => x.textContent?.trim());
  const editor = () => fixture.debugElement.children[0].injector.get(DbxEditorDirective);

  async function settle(ms = 20): Promise<void> {
    await waitMs(ms);
    await fixture.whenStable();
  }

  /**
   * The list is 60 high and has rows of 40, so one and a half can be seen.
   */
  function rectOf(element: Element): DOMRect {
    let result = new DOMRect();

    if (element.matches('.list')) {
      result = new DOMRect(500, 100, 200, 60);
    } else if (element.matches('li')) {
      result = new DOMRect(500, 100 - scrollTop + 40 * Array.from(element.parentElement?.children ?? []).indexOf(element), 200, 40);
    }

    return result;
  }

  async function scrollTo(top: number): Promise<void> {
    scrollTop = top;
    one('.list')?.dispatchEvent(new Event('scroll'));
    await settle();
  }

  function grip(): Maybe<readonly number[]> {
    const mark = one('.dbx-editor-mark');
    return mark == null ? undefined : [Number.parseFloat(mark.style.top), mark.classList.contains('dbx-editor-mark-inside') ? 1 : 0];
  }

  beforeEach(async () => {
    scrollTop = 0;
    Element.prototype.scrollIntoView ??= () => undefined;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return rectOf(this);
    });
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(TestListEditorComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentInstance.source.set(new TestServer(TEST_PAGE).source());
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
  });

  it('should let what is put into the frame ask for it', () => {
    const inPanel = fixture.debugElement.query((x) => x.componentInstance instanceof TestInPanelComponent).componentInstance as TestInPanelComponent;
    expect(inPanel.frame).toBeInstanceOf(DbxEditorFrameComponent);
  });

  it('should keep the focus on the row that is moved, and not on the thing on the page', async () => {
    one('#row-of-b')?.focus();
    one('#row-of-b')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
    await settle(40);
    expect([rows(), active()]).toEqual([['a', 'row', 'b', 'e'], 'row-of-b']);
  });

  it('should go to the row of what holds it with Escape in the list, and on the page to the one there', async () => {
    editor().session.setSelection(['a/text']);
    await settle();
    one('#row-of-a')?.focus();
    one('#row-of-a')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle();
    expect(active()).toBe('row-of-a');

    editor().session.setSelection(['a/text']);
    one('#b')?.focus();
    one('#b')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle();
    expect(active()).toBe('a');
  });

  it('should have the grip on what can be seen of the row, and none without room for it', async () => {
    editor().session.setSelection(['b']);
    await settle();
    expect(grip()).toEqual([140, 0]); // the upper edge of the second row, with room above it in the list

    await scrollTo(40);
    expect(grip()).toEqual([100, 1]); // at the top of the list

    await scrollTo(50);
    expect(grip()).toEqual([100, 1]); // 30 of it are left

    await scrollTo(55);
    expect(grip()).toBeUndefined();

    await scrollTo(200);
    expect(grip()).toBeUndefined();

    await scrollTo(0);
    expect(grip()).toEqual([140, 0]);
  });
});
