import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, catchError, filter, first, firstValueFrom, type Observable, of, timeout } from 'rxjs';
import { DynamicFormLogger, NoopLogger } from '@ng-forge/dynamic-forms';
import { AppNotificationTemplateTypeInfoRecordService, appNotificationTemplateTypeInfoRecordService, DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, firestoreModelIdentity, NotificationDeliveryMethod, type NotificationTemplateTypeInfo, type NotificationUser } from '@dereekb/firebase';
import { DbxActionDirective } from '@dereekb/dbx-core';
import { provideDbxForgeFormFieldDeclarations, provideDbxFormConfiguration } from '@dereekb/dbx-form';
import { beginLoading, type LoadingState, successResult } from '@dereekb/rxjs';
import { type Maybe, waitForMs } from '@dereekb/util';
import { DbxFirebaseAuthService } from '../../../auth/service/firebase.auth.service';
import { type DbxFirebaseNotificationUserSettingsPhoneFormValue, DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent } from '../component/notification.user.settings.phone.forge.form.component';
import { DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT } from '../service/notification.settings';
import { DbxFirebaseNotificationTemplateService } from '../service/notification.template.service';
import { NotificationUserDocumentStore } from '../store/notificationuser.document.store';
import { DbxFirebaseNotificationUserSettingsStore, type DbxFirebaseNotificationUserSettingsStoreConfig } from '../store/notificationuser.settings.store';
import { DbxFirebaseNotificationUserSettingsPhoneComponent } from './notification.user.settings.phone.component';

const { TEXT } = NotificationDeliveryMethod;
const UID = 'uid1';
const AUTH_PHONE_NUMBER = '+15555550199';

const profileIdentity = firestoreModelIdentity('profile', 'p');
const EXAMPLE_TYPE_INFO: NotificationTemplateTypeInfo = { type: 'E', name: 'Example', description: 'Example notification.', notificationModelIdentity: profileIdentity, group: { key: 'profile', name: 'Your Profile' }, userConfigurableDeliveryMethods: [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, TEXT] };
const TYPE_INFO_RECORD = { E: EXAMPLE_TYPE_INFO };

type TestGc = Partial<NotificationUser['gc']>;

function makeNotificationUser(gc: TestGc): NotificationUser & { id: string; key: string } {
  return { id: UID, key: `nu/${UID}`, uid: UID, b: [], x: [], gc, dc: {}, bc: [] } as unknown as NotificationUser & { id: string; key: string };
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

/**
 * Waits for the observable to emit the expected value, returning the last value seen when it does not within the timeout.
 *
 * @param obs - the observable to read
 * @param expected - the value to wait for
 * @returns the expected value, or the first value seen when the expected value does not arrive
 */
async function waitForValue<T>(obs: Observable<T>, expected: T): Promise<T> {
  const value = await firstValueFrom(
    obs.pipe(
      filter((x) => x === expected),
      first(),
      timeout(500),
      catchError(() => of(undefined))
    )
  );

  return value === undefined ? firstValueFrom(obs.pipe(first())) : value;
}

describe('DbxFirebaseNotificationUserSettingsPhoneComponent', () => {
  let dataLoadingState$: BehaviorSubject<LoadingState<NotificationUser>>;
  let updateNotificationUser: ReturnType<typeof vi.fn>;
  let fixture: Maybe<ComponentFixture<DbxFirebaseNotificationUserSettingsPhoneComponent>>;

  beforeEach(() => {
    dataLoadingState$ = new BehaviorSubject<LoadingState<NotificationUser>>(beginLoading());
    updateNotificationUser = vi.fn(() => of(successResult(undefined)));

    TestBed.configureTestingModule({
      providers: [
        provideDbxForgeFormFieldDeclarations(),
        provideDbxFormConfiguration(),
        { provide: DynamicFormLogger, useClass: NoopLogger },
        DbxFirebaseNotificationUserSettingsStore,
        {
          provide: NotificationUserDocumentStore,
          useValue: {
            hasRef$: of(true),
            dataLoadingState$,
            updateNotificationUser
          }
        },
        {
          provide: DbxFirebaseNotificationTemplateService,
          useValue: { appNotificationTemplateTypeInfoRecordService: appNotificationTemplateTypeInfoRecordService(TYPE_INFO_RECORD) }
        },
        { provide: AppNotificationTemplateTypeInfoRecordService, useValue: appNotificationTemplateTypeInfoRecordService(TYPE_INFO_RECORD) },
        { provide: DbxFirebaseAuthService, useValue: { currentAuthUser$: new BehaviorSubject({ uid: UID, phoneNumber: AUTH_PHONE_NUMBER }) } }
      ]
    });
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = undefined;
    TestBed.resetTestingModule();
  });

  function setNotificationUser(gc: TestGc) {
    dataLoadingState$.next(successResult(makeNotificationUser(gc)));
  }

  async function render(config: DbxFirebaseNotificationUserSettingsStoreConfig, gc: TestGc): Promise<ComponentFixture<DbxFirebaseNotificationUserSettingsPhoneComponent>> {
    TestBed.inject(DbxFirebaseNotificationUserSettingsStore).setConfig(config);
    setNotificationUser(gc);

    const result = TestBed.createComponent(DbxFirebaseNotificationUserSettingsPhoneComponent);
    fixture = result;
    await settle(result);
    return result;
  }

  function getFormValue(x: ComponentFixture<DbxFirebaseNotificationUserSettingsPhoneComponent>): Promise<Maybe<DbxFirebaseNotificationUserSettingsPhoneFormValue>> {
    const form = x.debugElement.query(By.directive(DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent)).componentInstance as DbxFirebaseNotificationUserSettingsPhoneForgeFormComponent;

    return firstValueFrom(
      form.getValue().pipe(
        timeout(500),
        first(),
        catchError(() => of(undefined))
      )
    );
  }

  function getAction(x: ComponentFixture<DbxFirebaseNotificationUserSettingsPhoneComponent>): DbxActionDirective {
    return x.debugElement.query(By.directive(DbxActionDirective)).injector.get(DbxActionDirective);
  }

  function getHint(x: ComponentFixture<DbxFirebaseNotificationUserSettingsPhoneComponent>): Maybe<string> {
    return (x.nativeElement as HTMLElement).querySelector('p.dbx-hint')?.textContent?.trim();
  }

  it('should use the default label and save button text', async () => {
    const x = await render({}, {});
    const text = (x.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('Phone Number for Texts');
    expect(text).toContain('Save Phone Number');
  });

  it('should use the configured label and save button text', async () => {
    const x = await render({ textPhoneNumberLabel: 'Mobile number', textPhoneNumberSaveText: 'Save number' }, {});
    const text = (x.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('Mobile number');
    expect(text).toContain('Save number');
    expect(text).not.toContain('Phone Number for Texts');
    expect(text).not.toContain('Save Phone Number');
  });

  it('should start empty without a hint when prefilling is off', async () => {
    const x = await render({}, {});

    expect((await getFormValue(x))?.phoneNumber ?? undefined).toBeUndefined();
    expect(await waitForValue(getAction(x).sourceInstance.isModifiedAndCanTrigger$, false)).toBe(false);
    expect(getHint(x)).toBeUndefined();
  });

  it('should fill in the account phone number without saving it while prefilling', async () => {
    const x = await render({ prefillTextPhoneNumber: true }, {});

    expect((await getFormValue(x))?.phoneNumber).toBe(AUTH_PHONE_NUMBER);
    expect(await waitForValue(getAction(x).sourceInstance.isModifiedAndCanTrigger$, true)).toBe(true);
    expect(getHint(x)).toBe(DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT);
    expect(updateNotificationUser).not.toHaveBeenCalled();
  });

  it('should save the filled-in phone number when the action is triggered', async () => {
    const x = await render({ prefillTextPhoneNumber: true }, {});
    const action = getAction(x);

    expect(await waitForValue(action.sourceInstance.isModifiedAndCanTrigger$, true)).toBe(true);

    action.sourceInstance.trigger();
    await settle(x);
    await waitForMs(50);

    expect(updateNotificationUser).toHaveBeenCalledTimes(1);
    expect(updateNotificationUser).toHaveBeenCalledWith({ gc: expect.objectContaining({ t: AUTH_PHONE_NUMBER }) });
  });

  it('should show the saved phone number without a hint', async () => {
    const x = await render({ prefillTextPhoneNumber: true }, { t: '+15555550100' });

    expect((await getFormValue(x))?.phoneNumber).toBe('+15555550100');
    expect(await waitForValue(getAction(x).sourceInstance.isModifiedAndCanTrigger$, false)).toBe(false);
    expect(getHint(x)).toBeUndefined();
  });

  it('should keep the filled-in phone number when other settings are saved', async () => {
    const x = await render({ prefillTextPhoneNumber: true }, {});
    expect((await getFormValue(x))?.phoneNumber).toBe(AUTH_PHONE_NUMBER);

    setNotificationUser({ dm: [TEXT] });
    await settle(x);

    expect((await getFormValue(x))?.phoneNumber).toBe(AUTH_PHONE_NUMBER);
    expect(await waitForValue(getAction(x).sourceInstance.isModifiedAndCanTrigger$, true)).toBe(true);
  });
});
