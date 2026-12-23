import { Component } from '@angular/core';
import { AbstractConfigAsyncForgeFormDirective, DBX_FORGE_FORM_COMPONENT_TEMPLATE, DbxForgeFormComponentImportsModule, dbxForgeFormComponentProviders } from '@dereekb/dbx-form';
import { type FormConfig } from '@ng-forge/dynamic-forms';
import { type Maybe } from '@dereekb/util';
import { map, type Observable } from 'rxjs';
import { type DemoGuestbookNoteFormFieldsConfig, guestbookNoteFields } from './guestbook.note.form';

/**
 * Value of {@link DemoGuestbookNoteFormComponent}.
 */
export interface DemoGuestbookNoteFormValue {
  readonly body: string;
}

/**
 * Form for the body of a guestbook entry's secret note. The `config` input carries the note type's max length.
 */
@Component({
  template: DBX_FORGE_FORM_COMPONENT_TEMPLATE,
  selector: 'demo-guestbook-note-form',
  providers: dbxForgeFormComponentProviders(),
  imports: [DbxForgeFormComponentImportsModule]
})
export class DemoGuestbookNoteFormComponent extends AbstractConfigAsyncForgeFormDirective<DemoGuestbookNoteFormValue, DemoGuestbookNoteFormFieldsConfig> {
  readonly formConfig$: Observable<Maybe<FormConfig>> = this.currentConfig$.pipe(map((config) => ({ fields: guestbookNoteFields(config) }) as FormConfig));
}
