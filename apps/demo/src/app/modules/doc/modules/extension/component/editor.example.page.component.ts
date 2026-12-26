import { NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import { DbxEditorContainerDirective, DbxEditorSectionDirective } from '@dereekb/dbx-web/editor';
import { type Maybe } from '@dereekb/util';
import { type DocExtensionEditorExamplePage, docExtensionEditorExamplePhotoOf, type DocExtensionEditorExampleSection, docExtensionEditorExampleSectionsIn } from './editor.example.page';
import { DocExtensionEditorExampleTextDirective } from './editor.example.text.directive';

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
    <ng-template #sectionTemplate let-section>
      @switch (section.kind) {
        @case ('heading') {
          <h2 class="doc-editor-heading" [attr.data-section]="section.id" [dbxEditorSection]="section.id"><span class="doc-editor-text" [docExtensionEditorExampleText]="section"></span></h2>
        }
        @case ('text') {
          <div class="doc-editor-paragraph" [attr.data-section]="section.id" [dbxEditorSection]="section.id"><span class="doc-editor-text" [docExtensionEditorExampleText]="section"></span></div>
        }
        @case ('photo') {
          <figure class="doc-editor-photo" [attr.data-section]="section.id" [dbxEditorSection]="section.id"><img [src]="photoOf(section).url" [alt]="photoOf(section).label" /></figure>
        }
        @case ('columns') {
          <div class="doc-editor-columns" [attr.data-section]="section.id" [dbxEditorSection]="section.id" [dbxEditorContainer]="section.id">
            @for (x of sectionsIn(section.id); track x.id) {
              <ng-container [ngTemplateOutlet]="sectionTemplate" [ngTemplateOutletContext]="{ $implicit: x }"></ng-container>
            }
          </div>
        }
      }
    </ng-template>
  `,
  styles: `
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

    /* the same with an editor and without: a browser gives a field that can be typed in some of these itself */
    .doc-editor-text {
      display: block;
      min-height: 1lh;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      line-break: auto;
    }

    .doc-editor-text[contenteditable] {
      cursor: text;
    }

    .doc-editor-text:focus {
      outline: none;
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
  `,
  imports: [DbxEditorContainerDirective, DbxEditorSectionDirective, DocExtensionEditorExampleTextDirective, NgTemplateOutlet]
})
export class DocExtensionEditorExamplePageComponent {
  readonly page = input<Maybe<DocExtensionEditorExamplePage>>();

  readonly photoOf = (section: DocExtensionEditorExampleSection) => docExtensionEditorExamplePhotoOf(section.photo);

  sectionsIn(container?: string): readonly DocExtensionEditorExampleSection[] {
    const page = this.page();
    return page == null ? [] : docExtensionEditorExampleSectionsIn(page, container).filter((x) => !x.hidden);
  }
}
