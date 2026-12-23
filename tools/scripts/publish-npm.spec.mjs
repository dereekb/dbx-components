/**
 * Runs publish-npm.mjs in a throwaway workspace against a stub registry, with the real npm. Nothing else runs the script before a
 * release does.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT_PATH = resolve(import.meta.dirname, 'publish-npm.mjs');

const VERSION = '1.1.0';
const NPM_TOKEN = 'npm_stubtoken';

const CLAIMS = {
  'oidc.circleci.com/org-id': '11111111-1111-4111-8111-111111111111',
  'oidc.circleci.com/project-id': '22222222-2222-4222-8222-222222222222',
  'oidc.circleci.com/pipeline-definition-id': '33333333-3333-4333-8333-333333333333',
  'oidc.circleci.com/vcs-origin': 'github.com/acme/repo',
  'oidc.circleci.com/context-ids': ['44444444-4444-4444-8444-444444444444']
};

const ID_TOKEN = `header.${Buffer.from(JSON.stringify(CLAIMS)).toString('base64url')}.signature`;

describe('publish-npm.mjs', () => {
  let root;
  let server;

  /**
   * What the stub registry knows. `unlisted` is a version npm has but does not list yet, `failOnce` a package whose next publish fails.
   */
  let npm;

  function write(path, value, mode) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof value === 'string' ? value : JSON.stringify(value), { mode });
  }

  function writePackage(name, { needs = [], version = VERSION } = {}) {
    write(`packages/${name}/project.json`, { name, targets: { 'ci-publish-npmjs': {} } });
    write(`dist/packages/${name}/package.json`, { name: `@acme/${name}`, version, peerDependencies: Object.fromEntries(needs.map((x) => [`@acme/${x}`, VERSION])) });
  }

  function answer(method, path, token, body) {
    const [, name, spec] = path.match(/^(@[^/]+\/[^/]+)(?:\/(.+))?$/) ?? [];
    const trustName = path.match(/^-\/npm\/v1\/oidc\/token\/exchange\/package\/(.+)$/)?.[1];
    const versions = npm.versions[name];
    const listed = versions?.filter((x) => `${name}@${x}` !== npm.unlisted);
    let result = [404, { error: 'not found' }];

    if (trustName) {
      result = npm.trusted.includes(trustName) && token === ID_TOKEN ? [201, { token: `oidc:${trustName}` }] : [401, { message: 'unauthorized' }];
    } else if (path === '-/whoami') {
      result = token === npm.token ? [200, { username: 'acme' }] : [401, {}];
    } else if (method === 'PUT' && (token === `oidc:${name}` || token === npm.token)) {
      const [version] = Object.keys(JSON.parse(body).versions);

      if (versions?.includes(version)) {
        result = [403, { error: `You cannot publish over the previously published versions: ${version}.` }];
      } else if (npm.failOnce === name) {
        npm.failOnce = undefined;
        result = [500, { error: 'internal error' }];
      } else {
        npm.versions[name] = [...(versions ?? []), version];
        npm.published.push(`${name} ${token === npm.token ? 'token' : 'oidc'}`);
        result = [201, {}];
      }
    } else if (method === 'GET' && spec && (spec === 'latest' ? listed?.length : listed?.includes(spec))) {
      result = [200, { name }];
    } else if (method === 'GET' && !spec && listed) {
      result = [200, { name, versions: Object.fromEntries(listed.map((version) => [version, { name, version }])) }];
    }

    return result;
  }

  /**
   * Runs the script once.
   *
   * @returns The exit code, what was published in this run, in order, and the output.
   */
  async function publish({ npmToken, idToken = ID_TOKEN } = {}) {
    const registry = `http://127.0.0.1:${server.address().port}/`;
    write('home/.npmrc', `fetch-retries=0\n${npmToken ? `${registry.replace('http:', '')}:_authToken=${npmToken}\n` : ''}`);
    npm.published = [];

    const env = { PATH: `${join(root, 'bin')}:${process.env.PATH}`, HOME: join(root, 'home'), CIRCLECI: 'true', NPM_ID_TOKEN: idToken, npm_config_registry: registry, ...(npmToken ? { NPM_TOKEN: npmToken } : {}) };
    const { code, output } = await new Promise((done) => execFile(process.execPath, [SCRIPT_PATH], { cwd: root, env }, (error, stdout, stderr) => done({ code: error?.code ?? 0, output: `${stdout}${stderr}` })));

    for (const secret of [ID_TOKEN, NPM_TOKEN, 'oidc:@']) {
      expect(output).not.toContain(secret);
    }

    return { code, output, published: npm.published };
  }

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'publish-npm-'));
    npm = { versions: { '@acme/a': ['1.0.0'], '@acme/b': ['1.0.0'], '@acme/c': ['1.0.0'] }, trusted: ['@acme/a', '@acme/b', '@acme/c'], token: NPM_TOKEN };

    write('package.json', { version: VERSION });
    writePackage('a', { needs: ['c'] });
    writePackage('b');
    writePackage('c', { needs: ['b'] });
    write('packages/internal/project.json', { name: 'internal', targets: {} });
    // stands in for nx: `npx nx run <project>:ci-publish-npmjs`
    write('bin/npx', `#!/bin/sh\ncd "${root}/dist/packages/\${3%%:*}" && exec npm publish --access public --tag latest\n`, 0o755);

    server = createServer((request, response) => {
      const chunks = [];
      request.on('data', (chunk) => chunks.push(chunk));
      request.on('end', () => {
        const [status, body] = answer(request.method, decodeURIComponent(request.url.slice(1)), request.headers.authorization?.replace('Bearer ', ''), Buffer.concat(chunks).toString());
        response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      });
    });

    await new Promise((done) => server.listen(0, '127.0.0.1', done));
  });

  afterEach(() => {
    server.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('publishes trusted packages without a token, dependencies first', async () => {
    const { code, published } = await publish();
    expect(published).toEqual(['@acme/b oidc', '@acme/c oidc', '@acme/a oidc']);
    expect(code).toBe(0);
  });

  it('publishes with NPM_TOKEN what npm does not trust yet, and prints the command that sets it up', async () => {
    npm.trusted = ['@acme/b'];
    delete npm.versions['@acme/a'];

    const { code, output, published } = await publish({ npmToken: NPM_TOKEN });
    expect(published).toEqual(['@acme/b oidc', '@acme/c token', '@acme/a token']);
    expect(output).toContain(
      'for name in @acme/c @acme/a; do npm trust circleci "$name" --org-id 11111111-1111-4111-8111-111111111111 --project-id 22222222-2222-4222-8222-222222222222 --pipeline-definition-id 33333333-3333-4333-8333-333333333333 --vcs-origin github.com/acme/repo --context-id 44444444-4444-4444-8444-444444444444 --allow-publish --yes;'
    );
    expect(code).toBe(0);
  });

  it('publishes with NPM_TOKEN when CircleCI gives the job no OIDC token', async () => {
    const { code, output, published } = await publish({ npmToken: NPM_TOKEN, idToken: '' });
    expect(published).toEqual(['@acme/b token', '@acme/c token', '@acme/a token']);
    expect(output).not.toContain('npm trust');
    expect(code).toBe(0);
  });

  it('publishes nothing when a new package has no way onto npm, and prints how to create its name', async () => {
    npm.trusted = ['@acme/a', '@acme/b'];
    delete npm.versions['@acme/c'];

    const { code, output, published } = await publish();
    expect(published).toEqual([]);
    expect(output).toContain(`echo '{"name":"@acme/c","version":"0.0.0"}'`);
    expect(output).not.toContain(`echo '{"name":"@acme/a"`);
    expect(code).toBe(1);
  });

  it('publishes nothing when NPM_TOKEN is needed but no longer works', async () => {
    npm.trusted = ['@acme/b'];
    npm.token = 'npm_another';

    const { code, published } = await publish({ npmToken: NPM_TOKEN });
    expect(published).toEqual([]);
    expect(code).toBe(1);
  });

  it('publishes only what is left when it runs again after a failure', async () => {
    npm.trusted = ['@acme/a', '@acme/c'];
    npm.failOnce = '@acme/c';

    const first = await publish({ npmToken: NPM_TOKEN });
    expect(first.published).toEqual(['@acme/b token']);
    expect(first.code).toBe(1);

    // b needed the token and is done, so a token that has stopped working since must not hold the others back
    npm.token = 'npm_another';

    const second = await publish({ npmToken: NPM_TOKEN });
    expect(second.published).toEqual(['@acme/c oidc', '@acme/a oidc']);
    expect(second.code).toBe(0);
  });

  it('carries on past a version npm has but does not list yet', async () => {
    npm.versions['@acme/b'] = ['1.0.0', VERSION];
    npm.unlisted = `@acme/b@${VERSION}`;

    const { code, published } = await publish();
    expect(published).toEqual(['@acme/c oidc', '@acme/a oidc']);
    expect(code).toBe(0);
  });

  it('publishes nothing when a built package is not at the release version', async () => {
    writePackage('b', { version: '1.0.5' });

    const { code, published } = await publish();
    expect(published).toEqual([]);
    expect(code).toBe(1);
  });
});
