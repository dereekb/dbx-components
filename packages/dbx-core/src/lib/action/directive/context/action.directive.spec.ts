import { Component, Directive, forwardRef, signal, viewChild } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { delay, first, map, of, tap, throwError, timer } from 'rxjs';
import { SubscriptionObject, type WorkUsingObservable } from '@dereekb/rxjs';
import { type DbxActionContextBaseSource } from '../../action.holder';
import { DbxActionContextObserver } from '../../action.observer';
import { type DbxActionContextStoreSourceInstance } from '../../action.store.source';
import { DbxActionDirective } from './action.directive';
import { DbxActionHandlerDirective } from '../state/action.handler.directive';
import { callbackTest } from '@dereekb/util/test';
import { ActionContextStore } from '../../action.store';
import { vi } from 'vitest';

@Component({
  template: `
    <div #action="action" dbxAction [dbxActionHandler]="handlerFunctionSignal()"></div>
  `,
  imports: [DbxActionDirective, DbxActionHandlerDirective]
})
class TestActionContextDirectiveComponent {
  readonly directive = viewChild.required<DbxActionDirective<number, number>>(DbxActionDirective);
  readonly handlerDirective = viewChild.required<DbxActionHandlerDirective<number, number>>(DbxActionHandlerDirective);
  readonly handlerFunctionSignal = signal<WorkUsingObservable<number, number> | undefined>(undefined);
}

@Directive({
  selector: '[dbxTestActionObserver]',
  providers: [{ provide: DbxActionContextObserver, useExisting: forwardRef(() => TestActionObserverDirective) }]
})
class TestActionObserverDirective implements DbxActionContextObserver {
  readonly told: { readonly source: DbxActionContextBaseSource; readonly node: Node }[] = [];

  onActionContext(source: DbxActionContextBaseSource, node: Node): void {
    this.told.push({ source, node });
  }
}

@Component({
  template: `
    <div dbxTestActionObserver>
      <div class="one" dbxAction></div>
      <p><ng-container dbxAction></ng-container></p>
    </div>
    <div class="outside" dbxAction></div>
  `,
  imports: [DbxActionDirective, TestActionObserverDirective]
})
class TestActionObserverComponent {
  readonly observer = viewChild.required(TestActionObserverDirective);
}

describe('DbxActionContextObserver', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should be told of each action below it with its place, and of no other', () => {
    const fixture = TestBed.createComponent(TestActionObserverComponent);
    fixture.detectChanges();

    const { told } = fixture.componentInstance.observer();
    const element = fixture.nativeElement as HTMLElement;

    expect(told).toHaveLength(2);
    expect(told[0].node).toBe(element.querySelector('.one'));
    expect(told[1].node.nodeType).toBe(Node.COMMENT_NODE);
    expect(told[1].node.parentNode).toBe(element.querySelector('p'));
  });

  it('should follow what the action does', () => {
    const fixture = TestBed.createComponent(TestActionObserverComponent);
    fixture.detectChanges();

    const [{ source }] = fixture.componentInstance.observer().told;
    const seen: unknown[] = [];
    source.triggered$.subscribe(() => seen.push('triggered'));
    source.success$.subscribe((x) => seen.push(x));

    source.triggerWithValue(1);
    source.sourceInstance.startWorking();
    source.sourceInstance.resolve(2);
    expect(seen).toEqual(['triggered', 2]);
  });
});

describe('DbxActionDirective', () => {
  let testComponent: TestActionContextDirectiveComponent;

  let directive: DbxActionDirective<number, number>;
  let handlerDirective: DbxActionHandlerDirective<number, number>;

  let fixture: ComponentFixture<TestActionContextDirectiveComponent>;

  const sub = new SubscriptionObject();

  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(TestActionContextDirectiveComponent);
    testComponent = fixture.componentInstance;
    testComponent.handlerFunctionSignal.set(() => of(0));

    fixture.detectChanges();

    directive = testComponent.directive();
    handlerDirective = testComponent.handlerDirective();
  });

  afterEach(() => {
    sub.destroy(); // clean up our subscriptions
    TestBed.resetTestingModule();
  });

  describe('dbxAction', () => {
    it('should be created', () => {
      expect(directive).toBeDefined();
    });

    it('should tear down its own store when the host is destroyed', async () => {
      const ngOnDestroySpy = vi.spyOn(ActionContextStore.prototype, 'ngOnDestroy');

      fixture.destroy();
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(ngOnDestroySpy).toHaveBeenCalled();
      ngOnDestroySpy.mockRestore();
    });

    describe('DbxActionContextStoreSourceInstance', () => {
      let instance: DbxActionContextStoreSourceInstance<number, number>;

      beforeEach(() => {
        instance = directive.sourceInstance;
      });

      it(
        'should set state to triggered on trigger()',
        callbackTest((done) => {
          instance.trigger();

          sub.subscription = instance.triggered$.subscribe((x) => {
            expect(x).toBe(true);
            done();
          });
        })
      );

      it(
        'should set value ready on valueReady() if already triggered',
        callbackTest((done) => {
          const READY_VALUE = 1;

          instance.trigger();
          instance.readyValue(READY_VALUE);

          sub.subscription = instance.valueReady$.subscribe((x) => {
            expect(x).toBe(READY_VALUE);
            done();
          });
        })
      );
    });
  });

  describe.skip('dbxActionHandler', () => {
    it('should be created', () => {
      expect(handlerDirective).toBeDefined();
    });

    describe('handler function', () => {
      it(
        'should use the handler function on action',
        callbackTest((done) => {
          let triggered = false;
          const READY_VALUE = 0;
          const SUCCESS_VALUE = 123;

          testComponent.handlerFunctionSignal.set(() =>
            of(SUCCESS_VALUE).pipe(
              tap(() => {
                triggered = true;
              })
            )
          );

          fixture.detectChanges();

          expect(handlerDirective.handlerFunction()).toBeDefined();

          directive.sourceInstance.trigger();
          directive.sourceInstance.readyValue(READY_VALUE);

          sub.subscription = directive.sourceInstance.success$.pipe(first()).subscribe((successValue) => {
            expect(successValue).toBe(SUCCESS_VALUE);
            expect(triggered).toBe(true);
            done();
          });
        })
      );

      describe('with observable return', () => {
        it(
          'should handle delayed observable emissions',
          callbackTest((done) => {
            const READY_VALUE = 0;
            const SUCCESS_VALUE = 456;

            testComponent.handlerFunctionSignal.set(() => of(SUCCESS_VALUE).pipe(delay(100)));

            fixture.detectChanges();

            directive.sourceInstance.trigger();
            directive.sourceInstance.readyValue(READY_VALUE);

            sub.subscription = directive.sourceInstance.success$.pipe(first()).subscribe((successValue) => {
              expect(successValue).toBe(SUCCESS_VALUE);
              done();
            });
          })
        );

        it(
          'should handle timer-based observables',
          callbackTest((done) => {
            const READY_VALUE = 5;
            const TIMER_VALUE = 999;

            testComponent.handlerFunctionSignal.set(() => timer(50).pipe(map(() => TIMER_VALUE)));

            fixture.detectChanges();

            directive.sourceInstance.trigger();
            directive.sourceInstance.readyValue(READY_VALUE);

            sub.subscription = directive.sourceInstance.success$.pipe(first()).subscribe((successValue) => {
              expect(successValue).toBe(TIMER_VALUE);
              done();
            });
          })
        );

        it(
          'should handle errors from observables',
          callbackTest((done) => {
            const READY_VALUE = 0;
            const ERROR_MESSAGE = 'Test error';

            testComponent.handlerFunctionSignal.set(() => throwError(() => new Error(ERROR_MESSAGE)));

            fixture.detectChanges();

            directive.sourceInstance.trigger();
            directive.sourceInstance.readyValue(READY_VALUE);

            sub.subscription = directive.sourceInstance.error$.pipe(first()).subscribe((error) => {
              expect(error).toBeDefined();
              expect(error?.message).toBe(ERROR_MESSAGE);
              done();
            });
          })
        );

        it(
          'should handle observables with multiple transformations',
          callbackTest((done) => {
            const READY_VALUE = 10;
            const INITIAL_VALUE = 5;
            const EXPECTED_VALUE = INITIAL_VALUE * 2 + 10; // (5 * 2) + 10 = 20

            testComponent.handlerFunctionSignal.set((input) =>
              of(INITIAL_VALUE).pipe(
                map((x) => x * 2),
                map((x) => x + input),
                delay(50)
              )
            );

            fixture.detectChanges();

            directive.sourceInstance.trigger();
            directive.sourceInstance.readyValue(READY_VALUE);

            sub.subscription = directive.sourceInstance.success$.pipe(first()).subscribe((successValue) => {
              expect(successValue).toBe(EXPECTED_VALUE);
              done();
            });
          })
        );

        it(
          'should handle async observable that completes after delay',
          callbackTest((done) => {
            const READY_VALUE = 0;
            const SUCCESS_VALUE = 789;

            testComponent.handlerFunctionSignal.set(() => timer(100).pipe(map(() => SUCCESS_VALUE)));

            fixture.detectChanges();

            directive.sourceInstance.trigger();
            directive.sourceInstance.readyValue(READY_VALUE);

            sub.subscription = directive.sourceInstance.success$.pipe(first()).subscribe((successValue) => {
              expect(successValue).toBe(SUCCESS_VALUE);
              done();
            });
          })
        );

        it(
          'should handle observables that use the input value',
          callbackTest((done) => {
            const READY_VALUE = 42;
            const MULTIPLIER = 3;

            testComponent.handlerFunctionSignal.set((input) => of(input * MULTIPLIER));

            fixture.detectChanges();

            directive.sourceInstance.trigger();
            directive.sourceInstance.readyValue(READY_VALUE);

            sub.subscription = directive.sourceInstance.success$.pipe(first()).subscribe((successValue) => {
              expect(successValue).toBe(READY_VALUE * MULTIPLIER);
              done();
            });
          })
        );
      });
    });
  });
});
