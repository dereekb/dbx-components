import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DbxRouterService } from '@dereekb/dbx-core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_EXPIRED_MESSAGE, DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DISMISS_LABEL, DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DURATION, DbxFirebaseNotificationRedirectConfig } from '../service/notification.redirect';
import { NotificationRedirectEntryDocumentStore } from '../store/notificationredirectentry.document.store';
import { DbxFirebaseNotificationRedirectComponent } from './notification.redirect.component';

describe('DbxFirebaseNotificationRedirectComponent', () => {
  const defaultFallback = { ref: 'fallback' };
  let open: ReturnType<typeof vi.fn>;
  let go: ReturnType<typeof vi.fn>;

  async function openInvalidLink(config: Partial<DbxFirebaseNotificationRedirectConfig>): Promise<void> {
    TestBed.configureTestingModule({
      imports: [DbxFirebaseNotificationRedirectComponent],
      providers: [
        { provide: DbxFirebaseNotificationRedirectConfig, useValue: { defaultFallback, ...config } },
        { provide: DbxRouterService, useValue: { params$: of({}), go } },
        { provide: MatSnackBar, useValue: { open } }
      ]
    });

    // no firestore: an invalid id short-circuits to "missing" without reading the store
    TestBed.overrideComponent(DbxFirebaseNotificationRedirectComponent, { set: { template: '', imports: [], providers: [{ provide: NotificationRedirectEntryDocumentStore, useValue: {} }] } });

    const fixture = TestBed.createComponent(DbxFirebaseNotificationRedirectComponent);
    fixture.componentRef.setInput('id', 'not-a-key');
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    open = vi.fn();
    go = vi.fn();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should keep the message until it is closed when persistent', async () => {
    await openInvalidLink({ snackbarPersistent: true });

    expect(open).toHaveBeenCalledWith(DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_EXPIRED_MESSAGE, DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DISMISS_LABEL, { duration: 0 });
    expect(go).toHaveBeenCalledWith(defaultFallback, { replace: true });
  });

  it('should close the message after the default duration, with a dismiss button', async () => {
    await openInvalidLink({});

    expect(open).toHaveBeenCalledWith(DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_EXPIRED_MESSAGE, DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DISMISS_LABEL, { duration: DEFAULT_DBX_FIREBASE_NOTIFICATION_REDIRECT_SNACKBAR_DURATION });
    expect(go).toHaveBeenCalledWith(defaultFallback, { replace: true });
  });
});
