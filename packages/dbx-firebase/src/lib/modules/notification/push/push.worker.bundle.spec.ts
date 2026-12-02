import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

/**
 * The bundle's path relative to the dbx-firebase project directory.
 *
 * `import.meta.url` is not a `file:` URL under the Angular test environment, so the path is resolved from `process.cwd()`,
 * which is either the workspace root (Nx) or the project directory.
 */
const BUNDLE_PROJECT_PATH = 'src/assets/dbx-firebase-messaging-sw.js';
const PROJECT_PATH_FROM_ROOT = 'packages/dbx-firebase';

function resolveBundlePath(): string {
  const cwd = process.cwd();
  const candidates = [join(cwd, PROJECT_PATH_FROM_ROOT, BUNDLE_PROJECT_PATH), join(cwd, BUNDLE_PROJECT_PATH)];
  return candidates.find((x) => existsSync(x)) ?? candidates[0];
}

describe('dbx-firebase-messaging-sw.js', () => {
  it('should be committed and generated from the installed firebase version', () => {
    const bundle = readFileSync(resolveBundlePath(), 'utf8');
    const firebaseVersion = (createRequire(join(process.cwd(), 'noop.js'))('firebase/package.json') as { readonly version: string }).version;
    const banner = bundle.slice(0, bundle.indexOf('*/') + 2);

    expect(banner.startsWith('/* @dereekb/dbx-firebase messaging service worker')).toBe(true);
    // a firebase bump without `npx nx build-messaging-sw dbx-firebase` fails here
    expect(banner).toContain(`firebase ${firebaseVersion} `);
  });
});
