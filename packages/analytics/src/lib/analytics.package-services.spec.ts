import { validatePackageServices } from '@dereekb/dbx-cli';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('@dereekb/analytics package services', () => {
  it('should ship every declared service', () => {
    expect(validatePackageServices({ packageRoot: resolve(import.meta.dirname, '../..') })).toEqual([]);
  });
});
