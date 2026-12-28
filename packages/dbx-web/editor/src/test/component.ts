import { Component, type DebugElement, type EnvironmentProviders, input, provideZonelessChangeDetection, type Provider, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NgTemplateOutlet } from '@angular/common';
import { provideDbxRouterWebUiRouterProviderConfig } from '@dereekb/dbx-web';
import { type Maybe } from '@dereekb/util';
import { TransitionService } from '@uirouter/core';
import { DbxEditorBarComponent } from '../lib/editor.bar.component';
import { DbxEditorChangeListComponent } from '../lib/editor.change.list.component';
import { DbxEditorDirective } from '../lib/editor.directive';
import { DbxEditorEntryListComponent } from '../lib/editor.entry.list.component';
import { DbxEditorFrameComponent } from '../lib/editor.frame.component';
import { DbxEditorKeysDirective } from '../lib/editor.keys.directive';
import { DbxEditorMoveButtonsComponent } from '../lib/editor.move.buttons.component';
import { DbxEditorOwnSelectionDirective } from '../lib/editor.own.selection.directive';
import { DbxEditorProblemListComponent } from '../lib/editor.problem.list.component';
import { DbxEditorContainerDirective, DbxEditorSectionDirective } from '../lib/editor.section.directive';
import { DbxEditorSelectableDirective } from '../lib/editor.selectable.directive';
import { type DbxEditorSaveMode, type DbxEditorSession } from '../lib/editor.session';
import { type DbxEditorTool } from '../lib/editor.tool';
import { DbxEditorToolPanelComponent } from '../lib/editor.tool.panel.component';
import { TEST_PAGE, type TestEdit, type TestPage, testPageLayout, testSectionsIn, type TestUndo } from './page';
import { TestServer, type TestSource, type TestSourceInput, waitMs } from './server';

/**
 * A page as an app draws it. It knows nothing of an editor.
 */
@Component({
  selector: 'dbx-test-page',
  template: `
    <div class="sections" dbxEditorContainer>
      @for (section of sectionsIn(); track section.id) {
        <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: section }"></ng-container>
      }
    </div>
    <a class="own" href="#top" tabindex="-1" aria-current="page" [dbxEditorSelectable]="'a/text'">Top</a>
    <p [dbxEditorSelectable]="'gone'">Not in the document</p>
    <div class="own-selection" dbxEditorOwnSelection><b class="own-box">Box</b></div>
    <ng-template #one let-section>
      @switch (section.kind) {
        @case ('heading') {
          <h2 class="title" [id]="section.id" [dbxEditorSection]="section.id">
            <span [dbxEditorSelectable]="section.id + '/text'">{{ section.slots.text }}</span>
          </h2>
        }
        @case ('columns') {
          <section [id]="section.id" [dbxEditorSection]="section.id" [dbxEditorContainer]="section.id" [dbxEditorContainerPointerOnly]="isRowPointerOnly()">
            @for (x of sectionsIn(section.id); track x.id) {
              <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: x }"></ng-container>
            }
          </section>
        }
        @default {
          <p [id]="section.id" [dbxEditorSection]="section.id">
            {{ section.slots.text ?? 'Photo' }}
            <a href="#more">More</a>
          </p>
        }
      }
    </ng-template>
  `,
  imports: [DbxEditorContainerDirective, DbxEditorOwnSelectionDirective, DbxEditorSectionDirective, DbxEditorSelectableDirective, NgTemplateOutlet]
})
export class TestPageComponent {
  readonly page = input<Maybe<TestPage>>();
  readonly isRowPointerOnly = input(false);

  sectionsIn(container?: string) {
    const page = this.page();
    return page == null ? [] : testSectionsIn(page, container);
  }
}

/**
 * A list of what lies directly on the page, with the addresses it has there. It scrolls by itself.
 */
@Component({
  selector: 'dbx-test-list',
  template: `
    <div class="list" style="overflow-y: auto" dbxEditorContainer>
      @for (section of sectionsIn(); track section.id) {
        <div [attr.data-row]="section.id" [dbxEditorSection]="section.id">{{ section.id }}</div>
      }
    </div>
  `,
  imports: [DbxEditorContainerDirective, DbxEditorSectionDirective]
})
export class TestListComponent {
  readonly page = input<Maybe<TestPage>>();

  sectionsIn() {
    const page = this.page();
    return page == null ? [] : testSectionsIn(page);
  }
}

export const TEST_TOOLS: readonly DbxEditorTool<TestPage, TestEdit>[] = [
  { name: 'section.hide', label: 'Hide', kinds: ['heading', 'text'], max: 10, edits: ({ selection }) => selection.map((x) => ({ op: 'section.hide', section: x.address, hidden: true })) },
  { name: 'section.break', label: 'Break', kinds: ['heading'], edits: () => [{ op: 'section.remove', section: 'nope' }] }
];

/**
 * Where a second drawing of the sections is, in a list.
 */
export type TestListPlace = 'page' | 'panel';

@Component({
  template: `
    <dbx-editor-frame [dbxEditor]="source()" #editor="dbxEditor" [dbxEditorSaveMode]="saveMode()" [dbxEditorBackup]="backup()" dbxEditorKeys>
      <dbx-editor-bar bar saveText="Publish"></dbx-editor-bar>
      <dbx-test-page [page]="pageOf(editor.session)" [isRowPointerOnly]="isRowPointerOnly()"></dbx-test-page>
      @if (listIn() === 'page') {
        <dbx-test-list [page]="editor.session.documentSignal()"></dbx-test-list>
      }
      <div panel>
        @if (listIn() === 'panel') {
          <dbx-test-list [page]="editor.session.documentSignal()"></dbx-test-list>
        }
        <dbx-editor-tool-panel [tools]="tools()"></dbx-editor-tool-panel>
        <dbx-editor-move-buttons></dbx-editor-move-buttons>
        <dbx-editor-problem-list></dbx-editor-problem-list>
        <dbx-editor-entry-list></dbx-editor-entry-list>
        <dbx-editor-change-list></dbx-editor-change-list>
        <input class="field" aria-label="Field" />
      </div>
    </dbx-editor-frame>
  `,
  imports: [DbxEditorBarComponent, DbxEditorChangeListComponent, DbxEditorDirective, DbxEditorEntryListComponent, DbxEditorFrameComponent, DbxEditorKeysDirective, DbxEditorMoveButtonsComponent, DbxEditorProblemListComponent, DbxEditorToolPanelComponent, TestListComponent, TestPageComponent]
})
export class TestEditorHostComponent {
  readonly source = signal<Maybe<TestSource>>(undefined);
  readonly saveMode = signal<DbxEditorSaveMode>('manual');
  readonly backup = signal<Maybe<boolean>>(undefined);
  readonly isRowPointerOnly = signal(false);
  /**
   * Whether only the selected section is drawn, as in an app that turns its page to what is selected.
   */
  readonly isPaged = signal(false);
  readonly listIn = signal<Maybe<TestListPlace>>(undefined);
  readonly tools = signal<readonly DbxEditorTool<TestPage, TestEdit>[]>(TEST_TOOLS);

  pageOf(session: DbxEditorSession<TestPage, TestEdit, TestUndo>): Maybe<TestPage> {
    const page = session.documentSignal();
    const selected = session.selectionSignal().at(-1)?.address.split('/')[0]; // a text is on the page of its section
    return page == null || !this.isPaged() ? page : { sections: page.sections.filter((x) => x.id === selected) };
  }
}

/**
 * Stands in for the router: it only keeps what wants to hear about a page change.
 */
export class TestTransitionService {
  readonly hooks: ((transition: unknown) => unknown)[] = [];

  onStart(_criteria: unknown, hook: (transition: unknown) => unknown): () => void {
    this.hooks.push(hook);
    return () => this.hooks.splice(this.hooks.indexOf(hook), 1);
  }

  /**
   * Tries to leave the page. The hooks are asked one after the other, and the first that says no is the last one, as the router does it.
   *
   * @returns Whether every hook lets it through.
   */
  async leave(): Promise<boolean> {
    let result = true;

    for (const hook of this.hooks) {
      result = result && (await hook({ dynamic: () => false })) !== false;
    }

    return result;
  }
}

function mouseEvent(type: string, clientX: number, clientY: number): MouseEvent {
  // without `buttons` and `detail` the CDK takes it for one of a screen reader
  return new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button: 0, buttons: type === 'mouseup' ? 0 : 1, detail: 1 });
}

/**
 * Gives the page a layout, which jsdom does not have: 400 wide, each section 50 high and a row of columns 100 high, 10 apart. The sections of a row lie side by side in it, 10 from its edges.
 *
 * The list is beside it, from 500 to 700 and 90 high. Its rows are 30 high, and follow its `scrollTop`.
 *
 * The place to drop something on the shelf is above the list: from 500 to 700, and from -60 to -10.
 *
 * It is worked out from the DOM each time, so it follows the page.
 *
 * @param element - The element to measure.
 * @returns Its box. Everything that is not a section or holds some is empty.
 */
export function testRectOf(element: Element): DOMRect {
  const heightOf = (x: Element) => (x.tagName === 'SECTION' ? 100 : 50);
  const parent = element.parentElement;
  let result = new DOMRect();

  if (element.matches('.sections, .dbx-editor-marks-layer')) {
    const sections = Array.from(document.querySelector('.sections')?.children ?? []);
    result = new DOMRect(
      0,
      0,
      400,
      sections.reduce((sum, x) => sum + heightOf(x) + 10, -10)
    );
  } else if (element.matches('.dbx-editor-shelf-zone')) {
    result = new DOMRect(500, -60, 200, 50);
  } else if (element.matches('.list')) {
    result = new DOMRect(500, 0, 200, 90);
  } else if (parent?.matches('.list')) {
    result = new DOMRect(500, 30 * Array.from(parent.children).indexOf(element) - parent.scrollTop, 200, 30);
  } else if (parent?.matches('.sections')) {
    const before = Array.from(parent.children).slice(0, Array.from(parent.children).indexOf(element));
    result = new DOMRect(
      0,
      before.reduce((sum, x) => sum + heightOf(x) + 10, 0),
      400,
      heightOf(element)
    );
  } else if (parent?.matches('.sections > section')) {
    const width = 380 / parent.children.length;
    result = new DOMRect(10 + width * Array.from(parent.children).indexOf(element), testRectOf(parent).top + 10, width - 10, 80);
  }

  return result;
}

export interface OpenTestComponentInput extends TestSourceInput {
  readonly server?: Maybe<TestServer>;
  readonly backup?: Maybe<boolean>;
  /**
   * Whether the row of columns takes sections by pointer only.
   */
  readonly isRowPointerOnly?: Maybe<boolean>;
  readonly listIn?: Maybe<TestListPlace>;
  readonly tools?: Maybe<readonly DbxEditorTool<TestPage, TestEdit>[]>;
  readonly providers?: Maybe<readonly (Provider | EnvironmentProviders)[]>;
}

export interface TestEditorPageConfig<H> {
  readonly fixture: ComponentFixture<H>;
  readonly server: TestServer;
  readonly transitions: TestTransitionService;
  /**
   * What holds the element of the editor, since one host may have several editors. Defaults to the host.
   */
  readonly root?: Maybe<DebugElement>;
}

/**
 * The whole editor on a page, with what a spec does to it.
 */
export class TestEditorPage<H = TestEditorHostComponent> {
  readonly fixture: ComponentFixture<H>;
  readonly server: TestServer;
  readonly transitions: TestTransitionService;
  readonly root: DebugElement;

  constructor(config: TestEditorPageConfig<H>) {
    this.fixture = config.fixture;
    this.server = config.server;
    this.transitions = config.transitions;
    this.root = config.root ?? config.fixture.debugElement;
  }

  get element(): HTMLElement {
    return this.root.nativeElement as HTMLElement;
  }

  get session(): DbxEditorSession<TestPage, TestEdit, TestUndo> {
    return this.root.children[0].injector.get(DbxEditorDirective).session as DbxEditorSession<TestPage, TestEdit, TestUndo>;
  }

  get selected(): readonly string[] {
    return this.session.selectionSignal().map((x) => x.address);
  }

  /**
   * The order of the page that is on show, such as `a b row(c d) e`.
   *
   * @returns The order.
   */
  get layout(): string {
    return testPageLayout(this.session.documentSignal() as TestPage);
  }

  one(selector: string): HTMLElement {
    const result = this.element.querySelector<HTMLElement>(selector);

    if (result == null) {
      throw new Error(`There is no ${selector}.`);
    }

    return result;
  }

  text(selector: string): string {
    return (this.element.querySelector(selector)?.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
  }

  /**
   * The button with a label or a text.
   *
   * @param name - The start of its label or text. Its icon does not count.
   * @returns The button. None = there is none.
   */
  button(name: string): Maybe<HTMLButtonElement> {
    return Array.from(this.element.querySelectorAll('button')).find((x) => {
      const icon = x.querySelector('mat-icon')?.textContent ?? '';
      return (x.getAttribute('aria-label') ?? (x.textContent ?? '').replace(icon, '')).trim().startsWith(name);
    });
  }

  async press(name: string): Promise<void> {
    const button = this.button(name);

    if (button == null) {
      throw new Error(`There is no button ${name}.`);
    }

    button.click();
    await this.settle();
  }

  async click(selector: string, init?: MouseEventInit): Promise<MouseEvent> {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
    this.one(selector).dispatchEvent(event);
    await this.settle(1);
    return event;
  }

  async key(key: string, init?: KeyboardEventInit, target: EventTarget = document.body): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    await this.settle(10);
    return event;
  }

  /**
   * Presses the mouse on the grip, and moves it from point to point. It stays pressed until `release`.
   *
   * @param points - Where to, in the window.
   */
  async drag(...points: readonly (readonly [number, number])[]): Promise<void> {
    await this.dragFrom('.dbx-editor-mark .dbx-editor-grip', ...points);
  }

  /**
   * The same as `drag`, with another grip, such as one on the shelf.
   *
   * @param selector - The grip.
   * @param points - Where to, in the window.
   */
  async dragFrom(selector: string, ...points: readonly (readonly [number, number])[]): Promise<void> {
    this.one(selector).dispatchEvent(mouseEvent('mousedown', 0, 0));
    await this.dragTo([20, 0], ...points); // the CDK begins once the mouse has moved a little
  }

  async dragTo(...points: readonly (readonly [number, number])[]): Promise<void> {
    for (const [x, y] of points) {
      document.dispatchEvent(mouseEvent('mousemove', x, y));
      await this.settle(5);
    }
  }

  async release(x: number, y: number): Promise<void> {
    document.dispatchEvent(mouseEvent('mouseup', x, y));
    await this.settle();
  }

  async settle(ms = 30): Promise<void> {
    await waitMs(ms);
    await this.fixture.whenStable();
  }
}

/**
 * Draws the editor and waits until the page is on show.
 *
 * @param saveMode - When it saves.
 * @param input - What is special about it.
 * @returns The page.
 */
export async function openTestPage(saveMode: DbxEditorSaveMode, input?: OpenTestComponentInput): Promise<TestEditorPage> {
  const transitions = new TestTransitionService();
  const server = input?.server ?? new TestServer(TEST_PAGE);

  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideDbxRouterWebUiRouterProviderConfig(), { provide: TransitionService, useValue: transitions }, ...(input?.providers ?? [])] });

  const fixture = TestBed.createComponent(TestEditorHostComponent);
  document.body.appendChild(fixture.nativeElement); // keys and focus need the element in the document

  fixture.componentInstance.saveMode.set(saveMode);
  fixture.componentInstance.backup.set(input?.backup);
  fixture.componentInstance.isRowPointerOnly.set(input?.isRowPointerOnly === true);
  fixture.componentInstance.listIn.set(input?.listIn);
  fixture.componentInstance.source.set(server.source(input));

  if (input?.tools != null) {
    fixture.componentInstance.tools.set(input.tools);
  }

  const page = new TestEditorPage({ fixture, server, transitions });
  await page.settle();
  return page;
}
