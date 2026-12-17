import { describe, expect, it } from 'vitest';
import { DBX_APP_AUTH_RETURN_URL_MAX_LENGTH, toSafeAuthReturnUrl } from './auth.router.return.url';

describe('toSafeAuthReturnUrl()', () => {
  describe('accepts', () => {
    const cases: [string, string][] = [
      ['/', '/'],
      ['/demo/app/guestbook/42', '/demo/app/guestbook/42'],
      ['/demo/app/guestbook/42?tab=x#top', '/demo/app/guestbook/42?tab=x#top'],
      ['/demo/app?imp=abc&x=1&x=2', '/demo/app?imp=abc&x=1&x=2'],
      ['/%2F%2Fevil.com', '/%2F%2Fevil.com'],
      ['/a/../b', '/b'],
      ['/ok path', '/ok%20path']
    ];

    it.each(cases)('%s → %s', (input, expected) => {
      expect(toSafeAuthReturnUrl(input)).toBe(expected);
    });

    it('a path of the maximum length', () => {
      const input = `/${'a'.repeat(DBX_APP_AUTH_RETURN_URL_MAX_LENGTH - 1)}`;
      expect(toSafeAuthReturnUrl(input)).toBe(input);
    });
  });

  describe('rejects', () => {
    const cases: [string, unknown][] = [
      ['undefined', undefined],
      ['null', null],
      ['a number', 42],
      ['an array', ['/a']],
      ['an object', {}],
      ['an empty string', ''],
      ['a relative path', 'demo/app'],
      ['a leading space', ' /x'],
      ['a protocol-relative URL', '//evil.com'],
      ['a slash-backslash URL', String.raw`/\evil.com`],
      ['a UNC-style URL', String.raw`\\evil.com`],
      ['dot segments normalizing to // (..)', '/..//evil.com'],
      ['dot segments normalizing to // (.)', '/.//evil.com'],
      ['a tab', '/\t/evil.com'],
      ['a newline', '/a\nb'],
      ['a DEL character', '/a\u007Fb'],
      ['an https URL', 'https://evil.com/x'],
      ['an http URL', 'http://localhost/x'],
      ['a javascript: URL', 'javascript:alert(1)'],
      ['a path over the maximum length', `/${'a'.repeat(DBX_APP_AUTH_RETURN_URL_MAX_LENGTH)}`]
    ];

    it.each(cases)('%s', (_, input) => {
      expect(toSafeAuthReturnUrl(input)).toBeUndefined();
    });
  });
});
