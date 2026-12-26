import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { type Maybe } from '@dereekb/util';
import { expectNoA11yViolations } from '@dereekb/vitest';
import { type DbxLayoutBoxesCanvasSize, type DbxLayoutBoxesItemStyleFunction, type DbxLayoutBoxesValue, type DbxLayoutBoxItem } from './layoutboxes';
import { type DbxLayoutBoxesBoxChange, type DbxLayoutBoxesBoxRef, DbxLayoutBoxesCanvasComponent, type DbxLayoutBoxesCanvasOverlay } from './layoutboxes.canvas.component';

interface TestData {
  readonly kind: 'person' | 'thing';
}

function makeItems(): DbxLayoutBoxesValue<TestData> {
  return [
    { box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, data: { kind: 'person' } },
    { box: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 }, data: { kind: 'thing' } }
  ];
}

@Component({
  template: `
    <dbx-layout-boxes-canvas [items]="items()" [canvas]="canvas()" [imageUrl]="imageUrl()" [itemStyle]="itemStyle()" [readonly]="readonly()" [(selectedIndex)]="selectedIndex" (boxChange)="changes.push($event)"></dbx-layout-boxes-canvas>
  `,
  imports: [DbxLayoutBoxesCanvasComponent]
})
class TestLayoutBoxesCanvasHostComponent {
  readonly items = signal<DbxLayoutBoxesValue<TestData>>(makeItems());
  readonly canvas = signal<Maybe<DbxLayoutBoxesCanvasSize>>(undefined);
  readonly imageUrl = signal<Maybe<string>>(undefined);
  readonly itemStyle = signal<Maybe<DbxLayoutBoxesItemStyleFunction<TestData>>>(undefined);
  readonly readonly = signal<Maybe<boolean>>(undefined);
  readonly selectedIndex = signal<Maybe<number>>(undefined);
  readonly changes: DbxLayoutBoxesBoxChange[] = [];
}

type TestCanvasEvent = ['move' | 'change', DbxLayoutBoxesBoxChange] | ['cancel', DbxLayoutBoxesBoxRef];

@Component({
  template: `
    <dbx-layout-boxes-canvas [items]="items()" [(selectedIndex)]="selectedIndex" [(selectedId)]="selectedId" (boxMove)="events.push(['move', $event])" (boxChange)="events.push(['change', $event])" (boxCancel)="events.push(['cancel', $event])"></dbx-layout-boxes-canvas>
  `,
  imports: [DbxLayoutBoxesCanvasComponent]
})
class TestLayoutBoxesCanvasEventsHostComponent {
  readonly items = signal<DbxLayoutBoxesValue<TestData>>([]);
  readonly selectedIndex = signal<Maybe<number>>(undefined);
  readonly selectedId = signal<Maybe<string>>(undefined);
  readonly events: TestCanvasEvent[] = [];
}

const ITEM_A: DbxLayoutBoxItem<TestData> = { id: 'a', box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, data: { kind: 'person' } };
const ITEM_B: DbxLayoutBoxItem<TestData> = { id: 'b', box: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 }, data: { kind: 'thing' } };
const ITEM_C: DbxLayoutBoxItem<TestData> = { id: 'c', box: { x: 0.7, y: 0.1, w: 0.2, h: 0.2 }, data: { kind: 'thing' } };

function makePointerEvent(type: string, clientX: number, clientY: number, pointerId = 1): Event {
  const init = { clientX, clientY, pointerId, bubbles: true, cancelable: true };
  return typeof PointerEvent === 'undefined' ? new MouseEvent(type, init) : new PointerEvent(type, init);
}

describe('DbxLayoutBoxesCanvasComponent', () => {
  let fixture: ComponentFixture<TestLayoutBoxesCanvasHostComponent>;
  let host: TestLayoutBoxesCanvasHostComponent;

  function canvasElement(): HTMLElement {
    return fixture.debugElement.query(By.css('.dbx-layout-boxes-canvas')).nativeElement as HTMLElement;
  }

  function boxElements(): HTMLElement[] {
    return fixture.debugElement.queryAll(By.css('.dbx-layout-boxes-box')).map((x) => x.nativeElement as HTMLElement);
  }

  function stubCanvasRect(): void {
    canvasElement().getBoundingClientRect = () => ({ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TestLayoutBoxesCanvasHostComponent],
      providers: [provideZonelessChangeDetection()]
    });

    fixture = TestBed.createComponent(TestLayoutBoxesCanvasHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
  });

  describe('rendering', () => {
    it('should render one numbered box per item at its percentage position', () => {
      const boxes = boxElements();
      expect(boxes.length).toBe(2);
      expect(boxes[0].style.left).toBe('10%');
      expect(boxes[0].style.top).toBe('10%');
      expect(boxes[0].style.width).toBe('20%');
      expect(boxes[0].style.height).toBe('20%');
      expect(boxes[1].style.left).toBe('50%');
      expect(boxes[0].querySelector('.dbx-layout-boxes-box-number')?.textContent?.trim()).toBe('1');
      expect(boxes[1].querySelector('.dbx-layout-boxes-box-number')?.textContent?.trim()).toBe('2');
    });

    it('should set the canvas ratio token from the canvas size', () => {
      host.canvas.set({ width: 16, height: 9 });
      fixture.detectChanges();
      const ratio = Number.parseFloat(canvasElement().style.getPropertyValue('--dbx-layout-boxes-canvas-ratio-current'));
      expect(ratio).toBeCloseTo(16 / 9, 5);
    });

    it('should render the image when an image url is set', () => {
      expect(fixture.debugElement.query(By.css('.dbx-layout-boxes-canvas-image'))).toBeNull();
      host.imageUrl.set('https://example.com/picture.png');
      fixture.detectChanges();
      const image = fixture.debugElement.query(By.css('.dbx-layout-boxes-canvas-image'));
      expect(image).not.toBeNull();
      expect((image.nativeElement as HTMLImageElement).getAttribute('alt')).toBe('');
    });
  });

  describe('handles and readonly', () => {
    it('should render four handles on the selected box only', () => {
      host.selectedIndex.set(0);
      fixture.detectChanges();
      const boxes = boxElements();
      expect(boxes[0].querySelectorAll('.dbx-layout-boxes-handle').length).toBe(4);
      expect(boxes[1].querySelectorAll('.dbx-layout-boxes-handle').length).toBe(0);
      expect(boxes[0].classList.contains('dbx-layout-boxes-box-selected')).toBe(true);
    });

    it('should render no handles or tabindex when readonly, and ignore pointerdown', () => {
      host.readonly.set(true);
      host.selectedIndex.set(0);
      fixture.detectChanges();
      stubCanvasRect();
      const boxes = boxElements();
      expect(boxes[0].querySelectorAll('.dbx-layout-boxes-handle').length).toBe(0);
      expect(boxes[0].getAttribute('tabindex')).toBeNull();

      boxes[1].dispatchEvent(makePointerEvent('pointerdown', 120, 60));
      boxes[1].dispatchEvent(makePointerEvent('pointermove', 140, 70));
      boxes[1].dispatchEvent(makePointerEvent('pointerup', 140, 70));
      fixture.detectChanges();

      expect(host.selectedIndex()).toBe(0);
      expect(host.changes.length).toBe(0);
    });
  });

  describe('drag', () => {
    it('should move a box and emit the change on drop', () => {
      stubCanvasRect();
      const box = boxElements()[0];
      box.dispatchEvent(makePointerEvent('pointerdown', 20, 20));
      box.dispatchEvent(makePointerEvent('pointermove', 40, 30));
      fixture.detectChanges();
      expect(boxElements()[0].style.left).toBe('20%');

      box.dispatchEvent(makePointerEvent('pointerup', 40, 30));
      fixture.detectChanges();

      expect(host.selectedIndex()).toBe(0);
      expect(host.changes).toEqual([{ index: 0, box: { x: 0.2, y: 0.2, w: 0.2, h: 0.2 } }]);
    });

    it('should not emit when the box did not move', () => {
      stubCanvasRect();
      const box = boxElements()[0];
      box.dispatchEvent(makePointerEvent('pointerdown', 20, 20));
      box.dispatchEvent(makePointerEvent('pointerup', 20, 20));
      expect(host.changes.length).toBe(0);
    });

    it('should resize a box from a corner handle', () => {
      host.selectedIndex.set(0);
      fixture.detectChanges();
      stubCanvasRect();
      const handle = boxElements()[0].querySelector('.dbx-layout-boxes-handle-se') as HTMLElement;
      handle.dispatchEvent(makePointerEvent('pointerdown', 60, 30));
      handle.dispatchEvent(makePointerEvent('pointermove', 80, 40));
      handle.dispatchEvent(makePointerEvent('pointerup', 80, 40));
      expect(host.changes).toEqual([{ index: 0, box: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 } }]);
    });
  });

  describe('keyboard', () => {
    function keydown(index: number, init: KeyboardEventInit): void {
      boxElements()[index].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    }

    it('should nudge a box with the arrow keys', () => {
      keydown(1, { key: 'ArrowRight' });
      expect(host.changes).toEqual([{ index: 1, box: { x: 0.51, y: 0.5, w: 0.2, h: 0.2 } }]);
      expect(host.selectedIndex()).toBe(1);
    });

    it('should step further with Shift', () => {
      keydown(1, { key: 'ArrowUp', shiftKey: true });
      expect(host.changes[0].box.y).toBe(0.45);
    });

    it('should resize with Alt', () => {
      keydown(1, { key: 'ArrowDown', altKey: true });
      expect(host.changes[0].box).toEqual({ x: 0.5, y: 0.5, w: 0.2, h: 0.21 });
    });

    it('should ignore other keys', () => {
      keydown(1, { key: 'Enter' });
      expect(host.changes.length).toBe(0);
    });
  });

  describe('selection', () => {
    it('should clear the selection on a pointerdown on the empty canvas', () => {
      host.selectedIndex.set(1);
      fixture.detectChanges();
      canvasElement().dispatchEvent(makePointerEvent('pointerdown', 190, 5));
      expect(host.selectedIndex()).toBeUndefined();
    });

    it('should select a box when it is focused', () => {
      boxElements()[1].dispatchEvent(new FocusEvent('focus'));
      expect(host.selectedIndex()).toBe(1);
    });
  });

  describe('styling', () => {
    it('should apply the item style classes and color to the box', () => {
      host.itemStyle.set((item) => ({ cssClasses: [`test-box-${item.data.kind}`], color: item.data.kind === 'person' ? 'primary' : 'accent' }));
      fixture.detectChanges();
      const boxes = boxElements();
      expect(boxes[0].classList.contains('dbx-layout-boxes-box')).toBe(true);
      expect(boxes[0].classList.contains('test-box-person')).toBe(true);
      expect(boxes[0].classList.contains('dbx-color')).toBe(true);
      expect(boxes[1].classList.contains('test-box-thing')).toBe(true);
    });
  });
});

describe('DbxLayoutBoxesCanvasComponent drags and ids', () => {
  let fixture: ComponentFixture<TestLayoutBoxesCanvasEventsHostComponent>;
  let host: TestLayoutBoxesCanvasEventsHostComponent;

  function canvasElement(): HTMLElement {
    return fixture.debugElement.query(By.css('.dbx-layout-boxes-canvas')).nativeElement as HTMLElement;
  }

  function boxElements(): HTMLElement[] {
    return Array.from(canvasElement().querySelectorAll<HTMLElement>('.dbx-layout-boxes-box'));
  }

  function setItems(items: DbxLayoutBoxesValue<TestData>): void {
    host.items.set(items);
    fixture.detectChanges();
  }

  function pointer(target: HTMLElement, type: string, clientX: number, clientY: number, pointerId?: number): void {
    target.dispatchEvent(makePointerEvent(type, clientX, clientY, pointerId));
    fixture.detectChanges();
  }

  function pressEscape(): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  function eventTypes(): string[] {
    return host.events.map((x) => x[0]);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TestLayoutBoxesCanvasEventsHostComponent],
      providers: [provideZonelessChangeDetection()]
    });

    fixture = TestBed.createComponent(TestLayoutBoxesCanvasEventsHostComponent);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    setItems([ITEM_A, ITEM_B]);
    canvasElement().getBoundingClientRect = () => ({ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
  });

  describe('every move', () => {
    it('should emit each step that changed the box, then the change on release', () => {
      const box = boxElements()[0];
      pointer(box, 'pointerdown', 20, 20);
      pointer(box, 'pointermove', 40, 20);
      pointer(box, 'pointermove', 40, 20);
      pointer(box, 'pointermove', 60, 30);
      expect(host.events).toEqual([
        ['move', { index: 0, id: 'a', box: { x: 0.2, y: 0.1, w: 0.2, h: 0.2 } }],
        ['move', { index: 0, id: 'a', box: { x: 0.3, y: 0.2, w: 0.2, h: 0.2 } }]
      ]);

      pointer(box, 'pointerup', 60, 30);
      expect(host.events.at(-1)).toEqual(['change', { index: 0, id: 'a', box: { x: 0.3, y: 0.2, w: 0.2, h: 0.2 } }]);
      expect(eventTypes()).toEqual(['move', 'move', 'change']);
    });

    it('should emit the steps of a resize', () => {
      host.selectedIndex.set(0);
      fixture.detectChanges();
      const handle = boxElements()[0].querySelector('.dbx-layout-boxes-handle-se') as HTMLElement;
      pointer(handle, 'pointerdown', 60, 30);
      pointer(handle, 'pointermove', 80, 40);
      expect(host.events).toEqual([['move', { index: 0, id: 'a', box: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 } }]]);
      expect(canvasElement().style.cursor).toBe('nwse-resize');
    });

    it('should end a drag that is dropped where it began with a cancel', () => {
      const box = boxElements()[0];
      pointer(box, 'pointerdown', 20, 20);
      pointer(box, 'pointermove', 40, 20);
      pointer(box, 'pointermove', 20, 20);
      pointer(box, 'pointerup', 20, 20);
      expect(eventTypes()).toEqual(['move', 'move', 'cancel']);
    });

    it('should emit nothing for a press that never moved the box', () => {
      const box = boxElements()[0];
      pointer(box, 'pointerdown', 20, 20);
      pointer(box, 'pointerup', 20, 20);
      expect(host.events).toEqual([]);
      expect(host.selectedId()).toBe('a');
    });
  });

  describe('cancel', () => {
    function beginDrag(): HTMLElement {
      const box = boxElements()[0];
      pointer(box, 'pointerdown', 20, 20);
      pointer(box, 'pointermove', 40, 20);
      expect(boxElements()[0].style.left).toBe('20%');
      return box;
    }

    it('should put the box back on Escape, and keep that Escape to itself', () => {
      const seen: string[] = [];
      const listener = () => seen.push('window');
      window.addEventListener('keydown', listener);

      const box = beginDrag();
      const event = pressEscape();
      window.removeEventListener('keydown', listener);

      expect(event.defaultPrevented).toBe(true);
      expect(seen).toEqual([]);
      expect(boxElements()[0].style.left).toBe('10%');
      expect(host.events.at(-1)).toEqual(['cancel', { index: 0, id: 'a' }]);

      // the pointer is still down, and what it does now belongs to no drag
      pointer(box, 'pointermove', 80, 40);
      pointer(box, 'pointerup', 80, 40);
      expect(eventTypes()).toEqual(['move', 'cancel']);
      expect(boxElements()[0].style.left).toBe('10%');
    });

    it('should leave Escape alone when nothing is dragged', () => {
      const seen: string[] = [];
      const listener = () => seen.push('window');
      window.addEventListener('keydown', listener);
      const before = pressEscape();
      const box = beginDrag();
      pointer(box, 'pointerup', 40, 20);
      const after = pressEscape();
      window.removeEventListener('keydown', listener);

      expect(before.defaultPrevented).toBe(false);
      expect(after.defaultPrevented).toBe(false);
      expect(seen.length).toBe(2);
      expect(eventTypes()).toEqual(['move', 'change']);
    });

    it.each(['pointercancel', 'lostpointercapture'])('should drop a drag that ends in a %s', (type) => {
      const box = beginDrag();
      pointer(box, type, 40, 20);
      expect(eventTypes()).toEqual(['move', 'cancel']);
      expect(boxElements()[0].style.left).toBe('10%');
    });

    it('should not cancel after a release, when the pointer capture ends', () => {
      const box = beginDrag();
      pointer(box, 'pointerup', 40, 20);
      pointer(box, 'lostpointercapture', 40, 20);
      expect(eventTypes()).toEqual(['move', 'change']);
    });

    it('should only follow the pointer that began the drag', () => {
      const box = beginDrag();
      pointer(boxElements()[1], 'pointerdown', 120, 60, 2);
      pointer(canvasElement(), 'pointerdown', 190, 5, 2);
      pointer(box, 'pointermove', 100, 50, 2);
      pointer(box, 'pointerup', 100, 50, 2);
      pointer(box, 'pointercancel', 100, 50, 2);
      expect(eventTypes()).toEqual(['move']);
      expect(host.selectedId()).toBe('a');

      pointer(box, 'pointerup', 40, 20);
      expect(host.events.at(-1)).toEqual(['change', { index: 0, id: 'a', box: { x: 0.2, y: 0.1, w: 0.2, h: 0.2 } }]);
    });

    it('should ignore the arrow keys during a drag', () => {
      const box = beginDrag();
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      expect(eventTypes()).toEqual(['move']);
    });

    it('should stop listening when it is destroyed during a drag', () => {
      beginDrag();
      fixture.destroy();
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });
  });

  describe('ids', () => {
    it('should keep a drag on its box while the list is reordered', () => {
      const box = boxElements()[0];
      pointer(box, 'pointerdown', 20, 20);
      pointer(box, 'pointermove', 40, 20);
      setItems([ITEM_C, ITEM_B, ITEM_A]);

      const boxes = boxElements();
      expect(boxes[2]).toBe(box);
      expect(boxes.map((x) => x.style.left)).toEqual(['70%', '50%', '20%']);

      pointer(canvasElement(), 'pointermove', 60, 20);
      pointer(canvasElement(), 'pointerup', 60, 20);
      expect(host.events.at(-1)).toEqual(['change', { index: 2, id: 'a', box: { x: 0.3, y: 0.1, w: 0.2, h: 0.2 } }]);
    });

    it('should drop a drag when its box is removed', () => {
      const box = boxElements()[0];
      pointer(box, 'pointerdown', 20, 20);
      pointer(box, 'pointermove', 40, 20);
      setItems([ITEM_B]);
      expect(host.events.at(-1)).toEqual(['cancel', { index: 0, id: 'a' }]);

      pointer(canvasElement(), 'pointermove', 60, 20);
      pointer(canvasElement(), 'pointerup', 60, 20);
      expect(eventTypes()).toEqual(['move', 'cancel']);
      expect(boxElements()[0].style.left).toBe('50%');
    });

    it('should drop a drag of a box without an id when its place in the list is gone', () => {
      setItems([ITEM_A, { box: ITEM_B.box, data: ITEM_B.data }]);
      const box = boxElements()[1];
      pointer(box, 'pointerdown', 110, 60);
      pointer(box, 'pointermove', 130, 60);
      setItems([ITEM_A]);
      expect(host.events.at(-1)).toEqual(['cancel', { index: 1 }]);
    });

    it('should leave the id out of an event when the box has none', () => {
      setItems([{ box: ITEM_A.box, data: ITEM_A.data }]);
      boxElements()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      const change = host.events[0][1];
      expect('id' in change).toBe(false);
    });
  });

  describe('selection', () => {
    function selectedLabels(): Maybe<string>[] {
      return Array.from(canvasElement().querySelectorAll('.dbx-layout-boxes-box-selected')).map((x) => x.getAttribute('aria-label'));
    }

    it('should select by id and say the index, and the other way around', () => {
      host.selectedId.set('b');
      fixture.detectChanges();
      expect(selectedLabels()).toEqual(['Box 2']);
      expect(host.selectedIndex()).toBe(1);

      host.selectedIndex.set(0);
      fixture.detectChanges();
      expect(selectedLabels()).toEqual(['Box 1']);
      expect(host.selectedId()).toBe('a');

      host.selectedId.set(undefined);
      fixture.detectChanges();
      expect(selectedLabels()).toEqual([]);
      expect(host.selectedIndex()).toBeUndefined();
    });

    it('should set both when a box is focused, and clear both on the empty canvas', () => {
      boxElements()[1].dispatchEvent(new FocusEvent('focus'));
      expect([host.selectedIndex(), host.selectedId()]).toEqual([1, 'b']);
      fixture.detectChanges();
      pointer(canvasElement(), 'pointerdown', 190, 5);
      expect([host.selectedIndex(), host.selectedId()]).toEqual([undefined, undefined]);
    });

    it('should follow the selected box when the list is reordered', () => {
      host.selectedIndex.set(0);
      fixture.detectChanges();
      setItems([ITEM_C, ITEM_B, ITEM_A]);
      expect(selectedLabels()).toEqual(['Box 3']);
      expect([host.selectedIndex(), host.selectedId()]).toEqual([2, 'a']);
    });

    it('should take an index that is set together with new items as it is', () => {
      host.selectedIndex.set(0);
      fixture.detectChanges();
      host.selectedIndex.set(1);
      setItems([ITEM_C, ITEM_B, ITEM_A]);
      expect([host.selectedIndex(), host.selectedId()]).toEqual([1, 'b']);
    });

    it('should select nothing for an id that is not there yet, and the box once it is', () => {
      host.selectedId.set('c');
      fixture.detectChanges();
      expect(selectedLabels()).toEqual([]);
      expect([host.selectedIndex(), host.selectedId()]).toEqual([undefined, 'c']);

      setItems([ITEM_A, ITEM_B, ITEM_C]);
      expect(selectedLabels()).toEqual(['Box 3']);
      expect([host.selectedIndex(), host.selectedId()]).toEqual([2, 'c']);
    });

    it('should clear the index when the selected box is removed', () => {
      host.selectedId.set('a');
      fixture.detectChanges();
      setItems([ITEM_B]);
      expect(selectedLabels()).toEqual([]);
      expect(host.selectedIndex()).toBeUndefined();
    });

    it('should keep the index of a box without an id when the list changes', () => {
      const withoutId = (x: DbxLayoutBoxItem<TestData>) => ({ box: x.box, data: x.data });
      setItems([withoutId(ITEM_A), withoutId(ITEM_B)]);
      host.selectedIndex.set(1);
      fixture.detectChanges();
      setItems([withoutId(ITEM_C), withoutId(ITEM_B), withoutId(ITEM_A)]);
      expect([host.selectedIndex(), host.selectedId()]).toEqual([1, undefined]);
    });
  });

  describe('focus', () => {
    beforeEach(() => {
      document.body.appendChild(fixture.nativeElement);
      setItems([ITEM_A, ITEM_B]);
      boxElements()[0].focus();
      fixture.detectChanges();
    });

    it('should go along when something else selects another box, and to the canvas when none is', () => {
      expect(host.selectedId()).toBe('a');

      host.selectedId.set('b');
      fixture.detectChanges();
      expect(document.activeElement).toBe(boxElements()[1]);

      host.selectedId.set(undefined);
      fixture.detectChanges();
      expect(document.activeElement).toBe(canvasElement());

      host.selectedId.set('a');
      fixture.detectChanges();
      expect(document.activeElement).toBe(canvasElement()); // it is on none of the boxes, so it stays
    });

    it('should stay outside of the canvas', () => {
      boxElements()[0].blur();
      host.selectedId.set('b');
      fixture.detectChanges();
      expect(document.activeElement).toBe(document.body);
      expect(canvasElement().hasAttribute('tabindex')).toBe(false);
    });
  });

  describe('overlay', () => {
    function canvasComponent(): DbxLayoutBoxesCanvasComponent<TestData> {
      return fixture.debugElement.query(By.directive(DbxLayoutBoxesCanvasComponent)).componentInstance as DbxLayoutBoxesCanvasComponent<TestData>;
    }

    it('should draw a box ahead of its item, and go on from there', () => {
      const overlay = signal<DbxLayoutBoxesCanvasOverlay>({ placedBox: { id: 'b', box: { ...ITEM_B.box, x: 0.2 } } });
      canvasComponent().setOverlay(overlay);
      fixture.detectChanges();
      const [boxA, boxB] = fixture.debugElement.queryAll(By.css('.dbx-layout-boxes-box')).map((x) => x.nativeElement as HTMLElement);
      expect([boxA.style.left, boxB.style.left]).toEqual(['10%', '20%']);

      boxB.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      expect(host.events).toEqual([['change', { index: 1, id: 'b', box: { ...ITEM_B.box, x: 0.21 } }]]);

      overlay.set({});
      fixture.detectChanges();
      expect(boxB.style.left).toBe('50%');
    });

    it('should add classes to a box by its id, and take them away', () => {
      const overlay = signal<DbxLayoutBoxesCanvasOverlay>({ cssClasses: new Map([['b', ['one', 'two three']]]) });
      canvasComponent().setOverlay(overlay);
      fixture.detectChanges();
      const boxes = fixture.debugElement.queryAll(By.css('.dbx-layout-boxes-box')).map((x) => x.nativeElement as HTMLElement);
      expect(boxes.map((x) => ['one', 'two', 'three'].filter((y) => x.classList.contains(y)))).toEqual([[], ['one', 'two', 'three']]);

      canvasComponent().setOverlay(undefined);
      fixture.detectChanges();
      expect(boxes[1].classList.contains('one')).toBe(false);
    });

    it('should turn editing off when nothing else says something about it', () => {
      canvasComponent().setOverlay(signal({ readonly: true }));
      fixture.detectChanges();
      expect([canvasComponent().readonlySignal(), fixture.debugElement.queryAll(By.css('[tabindex]')).length]).toEqual([true, 0]);
    });

    it('should know the element of each box when the list changes', () => {
      const labelsById = () => Array.from(canvasComponent().boxElementsSignal()).map(([id, element]) => [id, element.getAttribute('aria-label')]);
      expect(labelsById()).toEqual([
        ['a', 'Box 1'],
        ['b', 'Box 2']
      ]);
      const elementOfB = canvasComponent().boxElementsSignal().get('b');
      setItems([ITEM_C, ITEM_B, { box: ITEM_A.box, data: ITEM_A.data }]);
      expect(labelsById()).toEqual([
        ['c', 'Box 1'],
        ['b', 'Box 2']
      ]);
      expect(canvasComponent().boxElementsSignal().get('b')).toBe(elementOfB);
    });
  });

  describe('accessibility', () => {
    it('should have no violations with a box selected', async () => {
      host.selectedId.set('a');
      fixture.detectChanges();
      await expectNoA11yViolations(fixture);
    });
  });
});
