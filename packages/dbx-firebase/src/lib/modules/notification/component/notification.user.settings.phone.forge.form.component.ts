import { Component } from '@angular/core';
import { AbstractConfigAsyncForgeFormDirective, DBX_FORGE_FORM_COMPONENT_TEMPLATE, dbxForgeFormComponentProviders, DbxForgeFormComponentImportsModule, dbxForgePhoneField } from '@dereekb/dbx-form';
import { type E164PhoneNumber, type Maybe } from '@dereekb/util';
import type { FormConfig } from '@ng-forge/dynamic-forms';
import { map, type Observable } from 'rxjs';
import { DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_LABEL } from '../service/notification.settings';

/**
 * Form value for {@link DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent}.
 */
export interface DbxFirebaseNotificationUserSettingsPhoneFormValue {
  /**
   * Phone number texts are sent to.
   */
  readonly phoneNumber?: Maybe<E164PhoneNumber>;
}

/**
 * Config for {@link DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent}.
 */
export interface DbxFirebaseNotificationUserSettingsPhoneFormConfig {
  /**
   * ISO country codes shown first in the country dropdown, e.g. `['US', 'CA']`.
   */
  readonly preferredCountries?: Maybe<string[]>;
  /**
   * Placeholder for the phone number, such as the account phone number to suggest.
   */
  readonly placeholder?: Maybe<string>;
  /**
   * Label of the phone number field. Defaults to {@link DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_LABEL}.
   */
  readonly label?: Maybe<string>;
}

/**
 * Creates the phone number field of {@link DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent}.
 *
 * @param config - The form config, with the field's label, placeholder and preferred countries.
 * @returns The required phone number field, keyed `phoneNumber`.
 */
export function dbxFirebaseNotificationUserSettingsPhoneForgeField(config?: Maybe<DbxFirebaseNotificationUserSettingsPhoneFormConfig>): ReturnType<typeof dbxForgePhoneField> {
  return dbxForgePhoneField({ key: 'phoneNumber', label: config?.label ?? DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_LABEL, required: true, preferredCountries: config?.preferredCountries ?? undefined, ...(config?.placeholder == null ? {} : { placeholder: config.placeholder }) });
}

/**
 * Forge form with the phone number that notification texts are sent to.
 */
@Component({
  selector: 'dbx-firebase-notification-user-settings-phone-forge-form',
  template: DBX_FORGE_FORM_COMPONENT_TEMPLATE,
  imports: [DbxForgeFormComponentImportsModule],
  providers: dbxForgeFormComponentProviders()
})
export class DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent extends AbstractConfigAsyncForgeFormDirective<DbxFirebaseNotificationUserSettingsPhoneFormValue, DbxFirebaseNotificationUserSettingsPhoneFormConfig> {
  readonly formConfig$: Observable<Maybe<FormConfig>> = this.currentConfig$.pipe(
    map((config) => ({
      fields: [dbxFirebaseNotificationUserSettingsPhoneForgeField(config)]
    }))
  );
}
