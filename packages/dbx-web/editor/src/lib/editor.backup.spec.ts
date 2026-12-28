import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorageObject, provideDbxStorage, SimpleStorageAccessorFactory, StringStorageAccessor } from '@dereekb/dbx-core';
import { type OpenTestComponentInput, openTestPage, type TestEditorPage } from '../test/component';
import { setTestText, type TestEdit } from '../test/page';
import { waitMs } from '../test/server';
import { DBX_EDITOR_BACKUP_STORAGE_PREFIX, DbxEditorLocalBackupKeeper, type DbxEditorStoredBackups } from './editor.backup';
import { type DbxEditorBackup } from './editor.session';

const WRITE_DELAY = 20;

function makeBackup(visit: string, value: string): DbxEditorBackup<TestEdit> {
  return { visit, baseRevision: 1, at: new Date(5000), changes: [{ type: 'edit', by: 'person', edits: [setTestText('b', value)] }] };
}

/**
 * Stands in for `navigator.locks`, which every tab of an app shares.
 */
class TestLocks {
  readonly held = new Set<string>();

  async request(name: string, callback: () => Promise<void>): Promise<void> {
    this.held.add(name);
    await callback();
    this.held.delete(name);
  }

  async query() {
    return { held: [...this.held].map((name) => ({ name })) };
  }
}

describe('DbxEditorLocalBackupKeeper', () => {
  let storage: MemoryStorageObject;
  let locks: TestLocks;
  let keepers: DbxEditorLocalBackupKeeper<TestEdit>[];
  let visibilityState: DocumentVisibilityState;

  function makeKeeper(): DbxEditorLocalBackupKeeper<TestEdit> {
    const accessor = TestBed.inject(SimpleStorageAccessorFactory).createStorageAccessor<DbxEditorStoredBackups<TestEdit>>({ prefix: DBX_EDITOR_BACKUP_STORAGE_PREFIX, storage: new StringStorageAccessor(storage) });
    const target = new EventTarget();
    const fakeDocument = Object.assign(target, { defaultView: { navigator: { locks } } });
    Object.defineProperty(fakeDocument, 'visibilityState', { get: () => visibilityState });

    const keeper = new DbxEditorLocalBackupKeeper<TestEdit>({ accessor, document: fakeDocument as unknown as Document, writeDelay: WRITE_DELAY });
    keepers.push(keeper);
    return keeper;
  }

  function storedText(): string {
    return storage.getItem(`${DBX_EDITOR_BACKUP_STORAGE_PREFIX}::page-1`) ?? '';
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideDbxStorage()] });
    storage = new MemoryStorageObject();
    storage.removeItem(`${DBX_EDITOR_BACKUP_STORAGE_PREFIX}::page-1`);
    locks = new TestLocks();
    keepers = [];
    visibilityState = 'visible';
  });

  afterEach(() => {
    keepers.forEach((x) => x.destroy());
    vi.restoreAllMocks();
  });

  it('should write the newest a moment after the first change', async () => {
    const keeper = makeKeeper();
    keeper.write('page-1', makeBackup('v1', 'one'));
    keeper.write('page-1', makeBackup('v1', 'two'));
    expect(storedText()).toBe('');
    await waitMs(WRITE_DELAY * 2);
    expect(storedText()).toContain('two');
    expect(storedText()).not.toContain('one');
  });

  it('should write at once when the tab goes out of sight', () => {
    const keeper = makeKeeper();
    keeper.write('page-1', makeBackup('v1', 'one'));
    visibilityState = 'hidden';
    (keeper as unknown as { _config: { document: EventTarget } })._config.document.dispatchEvent(new Event('visibilitychange'));
    expect(storedText()).toContain('one');
  });

  it('should keep one for each visit, the oldest first, with its dates', async () => {
    const first = makeKeeper();
    first.write('page-1', makeBackup('v1', 'one'));
    first.destroy();
    const second = makeKeeper();
    second.write('page-1', makeBackup('v2', 'two'));
    second.destroy();
    await waitMs(1); // until the browser let go of the locks

    const backups = await makeKeeper().read('page-1');
    expect(backups).toEqual([makeBackup('v1', 'one'), makeBackup('v2', 'two')]);
    expect(await makeKeeper().read('page-2')).toEqual([]);
  });

  it('should write what is waiting before it removes another visit', async () => {
    const first = makeKeeper();
    first.write('page-1', makeBackup('v1', 'one'));
    first.destroy();

    const second = makeKeeper();
    const removed = vi.spyOn(storage, 'setItem');
    second.write('page-1', makeBackup('v2', 'one'));
    second.remove('page-1', 'v1');
    expect(removed.mock.calls.map(([, x]) => [x.includes('v1'), x.includes('v2')])).toEqual([
      [true, true],
      [false, true]
    ]);
  });

  it('should leave nothing behind when the last one is removed', () => {
    const keeper = makeKeeper();
    keeper.write('page-1', makeBackup('v1', 'one'));
    keeper.flush();
    keeper.remove('page-1', 'v1');
    expect(storage.getItem(`${DBX_EDITOR_BACKUP_STORAGE_PREFIX}::page-1`)).toBeNull();
  });

  it('should not offer a visit that is still open in another tab', async () => {
    const other = makeKeeper();
    other.write('page-1', makeBackup('v1', 'one'));
    other.flush();
    const keeper = makeKeeper();
    expect(await keeper.read('page-1')).toEqual([]);
    other.destroy(); // the tab closes
    await waitMs(1);
    expect(await keeper.read('page-1')).toHaveLength(1);
  });

  it('should offer a visit of the same editor, which opened another document in between', async () => {
    const keeper = makeKeeper();
    keeper.write('page-1', makeBackup('v1', 'one'));
    expect(await keeper.read('page-1')).toHaveLength(1);
  });

  it('should drop what cannot be read, and keep the rest', async () => {
    const keeper = makeKeeper();
    storage.setItem(`${DBX_EDITOR_BACKUP_STORAGE_PREFIX}::page-1`, '{ not json');
    expect(await keeper.read('page-1')).toEqual([]);

    const items = [null, 3, { visit: 'v0' }, { ...makeBackup('v1', 'one'), at: 'no date' }, { ...makeBackup('v2', 'two'), changes: [{ type: 'other' }] }, makeBackup('v3', 'three')];
    storage.setItem(`${DBX_EDITOR_BACKUP_STORAGE_PREFIX}::page-1`, JSON.stringify({ storedAt: 1, data: JSON.stringify(items) }));
    expect((await keeper.read('page-1')).map((x) => x.visit)).toEqual(['v3']);
  });

  it('should not throw when the storage is full or blocked', async () => {
    const keeper = makeKeeper();
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    keeper.write('page-1', makeBackup('v1', 'one'));
    expect(() => keeper.flush()).not.toThrow();

    vi.spyOn(storage, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(await keeper.read('page-1')).toEqual([]);
    expect(() => keeper.remove('page-1', 'v1')).not.toThrow();
  });
});

describe('the backup of an editor', () => {
  const opened: TestEditorPage[] = [];
  const KEY = `${DBX_EDITOR_BACKUP_STORAGE_PREFIX}::page-1`;

  async function open(input?: OpenTestComponentInput): Promise<TestEditorPage> {
    TestBed.resetTestingModule();
    const page = await openTestPage('manual', { providers: [provideDbxStorage()], ...input });
    opened.push(page);
    return page;
  }

  afterEach(() => {
    opened.splice(0).forEach((x) => x.fixture.destroy());
    localStorage.removeItem(KEY);
    vi.restoreAllMocks();
  });

  async function leaveUnsaved(): Promise<TestEditorPage> {
    const x = await open();
    await x.session.commit({ label: 'Edit b', edits: [setTestText('b', 'left behind')] });
    x.fixture.destroy();
    return x;
  }

  it('should offer what an earlier visit left, and apply it only when asked', async () => {
    const { server } = await leaveUnsaved();
    const x = await open({ server });
    expect(x.text('.dbx-editor-bar-backup')).toMatch(/^Unsaved changes from .* are still in this browser\./);
    expect(x.text('#b')).toBe('B More');

    await x.press('Restore');
    expect(x.text('#b')).toBe('left behind More');
    expect(x.element.querySelector('.dbx-editor-bar-backup')).toBeNull();

    await x.press('Publish');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('should make one offer of what several visits left', async () => {
    const { server } = await leaveUnsaved();
    const between = await open({ server });
    await between.session.commit({ label: 'Edit e', edits: [setTestText('e', 'left later')] });
    between.fixture.destroy();

    const x = await open({ server });
    expect(x.text('.dbx-editor-bar-backup')).toMatch(/^Unsaved changes from 2 earlier visits, the last from .*, are still in this browser\./);
    await x.press('Restore');
    expect([x.text('#b'), x.text('#e')]).toEqual(['left behind More', 'left later More']);
    expect(x.element.querySelector('.dbx-editor-bar-backup')).toBeNull();
  });

  it('should drop it for good when it is discarded', async () => {
    await leaveUnsaved();
    const x = await open();
    await x.press('Discard');
    expect(x.element.querySelector('.dbx-editor-bar-backup')).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('should keep nothing when it is turned off', async () => {
    const x = await open({ backup: false });
    await x.session.commit({ edits: [setTestText('b', 'secret')] });
    x.fixture.destroy();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it.each([
    ['provides no storage', []],
    [
      'has its storage blocked',
      [
        {
          provide: SimpleStorageAccessorFactory,
          useFactory: () => {
            throw new DOMException('blocked', 'SecurityError');
          }
        }
      ]
    ]
  ])('should work without one when the app %s', async (_, providers) => {
    const x = await open({ providers });
    await x.session.commit({ edits: [setTestText('b', 'B1')] });
    await x.settle();
    expect(x.text('#b')).toBe('B1 More');
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
