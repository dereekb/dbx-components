import { outputError } from '@dereekb/dbx-cli';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { AUTH_COMMAND } from './lib/commands/auth.command';
import { TWITCH_CLI_NAME } from './lib/config/cli.config';

async function main() {
  try {
    await yargs(hideBin(process.argv))
      .scriptName(TWITCH_CLI_NAME)
      .usage('$0 <command> [options]')
      .command(AUTH_COMMAND)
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
