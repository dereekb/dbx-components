import { Component, computed, inject, type OnDestroy } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { cleanSubscription, DbxAuthService, type SegueRef } from '@dereekb/dbx-core';
import { DbxAnchorComponent, DbxButtonModule, DbxContentContainerDirective, DbxSectionComponent } from '@dereekb/dbx-web';
import { dbxFirebaseDocumentLoaderInstanceWithAccessor, NoteTreePeriodCollectionStore } from '@dereekb/dbx-firebase';
import { expandNoteTreePeriod, firestoreModelId } from '@dereekb/firebase';
import { DemoFirestoreCollections, demoGuestbookNoteTreeGroupKey, DEMO_GUESTBOOK_NOTE_TREE_CONFIG, type Guestbook, type GuestbookDocument } from 'demo-firebase';
import { map } from 'rxjs';
import { DemoAppRouterService } from '../../../demo.app.router.service';

/**
 * One month of one guestbook on the "My secret notes" page.
 */
export interface DemoGuestbookNotesPagePeriod {
  readonly periodCode: string;
  readonly monthDate: Date;
  readonly totalsText: string;
}

/**
 * One guestbook on the "My secret notes" page.
 */
export interface DemoGuestbookNotesPageGroup {
  readonly ownerKey: string;
  readonly name: string;
  readonly anchor: SegueRef;
  readonly periods: DemoGuestbookNotesPagePeriod[];
}

/**
 * The caller's secret notes across every guestbook they created.
 *
 * Lists the NoteTreePeriod index with one collection-group query on the group key `pr/<uid>`, which the security rules
 * allow only for the caller's own group key.
 */
@Component({
  template: `
    <dbx-content-container>
      <dbx-section header="My secret notes" icon="lock" hint="The note period index across the guestbooks you created.">
        <div class="dbx-pb2">
          <dbx-button [stroked]="true" icon="refresh" text="Refresh" (buttonClick)="refresh()"></dbx-button>
        </div>
        @for (group of groupsSignal(); track group.ownerKey) {
          <div class="dbx-pb3">
            <dbx-anchor [anchor]="group.anchor">
              <h4>{{ group.name }}</h4>
            </dbx-anchor>
            @for (period of group.periods; track period.periodCode) {
              <div class="dbx-pl3">
                <strong>{{ period.monthDate | date: 'MMMM y' : 'UTC' }}</strong>
                :
                <span class="dbx-hint">{{ period.totalsText }}</span>
              </div>
            }
          </div>
        } @empty {
          <p class="dbx-hint">No secret notes on any guestbook you created.</p>
        }
      </dbx-section>
    </dbx-content-container>
  `,
  providers: [NoteTreePeriodCollectionStore],
  imports: [DatePipe, DbxAnchorComponent, DbxButtonModule, DbxContentContainerDirective, DbxSectionComponent]
})
export class DemoGuestbookNotesPageComponent implements OnDestroy {
  readonly dbxAuthService = inject(DbxAuthService);
  readonly periodCollectionStore = inject(NoteTreePeriodCollectionStore);
  readonly demoAppRouterService = inject(DemoAppRouterService);
  readonly guestbookLoader = dbxFirebaseDocumentLoaderInstanceWithAccessor<Guestbook, GuestbookDocument>(inject(DemoFirestoreCollections).guestbookCollection.documentAccessor());

  readonly periodsSignal = toSignal(this.periodCollectionStore.allDocumentData$, { initialValue: [] });
  readonly guestbooksSignal = toSignal(this.guestbookLoader.dataStream$, { initialValue: [] });

  readonly groupsSignal = computed<DemoGuestbookNotesPageGroup[]>(() => {
    const names = new Map(this.guestbooksSignal().map((x) => [x.key, x.name]));
    const typeNames = new Map(DEMO_GUESTBOOK_NOTE_TREE_CONFIG.types.map((x) => [x.type, x.name]));
    const groups = new Map<string, DemoGuestbookNotesPagePeriod[]>();

    this.periodsSignal().forEach((period) => {
      const expansion = expandNoteTreePeriod(period);
      const totalsText = Array.from(expansion.types.entries())
        .map(([type, subjects]) => {
          const total = Array.from(subjects.values()).reduce((sum, x) => sum + x.count, 0);
          return `${total} ${typeNames.get(type) ?? type}${total === 1 ? '' : 's'}`;
        })
        .join(' · ');
      const periods = groups.get(period.o) ?? [];
      periods.push({ periodCode: period.p, monthDate: new Date(`${period.p}-01T00:00:00Z`), totalsText });
      groups.set(period.o, periods);
    });

    return Array.from(groups.entries()).map(([ownerKey, periods]) => ({
      ownerKey,
      name: names.get(ownerKey) ?? ownerKey,
      anchor: this.demoAppRouterService.guestbookRef(firestoreModelId(ownerKey)),
      periods: periods.sort((a, b) => b.periodCode.localeCompare(a.periodCode))
    }));
  });

  constructor() {
    cleanSubscription(this.periodCollectionStore.setGroupKey(this.dbxAuthService.userIdentifier$.pipe(map(demoGuestbookNoteTreeGroupKey))));
    this.guestbookLoader.setKeys(this.periodCollectionStore.allDocumentData$.pipe(map((periods) => Array.from(new Set(periods.map((x) => x.o))))));
  }

  refresh(): void {
    this.periodCollectionStore.restart();
  }

  ngOnDestroy(): void {
    this.guestbookLoader.destroy();
  }
}
