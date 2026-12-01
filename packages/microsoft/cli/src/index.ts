import { createOutputCommand, createOutputMiddleware, createPackageRefsDocsCommand, outputError } from '@dereekb/dbx-cli';
import yargs, { type CommandModule } from 'yargs';
import { hideBin } from 'yargs/helpers';
import { AUTH_COMMAND } from './lib/commands/auth.command';
import { CALENDAR_COMMAND } from './lib/commands/calendar.command';
import { CONFIG_COMMAND } from './lib/commands/config.command';
import { FILES_COMMAND } from './lib/commands/files.command';
import { MAIL_COMMAND } from './lib/commands/mail.command';
import { PLANNER_COMMAND } from './lib/commands/planner.command';
import { REQUEST_COMMAND } from './lib/commands/request.command';
import { TEAMS_COMMAND, isMsGraphCliTeamsChatArchiveSearch } from './lib/commands/teams.command';
import { MSGRAPH_CLI_NAME, mergeMsGraphCliOutputConfig, msGraphCliConfigStore, msGraphCliTokenSourceResolver } from './lib/config/cli.config';
import { MSGRAPH_CLI_PACKAGE_REFS } from './lib/docs/msgraph.docs';
import { createMsGraphCliAuthMiddleware } from './lib/middleware/auth.middleware';
import { configureMsGraphCliOutput } from './lib/util/output';

// registers the JWT secret-redaction pattern and the Graph error mapper with @dereekb/dbx-cli
configureMsGraphCliOutput();

const configStore = msGraphCliConfigStore();
const { envVarNames } = msGraphCliTokenSourceResolver();
const loadOutputConfig = async () => (await configStore.loadConfigFile())?.output;

const outputCommand = createOutputCommand({
  cliName: MSGRAPH_CLI_NAME,
  loadOutputConfig,
  mergeOutputConfig: (update) => mergeMsGraphCliOutputConfig(update, configStore),
  clearOutputConfig: () => configStore.updateConfigFile({ output: undefined })
});

/**
 * Graph commands: they need a token source (auth middleware) and support pick/dump output filtering.
 */
const apiCommands: CommandModule[] = [REQUEST_COMMAND, MAIL_COMMAND, CALENDAR_COMMAND, FILES_COMMAND, TEAMS_COMMAND, PLANNER_COMMAND];

/**
 * `docs [topic]`: prints the agent docs @dereekb/microsoft ships under refs/, embedded in this bundle.
 */
const docsCommand = createPackageRefsDocsCommand({ cliName: MSGRAPH_CLI_NAME, refs: MSGRAPH_CLI_PACKAGE_REFS });

/**
 * Config commands: they run without a token source and their output is never filtered.
 */
const configCommands: CommandModule[] = [AUTH_COMMAND, CONFIG_COMMAND, outputCommand, docsCommand];
const configCommandNames = new Set(configCommands.map((cmd) => (cmd.command as string).split(' ')[0]));

const outputMiddleware = createOutputMiddleware({
  cliName: MSGRAPH_CLI_NAME,
  skipCommands: configCommandNames,
  loadOutputConfig,
  saveCommandOutputConfig: async (commandKey, commandConfig) => {
    await mergeMsGraphCliOutputConfig({ commands: { [commandKey]: commandConfig } }, configStore);
  }
});

async function main() {
  try {
    await yargs(hideBin(process.argv))
      .scriptName(MSGRAPH_CLI_NAME)
      .usage('$0 <command> [options]')
      .option('verbose', { alias: 'v', type: 'boolean', default: false, global: true, describe: 'Verbose output' })
      .option('dump-dir', { type: 'string', global: true, describe: 'Directory to save full API responses as JSON files (overrides config)' })
      .option('pick', { type: 'string', global: true, describe: 'Comma-separated fields to include in output; on a collection page it applies to each item in `value` (overrides config)' })
      .option('set-dump-dir', { type: 'string', global: true, describe: 'Save dump directory to config for this command and apply now' })
      .option('set-pick', { type: 'string', global: true, describe: 'Save pick fields to config for this command and apply now' })
      .option('pick-all', { type: 'boolean', global: true, describe: 'Ignore any configured pick filters and return full response data' })
      .option('token-source', { type: 'string', global: true, describe: `Saved token source to use for this run, e.g. dev or prod (overrides ${envVarNames.tokenSource}, ${envVarNames.tokenCommand} and the saved selection)` })
      .middleware([createMsGraphCliAuthMiddleware({ skipCommands: configCommandNames, skip: isMsGraphCliTeamsChatArchiveSearch }), outputMiddleware], true)
      .command(configCommands)
      .command(apiCommands)
      .demandCommand(1, 'Please specify a command. Use --help for available commands.')
      .strict()
      .fail(false)
      .help()
      .alias('help', 'h')
      .version(false)
      .wrap(Math.min(120, process.stdout.columns || 80))
      .parse();
  } catch (e) {
    outputError(e);
    process.exit(1);
  }
}

await main();
