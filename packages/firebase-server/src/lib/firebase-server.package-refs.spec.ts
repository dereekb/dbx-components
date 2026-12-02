import { validatePackageRefs } from '@dereekb/dbx-cli';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('@dereekb/firebase-server package refs', () => {
  it('should ship every declared ref', () => {
    expect(validatePackageRefs({ packageRoot: resolve(import.meta.dirname, '../..') })).toEqual([]);
  });
});
