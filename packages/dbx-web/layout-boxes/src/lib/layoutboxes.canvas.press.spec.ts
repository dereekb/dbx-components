import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, provideZonelessChangeDetection, signal, viewChild } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { expectNoA11yViolations } from '@dereekb/vitest';
import { type DbxLayoutBoxesValue, type DbxLayoutBoxItem, type DbxLayoutBoxItemId } from './layoutboxes';
import { DbxLayoutBoxesCanvasComponent } from './layoutboxes.canvas.component';
import { DbxLayoutBoxesZoomButtonsComponent } from './layoutboxes.zoom.buttons.component';

function makeItem(id: string, x: number, y: number, w: number, h: number, parentId?: string): DbxLayoutBoxItem {
  return { id, parentId, box: { x, y, w, h }, data: {} };
}

/**
 * On a canvas of 200 x 100 pixels: a house from 40 to 160 with a door in it, and a sun over its corner. The house is the last one, so it lies on top of all.
 */
function makeItems(): DbxLayoutBoxesValue {
  return [makeItem('door', 0.3, 0.4, 0.2, 0.4, 'house'), makeItem('sun', 0.7, 0.1, 0.2, 0.2), makeItem('house', 0.2, 0.2, 0.6, 0.6)];
}

@Component({
  template: `
    <dbx-layout-boxes-canvas
      #canvas
      [items]="items()"
      [nested]="nested()"
      [multiple]="multiple()"
      [zoomable]="zoomable()"
      [readonly]="readonly()"
      [minSide]="minSide()"
      [(zoom)]="zoom"
      [(selectedIds)]="selectedIds"
      (selectedIdChange)="mainIds.push($event)"
      (boxMove)="events.push('move ' + $event.id)"
      (boxChange)="events.push('change ' + $event.id + ' ' + $event.box.x + ' ' + $event.box.w)"
      (boxCancel)="events.push('cancel ' + $event.id)"></dbx-layout-boxes-canvas>
    <dbx-layout-boxes-zoom-buttons [canvas]="canvas"></dbx-layout-boxes-zoom-buttons>
  `,
  imports: [DbxLayoutBoxesCanvasComponent, DbxLayoutBoxesZoomButtonsComponent]
})
class TestPressHostComponent {
  readonly items = signal<DbxLayoutBoxesValue>(makeItems());
  readonly nested = signal<Maybe<boolean>>(true);
  readonly multiple = signal<Maybe<boolean>>(undefined);
  readonly zoomable = signal<Maybe<boolean>>(undefined);
  readonly readonly = signal<Maybe<boolean>>(undefined);
  readonly minSide = signal<Maybe<number>>(undefined);
  readonly zoom = signal(1);
  readonly selectedIds = signal<Maybe<readonly DbxLayoutBoxItemId[]>>(undefined);
  readonly canvas = viewChild.required(DbxLayoutBoxesCanvasComponent);
  readonly mainIds: Maybe<string>[] = [];
  readonly events: string[] = [];
}

describe('DbxLayoutBoxesCanvasComponent presses', () => {
  let fixture: ComponentFixture<TestPressHostComponent>;
  let host: TestPressHostComponent;

  const one = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector) as HTMLElement;
  const canvasElement = () => one('.dbx-layout-boxes-canvas');
  const boxOf = (id: string) => host.canvas().boxElementsSignal().get(id) as HTMLElement;
  const selected = () => (host.selectedIds() ?? []).join(' ');
  const withClass = (name: string) =>
    host
      .items()
      .filter((x) => boxOf(x.id as string).classList.contains(`dbx-layout-boxes-box-${name}`))
      .map((x) => x.id)
      .join(' ');

  function pointer(type: string, clientX: number, clientY: number, more?: PointerEventInit, target = canvasElement()): PointerEvent {
    const event = new PointerEvent(type, { clientX, clientY, pointerId: 1, isPrimary: true, pointerType: 'mouse', bubbles: true, cancelable: true, ...more });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  function press(clientX: number, clientY: number, more?: PointerEventInit): void {
    pointer('pointerdown', clientX, clientY, more);
    pointer('pointerup', clientX, clientY, more);
  }

  function key(target: HTMLElement, name: string, more?: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  function set(input: { readonly [K in 'nested' | 'multiple' | 'zoomable' | 'readonly']?: boolean }): void {
    Object.entries(input).forEach(([name, value]) => host[name as 'nested'].set(value));
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TestPressHostComponent], providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(TestPressHostComponent);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    canvasElement().getBoundingClientRect = () => new DOMRect(0, 0, 200, 100);
  });

  afterEach(() => {
    vi.useRealTimers();
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
  });

  describe('nested', () => {
    it('should take the smallest box that is reached, and go one level in on the next press', () => {
      expect(withClass('closed')).toBe('door');
      press(80, 60, undefined);
      expect([selected(), withClass('closed')]).toEqual(['house', 'door']);
      press(80, 60);
      expect([selected(), withClass('closed'), document.activeElement === boxOf('door')]).toEqual(['door', '', true]);
      press(80, 60);
      expect(selected()).toBe('door'); // there is no other one
      press(50, 30);
      expect(selected()).toBe('house');
      expect(host.events).toEqual([]);
    });

    it('should go to the one beside it where nothing lies inside, and back', () => {
      press(150, 25);
      expect(selected()).toBe('sun');
      press(150, 25);
      expect(selected()).toBe('house');
      press(150, 25);
      expect(selected()).toBe('sun');
    });

    it('should drag the selected box from any point of it, and not go in after that', () => {
      press(80, 60);
      pointer('pointerdown', 80, 60);
      pointer('pointermove', 82, 60); // a hand that is not quite still
      expect(host.events).toEqual([]);
      pointer('pointermove', 100, 60);
      pointer('pointerup', 100, 60);
      expect([host.events, selected()]).toEqual([['move house', 'change house 0.3 0.6'], 'house']);
    });

    it('should not go in when a drag came back to where it began, or began at a handle', () => {
      press(80, 60);
      pointer('pointerdown', 80, 60);
      pointer('pointermove', 100, 60);
      pointer('pointermove', 80, 60);
      pointer('pointerup', 80, 60);
      expect([host.events, selected()]).toEqual([['move house', 'move house', 'cancel house'], 'house']);

      const handle = boxOf('house').querySelector('.dbx-layout-boxes-handle-nw') as HTMLElement;
      pointer('pointerdown', 40, 20, undefined, handle);
      pointer('pointerup', 40, 20);
      expect(selected()).toBe('house');
    });

    it('should select nothing beside all boxes, and leave the selection alone for another button', () => {
      press(80, 60);
      press(5, 5, { button: 2 });
      press(150, 25, { button: 1 });
      expect(selected()).toBe('house');
      press(5, 5);
      expect(selected()).toBe('');
    });

    it('should go in with Enter, and reach every box with the focus', () => {
      boxOf('house').focus();
      expect(selected()).toBe('house');
      expect([key(boxOf('house'), 'Enter').defaultPrevented, selected(), document.activeElement === boxOf('door')]).toEqual([true, 'door', true]);
      expect([key(boxOf('door'), 'Enter').defaultPrevented, selected()]).toEqual([false, 'door']);
      expect(boxOf('door').tabIndex).toBe(0);
    });

    it('should take the box under the pointer when the canvas has no size', () => {
      canvasElement().getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
      pointer('pointerdown', 0, 0, undefined, boxOf('sun'));
      expect(selected()).toBe('sun');
    });

    it('should find a thin box beside it, and say what a press would take', () => {
      host.items.update((x) => [...x, makeItem('line', 0.05, 0.9, 0.001, 0.05)]);
      fixture.detectChanges();
      expect([host.canvas().boxAt({ clientX: 14, clientY: 90 })?.id, host.canvas().boxAt({ clientX: 80, clientY: 60 })?.id, host.canvas().boxAt({ clientX: 25, clientY: 90 })]).toEqual(['line', 'house', undefined]);
    });

    it('should do as before when it is off', () => {
      set({ nested: false });
      expect(withClass('closed')).toBe('');
      pointer('pointerdown', 80, 60, undefined, boxOf('house'));
      pointer('pointermove', 81, 60);
      pointer('pointerup', 81, 60);
      expect([host.events, host.canvas().boxAt({ clientX: 80, clientY: 60 })]).toEqual([['move house', 'change house 0.205 0.6'], undefined]);
      pointer('pointerdown', 80, 60, undefined, boxOf('house'));
      pointer('pointerup', 80, 60);
      expect(selected()).toBe('house');
    });
  });

  describe('multiple', () => {
    beforeEach(() => set({ nested: false, multiple: true }));

    const pressOn = (id: string, more?: PointerEventInit) => {
      pointer('pointerdown', 0, 0, more, boxOf(id));
      pointer('pointerup', 0, 0, more);
    };

    it('should add and take out with Shift, Cmd and Ctrl, the last one being the main one', () => {
      pressOn('sun');
      pressOn('house', { shiftKey: true });
      expect([selected(), withClass('selected'), withClass('also-selected')]).toEqual(['sun house', 'house', 'sun']);
      expect([boxOf('sun').getAttribute('aria-pressed'), fixture.nativeElement.querySelectorAll('.dbx-layout-boxes-handle').length]).toEqual(['true', 4]);

      pressOn('door', { metaKey: true });
      pressOn('sun', { ctrlKey: true });
      expect(selected()).toBe('house door');
      pressOn('door', { shiftKey: true });
      expect([selected(), withClass('selected'), host.canvas().selectedId()]).toEqual(['house', 'house', 'house']);
      expect(document.activeElement).toBe(boxOf('house'));
    });

    it('should select one of several alone with a plain press or the focus', () => {
      host.selectedIds.set(['sun', 'door', 'house']);
      fixture.detectChanges();
      expect(withClass('also-selected')).toBe('door sun');
      pressOn('house');
      expect(selected()).toBe('house');

      host.selectedIds.set(['sun', 'house']);
      fixture.detectChanges();
      boxOf('sun').focus();
      fixture.detectChanges();
      expect(selected()).toBe('sun');
    });

    it('should keep the others when a press with Shift is beside all boxes', () => {
      host.selectedIds.set(['sun', 'house']);
      fixture.detectChanges();
      press(5, 5, { shiftKey: true });
      expect(selected()).toBe('sun house');
      press(5, 5);
      expect(selected()).toBe('');
    });

    it('should drag only the box that is pressed, and make it the main one', () => {
      host.selectedIds.set(['sun', 'house']);
      fixture.detectChanges();
      pointer('pointerdown', 150, 20, { shiftKey: true }, boxOf('sun'));
      pointer('pointermove', 130, 20, { shiftKey: true });
      expect([selected(), boxOf('sun').style.left, boxOf('house').style.left]).toEqual(['house sun', '60%', '20%']);
      pointer('pointerup', 130, 20, { shiftKey: true });
      expect([host.events, selected()]).toEqual([['move sun', 'change sun 0.6 0.2'], 'house sun']);

      key(boxOf('sun'), 'ArrowRight');
      expect([host.events.at(-1), selected()]).toEqual(['change sun 0.71 0.2', 'house sun']); // the items did not change
    });

    it('should take only the last one when several are not asked for', () => {
      set({ multiple: false });
      host.selectedIds.set(['sun', 'house']);
      fixture.detectChanges();
      expect([selected(), withClass('also-selected')]).toEqual(['house', '']);
      pressOn('sun', { shiftKey: true });
      expect(selected()).toBe('sun');
    });

    it('should follow the selected ones when the list changes', () => {
      host.selectedIds.set(['sun', 'house']);
      fixture.detectChanges();
      host.items.update((x) => [...x].reverse());
      fixture.detectChanges();
      expect([selected(), withClass('selected'), withClass('also-selected')]).toEqual(['sun house', 'house', 'sun']);
    });
  });

  describe('touch', () => {
    const touch: PointerEventInit = { pointerType: 'touch' };
    const touchMove = () => {
      const event = new Event('touchmove', { bubbles: true, cancelable: true });
      Object.assign(event, { touches: [] });
      canvasElement().dispatchEvent(event);
      return event.defaultPrevented;
    };

    beforeEach(() => vi.useFakeTimers());

    it('should select on release, and go in with the next tap', () => {
      pointer('pointerdown', 80, 60, touch);
      expect(selected()).toBe('');
      pointer('pointerup', 80, 60, touch);
      expect(selected()).toBe('house');
      press(80, 60, touch);
      expect(selected()).toBe('door');
      press(5, 5, touch);
      expect(selected()).toBe('');
    });

    it('should leave a finger that moves at once to the page', () => {
      press(80, 60, touch);
      pointer('pointerdown', 150, 25, touch);
      expect(touchMove()).toBe(false);
      pointer('pointermove', 150, 45, touch);
      pointer('pointerup', 150, 45, touch);
      vi.advanceTimersByTime(1000);
      fixture.detectChanges();
      expect([selected(), host.events]).toEqual(['house', []]);

      pointer('pointerdown', 5, 5, touch);
      pointer('pointercancel', 5, 5, touch);
      expect(selected()).toBe('house');
    });

    it('should drag the box of a finger that is held', () => {
      pointer('pointerdown', 80, 60, touch, boxOf('house'));
      vi.advanceTimersByTime(299);
      expect(host.canvas().dragCursorSignal()).toBeUndefined();
      vi.advanceTimersByTime(1);
      fixture.detectChanges();
      expect([selected(), withClass('held'), touchMove()]).toEqual(['house', 'house', true]);
      const menu = new Event('contextmenu', { bubbles: true, cancelable: true });
      canvasElement().dispatchEvent(menu);
      expect(menu.defaultPrevented).toBe(true);

      pointer('pointermove', 100, 60, touch);
      pointer('pointerup', 100, 60, touch);
      expect([host.events, withClass('held'), touchMove()]).toEqual([['move house', 'change house 0.3 0.6'], '', false]);
    });

    it('should not go in after a finger was held and let go', () => {
      press(80, 60, touch);
      pointer('pointerdown', 80, 60, touch);
      vi.advanceTimersByTime(400);
      pointer('pointerup', 80, 60, touch);
      expect(selected()).toBe('house');
    });

    it('should stop waiting when a second finger comes, and not take that one for the first', () => {
      pointer('pointerdown', 80, 60, touch);
      pointer('pointerdown', 150, 25, { ...touch, pointerId: 2, isPrimary: false });
      vi.advanceTimersByTime(400);
      pointer('pointerup', 80, 60, touch);
      pointer('pointerup', 150, 25, { ...touch, pointerId: 2 });
      expect([selected(), host.events]).toEqual(['', []]);

      press(80, 60, { ...touch, pointerId: 3 });
      expect(selected()).toBe('house');
    });

    it('should drag a handle at once', () => {
      press(80, 60, touch);
      pointer('pointerdown', 160, 80, touch, boxOf('house').querySelector('.dbx-layout-boxes-handle-se') as HTMLElement);
      pointer('pointermove', 180, 80, touch);
      pointer('pointerup', 180, 80, touch);
      expect(host.events).toEqual(['move house', 'change house 0.2 0.7']);
    });

    it('should stop waiting when it is destroyed', () => {
      pointer('pointerdown', 80, 60, touch);
      fixture.destroy();
      vi.advanceTimersByTime(1000);
      expect([selected(), host.canvas().dragCursorSignal()]).toEqual(['', undefined]);
    });
  });

  describe('zoom', () => {
    let scroll: { left: number; top: number };

    // what the browser does: the stage is as large as the zoom says, and lies where the view is scrolled to
    beforeEach(() => {
      set({ zoomable: true });
      scroll = { left: 0, top: 0 };
      const view = one('.dbx-layout-boxes-canvas-view');
      const stage = one('.dbx-layout-boxes-canvas-stage');
      const zoomOf = () => Number(canvasElement().style.getPropertyValue('--dbx-layout-boxes-canvas-zoom-current') || 1);
      const bound = (value: number, size: number) => Math.round(Math.min(Math.max(value, 0), size * (zoomOf() - 1)));
      view.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100);
      stage.getBoundingClientRect = () => new DOMRect(-scroll.left, -scroll.top, 200 * zoomOf(), 100 * zoomOf());
      Object.defineProperty(view, 'scrollLeft', {
        get: () => scroll.left,
        set: (x: number) => {
          scroll.left = bound(x, 200);
        }
      });
      Object.defineProperty(view, 'scrollTop', {
        get: () => scroll.top,
        set: (y: number) => {
          scroll.top = bound(y, 100);
        }
      });
    });

    const wheel = (init: WheelEventInit) => {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 150, clientY: 50, ...init });
      canvasElement().dispatchEvent(event);
      fixture.detectChanges();
      return event.defaultPrevented;
    };

    it('should zoom with Ctrl or Cmd and the wheel, and leave the wheel alone', () => {
      expect([wheel({ deltaY: -100 }), host.zoom()]).toEqual([false, 1]);
      expect([wheel({ deltaY: -100, ctrlKey: true }), host.zoom()]).toEqual([true, 1.284]);
      expect([wheel({ deltaY: -1, metaKey: true, deltaMode: 1 }), host.zoom()]).toEqual([true, 1.507]);
      expect(canvasElement().classList.contains('dbx-layout-boxes-canvas-zoomed')).toBe(true);
      Array.from({ length: 5 }).forEach(() => wheel({ deltaY: 100, ctrlKey: true }));
      expect([host.zoom(), scroll]).toEqual([1, { left: 0, top: 0 }]);
      expect(wheel({ deltaY: 100, ctrlKey: true })).toBe(true); // or the page would zoom
    });

    it('should keep the point under the pointer where it is', () => {
      host.canvas().zoomTo(4, { clientX: 150, clientY: 50 });
      fixture.detectChanges();
      expect(scroll).toEqual({ left: 450, top: 150 });
      expect(host.canvas().boxAt({ clientX: 150, clientY: 50 })?.id).toBe('house'); // the same point of the picture
      host.canvas().zoomTo(2, { clientX: 150, clientY: 50 });
      fixture.detectChanges();
      expect(scroll).toEqual({ left: 150, top: 50 });
    });

    it('should not add up what the browser rounds over the steps of a wheel', () => {
      const pointAt = () => [(145 + scroll.left) / (200 * host.zoom()), (55 + scroll.top) / (100 * host.zoom())];
      const at = { clientX: 145, clientY: 55, ctrlKey: true };
      Array.from({ length: 6 }).forEach(() => wheel({ deltaY: -7, ...at }));
      Array.from({ length: 5 }).forEach(() => wheel({ deltaY: -100, ...at }));
      const [x, y] = pointAt();
      expect(Math.abs(x - 0.725) * 200 * host.zoom()).toBeLessThanOrEqual(0.51);
      expect(Math.abs(y - 0.55) * 100 * host.zoom()).toBeLessThanOrEqual(0.51);

      scroll.left += 100; // scrolled since, so there is another point now
      const [moved] = pointAt();
      wheel({ deltaY: 20, ...at });
      expect(Math.abs(pointAt()[0] - moved)).toBeLessThan(0.002);
    });

    it('should keep the selected box in its place for the keys and the buttons, or else the middle', () => {
      host.zoom.set(2); // set by the app
      fixture.detectChanges();
      expect(scroll).toEqual({ left: 100, top: 50 });
      key(canvasElement(), '0');
      expect([host.zoom(), scroll.left]).toEqual([1, 0]);

      press(150, 15);
      expect(selected()).toBe('sun');
      key(boxOf('sun'), '+');
      expect(host.zoom()).toBe(1.5);
      expect([scroll.left, scroll.top].map((x) => Math.round(x))).toEqual([80, 10]); // 0.8 and 0.2 of the picture, at 160 and 20
      key(boxOf('sun'), '-');
      expect(host.zoom()).toBe(1);
      expect(key(boxOf('sun'), '+', { metaKey: true }).defaultPrevented).toBe(false);

      const [out, reset, into] = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
      expect([out.getAttribute('aria-disabled'), reset.textContent.trim()]).toEqual(['true', '100 %']);
      into.click();
      into.click();
      fixture.detectChanges();
      expect([host.zoom(), reset.textContent.trim()]).toEqual([2.25, '225 %']);
      out.click();
      expect(host.zoom()).toBe(1.5);
      reset.click();
      expect(host.zoom()).toBe(1);
    });

    it('should move a box by the same way on the screen at any zoom, also when it scrolls during a drag', () => {
      host.canvas().zoomTo(4, { clientX: 0, clientY: 0 });
      fixture.detectChanges();
      press(170, 90);
      expect(selected()).toBe('house');
      pointer('pointerdown', 170, 90);
      pointer('pointermove', 190, 90);
      expect(boxOf('house').style.left).toBe('22.5%');
      scroll.left += 80;
      document.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
      expect(boxOf('house').style.left).toBe('32.5%');
      pointer('pointerup', 190, 90);
      expect(host.events.at(-1)).toBe('change house 0.325 0.6');

      key(boxOf('house'), 'ArrowRight');
      expect(host.events.at(-1)).toBe('change house 0.2025 0.6'); // the items did not change
    });

    it('should bring what is selected elsewhere into view, and nothing that is pressed', () => {
      host.canvas().zoomTo(4, { clientX: 0, clientY: 0 });
      fixture.detectChanges();
      host.selectedIds.set(['sun']);
      fixture.detectChanges();
      expect([scroll.left, scroll.top]).toEqual([540, 30]);
      host.selectedIds.set(['house']); // a part of it is in view
      fixture.detectChanges();
      expect(scroll.left).toBe(540);
    });

    it('should zoom with two fingers, and move the picture along', () => {
      const touches = (type: string, points: readonly (readonly [number, number])[]) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, { touches: points.map(([clientX, clientY]) => ({ clientX, clientY, target: boxOf('house') })) });
        canvasElement().dispatchEvent(event);
        fixture.detectChanges();
        return event.defaultPrevented;
      };

      touches('touchstart', [[90, 50]]);
      expect(touches('touchmove', [[80, 50]])).toBe(false);
      touches('touchstart', [
        [90, 50],
        [110, 50]
      ]);
      const isTaken = touches('touchmove', [
        [80, 50],
        [120, 50]
      ]);
      expect([isTaken, host.zoom(), scroll]).toEqual([true, 2, { left: 100, top: 50 }]);
      touches('touchmove', [
        [60, 50],
        [100, 50]
      ]);
      expect([host.zoom(), scroll.left]).toEqual([2, 120]);
      touches('touchend', [[60, 50]]);
      expect(touches('touchmove', [[80, 50]])).toBe(false);
    });

    it('should not zoom when it is not asked for', () => {
      set({ zoomable: false });
      host.zoom.set(3);
      fixture.detectChanges();
      expect([wheel({ deltaY: -100, ctrlKey: true }), key(canvasElement(), '+').defaultPrevented, host.canvas().zoomSignal()]).toEqual([false, false, 1]);
      host.canvas().zoomIn();
      expect(host.zoom()).toBe(3);
    });

    it('should let the keys scroll a zoomed picture that is only shown', async () => {
      expect(one('.dbx-layout-boxes-canvas-view').hasAttribute('tabindex')).toBe(false);
      set({ readonly: true });
      expect(one('.dbx-layout-boxes-canvas-view').tabIndex).toBe(0);
      expect([wheel({ deltaY: -100, ctrlKey: true }), host.zoom()]).toEqual([true, 1.284]);
      await expectNoA11yViolations(fixture.nativeElement as HTMLElement);
    });
  });

  it('should leave a thin box thin, and take a smaller side when it is allowed', () => {
    host.items.set([makeItem('line', 0.5, 0.2, 0.005, 0.4)]);
    host.selectedIds.set(['line']);
    host.minSide.set(0.002);
    fixture.detectChanges();
    const resize = (to: number) => {
      pointer('pointerdown', 101, 60, undefined, boxOf('line').querySelector('.dbx-layout-boxes-handle-se') as HTMLElement);
      pointer('pointermove', to, 70);
      pointer('pointerup', to, 70);
    };
    resize(101);
    expect(host.events.at(-1)).toBe('change line 0.5 0.005');
    resize(80);
    expect(host.events.at(-1)).toBe('change line 0.5 0.002');
  });
});
