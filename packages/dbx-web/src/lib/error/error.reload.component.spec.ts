import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { type Work } from '@dereekb/rxjs';
import { type Maybe } from '@dereekb/util';
import { of } from 'rxjs';
import { DbxErrorReloadComponent } from './error.reload.component';

describe('DbxErrorReloadComponent', () => {
  let reloadSpy: MockInstance<() => void>;
  let fixture: ComponentFixture<TestErrorReloadHostComponent>;
  let host: TestErrorReloadHostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function reloadButton(): HTMLButtonElement {
    return element().querySelector('.dbx-error-reload-action button') as HTMLButtonElement;
  }

  beforeEach(async () => {
    reloadSpy = vi.spyOn(DbxErrorReloadComponent.prototype as unknown as { _reloadPage: () => void }, '_reloadPage').mockImplementation(() => undefined);

    TestBed.configureTestingModule({ imports: [TestErrorReloadHostComponent] });
    fixture = TestBed.createComponent(TestErrorReloadHostComponent);
    host = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  describe('defaults', () => {
    it('should render the message in an alert.', () => {
      const message = element().querySelector('.dbx-error-message');
      expect(message?.getAttribute('role')).toBe('alert');
      expect(message?.textContent?.trim()).toBe(TEST_MESSAGE);
    });

    it('should render the default error icon with a disabled error button.', () => {
      const errorButton = element().querySelector('dbx-error-view button.dbx-error-button') as HTMLButtonElement;
      expect(errorButton.disabled).toBe(true);
      expect(errorButton.querySelector('mat-icon')?.textContent?.trim()).toBe('error');
    });

    it('should render the Reload button with the refresh icon.', () => {
      const button = reloadButton();
      expect(button.textContent).toContain('Reload');
      expect(button.querySelector('mat-icon')?.textContent?.trim()).toBe('refresh');
    });
  });

  describe('custom inputs', () => {
    beforeEach(async () => {
      host.icon.set('cloud_off');
      host.buttonText.set('Try Again');
      host.buttonIcon.set('replay');
      await fixture.whenStable();
    });

    it('should render the custom icon.', () => {
      const errorButton = element().querySelector('dbx-error-view button.dbx-error-button') as HTMLButtonElement;
      expect(errorButton.querySelector('mat-icon')?.textContent?.trim()).toBe('cloud_off');
    });

    it('should render the custom button text and icon.', () => {
      const button = reloadButton();
      expect(button.textContent).toContain('Try Again');
      expect(button.querySelector('mat-icon')?.textContent?.trim()).toBe('replay');
    });
  });

  describe('reload', () => {
    it('should reload the page when clicked without a reloadHandler.', async () => {
      reloadButton().click();
      await vi.waitFor(() => expect(reloadSpy).toHaveBeenCalledTimes(1));
    });

    it('should run the reloadHandler instead of reloading the page.', async () => {
      const reloadHandler = vi.fn(() => of(true));
      host.reloadHandler.set(reloadHandler);
      await fixture.whenStable();

      reloadButton().click();
      await vi.waitFor(() => expect(reloadHandler).toHaveBeenCalledTimes(1));
      expect(reloadSpy).not.toHaveBeenCalled();
    });
  });
});

const TEST_MESSAGE = "We couldn't load your profile.";

@Component({
  template: `
    <dbx-error-reload [message]="message" [icon]="icon()" [buttonText]="buttonText()" [buttonIcon]="buttonIcon()" [reloadHandler]="reloadHandler()"></dbx-error-reload>
  `,
  imports: [DbxErrorReloadComponent]
})
class TestErrorReloadHostComponent {
  readonly message = TEST_MESSAGE;
  readonly icon = signal<Maybe<string>>(undefined);
  readonly buttonText = signal<Maybe<string>>(undefined);
  readonly buttonIcon = signal<Maybe<string>>(undefined);
  readonly reloadHandler = signal<Maybe<Work>>(undefined);
}
