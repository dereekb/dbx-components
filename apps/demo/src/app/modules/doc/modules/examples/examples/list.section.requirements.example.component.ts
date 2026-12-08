import { Component, computed, inject, signal } from '@angular/core';
import { map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressBar } from '@angular/material/progress-bar';
import { successResult } from '@dereekb/rxjs';
import { DbxListSectionListComponent } from '@dereekb/dbx-web';
import { DbxDocsUiExampleComponent, DbxDocsUiExampleInfoComponent, DbxDocsUiExampleContentComponent } from '@dereekb/dbx-web/docs';
import { DocRequirementSectionContentComponent, DocRequirementSectionExampleState } from '../component/requirement.section.item.list.component';
import { requirementSectionsFactory } from '../component/requirement.section.item.list';

/**
 * Onboarding requirements split into collapsible sections with card-style headers.
 *
 * Three layers: `dbxListSectionsFactory` groups the requirements into sections (with an "Other" section for requirements
 * that have no section), `dbx-list-section-list appearance="card"` draws each section header as an outlined, clear-background band, and inside
 * each section a status-grouped `dbx-list-accordion-view` lists the section's requirements as expansion panels.
 *
 * Each section's content is created up front and stays alive while collapsed. As requirements change status, the factory
 * updates each section's values in place, so open sections and open panels stay open.
 *
 * @dbxDocsUiExample
 * @dbxDocsUiExampleSlug list-section-requirements
 * @dbxDocsUiExampleCategory list
 * @dbxDocsUiExampleSummary Requirements by section: dbx-list-section-list with card-style headers (appearance 'card', an outlined all-caps header band) and "X of Y completed" counts, the first unfinished section open, an "Other" section for untagged values, and a status-grouped accordion list inside each section that updates live without re-creating the section contents.
 * @dbxDocsUiExampleRelated list-section-view, list-section-list, list-accordion-view, dbx-list-title-group-header
 * @dbxDocsUiExampleUses {@link DocRequirementSectionContentComponent} section
 * @dbxDocsUiExampleUses {@link DocRequirementItemListComponent} list
 * @dbxDocsUiExampleUses {@link DocRequirementItemListViewComponent} view
 * @dbxDocsUiExampleUses {@link DocRequirementItemListItemComponent} item
 * @dbxDocsUiExampleUses {@link DocRequirementSectionExampleState} state
 * @dbxDocsUiExampleUses {@link RequirementSectionItemValue} data
 */
@Component({
  selector: 'doc-list-section-requirements-example',
  imports: [DbxDocsUiExampleComponent, DbxDocsUiExampleInfoComponent, DbxDocsUiExampleContentComponent, MatButtonModule, MatCardModule, MatProgressBar, DbxListSectionListComponent],
  providers: [DocRequirementSectionExampleState],
  template: `
    <dbx-docs-ui-example header="Requirements by Section" hint="Collapsible sections with an outlined card header and live counts, each holding a status-grouped accordion list.">
      <dbx-docs-ui-example-info>
        <p>
          Three layers.
          <code>dbxListSectionsFactory</code>
          groups the requirements into sections and gives each one a title, a hint and an "X of Y completed" detail. Requirements without a section go to the
          <code>otherSectionKey</code>
          section. Only the first unfinished section starts open.
        </p>
        <p>
          <code>dbx-list-section-list appearance="card"</code>
          draws each section header as an outlined band with a clear background (it is a button, so it is taller than a group header): the title in all caps, the hint beside it, and the "X of Y completed" detail at the right. The section's content shows below the header. Inside each section, a
          <code>dbx-list-accordion-view</code>
          lists the section's requirements as expansion panels, grouped by status with
          <code>[dbxListTitleGroup]</code>
          .
        </p>
        <p>
          Each section's content is created up front and stays alive while collapsed. The factory keeps one content config per section and updates its values in place, so marking a requirement complete moves it to "Complete" without closing the section or the panels open in other sections. Every list sizes to its
          content; only the page scrolls.
        </p>
      </dbx-docs-ui-example-info>
      <dbx-docs-ui-example-content>
        <div style="max-width: 720px">
          <mat-card appearance="filled" class="dbx-mb3">
            <mat-card-content class="dbx-p4">
              <div class="dbx-text-label-medium dbx-uppercase dbx-tracked-wide dbx-pb1">YOUR PROGRESS</div>
              <h3 class="dbx-text-title-large dbx-mb1">
                <strong>{{ completedSignal() }} of {{ totalSignal() }}</strong>
                requirements completed
              </h3>
              <div class="dbx-flex-bar dbx-mb1">
                <mat-progress-bar class="dbx-flex-fill" mode="determinate" [value]="progressPercentSignal()"></mat-progress-bar>
                <span class="dbx-text-title-medium dbx-pl3">{{ progressPercentSignal() }}%</span>
              </div>
              <p class="dbx-hint dbx-m0">{{ handledSignal() }} requirements will be completed for you.</p>
            </mat-card-content>
          </mat-card>
          <div class="dbx-button-wrap-group dbx-mb3">
            <button mat-stroked-button (click)="completeNext()">Complete next requirement</button>
            <button mat-stroked-button (click)="reset()">Reset</button>
            <button mat-stroked-button (click)="toggleMulti()">{{ multiLabelSignal() }}</button>
          </div>
          <dbx-list-section-list class="dbx-list-auto-height" [state]="sectionsState$" appearance="card" [multi]="multiSignal()"></dbx-list-section-list>
        </div>
      </dbx-docs-ui-example-content>
    </dbx-docs-ui-example>
  `
})
export class DocListSectionRequirementsExampleComponent {
  readonly state = inject(DocRequirementSectionExampleState);

  readonly multiSignal = signal(true);

  readonly totalSignal = this.state.totalSignal;
  readonly completedSignal = this.state.completedSignal;
  readonly handledSignal = this.state.handledSignal;
  readonly progressPercentSignal = this.state.progressPercentSignal;

  private readonly _sectionsFactory = requirementSectionsFactory({ contentComponentClass: DocRequirementSectionContentComponent });
  readonly sectionsState$ = this.state.values$.pipe(
    map(this._sectionsFactory),
    map((x) => successResult(x))
  );

  readonly multiLabelSignal = computed(() => (this.multiSignal() ? 'Multiple open' : 'Single open'));

  completeNext(): void {
    this.state.completeNext();
  }

  reset(): void {
    this.state.reset();
  }

  toggleMulti(): void {
    this.multiSignal.update((x) => !x);
  }
}
