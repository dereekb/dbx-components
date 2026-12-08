import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DBX_LOADING_TIMEOUT_ERROR_CODE } from '@dereekb/rxjs';
import { DEFAULT_ERROR_WIDGET_CODE, DbxErrorWidgetService, UNKNOWN_ERROR_WIDGET_CODE } from './error.widget.service';
import { DbxLoadingTimeoutErrorWidgetComponent } from './loading.timeout.error.widget.component';

describe('DbxErrorWidgetService', () => {
  let service: DbxErrorWidgetService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DbxErrorWidgetService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('should register the default, unknown and loading timeout entries.', () => {
    const identifiers = service.getErrorWidgetIdentifiers();

    expect(identifiers).toContain(DEFAULT_ERROR_WIDGET_CODE);
    expect(identifiers).toContain(UNKNOWN_ERROR_WIDGET_CODE);
    expect(identifiers).toContain(DBX_LOADING_TIMEOUT_ERROR_CODE);
  });

  it('should register DbxLoadingTimeoutErrorWidgetComponent as the inline view for DBX_LOADING_TIMEOUT_ERROR_CODE.', () => {
    const entry = service.getErrorWidgetEntry(DBX_LOADING_TIMEOUT_ERROR_CODE);

    expect(entry?.errorComponentClass).toBe(DbxLoadingTimeoutErrorWidgetComponent);
    expect(entry?.widgetComponentClass).toBeUndefined();
  });

  describe('register()', () => {
    it('should replace the default loading timeout entry by default.', () => {
      const registered = service.register({ code: DBX_LOADING_TIMEOUT_ERROR_CODE, errorComponentClass: TestOtherErrorWidgetComponent });

      expect(registered).toBe(true);
      expect(service.getErrorWidgetEntry(DBX_LOADING_TIMEOUT_ERROR_CODE)?.errorComponentClass).toBe(TestOtherErrorWidgetComponent);
    });

    it('should keep the default loading timeout entry when override is false.', () => {
      const registered = service.register({ code: DBX_LOADING_TIMEOUT_ERROR_CODE, errorComponentClass: TestOtherErrorWidgetComponent }, false);

      expect(registered).toBe(false);
      expect(service.getErrorWidgetEntry(DBX_LOADING_TIMEOUT_ERROR_CODE)?.errorComponentClass).toBe(DbxLoadingTimeoutErrorWidgetComponent);
    });
  });
});

@Component({
  template: `
    <p>Other</p>
  `
})
class TestOtherErrorWidgetComponent {}
