/**
 * Fails when a built CLI takes too long to start.
 *
 * Runs `node <entry> --version` — a command that needs no auth, no network and no manifest, so what
 * it costs is the price EVERY command of that CLI pays — and applies two checks:
 *
 * 1. No package with a huge `exports` map is loaded from `node_modules`. This is the cause behind the
 *    one real regression so far, and it is deterministic. Node's ESM resolver calls
 *    `getPackageScopeConfig` for every resolve it has not cached, and in Node 24 that JSON-parses the
 *    owning package's whole `exports` map each time (lib/internal/modules/package_json_reader.js: the
 *    lazy `exports` getter is enumerable, and `getPackageScopeConfig` spreads the object holding it).
 *    `date-fns` 4 declares 741 entries (138 KB) and its barrel is 304 modules, so one
 *    `import { addDays } from 'date-fns'` left external in a bundle costs seconds of CPU. Bundling the
 *    package (`thirdParty: true`) removes the resolves altogether.
 * 2. Startup CPU time stays within a multiple of a bare `node -e 0`. CPU time and not wall time,
 *    because wall time on a loaded machine measures the other processes; a multiple and not a number of
 *    milliseconds, so the budget holds on a laptop and a throttled laptop. A CI container needs its own:
 *    the same bundle that costs 14x on a laptop costs 24x to 26x on CircleCI, where a bare start is about
 *    as fast but evaluating the bundle is not. The regression above cost about 4x the whole startup, so
 *    both budgets catch it.
 *
 * Usage: node tools/scripts/check-cli-startup.mjs <entry.js> [--max-ratio=20, or 35 when CI=true] [--runs=5]
 *
 * Exits non-zero and says which check failed. The numbers are printed either way.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * An `exports` map past this many bytes of JSON makes each ESM resolve inside the package visibly slow.
 */
const HEAVY_EXPORTS_BYTES = 32 * 1024;

const DEFAULT_MAX_RATIO = process.env.CI === 'true' ? 35 : 20;
const DEFAULT_RUNS = 5;

/**
 * Preloaded into each measured process: reports its own CPU time on fd 3 as it exits. `spawnSync` does
 * not expose the child's resource usage.
 */
const CPU_PROBE = `import { writeSync } from 'node:fs'; process.on('exit', () => { const { user, system } = process.cpuUsage(); writeSync(3, JSON.stringify((user + system) / 1000)); });`;

/**
 * Preloaded into one unmeasured process: reports every file-backed module URL it loads on fd 3.
 */
const MODULES_PROBE = `import { writeSync } from 'node:fs'; import { registerHooks } from 'node:module'; const urls = []; registerHooks({ load(url, context, nextLoad) { if (url.startsWith('file:')) { urls.push(url); } return nextLoad(url, context); } }); process.on('exit', () => writeSync(3, JSON.stringify(urls)));`;

function parseArgs(argv) {
  const options = { entry: undefined, maxRatio: DEFAULT_MAX_RATIO, runs: DEFAULT_RUNS };

  for (const arg of argv) {
    const [name, value] = arg.split('=');

    if (name === '--max-ratio') {
      options.maxRatio = Number(value);
    } else if (name === '--runs') {
      options.runs = Number(value);
    } else if (!arg.startsWith('--') && options.entry == null) {
      options.entry = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.entry == null || !(options.maxRatio > 0) || !(options.runs >= 1)) {
    throw new Error(`Usage: node tools/scripts/check-cli-startup.mjs <entry.js> [--max-ratio=${DEFAULT_MAX_RATIO}] [--runs=5]`);
  }

  return options;
}

function runProbe(probe, nodeArgs) {
  const child = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(probe)}`, ...nodeArgs], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });

  if (child.status !== 0) {
    throw new Error(`node ${nodeArgs.join(' ')} exited with ${child.status ?? child.signal}:\n${child.stderr || child.stdout}`);
  }

  return JSON.parse(child.output[3]);
}

/**
 * The fastest of several runs: noise only ever adds time.
 */
function minCpuMs(nodeArgs, runs) {
  return Math.min(...Array.from({ length: runs }, () => runProbe(CPU_PROBE, nodeArgs)));
}

/**
 * Groups the loaded modules that live in `node_modules` by the package that owns them.
 */
function loadedPackages(urls) {
  const packages = new Map();

  for (const url of urls) {
    const path = fileURLToPath(url);
    const match = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(path);

    if (match != null) {
      const root = match[1];
      const entry = packages.get(root) ?? { root, modules: 0 };
      entry.modules += 1;
      packages.set(root, entry);
    }
  }

  return [...packages.values()].map((x) => ({ ...x, ...readPackage(x.root) })).sort((a, b) => b.modules - a.modules);
}

function readPackage(root) {
  const path = join(root, 'package.json');
  const json = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
  return { name: json.name ?? root, exportsBytes: json.exports == null ? 0 : JSON.stringify(json.exports).length };
}

const { entry, maxRatio, runs } = parseArgs(process.argv.slice(2));

if (!existsSync(entry)) {
  throw new Error(`${entry} does not exist — build the CLI first (from ${dirname(entry)}).`);
}

const failures = [];
const packages = loadedPackages(runProbe(MODULES_PROBE, [entry, '--version']));
const heavyPackages = packages.filter((x) => x.exportsBytes > HEAVY_EXPORTS_BYTES);
const externalModules = packages.reduce((sum, x) => sum + x.modules, 0);

for (const { name, modules, exportsBytes } of heavyPackages) {
  failures.push(`${name} is loaded from node_modules (${modules} modules) and declares a ${Math.round(exportsBytes / 1024)} KB exports map, which Node re-parses on every resolve inside it. Bundle it: set "thirdParty": true on the CLI's esbuild target, and keep it out of "external".`);
}

const baselineMs = minCpuMs(['-e', '0'], runs);
const cliMs = minCpuMs([entry, '--version'], runs);
const ratio = cliMs / baselineMs;

console.log(`${entry} --version: ${cliMs.toFixed(0)} ms CPU, ${ratio.toFixed(1)}x a bare node start (${baselineMs.toFixed(0)} ms); budget ${maxRatio}x; fastest of ${runs} runs`);
console.log(
  `modules loaded from node_modules: ${externalModules}${
    packages.length
      ? ` (${packages
          .slice(0, 6)
          .map((x) => `${x.name} ${x.modules}`)
          .join(', ')})`
      : ''
  }`
);

if (ratio > maxRatio) {
  failures.push(`startup CPU is ${ratio.toFixed(1)}x a bare node start, over the ${maxRatio}x budget. Profile it: node --cpu-prof ${entry} --version`);
}

if (failures.length > 0) {
  console.error(`\nCLI startup check FAILED:\n${failures.map((x) => `  - ${x}`).join('\n')}`);
  process.exitCode = 1;
} else {
  console.log('CLI startup check passed.');
}
