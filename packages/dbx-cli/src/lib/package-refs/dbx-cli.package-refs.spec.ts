import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validatePackageRefs } from './package-refs.validate';

const DBX_CLI_PACKAGE_ROOT = resolve(import.meta.dirname, '../../..');

/**
 * Packages whose own specs cannot import the validator, so their refs are checked by path here.
 *
 * - `dbx-web` and `dbx-form` cannot load `@dereekb/dbx-cli` under the Angular test preset.
 * - `firebase` is a dependency of `@dereekb/dbx-cli`, so the import would be a cycle.
 */
const PACKAGES_VALIDATED_BY_PATH = ['dbx-web', 'dbx-form', 'firebase'];

describe('@dereekb/dbx-cli package refs', () => {
  it('should ship every declared ref', () => {
    expect(validatePackageRefs({ packageRoot: DBX_CLI_PACKAGE_ROOT })).toEqual([]);
  });
});

describe('package refs validated by path', () => {
  it.each(PACKAGES_VALIDATED_BY_PATH)('should ship every ref %s declares', (name) => {
    expect(validatePackageRefs({ packageRoot: resolve(DBX_CLI_PACKAGE_ROOT, '..', name) })).toEqual([]);
  });
});
