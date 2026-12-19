import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DbxAuthService } from '@dereekb/dbx-core';
import { NoteTreeDocumentStore } from '@dereekb/dbx-firebase';
import {
  isNoteTreeNoteChangeAllowed,
  type NoteTreeConfig,
  type NoteTreeNote,
  type NoteTreeNoteTypeCode,
  type NoteTreeNoteTypeConfig,
  noteTreeNoteTypeDeletePolicy,
  noteTreeNoteTypeEditPolicy,
  noteTreePeriodCodesForDates,
  type NoteTreePeriodExpansion,
  type NoteTreeSubjectKey,
  noteTreeSubjectNoteCount
} from '@dereekb/firebase';
import { AUTH_ADMIN_ROLE, type Maybe } from '@dereekb/util';
import { DEMO_GUESTBOOK_NOTE_TREE_CONFIG, isDemoGuestbookNoteTreeTypeWriteLocked } from 'demo-firebase';
import { GuestbookDocumentStore, GuestbookEntryCollectionStore } from 'demo-components';
import { combineLatest, distinctUntilChanged, map, type Observable, of, shareReplay, switchMap } from 'rxjs';

/**
 * What the viewer may do with a guestbook's secret notes. Mirrors the NoteTree block of `firestore.rules` and the
 * demo's NoteTree role map.
 */
export interface DemoGuestbookNotesAccess {
  /**
   * The viewer's real uid. Impersonation does not change it, and the security rules see the real token too.
   */
  readonly uid: Maybe<string>;
  readonly isCreator: boolean;
  readonly isAdmin: boolean;
  readonly canReadNotes: boolean;
  readonly canCreateNotes: boolean;
  readonly canManageNotes: boolean;
  readonly canLock: boolean;
}

/**
 * Whether the viewer may edit and delete one note.
 */
export interface DemoGuestbookNoteChangeAccess {
  readonly frozen: boolean;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
}

/**
 * Shared state of the guestbook view's "Secret Notes" section, provided by `DemoGuestbookNotesComponent`.
 *
 * Every NoteTree read is gated on {@link DemoGuestbookNotesAccess.canReadNotes}, so a visitor's page makes no NoteTree
 * reads at all.
 */
@Injectable()
export class DemoGuestbookNotesContext {
  readonly dbxAuthService = inject(DbxAuthService);
  readonly guestbookStore = inject(GuestbookDocumentStore);
  readonly entryCollectionStore = inject(GuestbookEntryCollectionStore);
  readonly noteTreeStore = inject(NoteTreeDocumentStore);

  readonly access$: Observable<DemoGuestbookNotesAccess> = combineLatest([this.dbxAuthService.userIdentifier$, this.dbxAuthService.authRoles$, this.guestbookStore.createdBy$]).pipe(
    map(([uid, roles, createdBy]) => {
      const isCreator = createdBy != null && createdBy === uid;
      const isAdmin = roles.has(AUTH_ADMIN_ROLE);
      const canReadNotes = isCreator || isAdmin;
      return { uid, isCreator, isAdmin, canReadNotes, canCreateNotes: canReadNotes, canManageNotes: isAdmin, canLock: canReadNotes };
    }),
    distinctUntilChanged((a, b) => a.uid === b.uid && a.isCreator === b.isCreator && a.isAdmin === b.isAdmin),
    shareReplay(1)
  );

  readonly canReadNotes$ = this.access$.pipe(
    map((x) => x.canReadNotes),
    distinctUntilChanged(),
    shareReplay(1)
  );

  readonly noteTreeConfig$: Observable<NoteTreeConfig> = this.noteTreeStore.noteTreeConfig$.pipe(
    map((x) => x ?? DEMO_GUESTBOOK_NOTE_TREE_CONFIG),
    shareReplay(1)
  );

  readonly entries$ = this.entryCollectionStore.allDocumentData$;

  /**
   * The month period codes of the loaded entries, from each entry's `createdAt`.
   */
  readonly periodCodes$ = combineLatest([this.noteTreeConfig$, this.entries$]).pipe(
    map(([config, entries]) =>
      noteTreePeriodCodesForDates(
        config.period,
        entries.map((x) => x.createdAt)
      )
    )
  );

  /**
   * The period index docs of the loaded entries' months. Empty for anyone who cannot read the notes.
   */
  readonly expansions$: Observable<NoteTreePeriodExpansion[]> = this.canReadNotes$.pipe(
    switchMap((canRead) => (canRead ? this.noteTreeStore.periodExpansionsForCodes(this.periodCodes$) : of([]))),
    shareReplay(1)
  );

  readonly accessSignal = toSignal(this.access$);
  readonly guestbookSignal = toSignal(this.guestbookStore.currentData$);
  readonly lockedSignal = toSignal(this.guestbookStore.locked$, { initialValue: false });
  readonly noteTypeConfigsSignal = toSignal(this.noteTreeConfig$.pipe(map((x) => x.types)), { initialValue: DEMO_GUESTBOOK_NOTE_TREE_CONFIG.types });
  readonly entriesSignal = toSignal(this.entries$, { initialValue: [] });
  readonly entryLabelsSignal = toSignal(this.entries$.pipe(map((entries) => new Map(entries.map((x) => [x.key, x.signed])))), { initialValue: new Map<string, string>() });
  readonly expansionsSignal = toSignal(this.expansions$, { initialValue: [] });

  /**
   * How many notes of a type an entry has, from the period index.
   *
   * @param entryKey - The entry's key.
   * @param type - The note type.
   * @returns The note count.
   */
  noteCount(entryKey: NoteTreeSubjectKey, type: NoteTreeNoteTypeCode): number {
    return noteTreeSubjectNoteCount(this.expansionsSignal(), entryKey, type);
  }

  /**
   * Whether notes of the type are frozen by the guestbook lock. Uses the same helper as the server.
   *
   * @param type - The note type.
   * @returns Whether new writes are frozen.
   */
  isTypeFrozen(type: NoteTreeNoteTypeCode): boolean {
    return isDemoGuestbookNoteTreeTypeWriteLocked(type, { locked: this.lockedSignal() });
  }

  /**
   * Whether the viewer may add a note of the type.
   *
   * @param type - The note type.
   * @returns Whether to show the add form.
   */
  canAddNote(type: NoteTreeNoteTypeCode): boolean {
    return (this.accessSignal()?.canCreateNotes ?? false) && !this.isTypeFrozen(type);
  }

  /**
   * What the viewer may do with one note, following its type's edit and delete policies.
   *
   * @param note - The note.
   * @param typeConfig - The note's type config.
   * @returns The note's change access.
   */
  noteChangeAccess(note: Pick<NoteTreeNote, 't' | 'cby'>, typeConfig: NoteTreeNoteTypeConfig): DemoGuestbookNoteChangeAccess {
    const access = this.accessSignal();
    const frozen = this.isTypeFrozen(note.t);
    const base = { isAuthor: note.cby === access?.uid, canCreateNotes: access?.canCreateNotes ?? false, canManageNotes: access?.canManageNotes ?? false };
    const canEdit = !frozen && isNoteTreeNoteChangeAllowed({ ...base, policy: noteTreeNoteTypeEditPolicy(typeConfig) });
    const canDelete = !frozen && isNoteTreeNoteChangeAllowed({ ...base, policy: noteTreeNoteTypeDeletePolicy(typeConfig) });
    return { frozen, canEdit, canDelete };
  }
}
