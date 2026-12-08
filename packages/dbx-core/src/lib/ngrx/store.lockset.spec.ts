import { Injectable, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, type Observable, tap } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { newWithInjector } from '../injection/injector';
import { LockSetComponentStore } from './store.lockset';

interface TestLockSetState {
  readonly value: number;
}

@Injectable()
class TestLockSetComponentStore extends LockSetComponentStore<TestLockSetState> {
  readonly effectValues: number[] = [];

  constructor() {
    super({ value: 0 });
  }

  readonly setValue = this.updater((state, value: number) => ({ ...state, value }));

  readonly recordValue = this.effect((input: Observable<number>) => input.pipe(tap((x) => this.effectValues.push(x))));
}

describe('LockSetComponentStore', () => {
  let store: TestLockSetComponentStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = newWithInjector(TestLockSetComponentStore, TestBed.inject(Injector));
  });

  afterEach(() => {
    vi.useRealTimers();
    store._destroyNow();
    TestBed.resetTestingModule();
  });

  describe('_destroyNow()', () => {
    it('should complete state$ and emit destroy$', () => {
      let stateCompleted = false;
      let destroyed = false;

      store.state$.subscribe({ complete: () => (stateCompleted = true) });
      store.destroy$.subscribe(() => (destroyed = true));

      store._destroyNow();

      expect(stateCompleted).toBe(true);
      expect(destroyed).toBe(true);
      expect(store.lockSet.isDestroyed).toBe(true);
    });

    it('should stop effects', () => {
      const input = new BehaviorSubject<number>(1);
      store.recordValue(input);
      expect(store.effectValues).toEqual([1]);

      store._destroyNow();
      input.next(2);

      expect(store.effectValues).toEqual([1]);
    });

    it('should not throw when called twice', () => {
      store._destroyNow();
      expect(() => store._destroyNow()).not.toThrow();
    });
  });

  describe('ngOnDestroy()', () => {
    it('should not complete state$ until the lock set unlocks and the delay passes', () => {
      vi.useFakeTimers();

      const lock = new BehaviorSubject<boolean>(true);
      store.addLock('test', lock);

      let stateCompleted = false;
      store.state$.subscribe({ complete: () => (stateCompleted = true) });

      store.ngOnDestroy();
      vi.advanceTimersByTime(5000);
      expect(stateCompleted).toBe(false);

      lock.next(false);
      expect(stateCompleted).toBe(false);

      vi.advanceTimersByTime(5000);
      expect(stateCompleted).toBe(true);
    });
  });
});
