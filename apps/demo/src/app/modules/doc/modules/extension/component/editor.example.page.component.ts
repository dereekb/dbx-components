import { CdkDrag, CdkDragPreview, CdkDropList } from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { DbxEditorArranger, DbxEditorContainerDirective, DbxEditorSectionDirective, DbxEditorSelectableDirective, DbxEditorTextDirective } from '@dereekb/dbx-web/editor';
import { type Maybe } from '@dereekb/util';
import {
  DOC_EXTENSION_EDITOR_EXAMPLE_FOOTER,
  DOC_EXTENSION_EDITOR_EXAMPLE_HEADING_TEXT,
  DOC_EXTENSION_EDITOR_EXAMPLE_TEXT,
  type DocExtensionEditorExamplePage,
  docExtensionEditorExampleNewSectionAddress,
  docExtensionEditorExamplePhotoOf,
  type DocExtensionEditorExampleSection,
  type DocExtensionEditorExampleSectionKind,
  docExtensionEditorExampleSectionsIn,
  labelOfDocExtensionEditorExampleSection
} from './editor.example.page';

/**
 * The sections in one place that are not hidden, in order.
 *
 * @param page - The page.
 * @param container - The columns that hold them, or the footer. None = the page itself.
 * @returns The sections.
 */
function shownDocExtensionEditorExampleSectionsIn(page: Maybe<DocExtensionEditorExamplePage>, container?: string): readonly DocExtensionEditorExampleSection[] {
  return page == null ? [] : docExtensionEditorExampleSectionsIn(page, container).filter((x) => !x.hidden);
}

/**
 * The example page as an app draws it for everybody. The editor's directives do nothing when no editor is around.
 */
@Component({
  selector: 'doc-extension-editor-example-page',
  template: `
    <article class="doc-editor-page" dbxEditorContainer>
      @for (section of sectionsIn(); track section.id) {
        <ng-container [ngTemplateOutlet]="sectionTemplate" [ngTemplateOutletContext]="{ $implicit: section }"></ng-container>
      }
    </article>
    <footer class="doc-editor-footer" [dbxEditorSelectable]="footer" [dbxEditorContainer]="footer">
      @for (section of sectionsIn(footer); track section.id) {
        <ng-container [ngTemplateOutlet]="sectionTemplate" [ngTemplateOutletContext]="{ $implicit: section }"></ng-container>
      }
    </footer>
    <ng-template #sectionTemplate let-section>
      @switch (section.kind) {
        @case ('heading') {
          <h2 class="doc-editor-heading" [attr.data-section]="section.id" [dbxEditorSection]="section.id"><span [dbxEditorText]="section.id" [dbxEditorTextConfig]="headingText" [dbxEditorTextValue]="section.text"></span></h2>
        }
        @case ('text') {
          <div class="doc-editor-paragraph" [attr.data-section]="section.id" [dbxEditorSection]="section.id"><span [dbxEditorText]="section.id" [dbxEditorTextConfig]="text" [dbxEditorTextValue]="section.text"></span></div>
        }
        @case ('photo') {
          <figure class="doc-editor-photo" [attr.data-section]="section.id" [dbxEditorSection]="section.id"><img [src]="photoOf(section).url" [alt]="photoOf(section).label" /></figure>
        }
        @case ('columns') {
          <div class="doc-editor-columns" [class.doc-editor-columns-tall]="section.tall" [style.--doc-editor-stacked]="stackedIn(section)" [attr.data-section]="section.id" [dbxEditorSection]="section.id" [dbxEditorContainer]="section.id">
            @for (x of sectionsIn(section.id); track x.id) {
              <ng-container [ngTemplateOutlet]="sectionTemplate" [ngTemplateOutletContext]="{ $implicit: x }"></ng-container>
            }
          </div>
        }
      }
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }

    .doc-editor-page {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      padding: 1.5rem;
      background: var(--mat-sys-surface-container-lowest);
    }

    .doc-editor-heading {
      margin: 0;
      font: var(--mat-sys-headline-small);
    }

    .doc-editor-paragraph {
      font: var(--mat-sys-body-large);
    }

    .doc-editor-photo {
      margin: 0;
    }

    .doc-editor-photo img {
      display: block;
      width: 100%;
      aspect-ratio: 16 / 9;
      border-radius: 0.5rem;
      object-fit: cover;
    }

    .doc-editor-columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
      gap: 1rem;
      align-items: start;
      min-height: 4rem;
      padding: 1rem;
      border-radius: 0.5rem;
      background: var(--mat-sys-surface-container);
    }

    .doc-editor-columns-tall {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, max(14rem, 40%)), 1fr));
    }

    .doc-editor-columns-tall > :first-child {
      grid-row: span var(--doc-editor-stacked);
    }

    .doc-editor-columns-tall > .doc-editor-photo:first-child img {
      aspect-ratio: 3 / 4;
    }

    .doc-editor-footer {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      min-height: 3rem;
      padding: 1.5rem;
      background: var(--mat-sys-surface-container-high);
    }
  `,
  imports: [DbxEditorContainerDirective, DbxEditorSectionDirective, DbxEditorSelectableDirective, DbxEditorTextDirective, NgTemplateOutlet]
})
export class DocExtensionEditorExamplePageComponent {
  readonly page = input<Maybe<DocExtensionEditorExamplePage>>();

  readonly footer = DOC_EXTENSION_EDITOR_EXAMPLE_FOOTER;
  readonly headingText = DOC_EXTENSION_EDITOR_EXAMPLE_HEADING_TEXT;
  readonly text = DOC_EXTENSION_EDITOR_EXAMPLE_TEXT;
  readonly photoOf = (section: DocExtensionEditorExampleSection) => docExtensionEditorExamplePhotoOf(section.photo);

  sectionsIn(container?: string): readonly DocExtensionEditorExampleSection[] {
    return shownDocExtensionEditorExampleSectionsIn(this.page(), container);
  }

  /**
   * How many sections are stacked beside the tall one.
   *
   * @param section - The columns.
   * @returns The count, at least 1.
   */
  stackedIn(section: DocExtensionEditorExampleSection): number {
    return Math.max(1, this.sectionsIn(section.id).length - 1);
  }
}

interface DocExtensionEditorExampleSectionRow {
  readonly id: string;
  readonly label: string;
  readonly isColumns: boolean;
}

/**
 * A list of the sections for the panel, for finding and arranging them on a long page. A row stands for the same section as on the page. The list scrolls by itself.
 *
 * The row of columns takes what is dropped on it. The arrow keys go past it, since a section would be gone from the list without a word.
 */
@Component({
  selector: 'doc-extension-editor-example-section-list',
  template: `
    <p class="dbx-hint">Sections in order. Drop one on a row of columns to put it in there.</p>
    <ol class="doc-editor-section-list" dbxEditorContainer aria-label="Sections in order">
      @for (row of rowsSignal(); track row.id) {
        @if (row.isColumns) {
          <li class="doc-editor-section-row" [attr.data-row]="row.id" [dbxEditorSection]="row.id" [dbxEditorContainer]="row.id" dbxEditorContainerPointerOnly>{{ row.label }}</li>
        } @else {
          <li class="doc-editor-section-row" [attr.data-row]="row.id" [dbxEditorSection]="row.id">{{ row.label }}</li>
        }
      }
    </ol>
  `,
  styles: `
    .doc-editor-section-list {
      max-height: 15rem;
      margin: 0 0 1rem;
      padding: 2px;
      overflow-y: auto;
      list-style: none;
    }

    .doc-editor-section-row {
      padding: 0.5rem 0.75rem;
      overflow: hidden;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  imports: [DbxEditorContainerDirective, DbxEditorSectionDirective]
})
export class DocExtensionEditorExampleSectionListComponent {
  readonly page = input<Maybe<DocExtensionEditorExamplePage>>();

  readonly rowsSignal = computed(() => {
    const page = this.page();

    return shownDocExtensionEditorExampleSectionsIn(page).map((section): DocExtensionEditorExampleSectionRow => {
      const label = labelOfDocExtensionEditorExampleSection(section);
      const isColumns = section.kind === 'columns';
      const count = isColumns ? shownDocExtensionEditorExampleSectionsIn(page, section.id).length : 0;
      return { id: section.id, isColumns, label: isColumns ? `${label} (${count === 1 ? '1 section' : `${count} sections`})` : label };
    });
  });
}

/**
 * The kinds that a person drags into the page most. The tool "Add a section" has all of them.
 */
const DOC_EXTENSION_EDITOR_EXAMPLE_NEW_KINDS: readonly DocExtensionEditorExampleSectionKind[] = ['heading', 'text', 'photo'];

/**
 * A row of new sections that are dragged into the page. It shows how an app takes something from outside of the document, such as from another editor beside this one.
 *
 * The editor does the drag, with the same places, line, scrolling and shelf as for a section of the page. The app answers for the address in `nodeOf`, `editsForMove` and `labelForMove`, and draws the grip.
 *
 * Only a pointer can use it, so it is hidden from screen readers and from Tab. The tool "Add a section" does the same with a button.
 */
@Component({
  selector: 'doc-extension-editor-example-new-sections',
  template: `
    <p class="dbx-hint">Something new. Drag it into the page, or use “Add a section” below.</p>
    <div class="doc-editor-new-sections" aria-hidden="true" cdkDropList cdkDropListSortingDisabled cdkDropListAutoScrollDisabled>
      <!-- the @if takes the grips out for one render, which ends their drag -->
      @if (!arranger.isGripOutSignal()) {
        @for (kind of kinds; track kind) {
          <div class="dbx-editor-grip" [attr.data-new]="kind" cdkDrag (cdkDragStarted)="startDrag(kind)" (cdkDragMoved)="arranger.dragTo($event.pointerPosition)" (cdkDragEnded)="arranger.drop($event.dropPoint)">
            <mat-icon class="dbx-editor-grip-icon">drag_indicator</mat-icon>
            <span class="dbx-editor-grip-label">New {{ kind }}</span>
            <ng-template cdkDragPreview>
              <div class="dbx-editor-grip dbx-editor-grip-preview">
                <span class="dbx-editor-grip-label">New {{ kind }}</span>
              </div>
            </ng-template>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .doc-editor-new-sections {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      min-height: 28px;
      margin-bottom: 1rem;
    }
  `,
  imports: [CdkDrag, CdkDragPreview, CdkDropList, MatIcon]
})
export class DocExtensionEditorExampleNewSectionsComponent {
  readonly arranger = inject(DbxEditorArranger);
  readonly kinds = DOC_EXTENSION_EDITOR_EXAMPLE_NEW_KINDS;

  startDrag(kind: DocExtensionEditorExampleSectionKind): void {
    this.arranger.startHeld(docExtensionEditorExampleNewSectionAddress(kind));
  }
}
