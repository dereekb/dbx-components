import { type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, firstValueFrom, of, Subject, type Subscription } from 'rxjs';
import {
  AppNotificationTemplateTypeInfoRecordService,
  appNotificationTemplateTypeInfoRecordService,
  DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS,
  firestoreModelIdentity,
  notificationBoxIdForModel,
  NotificationBoxRecipientFlag,
  NotificationDeliveryMethod,
  type NotificationTemplateTypeInfo,
  type NotificationUser,
  type NotificationUserNotificationBoxRecipientConfig
} from '@dereekb/firebase';
import { beginLoading, type LoadingState, successResult } from '@dereekb/rxjs';
import { type E164PhoneNumber, type Maybe } from '@dereekb/util';
import { DbxFirebaseAuthService } from '../../../auth/service/firebase.auth.service';
import {
  DbxFirebaseNotificationUserSettingsConfig,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_HINT,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_HINT,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_ON_OFF_INSTRUCTION,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT,
  DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_DELIVERY_CHECK_DESCRIPTION,
  type DbxFirebaseNotificationUserSettingsNotificationBoxConfig,
  dbxFirebaseNotificationUserPushOptInTemplateTypes
} from '../service/notification.settings';
import { DbxFirebasePushDeviceService } from '../push/push.device.service';
import { DbxFirebaseNotificationTemplateService } from '../service/notification.template.service';
import { DbxFirebaseNotificationBoxContext } from './notification.box.context';
import { DbxFirebaseNotificationUserSettingsStore, type DbxFirebaseNotificationUserSettingsStoreConfig, DbxFirebaseNotificationUserSettingsStoreListDelegate } from './notificationuser.settings.store';
import { NotificationUserDocumentStore } from './notificationuser.document.store';

const { EMAIL, TEXT, PUSH } = NotificationDeliveryMethod;
const UID = 'uid1';

const profileIdentity = firestoreModelIdentity('profile', 'p');
const SMS_READY_DELIVERY_METHODS = [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, NotificationDeliveryMethod.TEXT];
const EXAMPLE_TYPE_INFO: NotificationTemplateTypeInfo = { type: 'E', name: 'Example', description: 'Example notification.', notificationModelIdentity: profileIdentity, group: { key: 'profile', name: 'Your Profile' }, userConfigurableDeliveryMethods: SMS_READY_DELIVERY_METHODS };
const guestbookIdentity = firestoreModelIdentity('guestbook', 'gb');
const GUESTBOOK_TYPE_INFO: NotificationTemplateTypeInfo = { type: 'GBE_C', name: 'Entry Created', description: 'A guestbook entry was created.', notificationModelIdentity: guestbookIdentity, group: { key: 'guestbook', name: 'Guestbooks' }, userConfigurableDeliveryMethods: SMS_READY_DELIVERY_METHODS };
const TYPE_INFO_RECORD = { E: EXAMPLE_TYPE_INFO, GBE_C: GUESTBOOK_TYPE_INFO };
const PUSH_TYPE_INFO: NotificationTemplateTypeInfo = {
  type: 'P',
  name: 'Push Example',
  description: 'A notification that can be pushed.',
  notificationModelIdentity: profileIdentity,
  group: { key: 'profile', name: 'Your Profile' },
  userConfigurableDeliveryMethods: [...SMS_READY_DELIVERY_METHODS, NotificationDeliveryMethod.PUSH]
};
const PUSH_TYPE_INFO_RECORD = { ...TYPE_INFO_RECORD, P: PUSH_TYPE_INFO };
const PUSH_DEVICE = { i: 'd1', n: 'Chrome on macOS', p: 'web', cat: new Date(), rat: new Date() };

const GUESTBOOK_KEY = 'gb/gb1';
const GUESTBOOK_BOX_ID = notificationBoxIdForModel(GUESTBOOK_KEY);
const OTHER_GUESTBOOK_KEY = 'gb/gb2';
const OTHER_GUESTBOOK_BOX_ID = notificationBoxIdForModel(OTHER_GUESTBOOK_KEY);

type TestGc = Partial<NotificationUser['gc']>;
type TestBc = Partial<NotificationUserNotificationBoxRecipientConfig>[];

function makeNotificationUser(gc: TestGc, bc: TestBc = [], extra: Partial<NotificationUser> = {}): NotificationUser & { id: string; key: string } {
  return { id: UID, key: `nu/${UID}`, uid: UID, b: [], x: [], gc, dc: {}, bc, ...extra } as unknown as NotificationUser & { id: string; key: string };
}

function makeBoxConfig(nb: string, config: TestBc[number] = {}): TestBc[number] {
  return { nb, i: 0, c: {}, ...config };
}

describe('DbxFirebaseNotificationUserSettingsStore', () => {
  let store: DbxFirebaseNotificationUserSettingsStore;
  let dataLoadingState$: BehaviorSubject<LoadingState<NotificationUser>>;
  let authUser$: BehaviorSubject<{ uid: string; phoneNumber: string | null }>;

  function setNotificationUser(gc: TestGc, bc?: TestBc, extra?: Partial<NotificationUser>) {
    const notificationUser = makeNotificationUser(gc, bc, extra);
    dataLoadingState$.next(successResult(notificationUser));
    return notificationUser;
  }

  function configureStore(extraProviders: Provider[] = [], typeInfoRecord: Record<string, NotificationTemplateTypeInfo> = TYPE_INFO_RECORD): DbxFirebaseNotificationUserSettingsStore {
    dataLoadingState$ = new BehaviorSubject<LoadingState<NotificationUser>>(beginLoading());
    authUser$ = new BehaviorSubject<{ uid: string; phoneNumber: string | null }>({ uid: UID, phoneNumber: '+15555550199' });

    TestBed.configureTestingModule({
      providers: [
        ...extraProviders,
        DbxFirebaseNotificationUserSettingsStore,
        DbxFirebaseNotificationUserSettingsStoreListDelegate,
        {
          provide: NotificationUserDocumentStore,
          useValue: {
            hasRef$: of(true),
            dataLoadingState$
          }
        },
        {
          provide: DbxFirebaseNotificationTemplateService,
          useValue: { appNotificationTemplateTypeInfoRecordService: appNotificationTemplateTypeInfoRecordService(typeInfoRecord) }
        },
        { provide: AppNotificationTemplateTypeInfoRecordService, useValue: appNotificationTemplateTypeInfoRecordService(typeInfoRecord) },
        { provide: DbxFirebaseAuthService, useValue: { currentAuthUser$: authUser$ } }
      ]
    });

    return TestBed.inject(DbxFirebaseNotificationUserSettingsStore);
  }

  beforeEach(() => {
    store = configureStore();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should be loading until the NotificationUser loads', async () => {
    expect(await firstValueFrom(store.pageState$)).toBe('loading');

    setNotificationUser({});
    expect(await firstValueFrom(store.pageState$)).toBe('ready');
  });

  it('should be missing when the NotificationUser does not exist', async () => {
    dataLoadingState$.next({ loading: false, error: { code: 'NOT_FOUND', message: 'Does not exist.' } });
    expect(await firstValueFrom(store.pageState$)).toBe('missing');
  });

  it('should merge the config set from an observable over the app config', async () => {
    const config$ = new BehaviorSubject<DbxFirebaseNotificationUserSettingsStoreConfig>({ deliveryMethods: [EMAIL] });
    store.setConfig(config$);
    expect(await firstValueFrom(store.columns$)).toEqual([EMAIL]);

    config$.next({ deliveryMethods: [TEXT, EMAIL] });
    expect(await firstValueFrom(store.columns$)).toEqual([TEXT, EMAIL]);
  });

  describe('copy', () => {
    it('should keep the current wording and hide the opt-in elements by default', async () => {
      setNotificationUser({});

      expect(await firstValueFrom(store.textMessagesHeader$)).toBeUndefined();
      expect(await firstValueFrom(store.saveStatus$)).toBeUndefined();
      expect(await firstValueFrom(store.deliveryCheckDescription$)).toBeUndefined();
      expect(await firstValueFrom(store.deliveryCheckButtonText$)).toBeUndefined();
      expect(await firstValueFrom(store.textPhoneNumberLabel$)).toBe('Phone Number for Texts');
      expect(await firstValueFrom(store.textPhoneNumberSaveText$)).toBe('Save Phone Number');
      expect(await firstValueFrom(store.hint$)).toBe(DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_HINT);

      store.setCellValue({ type: 'E', method: EMAIL, value: true });
      expect(await firstValueFrom(store.saveStatus$)).toBeUndefined();
    });

    it('should show the default wording of an opt-in element set to true', async () => {
      setNotificationUser({});
      store.setConfig({ textMessagesHeader: true, noUnsavedChangesStatus: true, deliveryCheckDescription: true });

      expect(await firstValueFrom(store.textMessagesHeader$)).toBe('Text messages');
      expect(await firstValueFrom(store.saveStatus$)).toBe('No unsaved changes');
      expect(await firstValueFrom(store.deliveryCheckDescription$)).toBe(DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_DELIVERY_CHECK_DESCRIPTION);
    });

    it('should use the texts from the config', async () => {
      store.setConfig({ textMessagesHeader: 'Texts', textPhoneNumberLabel: 'Mobile number', textPhoneNumberSaveText: 'Save number', deliveryCheckButtonText: 'Check delivery', deliveryCheckDescription: 'Missing notifications?' });

      expect(await firstValueFrom(store.textMessagesHeader$)).toBe('Texts');
      expect(await firstValueFrom(store.textPhoneNumberLabel$)).toBe('Mobile number');
      expect(await firstValueFrom(store.textPhoneNumberSaveText$)).toBe('Save number');
      expect(await firstValueFrom(store.deliveryCheckButtonText$)).toBe('Check delivery');
      expect(await firstValueFrom(store.deliveryCheckDescription$)).toBe('Missing notifications?');
    });

    it('should hide the settings hint with settingsHint false', async () => {
      store.setConfig({ settingsHint: false });
      expect(await firstValueFrom(store.hint$)).toBeUndefined();
    });

    it('should replace every settings hint variant with a settingsHint string', async () => {
      store.setConfig({ settingsHint: 'Tap a setting to turn it on or off.' });
      expect(await firstValueFrom(store.hint$)).toBe('Tap a setting to turn it on or off.');

      store.setConfig({ settingsHint: 'Tap a setting to turn it on or off.', notificationBox: { modelKey: GUESTBOOK_KEY, modelName: 'guestbook' }, notificationBoxSettingsMode: 'perBox' });
      expect(await firstValueFrom(store.hint$)).toBe('Tap a setting to turn it on or off.');
    });

    it('should follow pending changes in the save status', async () => {
      setNotificationUser({});
      store.setConfig({ noUnsavedChangesStatus: true, unsavedChangesStatus: true });
      expect(await firstValueFrom(store.saveStatus$)).toBe('No unsaved changes');

      store.setCellValue({ type: 'E', method: EMAIL, value: true });
      expect(await firstValueFrom(store.saveStatus$)).toBe('Unsaved changes');

      store.reset();
      expect(await firstValueFrom(store.saveStatus$)).toBe('No unsaved changes');
    });

    it('should let the view config override the app config and fall back to it for unset values', async () => {
      TestBed.resetTestingModule();
      store = configureStore([{ provide: DbxFirebaseNotificationUserSettingsConfig, useValue: { textPhoneNumberLabel: 'App', settingsHint: 'App hint', textMessagesHeader: 'App header' } }]);

      expect(await firstValueFrom(store.textPhoneNumberLabel$)).toBe('App');
      expect(await firstValueFrom(store.hint$)).toBe('App hint');

      store.setConfig({ textPhoneNumberLabel: 'View', settingsHint: false });
      expect(await firstValueFrom(store.textPhoneNumberLabel$)).toBe('View');
      expect(await firstValueFrom(store.hint$)).toBeUndefined();
      expect(await firstValueFrom(store.textMessagesHeader$)).toBe('App header');
    });
  });

  describe('list layout and cell mode', () => {
    it('should default to the grid layout and the tristate cell mode', async () => {
      expect(await firstValueFrom(store.listLayout$)).toBe('grid');
      expect(await firstValueFrom(store.cellMode$)).toBe('tristate');
      expect(await firstValueFrom(store.hint$)).toBe(DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_HINT);
    });

    it('should use the app config and let the instance config override it', async () => {
      TestBed.resetTestingModule();
      store = configureStore([{ provide: DbxFirebaseNotificationUserSettingsConfig, useValue: { listLayout: 'chips', cellMode: 'onOff' } }]);

      expect(await firstValueFrom(store.listLayout$)).toBe('chips');
      expect(await firstValueFrom(store.cellMode$)).toBe('onOff');

      store.setConfig({ listLayout: 'grid' });
      expect(await firstValueFrom(store.listLayout$)).toBe('grid');
      expect(await firstValueFrom(store.cellMode$)).toBe('onOff');
    });

    it('should follow the cell mode in the hint', async () => {
      store.setConfig({ cellMode: 'onOff' });
      expect(await firstValueFrom(store.hint$)).toBe(DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_ON_OFF_INSTRUCTION);
    });

    it('should count an explicit value equal to the default as a change and save it', async () => {
      setNotificationUser({});

      store.setCellValue({ type: 'E', method: EMAIL, value: true });
      expect(await firstValueFrom(store.isModified$)).toBe(true);
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { configs: [{ type: 'E', se: true }] } });
    });

    it('should pass the layout and cell mode to the list delegate', () => {
      const delegate = TestBed.inject(DbxFirebaseNotificationUserSettingsStoreListDelegate);

      expect(delegate.layoutSignal()).toBe('grid');
      expect(delegate.cellModeSignal()).toBe('tristate');

      store.setConfig({ listLayout: 'chips', cellMode: 'onOff' });

      expect(delegate.layoutSignal()).toBe('chips');
      expect(delegate.cellModeSignal()).toBe('onOff');
    });
  });

  it('should not count a cell set back to its saved value as a change', async () => {
    setNotificationUser({ c: { E: { st: true } } });

    store.setCellValue({ type: 'E', method: TEXT, value: false });
    expect(await firstValueFrom(store.isModified$)).toBe(true);
    expect((await firstValueFrom(store.cellStates$))['E'][TEXT]?.modified).toBe(true);

    store.setCellValue({ type: 'E', method: TEXT, value: true });
    expect(await firstValueFrom(store.isModified$)).toBe(false);
    expect(await firstValueFrom(store.updateParams$)).toBeUndefined();
    expect((await firstValueFrom(store.cellStates$))['E'][TEXT]?.modified).toBe(false);
  });

  it('should build one gc update from the pending changes', async () => {
    setNotificationUser({});

    store.setCellValue({ type: 'E', method: TEXT, value: true });
    store.setMethodEnabled({ method: EMAIL, enabled: false });

    expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { configs: [{ type: 'E', st: true }], dm: [EMAIL] } });
  });

  it('should drop the pending changes once a snapshot has them', async () => {
    setNotificationUser({});

    store.setCellValue({ type: 'E', method: TEXT, value: true });
    store.setMethodEnabled({ method: EMAIL, enabled: false });

    setNotificationUser({ c: { E: { st: true } }, dm: [EMAIL] });
    expect(await firstValueFrom(store.isModified$)).toBe(false);

    // the edits are gone, so a later snapshot shows as is
    setNotificationUser({ c: { E: { st: false } } });
    expect((await firstValueFrom(store.cellStates$))['E'][TEXT]?.value).toBe(false);
    expect(await firstValueFrom(store.isModified$)).toBe(false);
  });

  it('should keep the pending changes a snapshot does not have', async () => {
    setNotificationUser({});

    store.setCellValue({ type: 'E', method: TEXT, value: true });
    setNotificationUser({ c: { E: { se: false } } });

    expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { configs: [{ type: 'E', st: true }] } });
    expect((await firstValueFrom(store.cellStates$))['E'][TEXT]?.modified).toBe(true);
  });

  it('should discard the pending changes on reset', async () => {
    setNotificationUser({ dm: [TEXT], t: '+15555550100' });

    store.setCellValue({ type: 'E', method: EMAIL, value: false });
    store.setMethodEnabled({ method: TEXT, enabled: true });
    expect(await firstValueFrom(store.disabledDeliveryMethods$)).toEqual([]);

    store.reset();
    expect(await firstValueFrom(store.isModified$)).toBe(false);
    expect(await firstValueFrom(store.disabledDeliveryMethods$)).toEqual([TEXT]);
  });

  it('should report when saving turns texts on', async () => {
    setNotificationUser({ t: '+15555550100', dm: [TEXT] });
    expect(await firstValueFrom(store.enablesText$)).toBe(false);

    store.setMethodEnabled({ method: TEXT, enabled: true });
    expect(await firstValueFrom(store.enablesText$)).toBe(true);

    store.setMethodEnabled({ method: TEXT, enabled: false });
    expect(await firstValueFrom(store.enablesText$)).toBe(false);
  });

  it('should not report turning texts on when texts are already on', async () => {
    setNotificationUser({ t: '+15555550100', c: { E: { st: false } } });

    store.setCellValue({ type: 'E', method: TEXT, value: true });
    expect(await firstValueFrom(store.isModified$)).toBe(true);
    expect(await firstValueFrom(store.enablesText$)).toBe(false);
  });

  it('should not report turning texts on without a phone number for texts', async () => {
    setNotificationUser({ dm: [TEXT] });

    store.setMethodEnabled({ method: TEXT, enabled: true });
    expect(await firstValueFrom(store.enablesText$)).toBe(false);
  });

  it('should only send texts to a saved phone number and suggest the account phone number', async () => {
    setNotificationUser({});
    expect(await firstValueFrom(store.textPhoneNumber$)).toBeUndefined();
    expect(await firstValueFrom(store.canEnableText$)).toBe(false);
    expect(await firstValueFrom(store.authPhoneNumber$)).toBe('+15555550199');

    setNotificationUser({ t: '+15555550100' });
    expect(await firstValueFrom(store.textPhoneNumber$)).toBe('+15555550100');
    expect(await firstValueFrom(store.canEnableText$)).toBe(true);
  });

  it('should only show the text consent date while texts are on', async () => {
    const tcat = new Date('2026-10-01T00:00:00Z');

    setNotificationUser({ t: '+15555550100', tcat, c: { E: { st: true } } });
    expect(await firstValueFrom(store.textConsentAt$)).toBe(tcat);

    // blocking every text keeps texts on account-wide
    setNotificationUser({ t: '+15555550100', tcat, c: { E: { st: false } } });
    expect(await firstValueFrom(store.textConsentAt$)).toBe(tcat);

    setNotificationUser({ t: '+15555550100', tcat, c: { E: { st: true } }, dm: [TEXT] });
    expect(await firstValueFrom(store.textConsentAt$)).toBeUndefined();
  });

  describe('deliveryCheckTemplateTypes$', () => {
    it('should be every visible account-level row', async () => {
      expect([...(await firstValueFrom(store.deliveryCheckTemplateTypes$))].sort()).toEqual(['E', 'GBE_C']);
    });

    it('should honour the groups the view is scoped to', async () => {
      store.setConfig({ groups: ['guestbook'] });
      expect(await firstValueFrom(store.deliveryCheckTemplateTypes$)).toEqual(['GBE_C']);
    });

    it('should drop the template types hidden from the user settings', async () => {
      TestBed.resetTestingModule();
      store = configureStore([], { ...TYPE_INFO_RECORD, H: { type: 'H', name: 'Hidden', description: 'Hidden notification.', notificationModelIdentity: profileIdentity, hideFromUserSettings: true } });
      expect([...(await firstValueFrom(store.deliveryCheckTemplateTypes$))].sort()).toEqual(['E', 'GBE_C']);
    });

    it('should ignore a targeted notification box, since the check is account-wide', async () => {
      store.setConfig({ notificationBox: { modelKey: GUESTBOOK_KEY, modelName: 'guestbook' }, notificationBoxSettingsMode: 'perBox' });
      expect([...(await firstValueFrom(store.deliveryCheckTemplateTypes$))].sort()).toEqual(['E', 'GBE_C']);
    });
  });

  describe('without an SMS-ready template type', () => {
    beforeEach(() => {
      TestBed.resetTestingModule();
      store = configureStore([], { E: { ...EXAMPLE_TYPE_INFO, userConfigurableDeliveryMethods: undefined }, GBE_C: { ...GUESTBOOK_TYPE_INFO, userConfigurableDeliveryMethods: undefined } });
      setNotificationUser({});
    });

    it('should have no text column', async () => {
      expect(await firstValueFrom(store.columns$)).not.toContain(TEXT);
    });

    it('should have no text switch', async () => {
      expect(await firstValueFrom(store.switchableDeliveryMethods$)).not.toContain(TEXT);
    });

    it('should not show the phone number for texts', async () => {
      expect(await firstValueFrom(store.textPhoneNumberFormOpen$)).toBe(false);
    });

    it('should have no text opt-in template types', async () => {
      expect(await firstValueFrom(store.textOptInTemplateTypes$)).toEqual([]);
    });
  });

  describe('textOptInTemplateTypes$', () => {
    it('should be every account-level row that can be texted', async () => {
      TestBed.resetTestingModule();
      store = configureStore([], { ...TYPE_INFO_RECORD, EM: { type: 'EM', name: 'Email Only', description: 'Email only.', notificationModelIdentity: profileIdentity, group: EXAMPLE_TYPE_INFO.group, userConfigurableDeliveryMethods: [EMAIL] } });

      expect([...(await firstValueFrom(store.deliveryCheckTemplateTypes$))].sort()).toEqual(['E', 'EM', 'GBE_C']);
      expect([...(await firstValueFrom(store.textOptInTemplateTypes$))].sort()).toEqual(['E', 'GBE_C']);
    });

    it('should honour the groups the view is scoped to', async () => {
      store.setConfig({ groups: ['guestbook'] });
      expect(await firstValueFrom(store.textOptInTemplateTypes$)).toEqual(['GBE_C']);
    });

    it('should be empty while texts are hidden', async () => {
      store.setConfig({ hiddenDeliveryMethods: [TEXT] });
      expect(await firstValueFrom(store.textOptInTemplateTypes$)).toEqual([]);
    });

    it('should ignore a targeted notification box, since texts are opted in to account-wide', async () => {
      store.setConfig({ notificationBox: { modelKey: GUESTBOOK_KEY, modelName: 'guestbook' }, notificationBoxSettingsMode: 'perBox' });
      expect([...(await firstValueFrom(store.textOptInTemplateTypes$))].sort()).toEqual(['E', 'GBE_C']);
    });
  });

  describe('textPhoneNumberUpdateParams()', () => {
    const phoneNumber = '+15555550101';

    it('should turn texts on for each template type that can be texted on the first save', async () => {
      setNotificationUser({ dm: [TEXT] });

      const result = await firstValueFrom(store.textPhoneNumberUpdateParams(phoneNumber));
      expect(result.t).toBe(phoneNumber);
      expect(result.dm).toBeNull();
      expect(result.configs).toHaveLength(2);
      expect(result.configs).toContainEqual({ type: 'E', st: true });
      expect(result.configs).toContainEqual({ type: 'GBE_C', st: true });
    });

    it('should only turn texts on for the template types the view is scoped to', async () => {
      store.setConfig({ groups: ['guestbook'] });
      setNotificationUser({});

      expect(await firstValueFrom(store.textPhoneNumberUpdateParams(phoneNumber))).toEqual({ t: phoneNumber, configs: [{ type: 'GBE_C', st: true }] });
    });

    it('should only save the phone number for a user who already gets texts for a template type', async () => {
      setNotificationUser({ t: '+15555550100', c: { GBE_C: { st: true } } });
      expect(await firstValueFrom(store.textPhoneNumberUpdateParams(phoneNumber))).toEqual({ t: phoneNumber });
    });
  });

  describe('text phone number prefill', () => {
    const AUTH_PHONE_NUMBER: E164PhoneNumber = '+15555550199';
    const PREFILL_PHONE_NUMBER: E164PhoneNumber = '+15555550123';

    let startValues: Maybe<E164PhoneNumber>[];
    let startValueSub: Maybe<Subscription>;

    function collectStartValues() {
      startValues = [];
      startValueSub = store.textPhoneNumberFormStartValue$.subscribe((x) => startValues.push(x));
    }

    afterEach(() => {
      startValueSub?.unsubscribe();
      startValueSub = undefined;
    });

    it('should not fill anything in by default', async () => {
      setNotificationUser({});

      expect(await firstValueFrom(store.prefillTextPhoneNumber$)).toBe(false);
      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBeUndefined();
      expect(await firstValueFrom(store.textPhoneNumberFormStartValue$)).toBeUndefined();
      expect(await firstValueFrom(store.textPhoneNumberPrefillHint$)).toBeUndefined();
    });

    it('should fill in the account phone number while none is saved', async () => {
      store.setConfig({ prefillTextPhoneNumber: true });
      setNotificationUser({});

      expect(await firstValueFrom(store.prefillTextPhoneNumber$)).toBe(true);
      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe(AUTH_PHONE_NUMBER);
      expect(await firstValueFrom(store.textPhoneNumberFormStartValue$)).toBe(AUTH_PHONE_NUMBER);
      expect(await firstValueFrom(store.textPhoneNumberPrefillHint$)).toBe(DEFAULT_DBX_FIREBASE_NOTIFICATION_TEXT_PHONE_NUMBER_PREFILL_HINT);
    });

    it('should fill in the config prefill over the account phone number', async () => {
      store.setConfig({ prefillTextPhoneNumber: true, textPhoneNumberPrefill: PREFILL_PHONE_NUMBER });
      setNotificationUser({});

      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe(PREFILL_PHONE_NUMBER);
      expect(await firstValueFrom(store.textPhoneNumberFormStartValue$)).toBe(PREFILL_PHONE_NUMBER);
    });

    it('should follow an Observable prefill', async () => {
      const prefill$ = new BehaviorSubject<Maybe<E164PhoneNumber>>(PREFILL_PHONE_NUMBER);
      store.setConfig({ prefillTextPhoneNumber: true, textPhoneNumberPrefill: prefill$ });
      setNotificationUser({});

      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe(PREFILL_PHONE_NUMBER);

      prefill$.next('+15555550124');
      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe('+15555550124');
    });

    it('should fall back to the account phone number while the prefill is null or not an E.164 phone number', async () => {
      const prefill$ = new BehaviorSubject<Maybe<E164PhoneNumber>>(null);
      store.setConfig({ prefillTextPhoneNumber: true, textPhoneNumberPrefill: prefill$ });
      setNotificationUser({});

      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe(AUTH_PHONE_NUMBER);

      prefill$.next('5555550123' as string as E164PhoneNumber);
      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe(AUTH_PHONE_NUMBER);

      prefill$.next('+15555550123#123' as string as E164PhoneNumber);
      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe(AUTH_PHONE_NUMBER);

      prefill$.next(PREFILL_PHONE_NUMBER);
      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe(PREFILL_PHONE_NUMBER);
    });

    it('should wait for a prefill that has not emitted yet', () => {
      const prefill$ = new Subject<Maybe<E164PhoneNumber>>();
      store.setConfig({ prefillTextPhoneNumber: true, textPhoneNumberPrefill: prefill$ });
      setNotificationUser({});

      collectStartValues();
      expect(startValues).toEqual([]);

      prefill$.next(PREFILL_PHONE_NUMBER);
      expect(startValues).toEqual([PREFILL_PHONE_NUMBER]);
    });

    it('should not start with an empty value while prefilling', () => {
      authUser$.next({ uid: UID, phoneNumber: null });
      store.setConfig({ prefillTextPhoneNumber: true });
      setNotificationUser({});

      collectStartValues();
      expect(startValues).toEqual([]);

      store.setConfig({ prefillTextPhoneNumber: true, textPhoneNumberPrefill: PREFILL_PHONE_NUMBER });
      expect(startValues).toEqual([PREFILL_PHONE_NUMBER]);
    });

    it('should not fill anything in once a phone number for texts is saved', async () => {
      store.setConfig({ prefillTextPhoneNumber: true, textPhoneNumberPrefill: PREFILL_PHONE_NUMBER });
      setNotificationUser({ t: '+15555550100' });

      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBeUndefined();
      expect(await firstValueFrom(store.textPhoneNumberFormStartValue$)).toBe('+15555550100');
      expect(await firstValueFrom(store.textPhoneNumberPrefillHint$)).toBeUndefined();
    });

    it('should not change the start value when other settings are saved', () => {
      store.setConfig({ prefillTextPhoneNumber: true });
      setNotificationUser({});

      collectStartValues();
      expect(startValues).toEqual([AUTH_PHONE_NUMBER]);

      setNotificationUser({ dm: [TEXT] });
      setNotificationUser({ c: { GBE_C: { st: true } } });
      expect(startValues).toEqual([AUTH_PHONE_NUMBER]);

      // saving the filled-in number keeps the same start value
      setNotificationUser({ t: AUTH_PHONE_NUMBER });
      expect(startValues).toEqual([AUTH_PHONE_NUMBER]);

      setNotificationUser({ t: '+15555550111' });
      expect(startValues).toEqual([AUTH_PHONE_NUMBER, '+15555550111']);
    });

    it('should not change the start value when other settings are saved while not prefilling', () => {
      setNotificationUser({});

      collectStartValues();
      expect(startValues).toEqual([undefined]);

      setNotificationUser({ dm: [TEXT] });
      setNotificationUser({ c: { GBE_C: { st: true } } });
      expect(startValues).toEqual([undefined]);
    });

    it('should use the configured hint', async () => {
      store.setConfig({ prefillTextPhoneNumber: true, textPhoneNumberPrefillHint: 'From your profile.' });
      setNotificationUser({});

      expect(await firstValueFrom(store.textPhoneNumberPrefillHint$)).toBe('From your profile.');
    });

    it('should fill in the config authPhoneNumber over the signed-in user phone number', async () => {
      store.setConfig({ prefillTextPhoneNumber: true, authPhoneNumber: '+15555550177' });
      setNotificationUser({});

      expect(await firstValueFrom(store.authPhoneNumber$)).toBe('+15555550177');
      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBe('+15555550177');
    });

    it('should not fill in the account phone number for another user NotificationUser', async () => {
      authUser$.next({ uid: 'other', phoneNumber: '+15555550188' });
      store.setConfig({ prefillTextPhoneNumber: true });
      setNotificationUser({});

      expect(await firstValueFrom(store.textPhoneNumberPrefill$)).toBeUndefined();
      expect(await firstValueFrom(store.textPhoneNumberPrefillHint$)).toBeUndefined();
    });
  });

  describe('with texts hidden', () => {
    beforeEach(() => {
      store.setConfig({ hiddenDeliveryMethods: [TEXT] });
    });

    it('should not show a text column', async () => {
      setNotificationUser({});

      expect(await firstValueFrom(store.columns$)).not.toContain(TEXT);
      expect((await firstValueFrom(store.cellStates$))['E'][TEXT]).toBeUndefined();
    });

    it('should not show the text switch or the phone number for texts', async () => {
      setNotificationUser({});

      expect(await firstValueFrom(store.deliveryMethodSwitches$)).toEqual([]);
      expect(await firstValueFrom(store.textPhoneNumberFormOpen$)).toBe(false);
      expect(await firstValueFrom(store.hasDeliveryMethodSettings$)).toBe(false);
    });

    it('should still show the switches of the other delivery methods', async () => {
      store.setConfig({ hiddenDeliveryMethods: [TEXT], switchableDeliveryMethods: [EMAIL, TEXT] });
      setNotificationUser({});

      expect((await firstValueFrom(store.deliveryMethodSwitches$)).map((x) => x.method)).toEqual([EMAIL]);
      expect(await firstValueFrom(store.hasDeliveryMethodSettings$)).toBe(true);
    });
  });

  it('should not show a switch for a delivery method that is not a column', async () => {
    store.setConfig({ deliveryMethods: [EMAIL] });
    setNotificationUser({});

    expect(await firstValueFrom(store.deliveryMethodSwitches$)).toEqual([]);
    expect(await firstValueFrom(store.hasDeliveryMethodSettings$)).toBe(false);
  });

  describe('without a phone number for texts', () => {
    it('should show texts as off and disable the text column', async () => {
      setNotificationUser({});

      expect(await firstValueFrom(store.disabledDeliveryMethods$)).toEqual([TEXT]);
      expect(await firstValueFrom(store.deliveryMethodSwitches$)).toEqual([{ method: TEXT, enabled: false, modified: false, awaitingPhoneNumber: false, awaitingPushDevice: false, locked: false }]);

      const cellStates = await firstValueFrom(store.cellStates$);
      expect(cellStates['E'][TEXT]?.disabled).toBe(true);
      expect(cellStates['E'][EMAIL]?.disabled).toBe(false);
    });

    it('should open the phone number form instead of turning texts on', async () => {
      setNotificationUser({ dm: [TEXT] });
      expect(await firstValueFrom(store.textPhoneNumberFormOpen$)).toBe(false);

      store.setMethodEnabled({ method: TEXT, enabled: true });
      expect(await firstValueFrom(store.isModified$)).toBe(false);
      expect(await firstValueFrom(store.textPhoneNumberFormOpen$)).toBe(true);
      expect((await firstValueFrom(store.deliveryMethodSwitches$))[0]).toEqual({ method: TEXT, enabled: true, modified: false, awaitingPhoneNumber: true, awaitingPushDevice: false, locked: false });

      store.setMethodEnabled({ method: TEXT, enabled: false });
      expect(await firstValueFrom(store.isModified$)).toBe(false);
      expect(await firstValueFrom(store.textPhoneNumberFormOpen$)).toBe(false);
    });

    it('should always show the phone number form when texts have no switch', async () => {
      store.setConfig({ switchableDeliveryMethods: [] });
      setNotificationUser({});

      expect(await firstValueFrom(store.textPhoneNumberFormOpen$)).toBe(true);
    });

    it('should turn texts on once the phone number is saved', async () => {
      setNotificationUser({ dm: [TEXT, EMAIL] });
      store.setMethodEnabled({ method: TEXT, enabled: true });

      setNotificationUser({ t: '+15555550100', dm: [EMAIL] });
      expect(await firstValueFrom(store.canEnableText$)).toBe(true);
      expect(await firstValueFrom(store.isModified$)).toBe(false);

      const [textSwitch] = await firstValueFrom(store.deliveryMethodSwitches$);
      expect(textSwitch).toEqual({ method: TEXT, enabled: true, modified: false, awaitingPhoneNumber: false, awaitingPushDevice: false, locked: false });

      // the text switch edit is dropped with the snapshot, so turning texts off elsewhere shows
      setNotificationUser({ t: '+15555550100', dm: [TEXT, EMAIL] });
      expect((await firstValueFrom(store.deliveryMethodSwitches$))[0].enabled).toBe(false);
    });

    it('should keep waiting for a phone number across snapshots', async () => {
      setNotificationUser({});
      store.setMethodEnabled({ method: TEXT, enabled: true });

      setNotificationUser({ c: { E: { se: false } } });
      expect(await firstValueFrom(store.awaitingTextPhoneNumber$)).toBe(true);
      expect(await firstValueFrom(store.textPhoneNumberFormOpen$)).toBe(true);
    });

    it('should not save turning texts on once the phone number is gone', async () => {
      setNotificationUser({ dm: [TEXT], t: '+15555550100' });

      store.setMethodEnabled({ method: TEXT, enabled: true });
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { dm: null } });

      setNotificationUser({ dm: [TEXT] });
      expect(await firstValueFrom(store.updateParams$)).toBeUndefined();
    });

    it('should still turn other methods off', async () => {
      setNotificationUser({});

      store.setMethodEnabled({ method: EMAIL, enabled: false });
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { dm: [EMAIL] } });
    });
  });

  describe('with a stopped phone number for texts', () => {
    const STOPPED_PHONE = '+15555550100';

    function setStoppedNotificationUser(gc: TestGc) {
      const notificationUser = { ...makeNotificationUser({ t: STOPPED_PHONE, ...gc }), tso: [STOPPED_PHONE] };
      dataLoadingState$.next(successResult(notificationUser));
      return notificationUser;
    }

    it('should lock texts off', async () => {
      setStoppedNotificationUser({ tcat: new Date() });

      expect(await firstValueFrom(store.textPhoneNumberStopped$)).toBe(true);
      expect(await firstValueFrom(store.disabledDeliveryMethods$)).toEqual([TEXT]);
      expect(await firstValueFrom(store.deliveryMethodSwitches$)).toEqual([{ method: TEXT, enabled: false, modified: false, awaitingPhoneNumber: false, awaitingPushDevice: false, locked: true }]);
      expect(await firstValueFrom(store.textConsentAt$)).toBeUndefined();
    });

    it('should keep the phone number form open so a different number can be saved', async () => {
      setStoppedNotificationUser({});
      expect(await firstValueFrom(store.textPhoneNumberFormOpen$)).toBe(true);
    });

    it('should ignore text switch edits', async () => {
      setStoppedNotificationUser({ dm: [TEXT] });

      store.setMethodEnabled({ method: TEXT, enabled: true });
      expect(await firstValueFrom(store.updateParams$)).toBeUndefined();
      expect((await firstValueFrom(store.deliveryMethodSwitches$))[0].enabled).toBe(false);
    });

    it('should not save texts as off', async () => {
      setStoppedNotificationUser({});

      store.setMethodEnabled({ method: EMAIL, enabled: false });
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { dm: [EMAIL] } });
    });

    it('should unlock texts once a different number is saved', async () => {
      setStoppedNotificationUser({});
      expect(await firstValueFrom(store.textPhoneNumberStopped$)).toBe(true);

      dataLoadingState$.next(successResult({ ...makeNotificationUser({ t: '+15555550101' }), tso: [STOPPED_PHONE] }));
      expect(await firstValueFrom(store.textPhoneNumberStopped$)).toBe(false);
      expect((await firstValueFrom(store.deliveryMethodSwitches$))[0]).toEqual({ method: TEXT, enabled: true, modified: false, awaitingPhoneNumber: false, awaitingPushDevice: false, locked: false });
    });
  });
  describe('with a notificationBox in global mode', () => {
    const notificationBox: DbxFirebaseNotificationUserSettingsNotificationBoxConfig = { modelKey: GUESTBOOK_KEY, modelName: 'guestbook' };

    beforeEach(() => {
      store.setConfig({ notificationBox });
    });

    it('should default to global mode', async () => {
      expect(await firstValueFrom(store.notificationBoxSettingsMode$)).toBe('global');
    });

    it('should be ready but not show the box switch when the user has no config for the box', async () => {
      setNotificationUser({}, [makeBoxConfig(OTHER_GUESTBOOK_BOX_ID)]);
      expect(await firstValueFrom(store.pageState$)).toBe('ready');
      expect(await firstValueFrom(store.isNotBoxRecipient$)).toBe(true);
      expect(await firstValueFrom(store.boxSwitch$)).toBeUndefined();
    });

    it('should not show the box switch when the user removed themselves from the box', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID, { rm: true })]);
      expect(await firstValueFrom(store.isNotBoxRecipient$)).toBe(true);
      expect(await firstValueFrom(store.boxSwitch$)).toBeUndefined();
    });

    it('should be missing when the NotificationUser does not exist', async () => {
      dataLoadingState$.next({ loading: false, error: { code: 'NOT_FOUND', message: 'Does not exist.' } });
      expect(await firstValueFrom(store.pageState$)).toBe('missing');
    });

    it("should only show the box model's template types", async () => {
      const items = await firstValueFrom(store.items$);
      expect(items.map((x) => x.type)).toEqual(['GBE_C']);
    });

    it("should edit gc for the box model's rows, without overrides", async () => {
      setNotificationUser({ c: { GBE_C: { se: false } } }, [makeBoxConfig(GUESTBOOK_BOX_ID, { c: { GBE_C: { st: true } } })]);

      expect(await firstValueFrom(store.activeNotificationBoxTarget$)).toBeUndefined();

      const row = (await firstValueFrom(store.cellStates$))['GBE_C'];
      expect(row[EMAIL]?.value).toBe(false);
      expect(row[EMAIL]?.override).toBeUndefined();
      expect(row[TEXT]?.value).toBeNull();

      store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { configs: [{ type: 'GBE_C', st: true }] } });
      expect(await firstValueFrom(store.hint$)).toContain('These settings apply to all guestbooks.');
    });

    describe('box switch', () => {
      it('should be on for a recipient of the box', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);
        expect(await firstValueFrom(store.isNotBoxRecipient$)).toBe(false);
        expect(await firstValueFrom(store.boxSwitch$)).toEqual({ enabled: true, modified: false, locked: false });
      });

      it('should opt out of the box, then drop the change once it is saved', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

        store.setNotificationBoxEnabled(false);
        expect(await firstValueFrom(store.boxSwitch$)).toEqual({ enabled: false, modified: true, locked: false });
        expect(await firstValueFrom(store.updateParams$)).toEqual({ bc: [{ nb: GUESTBOOK_BOX_ID, f: NotificationBoxRecipientFlag.OPT_OUT }], resync: true });

        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID, { f: NotificationBoxRecipientFlag.OPT_OUT })]);
        expect(await firstValueFrom(store.select((state) => state.boxEnabledEdit))).toBeUndefined();
        expect(await firstValueFrom(store.boxSwitch$)).toEqual({ enabled: false, modified: false, locked: false });
        expect(await firstValueFrom(store.updateParams$)).toBeUndefined();
      });

      it('should opt back in to an opted-out box', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID, { f: NotificationBoxRecipientFlag.OPT_OUT })]);

        store.setNotificationBoxEnabled(true);
        expect(await firstValueFrom(store.updateParams$)).toEqual({ bc: [{ nb: GUESTBOOK_BOX_ID, f: NotificationBoxRecipientFlag.ENABLED }], resync: true });
      });

      it('should not be a change when switched back to its saved state', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

        store.setNotificationBoxEnabled(false);
        store.setNotificationBoxEnabled(true);
        expect(await firstValueFrom(store.isModified$)).toBe(false);
      });

      it('should be locked and off when the user is excluded from the box', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID, { x: true })]);

        expect(await firstValueFrom(store.boxSwitch$)).toEqual({ enabled: false, modified: false, locked: true });

        store.setNotificationBoxEnabled(true);
        expect(await firstValueFrom(store.updateParams$)).toBeUndefined();
      });

      it('should be locked and off when the box disabled the user', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID, { f: NotificationBoxRecipientFlag.DISABLED })]);
        expect(await firstValueFrom(store.boxSwitch$)).toEqual({ enabled: false, modified: false, locked: true });
      });

      it('should send the box switch with the gc cell changes', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

        store.setNotificationBoxEnabled(false);
        store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
        expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { configs: [{ type: 'GBE_C', st: true }] }, bc: [{ nb: GUESTBOOK_BOX_ID, f: NotificationBoxRecipientFlag.OPT_OUT }], resync: true });
      });

      it('should discard the box switch change on reset', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

        store.setNotificationBoxEnabled(false);
        store.reset();
        expect(await firstValueFrom(store.isModified$)).toBe(false);
      });

      it('should clear the box switch change when the box changes', async () => {
        setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID), makeBoxConfig(OTHER_GUESTBOOK_BOX_ID)]);

        store.setNotificationBoxEnabled(false);
        store.setConfig({ notificationBox: { modelKey: OTHER_GUESTBOOK_KEY } });
        expect(await firstValueFrom(store.select((state) => state.boxEnabledEdit))).toBeUndefined();
        expect(await firstValueFrom(store.boxSwitch$)).toEqual({ enabled: true, modified: false, locked: false });
      });
    });
  });

  it('should not show the forced hint when no type has a forced delivery method', async () => {
    expect(await firstValueFrom(store.forcedHint$)).toBeUndefined();
  });

  describe('with a forced delivery method', () => {
    const forcedTypeInfoRecord = { E: EXAMPLE_TYPE_INFO, GBE_C: { ...GUESTBOOK_TYPE_INFO, forcedDeliveryMethods: [EMAIL] } };

    beforeEach(() => {
      TestBed.resetTestingModule();
      store = configureStore([], forcedTypeInfoRecord);
    });

    it('should show the forced hint', async () => {
      expect(await firstValueFrom(store.forcedHint$)).toBe(DEFAULT_DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_HINT);
    });

    it('should show the forced cell as always on', async () => {
      setNotificationUser({ c: { GBE_C: { se: false, sd: false } } });
      const cellStates = await firstValueFrom(store.cellStates$);
      expect(cellStates['GBE_C'][EMAIL]).toMatchObject({ forced: true, available: false, value: null, defaultValue: true });
    });

    it('should drop an edit to a forced cell from the update params', async () => {
      setNotificationUser({});

      store.setCellValue({ type: 'GBE_C', method: EMAIL, value: false });
      expect(await firstValueFrom(store.updateParams$)).toBeUndefined();
      expect(await firstValueFrom(store.isModified$)).toBe(false);
    });

    it('should not override a forced cell in perBox mode', async () => {
      store.setConfig({ notificationBox: { modelKey: GUESTBOOK_KEY, modelName: 'guestbook' }, notificationBoxSettingsMode: 'perBox' });
      setNotificationUser({ c: { GBE_C: { se: false } } }, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

      const cellStates = await firstValueFrom(store.cellStates$);
      expect(cellStates['GBE_C'][EMAIL]?.forced).toBe(true);
      expect(cellStates['GBE_C'][EMAIL]?.override).toBeUndefined();
    });
  });

  describe('with a notificationBox in perBox mode', () => {
    const notificationBox: DbxFirebaseNotificationUserSettingsNotificationBoxConfig = { modelKey: GUESTBOOK_KEY, modelName: 'guestbook' };

    beforeEach(() => {
      store.setConfig({ notificationBox, notificationBoxSettingsMode: 'perBox' });
    });

    it('should be notRecipient when the user has no config for the box', async () => {
      setNotificationUser({}, [makeBoxConfig(OTHER_GUESTBOOK_BOX_ID)]);
      expect(await firstValueFrom(store.pageState$)).toBe('notRecipient');
    });

    it('should be notRecipient when the user removed themselves from the box', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID, { rm: true })]);
      expect(await firstValueFrom(store.pageState$)).toBe('notRecipient');
    });

    it('should be notRecipient when the NotificationUser does not exist', async () => {
      dataLoadingState$.next({ loading: false, error: { code: 'NOT_FOUND', message: 'Does not exist.' } });
      expect(await firstValueFrom(store.pageState$)).toBe('notRecipient');
    });

    it('should be ready for a recipient of the box, with the box switch on', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);
      expect(await firstValueFrom(store.pageState$)).toBe('ready');
      expect(await firstValueFrom(store.boxSwitch$)).toEqual({ enabled: true, modified: false, locked: false });
    });

    it('should show an opted-out box config with the box switch off', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID, { f: NotificationBoxRecipientFlag.OPT_OUT })]);
      expect(await firstValueFrom(store.boxSwitch$)).toEqual({ enabled: false, modified: false, locked: false });
    });

    it("should only show the box model's template types", async () => {
      const items = await firstValueFrom(store.items$);
      expect(items.map((x) => x.type)).toEqual(['GBE_C']);
    });

    it('should show the cells gc sets as overridden', async () => {
      setNotificationUser({ c: { GBE_C: { se: false } } }, [makeBoxConfig(GUESTBOOK_BOX_ID, { c: { GBE_C: { st: true } } })]);

      const row = (await firstValueFrom(store.cellStates$))['GBE_C'];
      expect(row[EMAIL]?.override?.value).toBe(false);
      expect(row[EMAIL]?.override?.description).toBe('Your setting for all guestbooks takes priority over this.');
      expect(row[TEXT]?.override).toBeUndefined();
      expect(row[TEXT]?.value).toBe(true);
    });

    it('should build a box update from the pending cell changes and send the switch changes as gc', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

      store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
      expect(await firstValueFrom(store.updateParams$)).toEqual({ bc: [{ nb: GUESTBOOK_BOX_ID, configs: [{ type: 'GBE_C', st: true }] }], resync: true });

      store.setMethodEnabled({ method: EMAIL, enabled: false });
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { dm: [EMAIL] }, bc: [{ nb: GUESTBOOK_BOX_ID, configs: [{ type: 'GBE_C', st: true }] }], resync: true });
    });

    it('should send the box switch in the same box update as the cell changes', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

      store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
      store.setNotificationBoxEnabled(false);
      expect(await firstValueFrom(store.updateParams$)).toEqual({ bc: [{ nb: GUESTBOOK_BOX_ID, configs: [{ type: 'GBE_C', st: true }], f: NotificationBoxRecipientFlag.OPT_OUT }], resync: true });
    });

    it('should drop the pending cell changes once the box config has them', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

      store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
      expect(await firstValueFrom(store.isModified$)).toBe(true);

      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID, { c: { GBE_C: { st: true } } })]);
      expect(await firstValueFrom(store.select((state) => state.cellEdits))).toEqual({});
      expect(await firstValueFrom(store.isModified$)).toBe(false);
    });

    it('should clear the pending cell changes when the box changes', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID), makeBoxConfig(OTHER_GUESTBOOK_BOX_ID)]);

      store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
      store.setMethodEnabled({ method: EMAIL, enabled: false });

      store.setConfig({ notificationBox: { modelKey: OTHER_GUESTBOOK_KEY }, notificationBoxSettingsMode: 'perBox' });
      expect(await firstValueFrom(store.select((state) => state.cellEdits))).toEqual({});
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { dm: [EMAIL] } });
    });
  });

  describe('with a DbxFirebaseNotificationBoxContext', () => {
    let notificationBox$: BehaviorSubject<DbxFirebaseNotificationUserSettingsNotificationBoxConfig>;
    let enabled$: BehaviorSubject<boolean>;
    let setLocked: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      TestBed.resetTestingModule();

      notificationBox$ = new BehaviorSubject<DbxFirebaseNotificationUserSettingsNotificationBoxConfig>({ modelKey: GUESTBOOK_KEY, modelName: 'guestbook' });
      enabled$ = new BehaviorSubject<boolean>(true);
      setLocked = vi.fn();

      const context: DbxFirebaseNotificationBoxContext = { notificationBox$, enabled$, setLocked };
      const appConfig: Partial<DbxFirebaseNotificationUserSettingsConfig> = { notificationBoxSettingsMode: 'perBox' };
      store = configureStore([
        { provide: DbxFirebaseNotificationBoxContext, useValue: context },
        { provide: DbxFirebaseNotificationUserSettingsConfig, useValue: appConfig }
      ]);
    });

    it('should use the context box over the config box', async () => {
      store.setConfig({ notificationBox: { modelKey: OTHER_GUESTBOOK_KEY } });
      expect((await firstValueFrom(store.activeNotificationBoxTarget$))?.notificationBoxId).toBe(GUESTBOOK_BOX_ID);
    });

    it('should mention the toggle in the override description', async () => {
      const texts = await firstValueFrom(store.texts$);
      expect(texts.overrideDescription).toBe('Your setting for all guestbooks takes priority over this. Switch to All guestbooks to change it.');
    });

    it('should edit gc for the box model rows while the context is off', async () => {
      setNotificationUser({ c: { GBE_C: { se: false } } }, [makeBoxConfig(GUESTBOOK_BOX_ID)]);
      enabled$.next(false);

      expect((await firstValueFrom(store.items$)).map((x) => x.type)).toEqual(['GBE_C']);

      const row = (await firstValueFrom(store.cellStates$))['GBE_C'];
      expect(row[EMAIL]?.override).toBeUndefined();
      expect(row[EMAIL]?.value).toBe(false);

      store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { configs: [{ type: 'GBE_C', st: true }] } });
      expect(await firstValueFrom(store.hint$)).toContain('apply to all guestbooks');
    });

    it('should only be notRecipient while the context is on', async () => {
      setNotificationUser({}, []);
      expect(await firstValueFrom(store.pageState$)).toBe('notRecipient');

      enabled$.next(false);
      expect(await firstValueFrom(store.pageState$)).toBe('ready');
    });

    it('should clear the cell changes but keep the switch changes when the context switches', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

      store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
      store.setMethodEnabled({ method: EMAIL, enabled: false });

      enabled$.next(false);
      expect(await firstValueFrom(store.select((state) => state.cellEdits))).toEqual({});
      expect(await firstValueFrom(store.updateParams$)).toEqual({ gc: { dm: [EMAIL] } });
    });

    it('should ignore the context in global mode', async () => {
      store.setConfig({ notificationBoxSettingsMode: 'global' });
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

      expect(await firstValueFrom(store.activeNotificationBoxTarget$)).toBeUndefined();
      expect((await firstValueFrom(store.notificationBoxTarget$))?.notificationBoxId).toBe(GUESTBOOK_BOX_ID);
    });

    it('should lock the context while there are pending cell changes', async () => {
      setNotificationUser({}, [makeBoxConfig(GUESTBOOK_BOX_ID)]);

      store.setCellValue({ type: 'GBE_C', method: TEXT, value: true });
      await firstValueFrom(store.updateParams$);
      expect(setLocked).toHaveBeenLastCalledWith(true);

      store.reset();
      await firstValueFrom(store.updateParams$);
      expect(setLocked).toHaveBeenLastCalledWith(false);
    });
  });

  describe('push', () => {
    it('should have no push column or switch without the push service', async () => {
      TestBed.resetTestingModule();
      store = configureStore([], PUSH_TYPE_INFO_RECORD);
      setNotificationUser({});

      expect(store.pushAvailable).toBe(false);
      expect(await firstValueFrom(store.columns$)).not.toContain(PUSH);
      expect((await firstValueFrom(store.deliveryMethodSwitches$)).map((x) => x.method)).not.toContain(PUSH);
    });

    describe('with the push service', () => {
      beforeEach(() => {
        TestBed.resetTestingModule();
        store = configureStore([{ provide: DbxFirebasePushDeviceService, useValue: {} }], PUSH_TYPE_INFO_RECORD);
      });

      it('should show a push column and switch', async () => {
        setNotificationUser({}, [], { pd: [PUSH_DEVICE] as never, pdc: 1 });

        expect(store.pushAvailable).toBe(true);
        expect(await firstValueFrom(store.columns$)).toContain(PUSH);
        expect((await firstValueFrom(store.deliveryMethodSwitches$)).map((x) => x.method)).toContain(PUSH);
      });

      it('should let an explicit deliveryMethods config win', async () => {
        store.setConfig({ deliveryMethods: [EMAIL] });
        setNotificationUser({});

        expect(await firstValueFrom(store.columns$)).not.toContain(PUSH);
      });

      it('should ignore push switch edits and wait for a device while no device is registered', async () => {
        setNotificationUser({ dm: [PUSH] });

        expect(await firstValueFrom(store.canEnablePush$)).toBe(false);
        store.setMethodEnabled({ method: PUSH, enabled: true });

        expect(await firstValueFrom(store.isModified$)).toBe(false);
        expect(await firstValueFrom(store.awaitingPushDevice$)).toBe(true);
        expect((await firstValueFrom(store.deliveryMethodSwitches$)).find((x) => x.method === PUSH)?.awaitingPushDevice).toBe(true);
      });

      it('should turn push off and on account-wide while a device is registered', async () => {
        setNotificationUser({}, [], { pd: [PUSH_DEVICE] as never, pdc: 1 });

        expect(await firstValueFrom(store.canEnablePush$)).toBe(true);
        store.setMethodEnabled({ method: PUSH, enabled: false });
        expect((await firstValueFrom(store.updateParams$))?.gc?.dm).toContain(PUSH);

        setNotificationUser({ dm: [PUSH] }, [], { pd: [PUSH_DEVICE] as never, pdc: 1 });
        store.setMethodEnabled({ method: PUSH, enabled: true });
        expect((await firstValueFrom(store.updateParams$))?.gc?.dm ?? []).not.toContain(PUSH);
      });

      it('should open the push panel only while the push switch is on', async () => {
        setNotificationUser({});
        expect(await firstValueFrom(store.pushPanelOpen$)).toBe(false);

        store.setMethodEnabled({ method: PUSH, enabled: true });
        expect(await firstValueFrom(store.pushPanelOpen$)).toBe(true);

        store.setMethodEnabled({ method: PUSH, enabled: false });
        expect(await firstValueFrom(store.pushPanelOpen$)).toBe(false);
      });

      it('should show the push panel while push is on with a registered device, and hide it when the switch is turned off', async () => {
        setNotificationUser({}, [], { pd: [PUSH_DEVICE] as never, pdc: 1 });
        expect(await firstValueFrom(store.pushPanelOpen$)).toBe(true);

        store.setMethodEnabled({ method: PUSH, enabled: false });
        expect(await firstValueFrom(store.pushPanelOpen$)).toBe(false);
      });

      it('should always show the push panel when push has no switch', async () => {
        store.setConfig({ switchableDeliveryMethods: [] });
        setNotificationUser({});

        expect(await firstValueFrom(store.pushPanelOpen$)).toBe(true);
      });

      it('should opt the push panel in to the account-level rows that can push', async () => {
        setNotificationUser({});

        expect(await firstValueFrom(store.pushOptInTemplateTypes$)).toEqual(['P']);
        expect(await firstValueFrom(store.pushPanelOptInTemplateTypes$)).toEqual(['P']);
      });
    });
  });
});

describe('dbxFirebaseNotificationUserPushOptInTemplateTypes()', () => {
  it('should return the types whose push setting is left at its default', () => {
    expect(dbxFirebaseNotificationUserPushOptInTemplateTypes({ gc: { c: { A: { sp: false } } } as never, pushOptInTemplateTypes: ['A', 'B'] })).toEqual(['B']);
  });

  it('should return none when a type already sends push explicitly', () => {
    expect(dbxFirebaseNotificationUserPushOptInTemplateTypes({ gc: { c: { A: { sp: true } } } as never, pushOptInTemplateTypes: ['A', 'B'] })).toEqual([]);
  });

  it('should return every type without a saved config', () => {
    expect(dbxFirebaseNotificationUserPushOptInTemplateTypes({ gc: undefined, pushOptInTemplateTypes: ['A', 'B'] })).toEqual(['A', 'B']);
  });
});
