import { type Observable, shareReplay } from 'rxjs';
import { Component, input, computed, signal, type Signal } from '@angular/core';
import { type ProgressBarMode } from '@angular/material/progress-bar';
import { type LoadingContext, type LoadingContextEvent, type MaybeObservableOrValue, maybeValueFromObservableOrValue, switchMapMaybeLoadingContextStream } from '@dereekb/rxjs';
import { type ErrorInput, type Maybe } from '@dereekb/util';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DbxBasicLoadingComponent } from './basic-loading.component';
import { type DbxLoadingIsLoadingOrProgress } from './loading';

/**
 * Resolved loading and error state consumed by {@link DbxLoadingComponent} internally.
 */
export interface DbxLoadingComponentState {
  readonly loading: DbxLoadingIsLoadingOrProgress;
  readonly error: Maybe<ErrorInput>;
}

/**
 * Primary loading wrapper that shows a spinner/progress bar while data is being fetched,
 * then reveals projected content on completion, or displays an error state.
 *
 * Accepts a {@link LoadingContext} observable via the `context` input to automatically
 * track loading and error state from reactive streams (for example `loadingStateContext({ obs: state$ })`).
 * Also supports manual `loading` and `error` inputs for simpler use cases.
 *
 * Errors render through `dbx-error`, so an error with `DBX_LOADING_TIMEOUT_ERROR_CODE` shows the default loading-timeout
 * widget with a Reload button. Project `<dbx-error-reload error>` into the `[error]` slot to give one gate its own retry.
 *
 * @dbxWebComponent
 * @dbxWebSlug loading
 * @dbxWebCategory feedback
 * @dbxWebRelated basic-loading, loading-progress, error, error-reload, loading-timeout-error-widget
 * @dbxWebSkillRefs dbx__ref__dbx-component-patterns
 * @dbxWebMinimalExample ```html
 * <dbx-loading [context]="context">Body</dbx-loading>
 * ```
 *
 * @example
 * ```html
 * <dbx-loading [context]="context" text="Loading items...">
 *   <app-item-list></app-item-list>
 *   <dbx-error-reload error message="We couldn't load your items." [reloadHandler]="handleReload"></dbx-error-reload>
 * </dbx-loading>
 * ```
 */
@Component({
  selector: 'dbx-loading',
  template: `
    <dbx-basic-loading [show]="show()" [text]="text()" [mode]="mode()" [linear]="linear()" [diameter]="diameter()" [error]="stateSignal().error" [loading]="stateSignal().loading">
      <ng-content loading select="[loading]"></ng-content>
      @if (showPaddingSignal()) {
        <div class="dbx-loading-linear-done-padding"></div>
      }
      <ng-content></ng-content>
      <ng-content error select="[error]"></ng-content>
      <ng-content errorAction select="[errorAction]"></ng-content>
    </dbx-basic-loading>
  `,
  imports: [DbxBasicLoadingComponent]
})
export class DbxLoadingComponent {
  private readonly _contextOverrideSignal = signal<MaybeObservableOrValue<LoadingContext>>(undefined);

  /**
   * Whether or not to add padding to the linear presentation when linear is complete. This prevents the linear bar from pushing content around.
   */
  readonly padding = input<Maybe<boolean>>(false);
  readonly show = input<Maybe<boolean>>();
  readonly text = input<Maybe<string>>();
  readonly mode = input<Maybe<ProgressBarMode>>();
  readonly diameter = input<Maybe<number>>();
  readonly linear = input<Maybe<boolean>>();
  readonly loading = input<Maybe<DbxLoadingIsLoadingOrProgress>>();
  readonly error = input<Maybe<ErrorInput>>();

  readonly context = input<MaybeObservableOrValue<LoadingContext>>();

  readonly contextSignal: Signal<MaybeObservableOrValue<LoadingContext>> = computed(() => {
    const context = this.context();
    return this._contextOverrideSignal() ?? context;
  });

  readonly contextStream$: Observable<Maybe<LoadingContextEvent>> = toObservable(this.contextSignal).pipe(maybeValueFromObservableOrValue(), switchMapMaybeLoadingContextStream(), shareReplay(1));
  readonly contextStreamSignal = toSignal(this.contextStream$);

  readonly stateSignal = computed<DbxLoadingComponentState>(() => {
    const loading = this.loading();
    const error = this.error();
    const contextStreamEvent = this.contextStreamSignal();

    let loadingState: DbxLoadingComponentState;

    if (contextStreamEvent) {
      loadingState = {
        loading: contextStreamEvent.loading === true ? (contextStreamEvent.loadingProgress ?? true) : false,
        error: contextStreamEvent.error
      };
    } else {
      loadingState = {
        loading: loading ?? false,
        error: error
      };
    }

    return loadingState;
  });

  readonly showPaddingSignal = computed(() => {
    const linear = this.linear();
    const padding = this.padding();
    const loading = this.stateSignal()?.loading;
    return linear && padding && !loading;
  });

  /**
   * Sets/overrides the context directly.
   *
   * @param context - Context source to use as an override.
   */
  setContext(context: MaybeObservableOrValue<LoadingContext>) {
    this._contextOverrideSignal.set(context);
  }
}
