import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { NoteTreePeriodCollectionStore } from '@dereekb/dbx-firebase';
import { type NoteTreeNoteTypeCode, type NoteTreePeriodExpansion, type NoteTreeSubjectKey } from '@dereekb/firebase';
import { DemoGuestbookNotesContext } from './guestbook.notes.context';

/**
 * One entry row of a month in the period index.
 */
export interface DemoGuestbookNotesPeriodRow {
  readonly subjectKey: NoteTreeSubjectKey;
  readonly label: string;
  readonly countsText: string;
}

/**
 * One month of the period index.
 */
export interface DemoGuestbookNotesPeriodViewModel {
  readonly periodCode: string;
  readonly monthDate: Date;
  readonly rows: DemoGuestbookNotesPeriodRow[];
}

/**
 * The month period index of a guestbook's secret notes: for each month, which entries have notes and how many of each
 * type. Read from the NoteTreePeriod docs, which the server rewrites on every note write.
 */
@Component({
  selector: 'app-guestbook-notes-periods',
  template: `
    <h4>Period index</h4>
    @for (period of periodsSignal(); track period.periodCode) {
      <div class="dbx-pb2">
        <div>
          <strong>{{ period.monthDate | date: 'MMMM y' : 'UTC' }}</strong>
          <span class="dbx-hint dbx-pl1">· {{ period.rows.length }} {{ period.rows.length === 1 ? 'entry' : 'entries' }} with notes</span>
        </div>
        @for (row of period.rows; track row.subjectKey) {
          <div class="dbx-pl3">
            {{ row.label }}:
            <span class="dbx-hint">{{ row.countsText }}</span>
          </div>
        }
      </div>
    } @empty {
      <p class="dbx-hint">No notes yet.</p>
    }
  `,
  imports: [DatePipe]
})
export class DemoGuestbookNotesPeriodsComponent {
  readonly periodCollectionStore = inject(NoteTreePeriodCollectionStore);
  readonly notesContext = inject(DemoGuestbookNotesContext);

  readonly expansionsSignal = toSignal(this.periodCollectionStore.expansions$, { initialValue: [] as NoteTreePeriodExpansion[] });

  readonly periodsSignal = computed<DemoGuestbookNotesPeriodViewModel[]>(() => {
    const labels = this.notesContext.entryLabelsSignal();
    const typeNames = new Map(this.notesContext.noteTypeConfigsSignal().map((x) => [x.type, x.name]));
    const expansions = [...this.expansionsSignal()].sort((a, b) => b.periodCode.localeCompare(a.periodCode));

    return expansions.map((expansion) => {
      const countsBySubject = new Map<NoteTreeSubjectKey, Map<NoteTreeNoteTypeCode, number>>();

      Array.from(expansion.types.entries()).forEach(([type, subjects]) => {
        Array.from(subjects.values()).forEach(({ subjectKey, count }) => {
          const counts = countsBySubject.get(subjectKey) ?? new Map<NoteTreeNoteTypeCode, number>();
          counts.set(type, count);
          countsBySubject.set(subjectKey, counts);
        });
      });

      const rows = Array.from(countsBySubject.entries()).map(([subjectKey, counts]) => {
        const countsText = Array.from(counts.entries())
          .map(([type, count]) => `${count} ${typeNames.get(type) ?? type}${count === 1 ? '' : 's'}`)
          .join(' · ');
        return { subjectKey, label: labels.get(subjectKey) ?? subjectKey.split('/').pop() ?? subjectKey, countsText };
      });

      return { periodCode: expansion.periodCode, monthDate: new Date(`${expansion.periodCode}-01T00:00:00Z`), rows };
    });
  });
}
