import { Component } from '@angular/core';
import { DBX_LOADING_TIMEOUT_ERROR_MESSAGE } from '@dereekb/rxjs';
import { DbxErrorReloadComponent } from './error.reload.component';
import { AbstractDbxErrorWidgetComponent } from './error.widget.directive';

/**
 * Icon shown by {@link DbxLoadingTimeoutErrorWidgetComponent}.
 */
export const DBX_LOADING_TIMEOUT_ERROR_WIDGET_ICON = 'hourglass_disabled';

/**
 * Inline `dbx-error` view for `DBX_LOADING_TIMEOUT_ERROR_CODE`: the error message with an hourglass icon and a Reload button.
 *
 * {@link DbxErrorWidgetService} registers it by default, so every `dbx-error` / `dbx-loading` that shows an error with
 * `DBX_LOADING_TIMEOUT_ERROR_CODE` (for example `errorResult(loadingTimeoutError())`) gets this recovery UI without
 * per-gate markup. Falls back to `DBX_LOADING_TIMEOUT_ERROR_MESSAGE` when the error has no message.
 *
 * Retry is a full page reload on purpose. Re-keying a document store with the same id is a no-op, stores are often keyed
 * from an observable, and a reload also clears a stuck Firestore multi-tab or network state.
 *
 * Replace it app-wide by registering another `errorComponentClass` for the code; a custom view can reuse `<dbx-error-reload>`.
 *
 * @dbxWebComponent
 * @dbxWebSlug loading-timeout-error-widget
 * @dbxWebCategory feedback
 * @dbxWebRelated error, error-widget-service, loading, error-reload
 * @dbxWebMinimalExample ```html
 * <dbx-error [error]="loadingTimeoutError"></dbx-error>
 * ```
 *
 * @example
 * ```html
 * <!-- A context error with DBX_LOADING_TIMEOUT_ERROR_CODE renders this widget in place of the default error view. -->
 * <dbx-loading [context]="context">
 *   <app-profile-view></app-profile-view>
 * </dbx-loading>
 * ```
 */
@Component({
  template: `
    <dbx-error-reload [icon]="icon" [message]="messageText"></dbx-error-reload>
  `,
  host: {
    class: 'dbx-loading-timeout-error-widget'
  },
  imports: [DbxErrorReloadComponent]
})
export class DbxLoadingTimeoutErrorWidgetComponent extends AbstractDbxErrorWidgetComponent {
  readonly icon = DBX_LOADING_TIMEOUT_ERROR_WIDGET_ICON;
  readonly messageText = this.message || DBX_LOADING_TIMEOUT_ERROR_MESSAGE;
}
