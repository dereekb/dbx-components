import { Component, type EnvironmentProviders, input, provideZonelessChangeDetection, type Provider, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NgTemplateOutlet } from '@angular/common';
import { provideDbxRouterWebUiRouterProviderConfig } from '@dereekb/dbx-web';
import { type Maybe } from '@dereekb/util';
import { TransitionService } from '@uirouter/core';
import { DbxEditorBarComponent } from '../lib/editor.bar.component';
import { DbxEditorDirective } from '../lib/editor.directive';
import { DbxEditorEntryListComponent } from '../lib/editor.entry.list.component';
import { DbxEditorFrameComponent } from '../lib/editor.frame.component';
import { DbxEditorKeysDirective } from '../lib/editor.keys.directive';
import { DbxEditorProblemListComponent } from '../lib/editor.problem.list.component';
import { DbxEditorSelectableDirective } from '../lib/editor.selectable.directive';
import { type DbxEditorSaveMode, type DbxEditorSession } from '../lib/editor.session';
import { type DbxEditorTool } from '../lib/editor.tool';
import { DbxEditorToolPanelComponent } from '../lib/editor.tool.panel.component';
import { TEST_PAGE, type TestEdit, type TestPage, testSectionsIn, type TestUndo } from './page';
import { TestServer, type TestSource, type TestSourceInput, waitMs } from './server';

/**
 * A page as an app draws it. It knows nothing of an editor.
 */
@Component({
  selector: 'dbx-test-page',
  template: `
    @for (section of sectionsIn(); track section.id) {
      <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: section }"></ng-container>
    }
    <a class="own" href="#top" tabindex="-1" aria-current="page" [dbxEditorSelectable]="'a/text'">Top</a>
    <p [dbxEditorSelectable]="'gone'">Not in the document</p>
    <ng-template #one let-section>
      @switch (section.kind) {
        @case ('heading') {
          <h2 class="title" [id]="section.id" [dbxEditorSelectable]="section.id">
            <span [dbxEditorSelectable]="section.id + '/text'">{{ section.slots.text }}</span>
          </h2>
        }
        @case ('columns') {
          <section [id]="section.id" [dbxEditorSelectable]="section.id">
            @for (x of sectionsIn(section.id); track x.id) {
              <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: x }"></ng-container>
            }
          </section>
        }
        @default {
          <p [id]="section.id" [dbxEditorSelectable]="section.id">
            {{ section.slots.text ?? 'Photo' }}
            <a href="#more">More</a>
          </p>
        }
      }
    </ng-template>
  `,
  imports: [DbxEditorSelectableDirective, NgTemplateOutlet]
})
export class TestPageComponent {
  readonly page = input<Maybe<TestPage>>();

  sectionsIn(container?: string) {
    const page = this.page();
    return page == null ? [] : testSectionsIn(page, container);
  }
}

export const TEST_TOOLS: readonly DbxEditorTool<TestPage, TestEdit>[] = [
  { name: 'section.hide', label: 'Hide', kinds: ['heading', 'text'], max: 10, edits: ({ selection }) => selection.map((x) => ({ op: 'section.hide', section: x.address, hidden: true })) },
  { name: 'section.break', label: 'Break', kinds: ['heading'], edits: () => [{ op: 'section.remove', section: 'nope' }] }
];

@Component({
  template: `
    <dbx-editor-frame [dbxEditor]="source()" #editor="dbxEditor" [dbxEditorSaveMode]="saveMode()" [dbxEditorBackup]="backup()" dbxEditorKeys>
      <dbx-editor-bar bar saveText="Publish"></dbx-editor-bar>
      <dbx-test-page [page]="editor.session.documentSignal()"></dbx-test-page>
      <div panel>
        <dbx-editor-tool-panel [tools]="tools()"></dbx-editor-tool-panel>
        <dbx-editor-problem-list></dbx-editor-problem-list>
        <dbx-editor-entry-list></dbx-editor-entry-list>
        <input class="field" aria-label="Field" />
      </div>
    </dbx-editor-frame>
  `,
  imports: [DbxEditorBarComponent, DbxEditorDirective, DbxEditorEntryListComponent, DbxEditorFrameComponent, DbxEditorKeysDirective, DbxEditorProblemListComponent, DbxEditorToolPanelComponent, TestPageComponent]
})
export class TestEditorHostComponent {
  readonly source = signal<Maybe<TestSource>>(undefined);
  readonly saveMode = signal<DbxEditorSaveMode>('manual');
  readonly backup = signal<Maybe<boolean>>(undefined);
  readonly tools = signal<readonly DbxEditorTool<TestPage, TestEdit>[]>(TEST_TOOLS);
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
   * Tries to leave the page.
   *
   * @returns Whether every hook lets it through.
   */
  async leave(): Promise<boolean> {
    const answers = await Promise.all(this.hooks.map((x) => x({})));
    return answers.every((x) => x !== false);
  }
}

export interface OpenTestComponentInput extends TestSourceInput {
  readonly server?: Maybe<TestServer>;
  readonly backup?: Maybe<boolean>;
  readonly tools?: Maybe<readonly DbxEditorTool<TestPage, TestEdit>[]>;
  readonly providers?: Maybe<readonly (Provider | EnvironmentProviders)[]>;
}

/**
 * The whole editor on a page, with what a spec does to it.
 */
export class TestEditorPage {
  constructor(
    readonly fixture: ComponentFixture<TestEditorHostComponent>,
    readonly server: TestServer,
    readonly transitions: TestTransitionService
  ) {}

  get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  get session(): DbxEditorSession<TestPage, TestEdit, TestUndo> {
    return this.fixture.debugElement.children[0].injector.get(DbxEditorDirective).session as DbxEditorSession<TestPage, TestEdit, TestUndo>;
  }

  get selected(): readonly string[] {
    return this.session.selectionSignal().map((x) => x.address);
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
  fixture.componentInstance.source.set(server.source(input));

  if (input?.tools != null) {
    fixture.componentInstance.tools.set(input.tools);
  }

  const page = new TestEditorPage(fixture, server, transitions);
  await page.settle();
  return page;
}
