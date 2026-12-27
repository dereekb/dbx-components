import { Component, computed, inject } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AbstractSyncForgeFormDirective, DBX_FORGE_FORM_COMPONENT_TEMPLATE, DbxActionFormDirective, dbxForgeFormComponentProviders, DbxForgeFormComponentImportsModule, dbxForgeTextAreaField, DbxFormSourceDirective } from '@dereekb/dbx-form';
import { DbxActionErrorDirective, DbxActionModule, DbxActionSnackbarErrorDirective, DbxButtonComponent, DbxErrorComponent } from '@dereekb/dbx-web';
import { type DbxEditorAddress, DbxEditorSession, DbxEditorTextDirective, dbxEditorWork } from '@dereekb/dbx-web/editor';
import { type FormConfig } from '@ng-forge/dynamic-forms';
import { distinctUntilChanged, map } from 'rxjs';
import {
  DOC_EXTENSION_EDITOR_EXAMPLE_PAGE_BUTTON_TOOLS,
  DOC_EXTENSION_EDITOR_EXAMPLE_PHOTOS,
  DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_KINDS,
  DOC_EXTENSION_EDITOR_EXAMPLE_TEXT,
  type DocExtensionEditorExamplePage,
  type DocExtensionEditorExamplePageEdit,
  type DocExtensionEditorExamplePageTool,
  type DocExtensionEditorExamplePhotoId,
  type DocExtensionEditorExampleSectionKind,
  docExtensionEditorExampleOtherColumns,
  docExtensionEditorExampleSectionOf,
  docExtensionEditorExampleSectionsIn,
  labelOfDocExtensionEditorExampleSection
} from './editor.example.page';
import { DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BUTTON_TOOLS, DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_LABEL, type DocExtensionEditorExamplePictureTool } from './editor.example.picture';

type DocExtensionEditorExamplePageSession = DbxEditorSession<DocExtensionEditorExamplePage, DocExtensionEditorExamplePageEdit>;

// MARK: Text Tool
export interface DocExtensionEditorExampleTextFormValue {
  readonly text: string;
}

@Component({
  selector: 'doc-extension-editor-example-text-form',
  template: DBX_FORGE_FORM_COMPONENT_TEMPLATE,
  providers: dbxForgeFormComponentProviders(),
  imports: [DbxForgeFormComponentImportsModule]
})
export class DocExtensionEditorExampleTextFormComponent extends AbstractSyncForgeFormDirective<DocExtensionEditorExampleTextFormValue> {
  readonly formConfig: FormConfig = {
    fields: [dbxForgeTextAreaField({ key: 'text', label: 'Text', rows: 3 })]
  };
}

/**
 * A tool with a form. It is an ordinary action: its handler commits an edit.
 */
@Component({
  selector: 'doc-extension-editor-example-text-tool',
  template: `
    <div dbxAction dbxActionEnforceModified [dbxActionHandler]="handleApply">
      <doc-extension-editor-example-text-form dbxActionForm [dbxFormSource]="value$" dbxFormSourceMode="every"></doc-extension-editor-example-text-form>
      <dbx-button dbxActionButton stroked text="Apply"></dbx-button>
      <dbx-error dbxActionError></dbx-error>
    </div>
  `,
  imports: [DbxActionErrorDirective, DbxActionFormDirective, DbxActionModule, DbxButtonComponent, DbxErrorComponent, DbxFormSourceDirective, DocExtensionEditorExampleTextFormComponent]
})
export class DocExtensionEditorExampleTextToolComponent {
  private readonly _session = inject(DbxEditorSession) as DocExtensionEditorExamplePageSession;
  /**
   * The panel makes the tool anew for another selection, so it is read once.
   */
  private readonly _address = this._session.selectionSignal().at(-1)?.address ?? '';

  readonly value$ = this._session.document$.pipe(
    map((document) => docExtensionEditorExampleSectionOf(document, this._address)?.text ?? ''),
    distinctUntilChanged(),
    map((text): DocExtensionEditorExampleTextFormValue => ({ text }))
  );

  readonly handleApply = dbxEditorWork(({ text }: DocExtensionEditorExampleTextFormValue) => this._session.commit({ label: 'Change text', edits: DOC_EXTENSION_EDITOR_EXAMPLE_TEXT.editsOf(this._address, text ?? '') }));
}

// MARK: Page Tools
@Component({
  selector: 'doc-extension-editor-example-photo-tool',
  template: `
    @for (photo of photos; track photo.id) {
      <div class="dbx-flex-bar dbx-pb2" dbxAction [dbxActionValue]="photo.id" [dbxActionHandler]="handleChoose">
        <img class="dbx-pr3" [src]="photo.url" alt="" width="80" height="45" />
        <dbx-button dbxActionButton stroked [text]="photo.label"></dbx-button>
        <dbx-error dbxActionError></dbx-error>
      </div>
    }
  `,
  imports: [DbxActionErrorDirective, DbxActionModule, DbxButtonComponent, DbxErrorComponent]
})
export class DocExtensionEditorExamplePhotoToolComponent {
  private readonly _session = inject(DbxEditorSession) as DocExtensionEditorExamplePageSession;
  private readonly _section = this._session.selectionSignal().at(-1)?.address ?? '';

  readonly photos = DOC_EXTENSION_EDITOR_EXAMPLE_PHOTOS;
  readonly handleChoose = dbxEditorWork((photo: DocExtensionEditorExamplePhotoId) => this._session.commit({ label: 'Choose photo', edits: [{ op: 'section.photo', section: this._section, photo }] }));
}

@Component({
  selector: 'doc-extension-editor-example-add-tool',
  template: `
    <p class="dbx-hint">{{ hint }}</p>
    <div class="dbx-button-wrap-group">
      @for (kind of kinds; track kind) {
        <dbx-button dbxAction [dbxActionValue]="kind" dbxActionSnackbarError [dbxActionHandler]="handleAdd" dbxActionButton stroked icon="add" [text]="'Add ' + kind"></dbx-button>
      }
    </div>
  `,
  imports: [DbxActionModule, DbxActionSnackbarErrorDirective, DbxButtonComponent]
})
export class DocExtensionEditorExampleAddToolComponent {
  private readonly _session = inject(DbxEditorSession) as DocExtensionEditorExamplePageSession;
  private readonly _after = this._session.selectionSignal().at(-1)?.address;

  readonly kinds = DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_KINDS;
  readonly hint = this._after == null ? 'It goes at the end of the page.' : 'It goes right after what is selected.';

  readonly handleAdd = dbxEditorWork(async (kind: DocExtensionEditorExampleSectionKind) => {
    const page = this._session.documentSignal() ?? { sections: [] };
    const container = docExtensionEditorExampleSectionOf(page, this._after)?.container;
    const beside = docExtensionEditorExampleSectionsIn(page, container);
    const before = this._after == null ? undefined : beside[beside.findIndex((x) => x.id === this._after) + 1]?.id;
    const section = `${kind}-${Date.now().toString(36)}`;
    const result = await this._session.commit({ label: `Add ${kind}`, edits: [{ op: 'section.add', section, kind, container, before }] });

    if (result.ok) {
      this._session.setSelection([section]);
    }

    return result;
  });
}

/**
 * Puts a section into columns with a button, for somebody who cannot drag it there. It is the same edit that a drop makes.
 */
@Component({
  selector: 'doc-extension-editor-example-into-tool',
  template: `
    <div class="dbx-button-wrap-group">
      @for (columns of columnsSignal(); track columns.id) {
        <dbx-button dbxAction [dbxActionValue]="columns.id" dbxActionSnackbarError [dbxActionHandler]="handleMove" dbxActionButton stroked icon="view_column" [text]="columns.text"></dbx-button>
      }
    </div>
  `,
  imports: [DbxActionModule, DbxActionSnackbarErrorDirective, DbxButtonComponent]
})
export class DocExtensionEditorExampleIntoToolComponent {
  private readonly _session = inject(DbxEditorSession) as DocExtensionEditorExamplePageSession;
  private readonly _section = this._session.selectionSignal().at(-1)?.address ?? '';

  readonly columnsSignal = computed(() => {
    const document = this._session.documentSignal();
    const columns = document == null ? [] : docExtensionEditorExampleOtherColumns(document, this._section);
    return columns.map((x) => ({ id: x.id, text: `Into the ${labelOfDocExtensionEditorExampleSection(x).toLowerCase()}` }));
  });

  readonly handleMove = dbxEditorWork((container: string) => this._session.commit({ label: 'Move into columns', edits: [{ op: 'section.move', section: this._section, container }] }));
}

/**
 * It shows nothing while nothing is hidden. The panel leaves no gap for it then, so the tool needs no `show`.
 */
@Component({
  selector: 'doc-extension-editor-example-hidden-tool',
  template: `
    @if (hiddenSignal().length > 0) {
      <p class="dbx-hint">Hidden sections</p>
    }
    @for (section of hiddenSignal(); track section.address) {
      <div class="dbx-pb2" dbxAction [dbxActionValue]="section.address" [dbxActionHandler]="handleShow">
        <dbx-button dbxActionButton stroked icon="visibility" [text]="'Show ' + section.label"></dbx-button>
        <dbx-error dbxActionError></dbx-error>
      </div>
    }
  `,
  imports: [DbxActionErrorDirective, DbxActionModule, DbxButtonComponent, DbxErrorComponent]
})
export class DocExtensionEditorExampleHiddenToolComponent {
  private readonly _session = inject(DbxEditorSession) as DocExtensionEditorExamplePageSession;

  readonly hiddenSignal = computed(() => {
    const sections = this._session.documentSignal()?.sections ?? [];
    return sections.filter((x) => x.hidden).map((x) => ({ address: x.id, label: this._session.nodeOf(x.id)?.label ?? x.id }));
  });

  readonly handleShow = dbxEditorWork((section: DbxEditorAddress) => this._session.commit({ label: 'Show', edits: [{ op: 'section.hide', section, hidden: false }] }));
}

/**
 * The tools of the example page, by the names of their edits.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_PAGE_TOOLS: readonly DocExtensionEditorExamplePageTool[] = [
  { name: 'section.text', label: 'Text', kinds: ['heading', 'text'], component: { componentClass: DocExtensionEditorExampleTextToolComponent } },
  { name: 'section.photo', label: 'Photo', kinds: ['photo'], component: { componentClass: DocExtensionEditorExamplePhotoToolComponent } },
  ...DOC_EXTENSION_EDITOR_EXAMPLE_PAGE_BUTTON_TOOLS,
  {
    name: 'section.move',
    label: 'Move into columns',
    kinds: ['heading', 'text', 'photo'],
    show: ({ document, selection }) => docExtensionEditorExampleOtherColumns(document, selection.at(-1)?.address).length > 0,
    component: { componentClass: DocExtensionEditorExampleIntoToolComponent }
  },
  { name: 'section.add', label: 'Add a section', kinds: DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_KINDS, min: 0, component: { componentClass: DocExtensionEditorExampleAddToolComponent } },
  { name: 'section.show', label: 'Hidden sections', kinds: DOC_EXTENSION_EDITOR_EXAMPLE_SECTION_KINDS, min: 0, component: { componentClass: DocExtensionEditorExampleHiddenToolComponent } }
];

// MARK: Picture Tools
/**
 * A field that is typed in as a draft, so the picture shows each key. It needs no form and no button.
 */
@Component({
  selector: 'doc-extension-editor-example-label-tool',
  template: `
    <mat-form-field class="dbx-w100" floatLabel="always">
      <mat-label>Label</mat-label>
      <input matInput [dbxEditorText]="address" [dbxEditorTextConfig]="config" #label="dbxEditorText" />
    </mat-form-field>
    <dbx-error [error]="label.refusalSignal()"></dbx-error>
  `,
  imports: [DbxEditorTextDirective, DbxErrorComponent, MatFormFieldModule, MatInputModule]
})
export class DocExtensionEditorExampleLabelToolComponent {
  readonly address = inject(DbxEditorSession).selectionSignal().at(-1)?.address;
  readonly config = DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_LABEL;
}

/**
 * The tools of the example picture, by the names of their edits.
 */
export const DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_TOOLS: readonly DocExtensionEditorExamplePictureTool[] = [{ name: 'box.label', label: 'Label', kinds: ['person', 'thing'], component: { componentClass: DocExtensionEditorExampleLabelToolComponent } }, ...DOC_EXTENSION_EDITOR_EXAMPLE_PICTURE_BUTTON_TOOLS];
