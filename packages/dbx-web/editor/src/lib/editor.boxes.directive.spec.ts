import { Component, computed, provideZonelessChangeDetection, signal, viewChild } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { DbxLayoutBoxesCanvasComponent, type DbxLayoutBoxesValue } from '@dereekb/dbx-web/layout-boxes';
import { type Maybe } from '@dereekb/util';
import { afterEach, describe, expect, it } from 'vitest';
import { setTestText, TEST_PAGE, type TestEdit, type TestPage, testPageText, type TestUndo } from '../test/page';
import { TestServer, type TestSource, type TestSourceInput, waitMs } from '../test/server';
import { type DbxEditorRefusal } from './editor';
import { type DbxEditorBoxesConfig, DbxEditorBoxesDirective } from './editor.boxes.directive';
import { DbxEditorCanvas } from './editor.canvas';
import { DbxEditorDirective } from './editor.directive';
import { DbxEditorSelectableDirective } from './editor.selectable.directive';
import { type DbxEditorSession } from './editor.session';

/**
 * The boxes of the test page: the left edge of each is the text of its section, in hundredths. The box of the section `a` has the id `box-a`. Far to the right the page refuses it.
 */
const BOXES: DbxEditorBoxesConfig<TestPage, TestEdit> = {
  editsOf: (_page, { id, box }) => [setTestText(box.x > 0.8 ? 'nope' : id.slice(4), `${Math.round(box.x * 100)}`)],
  labelOf: (_page, id) => `Move ${id}`,
  addressOf: (id) => (id === 'box-none' ? undefined : id.slice(4))
};

function boxesOf(page: Maybe<TestPage>): DbxLayoutBoxesValue {
  const ids = page == null ? [] : page.sections.filter((x) => x.slots['text'] != null).map((x) => x.id);
  return [...ids, 'none'].map((id, i) => ({ id: `box-${id}`, box: { x: (Number(testPageText(page, id)) || 0) / 100, y: i / 10, w: 0.1, h: 0.1 }, data: {} }));
}

@Component({
  template: `
    <div [dbxEditor]="source()" #editor="dbxEditor" dbxEditorSaveMode="manual">
      <dbx-layout-boxes-canvas [items]="itemsSignal()" [dbxEditorBoxes]="config"></dbx-layout-boxes-canvas>
      <ul>
        <li class="row" [dbxEditorSelectable]="'row'">Row</li>
        <li class="a" [dbxEditorSelectable]="'a'">A</li>
      </ul>
    </div>
  `,
  imports: [DbxEditorBoxesDirective, DbxEditorDirective, DbxEditorSelectableDirective, DbxLayoutBoxesCanvasComponent]
})
class TestBoxesEditorComponent {
  readonly source = signal<Maybe<TestSource>>(undefined);
  readonly editor = viewChild.required(DbxEditorDirective);
  readonly itemsSignal = computed(() => boxesOf(this.editor().session.documentSignal() as Maybe<TestPage>));
  readonly config = BOXES;
}

@Component({
  template: `
    <dbx-layout-boxes-canvas [items]="items" [dbxEditorBoxes]="config"></dbx-layout-boxes-canvas>
  `,
  imports: [DbxEditorBoxesDirective, DbxLayoutBoxesCanvasComponent]
})
class TestBoxesAloneComponent {
  readonly items = boxesOf(TEST_PAGE);
  readonly config = BOXES;
}

class TestBoxesEditor {
  constructor(
    readonly fixture: ComponentFixture<TestBoxesEditorComponent>,
    readonly server: TestServer
  ) {}

  get session(): DbxEditorSession<TestPage, TestEdit, TestUndo> {
    return this.fixture.componentInstance.editor().session as DbxEditorSession<TestPage, TestEdit, TestUndo>;
  }

  get canvas(): DbxEditorCanvas {
    return this.fixture.debugElement.children[0].injector.get(DbxEditorCanvas);
  }

  get selected(): readonly string[] {
    return this.session.selectionSignal().map((x) => x.address);
  }

  get selectedBox(): Maybe<number> {
    const index = this.boxes.findIndex((x) => x.classList.contains('dbx-layout-boxes-box-selected'));
    return index < 0 ? undefined : index;
  }

  get boxes(): readonly HTMLElement[] {
    return Array.from((this.fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.dbx-layout-boxes-box'));
  }

  one(selector: string): HTMLElement {
    return (this.fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector) as HTMLElement;
  }

  /**
   * The marks on each box, without the common start of their classes.
   *
   * @returns One text for each box.
   */
  get marks(): readonly string[] {
    return this.boxes.map((x) =>
      Array.from(x.classList)
        .filter((y) => y.startsWith('dbx-editor-'))
        .map((y) => y.replace('dbx-editor-selectable-', ''))
        .sort((a, b) => a.localeCompare(b))
        .join(' ')
    );
  }

  async pointer(type: string, target: HTMLElement, clientX: number, more?: PointerEventInit): Promise<void> {
    // a press takes a box by its place, and each box is a tenth lower than the one before
    const clientY = Math.max(0, this.boxes.indexOf(target)) * 10 + 5;
    const init = { clientX, clientY, pointerId: 1, bubbles: true, cancelable: true, ...more };
    target.dispatchEvent(typeof PointerEvent === 'undefined' ? new MouseEvent(type, init) : new PointerEvent(type, init));
    await this.settle();
  }

  async settle(ms = 5): Promise<void> {
    await waitMs(ms);
    await this.fixture.whenStable();
  }
}

describe('[dbxEditorBoxes]', () => {
  const opened: ComponentFixture<unknown>[] = [];

  async function open(input?: TestSourceInput): Promise<TestBoxesEditor> {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const server = new TestServer(TEST_PAGE);
    const fixture = TestBed.createComponent(TestBoxesEditorComponent);
    opened.push(fixture);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentInstance.source.set(server.source(input));
    const x = new TestBoxesEditor(fixture, server);
    await x.settle();
    x.one('dbx-layout-boxes-canvas').getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    return x;
  }

  afterEach(() => {
    opened.splice(0).forEach((x) => {
      x.destroy();
      (x.nativeElement as HTMLElement).remove();
    });
  });

  it('should only show the boxes with no editor around', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(TestBoxesAloneComponent);
    opened.push(fixture);
    await fixture.whenStable();
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('dbx-layout-boxes-canvas') as HTMLElement;
    expect([canvas.classList.contains('dbx-layout-boxes-canvas-readonly'), canvas.querySelectorAll('.dbx-layout-boxes-box').length, canvas.querySelectorAll('[tabindex]').length]).toEqual([true, 5, 0]);
  });

  it('should select what is pressed, and show what is selected elsewhere', async () => {
    const x = await open();
    await x.pointer('pointerdown', x.boxes[1], 5);
    await x.pointer('pointerup', x.boxes[1], 5);
    x.boxes[1].click(); // the click after a press leaves the selection alone
    await x.settle();
    expect([x.selected, x.selectedBox]).toEqual([['b'], 1]);

    x.one('.a').click();
    await x.settle();
    expect([x.selected, x.selectedBox]).toEqual([['a'], 0]);

    x.session.setSelection(['a', 'd']);
    await x.settle();
    expect([x.selected, x.selectedBox, x.marks]).toEqual([['a', 'd'], 2, ['selected', '', '', '', '']]);

    x.session.setSelection(['row']);
    await x.settle();
    expect([x.selected, x.selectedBox]).toEqual([['row'], undefined]); // nothing on the canvas, and still selected

    x.session.setSelection(['b']);
    await x.settle();
    await x.pointer('pointerdown', x.one('dbx-layout-boxes-canvas'), 90);
    expect([x.selected, x.selectedBox]).toEqual([[], undefined]);
  });

  it('should add boxes with Shift, and keep what else is selected beside them', async () => {
    const x = await open();
    const press = async (index: number, more?: PointerEventInit) => {
      await x.pointer('pointerdown', x.boxes[index], 5, more);
      await x.pointer('pointerup', x.boxes[index], 5, more);
    };

    await press(0);
    await press(1, { shiftKey: true });
    expect([x.selected, x.selectedBox, x.marks]).toEqual([['a', 'b'], 1, ['selected', '', '', '', '']]);

    x.session.setSelection(['row', 'a', 'b']);
    await x.settle();
    await press(2, { metaKey: true });
    expect([x.selected, x.selectedBox]).toEqual([['row', 'a', 'b', 'd'], 2]);
    await press(0, { ctrlKey: true });
    expect([x.selected, x.selectedBox]).toEqual([['row', 'b', 'd'], 2]);

    await press(1);
    expect([x.selected, x.selectedBox]).toEqual([['b'], 1]);
  });

  it('should take nothing for a box that stands for nothing', async () => {
    const x = await open();
    await x.pointer('pointerdown', x.boxes[4], 5);
    expect([x.selected, x.selectedBox]).toEqual([[], undefined]);
  });

  it('should mark the box that a press would take, and not what lies on top there', async () => {
    const x = await open();
    await x.session.commit({ edits: [setTestText('b', '30')] });
    await x.settle();
    x.boxes[0].dispatchEvent(new PointerEvent('pointermove', { clientX: 35, clientY: 15, bubbles: true }));
    await x.settle();
    expect(x.canvas.hoveredSignal()).toBe('b');

    // beside it, and still over the same element
    x.one('.dbx-layout-boxes-canvas-stage').dispatchEvent(new PointerEvent('pointermove', { clientX: 90, clientY: 15, bubbles: true }));
    expect(x.canvas.hoveredSignal()).toBeUndefined();
  });

  it('should make a drag one change, and keep the box where it was let go', async () => {
    const x = await open({ applyMs: 15 });
    const [box] = x.boxes;
    await x.pointer('pointerdown', box, 5);
    await x.pointer('pointermove', x.one('dbx-layout-boxes-canvas'), 15);
    expect([x.session.statusSignal().isDrafting, box.style.left]).toEqual([true, '10%']);
    await x.pointer('pointermove', x.one('dbx-layout-boxes-canvas'), 25);
    x.one('dbx-layout-boxes-canvas').dispatchEvent(new PointerEvent('pointerup', { clientX: 25, clientY: 5, pointerId: 1, bubbles: true }));
    await x.fixture.whenStable();
    expect([testPageText(x.session.documentSignal(), 'a'), box.style.left]).not.toEqual(['20', '20%']); // the document is behind
    expect(box.style.left).toBe('20%');

    await x.settle(40);
    const status = x.session.statusSignal();
    expect([testPageText(x.session.documentSignal(), 'a'), box.style.left, status.unsaved.length, status.undo, x.selected]).toEqual(['20', '20%', 1, 'Move box-a', ['a']]);
  });

  it('should add up the steps of a key while the document is behind', async () => {
    const x = await open({ applyMs: 30 });
    const [box] = x.boxes;

    for (let i = 0; i < 4; i += 1) {
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    }

    await x.settle();
    expect(box.style.left).toBe('4%');
    await x.settle(500);
    expect([testPageText(x.session.documentSignal(), 'a'), x.session.statusSignal().unsaved.length]).toEqual(['4', 1]);
  });

  it('should say below the box why it cannot be there', async () => {
    const x = await open();
    const refusals = () => x.canvas.refusalsSignal().map((y) => [y.address, (y.error as DbxEditorRefusal).code, y.element === x.boxes[0]]);
    await x.pointer('pointerdown', x.boxes[0], 5);
    await x.pointer('pointermove', x.one('dbx-layout-boxes-canvas'), 95);
    expect(refusals()).toEqual([['a', 'unknown-section', true]]);

    await x.pointer('pointermove', x.one('dbx-layout-boxes-canvas'), 25);
    expect(refusals()).toEqual([]);
  });

  it('should put a box back when its drag is given up', async () => {
    const x = await open();
    await x.pointer('pointerdown', x.boxes[0], 5);
    await x.pointer('pointermove', x.one('dbx-layout-boxes-canvas'), 15);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await x.settle();
    expect([x.session.statusSignal().isDrafting, x.boxes[0].style.left, x.session.statusSignal().unsaved.length, x.selected]).toEqual([false, '0%', 0, ['a']]);
  });

  it('should mark the box that a proposal would change', async () => {
    const x = await open();
    x.server.editByOther([setTestText('b', '40')], 'claude', true);
    await x.settle();
    const marked = () => Array.from(x.fixture.nativeElement.querySelectorAll('.dbx-layout-boxes-box')).map((y) => (y as Element).classList.contains('dbx-editor-selectable-proposed'));
    expect(marked().filter(Boolean)).toHaveLength(1);

    await x.session.showProposal('e-1');
    await x.settle();
    expect(marked().filter(Boolean)).toHaveLength(1);
    await x.session.decline(x.session.proposalsSignal()[0].entry);
    await x.settle();
    expect(marked().filter(Boolean)).toHaveLength(0);
  });

  it('should mark what was changed here, what somebody else changed, and what the pointer is over', async () => {
    const x = await open();
    await x.session.commit({ edits: [setTestText('b', '30')] });
    await x.settle();
    expect(x.marks).toEqual(['', 'touched', '', '', '']);

    x.server.editByOther([setTestText('e', '40')]);
    await x.settle();
    expect(x.marks).toEqual(['', 'touched', '', 'news touched', '']);

    x.boxes[0].dispatchEvent(new Event('pointerover', { bubbles: true }));
    await x.settle();
    expect([x.marks[0], x.one('.a').classList.contains('dbx-editor-selectable-hovered')]).toEqual(['hovered', true]);
    expect([x.canvas.elementOf('b') === x.boxes[1], x.canvas.partOf(x.boxes[4])]).toEqual([true, undefined]);
  });
});
