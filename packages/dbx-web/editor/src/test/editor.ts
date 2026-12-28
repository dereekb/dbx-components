import { TestBed } from '@angular/core/testing';
import { type Maybe } from '@dereekb/util';
import { type Subscription } from 'rxjs';
import { type DbxEditorChange, type DbxEditorEntryId, type DbxEditorReplaced } from '../lib/editor';
import { type DbxEditorBackupKeeper, type DbxEditorSaveMode, type DbxEditorStatus } from '../lib/editor.session';
import { DbxEditorStore } from '../lib/editor.store';
import { TEST_PAGE, type TestEdit, type TestPage, testPageLayout, testPageText, type TestUndo } from './page';
import { TestServer, type TestSourceInput, waitMs } from './server';

export interface OpenTestEditorInput extends TestSourceInput {
  readonly server?: Maybe<TestServer>;
  readonly backupKeeper?: Maybe<DbxEditorBackupKeeper<TestEdit, TestUndo>>;
}

/**
 * One editor of a page on the server in memory, with what a spec asks about it.
 */
export class TestEditor {
  /**
   * Every page that was on show, in order.
   */
  readonly shown: TestPage[] = [];
  readonly changes: DbxEditorChange<TestEdit, TestUndo>[] = [];

  private readonly _subs: Subscription[];

  constructor(
    readonly store: DbxEditorStore<TestPage, TestEdit, TestUndo>,
    readonly server: TestServer
  ) {
    this._subs = [store.document$.subscribe((x) => this.shown.push(x)), store.changes$.subscribe((x) => this.changes.push(x))];
  }

  get status(): DbxEditorStatus<TestEdit, TestUndo> {
    return this.store.statusSignal();
  }

  get page(): TestPage {
    return this.store.documentSignal() as TestPage;
  }

  get layout(): string {
    return testPageLayout(this.page);
  }

  get serverLayout(): string {
    return testPageLayout(this.server.page);
  }

  get unsavedCount(): number {
    return this.status.unsaved.length;
  }

  /**
   * How many steps Undo has.
   *
   * @returns The count.
   */
  get undoCount(): number {
    return this.store.state().past.length;
  }

  get selected(): readonly string[] {
    return this.store.selectionSignal().map((x) => x.address);
  }

  get replacedByEntry(): Readonly<Record<DbxEditorEntryId, DbxEditorReplaced>> {
    return Object.fromEntries(this.store.entriesSignal().flatMap((x) => (x.replaced ? [[x.id, x.replaced]] : [])));
  }

  text(section: string): Maybe<string> {
    return testPageText(this.page, section);
  }

  serverText(section: string): Maybe<string> {
    return testPageText(this.server.page, section);
  }

  close(): void {
    this._subs.forEach((x) => x.unsubscribe());
    this.store.ngOnDestroy();
  }
}

/**
 * Opens an editor and waits until the page is on show.
 *
 * @param saveMode - When it saves.
 * @param input - Its server and what is special about it.
 * @returns The editor.
 */
export async function openTestEditor(saveMode: DbxEditorSaveMode, input?: OpenTestEditorInput): Promise<TestEditor> {
  const server = input?.server ?? new TestServer(TEST_PAGE);
  const store = TestBed.runInInjectionContext(() => new DbxEditorStore<TestPage, TestEdit, TestUndo>());
  const editor = new TestEditor(store, server);

  store.setSaveMode(saveMode);
  store.setBackupKeeper(input?.backupKeeper);
  store.setSource(server.source(input));
  await waitMs(1);

  return editor;
}
