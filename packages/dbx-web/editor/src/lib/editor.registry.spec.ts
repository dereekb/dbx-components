import { afterEach, describe, expect, it, vi } from 'vitest';
import { Component, inject, provideZonelessChangeDetection, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideDbxRouterWebUiRouterProviderConfig } from '@dereekb/dbx-web';
import { type Maybe } from '@dereekb/util';
import { TransitionService } from '@uirouter/core';
import { of } from 'rxjs';
import { TEST_TOOLS, TestEditorPage, TestPageComponent, TestTransitionService } from '../test/component';
import { setTestText, TEST_PAGE } from '../test/page';
import { TestServer, type TestSource } from '../test/server';
import { DbxEditorBarComponent } from './editor.bar.component';
import { DbxEditorDirective } from './editor.directive';
import { DbxEditorFrameComponent } from './editor.frame.component';
import { DbxEditorKeysDirective } from './editor.keys.directive';
import { DbxEditorRegistry } from './editor.registry';
import { type DbxEditorSession } from './editor.session';
import { DbxEditorToolPanelComponent } from './editor.tool.panel.component';

interface TestEditorOfSeveral {
  readonly name: string;
  readonly server: TestServer;
  readonly source: Maybe<TestSource>;
  readonly hasKeys: boolean;
}

@Component({
  template: `
    @for (one of editors(); track one.name) {
      <section [id]="one.name">
        <dbx-editor-frame [dbxEditor]="one.source" #editor="dbxEditor" [dbxEditorLabel]="one.name" dbxEditorSaveMode="manual" [dbxEditorBackup]="false" [dbxEditorKeys]="one.hasKeys">
          <dbx-editor-bar bar></dbx-editor-bar>
          <dbx-test-page [page]="editor.session.documentSignal()"></dbx-test-page>
          <div panel>
            <dbx-editor-tool-panel [tools]="tools"></dbx-editor-tool-panel>
            <input class="field" aria-label="Field" />
          </div>
        </dbx-editor-frame>
      </section>
    }
    <button id="outside">Outside</button>
  `,
  imports: [DbxEditorBarComponent, DbxEditorDirective, DbxEditorFrameComponent, DbxEditorKeysDirective, DbxEditorToolPanelComponent, TestPageComponent]
})
class TestSeveralEditorsComponent {
  readonly tools = TEST_TOOLS;
  readonly registry = inject(DbxEditorRegistry);
  readonly editors = signal<readonly TestEditorOfSeveral[]>([]);
}

type TestPageOfSeveral = TestEditorPage<TestSeveralEditorsComponent>;

describe('several editors on one screen', () => {
  let fixture: ComponentFixture<TestSeveralEditorsComponent>;
  let transitions: TestTransitionService;

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 30));
    await fixture.whenStable();
  }

  async function open(...names: readonly string[]): Promise<readonly TestPageOfSeveral[]> {
    transitions = new TestTransitionService();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideDbxRouterWebUiRouterProviderConfig(), { provide: TransitionService, useValue: transitions }] });
    fixture = TestBed.createComponent(TestSeveralEditorsComponent);
    document.body.appendChild(fixture.nativeElement);

    const editors = names.map((name) => {
      const server = new TestServer(TEST_PAGE);
      return { name, server, source: server.source(), hasKeys: true };
    });

    fixture.componentInstance.editors.set(editors);
    await settle();
    return editors.map(({ name, server }) => new TestEditorPage({ fixture, server, transitions, root: fixture.debugElement.children.find((x) => x.nativeElement.id === name) }));
  }

  async function change(name: string, values: Partial<TestEditorOfSeveral>): Promise<void> {
    fixture.componentInstance.editors.update((x) => x.map((y) => (y.name === name ? { ...y, ...values } : y)));
    await settle();
  }

  async function press(target: HTMLElement): Promise<void> {
    target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await settle();
  }

  function activities(): string {
    return Array.from(document.querySelectorAll('.dbx-editor'))
      .map((x) => ['active', 'inactive'].filter((y) => x.classList.contains(`dbx-editor-${y}`)).join('+') || 'none')
      .join(' ');
  }

  function textsOfB(...pages: readonly TestPageOfSeveral[]): readonly string[] {
    return pages.map((x) => x.text('#b'));
  }

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
  });

  // MARK: Active
  describe('which one is active', () => {
    it('should mark nothing while there is only one', async () => {
      const [x] = await open('left');
      await x.click('#b');
      expect(activities()).toBe('none');
      expect(fixture.componentInstance.registry.activeSignal()).toBe(x.session);
    });

    it('should be the first one until another is pressed or has the focus', async () => {
      const [left, right] = await open('left', 'right');
      expect(activities()).toBe('active inactive');

      await press(right.one('.own-box'));
      expect(activities()).toBe('inactive active');

      left.one('.field').focus();
      await settle();
      expect(activities()).toBe('active inactive');

      await right.click('#b'); // a click with no press before it, such as from a screen reader
      expect(activities()).toBe('inactive active');
    });

    it('should stay the one used last when something outside is used', async () => {
      const [, right] = await open('left', 'right');
      await press(right.one('#b'));
      const outside = fixture.nativeElement.querySelector('#outside') as HTMLElement;
      await press(outside);
      outside.focus();
      await settle();
      expect(activities()).toBe('inactive active');
    });

    it('should count a press that something inside keeps to itself', async () => {
      const [, right] = await open('left', 'right');
      right.one('#b').addEventListener('pointerdown', (x) => x.stopPropagation());
      await press(right.one('#b'));
      expect(activities()).toBe('inactive active');
    });

    it('should be the one that was used before, when the active one closes', async () => {
      const [first, second, third] = await open('first', 'second', 'third');
      await press(second.one('#b'));
      await press(third.one('#b'));
      expect(activities()).toBe('inactive inactive active');

      await change('third', { source: undefined });
      expect(activities()).toBe('inactive active none');
      expect(fixture.componentInstance.registry.editorsSignal()).toEqual([first.session, second.session]);

      fixture.componentInstance.editors.update((x) => x.filter((y) => y.name !== 'second'));
      await settle();
      expect(activities()).toBe('none none');
    });

    it('should not be one that opens a document again, unless the focus is in it', async () => {
      const [left, right] = await open('left', 'right');
      await change('left', { source: undefined });
      await change('left', { source: left.server.source() });
      expect(activities()).toBe('inactive active');

      await change('right', { source: undefined });
      right.one('.field').focus();
      await change('right', { source: right.server.source() });
      expect(activities()).toBe('inactive active');
    });
  });

  it('should know where each open editor is, until it closes', async () => {
    const [left, right] = await open('left', 'right');
    const { registry } = fixture.componentInstance;
    const { session } = right;

    expect(registry.infoOf(left.session)?.labelSignal()).toBe('left');
    expect(registry.infoOf(session)?.element).toBe(right.one('.dbx-editor'));
    expect(registry.infoOf(session)?.canvas.elementOf('b')).toBe(right.one('#b'));

    await change('right', { source: undefined });
    expect(registry.infoOf(session)).toBeUndefined();
  });

  // MARK: Keys
  describe('the keys', () => {
    it('should undo, redo and save only in the one used last', async () => {
      const [left, right] = await open('left', 'right');

      for (const x of [left, right]) {
        await x.session.commit({ edits: [setTestText('b', 'B1')] });
      }

      await press(right.one('#a'));
      await right.key('z', { metaKey: true });
      expect(textsOfB(left, right)).toEqual(['B1 More', 'B More']);

      await press(left.one('#a'));
      await left.key('z', { metaKey: true });
      expect(textsOfB(left, right)).toEqual(['B More', 'B More']);
      await left.key('Z', { metaKey: true, shiftKey: true });
      expect(textsOfB(left, right)).toEqual(['B1 More', 'B More']);

      await press(right.one('#a'));
      await right.key('y', { ctrlKey: true });
      const event = await right.key('s', { metaKey: true });
      await settle();
      expect(event.defaultPrevented).toBe(true);
      expect([left, right].map((x) => x.session.hasUnsavedSignal())).toEqual([true, false]);
    });

    it('should go out with Escape, and move with Alt, only in the one used last', async () => {
      const [left, right] = await open('left', 'right');

      for (const x of [left, right]) {
        x.session.setSelection(['d']);
      }

      await settle();
      await press(right.one('#d'));
      await right.key('Escape');
      expect([left.selected, right.selected]).toEqual([['d'], ['row']]);

      const before = left.layout;
      left.one('#b').focus();
      await left.key('ArrowDown', { altKey: true }, left.one('#b'));
      await settle();
      expect(left.layout).not.toBe(before);
      expect(right.layout).toBe(before);
    });

    it('should reach nothing when the one used last has none', async () => {
      const [left, right] = await open('left', 'right');
      await change('right', { hasKeys: false });

      for (const x of [left, right]) {
        await x.session.commit({ edits: [setTestText('b', 'B1')] });
      }

      await press(right.one('#a'));
      const event = await right.key('z', { metaKey: true });
      expect(event.defaultPrevented).toBe(false);
      expect(textsOfB(left, right)).toEqual(['B1 More', 'B1 More']);
    });

    it('should go to the other one when the one used last closes', async () => {
      const [left, right] = await open('left', 'right');
      await left.session.commit({ edits: [setTestText('b', 'B1')] });
      await press(right.one('#a'));
      await change('right', { source: undefined });
      await left.key('z', { metaKey: true });
      expect(textsOfB(left)).toEqual(['B More']);
    });
  });

  // MARK: Focus
  describe('the focus', () => {
    it('should come back into the editor that lost it, and not into the other one', async () => {
      const [left, right] = await open('left', 'right');
      left.one('#b').focus();
      right.one('#c').focus();
      await right.session.commit({ edits: [{ op: 'section.remove', section: 'c' }] });
      await settle();
      expect(right.element.contains(document.activeElement)).toBe(true);
      expect(document.activeElement).not.toBe(document.body);
      expect(activities()).toBe('inactive active');
    });

    it('should not be taken by an editor that somebody has left', async () => {
      const [left, right] = await open('left', 'right');
      left.one('#b').focus();
      await right.click('.own-box'); // it takes no focus
      (document.activeElement as HTMLElement).blur();
      await right.click('.own-box');
      await left.session.commit({ edits: [{ op: 'section.remove', section: 'b' }] });
      await settle();
      expect(document.activeElement).toBe(document.body);
      expect(activities()).toBe('inactive active');
    });
  });

  // MARK: Names
  it('should name the document at the bar and the panel', async () => {
    const [left] = await open('left', 'right');
    const bar = left.one('.dbx-editor-bar');
    expect([bar.getAttribute('role'), bar.getAttribute('aria-label')]).toEqual(['group', 'left']);
    expect(left.one('.dbx-editor-frame-panel').getAttribute('aria-label')).toBe('Tools, left');
  });

  it('should ask for each one by its name before a page change, one after the other', async () => {
    const [left, right] = await open('left', 'right');
    const answers = ['discard', 'stay', 'stay'];
    const prompts: string[] = [];
    let openCount = 0;
    let maxOpenCount = 0;

    vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(((_component: unknown, config: { readonly data: { readonly prompt: string } }) => {
      prompts.push(config.data.prompt);
      openCount += 1;
      maxOpenCount = Math.max(maxOpenCount, openCount);
      return { afterClosed: () => of(answers.shift()), close: () => (openCount -= 1) };
    }) as never);

    for (const x of [left, right]) {
      await x.session.commit({ edits: [setTestText('b', 'B1')] });
    }

    await settle();
    expect(await transitions.leave()).toBe(false);
    expect(prompts).toEqual(['You have unsaved changes in "left".', 'You have unsaved changes in "right".']);
    expect(maxOpenCount).toBe(1);
    expect(textsOfB(left, right)).toEqual(['B1 More', 'B1 More']); // leaving one does not throw it away when the other one stays

    expect(await transitions.leave()).toBe(false);
    expect(prompts.length).toBe(3); // whoever stays is not asked again
  });
});

describe('DbxEditorRegistry', () => {
  it('should keep the order of use', () => {
    const registry = TestBed.inject(DbxEditorRegistry);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }) as unknown as DbxEditorSession);
    const order = () => registry.editorsSignal().map((x) => x.id);
    expect(registry.activeSignal()).toBeUndefined();

    registry.register(a);
    const unregisterB = registry.register(b);
    expect([order(), registry.activeSignal()]).toEqual([['b', 'a'], a]);
    expect([registry.activityOf(a), registry.activityOf(b), registry.activityOf(c)]).toEqual(['active', 'inactive', undefined]);

    registry.setActive(c); // it is not open
    expect(order()).toEqual(['b', 'a']);

    registry.setActive(b);
    expect(order()).toEqual(['a', 'b']);

    unregisterB();
    expect([order(), registry.activityOf(a)]).toEqual([['a'], undefined]);
  });
});
