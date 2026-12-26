import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal, viewChild } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { DbxActionDirective } from '@dereekb/dbx-core';
import { type Maybe } from '@dereekb/util';
import { memoryLocationPlugin, servicesPlugin, type TransitionOptions, TransitionService, UIRouter } from '@uirouter/core';
import { of } from 'rxjs';
import { DbxActionTransitionSafetyDirective, type DbxActionTransitionSafetyIsLeavingFunction } from './transition.safety.directive';

@Component({
  template: `
    <ng-container dbxAction dbxActionTransitionSafety="dialog" [dbxActionTransitionSafetyIsLeaving]="isLeaving()"></ng-container>
  `,
  imports: [DbxActionDirective, DbxActionTransitionSafetyDirective]
})
class TestTransitionSafetyComponent {
  readonly action = viewChild.required(DbxActionDirective);
  readonly isLeaving = signal<Maybe<DbxActionTransitionSafetyIsLeavingFunction>>(undefined);
}

// with a real router, since what it calls dynamic is what counts here
describe('DbxActionTransitionSafetyDirective', () => {
  let router: UIRouter;
  let fixture: ComponentFixture<TestTransitionSafetyComponent>;
  let asked: number;

  beforeEach(async () => {
    asked = 0;
    router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);
    router.stateService.defaultErrorHandler(() => undefined);
    router.stateRegistry.register({
      name: 'doc',
      url: '/doc/:id/:page',
      params: { page: { dynamic: true } }
    });
    router.stateRegistry.register({ name: 'other', url: '/other' });
    await router.stateService.go('doc', { id: 'a', page: '1' });

    TestBed.configureTestingModule({
      imports: [MatDialogModule, TestTransitionSafetyComponent],
      providers: [{ provide: TransitionService, useValue: router.transitionService }]
    });
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(() => {
      asked += 1;
      return { afterClosed: () => of('stay'), close: () => undefined } as never;
    });

    fixture = TestBed.createComponent(TestTransitionSafetyComponent);
    fixture.detectChanges();
    fixture.componentInstance.action().sourceInstance.setIsModified(true);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    router.dispose();
    vi.restoreAllMocks();
  });

  /**
   * Tries to go somewhere.
   *
   * @param state - The state.
   * @param params - Its params.
   * @param options - How to go there.
   * @returns The URL afterwards, and how often it was asked.
   */
  async function go(state: string, params: object, options?: TransitionOptions): Promise<[Maybe<string>, number]> {
    await router.stateService.go(state, params, options).catch(() => undefined);
    return [router.urlService.url(), asked];
  }

  it('should hold every transition by default, a dynamic param too', async () => {
    expect(await go('doc', { page: '2' })).toEqual(['/doc/a/1', 1]);
    expect(await go('doc', { id: 'b' })).toEqual(['/doc/a/1', 2]);
    expect(await go('other', {})).toEqual(['/doc/a/1', 3]);
  });

  it('should let through what does not leave, without a question', async () => {
    fixture.componentInstance.isLeaving.set((transition) => !transition.dynamic());
    fixture.detectChanges();
    expect(await go('doc', { page: '2' })).toEqual(['/doc/a/2', 0]);
    expect(await go('doc', { page: '3', id: 'b' })).toEqual(['/doc/a/2', 1]);
    expect(await go('doc', { page: '3' }, { reload: true })).toEqual(['/doc/a/2', 2]);
    expect(await go('other', {})).toEqual(['/doc/a/2', 3]);
  });

  it('should let everything through while nothing is modified', async () => {
    fixture.componentInstance.action().sourceInstance.setIsModified(false);
    expect(await go('doc', { page: '2' })).toEqual(['/doc/a/2', 0]);
    expect(await go('other', {})).toEqual(['/other', 0]);
  });
});
