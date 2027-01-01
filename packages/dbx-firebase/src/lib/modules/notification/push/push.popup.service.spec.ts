import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type NotificationItem } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { Subject } from 'rxjs';
import { DbxFirebaseNotificationItemViewComponent } from '../component/notificationitem.view.component';
import { DbxFirebasePushNotificationDialogComponent } from './component/push.notification.dialog.component';
import { DbxFirebasePushNotificationSnackbarComponent } from './component/push.notification.snackbar.component';
import { DEFAULT_DBX_FIREBASE_PUSH_SNACKBAR_DURATION, DbxFirebasePushNotificationsConfig } from './push.config';
import { type DbxFirebasePushNotificationPopupData } from './push.popup';
import { DbxFirebasePushNotificationPopupService } from './push.popup.service';

@Component({ selector: 'dbx-test-push-popup', template: '', standalone: true })
class TestPopupComponent {}

/**
 * Replaces the item view, which needs the app's notification item widgets.
 */
@Component({ selector: 'dbx-firebase-notificationitem-view', template: '{{ item()?.s }}', standalone: true })
class TestItemViewComponent {
  readonly item = input<Maybe<NotificationItem>>();
}

function popupData(title = 'Hello', link: Maybe<string> = '/a'): DbxFirebasePushNotificationPopupData & { readonly open: Mock<() => void> } {
  const receivedAt = new Date();
  return { push: { source: 'foreground', receivedAt, templateType: 'news', title, body: 'World', data: {}, link: link ?? undefined }, item: { id: title, cat: receivedAt, t: 'news', s: title }, open: vi.fn<() => void>() };
}

describe('DbxFirebasePushNotificationPopupService', () => {
  describe('with fake Material services', () => {
    let snackBar: { openFromComponent: Mock };
    let matDialog: { open: Mock };
    let closed: Subject<void>[];

    function configure(config: Partial<DbxFirebasePushNotificationsConfig> = {}): DbxFirebasePushNotificationPopupService {
      TestBed.configureTestingModule({
        providers: [{ provide: DbxFirebasePushNotificationsConfig, useValue: config }, { provide: MatSnackBar, useValue: snackBar }, { provide: MatDialog, useValue: matDialog }, DbxFirebasePushNotificationPopupService]
      });

      return TestBed.inject(DbxFirebasePushNotificationPopupService);
    }

    beforeEach(() => {
      closed = [];
      snackBar = { openFromComponent: vi.fn() };
      matDialog = {
        open: vi.fn(() => {
          const afterClosed = new Subject<void>();
          closed.push(afterClosed);
          return { afterClosed: () => afterClosed };
        })
      };
    });

    afterEach(() => {
      TestBed.resetTestingModule();
    });

    it('should show the default snackbar', () => {
      const data = popupData();
      configure().show(data, 'snackbar');

      expect(snackBar.openFromComponent).toHaveBeenCalledExactlyOnceWith(DbxFirebasePushNotificationSnackbarComponent, { duration: DEFAULT_DBX_FIREBASE_PUSH_SNACKBAR_DURATION, data });
      expect(matDialog.open).not.toHaveBeenCalled();
    });

    it('should show the default dialog', () => {
      const data = popupData();
      configure().show(data, 'dialog');

      expect(matDialog.open).toHaveBeenCalledExactlyOnceWith(DbxFirebasePushNotificationDialogComponent, expect.objectContaining({ role: 'alertdialog', ariaLabel: 'Hello', data }));
      expect(snackBar.openFromComponent).not.toHaveBeenCalled();
    });

    it("should show nothing for 'none'", () => {
      configure().show(popupData(), 'none');

      expect(snackBar.openFromComponent).not.toHaveBeenCalled();
      expect(matDialog.open).not.toHaveBeenCalled();
    });

    it("should use the popup's values over the app's, and the app's over the defaults", () => {
      const service = configure({
        snackbarDuration: 1000,
        popup: {
          snackbar: { component: TestPopupComponent, config: { verticalPosition: 'top', panelClass: 'app' } },
          dialog: { config: { width: '600px', disableClose: true } }
        }
      });

      service.show(popupData(), { type: 'snackbar', config: { panelClass: 'type', duration: 0 } });
      expect(snackBar.openFromComponent).toHaveBeenCalledWith(TestPopupComponent, expect.objectContaining({ verticalPosition: 'top', panelClass: 'type', duration: 0 }));

      service.show(popupData(), { type: 'dialog', component: TestPopupComponent, config: { width: '300px' } });
      expect(matDialog.open).toHaveBeenCalledWith(TestPopupComponent, expect.objectContaining({ width: '300px', disableClose: true, role: 'alertdialog' }));
    });

    it('should show dialogs one at a time, in order', () => {
      const service = configure();
      service.show(popupData('1'), 'dialog');
      service.show(popupData('2'), 'dialog');
      service.show(popupData('3'), 'dialog');

      const shown = () => matDialog.open.mock.calls.map(([, config]) => config.ariaLabel);
      expect(shown()).toEqual(['1']);

      closed[0].next();
      expect(shown()).toEqual(['1', '2']);

      closed[1].next();
      closed[2].next();
      service.show(popupData('4'), 'dialog');
      expect(shown()).toEqual(['1', '2', '3', '4']);
    });
  });

  describe('with the real MatDialog', () => {
    let service: DbxFirebasePushNotificationPopupService;
    let matDialog: MatDialog;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [{ provide: DbxFirebasePushNotificationsConfig, useValue: {} }, { provide: MatSnackBar, useValue: {} }, DbxFirebasePushNotificationPopupService]
      });
      TestBed.overrideComponent(DbxFirebasePushNotificationDialogComponent, { remove: { imports: [DbxFirebaseNotificationItemViewComponent] }, add: { imports: [TestItemViewComponent] } });

      service = TestBed.inject(DbxFirebasePushNotificationPopupService);
      matDialog = TestBed.inject(MatDialog);
    });

    afterEach(() => {
      matDialog.closeAll();
      TestBed.resetTestingModule();
    });

    function dialogButton(text: string): Maybe<HTMLElement> {
      return Array.from(document.querySelectorAll<HTMLElement>('dbx-firebase-push-notification-dialog button')).find((x) => x.textContent?.includes(text));
    }

    async function showDialog(data: DbxFirebasePushNotificationPopupData): Promise<void> {
      service.showDialog(data);
      TestBed.tick();
      await Promise.resolve();
    }

    it('should render the item with View and Dismiss', async () => {
      await showDialog(popupData('Removed from job days'));

      expect(document.querySelector('dbx-firebase-push-notification-dialog')?.textContent).toContain('Removed from job days');
      expect(dialogButton('View')).toBeDefined();
      expect(dialogButton('Dismiss')).toBeDefined();
    });

    it('should leave View out of a push without a link', async () => {
      await showDialog(popupData('No link', null));
      expect(dialogButton('View')).toBeUndefined();
      expect(dialogButton('Dismiss')).toBeDefined();
    });

    it('should close and open the push on View, and only close on Dismiss', async () => {
      const viewed = popupData('1');
      const dismissed = popupData('2');

      await showDialog(viewed);
      const first = matDialog.openDialogs[0];
      const firstClosed = new Promise((resolve) => first.afterClosed().subscribe(resolve));
      dialogButton('View')?.click();
      await firstClosed;
      expect(viewed.open).toHaveBeenCalledTimes(1);

      await showDialog(dismissed);
      const second = matDialog.openDialogs[0];
      const secondClosed = new Promise((resolve) => second.afterClosed().subscribe(resolve));
      dialogButton('Dismiss')?.click();
      await secondClosed;
      expect(dismissed.open).not.toHaveBeenCalled();
    });

    it('should give a custom component its data', () => {
      const data = popupData();
      service.showDialog(data, { component: TestPopupComponent });
      expect(matDialog.openDialogs[0].componentRef?.injector.get(MAT_DIALOG_DATA)).toBe(data);
    });
  });
});
