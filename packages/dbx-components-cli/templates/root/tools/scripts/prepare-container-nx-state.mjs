/**
 * Prepares the Nx state a dockerized dev server shares with the host through the `./:/code` bind mount, right before the
 * container launches. Runs on the host while the container is stopped: dbx-claude runs it as
 * `capabilityConfig.docker.options.serve.preLaunch` before every launch and relaunch, and `serve-server.sh` runs it on its
 * plain-docker path.
 *
 * Nx 23 keeps one task DB per machine id in `.nx/workspace-data/` (`<machine-id>-v3.db`): the host's is named for this
 * machine, the container's for its image's machine-id. For every container DB this script:
 *
 * 1. Empties `running_tasks` and `task_invocations`. A killed container leaves rows for its continuous tasks, and the next
 *    container's nx (same pid, command and cwd) takes them for a live process and waits forever ("Waiting for <task> in
 *    another nx process"). The container is stopped, so every row is stale.
 * 2. Copies in the host DB's cache records whose outputs are still on disk, when `nx.json` pins `cacheDirectory` into the
 *    checkout so host and container share `.nx/cache`. Nx only restores an entry its own DB has a `cache_outputs` row for,
 *    so without this the container rebuilds from source everything the host build just cached.
 *
 * It replaces `nx reset --onlyWorkspaceData`, which deletes the whole folder: every task DB (the host's cache records too)
 * and the project-graph and plugin caches, so the container recomputed the graph and rebuilt everything on each launch.
 *
 * Usage: node --disable-warning=ExperimentalWarning tools/scripts/prepare-container-nx-state.mjs [--container <name>] [--dry-run]
 *
 *   --container <name>  change nothing while docker still reports this container running
 *   --dry-run           report what would change without writing
 *
 * Exits 0 on success and on every skip, and 1 when a container DB could be neither cleaned nor removed or its seed failed
 * (dbx-claude then shows a pre-launch warning with these lines; it launches either way).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const LOG_PREFIX = 'prepare-container-nx-state:';
const NX_DB_FILE_PATTERN = /^(.+)-v(\d+)\.db$/;
const BUSY_TIMEOUT_MS = 5000;
const COMMAND_TIMEOUT_MS = 15000;
const REQUIRED_TABLES = ['running_tasks', 'task_invocations', 'task_details', 'cache_outputs'];
const SQLITE_BUSY = 5;
const SQLITE_LOCKED = 6;

const WORKSPACE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// docker-compose.yml passes no NX_* path variables, so the container's nx keeps every DB in the default folder, which the
// bind mount shows the host here.
const CONTAINER_DB_DIR = join(WORKSPACE_ROOT, '.nx', 'workspace-data');

process.exitCode = main();

/**
 * @returns {number} The process exit code.
 */
function main() {
  const { values } = parseArgs({ options: { container: { type: 'string' }, 'dry-run': { type: 'boolean', default: false } } });
  const dryRun = values['dry-run'];
  let exitCode = 0;

  process.chdir(WORKSPACE_ROOT);

  if (values.container != null && isContainerRunning(values.container)) {
    log(`${values.container} is still running; leaving its Nx state alone`);
  } else {
    const hostId = readNxMachineId();
    const dbs = listNxDbs(CONTAINER_DB_DIR);

    if (hostId == null) {
      log('could not read this machine id, so the host Nx DB cannot be told apart from a container one; leaving Nx state alone');
    } else {
      const hostDb = dbs.filter((db) => db.id === hostId).sort((a, b) => b.version - a.version)[0];
      const version = hostDb?.version ?? Math.max(0, ...dbs.map((db) => db.version));
      const containerDbs = dbs.filter((db) => db.id !== hostId && db.version === version);

      if (containerDbs.length === 0) {
        log('no container Nx DB yet (the container creates one on its first launch)');
      } else {
        const seed = loadHostSeed(hostId, version);
        log(seed.note);

        for (const db of containerDbs) {
          if (!prepareContainerDb(db, seed.rows, dryRun)) {
            exitCode = 1;
          }
        }
      }
    }
  }

  return exitCode;
}

/**
 * Nx names its task DB after the machine id its native `machine-uid` reads: the IOPlatformUUID on macOS, then
 * `/var/lib/dbus/machine-id` or `/etc/machine-id` on Linux.
 *
 * @returns {string | null} The id, or null on another platform or when it cannot be read.
 */
function readNxMachineId() {
  let id = null;

  try {
    if (process.platform === 'darwin') {
      const line = execFileSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8', timeout: COMMAND_TIMEOUT_MS })
        .split('\n')
        .find((x) => x.includes('IOPlatformUUID'));
      id = line?.split('=')[1]?.trim().replace(/"/g, '') || null;
    } else if (process.platform === 'linux') {
      for (const path of ['/var/lib/dbus/machine-id', '/etc/machine-id']) {
        if (id == null && existsSync(path)) {
          id = readFileSync(path, 'utf8').trim() || null;
        }
      }
    }
  } catch {
    id = null;
  }

  return id;
}

/**
 * @param {string} dir - The workspace-data folder.
 * @returns {{ name: string, path: string, id: string, version: number }[]} Its Nx task DBs.
 */
function listNxDbs(dir) {
  let names = [];

  try {
    names = readdirSync(dir);
  } catch {
    names = [];
  }

  return names.flatMap((name) => {
    const match = NX_DB_FILE_PATTERN.exec(name);
    return match == null ? [] : [{ name, path: join(dir, name), id: match[1], version: Number(match[2]) }];
  });
}

/**
 * The host's cache records the container may trust: only when the host and the container share one cache folder and keep
 * their DBs side by side in this checkout, and only rows whose outputs are still on disk.
 *
 * @param {string} hostId - This machine's Nx DB id.
 * @param {number} version - The DB schema version suffix.
 * @returns {{ rows: object[], note: string }} The rows to seed and a one-line report.
 */
function loadHostSeed(hostId, version) {
  let result = { rows: [], note: '' };

  try {
    const nx = createRequire(join(WORKSPACE_ROOT, 'package.json'))('nx/src/utils/cache-directory');
    const pinned = typeof nx.readCacheDirectoryProperty === 'function' ? nx.readCacheDirectoryProperty(WORKSPACE_ROOT) : undefined;
    const cacheDir = resolve(nx.cacheDir);
    const dbDir = resolve(typeof nx.sharedDataDirectory === 'function' ? nx.sharedDataDirectory(WORKSPACE_ROOT, 'workspace-data') : nx.workspaceDataDirectory);
    const hostDbPath = join(dbDir, `${hostId}-v${version}.db`);

    if (pinned == null || resolve(WORKSPACE_ROOT, pinned) !== cacheDir || dbDir !== CONTAINER_DB_DIR) {
      result.note = 'nx.json does not pin cacheDirectory into this checkout, so the container has no shared cache to trust; only clearing stale task rows';
    } else if (!existsSync(hostDbPath)) {
      result.note = `no host Nx DB (${hostId}-v${version}.db) yet; nothing to seed`;
    } else {
      const db = new DatabaseSync(hostDbPath, { timeout: BUSY_TIMEOUT_MS });

      try {
        const rows = db.prepare('SELECT co.hash AS hash, co.code AS code, co.size AS size, co.created_at AS createdAt, co.accessed_at AS accessedAt, td.project AS project, td.target AS target, td.configuration AS configuration FROM cache_outputs co JOIN task_details td ON td.hash = co.hash').all();
        const present = rows.filter((row) => existsSync(join(cacheDir, String(row.hash))));
        result = { rows: present, note: `host Nx DB has ${rows.length} cache record(s); ${present.length} still have outputs in ${cacheDir}` };
      } finally {
        db.close();
      }
    }
  } catch (e) {
    result = { rows: [], note: `could not read the host cache records (${e.message}); only clearing stale task rows` };
  }

  return result;
}

/**
 * @param {{ name: string, path: string }} dbFile - A container DB.
 * @param {object[]} seedRows - Host cache records to trust.
 * @param {boolean} dryRun - Report only.
 * @returns {boolean} False when the DB could be neither cleaned nor removed.
 */
function prepareContainerDb(dbFile, seedRows, dryRun) {
  let ok = true;
  let db = null;

  try {
    // A dry run opens read-only, so not even the checkpoint SQLite runs when the last connection closes touches the files.
    db = new DatabaseSync(dbFile.path, { timeout: BUSY_TIMEOUT_MS, readOnly: dryRun });
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => String(row.name))
    );

    if (!REQUIRED_TABLES.every((table) => tables.has(table))) {
      log(`${dbFile.name}: not the Nx task DB schema this script knows; left alone`);
    } else if (String(Object.values(db.prepare('PRAGMA quick_check').get())[0]) !== 'ok') {
      db.close();
      db = null;
      ok = removeDb(dbFile, 'it failed its integrity check', dryRun);
    } else {
      const count = (table) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);
      const runningTasks = count('running_tasks');
      const invocations = count('task_invocations');
      const known = new Set(
        db
          .prepare('SELECT hash FROM cache_outputs')
          .all()
          .map((row) => String(row.hash))
      );
      const added = seedRows.filter((row) => !known.has(String(row.hash))).length;
      let seeded = true;

      if (!dryRun) {
        // The critical step on its own: an error here leaves the container to deadlock, so it reaches the catch below.
        db.exec('BEGIN IMMEDIATE');
        db.exec('DELETE FROM running_tasks');
        db.exec('DELETE FROM task_invocations');
        db.exec('COMMIT');

        // Best effort: a failure costs this launch its cache hits, not the DB, and is reported through the exit code.
        seeded = seedCacheRows(db, dbFile, seedRows);
        ok = seeded;
        db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      }

      const verb = dryRun ? 'would clear' : 'cleared';
      const trusted = seeded ? `${dryRun ? 'would trust' : 'trusted'} ${added} more host cache entr${added === 1 ? 'y' : 'ies'}` : 'trusted no host cache entries';
      log(`${dbFile.name}: ${verb} ${runningTasks} running task row(s) and ${invocations} invocation row(s); ${trusted}`);
    }
  } catch (e) {
    const code = Number(e?.errcode) & 0xff;

    if (code === SQLITE_BUSY || code === SQLITE_LOCKED) {
      log(`${dbFile.name}: locked (${e.message}); left alone. Is a container still using it?`);
      ok = false;
    } else {
      if (db?.isOpen) {
        db.close();
      }

      db = null;
      ok = removeDb(dbFile, e.message, dryRun);
    }
  } finally {
    // node:sqlite throws on a second close().
    if (db?.isOpen) {
      db.close();
    }
  }

  return ok;
}

/**
 * Copies the host's cache records into a container DB in one transaction. `task_details` goes first: `cache_outputs.hash`
 * references it, and node:sqlite enforces foreign keys. An existing row keeps the later `accessed_at`, so the container
 * never evicts an entry earlier than the host would.
 *
 * @param {DatabaseSync} db - The open container DB.
 * @param {{ name: string }} dbFile - The container DB, for the log.
 * @param {object[]} seedRows - Host cache records to trust.
 * @returns {boolean} False when the copy failed (rolled back; the DB is kept).
 */
function seedCacheRows(db, dbFile, seedRows) {
  let ok = true;

  if (seedRows.length > 0) {
    try {
      db.exec('BEGIN IMMEDIATE');

      const insertDetails = db.prepare('INSERT OR IGNORE INTO task_details (hash, project, target, configuration) VALUES (?, ?, ?, ?)');
      const upsertOutput = db.prepare('INSERT INTO cache_outputs (hash, code, size, created_at, accessed_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(hash) DO UPDATE SET accessed_at = MAX(COALESCE(accessed_at, excluded.accessed_at), COALESCE(excluded.accessed_at, accessed_at))');

      for (const row of seedRows) {
        insertDetails.run(row.hash, row.project, row.target, row.configuration ?? null);
        upsertOutput.run(row.hash, row.code, row.size, row.createdAt, row.accessedAt);
      }

      db.exec('COMMIT');
    } catch (e) {
      // SQLite already rolled back on some errors; a ROLLBACK with no transaction open would throw.
      if (db.isTransaction) {
        db.exec('ROLLBACK');
      }

      log(`${dbFile.name}: could not copy the host cache records (${e.message}); the container builds without them this launch`);
      ok = false;
    }
  }

  return ok;
}

/**
 * Removes a container DB the script cannot use, so the container starts with a fresh one (it then builds without the host
 * cache once) instead of failing on it.
 *
 * @param {{ name: string, path: string }} dbFile - The container DB.
 * @param {string} reason - Why.
 * @param {boolean} dryRun - Report only.
 * @returns {boolean} False when it could not be removed.
 */
function removeDb(dbFile, reason, dryRun) {
  let ok = true;

  if (dryRun) {
    log(`${dbFile.name}: would remove it (${reason})`);
  } else {
    try {
      for (const suffix of ['', '-wal', '-shm']) {
        rmSync(dbFile.path + suffix, { force: true });
      }

      log(`${dbFile.name}: removed (${reason}); the container starts with a fresh DB`);
    } catch (e) {
      log(`${dbFile.name}: could not remove it (${e.message})`);
      ok = false;
    }
  }

  return ok;
}

/**
 * @param {string} name - The container name.
 * @returns {boolean} Whether docker reports it running (false when docker cannot be asked).
 */
function isContainerRunning(name) {
  let running = false;

  try {
    const out = execFileSync('docker', ['ps', '--filter', `name=^${name}$`, '--format', '{{.Names}}'], { encoding: 'utf8', timeout: COMMAND_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'ignore'] });
    running = out
      .split('\n')
      .map((x) => x.trim())
      .includes(name);
  } catch (e) {
    log(`could not ask docker whether ${name} is running (${e.message}); continuing`);
  }

  return running;
}

/**
 * @param {string} message - One line for the serve log or terminal.
 */
function log(message) {
  console.log(`${LOG_PREFIX} ${message}`);
}
