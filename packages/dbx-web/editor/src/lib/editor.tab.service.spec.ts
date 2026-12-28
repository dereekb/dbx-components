import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MemoryStorageObject, provideDbxStorage, SimpleStorageAccessorFactory, StringStorageAccessor } from '@dereekb/dbx-core';
import { type DbxEditorTabAnswer, DbxEditorTabDesk, type DbxEditorTabEditor, type DbxEditorTabMessage, type DbxEditorTabQuestion, type DbxEditorTabRefusal, type DbxEditorTabReport, type DbxEditorTabRequest } from '@dereekb/dbx-web/editor-tab';
import { errorResult, type LoadingState } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { DbxActionModule } from '@dereekb/dbx-web';
import { expectNoA11yViolations } from '@dereekb/vitest';
import { BehaviorSubject, firstValueFrom, Observable, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setTestText, TEST_PAGE, type TestEdit, type TestPage, testPageText, type TestUndo } from '../test/page';
import { TestServer, type TestSource, type TestSourceInput, waitMs } from '../test/server';
import { type DbxEditorRefused, type DbxEditorSnapshot } from './editor';
import { DbxEditorDirective } from './editor.directive';
import { DbxEditorFrameComponent } from './editor.frame.component';
import { DbxEditorSectionDirective } from './editor.section.directive';
import { type DbxEditorSession } from './editor.session';
import { type DbxEditorTabLink, type DbxEditorTabLinkEvent, provideDbxEditorTab } from './editor.tab.link';
import { DBX_EDITOR_TAB_STORAGE_PREFIX, DbxEditorTabService } from './editor.tab.service';
import { DbxEditorTabSwitchComponent } from './editor.tab.switch.component';
import { type DbxEditorTextConfig, DbxEditorTextDirective } from './editor.text.directive';
import { type DbxEditorTool } from './editor.tool';
import { DbxEditorToolPanelComponent } from './editor.tool.panel.component';
import { dbxEditorWork } from './editor.work';

const TEXT: DbxEditorTextConfig<TestPage, TestEdit> = { read: testPageText, editsOf: (section, text) => [setTestText(section, text)] };

@Component({
  template: `
    <input class="tool-field" aria-label="Tool" />
  `
})
class TestFieldToolComponent {}

/**
 * A text of a section that is not there, so it is refused.
 */
const REFUSED_TEXT: DbxEditorTextConfig<TestPage, TestEdit> = { read: testPageText, editsOf: (_, text) => [setTestText(text === 'fits' ? 'a' : 'nope', text)] };

const TOOLS: readonly DbxEditorTool<TestPage, TestEdit>[] = [{ name: 'field', label: 'Field', kinds: ['heading', 'text'], component: { componentClass: TestFieldToolComponent } }];

/**
 * How the next action of a tool ends. None = it goes through at once.
 */
let nextWork: Maybe<() => Promise<{ readonly ok: true } | DbxEditorRefused>>;

/**
 * A form around its fields, a field of its own with an action that has no element, and what is no typed text.
 */
@Component({
  template: `
    <div dbxAction #form="dbxAction" dbxActionValue [dbxActionHandler]="handleApply">
      @if (hasField()) {
        <textarea class="form-field" aria-label="Form"></textarea>
      }
      <button type="button" class="form-apply" (click)="form.trigger()">Apply</button>
    </div>
    <input class="own-field" value="kept" aria-label="Own" (input)="$event.stopPropagation()" />
    <ng-container dbxAction #own="dbxAction" dbxActionValue [dbxActionHandler]="handleApply">
      <button type="button" class="own-apply" (click)="own.trigger()">Apply</button>
    </ng-container>
    <input class="choice" type="checkbox" aria-label="Choice" />
    <input class="draft-field" aria-label="Draft" dbxEditorText="a" [dbxEditorTextConfig]="text" />
  `,
  imports: [DbxActionModule, DbxEditorTextDirective]
})
class TestApplyToolComponent {
  static readonly hasField = signal(true);
  readonly hasField = TestApplyToolComponent.hasField;
  readonly text = REFUSED_TEXT;
  readonly handleApply = dbxEditorWork(async () => (await nextWork?.()) ?? { ok: true });
}

const APPLY_TOOLS: readonly DbxEditorTool<TestPage, TestEdit>[] = [...TOOLS, { name: 'apply', label: 'Words', kinds: ['heading', 'text'], component: { componentClass: TestApplyToolComponent } }];

interface TestOneEditor {
  readonly name: string;
  readonly source: Maybe<TestSource>;
}

@Component({
  template: `
    @if (hasSwitch()) {
      <dbx-editor-tab-switch></dbx-editor-tab-switch>
    }
    @for (one of editors(); track one.name) {
      <section [id]="one.name">
        <dbx-editor-frame [dbxEditor]="one.source" #editor="dbxEditor" [dbxEditorLabel]="one.name + ' menu'" dbxEditorSaveMode="manual">
          @for (section of editor.session.documentSignal()?.sections ?? []; track section.id) {
            @if (!isPaged() || section.id === (editor.session.selectionSignal().at(-1)?.address ?? 'a')) {
              <p [class]="'s-' + section.id" [dbxEditorSection]="section.id">
                @if (section.id === 'b') {
                  <span class="page-text" dbxEditorText="b" [dbxEditorTextConfig]="text"></span>
                } @else {
                  {{ section.slots['text'] }}
                }
              </p>
            }
          }
          <div panel>
            <dbx-editor-tool-panel [tools]="tools()"></dbx-editor-tool-panel>
            <input class="field" aria-label="Field" />
            <button type="button" class="panel-button">Button</button>
          </div>
        </dbx-editor-frame>
      </section>
    }
    <input id="outside" aria-label="Outside" />
  `,
  imports: [DbxEditorDirective, DbxEditorFrameComponent, DbxEditorSectionDirective, DbxEditorTabSwitchComponent, DbxEditorTextDirective, DbxEditorToolPanelComponent]
})
class TestTabHostComponent {
  readonly hasSwitch = signal(true);
  /**
   * Whether each section is a page of its own, and the selection turns to it.
   */
  readonly isPaged = signal(false);
  readonly editors = signal<readonly TestOneEditor[]>([]);
  readonly text = TEXT;
  readonly tools = signal(TOOLS);
}

/**
 * A way in that a spec holds in its hands.
 */
class TestLink implements DbxEditorTabLink {
  readonly events = new Subject<DbxEditorTabLinkEvent>();
  readonly sent: DbxEditorTabMessage[] = [];
  readonly tabs: string[] = [];
  opened = 0;
  closed = 0;
  /**
   * What goes wrong with a message.
   */
  fails: (message: DbxEditorTabMessage) => boolean = () => false;

  readonly events$ = new Observable<DbxEditorTabLinkEvent>((subscriber) => {
    this.opened += 1;
    const subscription = this.events.subscribe(subscriber);
    return () => {
      this.closed += 1;
      subscription.unsubscribe();
    };
  });

  async send(message: DbxEditorTabMessage): Promise<void> {
    if (this.fails(message)) {
      throw new Error(`Lost: ${JSON.stringify(message)}`);
    }

    this.sent.push(message);
  }

  get types(): readonly string[] {
    return this.sent.map((x) => x.type);
  }
}

/**
 * What arrives of something that goes over a network.
 *
 * @param input - What is sent.
 * @returns What is read.
 */
function sentAsText(input: unknown): unknown {
  const text = JSON.stringify(input);
  return JSON.parse(text);
}

interface OpenTestTabInput extends TestSourceInput {
  readonly names?: readonly string[];
  readonly isOff?: boolean;
  readonly storage?: MemoryStorageObject;
  readonly tools?: readonly DbxEditorTool<TestPage, TestEdit>[];
}

describe('DbxEditorTabService', () => {
  let fixture: ComponentFixture<TestTabHostComponent>;
  let service: DbxEditorTabService;
  let link: TestLink;
  let server: TestServer;
  let scrolled: Element[];

  async function settle(ms = 10): Promise<void> {
    await waitMs(ms);
    await fixture.whenStable();
  }

  async function open(input?: OpenTestTabInput): Promise<void> {
    link = new TestLink();
    server = new TestServer(TEST_PAGE);
    const { storage } = input ?? {};

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideDbxEditorTab((tab) => {
          link.tabs.push(tab);
          return link;
        }),
        ...(storage == null ? [] : [provideDbxStorage(), { provide: SimpleStorageAccessorFactory, useValue: { createStorageAccessor: ({ prefix }: { readonly prefix: string }) => new SimpleStorageAccessorFactory().createStorageAccessor({ prefix, storage: new StringStorageAccessor(storage) } as never) } }])
      ]
    });

    fixture = TestBed.createComponent(TestTabHostComponent);
    document.body.appendChild(fixture.nativeElement);
    service = TestBed.inject(DbxEditorTabService);
    fixture.componentInstance.tools.set(input?.tools ?? TOOLS);
    fixture.componentInstance.editors.set((input?.names ?? ['left']).map((name) => ({ name, source: server.source({ ...input, id: name }) })));
    await settle();

    if (!input?.isOff && storage == null) {
      service.setOn(true);
      await settle();
    }
  }

  function one<T extends HTMLElement>(selector: string): T {
    return (fixture.nativeElement as HTMLElement).querySelector<T>(selector) as T;
  }

  function sessionOf(name = 'left'): DbxEditorSession<TestPage, TestEdit, TestUndo> {
    return fixture.debugElement.query((x) => x.nativeElement === one(`#${name} dbx-editor-frame`)).injector.get(DbxEditorDirective).session as DbxEditorSession<TestPage, TestEdit, TestUndo>;
  }

  const selectedIn = (name = 'left') =>
    sessionOf(name)
      .selectionSignal()
      .map((x) => x.address);

  async function report(input: DbxEditorTabRequest = { type: 'read' }): Promise<DbxEditorTabReport> {
    const answer = await service.answer(input);
    expect(answer).toMatchObject({ ok: true });
    return (answer as Extract<DbxEditorTabAnswer, { ok: true }>).report;
  }

  async function editor(input?: DbxEditorTabRequest): Promise<DbxEditorTabEditor<TestEdit>> {
    return (await report(input)).editors[0] as DbxEditorTabEditor<TestEdit>;
  }

  async function refusal(input: unknown): Promise<DbxEditorTabRefusal> {
    const answer = await service.answer(input);
    expect(answer).toMatchObject({ ok: false });
    return (answer as Extract<DbxEditorTabAnswer, { ok: false }>).refusal;
  }

  function typeOnPage(text: string): void {
    const element = one('#left .page-text');
    element.focus();
    element.textContent = text;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }

  beforeEach(() => {
    scrolled = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  // MARK: Switch
  describe('the switch', () => {
    it('should be off at first, and then open nothing and tell nothing', async () => {
      await open({ isOff: true });

      expect(service.isOnSignal()).toBe(false);
      expect(link.tabs).toEqual([]);
      expect(link.opened).toBe(0);
      expect((await refusal({ type: 'read' })).code).toBe('EDITOR_TAB_OFF');
      expect((await refusal({ type: 'select', addresses: ['a'] })).code).toBe('EDITOR_TAB_OFF');
      expect(selectedIn()).toEqual([]);
      expect(service.lastAskedAtSignal()).toBeUndefined();
      expect(one('.dbx-editor-tab-switch-state').textContent).toBe('Off. Nothing is told.');
    });

    it('should tell nothing while it is on and not drawn', async () => {
      await open();
      fixture.componentInstance.hasSwitch.set(false);
      await settle();

      expect(service.isOnSignal()).toBe(true);
      expect((await refusal({ type: 'read' })).code).toBe('EDITOR_TAB_OFF');
      expect(link.closed).toBe(1);
      expect(link.sent.at(-1)).toEqual({ type: 'bye', tab: service.tab, isOff: false });

      fixture.componentInstance.hasSwitch.set(true);
      await settle();
      expect(link.opened).toBe(2);
      expect(link.tabs).toEqual([service.tab]);
      expect((await editor()).document).toBe('left');
    });

    it('should turn on and off with a press, and say how it is', async () => {
      await open({ isOff: true });
      const button = one<HTMLButtonElement>('dbx-editor-tab-switch button');
      const state = () => one('.dbx-editor-tab-switch-state').textContent;

      button.click();
      await settle();
      expect(service.isOnSignal()).toBe(true);
      expect(state()).toBe('No host answers. Nobody asked yet.');

      link.events.next({ isConnected: true });
      await settle();
      expect(state()).toBe('Connected. Nobody asked yet.');

      await report();
      await settle();
      expect(state()).toMatch(/^Connected\. Last asked at \d+:\d\d [AP]M\.$/);

      button.click();
      await settle();
      expect(state()).toBe('Off. Nothing is told.');
      expect(link.sent.at(-1)).toEqual({ type: 'bye', tab: service.tab, isOff: true });
      expect(link.closed).toBe(1);
      expect(service.isConnectedSignal()).toBe(false);
    });

    it('should have a name and a description for a screen reader', async () => {
      await open();
      const button = one('dbx-editor-tab-switch button');

      expect(one(`#${button.getAttribute('aria-describedby')?.split(' ')[0]}`).textContent).toContain('It sees what is selected');
      await expectNoA11yViolations(one('dbx-editor-tab-switch'));
    });

    it('should start as it was left in this browser', async () => {
      const storage = new MemoryStorageObject();
      await open({ storage });
      expect(service.isOnSignal()).toBe(false);

      service.setOn(true);
      expect(Array.from({ length: storage.length }, (_, i) => storage.key(i)).some((x) => x?.includes(DBX_EDITOR_TAB_STORAGE_PREFIX))).toBe(true);
      fixture.destroy();
      TestBed.resetTestingModule();

      await open({ storage });
      expect(service.isOnSignal()).toBe(true);
      expect(link.opened).toBe(1);
    });
  });

  // MARK: Report
  describe('the report', () => {
    it('should tell the page, the document and what is selected, right after it was selected', async () => {
      await open();
      sessionOf().setSelection(['a', 'b']);

      const { tab, title, at, isVisible, editors } = await report();

      expect(tab).toBe(service.tab);
      expect(title).toBe(document.title);
      expect(Math.abs(Date.parse(at) - Date.now())).toBeLessThan(1000);
      expect(isVisible).toBe(document.visibilityState === 'visible');
      expect(editors).toHaveLength(1);
      expect(editors[0]).toMatchObject({ document: 'left', label: 'left menu', isActive: true, state: 'ready', revision: 1, savedAt: new Date(1000).toISOString(), saveMode: 'manual', save: 'idle', unsaved: [], isDrafting: false, problems: [], proposals: [] });
      expect(editors[0].selection.map((x) => x.address)).toEqual(['a', 'b']);
      expect(editors[0].selection[1]).toEqual({ address: 'b', kind: 'text', label: 'text b', parent: undefined });
    });

    it('should say when somebody last had the page in front of them', async () => {
      await open();
      const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      const front = await report();
      expect(front.usedAt).toBe(front.at);

      window.dispatchEvent(new Event('blur'));
      hasFocus.mockReturnValue(false);
      await waitMs(20);
      const behind = await report();
      expect(Date.parse(behind.usedAt as string)).toBeLessThan(Date.parse(behind.at));
    });

    it('should hold unsaved changes as the edits of the app, and never the data for Undo', async () => {
      await open();
      server.editByOther([setTestText('e', 'E1')], 'ana', true);
      server.editByOther([setTestText('a', 'A1')], 'ana');
      await settle();
      const [proposal, applied] = server.entries$.value;
      await sessionOf().commit({ label: 'Change b', edits: [setTestText('b', 'B1')] });
      await sessionOf().accept(proposal);
      await sessionOf().revert(applied);

      const { unsaved } = await editor();

      expect(unsaved).toEqual([
        { type: 'edit', by: 'person', label: 'Change b', edits: [setTestText('b', 'B1')] },
        { type: 'accept', by: 'person', label: unsaved[1].label, entry: proposal.id, edits: proposal.edits },
        { type: 'revert', by: 'person', label: unsaved[2].label, entry: applied.id, edits: applied.edits }
      ]);
      expect(JSON.stringify(await report())).not.toContain('undo');
    });

    it('should say that something is being typed, and list it once the text is left', async () => {
      await open();
      typeOnPage('Typed');
      await settle();
      expect(await editor()).toMatchObject({ isDrafting: true, unsaved: [] });

      one('#outside').focus();
      await settle();
      expect(await editor()).toMatchObject({ isDrafting: false, unsaved: [{ edits: [setTestText('b', 'Typed')] }] });
    });

    it('should tell a change that no longer fits, and a proposal that does not', async () => {
      await open();
      server.editByOther([setTestText('b', 'Proposed')], 'ana', true);
      server.editByOther([setTestText('a', 'Also')], 'ana', true);
      await sessionOf().commit({ edits: [setTestText('b', 'Mine')] });
      server.editByOther([{ op: 'section.remove', section: 'b' }]);
      await settle(30);

      const { problems, proposals } = await editor();

      expect(problems).toHaveLength(1);
      expect(problems[0].change.edits).toEqual([setTestText('b', 'Mine')]);
      expect(problems[0].reason).not.toBe('');
      expect(proposals.map((x) => [x.id, x.by, x.isShown, x.reason == null])).toEqual([
        [server.pending[0].id, 'ana', false, false],
        [server.pending[1].id, 'ana', false, true]
      ]);
    });

    it('should say that changes of an earlier visit wait', async () => {
      const storage = new MemoryStorageObject();
      await open({ storage });
      await sessionOf().commit({ edits: [setTestText('b', 'Mine')] });
      await settle(400);
      fixture.destroy();
      TestBed.resetTestingModule();

      await open({ storage });
      service.setOn(true);
      await settle(30);

      expect(await editor()).toMatchObject({ unsaved: [], backup: { changes: 1 } });
    });

    it('should tell loading and failed apart, and refuse to select there', async () => {
      const snapshot$ = new BehaviorSubject<LoadingState<DbxEditorSnapshot<TestPage>>>({ loading: true });
      await open({ snapshot$ });
      expect(await editor()).toMatchObject({ state: 'loading', selection: [] });
      expect((await refusal({ type: 'select', addresses: ['a'] })).code).toBe('EDITOR_TAB_NOT_LOADED');
      expect((await refusal({ type: 'show', proposal: 'x' })).code).toBe('EDITOR_TAB_NOT_LOADED');

      snapshot$.next(errorResult({ code: 'offline', message: 'No connection.' }));
      await settle();
      expect(await editor()).toMatchObject({ state: 'failed', error: 'No connection.' });
    });

    it('should put the editor that was used last first, and tell only the one that was named', async () => {
      await open({ names: ['left', 'right'] });
      one('#right .field').focus();
      await settle();

      expect((await report()).editors.map((x) => [x.document, x.isActive])).toEqual([
        ['right', true],
        ['left', false]
      ]);
      expect((await report({ type: 'read', document: 'left' })).editors.map((x) => x.document)).toEqual(['left']);
      expect((await report({ type: 'read', document: 'nope' })).editors).toHaveLength(2);
    });
  });

  // MARK: Select
  describe('select', () => {
    it('should set the selection and bring the main one into view', async () => {
      await open();

      expect((await editor({ type: 'select', addresses: ['a', 'e'] })).selection.map((x) => x.address)).toEqual(['a', 'e']);
      expect(selectedIn()).toEqual(['a', 'e']);
      expect(scrolled).toEqual([one('#left .s-e')]);

      expect((await editor({ type: 'select', addresses: [] })).selection).toEqual([]);
      expect(scrolled).toHaveLength(1);
    });

    it('should bring into view what is only drawn once it is selected, such as on another page', async () => {
      await open();
      fixture.componentInstance.isPaged.set(true);
      await settle();
      expect(one('#left .s-e')).toBeNull();

      await report({ type: 'select', addresses: ['e'] });
      expect(one('#left .s-e')).not.toBeNull();
      expect(scrolled).toEqual([one('#left .s-e')]);

      // it answers too when there is nothing to draw
      await report({ type: 'select', addresses: ['e'] });
      expect(scrolled).toHaveLength(2);
    });

    it('should leave the selection alone when one of them is not there', async () => {
      await open();
      sessionOf().setSelection(['a']);

      const { code, at } = await refusal({ type: 'select', addresses: ['b', 'nope'] });

      expect([code, at]).toEqual(['EDITOR_TAB_NO_SUCH_ADDRESS', 'nope']);
      expect(selectedIn()).toEqual(['a']);
    });

    it('should work in the editor that is named, and refuse one that is not open', async () => {
      await open({ names: ['left', 'right'] });
      await report({ type: 'select', addresses: ['b'], document: 'right' });
      expect([selectedIn('left'), selectedIn('right')]).toEqual([[], ['b']]);

      const { code, message } = await refusal({ type: 'select', addresses: ['b'], document: 'nope' });
      expect(code).toBe('EDITOR_TAB_NO_DOCUMENT');
      expect(message).toContain('left');
    });

    it('should be refused with no document open', async () => {
      await open({ names: [] });
      expect((await report()).editors).toEqual([]);
      expect((await refusal({ type: 'select', addresses: ['b'] })).code).toBe('EDITOR_TAB_NO_DOCUMENT');
    });

    it.each([['.field'], ['.tool-field']])('should leave somebody alone who types in %s of the panel', async (selector) => {
      await open();
      sessionOf().setSelection(['a']);
      await settle();
      const field = one<HTMLInputElement>(`#left ${selector}`);
      field.focus();
      field.value = 'half a sen';

      const { code, message } = await refusal({ type: 'select', addresses: ['b'] });
      await settle();

      expect(code).toBe('EDITOR_TAB_BUSY');
      expect(message).toBe('Somebody is typing in “left menu”, so the selection was left alone. Ask them to click on the page, and try again.');
      expect(selectedIn()).toEqual(['a']);
      expect(one(`#left ${selector}`)).toBe(field);
      expect(field.value).toBe('half a sen');
      expect(document.activeElement).toBe(field);
    });

    it('should leave a text that is typed on the page as it is, with its caret, and not scroll', async () => {
      await open();
      typeOnPage('Half a sen');

      await report({ type: 'select', addresses: ['a'] });
      await settle();

      expect(selectedIn()).toEqual(['a']);
      expect(document.activeElement).toBe(one('#left .page-text'));
      expect(one('#left .page-text').textContent).toBe('Half a sen');
      expect(sessionOf().statusSignal()).toMatchObject({ isDrafting: true, unsaved: [] });
      expect(scrolled).toEqual([]);
    });

    it('should be refused while something is dragged', async () => {
      await open();
      const draft = sessionOf().beginDraft({ label: 'Drag' });
      draft.update([setTestText('b', 'Moving')]);
      await settle();

      expect((await refusal({ type: 'select', addresses: ['a'] })).message).toContain('Somebody is changing something in “left menu” right now');
      draft.cancel();
      await settle();
      expect((await editor({ type: 'select', addresses: ['a'] })).selection).toHaveLength(1);
    });

    it('should not mind somebody who types beside the editor, or in the other one', async () => {
      await open({ names: ['left', 'right'] });
      one('#outside').focus();
      await report({ type: 'select', addresses: ['a'], document: 'left' });
      expect(document.activeElement).toBe(one('#outside'));

      one('#right .field').focus();
      await report({ type: 'select', addresses: ['b'], document: 'left' });
      await settle();
      expect(selectedIn('left')).toEqual(['b']);
      expect(document.activeElement).toBe(one('#right .field'));
    });
  });

  // MARK: Unapplied
  describe('a text in a tool that is not applied yet', () => {
    const UNAPPLIED = 'Somebody typed in “Words” of “left menu” and has not applied it yet, so the selection was left alone. Ask them to apply it or to take it back, and try again.';

    /**
     * Types into a field as a person does, and clicks beside it then.
     */
    async function typeIn(selector: string, text: string, isLeft = true): Promise<HTMLInputElement> {
      const field = one<HTMLInputElement>(`#left ${selector}`);
      field.focus();
      field.dispatchEvent(new Event('beforeinput', { bubbles: true }));
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));

      if (isLeft) {
        field.blur();
      }

      await settle();
      return field;
    }

    async function press(selector: string): Promise<void> {
      one(`#left ${selector}`).click();
      await settle();
    }

    const selectB = () => service.answer({ type: 'select', addresses: ['b'] });

    async function expectSelectable(): Promise<void> {
      expect(await selectB()).toMatchObject({ ok: true });
      expect((await editor()).unapplied).toEqual([]);
      expect(selectedIn()).toEqual(['b']);
    }

    async function expectRefused(): Promise<void> {
      expect((await editor()).unapplied).toEqual(['Words']);
      expect(await selectB()).toMatchObject({ ok: false, refusal: { code: 'EDITOR_TAB_BUSY', message: UNAPPLIED, at: 'left' } });
      await settle();
      expect(selectedIn()).toEqual(['a']);
    }

    beforeEach(async () => {
      nextWork = undefined;
      TestApplyToolComponent.hasField.set(true);
      await open({ tools: APPLY_TOOLS });
      sessionOf().setSelection(['a']);
      await settle();
    });

    it.each([['.form-field'], ['.own-field']])('should keep what was typed in %s, and say where it is', async (selector) => {
      expect((await editor()).unapplied).toEqual([]);
      const field = await typeIn(selector, 'half a sen');
      expect(document.activeElement).toBe(document.body);

      await expectRefused();
      expect(one(`#left ${selector}`)).toBe(field);
      expect(field.value).toBe('half a sen');
      expect(JSON.stringify(await report())).not.toContain('half a sen');
    });

    it('should not show a proposal over it either', async () => {
      server.editByOther([setTestText('b', 'Proposed')], 'ana', true);
      await typeIn('.form-field', 'half a sen');

      const { code, message } = await refusal({ type: 'show', proposal: server.pending[0].id });
      expect(code).toBe('EDITOR_TAB_BUSY');
      expect(message).toContain('has not applied it yet, so the page was left as it is.');
      expect(sessionOf().proposalsSignal()).toMatchObject([{ isShown: false }]);
    });

    it('should count for somebody who types on the page since', async () => {
      await typeIn('.form-field', 'half a sen');
      typeOnPage('More');
      await settle();
      await expectRefused();
    });

    it.each([
      ['.form-field', '.form-apply'],
      ['.own-field', '.own-apply']
    ])('should be over for %s once %s has gone through', async (field, button) => {
      await typeIn(field, 'done');
      await press(button);
      await expectSelectable();
    });

    it.each([
      ['.form-field', '.own-apply'],
      ['.own-field', '.form-apply']
    ])('should not be over for %s with %s, which is another action', async (field, button) => {
      await typeIn(field, 'half a sen');
      await press(button);
      await expectRefused();
    });

    it('should not be over when the action was refused, and be over when it goes through then', async () => {
      nextWork = async () => ({ ok: false, refusal: { code: 'NO', message: 'No.' } });
      await typeIn('.form-field', 'half a sen');
      await press('.form-apply');
      await expectRefused();

      nextWork = undefined;
      await press('.form-apply');
      await expectSelectable();
    });

    it('should count what is typed while the action works', async () => {
      const work = new Subject<void>();
      nextWork = () => firstValueFrom(work).then(() => ({ ok: true }) as const);
      await typeIn('.form-field', 'one');
      await press('.form-apply');
      await expectRefused();
      await typeIn('.form-field', 'one two');
      work.next();
      await settle();
      await expectRefused();

      await typeIn('.form-field', 'one'); // that is what was applied
      await expectSelectable();
    });

    it('should count the old text when it is typed back while the action works', async () => {
      const work = new Subject<void>();
      nextWork = () => firstValueFrom(work).then(() => ({ ok: true }) as const);
      await typeIn('.own-field', 'new');
      await press('.own-apply');
      await typeIn('.own-field', 'kept');
      work.next();
      await settle();
      await expectRefused();
    });

    it('should be over once a field that the tool clears itself was applied', async () => {
      const field = await typeIn('.form-field', 'a note');
      nextWork = async () => {
        field.value = '';
        return { ok: true };
      };
      await press('.form-apply');
      await expectSelectable();
    });

    it('should be over when the text is typed back, or its field is gone', async () => {
      await typeIn('.own-field', 'kept!');
      await typeIn('.own-field', 'kept');
      expect((await editor()).unapplied).toEqual([]);

      await typeIn('.form-field', 'half a sen');
      expect((await editor()).unapplied).toEqual(['Words']);
      TestApplyToolComponent.hasField.set(false);
      await settle();
      await expectSelectable();
    });

    it('should start from what the form holds when somebody types', async () => {
      const field = one<HTMLInputElement>('#left .own-field');
      field.focus();
      field.value = 'from somebody else';
      await typeIn('.own-field', 'from somebody else!');
      await typeIn('.own-field', 'from somebody else');
      await expectSelectable();
    });

    it('should count a text of the document only while it is refused', async () => {
      await typeIn('.draft-field', 'fits');
      expect(await editor()).toMatchObject({ unapplied: [], unsaved: [{ edits: [setTestText('a', 'fits')] }] });

      const field = await typeIn('.draft-field', 'does not');
      await expectRefused();
      expect(field.value).toBe('does not');

      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      await expectSelectable();
    });

    it('should not count a choice, or a field beside the tools', async () => {
      const choice = one<HTMLInputElement>('#left .choice');
      choice.click();
      choice.blur();
      await typeIn('.field', 'half a sen');
      await expectSelectable();
      expect(one<HTMLInputElement>('#left .field').value).toBe('half a sen');
    });

    it('should be told and refused through the desk of a host too', async () => {
      const desk = new DbxEditorTabDesk({ send: (question) => link.events.next({ question: sentAsText(question) as DbxEditorTabQuestion }), returnTime: 0 });
      vi.spyOn(link, 'send').mockImplementation(async (x) => void desk.receive(sentAsText(x)));
      link.events.next({ isConnected: true });
      await typeIn('.form-field', 'half a sen');

      expect(await desk.ask({ request: { type: 'read' } })).toMatchObject({ ok: true, reports: [{ editors: [{ unapplied: ['Words'] }] }] });
      expect(await desk.ask({ request: { type: 'select', addresses: ['b'] } })).toMatchObject({ ok: false, refusal: { code: 'EDITOR_TAB_BUSY', message: UNAPPLIED } });
      expect(one<HTMLInputElement>('#left .form-field').value).toBe('half a sen');
    });
  });

  // MARK: Show
  describe('show', () => {
    it('should draw the page with a proposal, bring its place into view, and draw the document again', async () => {
      await open();
      server.editByOther([setTestText('e', 'Proposed')], 'ana', true);
      await settle();
      const [{ id }] = server.pending;

      expect((await editor({ type: 'show', proposal: id })).proposals).toMatchObject([{ id, isShown: true }]);
      expect(testPageText(sessionOf().documentSignal(), 'e')).toBe('Proposed');
      expect(scrolled.at(-1)).toBe(one('#left .s-e'));

      expect((await editor({ type: 'show' })).proposals).toMatchObject([{ id, isShown: false }]);
      expect(testPageText(sessionOf().documentSignal(), 'e')).not.toBe('Proposed');
      expect(await editor()).toMatchObject({ unsaved: [] });
    });

    it('should say why a proposal cannot be shown', async () => {
      await open();
      server.editByOther([setTestText('b', 'Proposed')], 'ana', true);
      server.editByOther([{ op: 'section.remove', section: 'b' }]);
      await settle(30);

      const unfit = await refusal({ type: 'show', proposal: server.pending[0].id });
      expect([unfit.code, unfit.at]).toEqual(['EDITOR_TAB_NO_SUCH_PROPOSAL', server.pending[0].id]);
      expect(unfit.message).toContain('does not fit the document any more');
      expect((await refusal({ type: 'show', proposal: 'nope' })).message).toBe('The proposal nope is not pending.');
    });

    it('should not change the text under somebody who types on the page', async () => {
      await open();
      server.editByOther([setTestText('b', 'Proposed')], 'ana', true);
      typeOnPage('Half a sen');
      await settle();

      expect((await refusal({ type: 'show', proposal: server.pending[0].id })).code).toBe('EDITOR_TAB_BUSY');
      expect(one('#left .page-text').textContent).toBe('Half a sen');
    });
  });

  it('should refuse a request it does not know, such as from a newer command', async () => {
    await open();
    expect((await refusal({ type: 'edit', edits: [] })).code).toBe('EDITOR_TAB_BAD_REQUEST');
    expect((await refusal(undefined)).code).toBe('EDITOR_TAB_BAD_REQUEST');
  });

  // MARK: Way In
  describe('the way in', () => {
    const ask = (input?: Partial<DbxEditorTabQuestion>): DbxEditorTabQuestion => ({ id: 'q1', until: Date.now() + 1000, request: { type: 'read' }, ...input });
    const answers = () => link.sent.flatMap((x) => (x.type === 'answer' ? [x] : []));

    it('should say hello each time it is connected', async () => {
      await open();
      expect(link.sent).toEqual([]);

      link.events.next({ isConnected: true });
      expect(link.sent).toEqual([{ type: 'hello', tab: service.tab, title: document.title }]);
      expect(service.isConnectedSignal()).toBe(true);

      link.events.next({ isConnected: false });
      expect(service.isConnectedSignal()).toBe(false);
      link.events.next({ isConnected: true });
      expect(link.types).toEqual(['hello', 'hello']);
    });

    it('should say bye when the page goes, and hello when the browser brings it back', async () => {
      await open();
      const show = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));

      window.dispatchEvent(new Event('pagehide'));
      show(false);
      expect(link.sent).toEqual([{ type: 'bye', tab: service.tab }]);

      show(true);
      expect(link.types).toEqual(['bye', 'hello']);
    });

    it('should answer a question for this page or for all, once', async () => {
      await open();
      link.events.next({ question: ask() });
      link.events.next({ question: ask() });
      link.events.next({ question: ask({ id: 'q2', to: service.tab }) });
      await settle();

      expect(answers().map((x) => [x.question, x.answer.ok])).toEqual([
        ['q1', true],
        ['q2', true]
      ]);
    });

    it('should leave alone what is for another page, or late', async () => {
      await open();
      link.events.next({ question: ask({ to: 'other', request: { type: 'select', addresses: ['a'] } }) });
      link.events.next({ question: ask({ id: 'q2', until: Date.now() - 1, request: { type: 'select', addresses: ['a'] } }) });
      await settle();

      expect(answers()).toEqual([]);
      expect(selectedIn()).toEqual([]);
      expect(service.lastAskedAtSignal()).toBeUndefined();
    });

    it('should say so when an answer did not get through, without what was in it', async () => {
      await open();
      await sessionOf().commit({ edits: [setTestText('b', 'private words')] });
      const log = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
      link.fails = (x) => x.type === 'answer' && x.answer.ok;
      link.events.next({ question: ask() });
      await settle();

      expect(answers()).toMatchObject([{ question: 'q1', answer: { ok: false, refusal: { code: 'EDITOR_TAB_ANSWER_LOST' } } }]);
      expect(JSON.stringify(answers())).not.toContain('private words');
      log.forEach((x) => expect(x).not.toHaveBeenCalled());

      link.fails = () => true; // the host is gone
      link.events.next({ question: ask({ id: 'q2' }) });
      await settle();
      expect(answers()).toHaveLength(1);
    });

    it('should count as not connected when the way in breaks', async () => {
      await open();
      link.events.next({ isConnected: true });
      link.events.error(new Error('Broken.'));
      expect(service.isConnectedSignal()).toBe(false);
    });

    it('should work together with the desk of a host', async () => {
      await open();
      const desk = new DbxEditorTabDesk({ send: (question) => link.events.next({ question: sentAsText(question) as DbxEditorTabQuestion }), returnTime: 0 });
      const send = link.send.bind(link);
      vi.spyOn(link, 'send').mockImplementation(async (x) => {
        await send(x);
        desk.receive(sentAsText(x));
      });

      expect(await desk.ask({ request: { type: 'read' } })).toMatchObject({ ok: false, refusal: { code: 'EDITOR_TAB_NONE' } });

      link.events.next({ isConnected: true });
      await settle();
      await sessionOf().commit({ edits: [setTestText('b', 'B1')] });
      expect(await desk.ask({ request: { type: 'select', addresses: ['b'] } })).toMatchObject({ ok: true, silent: [], reports: [{ tab: service.tab, editors: [{ document: 'left', selection: [{ address: 'b' }], unsaved: [{ edits: [setTestText('b', 'B1')] }] }] }] });

      one('#left .field').focus();
      expect(await desk.ask({ request: { type: 'select', addresses: ['a'] } })).toMatchObject({ ok: false, refusal: { code: 'EDITOR_TAB_BUSY' } });

      service.setOn(false);
      await settle();
      expect(desk.tabs).toEqual([]);
    });
  });
});
