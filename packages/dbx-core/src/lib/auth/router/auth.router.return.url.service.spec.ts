import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MemoryStorageInstance, MS_IN_HOUR, MS_IN_MINUTE } from '@dereekb/util';
import { DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN, DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY, type DbxAppAuthReturnUrlConfig } from './auth.router.return.url';
import { DbxAppAuthReturnUrlService, defaultDbxAppAuthReturnUrlStorage } from './auth.router.return.url.service';

describe('DbxAppAuthReturnUrlService', () => {
  let storage: MemoryStorageInstance;

  function setup(config: DbxAppAuthReturnUrlConfig = {}): DbxAppAuthReturnUrlService {
    storage = new MemoryStorageInstance();
    TestBed.configureTestingModule({
      providers: [{ provide: DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN, useValue: { storage, ...config } }]
    });
    return TestBed.inject(DbxAppAuthReturnUrlService);
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  describe('set() / get()', () => {
    it('should round-trip a URL', () => {
      const service = setup();
      expect(service.set('/app/item/42?tab=x#top')).toBe('/app/item/42?tab=x#top');
      expect(service.get()).toBe('/app/item/42?tab=x#top');
    });

    it('should store the url and the time as JSON', () => {
      vi.useFakeTimers();
      vi.setSystemTime(1765850000000);
      const service = setup();
      service.set('/app/item/42');
      expect(JSON.parse(storage.getItem(DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY) as string)).toEqual({ url: '/app/item/42', at: 1765850000000 });
    });

    it('should store the normalized URL', () => {
      const service = setup();
      expect(service.set('/a/../b')).toBe('/b');
      expect(service.get()).toBe('/b');
    });

    it('should leave the storage untouched for invalid input', () => {
      const service = setup();
      service.set('/app/home');
      expect(service.set('//evil.com')).toBeUndefined();
      expect(service.set(undefined)).toBeUndefined();
      expect(service.get()).toBe('/app/home');
    });

    it('should keep the latest value', () => {
      const service = setup();
      service.set('/a');
      service.set('/b');
      expect(service.get()).toBe('/b');
    });

    it('should not remove the value on get()', () => {
      const service = setup();
      service.set('/a');
      service.get();
      expect(service.get()).toBe('/a');
    });

    it('should use a custom storage key', () => {
      const service = setup({ storageKey: 'custom.key' });
      service.set('/a');
      expect(storage.getItem('custom.key')).toBeTruthy();
      expect(storage.getItem(DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY)).toBeFalsy();
    });
  });

  describe('consume() / clear()', () => {
    it('consume() should return the value and remove it', () => {
      const service = setup();
      service.set('/a');
      expect(service.consume()).toBe('/a');
      expect(service.get()).toBeUndefined();
      expect(storage.getItem(DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY)).toBeFalsy();
    });

    it('clear() should remove the value', () => {
      const service = setup();
      service.set('/a');
      service.clear();
      expect(service.get()).toBeUndefined();
    });
  });

  describe('expiration', () => {
    it('should return undefined and remove an entry older than an hour', () => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      const service = setup();
      service.set('/a');

      vi.setSystemTime(MS_IN_HOUR);
      expect(service.get()).toBe('/a');

      vi.setSystemTime(MS_IN_HOUR + 1);
      expect(service.get()).toBeUndefined();
      expect(storage.getItem(DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY)).toBeFalsy();
    });

    it('should use a custom expiresIn', () => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      const service = setup({ expiresIn: MS_IN_MINUTE });
      service.set('/a');

      vi.setSystemTime(MS_IN_MINUTE + 1);
      expect(service.get()).toBeUndefined();
    });
  });

  describe('bad stored data', () => {
    const cases: [string, string][] = [
      ['corrupt JSON', '{not json'],
      ['the wrong shape', JSON.stringify({ value: '/a' })],
      ['a missing time', JSON.stringify({ url: '/a' })],
      ['an unsafe url', JSON.stringify({ url: '//evil.com', at: Date.now() })],
      ['a JSON null', 'null']
    ];

    it.each(cases)('should return undefined and remove %s', (_, raw) => {
      const service = setup();
      storage.setItem(DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY, raw);
      expect(service.get()).toBeUndefined();
      expect(storage.getItem(DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY)).toBeFalsy();
    });
  });

  describe('readParam()', () => {
    it('should read the default target param', () => {
      const service = setup();
      expect(service.paramName).toBe('target');
      expect(service.readParam({ target: '/app/item/1' })).toBe('/app/item/1');
    });

    it('should read a custom param name', () => {
      const service = setup({ paramName: 'next' });
      expect(service.readParam({ next: '/a', target: '/b' })).toBe('/a');
    });

    it('should read nothing when the param is turned off', () => {
      const service = setup({ paramName: false });
      expect(service.paramName).toBeUndefined();
      expect(service.readParam({ target: '/a' })).toBeUndefined();
    });

    it('should reject array values', () => {
      const service = setup();
      expect(service.readParam({ target: ['/a', '/b'] })).toBeUndefined();
    });

    it('should reject unsafe values', () => {
      const service = setup();
      expect(service.readParam({ target: '//evil.com' })).toBeUndefined();
      expect(service.readParam({ target: 'https://evil.com' })).toBeUndefined();
    });

    it('should return undefined for missing params', () => {
      const service = setup();
      expect(service.readParam(undefined)).toBeUndefined();
      expect(service.readParam({})).toBeUndefined();
    });
  });

  describe('enabled: false', () => {
    it('should do nothing', () => {
      const service = setup({ enabled: false });
      expect(service.isEnabled).toBe(false);
      expect(service.paramName).toBeUndefined();
      expect(service.set('/a')).toBeUndefined();
      expect(storage.length).toBe(0);
      expect(service.readParam({ target: '/a' })).toBeUndefined();

      storage.setItem(DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY, JSON.stringify({ url: '/a', at: Date.now() }));
      expect(service.get()).toBeUndefined();
      expect(service.consume()).toBeUndefined();
    });
  });

  describe('defaultDbxAppAuthReturnUrlStorage()', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      sessionStorage.clear();
    });

    it('should use sessionStorage when it is available', () => {
      const result = defaultDbxAppAuthReturnUrlStorage();
      result.setItem('x', 'y');
      expect(sessionStorage.getItem('x')).toBe('y');
    });

    it('should fall back to memory when sessionStorage throws', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

      const result = defaultDbxAppAuthReturnUrlStorage();
      vi.restoreAllMocks();

      result.setItem('x', 'y');
      expect(result.getItem('x')).toBe('y');
      expect(sessionStorage.getItem('x')).toBeNull();
    });

    it('should fall back to memory when sessionStorage is undefined', () => {
      vi.stubGlobal('sessionStorage', undefined);
      const result = defaultDbxAppAuthReturnUrlStorage();
      result.setItem('x', 'y');
      expect(result.getItem('x')).toBe('y');
    });

    it('should be the storage the service uses when none is configured', () => {
      TestBed.configureTestingModule({});
      const service = TestBed.inject(DbxAppAuthReturnUrlService);
      service.set('/a');
      expect(sessionStorage.getItem(DEFAULT_DBX_APP_AUTH_RETURN_URL_STORAGE_KEY)).toBeTruthy();
      service.clear();
    });
  });
});
