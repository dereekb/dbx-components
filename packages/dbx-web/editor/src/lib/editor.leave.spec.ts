import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { type Maybe } from '@dereekb/util';
import { memoryLocationPlugin, servicesPlugin, type TransitionOptions, TransitionService, UIRouter } from '@uirouter/core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openTestPage, type TestEditorPage } from '../test/component';
import { setTestText, TEST_PAGE } from '../test/page';
import { TestServer } from '../test/server';
import { DbxEditorBarComponent, type DbxEditorBarComponentConfig } from './editor.bar.component';
import { DbxEditorDirective } from './editor.directive';
import { type DbxEditorSaveMode } from './editor.session';

@Component({
  template: `
    <div [dbxEditor]="source" #editor="dbxEditor" dbxEditorSaveMode="manual">
      <dbx-editor-bar [config]="config()"></dbx-editor-bar>
    </div>
  `,
  imports: [DbxEditorBarComponent, DbxEditorDirective]
})
class TestBarHostComponent {
  readonly source = new TestServer(TEST_PAGE).source();
  readonly config = signal<Maybe<DbxEditorBarComponentConfig>>(undefined);
}

// with a real router, since the question is what it does with the URL
describe('leaving a page with an editor', () => {
  let router: UIRouter;
  let x: Maybe<TestEditorPage>;
  let asked: number;

  beforeEach(async () => {
    asked = 0;
    router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);
    router.stateService.defaultErrorHandler(() => undefined);
    router.stateRegistry.register({
      name: 'doc',
      url: '/doc/:id/:page?section',
      params: {
        page: { dynamic: true },
        section: { dynamic: true, value: null, squash: true }
      }
    });
    router.stateRegistry.register({ name: 'doc.child', url: '/child' });
    router.stateRegistry.register({ name: 'other', url: '/other' });
    await router.stateService.go('doc', { id: 'a', page: '1' });
  });

  afterEach(() => {
    x?.fixture.destroy();
    x = undefined;
    router.dispose();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const routerProvider = () => ({
    provide: TransitionService,
    useValue: router.transitionService
  });

  function watchDialog() {
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(() => {
      asked += 1;
      return { afterClosed: () => of('stay'), close: () => undefined } as never;
    });
  }

  async function open(saveMode: DbxEditorSaveMode): Promise<TestEditorPage> {
    x = await openTestPage(saveMode, { providers: [routerProvider()] });
    watchDialog();
    return x;
  }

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

  async function expectOnlyStayingPasses() {
    expect(await go('doc', { page: '2' })).toEqual(['/doc/a/2', 0]);
    expect(await go('doc', { page: '3', section: 'b' })).toEqual(['/doc/a/3?section=b', 0]);
    expect(await go('other', {})).toEqual(['/doc/a/3?section=b', 1]);
    expect(await go('doc', { id: 'b' })).toEqual(['/doc/a/3?section=b', 2]);
    expect(await go('doc', { id: 'b', page: '4' })).toEqual(['/doc/a/3?section=b', 3]);
    expect(await go('doc', { page: '4' }, { reload: true })).toEqual(['/doc/a/3?section=b', 4]);
    expect(await go('doc.child', {})).toEqual(['/doc/a/3?section=b', 5]);
  }

  it('should let only a change of dynamic params through while a change is unsaved', async () => {
    const page = await open('manual');
    await page.session.commit({ edits: [setTestText('b', 'B1')] });
    await page.settle();
    await expectOnlyStayingPasses();
    expect(page.session.statusSignal().unsaved).toHaveLength(1);
  });

  it('should let only a change of dynamic params through while a problem waits', async () => {
    const page = await open('each');
    page.server.troubles.push('refuse');
    await page.session.commit({ edits: [setTestText('b', 'B1')] });
    await page.settle();
    expect([page.session.statusSignal().unsaved.length, page.session.hasUnsavedSignal()]).toEqual([0, true]);
    await expectOnlyStayingPasses();
  });

  it('should leave an open draft open when only dynamic params change, and save it before a real leaving', async () => {
    const page = await open('each');
    page.session.beginDraft().update([setTestText('b', 'B1')]);
    await page.settle();
    expect(await go('doc', { page: '2' })).toEqual(['/doc/a/2', 0]);
    expect([page.session.hasUnsavedSignal(), page.server.page.sections.find((y) => y.id === 'b')?.slots['text']]).toEqual([true, 'B']);

    expect(await go('other', {})).toEqual(['/other', 0]);
    expect(page.server.page.sections.find((y) => y.id === 'b')?.slots['text']).toBe('B1');
  });

  it('should hold a dynamic param that the app says names the document', async () => {
    TestBed.configureTestingModule({ providers: [routerProvider()] });
    const fixture = TestBed.createComponent(TestBarHostComponent);
    fixture.componentInstance.config.set({
      isLeaving: (transition) => !transition.dynamic() || 'page' in transition.paramsChanged()
    });
    watchDialog();
    await fixture.whenStable();
    await vi.waitFor(() => expect(session().documentSignal()).toBeDefined());
    await session().commit({ edits: [setTestText('b', 'B1')] });
    await fixture.whenStable();
    expect(await go('doc', { section: 'b' })).toEqual(['/doc/a/1?section=b', 0]);
    expect(await go('doc', { page: '2' })).toEqual(['/doc/a/1?section=b', 1]);
    fixture.destroy();

    function session() {
      return fixture.debugElement.children[0].injector.get(DbxEditorDirective).session;
    }
  });
});
