import { DOCUMENT, inject } from '@angular/core';
import { clean, type LimitedStorageAccessor, SimpleStorageAccessorFactory } from '@dereekb/dbx-core';
import { type Destroyable, type Maybe, type Milliseconds } from '@dereekb/util';
import { catchError, defer, firstValueFrom, map, of } from 'rxjs';
import { type DbxEditorChange, type DbxEditorDocumentId } from './editor';
import { type DbxEditorBackup, type DbxEditorBackupKeeper, type DbxEditorVisitId } from './editor.session';

/**
 * The prefix of the keys that the backups of editors have in the storage.
 */
export const DBX_EDITOR_BACKUP_STORAGE_PREFIX = 'dbx-editor';

/**
 * How long after a change the backup is written.
 */
export const DEFAULT_DBX_EDITOR_BACKUP_WRITE_DELAY: Milliseconds = 300;

/**
 * What is stored for one document: a backup for each visit that left one, the oldest first.
 */
export type DbxEditorStoredBackups<E = unknown, U = unknown> = readonly DbxEditorBackup<E, U>[];

/**
 * Config of a {@link DbxEditorLocalBackupKeeper}.
 */
export interface DbxEditorLocalBackupKeeperConfig<E = unknown, U = unknown> {
  /**
   * Where the backups go. The key is the id of the document.
   */
  readonly accessor: LimitedStorageAccessor<DbxEditorStoredBackups<E, U>>;
  readonly document: Document;
  /**
   * Defaults to {@link DEFAULT_DBX_EDITOR_BACKUP_WRITE_DELAY}.
   */
  readonly writeDelay?: Maybe<Milliseconds>;
}

function reviveDate(input: unknown): Maybe<Date> {
  const date = input == null ? undefined : new Date(input as string);
  return date == null || Number.isNaN(date.getTime()) ? undefined : date;
}

function reviveChange<E, U>(change: DbxEditorChange<E, U>): DbxEditorChange<E, U> {
  return change.type === 'edit' ? change : { ...change, entry: { ...change.entry, at: reviveDate(change.entry.at) } };
}

function isReadableChange(change: Maybe<DbxEditorChange<unknown>>): boolean {
  return change?.type === 'edit' ? Array.isArray(change.edits) : (change?.type === 'accept' || change?.type === 'revert') && change.entry != null;
}

/**
 * Reads the backups of a document out of what the storage gave. Whatever cannot be read is left out.
 *
 * @param input - What was stored, with its dates as text.
 * @returns The backups that can be read.
 */
export function readDbxEditorStoredBackups<E, U>(input: unknown): DbxEditorStoredBackups<E, U> {
  const items = Array.isArray(input) ? (input as Maybe<DbxEditorBackup<E, U>>[]) : [];

  return items.flatMap((x) => {
    const at = reviveDate(x?.at);
    const isReadable = x != null && at != null && typeof x.visit === 'string' && typeof x.baseRevision === 'number' && Array.isArray(x.changes) && x.changes.every(isReadableChange);
    return isReadable ? [{ ...x, at, changes: x.changes.map((y) => reviveChange(y)) }] : [];
  });
}

/**
 * Keeps the unsaved changes of editors in the storage of the browser.
 *
 * - It writes a moment after a change, and at once when the tab goes out of sight, since that is the last thing a page can rely on.
 * - It keeps one backup for each visit. So a new change does not write over a backup that still waits for an answer, and two tabs do not write over each other.
 * - A visit that is still open in another tab is not offered, where the browser has `navigator.locks` to tell. Its changes are not lost, and restoring them here too would make them twice.
 *
 * Storage that is full, blocked or unreadable is the same as none. It never throws.
 */
export class DbxEditorLocalBackupKeeper<E = unknown, U = unknown> implements DbxEditorBackupKeeper<E, U>, Destroyable {
  private readonly _waiting = new Map<DbxEditorVisitId, { readonly documentId: DbxEditorDocumentId; readonly backup: DbxEditorBackup<E, U> }>();
  /**
   * Ends the lock that says that a visit is open.
   */
  private readonly _openVisits = new Map<DbxEditorVisitId, () => void>();
  private readonly _onVisibilityChange = () => {
    if (this._config.document.visibilityState === 'hidden') {
      this.flush();
    }
  };

  private _timer: ReturnType<typeof setTimeout> | undefined;
  private _isDestroyed = false;

  constructor(private readonly _config: DbxEditorLocalBackupKeeperConfig<E, U>) {
    _config.document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  private get _locks(): Maybe<LockManager> {
    return this._config.document.defaultView?.navigator.locks;
  }

  async read(documentId: DbxEditorDocumentId): Promise<DbxEditorStoredBackups<E, U>> {
    this.flush();

    const [backups, openVisits] = await Promise.all([this._readStored(documentId), this._readOpenVisits()]);
    // a visit of this editor itself is over by now: it had another document open in between
    return backups.filter((x) => this._openVisits.has(x.visit) || !openVisits.has(this._lockName(x.visit)));
  }

  write(documentId: DbxEditorDocumentId, backup: DbxEditorBackup<E, U>): void {
    this._waiting.set(backup.visit, { documentId, backup });

    if (this._isDestroyed) {
      this.flush(); // a save that was out when the editor closed. Nothing else comes after it
    } else {
      this._openVisit(backup.visit);
      this._timer ??= setTimeout(() => this.flush(), this._config.writeDelay ?? DEFAULT_DBX_EDITOR_BACKUP_WRITE_DELAY);
    }
  }

  remove(documentId: DbxEditorDocumentId, visit: DbxEditorVisitId): void {
    this._waiting.delete(visit);
    this.flush(); // what replaces the removed one has to be there first
    this._openVisits.get(visit)?.();
    this._openVisits.delete(visit);
    this._store(documentId, (x) => x.filter((y) => y.visit !== visit));
  }

  /**
   * Writes what is waiting.
   */
  flush(): void {
    const waiting = Array.from(this._waiting.values());

    clearTimeout(this._timer);
    this._timer = undefined;
    this._waiting.clear();
    waiting.forEach(({ documentId, backup }) =>
      this._store(documentId, (x) => {
        const isKept = x.some((y) => y.visit === backup.visit);
        return isKept ? x.map((y) => (y.visit === backup.visit ? backup : y)) : [...x, backup];
      })
    );
  }

  destroy(): void {
    this._isDestroyed = true;
    this.flush();
    this._config.document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this._openVisits.forEach((x) => x());
    this._openVisits.clear();
  }

  // MARK: Storage
  private _readStored(documentId: DbxEditorDocumentId): Promise<DbxEditorStoredBackups<E, U>> {
    return firstValueFrom(
      defer(() => this._config.accessor.get(documentId)).pipe(
        map((x) => readDbxEditorStoredBackups<E, U>(x)),
        catchError(() => of([]))
      ),
      { defaultValue: [] }
    );
  }

  private _store(documentId: DbxEditorDocumentId, change: (backups: DbxEditorStoredBackups<E, U>) => DbxEditorStoredBackups<E, U>): void {
    const { accessor } = this._config;

    // read again each time, since another tab may have written meanwhile. The storage of a browser answers at once, so nothing comes between
    defer(() => accessor.get(documentId))
      .pipe(
        map((x) => readDbxEditorStoredBackups<E, U>(x)),
        catchError(() => of<DbxEditorStoredBackups<E, U>>([]))
      )
      .subscribe((before) => {
        const after = change(before);

        defer(() => (after.length > 0 ? accessor.set(documentId, after) : accessor.remove(documentId)))
          .pipe(catchError(() => of(undefined)))
          .subscribe();
      });
  }

  // MARK: Open Visits
  private _lockName(visit: DbxEditorVisitId): string {
    return `${DBX_EDITOR_BACKUP_STORAGE_PREFIX}:${visit}`;
  }

  /**
   * Holds a lock for as long as the visit is open. The browser lets go of it when the tab closes, however it closes.
   *
   * @param visit - The visit.
   */
  private _openVisit(visit: DbxEditorVisitId): void {
    if (this._locks != null && !this._openVisits.has(visit)) {
      const isOver = new Promise<void>((resolve) => this._openVisits.set(visit, resolve));
      this._locks.request(this._lockName(visit), () => isOver).catch(() => undefined);
    }
  }

  private async _readOpenVisits(): Promise<ReadonlySet<string>> {
    const locks = await this._locks?.query().catch(() => undefined);
    return new Set(locks?.held?.flatMap((x) => (x.name == null ? [] : [x.name])));
  }
}

/**
 * Makes the keeper of backups for one editor, on the storage that `provideDbxStorage()` provides. It is destroyed together with what injects it.
 *
 * Must be called in an injection context.
 *
 * @returns The keeper. None = the app provides no storage, or the browser blocks it. Then nothing is kept, and everything else works.
 */
export function injectDbxEditorLocalBackupKeeper<E = unknown, U = unknown>(): Maybe<DbxEditorLocalBackupKeeper<E, U>> {
  const document = inject(DOCUMENT);
  let result: Maybe<DbxEditorLocalBackupKeeper<E, U>>;

  try {
    // blocked storage throws while the factory is made
    const accessor = inject(SimpleStorageAccessorFactory, { optional: true })?.createStorageAccessor<DbxEditorStoredBackups<E, U>>({ prefix: DBX_EDITOR_BACKUP_STORAGE_PREFIX });
    result = accessor == null ? undefined : new DbxEditorLocalBackupKeeper({ accessor, document });
  } catch {
    result = undefined;
  }

  return result == null ? undefined : clean(result);
}
