import { Component, inject, signal } from '@angular/core';
import { DbxActionModule, DbxButtonModule } from '@dereekb/dbx-web';
import { FIRESTORE_PERMISSION_DENIED_ERROR_CODE, NoteTreeFirestoreCollections, noteTreeIdForOwner } from '@dereekb/firebase';
import { type WorkUsingContext } from '@dereekb/rxjs';
import { MatIconModule } from '@angular/material/icon';
import { GuestbookDocumentStore } from 'demo-components';
import { firstValueFrom } from 'rxjs';
import { type Maybe } from '@dereekb/util';

/**
 * Outcome of one probe read.
 */
export type DemoGuestbookNotesProbeOutcome = 'allowed' | 'denied' | 'error';

/**
 * One probe read and its outcome.
 */
export interface DemoGuestbookNotesProbeResult {
  readonly path: string;
  readonly outcome: DemoGuestbookNotesProbeOutcome;
  readonly code?: Maybe<string>;
}

/**
 * Maps a read to its outcome, recognizing the security rules' refusal.
 *
 * @param read - The read.
 * @returns The outcome and the error code, if any.
 */
function probeRead(read: Promise<unknown>): Promise<Pick<DemoGuestbookNotesProbeResult, 'outcome' | 'code'>> {
  return read.then(
    () => ({ outcome: 'allowed' as const }),
    (e: { code?: string }) => ({ outcome: e?.code === FIRESTORE_PERMISSION_DENIED_ERROR_CODE ? ('denied' as const) : ('error' as const), code: e?.code })
  );
}

/**
 * Shown in place of the secret notes to anyone who is not the guestbook's creator or an admin.
 *
 * Its probe performs two real client reads of the guestbook's NoteTree, so the page demonstrates the security rules
 * refusing them. Nothing is read until the probe is pressed.
 */
@Component({
  selector: 'app-guestbook-notes-private',
  template: `
    <div class="dbx-flex-bar dbx-pb2">
      <mat-icon class="dbx-pr2">lock</mat-icon>
      <span class="dbx-note">Secret notes are private. Only this guestbook's creator can read the notes on its entries, so entry authors (you too, if you signed it) and other visitors can't.</span>
    </div>
    <ng-container dbxAction dbxActionValue dbxActionSnackbarError [dbxActionHandler]="handleProbe" [dbxActionSuccessHandler]="handleProbeSuccess">
      <dbx-button dbxActionButton [stroked]="true" icon="visibility" text="Try to read the notes anyway"></dbx-button>
    </ng-container>
    @if (probeResultsSignal(); as probeResults) {
      <ul class="dbx-pt2">
        @for (result of probeResults; track result.path) {
          <li>
            <code>{{ result.path }}</code>
            : {{ result.outcome }}{{ result.code ? ' (' + result.code + ')' : '' }}
          </li>
        }
      </ul>
    }
  `,
  imports: [DbxActionModule, DbxButtonModule, MatIconModule]
})
export class DemoGuestbookNotesPrivateComponent {
  readonly guestbookStore = inject(GuestbookDocumentStore);
  readonly noteTreeFirestoreCollections = inject(NoteTreeFirestoreCollections);

  readonly probeResultsSignal = signal<DemoGuestbookNotesProbeResult[] | undefined>(undefined);

  readonly handleProbe: WorkUsingContext<unknown, DemoGuestbookNotesProbeResult[]> = (_, context) => {
    context.startWorkingWithPromise(this._probe());
  };

  readonly handleProbeSuccess = (results: DemoGuestbookNotesProbeResult[]) => {
    this.probeResultsSignal.set(results);
  };

  private async _probe(): Promise<DemoGuestbookNotesProbeResult[]> {
    const guestbookKey = await firstValueFrom(this.guestbookStore.key$);
    const noteTreeId = noteTreeIdForOwner(guestbookKey);
    const noteTree = this.noteTreeFirestoreCollections.noteTreeCollection.documentAccessor().loadDocumentForId(noteTreeId);
    const periods = this.noteTreeFirestoreCollections.noteTreePeriodCollectionFactory(noteTree);
    const [rootResult, periodsResult] = await Promise.all([probeRead(noteTree.accessor.get()), probeRead(periods.queryDocument().getDocs())]);
    return [
      { path: `nt/${noteTreeId}`, ...rootResult },
      { path: `nt/${noteTreeId}/ntp`, ...periodsResult }
    ];
  }
}
