import { globSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS } from './json-edit.js';
import { DEFAULT_SETUP_CORE_VERSIONS, SETUP_DEPENDENCY_VERSIONS } from './versions.js';

const WORKSPACE_ROOT = resolve(__dirname, '../../../../..');

interface PackageJson {
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
}

// semver ships no types and the workspace does not install @types/semver
const { intersects } = createRequire(import.meta.url)('semver') as { readonly intersects: (a: string, b: string) => boolean };

function readPackageJson(path: string): PackageJson {
  return JSON.parse(readFileSync(join(WORKSPACE_ROOT, path), 'utf8')) as PackageJson;
}

describe('setup version pins', () => {
  // These move together: a scaffold with a mixed set installs, then fails its builds or suites.
  it('match the versions this workspace runs', () => {
    const { dependencies, devDependencies } = readPackageJson('package.json');
    const workspace = { ...dependencies, ...devDependencies };

    expect(DEFAULT_SETUP_CORE_VERSIONS.nx).toBe(workspace['nx']);
    expect(DEFAULT_SETUP_CORE_VERSIONS.esbuild).toBe(workspace['esbuild']);
    expect(DEFAULT_SETUP_CORE_VERSIONS.angular).toBe(workspace['@angular/core']);
    expect(SETUP_DEPENDENCY_VERSIONS['@analogjs/vite-plugin-angular']).toBe(workspace['@analogjs/vite-plugin-angular']);
    expect(DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS['@analogjs/vite-plugin-angular']).toBe(workspace['@analogjs/vite-plugin-angular']);
    expect(DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS['@analogjs/vitest-angular']).toBe(workspace['@analogjs/vitest-angular']);
  });

  // `setup init` installs with --force, which hides a conflict that then fails the scaffold's own `npm ci`.
  it('satisfy every @dereekb peer range', () => {
    // `dist` is build output that git ignores: an old one left in a package still names the peers of its day
    const packageJsonPaths = globSync('packages/**/package.json', { cwd: WORKSPACE_ROOT, exclude: (path) => /(^|\/)(node_modules|templates|dist)(\/|$)/.test(String(path)) });
    const peers = packageJsonPaths.flatMap((path) => Object.entries(readPackageJson(path).peerDependencies ?? {}).map(([name, range]) => ({ path, name, range })));
    const isGitSpec = (spec: string): boolean => spec.startsWith('git+');

    const conflicts = [SETUP_DEPENDENCY_VERSIONS, DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS].flatMap((pins) =>
      peers
        .filter(({ name, range }) => pins[name] != null && !isGitSpec(pins[name]) && !isGitSpec(range))
        .filter(({ name, range }) => !intersects(pins[name], range))
        .map(({ path, name, range }) => `${name}@${pins[name]} does not satisfy ${range} (${path})`)
    );

    expect(peers.length).toBeGreaterThan(0);
    expect(conflicts).toEqual([]);
  });
});
