import { Component, computed, DOCUMENT, inject, input } from '@angular/core';
import { DbxActionButtonDirective, DbxActionDirective, DbxActionHandlerDirective, DbxActionValueDirective } from '@dereekb/dbx-core';
import { type Work, type WorkUsingObservable } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { NEVER } from 'rxjs';
import { DbxButtonComponent } from '../button/button.component';
import { DbxErrorViewComponent } from './error.view.component';

/**
 * Default icon shown by {@link DbxErrorReloadComponent}.
 */
export const DEFAULT_DBX_ERROR_RELOAD_ICON = 'error';

/**
 * Default text of the {@link DbxErrorReloadComponent} button.
 */
export const DEFAULT_DBX_ERROR_RELOAD_BUTTON_TEXT = 'Reload';

/**
 * Default icon of the {@link DbxErrorReloadComponent} button.
 */
export const DEFAULT_DBX_ERROR_RELOAD_BUTTON_ICON = 'refresh';

/**
 * Configuration for {@link DbxErrorReloadComponent}. The individual inputs take precedence over this config.
 */
export interface DbxErrorReloadComponentConfig {
  /**
   * Message shown next to the error icon.
   */
  readonly message?: Maybe<string>;
  /**
   * Error icon. Defaults to {@link DEFAULT_DBX_ERROR_RELOAD_ICON}.
   */
  readonly icon?: Maybe<string>;
  /**
   * Reload button text. Defaults to {@link DEFAULT_DBX_ERROR_RELOAD_BUTTON_TEXT}.
   */
  readonly buttonText?: Maybe<string>;
  /**
   * Reload button icon. Defaults to {@link DEFAULT_DBX_ERROR_RELOAD_BUTTON_ICON}.
   */
  readonly buttonIcon?: Maybe<string>;
  /**
   * Work run by the Reload button. Defaults to a full page reload.
   */
  readonly reloadHandler?: Maybe<Work>;
}

/**
 * Error message with a stroked Reload button below it, for retrying something that failed to load.
 *
 * The button runs `reloadHandler` through a `dbxAction`, so it shows its working state and a success or error echo.
 * Without a `reloadHandler`, the button does a full page reload.
 *
 * Put it in the `[error]` slot of `dbx-loading` to give one gate a retry. The component has no `error` input,
 * because the bare `error` attribute is the slot selector; pass the text through `message` instead.
 *
 * @dbxWebComponent
 * @dbxWebSlug error-reload
 * @dbxWebCategory feedback
 * @dbxWebRelated error, error-view, loading, loading-timeout-error-widget
 * @dbxWebMinimalExample ```html
 * <dbx-error-reload message="We couldn't load your profile."></dbx-error-reload>
 * ```
 *
 * @example
 * ```html
 * <!-- readonly handleReload: WorkUsingObservable = () => this.profileStore.reload(); -->
 * <dbx-loading [context]="context">
 *   <app-profile-view></app-profile-view>
 *   <dbx-error-reload error message="We couldn't load your profile." [reloadHandler]="handleReload"></dbx-error-reload>
 * </dbx-loading>
 * ```
 */
@Component({
  selector: 'dbx-error-reload',
  template: `
    <dbx-error-view [icon]="iconSignal()" [message]="messageSignal()" [buttonDisabled]="true"></dbx-error-view>
    <div class="dbx-error-reload-action">
      <dbx-button dbxAction dbxActionValue [dbxActionHandler]="reloadHandlerSignal()" dbxActionButton [stroked]="true" [icon]="buttonIconSignal()" [text]="buttonTextSignal()" dbxActionSnackbarError></dbx-button>
    </div>
  `,
  host: {
    class: 'dbx-error-reload'
  },
  imports: [DbxErrorViewComponent, DbxButtonComponent, DbxActionDirective, DbxActionValueDirective, DbxActionHandlerDirective, DbxActionButtonDirective]
})
export class DbxErrorReloadComponent {
  private readonly _document = inject(DOCUMENT);

  /**
   * All inputs as one object. The individual inputs take precedence.
   */
  readonly config = input<Maybe<DbxErrorReloadComponentConfig>>();

  /**
   * Message shown next to the error icon.
   */
  readonly message = input<Maybe<string>>();

  /**
   * Error icon. Defaults to `error`.
   */
  readonly icon = input<Maybe<string>>();

  /**
   * Reload button text. Defaults to `Reload`.
   */
  readonly buttonText = input<Maybe<string>>();

  /**
   * Reload button icon. Defaults to `refresh`.
   */
  readonly buttonIcon = input<Maybe<string>>();

  /**
   * Work run by the Reload button through a dbxAction, so the button shows its working state and a success or error echo.
   *
   * Defaults to a full page reload.
   */
  readonly reloadHandler = input<Maybe<Work>>();

  /**
   * Default handler. The page unloads, so the returned observable never emits and the button stays working until it does.
   *
   * @returns An observable that never emits.
   */
  private readonly _reloadPageHandler: WorkUsingObservable = () => {
    this._reloadPage();
    return NEVER;
  };

  readonly messageSignal = computed(() => {
    const config = this.config();
    return this.message() ?? config?.message;
  });
  readonly iconSignal = computed(() => {
    const config = this.config();
    return this.icon() ?? config?.icon ?? DEFAULT_DBX_ERROR_RELOAD_ICON;
  });
  readonly buttonTextSignal = computed(() => {
    const config = this.config();
    return this.buttonText() ?? config?.buttonText ?? DEFAULT_DBX_ERROR_RELOAD_BUTTON_TEXT;
  });
  readonly buttonIconSignal = computed(() => {
    const config = this.config();
    return this.buttonIcon() ?? config?.buttonIcon ?? DEFAULT_DBX_ERROR_RELOAD_BUTTON_ICON;
  });
  readonly reloadHandlerSignal = computed<Work>(() => {
    const config = this.config();
    return this.reloadHandler() ?? config?.reloadHandler ?? this._reloadPageHandler;
  });

  /**
   * Reloads the page. Kept in one method so a test can stub it, since jsdom's `window.location` cannot be redefined.
   */
  protected _reloadPage(): void {
    this._document.defaultView?.location.reload();
  }
}
