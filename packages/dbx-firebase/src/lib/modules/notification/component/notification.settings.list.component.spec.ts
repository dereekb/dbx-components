import { Component, computed, Injectable, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { MatTooltip } from '@angular/material/tooltip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DbxListTitleGroupDirective, DbxRouterWebProviderConfig, dbxTristateRotatingButtonConfig } from '@dereekb/dbx-web';
import { firestoreModelIdentity, NotificationDeliveryMethod, type NotificationTemplateType, type NotificationTemplateTypeInfo, type NotificationUserDefaultNotificationBoxRecipientConfig, type NotificationUserNotificationBoxRecipientConfig } from '@dereekb/firebase';
import { successResult } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { type DbxFirebaseNotificationSettingsCellEdits, dbxFirebaseNotificationSettingsCellStates, dbxFirebaseNotificationSettingsListItemValues } from '../service/notification.settings';
import { type DbxFirebaseNotificationSettingsCellMode, DbxFirebaseNotificationSettingsListDelegate, dbxFirebaseNotificationSettingsListGroupDelegate, type DbxFirebaseNotificationSettingsListLayout } from './notification.settings.list';
import { DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_OFF_STYLE, DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_ON_STYLE, dbxFirebaseNotificationSettingsCellRotatingButtonConfig, DbxFirebaseNotificationSettingsListComponent } from './notification.settings.list.component';
import { DbxFirebaseNotificationSettingsListGroupHeaderComponent } from './notification.settings.list.group.component';

const { EMAIL, TEXT, NOTIFICATION_SUMMARY } = NotificationDeliveryMethod;
const COLUMNS = [EMAIL, TEXT, NOTIFICATION_SUMMARY];

const profileIdentity = firestoreModelIdentity('profile', 'p');
const guestbookIdentity = firestoreModelIdentity('guestbook', 'gb');

const TYPE_INFOS: NotificationTemplateTypeInfo[] = [
  { type: 'E', name: 'Example', description: 'Example notification.', notificationModelIdentity: profileIdentity, group: { key: 'profile', name: 'Your Profile', sortOrder: 0 }, userConfigurableDeliveryMethods: COLUMNS },
  { type: 'CAL_INV', name: 'Calendar Invite', description: 'Calendar invite.', notificationModelIdentity: profileIdentity, group: { key: 'profile', name: 'Your Profile', sortOrder: 0 }, userConfigurableDeliveryMethods: [EMAIL] },
  { type: 'FRC', name: 'Forced Notice', description: 'Always emailed.', notificationModelIdentity: profileIdentity, group: { key: 'profile', name: 'Your Profile', sortOrder: 0 }, userConfigurableDeliveryMethods: [TEXT, NOTIFICATION_SUMMARY], forcedDeliveryMethods: [EMAIL] },
  { type: 'GBE_C', name: 'Guestbook Entry Created', description: 'Created.', notificationModelIdentity: guestbookIdentity, group: { key: 'guestbook', name: 'Guestbooks', sortOrder: 1 } }
];

const ITEMS = dbxFirebaseNotificationSettingsListItemValues({ typeInfos: TYPE_INFOS, deliveryMethods: COLUMNS });

/**
 * Fake delegate that keeps its pending edits in a signal, like the settings store does.
 */
@Injectable()
class TestNotificationSettingsListDelegate extends DbxFirebaseNotificationSettingsListDelegate {
  readonly edits = signal<DbxFirebaseNotificationSettingsCellEdits>({});
  readonly disabledDeliveryMethods = signal<NotificationDeliveryMethod[]>([]);
  readonly gc = signal<Maybe<Partial<Pick<NotificationUserDefaultNotificationBoxRecipientConfig, 'c' | 'dm'>>>>(undefined);
  readonly boxConfig = signal<Maybe<Partial<Pick<NotificationUserNotificationBoxRecipientConfig, 'c'>>>>(undefined);

  readonly columnsSignal = signal(COLUMNS);
  readonly disabledSignal = signal(false);
  readonly layoutSignal = signal<DbxFirebaseNotificationSettingsListLayout>('grid');
  readonly cellModeSignal = signal<DbxFirebaseNotificationSettingsCellMode>('tristate');
  readonly cellStatesSignal = computed(() => dbxFirebaseNotificationSettingsCellStates({ items: ITEMS, deliveryMethods: COLUMNS, gc: this.gc(), boxConfig: this.boxConfig(), edits: this.edits(), disabledDeliveryMethods: this.disabledDeliveryMethods() }));

  setCellValue(type: NotificationTemplateType, method: NotificationDeliveryMethod, value: Maybe<boolean>): void {
    const edits = this.edits();
    this.edits.set({ ...edits, [type]: { ...edits[type], [method]: value ?? null } });
  }
}

@Component({
  template: `
    <dbx-firebase-notification-settings-list [state]="state" [dbxListTitleGroup]="groupDelegate"></dbx-firebase-notification-settings-list>
  `,
  imports: [DbxFirebaseNotificationSettingsListComponent, DbxListTitleGroupDirective],
  providers: [{ provide: DbxFirebaseNotificationSettingsListDelegate, useClass: TestNotificationSettingsListDelegate }]
})
class TestDbxFirebaseNotificationSettingsListComponent {
  readonly state = successResult(ITEMS);
  readonly groupDelegate = dbxFirebaseNotificationSettingsListGroupDelegate(DbxFirebaseNotificationSettingsListGroupHeaderComponent);
}

describe('dbxFirebaseNotificationSettingsCellRotatingButtonConfig()', () => {
  const label = 'Example Email';

  it('should equal the tristate config in the grid layout with the tristate cell mode', () => {
    const config = dbxFirebaseNotificationSettingsCellRotatingButtonConfig({ label, method: EMAIL, defaultValue: true, layout: 'grid', cellMode: 'tristate' });
    expect(config).toEqual(dbxTristateRotatingButtonConfig({ label, defaultValue: true }));
  });

  it('should only have the on and off states in the onOff cell mode', () => {
    const config = dbxFirebaseNotificationSettingsCellRotatingButtonConfig({ label, method: EMAIL, defaultValue: true, layout: 'grid', cellMode: 'onOff' });

    expect(config.states.map((x) => x.value)).toEqual([true, false]);
    expect(config.defaultState).toBeUndefined();
    expect(config.skipDefaultEquivalentOnFirstClick).toBe(false);
    expect(config.label).toBe(label);
  });

  it('should show only the method icon on each state in the chips layout with the tristate cell mode', () => {
    const config = dbxFirebaseNotificationSettingsCellRotatingButtonConfig({ label, method: EMAIL, defaultValue: true, layout: 'chips', cellMode: 'tristate' });

    expect(config.states.map((x) => x.value)).toEqual([null, true, false]);
    expect(config.states.map((x) => x.display)).toEqual([{ icon: 'mail' }, { icon: 'mail' }, { icon: 'mail' }]);
    expect(config.states.map((x) => x.style)).toEqual([DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_OFF_STYLE, DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_ON_STYLE, DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_OFF_STYLE]);
    expect(config.states.map((x) => x.label)).toEqual(['Default (On)', 'On', 'Off']);
    expect(config.defaultState).toEqual({ value: null, equivalentValue: true });
  });

  it('should show only the method icon on the on and off states in the chips layout with the onOff cell mode', () => {
    const config = dbxFirebaseNotificationSettingsCellRotatingButtonConfig({ label, method: EMAIL, defaultValue: false, layout: 'chips', cellMode: 'onOff' });

    expect(config.states.map((x) => x.display)).toEqual([{ icon: 'mail' }, { icon: 'mail' }]);
    expect(config.states.map((x) => x.style)).toEqual([DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_ON_STYLE, DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_OFF_STYLE]);
    expect(config.defaultState).toBeUndefined();
  });
});

describe('DbxFirebaseNotificationSettingsListComponent', () => {
  let fixture: ComponentFixture<TestDbxFirebaseNotificationSettingsListComponent>;
  let delegate: TestNotificationSettingsListDelegate;

  async function detectChanges(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function rows() {
    return fixture.debugElement.queryAll(By.css('dbx-firebase-notification-settings-list-view-item'));
  }

  function rowFor(name: string) {
    return rows().find((x) => (x.nativeElement as HTMLElement).textContent?.includes(name));
  }

  function cellButtons(name: string): HTMLButtonElement[] {
    return (rowFor(name)?.queryAll(By.css('button')) ?? []).map((x) => x.nativeElement as HTMLButtonElement);
  }

  /**
   * The method and state a chip shows, such as "Email On".
   */
  function chipText(element: Maybe<Element>): string {
    const method = element?.querySelector('.dbx-firebase-notification-settings-chip-method')?.textContent?.trim();
    const state = element?.querySelector('.dbx-firebase-notification-settings-chip-state')?.textContent?.trim();
    return `${method} ${state}`;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: LiveAnnouncer, useValue: { announce: () => Promise.resolve() } },
        { provide: DbxRouterWebProviderConfig, useValue: { anchorSegueRefComponent: {} } }
      ]
    });

    fixture = TestBed.createComponent(TestDbxFirebaseNotificationSettingsListComponent);
    delegate = fixture.debugElement.injector.get(DbxFirebaseNotificationSettingsListDelegate) as TestNotificationSettingsListDelegate;

    await detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should render a group header per group in sort order', () => {
    const headers = fixture.debugElement.queryAll(By.css('dbx-firebase-notification-settings-list-group-header')).map((x) => (x.nativeElement as HTMLElement).textContent ?? '');

    expect(headers.length).toBe(2);
    expect(headers[0]).toContain('Your Profile');
    expect(headers[1]).toContain('Guestbooks');
  });

  it('should label each column in the group header', () => {
    const header = fixture.debugElement.query(By.css('dbx-firebase-notification-settings-list-group-header'));
    expect(header.queryAll(By.css('.dbx-firebase-notification-settings-column-header')).length).toBe(COLUMNS.length);
  });

  it('should draw the groups as cards', () => {
    const groups = fixture.debugElement.queryAll(By.css('.dbx-list-view-group')).map((x) => x.nativeElement as HTMLElement);

    expect(groups.length).toBe(2);
    expect(groups.every((x) => x.classList.contains('dbx-list-view-group-card'))).toBe(true);
  });

  it('should render one row per template type', () => {
    expect(rows().length).toBe(ITEMS.length);
  });

  it('should render a button per available cell and a placeholder per unavailable cell', () => {
    expect(cellButtons('Example').length).toBe(3);
    expect(cellButtons('Calendar Invite').length).toBe(1);
    expect(rowFor('Calendar Invite')?.queryAll(By.css('.dbx-firebase-notification-settings-cell-unavailable')).length).toBe(2);
  });

  it('should label a cell with its default state', () => {
    const [email, text] = cellButtons('Example');

    expect(email.getAttribute('aria-label')).toBe('Example Email: Default (On)');
    expect(text.getAttribute('aria-label')).toBe('Example Text: Default (Off)');
  });

  it('should send a click to the delegate and keep the same row and focus', async () => {
    const row = rowFor('Example')?.nativeElement;
    const text = cellButtons('Example')[1];

    text.focus();
    text.click();
    await detectChanges();

    expect(delegate.edits()['E']?.[TEXT]).toBe(true);
    expect(delegate.cellStatesSignal()['E'][TEXT]?.modified).toBe(true);

    expect(rowFor('Example')?.nativeElement).toBe(row);

    const textAfter = cellButtons('Example')[1];
    expect(textAfter).toBe(text);
    expect(document.activeElement).toBe(text);
    expect(textAfter.getAttribute('aria-label')).toBe('Example Text: On');
  });

  it('should mark a modified cell', async () => {
    cellButtons('Example')[1].click();
    await detectChanges();

    expect(rowFor('Example')?.queryAll(By.css('.dbx-firebase-notification-settings-cell-modified')).length).toBe(1);
  });

  it('should disable the cells of a disabled method', async () => {
    delegate.disabledDeliveryMethods.set([TEXT]);
    await detectChanges();

    const [email, text] = cellButtons('Example');
    expect(text.disabled).toBe(true);
    expect(email.disabled).toBe(false);
  });

  it('should disable every cell while the delegate is disabled', async () => {
    delegate.disabledSignal.set(true);
    await detectChanges();

    expect(cellButtons('Example').every((x) => x.disabled)).toBe(true);
  });

  it('should show an overridden cell as disabled with the override value, and ignore clicks', async () => {
    delegate.gc.set({ c: { E: { st: true } } });
    delegate.boxConfig.set({ c: { E: { st: false } } });
    await detectChanges();

    const [email, text] = cellButtons('Example');
    expect(text.disabled).toBe(true);
    expect(text.getAttribute('aria-label')).toBe('Example Text: On');
    expect(email.disabled).toBe(false);
    expect(rowFor('Example')?.queryAll(By.css('.dbx-firebase-notification-settings-cell-overridden')).length).toBe(1);

    text.click();
    await detectChanges();
    expect(delegate.edits()['E']?.[TEXT]).toBeUndefined();
  });

  describe('forced cell', () => {
    function forcedCell(): HTMLElement | undefined {
      return rowFor('Forced Notice')?.query(By.css('.dbx-firebase-notification-settings-cell-forced'))?.nativeElement as HTMLElement | undefined;
    }

    it('should render a forced cell as a success-colored icon with no button', () => {
      const cell = forcedCell();
      const icon = cell?.querySelector('mat-icon');

      expect(cell).toBeDefined();
      expect(cell?.querySelector('button')).toBeNull();
      expect(icon?.classList.contains('dbx-success')).toBe(true);
      expect(icon?.getAttribute('role')).toBe('img');
      expect(icon?.getAttribute('aria-label')).toBe('Forced Notice Email: Always on');
      expect(cellButtons('Forced Notice').length).toBe(2);
    });

    it('should explain the forced cell in its tooltip', () => {
      const tooltip = rowFor('Forced Notice')?.query(By.css('.dbx-firebase-notification-settings-cell-forced'))?.injector.get(MatTooltip);
      expect(tooltip?.message).toBe('Email is always on for this notification.');
    });

    it('should use the disabled color when the method is turned off account-wide', async () => {
      delegate.disabledDeliveryMethods.set([EMAIL]);
      await detectChanges();

      const icon = forcedCell()?.querySelector('mat-icon');
      expect(icon?.classList.contains('dbx-disabled')).toBe(true);
      expect(icon?.classList.contains('dbx-success')).toBe(false);
    });

    it('should not make an edit when the forced cell is clicked', async () => {
      forcedCell()?.click();
      forcedCell()?.querySelector('mat-icon')?.dispatchEvent(new MouseEvent('click'));
      await detectChanges();

      expect(delegate.edits()['FRC']).toBeUndefined();
    });
  });
  describe('onOff cell mode', () => {
    beforeEach(async () => {
      delegate.cellModeSignal.set('onOff');
      await detectChanges();
    });

    it('should show what each cell resolves to, never Default', () => {
      const [email, text] = cellButtons('Example');

      expect(email.getAttribute('aria-label')).toBe('Example Email: On');
      expect(text.getAttribute('aria-label')).toBe('Example Text: Off');
    });

    it('should save an explicit value on every click, never clearing the cell', async () => {
      const email = cellButtons('Example')[0];

      email.click();
      await detectChanges();

      expect(delegate.edits()['E']?.[EMAIL]).toBe(false);
      expect(email.getAttribute('aria-label')).toBe('Example Email: Off');
      expect(rowFor('Example')?.queryAll(By.css('.dbx-firebase-notification-settings-cell-modified')).length).toBe(1);

      email.click();
      await detectChanges();

      expect(delegate.edits()['E']?.[EMAIL]).toBe(true);
      expect(email.getAttribute('aria-label')).toBe('Example Email: On');
    });

    it('should show a saved explicit value and switch it on a click', async () => {
      delegate.gc.set({ c: { E: { se: false } } });
      await detectChanges();

      const email = cellButtons('Example')[0];
      expect(email.getAttribute('aria-label')).toBe('Example Email: Off');

      email.click();
      await detectChanges();

      expect(delegate.edits()['E']?.[EMAIL]).toBe(true);
    });

    it('should show an overridden cell as disabled with the override value, and ignore clicks', async () => {
      delegate.gc.set({ c: { E: { st: true } } });
      delegate.boxConfig.set({ c: { E: { st: false } } });
      await detectChanges();

      const text = cellButtons('Example')[1];
      expect(text.disabled).toBe(true);
      expect(text.getAttribute('aria-label')).toBe('Example Text: On');

      text.click();
      await detectChanges();
      expect(delegate.edits()['E']?.[TEXT]).toBeUndefined();
    });

    it('should keep the forced cell as an always-on icon', () => {
      const icon = rowFor('Forced Notice')?.query(By.css('.dbx-firebase-notification-settings-cell-forced mat-icon'))?.nativeElement as HTMLElement | undefined;

      expect(icon?.getAttribute('aria-label')).toBe('Forced Notice Email: Always on');
      expect(cellButtons('Forced Notice').length).toBe(2);
    });
  });

  describe('chips layout', () => {
    function chip(name: string, className: string): HTMLElement | undefined {
      return rowFor(name)?.query(By.css(`.${className}`))?.nativeElement as HTMLElement | undefined;
    }

    beforeEach(async () => {
      delegate.layoutSignal.set('chips');
      await detectChanges();
    });

    it('should not label the columns in the group headers', () => {
      const headers = fixture.debugElement.queryAll(By.css('dbx-firebase-notification-settings-list-group-header'));

      expect(headers.length).toBe(2);
      expect((headers[0].nativeElement as HTMLElement).textContent).toContain('Your Profile');
      expect(fixture.debugElement.queryAll(By.css('.dbx-firebase-notification-settings-column-header')).length).toBe(0);
    });

    it('should render each row as an even grid with a chip per column', () => {
      expect(rowFor('Example')?.query(By.css('.dbx-firebase-notification-settings-row-chips'))).toBeTruthy();
      expect(rowFor('Calendar Invite')?.queryAll(By.css('.dbx-firebase-notification-settings-chips .dbx-firebase-notification-settings-chip-cell')).length).toBe(COLUMNS.length);
    });

    it('should show the method icon and label and the state on each button', () => {
      const [email, text, summary] = cellButtons('Example');

      expect([email, text, summary].map(chipText)).toEqual(['Email Default', 'Text Default', 'In-App Default']);
      expect(email.querySelector('mat-icon')?.textContent?.trim()).toBe('mail');
      expect(email.getAttribute('aria-label')).toBe('Example Email: Default (On)');
      expect(text.getAttribute('aria-label')).toBe('Example Text: Default (Off)');
    });

    it('should show On and Off for a cell with its own value', async () => {
      delegate.gc.set({ c: { E: { se: true, st: false } } });
      await detectChanges();

      const [email, text] = cellButtons('Example');
      expect([email, text].map(chipText)).toEqual(['Email On', 'Text Off']);
    });

    it('should render an unavailable method as a hidden, non-interactive chip with a dash', () => {
      const unavailable = (rowFor('Calendar Invite')?.queryAll(By.css('.dbx-firebase-notification-settings-chip-unavailable')) ?? []).map((x) => x.nativeElement as HTMLElement);

      expect(cellButtons('Calendar Invite').length).toBe(1);
      expect(unavailable.length).toBe(2);
      expect(unavailable.every((x) => x.getAttribute('aria-hidden') === 'true')).toBe(true);
      expect(unavailable.map(chipText)).toEqual(['Text —', 'In-App —']);
    });

    it('should render a forced method as an always-on chip with no button', () => {
      const forced = chip('Forced Notice', 'dbx-firebase-notification-settings-chip-forced');
      const tooltip = rowFor('Forced Notice')?.query(By.css('.dbx-firebase-notification-settings-chip-forced'))?.injector.get(MatTooltip);

      expect(forced).toBeDefined();
      expect(forced?.querySelector('button')).toBeNull();
      expect(chipText(forced)).toBe('Email On');
      expect(forced?.getAttribute('role')).toBe('img');
      expect(forced?.getAttribute('aria-label')).toBe('Forced Notice Email: Always on');
      expect(forced?.classList.contains('dbx-success')).toBe(true);
      expect(tooltip?.message).toBe('Email is always on for this notification.');
      expect(cellButtons('Forced Notice').length).toBe(2);
    });

    it('should use the disabled color for a forced chip when the method is turned off account-wide', async () => {
      delegate.disabledDeliveryMethods.set([EMAIL]);
      await detectChanges();

      const forced = chip('Forced Notice', 'dbx-firebase-notification-settings-chip-forced');
      expect(forced?.classList.contains('dbx-disabled')).toBe(true);
      expect(forced?.classList.contains('dbx-success')).toBe(false);
    });

    it('should disable the chips of a disabled method', async () => {
      delegate.disabledDeliveryMethods.set([TEXT]);
      await detectChanges();

      const [email, text] = cellButtons('Example');
      expect(text.disabled).toBe(true);
      expect(email.disabled).toBe(false);
    });

    it('should disable every chip while the delegate is disabled', async () => {
      delegate.disabledSignal.set(true);
      await detectChanges();

      expect(cellButtons('Example').every((x) => x.disabled)).toBe(true);
    });

    it('should send a click to the delegate and keep the same row and focus', async () => {
      const row = rowFor('Example')?.nativeElement;
      const email = cellButtons('Example')[0];

      email.focus();
      email.click();
      await detectChanges();

      expect(delegate.edits()['E']?.[EMAIL]).toBe(false);
      expect(rowFor('Example')?.nativeElement).toBe(row);

      const emailAfter = cellButtons('Example')[0];
      expect(emailAfter).toBe(email);
      expect(document.activeElement).toBe(email);
      expect(chipText(emailAfter)).toBe('Email Off');
      expect(rowFor('Example')?.queryAll(By.css('.dbx-firebase-notification-settings-cell-modified')).length).toBe(1);
    });

    it('should mark only the chips at their Default state as default', async () => {
      delegate.gc.set({ c: { E: { se: true } } });
      await detectChanges();

      const cells = (rowFor('Example')?.queryAll(By.css('.dbx-firebase-notification-settings-chip-cell')) ?? []).map((x) => x.nativeElement as HTMLElement);
      expect(cells.map((x) => x.classList.contains('dbx-firebase-notification-settings-chip-default'))).toEqual([false, true, true]);
    });
  });

  describe('chips layout with the onOff cell mode', () => {
    beforeEach(async () => {
      delegate.layoutSignal.set('chips');
      delegate.cellModeSignal.set('onOff');
      await detectChanges();
    });

    it('should label each button with its method and what it resolves to', () => {
      const [email, text] = cellButtons('Example');

      expect(chipText(email)).toBe('Email On');
      expect(chipText(text)).toBe('Text Off');
      expect(rowFor('Example')?.queryAll(By.css('.dbx-firebase-notification-settings-chip-default')).length).toBe(0);
    });

    it('should save an explicit value on every click', async () => {
      const email = cellButtons('Example')[0];

      email.click();
      await detectChanges();
      expect(delegate.edits()['E']?.[EMAIL]).toBe(false);
      expect(chipText(email)).toBe('Email Off');

      email.click();
      await detectChanges();
      expect(delegate.edits()['E']?.[EMAIL]).toBe(true);
      expect(chipText(email)).toBe('Email On');
    });
  });

  it('should switch the same rows between layouts without recreating them', async () => {
    const row = rowFor('Example')?.nativeElement;
    expect(rowFor('Example')?.query(By.css('.dbx-firebase-notification-settings-row-chips'))).toBeNull();

    delegate.layoutSignal.set('chips');
    await detectChanges();

    expect(rowFor('Example')?.nativeElement).toBe(row);
    expect(rowFor('Example')?.query(By.css('.dbx-firebase-notification-settings-row-chips'))).toBeTruthy();
  });
});
