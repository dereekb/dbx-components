/**
 * Publishes this release to npm: every package whose project has a `ci-publish-npmjs` target. The `publish-to-npm` job in
 * .circleci/config.yml runs it.
 *
 * npm authorizes each package on its own. Either npm trusts this CircleCI job for the package (trusted publishing: npm swaps the
 * job's OIDC token, NPM_ID_TOKEN, for a short-lived publish token), or the publish needs NPM_TOKEN, which npm plans to turn off on
 * 2027-02-28. So this asks npm about every package before it publishes the first one, and publishes nothing when npm would refuse
 * one of them.
 *
 * Packages go out in dependency order and a version that is already on npm is skipped, so a job that failed part way can run again.
 *
 * Setup, and what a new package needs: .circleci/NOTES.md
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const { NPM_ID_TOKEN, NPM_TOKEN, npm_config_registry: REGISTRY = 'https://registry.npmjs.org/' } = process.env;

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/**
 * Reads the built packages of this release, each one after the packages it needs.
 */
function readPackages() {
  const { version: release } = readJson('package.json');
  const packages = new Map();

  for (const dir of readdirSync('packages')) {
    const projectPath = `packages/${dir}/project.json`;
    const project = existsSync(projectPath) ? readJson(projectPath) : undefined;

    if (project?.targets?.['ci-publish-npmjs']) {
      const { name, version, dependencies, peerDependencies } = readJson(`dist/packages/${dir}/package.json`);

      if (version !== release) {
        throw new Error(`dist/packages/${dir} is version ${version}, but this release is ${release}. Nothing was published.`);
      }

      packages.set(name, { name, version, project: project.name, needs: Object.keys({ ...dependencies, ...peerDependencies }) });
    }
  }

  const ordered = [];
  const visited = new Set();

  function visit(pkg) {
    if (pkg && !visited.has(pkg)) {
      visited.add(pkg);
      pkg.needs.forEach((name) => visit(packages.get(name)));
      ordered.push(pkg);
    }
  }

  packages.forEach((pkg) => visit(pkg));
  return ordered;
}

/**
 * Asks the registry. Returns its answer, or undefined when it says no.
 */
async function askNpm(path, { token, method } = {}) {
  const response = await fetch(new URL(path, REGISTRY), { method, headers: token ? { authorization: `Bearer ${token}` } : {} });

  if (response.status === 429 || response.status >= 500) {
    throw new Error(`npm answered ${response.status} for ${path}. Nothing was published. Rerun this job.`);
  }

  return response.ok ? response.json() : undefined;
}

/**
 * Prints the commands that make npm trust this job. The ids come from the job's own OIDC token, so there is nothing to look up.
 */
function printTrustCommands(untrusted, newNames) {
  const claims = JSON.parse(Buffer.from(NPM_ID_TOKEN.split('.')[1], 'base64url').toString());
  const claim = (key) => claims[`oidc.circleci.com/${key}`];
  const contextIds = claim('context-ids') ?? [];
  const flags = [`--org-id ${claim('org-id')}`, `--project-id ${claim('project-id')}`, `--pipeline-definition-id ${claim('pipeline-definition-id')}`, `--vcs-origin ${claim('vcs-origin')}`, ...contextIds.map((id) => `--context-id ${id}`), '--allow-publish --yes'];

  console.log('To set that up, run this on your machine with npm 11.15 or later, after `npm login`. npm drops a setup that has not published within 48 hours, so run it just before the publish it is for.\n');

  if (newNames.length > 0) {
    console.log('These names are not on npm yet. Create them, then wait about 5 minutes for npm to scan them:\n');
    newNames.forEach((name) => console.log(`  dir=$(mktemp -d) && echo '{"name":"${name}","version":"0.0.0"}' > "$dir/package.json" && npm publish "$dir" --access public`));
    console.log('\nThen trust this job:\n');
  }

  console.log(`  for name in ${untrusted.join(' ')}; do npm trust circleci "$name" ${flags.join(' ')}; sleep 2; done\n`);

  if (contextIds.length === 0) {
    console.log('This job has no CircleCI context, so that command would let every branch of this project publish. See .circleci/NOTES.md.\n');
  }
}

const packages = readPackages();
const pending = [];
const untrusted = [];
const newNames = [];

for (const pkg of packages) {
  const path = pkg.name.replace('/', '%2f');

  if (!(await askNpm(`${path}/${pkg.version}`))) {
    pending.push(pkg);

    if (!(await askNpm(`-/npm/v1/oidc/token/exchange/package/${path}`, { method: 'POST', token: NPM_ID_TOKEN }))) {
      untrusted.push(pkg.name);

      if (!(await askNpm(`${path}/latest`))) {
        newNames.push(pkg.name);
      }
    }
  }
}

console.log(`${packages.length} packages: ${packages.length - pending.length} already on npm, ${pending.length - untrusted.length} trusted, ${untrusted.length} not trusted yet.`);

if (untrusted.length > 0) {
  const npmTokenWorks = Boolean(NPM_TOKEN && (await askNpm('-/whoami', { token: NPM_TOKEN })));

  console.log(`\nnpm does not trust this job for: ${untrusted.join(', ')}`);

  if (NPM_ID_TOKEN) {
    printTrustCommands(untrusted, npmTokenWorks ? [] : newNames);
  } else {
    console.log('CircleCI gave this job no OIDC token (NPM_ID_TOKEN), so npm cannot trust it. The error is at the start of this step.\n');
  }

  if (!npmTokenWorks) {
    console.error('NPM_TOKEN is not set or no longer works, so npm would refuse those packages. Nothing was published. Rerun this job after the setup.');
    process.exit(1);
  }

  console.log('This time they go out with NPM_TOKEN.\n');
}

for (const [index, { name, version, project }] of pending.entries()) {
  const { status, stdout, stderr } = spawnSync('npx', ['nx', 'run', `${project}:ci-publish-npmjs`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = `${stdout}${stderr}`;
  console.log(output);

  if (status !== 0) {
    if (!output.includes('previously published version')) {
      console.error(`${name}@${version} was not published, and ${pending.length - index - 1} more packages wait behind it. Rerun this job: it skips what is already on npm.`);
      process.exit(1);
    }

    // npm lists a version only after it has scanned it, so a rerun can try one that is already published
    console.log(`${name}@${version} was already published. npm lists it once it has scanned it.\n`);
  }
}

console.log(`All ${packages.length} packages are on npm.`);
