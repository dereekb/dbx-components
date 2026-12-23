import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deriveSetupNaming } from './naming.js';
import { DEFAULT_SETUP_CORE_VERSIONS } from './versions.js';
import {
  addOxfmtScriptsToPackageJson,
  alignDbxPeerDependencies,
  applyApiTsconfigEdits,
  applyFirebaseJsonEdits,
  applyMcpFirebaseJsonRewrites,
  applyMcpProxyEdits,
  applyNxJsonEdits,
  applyOidcFirebaseJsonRewrites,
  applyOidcProxyEdits,
  applyTsconfigBaseEdits,
  buildProxyTarget,
  editJsonFile,
  editJsonFileStatus,
  ensureMcpServerEntry,
  removeVerdaccioFromPackageJson,
  DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS,
  type JsonObject
} from './json-edit.js';

const NAMING = deriveSetupNaming({ firebaseProjectId: 'gethapierapp', projectName: 'gethapier', codePrefix: 'getHapier', emulatorBasePort: 9300 });

const ESLINT_REGISTRATION: JsonObject = { plugin: '@nx/eslint/plugin', options: { cwd: 'workspaceRoot', targetName: 'lint' }, include: ['apps/**/*', 'components/**/*'] };

describe('applyNxJsonEdits', () => {
  it('sets workspaceLayout, target defaults, and disables the TUI', () => {
    const result = applyNxJsonEdits({ targetDefaults: { existing: { cache: false } } }, NAMING);
    expect(result['workspaceLayout']).toEqual({ appsDir: 'apps', libsDir: 'components' });
    expect(result['tui']).toEqual({ enabled: false });
    const targetDefaults = result['targetDefaults'] as JsonObject;
    expect(targetDefaults['build-base']).toEqual({ cache: true });
    expect(targetDefaults['build']).toEqual({ dependsOn: ['^build'], inputs: ['production', '^production'], cache: true });
    expect(targetDefaults['existing']).toEqual({ cache: false });
    expect(targetDefaults['test']).toEqual({ cache: true, dependsOn: ['^build'], inputs: ['default', '^production', '{workspaceRoot}/vitest.preset.config.mts', '{workspaceRoot}/vitest.setup.*.ts'] });
    expect(targetDefaults['run-tests']).toEqual(targetDefaults['test']);
    const release = result['release'] as JsonObject;
    expect(release['projects']).toEqual(['*']);
    expect((release['version'] as JsonObject)['git']).toEqual({ commit: false, tag: false, stageChanges: false });
    expect((release['releaseTag'] as JsonObject)['pattern']).toBe('v{version}');
  });

  it('strips any nxCloudId left by create-nx-workspace', () => {
    const result = applyNxJsonEdits({ targetDefaults: {}, nxCloudId: '6a32ec6edb03481948b3fcf5' }, NAMING);
    expect(result['nxCloudId']).toBeUndefined();
  });

  it('sets the lint defaults, the cache directory, and turns off migrate commits', () => {
    const result = applyNxJsonEdits({ migrate: { agentic: true, createCommits: true } }, NAMING);
    expect((result['targetDefaults'] as JsonObject)['lint']).toEqual({ cache: false, options: { cache: true, 'cache-strategy': 'content', 'cache-location': '.cache/eslint/{projectName}' } });
    expect(result['cacheDirectory']).toBe('.nx/cache');
    expect(result['migrate']).toEqual({ agentic: true, createCommits: false });
  });

  it('registers the eslint plugin when there is none', () => {
    expect(applyNxJsonEdits({}, NAMING)['plugins']).toEqual([ESLINT_REGISTRATION]);
  });

  it('replaces the registration the generators add and keeps the other plugins', () => {
    const cypress = { plugin: '@nx/cypress/plugin', options: { targetName: 'e2e' } };
    const result = applyNxJsonEdits({ plugins: ['@nx/oxlint', { plugin: '@nx/eslint/plugin', options: { targetName: 'lint' } }, cypress] }, NAMING);
    expect(result['plugins']).toEqual(['@nx/oxlint', cypress, ESLINT_REGISTRATION]);
  });

  it('replaces a bare string registration', () => {
    expect(applyNxJsonEdits({ plugins: ['@nx/eslint/plugin'] }, NAMING)['plugins']).toEqual([ESLINT_REGISTRATION]);
  });

  it('keeps an existing exclude on the eslint registration', () => {
    const exclude = ['components/generated/**/*'];
    const result = applyNxJsonEdits({ plugins: [{ plugin: '@nx/eslint/plugin', include: ['apps/one/**/*'], exclude }] }, NAMING);
    expect(result['plugins']).toEqual([{ ...ESLINT_REGISTRATION, exclude }]);
  });

  it('changes nothing when applied twice', () => {
    const once = applyNxJsonEdits({ plugins: [{ plugin: '@nx/eslint/plugin', options: { targetName: 'lint' } }], migrate: { agentic: true } }, NAMING);
    expect(applyNxJsonEdits(once, NAMING)).toEqual(once);
  });
});

describe('removeVerdaccioFromPackageJson', () => {
  it('removes the verdaccio dependency and local-registry script', () => {
    const result = removeVerdaccioFromPackageJson({
      dependencies: { rxjs: '^7.8.0' },
      devDependencies: { verdaccio: '^6.3.2', '@nx/js': '23.0.0' },
      scripts: { 'local-registry': 'nx local-registry', build: 'nx build' }
    });
    expect(result['dependencies']).toEqual({ rxjs: '^7.8.0' });
    expect(result['devDependencies']).toEqual({ '@nx/js': '23.0.0' });
    expect(result['scripts']).toEqual({ build: 'nx build' });
  });

  it('is a no-op when no verdaccio config is present', () => {
    const result = removeVerdaccioFromPackageJson({ devDependencies: { '@nx/js': '23.0.0' } });
    expect(result['devDependencies']).toEqual({ '@nx/js': '23.0.0' });
  });
});

describe('addOxfmtScriptsToPackageJson', () => {
  it('adds the format / format-check scripts while keeping the existing ones', () => {
    const result = addOxfmtScriptsToPackageJson({ scripts: { prepare: 'husky', build: 'nx build' } });
    expect(result['scripts']).toEqual({ prepare: 'husky', build: 'nx build', format: 'oxfmt --write .', 'format-check': 'oxfmt --check .' });
  });

  it('replaces a pre-existing format script and works with no scripts block', () => {
    const replaced = addOxfmtScriptsToPackageJson({ scripts: { format: 'some-other-formatter --write .' } });
    expect((replaced['scripts'] as JsonObject)['format']).toBe('oxfmt --write .');
    expect(addOxfmtScriptsToPackageJson({ name: 'x' })['scripts']).toEqual({ format: 'oxfmt --write .', 'format-check': 'oxfmt --check .' });
  });
});

describe('alignDbxPeerDependencies', () => {
  it('pins Angular framework / express / typescript-eslint / analogjs to the @dereekb peer ranges', () => {
    const result = alignDbxPeerDependencies({
      dependencies: { '@angular/core': '21.2.9', '@angular/common': '21.2.9', express: '^4.21.2', '@dereekb/util': '^13.18.0' },
      devDependencies: { '@angular/compiler-cli': '21.2.9', '@types/express': '^4.17.21', 'typescript-eslint': '^8.40.0', '@typescript-eslint/utils': '^8.40.0', '@analogjs/vite-plugin-angular': '~2.3.1', '@analogjs/vitest-angular': '2.2.0' }
    });
    const deps = result['dependencies'] as JsonObject;
    const dev = result['devDependencies'] as JsonObject;
    expect(deps['@angular/core']).toBe(DEFAULT_SETUP_CORE_VERSIONS.angular);
    expect(deps['@angular/common']).toBe(DEFAULT_SETUP_CORE_VERSIONS.angular);
    expect(deps['express']).toBe('^5.2.1');
    expect(deps['@dereekb/util']).toBe('^13.18.0'); // untouched
    expect(dev['@angular/compiler-cli']).toBe(DEFAULT_SETUP_CORE_VERSIONS.angular);
    expect(dev['@types/express']).toBe('^5.0.0');
    expect(dev['typescript-eslint']).toBe(DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS['typescript-eslint']);
    expect(dev['@analogjs/vite-plugin-angular']).toBe(DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS['@analogjs/vite-plugin-angular']);
    expect(dev['@analogjs/vitest-angular']).toBe(DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS['@analogjs/vitest-angular']);
  });

  it('does not add a package that is not already declared', () => {
    const result = alignDbxPeerDependencies({ dependencies: { '@dereekb/util': '^13.18.0' } });
    expect(result['dependencies']).toEqual({ '@dereekb/util': '^13.18.0' });
  });

  it('declares the typescript-eslint parser beside typescript-eslint, where the generators leave it out', () => {
    const parser = '@typescript-eslint/parser';
    const pinned = DBX_PEER_ALIGNED_DEPENDENCY_VERSIONS[parser];
    const added = alignDbxPeerDependencies({ dependencies: {}, devDependencies: { 'typescript-eslint': '^8.40.0' } });
    expect((added['devDependencies'] as JsonObject)[parser]).toBe(pinned);
    expect(added['dependencies']).toEqual({});
    expect(alignDbxPeerDependencies(added)).toEqual(added);

    const elsewhere = alignDbxPeerDependencies({ dependencies: { [parser]: '^8.40.0' }, devDependencies: { 'typescript-eslint': '^8.40.0' } });
    expect((elsewhere['dependencies'] as JsonObject)[parser]).toBe(pinned);
    expect((elsewhere['devDependencies'] as JsonObject)[parser]).toBeUndefined();
  });

  it('leaves the Angular build/devkit packages on their own line', () => {
    const result = alignDbxPeerDependencies({ devDependencies: { '@angular/build': '22.1.6', '@angular/cli': '22.1.6' } });
    expect(result['devDependencies']).toEqual({ '@angular/build': '22.1.6', '@angular/cli': '22.1.6' });
  });
});

describe('applyFirebaseJsonEdits', () => {
  it('rewrites functions, firestore, and emulators with derived ports', () => {
    const result = applyFirebaseJsonEdits({}, NAMING, '24');
    expect(result['functions']).toEqual({ source: 'dist/apps/gethapier-api', runtime: 'nodejs24', engines: { node: '24' }, ignore: ['firebase.json', '**/.*', '**/node_modules/**'] });
    expect(result['firestore']).toEqual({ rules: 'firestore.rules', indexes: 'firestore.indexes.json' });
    const emulators = result['emulators'] as JsonObject;
    expect((emulators['ui'] as JsonObject)['port']).toBe(9300);
    expect((emulators['firestore'] as JsonObject)['websocketPort']).toBe(9308);
    expect((emulators['storage'] as JsonObject)['port']).toBe(9306);
  });
});

describe('applyTsconfigBaseEdits / applyApiTsconfigEdits', () => {
  it('merges the base compiler options', () => {
    const result = applyTsconfigBaseEdits({ compilerOptions: { rootDir: '.' } });
    const opts = result['compilerOptions'] as JsonObject;
    expect(opts['rootDir']).toBe('.');
    expect(opts['strict']).toBe(true);
    expect(opts['moduleResolution']).toBe('bundler');
  });

  it('disables esModuleInterop for the api tsconfig', () => {
    const result = applyApiTsconfigEdits({ compilerOptions: { strict: true } });
    expect((result['compilerOptions'] as JsonObject)['esModuleInterop']).toBe(false);
    expect((result['compilerOptions'] as JsonObject)['strict']).toBe(true);
  });

  it('adds the spec project reference to the api tsconfig', () => {
    const result = applyApiTsconfigEdits({ references: [{ path: './tsconfig.app.json' }] });
    expect(result['references']).toEqual([{ path: './tsconfig.app.json' }, { path: './tsconfig.spec.json' }]);
  });

  it('adds the spec project reference when the api tsconfig has no references', () => {
    const result = applyApiTsconfigEdits({});
    expect(result['references']).toEqual([{ path: './tsconfig.spec.json' }]);
  });

  it('does not duplicate an existing spec project reference', () => {
    const references = [{ path: './tsconfig.app.json' }, { path: './tsconfig.spec.json' }];
    const result = applyApiTsconfigEdits({ references });
    expect(result['references']).toEqual(references);
  });
});

describe('editJsonFile', () => {
  it('reads, transforms, and writes a JSON file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dbxc-jsonedit-'));
    const path = join(dir, 'nx.json');
    writeFileSync(path, JSON.stringify({ targetDefaults: {} }));
    editJsonFile(path, (current) => applyNxJsonEdits(current, NAMING));
    const written = JSON.parse(readFileSync(path, 'utf8')) as JsonObject;
    expect(written['tui']).toEqual({ enabled: false });
  });

  it('returns undefined for a missing file', () => {
    expect(editJsonFile('/no/such/file.json', (current) => current)).toBeUndefined();
  });
});

const TARGET = buildProxyTarget({ functionsPort: 9302, projectId: 'gethapierapp-staging' });

describe('firebase.json hosting rewrites', () => {
  const baseFirebase: JsonObject = {
    hosting: [
      {
        target: 'staging',
        rewrites: [
          { source: '/api/**', function: 'api' },
          { source: '**', destination: '/index.html' }
        ]
      },
      {
        target: 'prod',
        rewrites: [
          { source: '/api/**', function: 'api' },
          { source: '**', destination: '/index.html' }
        ]
      }
    ]
  };

  it('inserts OIDC rewrites before the catch-all on every target', () => {
    const result = applyOidcFirebaseJsonRewrites(baseFirebase);
    const target0 = (result['hosting'] as JsonObject[])[0];
    const sources = (target0['rewrites'] as JsonObject[]).map((rewrite) => rewrite['source']);
    expect(sources).toEqual(['/api/**', '/.well-known/**', '/oidc/**', '/interaction/**', '**']);
    // every target gets them
    expect((result['hosting'] as JsonObject[])[1]['rewrites']).toHaveLength(5);
  });

  it('adds MCP rewrites and is idempotent', () => {
    const once = applyMcpFirebaseJsonRewrites(applyOidcFirebaseJsonRewrites(baseFirebase));
    const twice = applyMcpFirebaseJsonRewrites(applyOidcFirebaseJsonRewrites(once));
    expect(JSON.stringify(once)).toBe(JSON.stringify(twice));
    const sources = ((once['hosting'] as JsonObject[])[0]['rewrites'] as JsonObject[]).map((rewrite) => rewrite['source']);
    expect(sources).toContain('/mcp/**');
    expect(sources).toContain('/mcp');
    expect(sources[sources.length - 1]).toBe('**');
  });

  it('leaves redirect-only targets unchanged', () => {
    const shortLinkTarget: JsonObject = {
      target: 'shortlink-prod',
      redirects: [
        { source: '/:key', destination: 'https://app.example.com/s/:key', type: 302 },
        { source: '**', destination: 'https://app.example.com', type: 302 }
      ]
    };
    const firebaseJson: JsonObject = { ...baseFirebase, hosting: [...(baseFirebase['hosting'] as JsonObject[]), shortLinkTarget] };
    const result = applyMcpFirebaseJsonRewrites(applyOidcFirebaseJsonRewrites(firebaseJson));
    const hosting = result['hosting'] as JsonObject[];
    expect(hosting[2]).toEqual(shortLinkTarget);
    expect(hosting[0]['rewrites']).toHaveLength(7);
  });

  it('leaves a redirect-only single-object hosting config unchanged', () => {
    const hosting: JsonObject = { redirects: [{ source: '**', destination: 'https://app.example.com', type: 302 }] };
    const result = applyOidcFirebaseJsonRewrites({ hosting });
    expect(result['hosting']).toEqual(hosting);
  });
});

describe('proxy.conf.dev.json edits', () => {
  const baseProxy: JsonObject = {
    '/api/**': { target: 'http://0.0.0.0:9902/dereekb-components/us-central1/api', secure: false, logLevel: 'debug' },
    '/oidc/**': { target: 'http://0.0.0.0:9902/dereekb-components/us-central1/api', secure: false, logLevel: 'debug' }
  };

  it('rewrites every target origin and ensures OIDC keys', () => {
    const result = applyOidcProxyEdits(baseProxy, TARGET);
    expect((result['/api/**'] as JsonObject)['target']).toBe(TARGET);
    expect((result['/oidc/**'] as JsonObject)['target']).toBe(TARGET);
    expect((result['/.well-known/**'] as JsonObject)['target']).toBe(TARGET);
    expect((result['/reg/**'] as JsonObject)['target']).toBe(TARGET);
    expect(result['/interaction/**'] as JsonObject).toEqual({ target: TARGET, secure: false, logLevel: 'debug' });
  });

  it('ensures MCP keys idempotently', () => {
    const once = applyMcpProxyEdits(applyOidcProxyEdits(baseProxy, TARGET), TARGET);
    const twice = applyMcpProxyEdits(applyOidcProxyEdits(once, TARGET), TARGET);
    expect(JSON.stringify(once)).toBe(JSON.stringify(twice));
    expect((once['/mcp'] as JsonObject)['target']).toBe(TARGET);
    expect((once['/mcp/**'] as JsonObject)['target']).toBe(TARGET);
  });
});

describe('ensureMcpServerEntry', () => {
  it('adds an http server entry without clobbering existing servers', () => {
    const result = ensureMcpServerEntry({ mcpServers: { existing: { type: 'stdio', command: 'x' } } }, { name: 'gethapier-mcp-dev', url: 'http://localhost:9301/mcp' });
    const servers = result['mcpServers'] as JsonObject;
    expect(servers['existing']).toBeDefined();
    expect(servers['gethapier-mcp-dev']).toEqual({ type: 'http', url: 'http://localhost:9301/mcp' });
  });

  it('creates mcpServers when absent and is idempotent', () => {
    const once = ensureMcpServerEntry({}, { name: 'gethapier-mcp-dev', url: 'http://x/mcp' });
    const twice = ensureMcpServerEntry(once, { name: 'gethapier-mcp-dev', url: 'http://x/mcp' });
    expect(JSON.stringify(once)).toBe(JSON.stringify(twice));
  });
});

describe('editJsonFileStatus', () => {
  it('reports edited then unchanged on a repeat (idempotency)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dbxc-jsonstatus-'));
    const path = join(dir, 'firebase.json');
    writeFileSync(
      path,
      `${JSON.stringify(
        {
          hosting: [
            {
              target: 'staging',
              rewrites: [
                { source: '/api/**', function: 'api' },
                { source: '**', destination: '/index.html' }
              ]
            }
          ]
        },
        null,
        2
      )}\n`
    );

    const first = editJsonFileStatus(path, applyOidcFirebaseJsonRewrites);
    expect(first.status).toBe('edited');
    const second = editJsonFileStatus(path, applyOidcFirebaseJsonRewrites);
    expect(second.status).toBe('unchanged');
  });

  it('reports file-missing for an absent file', () => {
    expect(editJsonFileStatus('/no/such/file.json', (current) => current).status).toBe('file-missing');
  });
});
