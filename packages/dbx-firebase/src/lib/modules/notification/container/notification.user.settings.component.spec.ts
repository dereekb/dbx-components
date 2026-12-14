import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { MatDialog } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of } from 'rxjs';
import { DynamicFormLogger, NoopLogger } from '@ng-forge/dynamic-forms';
import { TransitionService } from '@uirouter/core';
import { AppNotificationTemplateTypeInfoRecordService, appNotificationTemplateTypeInfoRecordService, DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, firestoreModelIdentity, NotificationDeliveryMethod, type NotificationTemplateTypeInfo, type NotificationUser } from '@dereekb/firebase';
import { provideDbxForgeFormFieldDeclarations, provideDbxFormConfiguration } from '@dereekb/dbx-form';
import { DbxRouterWebProviderConfig } from '@dereekb/dbx-web';
import { beginLoading, type LoadingState, successResult } from '@dereekb/rxjs';
import { type Maybe, waitForMs } from '@dereekb/util';
import { DbxFirebaseAuthService } from '../../../auth/service/firebase.auth.service';
import { DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_DELIVERY_CHECK_DESCRIPTION, DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_HINT } from '../service/notification.settings';
import { DbxFirebaseNotificationTemplateService } from '../service/notification.template.service';
import { NotificationUserDocumentStore } from '../store/notificationuser.document.store';
import { DbxFirebaseNotificationUserSettingsComponent, type DbxFirebaseNotificationUserSettingsComponentConfig } from './notification.user.settings.component';

const { TEXT } = NotificationDeliveryMethod;
const UID = 'uid1';

const profileIdentity = firestoreModelIdentity('profile', 'p');
const EXAMPLE_TYPE_INFO: NotificationTemplateTypeInfo = { type: 'E', name: 'Example', description: 'Example notification.', notificationModelIdentity: profileIdentity, group: { key: 'profile', name: 'Your Profile' }, userConfigurableDeliveryMethods: [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, TEXT] };
const TYPE_INFO_RECORD = { E: EXAMPLE_TYPE_INFO };

type TestGc = Partial<NotificationUser['gc']>;

function makeNotificationUser(gc: TestGc): NotificationUser & { id: string; key: string } {
  return { id: UID, key: `nu/${UID}`, uid: UID, b: [], x: [], gc, dc: {}, bc: [] } as unknown as NotificationUser & { id: string; key: string };
}

@Component({
  template: `
    <dbx-firebase-notification-user-settings [config]="config()"></dbx-firebase-notification-user-settings>
  `,
  imports: [DbxFirebaseNotificationUserSettingsComponent]
})
class TestNotificationUserSettingsHostComponent {
  readonly config = signal<Maybe<DbxFirebaseNotificationUserSettingsComponentConfig>>(undefined);
}

/**
 * Settles the fixture. The material fields load lazily, so a second change detection cycle behind a short delay is needed.
 *
 * @param fixture - the fixture to settle
 */
async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  await waitForMs(50);
  fixture.detectChanges();
  await fixture.whenStable();
}

describe('DbxFirebaseNotificationUserSettingsComponent', () => {
  let dataLoadingState$: BehaviorSubject<LoadingState<NotificationUser>>;
  let fixture: Maybe<ComponentFixture<TestNotificationUserSettingsHostComponent>>;

  beforeEach(() => {
    dataLoadingState$ = new BehaviorSubject<LoadingState<NotificationUser>>(beginLoading());

    TestBed.configureTestingModule({
      providers: [
        provideDbxForgeFormFieldDeclarations(),
        provideDbxFormConfiguration(),
        { provide: DynamicFormLogger, useClass: NoopLogger },
        {
          provide: NotificationUserDocumentStore,
          useValue: {
            hasRef$: of(true),
            currentId$: of(UID),
            dataLoadingState$,
            updateNotificationUser: vi.fn(() => of(successResult(undefined))),
            createNotificationUser: vi.fn(() => of(successResult(undefined)))
          }
        },
        {
          provide: DbxFirebaseNotificationTemplateService,
          useValue: { appNotificationTemplateTypeInfoRecordService: appNotificationTemplateTypeInfoRecordService(TYPE_INFO_RECORD) }
        },
        { provide: AppNotificationTemplateTypeInfoRecordService, useValue: appNotificationTemplateTypeInfoRecordService(TYPE_INFO_RECORD) },
        { provide: DbxFirebaseAuthService, useValue: { currentAuthUser$: new BehaviorSubject({ uid: UID, phoneNumber: null }), currentUid$: of(UID) } },
        { provide: MatDialog, useValue: {} },
        { provide: TransitionService, useValue: { onStart: () => () => undefined } },
        { provide: LiveAnnouncer, useValue: { announce: () => Promise.resolve() } },
        { provide: DbxRouterWebProviderConfig, useValue: { anchorSegueRefComponent: {} } }
      ]
    });
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = undefined;
    TestBed.resetTestingModule();
  });

  async function render(config: DbxFirebaseNotificationUserSettingsComponentConfig, gc: TestGc): Promise<HTMLElement> {
    const result = TestBed.createComponent(TestNotificationUserSettingsHostComponent);
    fixture = result;
    result.componentInstance.config.set(config);
    dataLoadingState$.next(successResult(makeNotificationUser(gc)));
    await settle(result);
    return result.nativeElement as HTMLElement;
  }

  it('should keep the current wording by default', async () => {
    const element = await render({ showDeliveryCheckButton: true }, {});
    const text = element.textContent ?? '';

    expect(text).toContain(DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_HINT);
    expect(text).toContain('Check Notification Delivery');
    expect(element.querySelector('.dbx-firebase-notification-user-settings-text-header')).toBeNull();
    expect(element.querySelector('.dbx-firebase-notification-user-settings-save-status')).toBeNull();
    expect(element.querySelector('.dbx-firebase-notification-user-settings-delivery-check')).toBeNull();
    expect(element.querySelector('.dbx-firebase-notification-user-settings-save-bar dbx-firebase-notification-healthcheck-dialog-button')).not.toBeNull();
  });

  it('should show the configured copy', async () => {
    const element = await render(
      {
        showDeliveryCheckButton: true,
        textMessagesHeader: true,
        textPhoneNumberLabel: 'Mobile number',
        textPhoneNumberSaveText: 'Save number',
        settingsHint: false,
        noUnsavedChangesStatus: true,
        deliveryCheckDescription: true
      },
      { t: '+15555550123' }
    );
    const text = element.textContent ?? '';

    expect(element.querySelector('.dbx-firebase-notification-user-settings-text-header')?.textContent?.trim()).toBe('Text messages');
    expect(element.querySelector('.dbx-firebase-notification-user-settings-save-status')?.textContent?.trim()).toBe('No unsaved changes');

    const deliveryCheckRow = element.querySelector('.dbx-firebase-notification-user-settings-delivery-check');
    expect(deliveryCheckRow?.querySelector('dbx-firebase-notification-healthcheck-dialog-button')).not.toBeNull();
    expect(deliveryCheckRow?.textContent).toContain(DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_DELIVERY_CHECK_DESCRIPTION);
    expect(element.querySelector('.dbx-firebase-notification-user-settings-save-bar dbx-firebase-notification-healthcheck-dialog-button')).toBeNull();

    expect(text).not.toContain('Click a setting');
    expect(text).toContain('Save number');
    expect(text).not.toContain('Save Phone Number');
    expect(text).toContain('Mobile number');
  });
});
