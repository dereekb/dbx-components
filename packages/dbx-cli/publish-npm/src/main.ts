/**
 * `dbx-cli-publish-npm`: publishes a release to npm, every package whose project.json has a `ci-publish-npmjs` target. A CircleCI
 * job runs it from the workspace root, after the build.
 *
 * npm authorizes each package on its own. Either npm trusts this CircleCI job for the package (trusted publishing: npm swaps the
 * job's OIDC token, NPM_ID_TOKEN, for a short-lived publish token), or the publish needs NPM_TOKEN, which npm plans to turn off on
 * 2027-02-28. So this asks npm about every package before it publishes the first one, and publishes nothing when npm would refuse
 * one of them.
 *
 * Packages go out in dependency order and a version that is already on npm is skipped, so a job that failed part way can run again.
 *
 * Setup, and what a new package needs: packages/dbx-cli/refs/npm-publish/REF.md
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { type Maybe } from '@dereekb/util';

const PUBLISH_TARGET = 'ci-publish-npmjs';
const SETUP_DOCS = 'node_modules/@dereekb/dbx-cli/refs/npm-publish/REF.md';

const USAGE = `dbx-cli-publish-npm

Publishes every package whose project.json has a "${PUBLISH_TARGET}" target, dependencies first. Run it from the workspace root of a
CircleCI job, after the build. On a machine that is logged in to npm it publishes for real.

Optional:
  --packages-dir=<path>   The folder that holds the package folders (default: packages).
  --dist-dir=<path>       The folder that holds the built packages, under the same folder names (default: dist/<packages-dir>).
  --version-file=<path>   The JSON file whose "version" is the release version (default: package.json).
  --help                  Print this.

Environment:
  NPM_ID_TOKEN            The job's OIDC token for npm (audience npm:registry.npmjs.org).
  NPM_TOKEN               Only for packages npm does not trust the job for yet.

Setup: ${SETUP_DOCS}.`;

const { NPM_ID_TOKEN, NPM_TOKEN, npm_config_registry: REGISTRY = 'https://registry.npmjs.org/' } = process.env;

interface PublishNpmConfig {
  readonly packagesDir: string;
  readonly distDir: string;
  readonly versionFile: string;
}

interface ProjectJson {
  readonly name?: string;
  readonly targets?: Readonly<Record<string, unknown>>;
}

interface PackageJson {
  readonly name: string;
  readonly version: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

interface ReleasePackage {
  readonly name: string;
  readonly version: string;
  /**
   * The nx project that publishes it.
   */
  readonly project: string;
  /**
   * Names of the packages it depends on, in this release or not.
   */
  readonly needs: readonly string[];
}

interface AskNpmParams {
  readonly path: string;
  readonly token?: Maybe<string>;
  /**
   * Defaults to GET.
   */
  readonly method?: 'GET' | 'POST';
}

interface PublishPlan {
  /**
   * The packages that are not on npm yet at this version, dependencies first.
   */
  readonly pending: readonly ReleasePackage[];
  /**
   * Names of the pending packages npm does not trust this job for.
   */
  readonly untrusted: readonly string[];
  /**
   * Names of the untrusted packages that are not on npm at any version.
   */
  readonly newNames: readonly string[];
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/**
 * Reads the built packages of this release, each one after the packages it needs.
 *
 * @param config - Where the packages, their builds and the release version are.
 * @returns The packages in the order to publish them.
 * @throws {Error} When there is nothing to publish, or a package is not ready for this release.
 */
function readPackages(config: PublishNpmConfig): readonly ReleasePackage[] {
  const { packagesDir, distDir, versionFile } = config;
  const { version: release } = readJson<PackageJson>(versionFile);
  const packages = new Map<string, ReleasePackage>();

  for (const dir of readdirSync(packagesDir)) {
    const projectPath = `${packagesDir}/${dir}/project.json`;
    const project = existsSync(projectPath) ? readJson<ProjectJson>(projectPath) : undefined;

    if (project?.targets?.[PUBLISH_TARGET]) {
      const { name, version, dependencies, peerDependencies } = readJson<PackageJson>(`${distDir}/${dir}/package.json`);

      if (version !== release) {
        throw new Error(`${distDir}/${dir} is version ${version}, but this release is ${release}. Nothing was published.`);
      }

      if (!project.name) {
        throw new Error(`${projectPath} has no "name", so nx cannot be told to publish it. Nothing was published.`);
      }

      packages.set(name, { name, version, project: project.name, needs: Object.keys({ ...dependencies, ...peerDependencies }) });
    }
  }

  if (packages.size === 0) {
    throw new Error(`No project.json in ${packagesDir}/* has a "${PUBLISH_TARGET}" target. Nothing was published. Is --packages-dir right?`);
  }

  const ordered: ReleasePackage[] = [];
  const visited = new Set<ReleasePackage>();

  function visit(name: string): void {
    const pkg = packages.get(name);

    if (pkg && !visited.has(pkg)) {
      visited.add(pkg);
      pkg.needs.forEach(visit);
      ordered.push(pkg);
    }
  }

  packages.forEach((pkg) => visit(pkg.name));
  return ordered;
}

/**
 * Asks the registry a yes or no question.
 *
 * @param params - The path to ask for, and the token to ask with.
 * @returns Whether npm said yes.
 * @throws {Error} When npm cannot answer right now.
 */
async function askNpm(params: AskNpmParams): Promise<boolean> {
  const { path, token, method = 'GET' } = params;
  const response = await fetch(new URL(path, REGISTRY), { method, headers: token ? { authorization: `Bearer ${token}` } : {} });

  if (response.status === 429 || response.status >= 500) {
    throw new Error(`npm answered ${response.status} for ${path}. Nothing was published. Rerun this job.`);
  }

  // read and dropped: the answer to a token exchange holds a publish token
  await response.arrayBuffer();
  return response.ok;
}

/**
 * Asks npm which packages still have to go out, and which of those it would refuse from this job.
 *
 * @param packages - The packages of this release.
 * @returns What is left to publish.
 */
async function planPublish(packages: readonly ReleasePackage[]): Promise<PublishPlan> {
  const pending: ReleasePackage[] = [];
  const untrusted: string[] = [];
  const newNames: string[] = [];

  for (const pkg of packages) {
    const path = pkg.name.replace('/', '%2f');

    if (!(await askNpm({ path: `${path}/${pkg.version}` }))) {
      pending.push(pkg);

      if (!(await askNpm({ path: `-/npm/v1/oidc/token/exchange/package/${path}`, method: 'POST', token: NPM_ID_TOKEN }))) {
        untrusted.push(pkg.name);

        if (!(await askNpm({ path: `${path}/latest` }))) {
          newNames.push(pkg.name);
        }
      }
    }
  }

  return { pending, untrusted, newNames };
}

/**
 * Prints the commands that make npm trust this job. The ids come from the job's own OIDC token, so there is nothing to look up.
 *
 * @param idToken - The job's OIDC token. Only its ids are printed.
 * @param untrusted - Names of the packages to trust the job for.
 * @param newNames - Names that have to be created on npm first.
 */
function printTrustCommands(idToken: string, untrusted: readonly string[], newNames: readonly string[]): void {
  const claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString()) as Record<string, unknown>;
  const claim = (key: string) => claims[`oidc.circleci.com/${key}`];
  const contextIds = (claim('context-ids') ?? []) as readonly string[];
  const flags = [`--org-id ${claim('org-id')}`, `--project-id ${claim('project-id')}`, `--pipeline-definition-id ${claim('pipeline-definition-id')}`, `--vcs-origin ${claim('vcs-origin')}`, ...contextIds.map((id) => `--context-id ${id}`), '--allow-publish --yes'];

  console.log('To set that up, run this on your machine with npm 11.15 or later, after `npm login`. npm drops a setup that has not published within 48 hours, so run it just before the publish it is for.\n');

  if (newNames.length > 0) {
    console.log('These names are not on npm yet. Create them, then wait about 5 minutes for npm to scan them:\n');
    newNames.forEach((name) => console.log(`  dir=$(mktemp -d) && echo '{"name":"${name}","version":"0.0.0"}' > "$dir/package.json" && npm publish "$dir" --access public`));
    console.log('\nThen trust this job:\n');
  }

  console.log(`  for name in ${untrusted.join(' ')}; do npm trust circleci "$name" ${flags.join(' ')}; sleep 2; done\n`);

  if (contextIds.length === 0) {
    console.log(`This job has no CircleCI context, so that command would let every branch of this project publish. Add a restricted context first: ${SETUP_DOCS}.\n`);
  }
}

/**
 * Explains what npm does not trust this job for, and checks that NPM_TOKEN can stand in.
 *
 * @param plan - What is left to publish.
 * @returns Whether every untrusted package can still go out, with NPM_TOKEN.
 */
async function canPublishUntrusted(plan: PublishPlan): Promise<boolean> {
  const { untrusted, newNames } = plan;
  const npmTokenWorks = Boolean(NPM_TOKEN) && (await askNpm({ path: '-/whoami', token: NPM_TOKEN }));

  console.log(`\nnpm does not trust this job for: ${untrusted.join(', ')}`);

  if (NPM_ID_TOKEN) {
    printTrustCommands(NPM_ID_TOKEN, untrusted, npmTokenWorks ? [] : newNames);
  } else {
    console.log('CircleCI gave this job no OIDC token (NPM_ID_TOKEN), so npm cannot trust it. The error is at the start of this step.\n');
  }

  if (npmTokenWorks) {
    console.log('This time they go out with NPM_TOKEN.\n');
  } else {
    console.error('NPM_TOKEN is not set or no longer works, so npm would refuse those packages. Nothing was published. Rerun this job after the setup.');
  }

  return npmTokenWorks;
}

/**
 * Publishes the packages one at a time, and stops at the first one that fails.
 *
 * @param pending - The packages to publish, dependencies first.
 * @returns Whether all of them are on npm.
 */
function publishPackages(pending: readonly ReleasePackage[]): boolean {
  let published = true;

  for (const [index, { name, version, project }] of pending.entries()) {
    const { status, stdout, stderr } = spawnSync('npx', ['nx', 'run', `${project}:${PUBLISH_TARGET}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const output = `${stdout}${stderr}`;
    console.log(output);

    if (status !== 0) {
      if (!output.includes('previously published version')) {
        console.error(`${name}@${version} was not published, and ${pending.length - index - 1} more packages wait behind it. Rerun this job: it skips what is already on npm.`);
        published = false;
        break;
      }

      // npm lists a version only after it has scanned it, so a rerun can try one that is already published
      console.log(`${name}@${version} was already published. npm lists it once it has scanned it.\n`);
    }
  }

  return published;
}

async function publishRelease(config: PublishNpmConfig): Promise<boolean> {
  const packages = readPackages(config);
  const plan = await planPublish(packages);
  const { pending, untrusted } = plan;

  console.log(`${packages.length} packages: ${packages.length - pending.length} already on npm, ${pending.length - untrusted.length} trusted, ${untrusted.length} not trusted yet.`);

  const published = (untrusted.length === 0 || (await canPublishUntrusted(plan))) && publishPackages(pending);

  if (published) {
    console.log(`All ${packages.length} packages are on npm.`);
  }

  return published;
}

try {
  const { values } = parseArgs({
    options: {
      'packages-dir': { type: 'string', default: 'packages' },
      'dist-dir': { type: 'string' },
      'version-file': { type: 'string', default: 'package.json' },
      help: { type: 'boolean', default: false }
    }
  });

  if (values.help) {
    console.log(USAGE);
  } else {
    const packagesDir = values['packages-dir'];
    const published = await publishRelease({ packagesDir, distDir: values['dist-dir'] ?? `dist/${packagesDir}`, versionFile: values['version-file'] });
    process.exitCode = published ? 0 : 1;
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
