import { Component, computed, inject } from '@angular/core';
import { DbxAnchorComponent, DbxActionModule, DbxButtonModule, DbxChipDirective, DbxSectionComponent } from '@dereekb/dbx-web';
import { cleanSubscription } from '@dereekb/dbx-core';
import { DbxFirebaseCollectionChangeDirective, DbxFirebaseNoteTreePeriodCollectionStoreDirective, NoteTreeDocumentStore } from '@dereekb/dbx-firebase';
import { type FirestoreQueryConstraint, type NoteTreeNoteTypeConfig } from '@dereekb/firebase';
import { type WorkUsingContext } from '@dereekb/rxjs';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { GuestbookDocumentStore } from 'demo-components';
import { DemoAppRouterService } from '../../../demo.app.router.service';
import { DemoGuestbookNotesContext } from './guestbook.notes.context';
import { DemoGuestbookNotesPrivateComponent } from './guestbook.notes.private.component';
import { DemoGuestbookNotesPeriodsComponent } from './guestbook.notes.periods.component';
import { DemoGuestbookEntryNotesComponent } from './guestbook.entry.notes.component';

/**
 * One count chip on an entry's accordion header.
 */
export interface DemoGuestbookNotesEntryCountChip {
  readonly text: string;
}

/**
 * Text of an entry's count chip: the type name for a single-mode type, else the count and the pluralized name.
 *
 * @param typeConfig - The note type.
 * @param count - The entry's note count of that type.
 * @returns The chip text.
 */
function noteCountChipText(typeConfig: NoteTreeNoteTypeConfig, count: number): string {
  let text: string;

  if (typeConfig.mode === 'single') {
    text = typeConfig.name;
  } else {
    text = `${count} ${typeConfig.name}${count === 1 ? '' : 's'}`;
  }

  return text;
}

/**
 * The "Secret Notes" section of the guestbook view.
 *
 * Only the guestbook's creator (or an admin) can read the notes on its entries; everyone else sees a private panel that
 * shows the security rules refusing a real read. Must sit inside the view's `demoGuestbookEntryCollection` element.
 */
@Component({
  selector: 'app-guestbook-notes',
  templateUrl: './guestbook.notes.component.html',
  providers: [NoteTreeDocumentStore, DemoGuestbookNotesContext],
  imports: [
    DbxSectionComponent,
    DbxChipDirective,
    DbxActionModule,
    DbxButtonModule,
    DbxAnchorComponent,
    MatExpansionModule,
    MatIconModule,
    DbxFirebaseNoteTreePeriodCollectionStoreDirective,
    DbxFirebaseCollectionChangeDirective,
    DemoGuestbookNotesPrivateComponent,
    DemoGuestbookNotesPeriodsComponent,
    DemoGuestbookEntryNotesComponent
  ]
})
export class DemoGuestbookNotesComponent {
  readonly guestbookStore = inject(GuestbookDocumentStore);
  readonly noteTreeStore = inject(NoteTreeDocumentStore);
  readonly notesContext = inject(DemoGuestbookNotesContext);
  readonly demoAppRouterService = inject(DemoAppRouterService);

  readonly allPeriodsConstraints: FirestoreQueryConstraint[] = [];
  readonly myNotesRef = this.demoAppRouterService.guestbookNotesRef();

  readonly accessSignal = this.notesContext.accessSignal;
  readonly lockedSignal = this.notesContext.lockedSignal;

  /**
   * The loaded entries with their per-type note counts from the period index.
   */
  readonly entryViewModelsSignal = computed(() => {
    const types = this.notesContext.noteTypeConfigsSignal();
    this.notesContext.expansionsSignal(); // recompute when the period index changes

    return this.notesContext.entriesSignal().map((entry) => {
      const chips: DemoGuestbookNotesEntryCountChip[] = [];

      types.forEach((typeConfig: NoteTreeNoteTypeConfig) => {
        const count = this.notesContext.noteCount(entry.key, typeConfig.type);

        if (count > 0) {
          chips.push({ text: noteCountChipText(typeConfig, count) });
        }
      });

      return { entry, chips };
    });
  });

  constructor() {
    cleanSubscription(this.noteTreeStore.setOwnerKey(this.guestbookStore.key$));
  }

  readonly handleToggleLock: WorkUsingContext = (_, context) => {
    context.startWorkingWithLoadingStateObservable(this.guestbookStore.setLocked({ locked: !this.lockedSignal() }));
  };
}
