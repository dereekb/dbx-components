import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validatePackageServices } from './package-services.validate';

/**
 * The workspace root, resolved from this spec's directory (`packages/dbx-cli/src/lib/package-refs`).
 */
const WORKSPACE_ROOT = resolve(import.meta.dirname, '../../../../..');

/**
 * Angular packages that declare `dbxClaude.services`.
 *
 * They are validated here, by path, rather than from their own specs: the `@dereekb/dbx-cli` barrel pulls in
 * `@dereekb/nestjs` → `@nestjs/config` → `dotenv`, whose `dist/index.cjs` opens with a shebang the Angular preset's vm
 * module executor cannot parse, so the import fails to load under the Angular test environment. A path string adds
 * no project-graph edge; `dbx-cli`'s `test` target lists these packages' `services/`, `package.json` and
 * `ng-package.json` as inputs so the check re-runs when they change.
 */
const ANGULAR_PACKAGES_WITH_SERVICES = ['dbx-analytics', 'dbx-web', 'dbx-firebase'] as const;

describe('Angular package services', () => {
  describe.each(ANGULAR_PACKAGES_WITH_SERVICES)('@dereekb/%s', (packageName) => {
    it('should ship every declared service', () => {
      expect(validatePackageServices({ packageRoot: resolve(WORKSPACE_ROOT, 'packages', packageName) })).toEqual([]);
    });
  });
});
