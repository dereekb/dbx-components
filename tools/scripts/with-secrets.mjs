/**
 * Runs a command with the secrets declared in `secretspec.toml` set in its environment, so local runs need no `.env.local`.
 *
 *   node tools/scripts/with-secrets.mjs -- <command> [args...]
 *
 * Values are read on the host from the developer's own SecretSpec provider and are never written to disk or printed. A
 * variable that is already set in the shell wins over the provider.
 *
 * The child also gets `SECRETS_ENV_NAMES`, the space separated names that resolved, so a docker wrapper can forward each one
 * with `-e NAME` (name only, which keeps the value out of the process list). It is always set, so a script can use it to tell
 * that it has already been re-run through here.
 *
 * Opt-in: with no manifest, no `secretspec` install or no provider configured, the command runs unchanged. A configured
 * provider that fails (e.g. a locked vault) stops the command instead of falling back to placeholder values.
 *
 * Choose a provider per machine with `~/.config/secretspec/config.toml` or `SECRETSPEC_PROVIDER`.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { constants, homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const separatorIndex = process.argv.indexOf('--');
const [command, ...args] = separatorIndex === -1 ? [] : process.argv.slice(separatorIndex + 1);

if (!command) {
  console.error('Usage: node tools/scripts/with-secrets.mjs -- <command> [args...]');
  process.exit(1);
}

function loadSdk() {
  let result;

  try {
    result = createRequire(import.meta.url)('secretspec');
  } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') {
      throw e;
    }
  }

  return result;
}

function isProviderConfigured() {
  const configHome = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return Boolean(process.env.SECRETSPEC_PROVIDER) || existsSync(join(configHome, 'secretspec', 'config.toml'));
}

function resolveSecrets() {
  const enabled = isProviderConfigured() && existsSync(resolve(workspaceRoot, 'secretspec.toml'));
  const sdk = enabled ? loadSdk() : undefined;
  const result = {};

  if (enabled && !sdk) {
    console.error('with-secrets: a SecretSpec provider is configured but the secretspec package is not installed. Run npm install.');
  }

  if (sdk) {
    process.chdir(workspaceRoot);

    try {
      const resolved = sdk.SecretSpec.builder()
        .withProfile(process.env.SECRETSPEC_PROFILE || 'local')
        .withReason(process.env.SECRETSPEC_REASON || `local run of ${command}`)
        .load();

      for (const [name, secret] of Object.entries(resolved.secrets)) {
        result[name] = process.env[name] || secret.get();
      }
    } catch (e) {
      console.error(`with-secrets: ${e.message}`);
      process.exit(1);
    }
  }

  return result;
}

const originalCwd = process.cwd();
const secrets = resolveSecrets();
const names = Object.keys(secrets);

if (names.length) {
  console.error(`with-secrets: loaded ${names.join(', ')}`);
}

const child = spawn(command, args, {
  cwd: originalCwd,
  stdio: 'inherit',
  env: { ...process.env, ...secrets, SECRETS_ENV_NAMES: names.join(' ') }
});

// The terminal delivers Ctrl+C to the child too; wait for it to finish its own shutdown.
process.on('SIGINT', () => {});
process.on('SIGTERM', () => child.kill('SIGTERM'));

child.on('error', (e) => {
  console.error(`with-secrets: could not run ${command}: ${e.message}`);
  process.exit(1);
});
child.on('exit', (code, signal) => process.exit(signal ? 128 + constants.signals[signal] : (code ?? 1)));
