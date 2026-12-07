import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { DBX_LOADING_TIMEOUT_ERROR_CODE, DBX_LOADING_TIMEOUT_ERROR_MESSAGE, loadingTimeoutError } from '@dereekb/rxjs';
import { type ErrorInput, readableError } from '@dereekb/util';
import { DbxLoadingComponent } from '../loading/loading.component';
import { DbxErrorComponent } from './error.component';
import { DbxErrorReloadComponent } from './error.reload.component';
import { AbstractDbxErrorWidgetComponent } from './error.widget.directive';
import { DbxErrorWidgetService } from './error.widget.service';
import { DBX_LOADING_TIMEOUT_ERROR_WIDGET_ICON } from './loading.timeout.error.widget.component';

describe('DbxLoadingTimeoutErrorWidgetComponent', () => {
  beforeEach(() => {
    vi.spyOn(DbxErrorReloadComponent.prototype as unknown as { _reloadPage: () => void }, '_reloadPage').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ imports: [TestErrorHostComponent, TestLoadingHostComponent] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  async function renderError(error: ErrorInput): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(TestErrorHostComponent);
    fixture.componentInstance.error = error;
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function expectTimeoutWidget(element: HTMLElement, message: string) {
    const reload = element.querySelector('.dbx-loading-timeout-error-widget .dbx-error-reload');
    expect(reload).not.toBeNull();
    expect(reload?.querySelector('dbx-error-view mat-icon')?.textContent?.trim()).toBe(DBX_LOADING_TIMEOUT_ERROR_WIDGET_ICON);
    expect(reload?.querySelector('.dbx-error-message')?.textContent?.trim()).toBe(message);
    expect(reload?.querySelector('.dbx-error-reload-action button')?.textContent).toContain('Reload');
  }

  it('should render inside dbx-error for loadingTimeoutError().', async () => {
    const element = await renderError(loadingTimeoutError());
    expectTimeoutWidget(element, DBX_LOADING_TIMEOUT_ERROR_MESSAGE);
  });

  it('should use the default message when the error has no message.', async () => {
    const element = await renderError(readableError(DBX_LOADING_TIMEOUT_ERROR_CODE));
    expectTimeoutWidget(element, DBX_LOADING_TIMEOUT_ERROR_MESSAGE);
  });

  it('should show the error message when one is provided.', async () => {
    const message = 'Still waiting on your profile.';
    const element = await renderError(loadingTimeoutError(message));
    expectTimeoutWidget(element, message);
  });

  it('should render inside dbx-loading.', async () => {
    const fixture = TestBed.createComponent(TestLoadingHostComponent);
    await fixture.whenStable();
    await vi.waitFor(() => expectTimeoutWidget(fixture.nativeElement as HTMLElement, DBX_LOADING_TIMEOUT_ERROR_MESSAGE));
  });

  it('should render an app override registered for the code instead.', async () => {
    TestBed.inject(DbxErrorWidgetService).register({ code: DBX_LOADING_TIMEOUT_ERROR_CODE, errorComponentClass: TestOverrideErrorWidgetComponent });

    const element = await renderError(loadingTimeoutError());

    expect(element.querySelector('.dbx-loading-timeout-error-widget')).toBeNull();
    expect(element.querySelector('.test-override-error-widget')?.textContent?.trim()).toBe(DBX_LOADING_TIMEOUT_ERROR_MESSAGE);
  });
});

@Component({
  template: `
    <dbx-error [error]="error"></dbx-error>
  `,
  imports: [DbxErrorComponent]
})
class TestErrorHostComponent {
  error?: ErrorInput;
}

@Component({
  template: `
    <dbx-loading [error]="error">
      <p class="test-content">Content</p>
    </dbx-loading>
  `,
  imports: [DbxLoadingComponent]
})
class TestLoadingHostComponent {
  readonly error = loadingTimeoutError();
}

@Component({
  template: `
    <p class="test-override-error-widget">{{ message }}</p>
  `
})
class TestOverrideErrorWidgetComponent extends AbstractDbxErrorWidgetComponent {}
