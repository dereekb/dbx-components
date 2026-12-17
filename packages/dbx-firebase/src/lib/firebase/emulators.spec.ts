import { describe, expect, it } from 'vitest';
import { dbxFirebaseEmulatorBrowserHost, dbxFirebaseEmulatorBrowserOrigin } from './emulators';

describe('dbxFirebaseEmulatorBrowserHost()', () => {
  it('should rewrite 0.0.0.0 to localhost', () => {
    expect(dbxFirebaseEmulatorBrowserHost('0.0.0.0')).toBe('localhost');
  });

  it('should keep 0.0.0.0 when allow0000ToLocalhost is false', () => {
    expect(dbxFirebaseEmulatorBrowserHost('0.0.0.0', false)).toBe('0.0.0.0');
  });

  it('should not change other hosts', () => {
    expect(dbxFirebaseEmulatorBrowserHost('127.0.0.1')).toBe('127.0.0.1');
    expect(dbxFirebaseEmulatorBrowserHost('localhost')).toBe('localhost');
  });
});

describe('dbxFirebaseEmulatorBrowserOrigin()', () => {
  it('should return a localhost origin for 0.0.0.0', () => {
    expect(dbxFirebaseEmulatorBrowserOrigin({ host: '0.0.0.0', port: 9903 })).toBe('http://localhost:9903');
  });
});
