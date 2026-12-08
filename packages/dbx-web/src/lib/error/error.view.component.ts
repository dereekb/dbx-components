import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { DbxTextColorDirective } from '../layout/style/style.text-color.directive';

/**
 * Event emitted when the error icon button is clicked, containing the button's element reference for popover anchoring.
 */
export interface DbxErrorViewButtonEvent {
  /**
   * The element reference of the clicked button, used as the popover origin.
   */
  readonly origin: ElementRef;
}

/**
 * Low-level error view that renders a Material icon button and an optional error message.
 *
 * Emits a {@link DbxErrorViewButtonEvent} when the button is clicked, which is typically used
 * to open an error detail popover. Used internally by {@link DbxErrorComponent}.
 * For an error message with a retry button, use `<dbx-error-reload>`.
 *
 * @dbxWebComponent
 * @dbxWebSlug error-view
 * @dbxWebCategory feedback
 * @dbxWebRelated error, error-snackbar, error-reload
 * @dbxWebSkillRefs dbx__ref__dbx-component-patterns
 * @dbxWebMinimalExample ```html
 * <dbx-error-view message="Something went wrong."></dbx-error-view>
 * ```
 *
 * @example
 * ```html
 * <dbx-error-view icon="cloud_off" [message]="message" (buttonClick)="openDetails($event)"></dbx-error-view>
 * ```
 */
@Component({
  selector: 'dbx-error-view',
  template: `
    <button class="dbx-error-button" [disabled]="buttonDisabled()" [dbxTextColor]="'warn'" #buttonPopoverOrigin mat-icon-button (click)="clickError()" [attr.aria-label]="message() ? 'View error details' : 'Error'">
      <mat-icon aria-hidden="true">{{ icon() }}</mat-icon>
    </button>
    @if (message()) {
      <span class="dbx-error-message" role="alert">{{ message() }}</span>
    }
  `,
  host: {
    class: 'dbx-error dbx-warn dbx-b'
  },
  imports: [MatIconModule, MatButtonModule, DbxTextColorDirective]
})
export class DbxErrorViewComponent {
  readonly icon = input<string>('error');

  readonly message = input<Maybe<string>>();

  /**
   * Whether or not the error button is disabled.
   */
  readonly buttonDisabled = input<Maybe<boolean>>();

  readonly buttonClick = output<DbxErrorViewButtonEvent>();

  readonly buttonOrigin = viewChild.required<ElementRef, ElementRef>('buttonPopoverOrigin', { read: ElementRef });

  clickError() {
    if (!this.buttonDisabled()) {
      this.buttonClick.emit({
        origin: this.buttonOrigin()
      });
    }
  }
}
