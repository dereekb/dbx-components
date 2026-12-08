import { Component, inject } from '@angular/core';
import { map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { successResult } from '@dereekb/rxjs';
import { DbxListTitleGroupDirective } from '@dereekb/dbx-web';
import { DbxDocsUiExampleComponent, DbxDocsUiExampleInfoComponent, DbxDocsUiExampleContentComponent } from '@dereekb/dbx-web/docs';
import { DocRequirementItemListComponent, DocRequirementSectionExampleState } from '../component/requirement.section.item.list.component';
import { REQUIREMENT_SECTION_CARD_LIST_GROUP_DELEGATE } from '../component/requirement.section.item.list';

/**
 * Onboarding requirements in an accordion list, grouped by section with a card-style header.
 *
 * The accordion list (each row an expansion panel) is grouped by section with `[dbxListTitleGroup]`, and `appearance: 'card'` on the
 * delegate restyles the group headers: a tinted, all-caps band with the hint beside the title and the "X of Y done" detail at the right.
 * Only the headers change; the rows are the same expansion panels as the inner lists of the requirements-by-section example.
 *
 * @dbxDocsUiExample
 * @dbxDocsUiExampleSlug list-group-card-requirements
 * @dbxDocsUiExampleCategory list
 * @dbxDocsUiExampleSummary Requirements in an accordion list grouped by section with card-style headers: dbxListTitleGroup with appearance 'card' draws a tinted all-caps header (title, hint beside it, "X of Y done" at the right) over expandable status rows, and the counts update live.
 * @dbxDocsUiExampleRelated list-title-group-header, list-section-requirements, list-sticky-headers
 * @dbxDocsUiExampleUses {@link DocRequirementItemListComponent} list
 * @dbxDocsUiExampleUses {@link DocRequirementItemListViewComponent} view
 * @dbxDocsUiExampleUses {@link DocRequirementItemListItemComponent} item
 * @dbxDocsUiExampleUses {@link DocRequirementSectionExampleState} state
 * @dbxDocsUiExampleUses {@link REQUIREMENT_SECTION_CARD_LIST_GROUP_DELEGATE} data
 */
@Component({
  selector: 'doc-list-group-card-requirements-example',
  imports: [DbxDocsUiExampleComponent, DbxDocsUiExampleInfoComponent, DbxDocsUiExampleContentComponent, MatButtonModule, DbxListTitleGroupDirective, DocRequirementItemListComponent],
  providers: [DocRequirementSectionExampleState],
  template: `
    <dbx-docs-ui-example header="Requirements in Group Cards" hint="An accordion list grouped by section, with a tinted card-style header on each group.">
      <dbx-docs-ui-example-info>
        <p>
          Group an accordion list (or a standard list) with
          <code>[dbxListTitleGroup]</code>
          and set
          <code>appearance: 'card'</code>
          on the delegate. Only the group header changes: a tinted band with the group's
          <code>title</code>
          in all caps, the
          <code>hint</code>
          beside it, and the
          <code>detail</code>
          ("0 of 6 done") at the right.
        </p>
        <p>
          The rows are untouched; here each is an expansion panel, the same as the inner lists of the requirements-by-section example. The band is not clickable, so it is a little shorter (40px by default) than a section list header. Its minimum height and background can be set with the
          <code>--dbx-list-group-card-header-min-height</code>
          and
          <code>--dbx-list-group-card-header-background</code>
          tokens.
        </p>
      </dbx-docs-ui-example-info>
      <dbx-docs-ui-example-content>
        <div style="max-width: 720px">
          <div class="dbx-button-wrap-group dbx-mb3">
            <button mat-stroked-button (click)="completeNext()">Complete next requirement</button>
            <button mat-stroked-button (click)="reset()">Reset</button>
          </div>
          <doc-requirement-item-list [dbxListTitleGroup]="groupDelegate" [state]="state$"></doc-requirement-item-list>
        </div>
      </dbx-docs-ui-example-content>
    </dbx-docs-ui-example>
  `
})
export class DocListGroupCardRequirementsExampleComponent {
  readonly state = inject(DocRequirementSectionExampleState);

  readonly groupDelegate = REQUIREMENT_SECTION_CARD_LIST_GROUP_DELEGATE;
  readonly state$ = this.state.values$.pipe(map((x) => successResult(x)));

  completeNext(): void {
    this.state.completeNext();
  }

  reset(): void {
    this.state.reset();
  }
}
