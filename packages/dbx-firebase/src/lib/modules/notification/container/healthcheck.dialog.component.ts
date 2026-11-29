import { Component, type Injector } from '@angular/core';
import { type MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { AbstractDialogDirective, DbxDialogContentDirective } from '@dereekb/dbx-web';
import { type NotificationTemplateType } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { DbxFirebaseNotificationHealthCheckViewComponent } from './healthcheck.view.component';
import { type DbxFirebaseNotificationHealthCheckRunCheckPlacement } from '../service/healthcheck.presentation';

/**
 * Configuration for opening a {@link DbxFirebaseNotificationHealthCheckDialogComponent}.
 */
export interface DbxFirebaseNotificationHealthCheckDialogComponentConfig {
  /**
   * The injector to open the dialog with.
   *
   * A dialog renders outside the opening component's view, so it does not inherit that component's
   * injector by default. Passing the opener's injector is what lets the view component resolve the
   * NotificationUserDocumentStore that `dbxFirebaseNotificationUserDocument` provided.
   */
  readonly injector?: Injector;
  /**
   * The template types the check counts each delivery method over, such as the types a scoped settings view shows.
   *
   * See {@link DbxFirebaseNotificationHealthCheckViewComponent.templateTypes}.
   */
  readonly templateTypes?: Maybe<NotificationTemplateType[]>;
  /**
   * Where the view places its "Run Check" button. See {@link DbxFirebaseNotificationHealthCheckViewComponent.runCheckPlacement}.
   */
  readonly runCheckPlacement?: Maybe<DbxFirebaseNotificationHealthCheckRunCheckPlacement>;
}

/**
 * The data a {@link DbxFirebaseNotificationHealthCheckDialogComponent} is opened with.
 */
export type DbxFirebaseNotificationHealthCheckDialogComponentData = Pick<DbxFirebaseNotificationHealthCheckDialogComponentConfig, 'templateTypes' | 'runCheckPlacement'>;

/**
 * Dialog wrapper around {@link DbxFirebaseNotificationHealthCheckViewComponent}.
 */
@Component({
  template: `
    <dbx-dialog-content>
      <dbx-firebase-notification-healthcheck-view [templateTypes]="data?.templateTypes" [runCheckPlacement]="data?.runCheckPlacement"></dbx-firebase-notification-healthcheck-view>
    </dbx-dialog-content>
  `,
  imports: [DbxDialogContentDirective, DbxFirebaseNotificationHealthCheckViewComponent]
})
export class DbxFirebaseNotificationHealthCheckDialogComponent extends AbstractDialogDirective<unknown, Maybe<DbxFirebaseNotificationHealthCheckDialogComponentData>> {
  /**
   * Opens the notification delivery health check in a dialog.
   *
   * @param matDialog - The dialog service.
   * @param config - The injector to resolve the NotificationUserDocumentStore from, and how the view is set up.
   * @returns The dialog reference.
   */
  static openDialog(matDialog: MatDialog, config?: DbxFirebaseNotificationHealthCheckDialogComponentConfig): MatDialogRef<DbxFirebaseNotificationHealthCheckDialogComponent> {
    return matDialog.open(DbxFirebaseNotificationHealthCheckDialogComponent, {
      // a report with several delivery methods can exceed the viewport. Material inherits the pane's
      // max-height down to the dialog surface, which already scrolls, so capping it here keeps the
      // actions reachable. A percentage cap would not work, as the pane's height is not definite.
      maxHeight: 'calc(var(--vh100) * 0.9)',
      data: { templateTypes: config?.templateTypes, runCheckPlacement: config?.runCheckPlacement },
      ...(config?.injector == null ? {} : { injector: config.injector })
    });
  }
}
