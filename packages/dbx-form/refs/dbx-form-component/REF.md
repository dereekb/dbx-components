---
name: dbx-form-component
description: "How to build a form component with `@dereekb/dbx-form` (forge): which base class to extend (`AbstractSyncForgeFormDirective`, `AbstractConfigAsyncForgeFormDirective`, `AbstractAsyncForgeFormDirective`), the fields file with `dbxForge*` factories, sections and layout, hiding a field and dropping its value, and wiring the form to an action with `dbxActionForm`, `dbxFormSource` and `dbxActionHandler`. Also maps the removed Formly API to forge."
search: [form, forge, formly, form component, fields file, form value, conditional field, hidden field, section header, dbxActionForm, dbxFormSource, save button]
---

# Build a form component (forge)

Forms in `@dereekb/dbx-form` are built on **forge**, its layer over `@ng-forge/dynamic-forms`. ngx-formly was removed
in 13.18, and code written against it does not compile. If you know that API, start with
[Coming from Formly](#coming-from-formly).

A form is two files:

1. **`<name>.form.component.ts`**, the component. It extends a base class and supplies the `FormConfig`.
2. **`<domain>.forms.ts`**, plain functions that build the fields with the `dbxForge*` factories. Some apps name it
   `<name>.form.ts`. Follow the folder you are in.

A parent then puts the form in a `dbxAction` with `dbxActionForm`.

In the samples, `my-firebase` stands for the app's own model library.

## Find the right field factory

This guide covers the component around the fields. The `dbx_*` tools of the `@dereekb/dbx-components-mcp` server know
the fields themselves:

| You want | Call |
|---|---|
| A field for a purpose | `dbx_form_search query="phone"` |
| The config and an example of one factory | `dbx_form_lookup topic="value-selection"` or `topic="dbxForgeTextField"` |
| Every factory | `dbx_form_lookup topic="list"` |
| Several fields put together | `dbx_form_examples pattern="list"` |
| A first draft from field names | `dbx_form_scaffold fields=["text:name","toggle:published"]` |
| A full form with its action | `dbx_action_examples pattern="form-submit"` |

From a shell: `npx dbx-components-mcp search phone field`, then `get form/phone`.

Common settings are at the top level of a factory's config: `key`, `label`, `hint`, `required`, `readonly`,
`minLength`, `maxLength`, `min`, `max`, `pattern`, `validators`, `validationMessages`, `logic`. Settings of one field
type go in `props`, e.g. `props: { options }`.

These exist too, but the catalog does not list them:

- `dbxForgeContainer`: groups fields without changing the value.
- `dbxForgeInfoWrapper`: an info button next to a field.
- `dbxForgeTextIsAvailableField`: a text field that asks a server whether the value is free.
- `dbxForgeTimezoneStringField`: a timezone picker.
- `dbxForgeMapboxLatLngField` and `dbxForgeMapboxZoomField`, from `@dereekb/dbx-form/mapbox`.
- `dbxForgeDateScheduleRangeField`, from `@dereekb/dbx-form/calendar`.

**App setup.** The root config calls `provideDbxFormConfiguration()` and `provideDbxForgeFormFieldDeclarations()`. An
app made with the dbx-components CLI has both. The mapbox and calendar fields need their types in that same call, since
a second registration replaces the first:

```typescript
provideDbxForgeFormFieldDeclarations(...DBX_FORGE_CALENDAR_FIELD_TYPES, ...DBX_FORGE_MAPBOX_FIELD_TYPES)
```

## Choose the base class of the form component

| Base class | You write | Use it when |
|---|---|---|
| `AbstractSyncForgeFormDirective<V>` | `formConfig: FormConfig` | The fields are fixed. A field may still take an Observable, e.g. its options. The most common case. |
| `AbstractConfigAsyncForgeFormDirective<V, C>` | `formConfig$`, from `this.currentConfig$` | The parent passes a `[config]` that decides which fields show. |
| `AbstractAsyncForgeFormDirective<V>` | `formConfig$` | The fields themselves come from an Observable the component has. Rare. |

`V` is the form value, `C` the config: **value first**. Type the config as plain `FormConfig`. `FormConfig<MyFormValue>`
does not compile, because its first parameter is the list of fields.

All three also give you `getValue()`, `setValue(partial)`, `resetForm()`, `clearValue()`, `setDisabled(key, disabled)`
and a `[disabled]` input.

### Fixed fields: AbstractSyncForgeFormDirective

```typescript
import { Component } from '@angular/core';
import { AbstractSyncForgeFormDirective, DBX_FORGE_FORM_COMPONENT_TEMPLATE, DbxForgeFormComponentImportsModule, dbxForgeFormComponentProviders } from '@dereekb/dbx-form';
import { type FormConfig } from '@ng-forge/dynamic-forms';
import { type MyModel } from 'my-firebase';
import { myModelFields } from './mymodel.forms';

export type MyModelFormValue = Pick<MyModel, 'name' | 'description' | 'published'>;

@Component({
  selector: 'app-mymodel-form',
  template: DBX_FORGE_FORM_COMPONENT_TEMPLATE,
  providers: dbxForgeFormComponentProviders(),
  imports: [DbxForgeFormComponentImportsModule]
})
export class AppMyModelFormComponent extends AbstractSyncForgeFormDirective<MyModelFormValue> {
  readonly formConfig: FormConfig = { fields: myModelFields() };
}
```

The `template`, `providers` and `imports` are the same for every form. Without the providers, `dbxActionForm` and
`dbxFormSource` cannot find the form.

When a field needs data from a service, inject the service and pass its Observable to the fields function. The config
stays fixed:

```typescript
readonly myCategoryService = inject(MyCategoryService);
readonly formConfig: FormConfig = { fields: myModelCategoryFields({ categoryOptions$: this.myCategoryService.categoryOptions$ }) };
```

### Fields that depend on a config: AbstractConfigAsyncForgeFormDirective

```typescript
import { Component } from '@angular/core';
import { AbstractConfigAsyncForgeFormDirective, DBX_FORGE_FORM_COMPONENT_TEMPLATE, DbxForgeFormComponentImportsModule, dbxForgeFormComponentProviders } from '@dereekb/dbx-form';
import { filterMaybe } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { type FormConfig } from '@ng-forge/dynamic-forms';
import { type Observable, map } from 'rxjs';
import { type MyModelFilter } from 'my-firebase';
import { type MyModelFilterFieldsConfig, myModelFilterFields } from './mymodel.forms';

@Component({
  selector: 'app-mymodel-filter-form',
  template: DBX_FORGE_FORM_COMPONENT_TEMPLATE,
  providers: dbxForgeFormComponentProviders(),
  imports: [DbxForgeFormComponentImportsModule]
})
export class AppMyModelFilterFormComponent extends AbstractConfigAsyncForgeFormDirective<MyModelFilter, MyModelFilterFieldsConfig> {
  readonly formConfig$: Observable<Maybe<FormConfig>> = this.currentConfig$.pipe(
    filterMaybe(),
    map((config) => ({ fields: myModelFilterFields(config) }))
  );
}
```

- The parent binds `[config]` to a value or an Observable.
- `filterMaybe()` waits for the first config. To show the form before that, leave it out and use defaults in the `map`,
  e.g. `config?.showPublished ?? false`.
- When a service supplies part of the config, leave that part out of the public type
  (`Omit<MyModelLookupFieldsConfig, 'collections'>`) and add it in the `map`: `{ ...config, collections: this.collections }`.

## Define the form value type

```typescript
// Some fields of a model
export type MyModelFormValue = Pick<MyModel, 'name' | 'description' | 'published'>;

// What the API takes, without what the form does not ask for
export type MyModelCreateFormValue = Omit<CreateMyModelParams, 'key'>;

// With a field that only the form has
export interface MyModelScheduleFormValue extends Pick<MyModel, 'name'> {
  readonly publishImmediately?: Maybe<boolean>;
}
```

When the form value differs from the API params, export the conversions next to the component, e.g.
`myModelToFormValue(model)`.

The keys of the value are the keys of the fields. Most layout builders add no level. These change the shape:

- `dbxForgeGroup({ key: 'address', fields })` puts its fields under `address`.
- `dbxForgeToggleWrapper` and `dbxForgeExpandWrapper` add a boolean under their own `key`. Put it in the value type, or
  remove it before it reaches the API (`dbxActionFormMapValue`).

## Write the fields file

Give a function that returns a list the type `RegisteredFieldTypes[]`. Then `{ fields: myModelFields() }` needs no cast.
One function per field lets another form reuse it.

```typescript
import { type RegisteredFieldTypes } from '@ng-forge/dynamic-forms';
import { type ValueSelectionOption, dbxForgeTextAreaField, dbxForgeTextField, dbxForgeToggleField, dbxForgeValueSelectionField } from '@dereekb/dbx-form';
import { type Observable } from 'rxjs';
import { MY_MODEL_NAME_MAX_LENGTH } from 'my-firebase';

export function myModelFields(): RegisteredFieldTypes[] {
  return [myModelNameField(), myModelDescriptionField(), myModelPublishedField()];
}

export function myModelNameField() {
  return dbxForgeTextField({ key: 'name', label: 'Name', maxLength: MY_MODEL_NAME_MAX_LENGTH, required: true, autocomplete: false });
}

export function myModelDescriptionField() {
  return dbxForgeTextAreaField({ key: 'description', label: 'Description', rows: 3 });
}

export function myModelPublishedField() {
  return dbxForgeToggleField({ key: 'published', label: 'Published', hint: 'Whether the entry is publicly visible.' });
}

export interface MyModelCategoryFieldsConfig {
  readonly categoryOptions$: Observable<ValueSelectionOption<string>[]>;
}

export function myModelCategoryFields(config: MyModelCategoryFieldsConfig): RegisteredFieldTypes[] {
  return [dbxForgeValueSelectionField<string>({ key: 'category', label: 'Category', required: true, props: { options: config.categoryOptions$ } })];
}
```

`props.options` takes an array or an Observable of one.

### Sections, rows and other layout

A section is a container with a section wrapper:

```typescript
export function myModelContactFields(): RegisteredFieldTypes[] {
  return [
    dbxForgeContainer({
      fields: [dbxForgeEmailField({ key: 'email' }), dbxForgePhoneField({ key: 'phone', label: 'Phone' })],
      wrappers: [dbxForgeSectionWrapper({ headerConfig: { header: 'Contact Info', hint: 'How people reach this entry.' } })]
    })
  ];
}
```

| Builder | Use it for |
|---|---|
| `dbxForgeContainer({ fields, wrappers, logic, className })` | Wrapping, hiding or styling fields together |
| `dbxForgeSectionWrapper({ headerConfig })`, `dbxForgeSubsectionWrapper(...)` | A header, in the `wrappers` of a container. `headerConfig` takes `header`, `hint`, `icon` and `h`. There is no `text`. |
| `dbxForgeStyleWrapper({ classGetter, styleGetter })` | A CSS class or inline style, in the `wrappers` of a container |
| `dbxForgeFlexLayout({ fields: [{ field, size }, field], breakpoint })` | A responsive row. `size` is 1 to 6, by default 2. |
| `dbxForgeRow({ fields: [{ ...field, col: 6 }] })` | A row in a grid of 12 columns |
| `dbxForgeGroup({ key, fields })` | Only when the value really nests under `key` |

### Hide a field and drop its value

Put `logic` and `excludeValueIfHidden` on the **field**:

```typescript
export function myModelPrivateNoteField() {
  return dbxForgeTextAreaField({
    key: 'privateNote',
    label: 'Private Note',
    required: true,
    excludeValueIfHidden: true,
    logic: [{ type: 'hidden', condition: { type: 'fieldValue', fieldPath: 'published', operator: 'equals', value: true } }]
  });
}
```

While the field is hidden, `required` does not apply. Without `excludeValueIfHidden`, a value it already had stays in the
form value.

**A hidden container only hides.** It does not reach the fields inside it:

- Their values stay in the form value, even with `excludeValueIfHidden` on the container.
- A `required` field inside it still counts. The form never becomes complete, so its action stays disabled and the user
  cannot see why.

Hide a container for its header or layout, and repeat the `logic` on each field inside that is `required` or whose value
must go. The same is true for a closed toggle or expand wrapper, since its content is a hidden container.

Combine conditions with `{ type: 'and', conditions: [...] }` or `'or'`. The operators are `equals`, `notEquals`,
`greater`, `less`, `greaterOrEqual`, `lessOrEqual`, `contains`, `startsWith`, `endsWith` and `matches`.

### Optional fields behind a toggle or a link

```typescript
export function myModelAdvancedFields(): RegisteredFieldTypes[] {
  return [
    dbxForgeExpandWrapper({ key: 'showAdvanced', label: 'Advanced options', fields: [dbxForgeTextField({ key: 'slug', label: 'Slug' })] }),
    dbxForgeToggleWrapper({ key: 'hasCustomRate', label: 'Use a custom rate', fields: [myModelRateField()] })
  ];
}

export function myModelRateField() {
  return dbxForgeNumberField({
    key: 'rate',
    label: 'Rate',
    min: 0,
    required: true,
    excludeValueIfHidden: true,
    logic: [{ type: 'hidden', condition: { type: 'fieldValue', fieldPath: 'hasCustomRate', operator: 'equals', value: false } }]
  });
}
```

`rate` repeats the condition of the toggle because it is `required`. `slug` does not need to.

### Validation messages, and a component in the form

A checkbox that must be ticked, next to a component:

```typescript
export function myTermsFields() {
  const hint = 'Please accept the terms of service to go on.';

  return dbxForgeFlexLayout({
    fields: [
      {
        field: dbxForgeCheckboxField({ key: 'terms', label: 'Agree to the terms', hint, required: true, validators: [{ type: 'pattern', value: 'true' }], validationMessages: { required: hint, pattern: hint } }),
        size: 6
      },
      { field: dbxForgeComponentField({ props: { componentField: { componentClass: MyTermsLinkComponent } } }) }
    ]
  });
}
```

### Test the fields

The functions are pure, so a spec needs no `TestBed`. Containers and rows keep their children in `fields`:

```typescript
function fieldKeys(fields: readonly FieldDef<unknown>[]): string[] {
  return fields.flatMap((x) => ('fields' in x ? fieldKeys(x.fields as FieldDef<unknown>[]) : [x.key]));
}

expect(fieldKeys(myModelFields())).toEqual(['name', 'description', 'published']);
```

Every field has its own `key`, `required` and `logic` at the top level. The outline around a toggle, slider, radio or
searchable field is an entry in its `wrappers`, not a field around it.

## Connect the form to an action

```typescript
import { Component, inject, input } from '@angular/core';
import { DbxActionButtonDirective, DbxActionDirective, DbxActionEnforceModifiedDirective, DbxActionHandlerDirective } from '@dereekb/dbx-core';
import { DbxActionFormDirective, DbxFormSourceDirective } from '@dereekb/dbx-form';
import { DbxActionErrorDirective, DbxActionSnackbarDirective, DbxButtonModule, DbxErrorComponent } from '@dereekb/dbx-web';
import { type WorkUsingContext } from '@dereekb/rxjs';
import { map } from 'rxjs';
import { MyModelDocumentStore } from 'my-firebase';
import { AppMyModelFormComponent, type MyModelFormValue, myModelToFormValue } from './mymodel.form.component';

@Component({
  selector: 'app-mymodel-edit',
  template: `
    <div dbxAction dbxActionSnackbar dbxActionSnackbarDefault="save" dbxActionEnforceModified [dbxActionHandler]="handleSave">
      <app-mymodel-form dbxActionForm [dbxFormSource]="formSource$"></app-mymodel-form>
      <dbx-button [raised]="true" text="Save" dbxActionButton></dbx-button>
      <dbx-error dbxActionError></dbx-error>
    </div>
  `,
  imports: [DbxActionDirective, DbxActionEnforceModifiedDirective, DbxActionHandlerDirective, DbxActionButtonDirective, DbxActionSnackbarDirective, DbxActionErrorDirective, DbxActionFormDirective, DbxFormSourceDirective, DbxButtonModule, DbxErrorComponent, AppMyModelFormComponent]
})
export class AppMyModelEditComponent {
  readonly myModelDocumentStore = inject(MyModelDocumentStore);
  readonly key = input.required<string>();

  readonly formSource$ = this.myModelDocumentStore.data$.pipe(map((x) => myModelToFormValue(x)));

  readonly handleSave: WorkUsingContext<MyModelFormValue> = (value, context) => {
    context.startWorkingWithLoadingStateObservable(this.myModelDocumentStore.updateMyModel({ key: this.key(), ...value }));
  };
}
```

What happens on a click:

1. `dbxActionButton` triggers the action. The button is disabled while the form is incomplete, and with
   `dbxActionEnforceModified` also until the user changes something.
2. `dbxActionForm` reads the form value and maps it with `dbxActionFormMapValue`, if set.
3. `[dbxActionHandler]` gets the value and starts the work. The button and the form are disabled while it runs.
4. The snackbar reports success, or `<dbx-error>` shows the error.

### Imports of the parent component

The parent imports every directive its template uses. Without one, the template does not compile
(`Can't bind to 'dbxFormSource'`), or a bare attribute such as `dbxActionForm` silently does nothing.

| Package | Template | Class |
|---|---|---|
| `@dereekb/dbx-core` | `dbxAction` or `<dbx-action>` | `DbxActionDirective` |
| | `[dbxActionHandler]` | `DbxActionHandlerDirective` |
| | `dbxActionButton` | `DbxActionButtonDirective` |
| | `dbxActionEnforceModified` | `DbxActionEnforceModifiedDirective` |
| | `dbxActionAutoTrigger` | `DbxActionAutoTriggerDirective` |
| | `[dbxActionSuccessHandler]` | `DbxActionSuccessHandlerDirective` |
| `@dereekb/dbx-form` | `dbxActionForm` | `DbxActionFormDirective` |
| | `[dbxFormSource]`, `dbxFormSourceMode` | `DbxFormSourceDirective` |
| `@dereekb/dbx-web` | `dbxActionSnackbar` | `DbxActionSnackbarDirective` |
| | `dbxActionError` | `DbxActionErrorDirective` |
| | `<dbx-error>` | `DbxErrorComponent` |
| | `<dbx-button>` | `DbxButtonModule` |

`DbxActionModule` from `@dereekb/dbx-web` has all the `dbx-core` ones. It does not have the snackbar or error directives.

### Fill the form: dbxFormSource

`[dbxFormSource]` takes a value or an Observable of one, and the value may be partial. `dbxFormSourceMode` says when it
is used:

| Mode | Behavior |
|---|---|
| `'reset'` (default) | Fills the form when it loads and on each reset. Changes of the source in between are ignored. |
| `'always'` | Passes on every value of the source. Throttled, and stops with an error when the values come in a loop. Use it to keep a filter form in step with its store. |
| `'every'` | Like `'always'`, without the throttle and the loop check. |

### Inputs of dbxActionForm

| Input | Type | Purpose |
|---|---|---|
| `[dbxActionFormMapValue]` | `DbxActionFormMapValueFunction<V, O>` | Maps the form value for the handler. Returns `{ value }` or `{ reject }`, or an Observable of one. |
| `[dbxActionFormIsValid]` | `IsValidFunction<V>` | One more check before the action is enabled |
| `[dbxActionFormIsModified]` | `IsModifiedFunction<V>` | Decides whether a changed form counts as modified |
| `[dbxActionFormIsEqual]` | `IsEqualFunction<V>` | The same question the other way round. It wins over `dbxActionFormIsModified`. |
| `[dbxActionFormDisabledOnWorking]` | `boolean` | Disables the form while the action works. On by default. |

The first type is in `@dereekb/dbx-form`, the other three in `@dereekb/rxjs`.

```typescript
readonly mapFormValue: DbxActionFormMapValueFunction<MyModelFormValue, UpdateMyModelParams> = (value) => ({ value: { key: this.key(), ...value } });
readonly isFormModified: IsModifiedFunction<MyModelFormValue> = (value) => this.formSource$.pipe(map((source) => source.name !== value.name));
```

### Handlers

Both types are in `@dereekb/rxjs`:

- `WorkUsingContext<V>`: `(value, context) => { context.startWorkingWithLoadingStateObservable(obs$); }`. For a call to a
  store, which returns a loading state.
- `WorkUsingObservable<V>`: `(value) => obs$`. For work that is a plain Observable.

### Filter forms and forms with a config

```html
<div dbxAction [dbxActionHandler]="handleFilter">
  <app-mymodel-filter-form [config]="filterFormConfig" dbxActionForm dbxActionAutoTrigger [dbxFormSource]="filter$" dbxFormSourceMode="always"></app-mymodel-filter-form>
</div>
```

`dbxActionAutoTrigger` runs the action on each change, so there is no button. `dbx_action_examples
pattern="auto-trigger-on-modify"` has the full wiring.

## Coming from Formly

| Formly (removed) | forge |
|---|---|
| `AbstractSyncFormlyFormDirective<V>` with `fields: FormlyFieldConfig[]` | `AbstractSyncForgeFormDirective<V>` with `formConfig: FormConfig = { fields }` |
| `AbstractConfigAsyncFormlyFormDirective` with `fields$` | `AbstractConfigAsyncForgeFormDirective<V, C>` with `formConfig$` |
| `DBX_FORMLY_FORM_COMPONENT_TEMPLATE`, `dbxFormlyFormComponentProviders()`, `DbxFormlyFormComponentImportsModule` | `DBX_FORGE_FORM_COMPONENT_TEMPLATE`, `dbxForgeFormComponentProviders()`, `DbxForgeFormComponentImportsModule` |
| `FormlyFieldConfig[]` | `RegisteredFieldTypes[]` |
| `textField()`, `numberField()`, ... | `dbxForgeTextField()`, `dbxForgeNumberField()`, ... |
| `valueSelectionField({ options$ })` | `dbxForgeValueSelectionField({ props: { options } })` |
| `sectionWrapper(field, { header })` | `dbxForgeContainer({ fields, wrappers: [dbxForgeSectionWrapper({ headerConfig: { header } })] })` |
| `flexLayoutWrapper([{ field, size }])` | `dbxForgeFlexLayout({ fields: [{ field, size }] })` |
| `expandWrapper(field, { expandLabel })`, `toggleWrapper(...)` | `dbxForgeExpandWrapper({ key, label, fields })`, `dbxForgeToggleWrapper(...)` |
| `componentField({ componentClass })` | `dbxForgeComponentField({ props: { componentField: { componentClass } } })` |
| `hideExpression` | `logic: [{ type: 'hidden', condition }]` with `excludeValueIfHidden` on the field |
| `dbxFormSourceMode="initial"` | `'reset'`, the default |
| `<dbx-formly>` | `<dbx-forge>`, through the template constant |

## Common mistakes in a form

1. `FormConfig<MyFormValue>`. Use `FormConfig`, and put the value type on the base class.
2. `AbstractConfigAsyncForgeFormDirective<Config, Value>`. The value comes first.
3. `headerConfig: { text }`. It is `header`.
4. `dbxForgeGroup` for looks. It nests the value, so use `dbxForgeContainer`.
5. A `required` field in a hidden container or a closed toggle. The form can never be completed.
6. `dbxActionFormMapValue` that returns the mapped value. It returns `{ value: mapped }`.
7. A parent without `DbxActionFormDirective` in its `imports`. The save button then sends nothing.
8. A new field built by hand. Search the catalog first, and copy a form that the app already has.

## Where the files go, and names

- In the components library: `components/<project>-components/src/lib/modules/<domain>/component/`, with the component
  and the fields file side by side. A form for a model, or for its create or update params, belongs here even when one
  page uses it.
- In the app: `apps/<app>/src/app/modules/<module>/component/`, for a form that only makes sense in that app.

| What | Name |
|---|---|
| Component | `<Prefix><Name>FormComponent`, selector `<prefix>-<name>-form` |
| Form value | `<Prefix><Name>FormValue` |
| Config | `<Prefix><Name>FormConfig` |
| List of fields | `<name>Fields()` |
| One field | `<name><FieldName>Field()` |
