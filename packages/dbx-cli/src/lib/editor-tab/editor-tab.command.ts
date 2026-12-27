import type { Arguments, Argv, CommandModule } from 'yargs';
import { type Maybe, type Milliseconds, MS_IN_SECOND } from '@dereekb/util';
import { type AskEditorTabUserParams, editorTabUserIdentity, onCallInvokeModelParams } from '@dereekb/firebase';
import { DBX_EDITOR_TAB_GONE_CODE, DBX_EDITOR_TAB_NONE_CODE, DBX_EDITOR_TAB_OFF_CODE, DBX_EDITOR_TAB_SILENT_CODE, type DbxEditorTabReply, dbxEditorTabReplyText, type DbxEditorTabRequest } from '@dereekb/util/editor-tab';
import { requireCliContext } from '../context/cli.context';
import { wrapCommandHandler } from '../util/handler';
import { CLI_EXIT_CODE_HANDLER, getOutputOptions } from '../util/output';

/**
 * Default name of the command group that looks into an open editor page.
 */
export const DEFAULT_EDITOR_TAB_COMMAND_NAME = 'editor-tab';

/**
 * Exit code when no page is open that lets an agent look into it.
 */
export const CLI_EXIT_CODE_EDITOR_TAB_NONE = 3;

/**
 * Exit code when a page did not answer in time.
 */
export const CLI_EXIT_CODE_EDITOR_TAB_SILENT = 5;

/**
 * The exit codes of refusals that a script may want to tell apart. Every other refusal is {@link CLI_EXIT_CODE_HANDLER}.
 */
const EDITOR_TAB_REFUSAL_EXIT_CODES: Readonly<Record<string, number>> = {
  [DBX_EDITOR_TAB_NONE_CODE]: CLI_EXIT_CODE_EDITOR_TAB_NONE,
  [DBX_EDITOR_TAB_GONE_CODE]: CLI_EXIT_CODE_EDITOR_TAB_NONE,
  [DBX_EDITOR_TAB_OFF_CODE]: CLI_EXIT_CODE_EDITOR_TAB_NONE,
  [DBX_EDITOR_TAB_SILENT_CODE]: CLI_EXIT_CODE_EDITOR_TAB_SILENT
};

/**
 * Options for {@link buildEditorTabCommand}.
 */
export interface BuildEditorTabCommandOptions {
  /**
   * The group's name. Defaults to {@link DEFAULT_EDITOR_TAB_COMMAND_NAME}.
   */
  readonly commandName?: Maybe<string>;
}

/**
 * Builds the authenticated `editor-tab` group, with which an agent looks into the editor pages that the signed-in person has open.
 *
 * - `editor-tab read`: what is open, selected and not saved.
 * - `editor-tab select [addresses..]`: selects these, the main one last. With none, nothing is selected.
 * - `editor-tab show [proposal]`: draws the page with a proposal. With none, the document again.
 *
 * It asks the app's own server (`editorTabUser`, `invoke`, `ask`), which asks the pages. Only pages of the same person are asked, and only while
 * their switch is on. Nothing here edits a page.
 *
 * It prints text, and with `--json` the {@link DbxEditorTabReply} as it came. What a page answers can hold text that nobody has saved, so it
 * goes to stdout only: `--dump-dir` never writes it to the disk, also when one is saved in the config.
 *
 * Exit codes: 0 done, 1 refused or failed, {@link CLI_EXIT_CODE_EDITOR_TAB_NONE} no open page, 4 the sign-in failed,
 * {@link CLI_EXIT_CODE_EDITOR_TAB_SILENT} no answer in time.
 *
 * `createCli()` registers it when `editorTab` is set. The login needs the scope `model.invoke`.
 *
 * @param options - Optional group name.
 * @returns A yargs `CommandModule` for the group.
 *
 * @example
 * ```typescript
 * runCli({ cliName: 'demo-cli', editorTab: true });
 * // then: demo-cli editor-tab read
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function buildEditorTabCommand(options?: Maybe<BuildEditorTabCommandOptions>): CommandModule {
  const commandName = options?.commandName ?? DEFAULT_EDITOR_TAB_COMMAND_NAME;

  const readCommand: CommandModule = {
    command: 'read',
    describe: 'Print what is open, selected and not saved',
    builder: withEditorTabOptions,
    handler: editorTabHandler(({ document }) => ({ type: 'read', document }))
  };

  const selectCommand: CommandModule = {
    command: 'select [addresses..]',
    describe: 'Select these and bring the main one into view. With none, nothing is selected',
    builder: (yargs: Argv) => withEditorTabOptions(yargs).positional('addresses', { type: 'string', array: true, describe: 'The addresses to select, the main one last' }),
    handler: editorTabHandler(({ document, addresses }) => ({ type: 'select', document, addresses: ([] as unknown[]).concat(addresses ?? []).map(String) }))
  };

  const showCommand: CommandModule = {
    command: 'show [proposal]',
    describe: 'Draw the page as it would be with a proposal. With none, the document again',
    builder: (yargs: Argv) => withEditorTabOptions(yargs).positional('proposal', { type: 'string', describe: 'The id of the pending proposal' }),
    handler: editorTabHandler(({ document, proposal }) => ({ type: 'show', document, proposal }))
  };

  return {
    command: commandName,
    describe: 'Look into the editor pages you have open: what is open, selected and not saved (read, select, show)',
    builder: (yargs: Argv) =>
      yargs
        .command(readCommand)
        .command(selectCommand)
        .command(showCommand)
        .demandCommand(1, `Specify what to do: ${commandName} read, select or show.`)
        .example([
          [`$0 ${commandName} read`, 'What is open, selected and not saved'],
          [`$0 ${commandName} select <address>`, 'Select one thing on the page'],
          [`$0 ${commandName} show <proposal>`, 'Draw the page with a proposal']
        ])
        .epilogue(`A page answers only while its switch is on. Exit codes: 0 done, 1 refused or failed, ${CLI_EXIT_CODE_EDITOR_TAB_NONE} no open page, 4 the sign-in failed, ${CLI_EXIT_CODE_EDITOR_TAB_SILENT} no answer in time.`),
    handler: () => undefined
  };
}

// MARK: Internal
/**
 * What the subcommands read from the command line.
 */
interface EditorTabArguments {
  readonly document?: Maybe<string>;
  readonly tab?: Maybe<string>;
  readonly json?: Maybe<boolean>;
  readonly full?: Maybe<boolean>;
  readonly time?: Maybe<boolean>;
  readonly addresses?: Maybe<string | readonly string[]>;
  readonly proposal?: Maybe<string>;
  // global options of every CLI, which this group does not follow
  readonly dumpDir?: Maybe<string>;
  readonly setDumpDir?: Maybe<string>;
  readonly pick?: Maybe<string>;
  readonly setPick?: Maybe<string>;
}

function withEditorTabOptions(yargs: Argv): Argv {
  return yargs
    .option('document', { type: 'string', requiresArg: true, describe: 'The document it is about. Without it, the one used last' })
    .option('tab', { type: 'string', requiresArg: true, describe: 'The page to ask. Without it, the one used last' })
    .option('json', { type: 'boolean', default: false, describe: 'Print the whole answer as JSON' })
    .option('full', { type: 'boolean', default: false, describe: 'Cut no list and no line of the text' })
    .option('time', { type: 'boolean', default: false, describe: 'Print to stderr how long the question and the whole command took' });
}

/**
 * Makes the handler of a subcommand.
 *
 * @param makeRequest - Makes the request from the arguments.
 * @returns The handler. It ends the process with the code of a refusal.
 */
function editorTabHandler(makeRequest: (argv: EditorTabArguments) => DbxEditorTabRequest): (argv: Arguments) => Promise<void> {
  return async (argv) => {
    let exitCode = 0;

    await wrapCommandHandler(async () => {
      exitCode = await askEditorTab(argv as EditorTabArguments, makeRequest(argv as EditorTabArguments));
    })(argv);

    // out here, since the wrapper above would take a stubbed exit for an error of its own
    if (exitCode !== 0) {
      process.exit(exitCode);
    }
  };
}

/**
 * Asks the open pages through the app's server, and prints what they answer.
 *
 * It never uses `outputResult()`, which writes to the disk when a dump folder is set.
 *
 * @param argv - The arguments.
 * @param request - What to ask.
 * @returns The exit code.
 */
async function askEditorTab(argv: EditorTabArguments, request: DbxEditorTabRequest): Promise<number> {
  const context = requireCliContext();
  const params: AskEditorTabUserParams = { request: JSON.stringify(request), tab: argv.tab };
  const askedAt = performance.now();
  let reply: DbxEditorTabReply;

  if ([argv.dumpDir, argv.setDumpDir, argv.pick, argv.setPick].some((x) => x != null)) {
    process.stderr.write('--dump-dir and --pick do nothing here: what is not saved is never written to the disk.\n');
  }

  try {
    reply = await context.callModel<AskEditorTabUserParams, DbxEditorTabReply>(onCallInvokeModelParams(editorTabUserIdentity, params, 'ask'));
  } finally {
    if (argv.time) {
      process.stderr.write(`Question ${timeText(performance.now() - askedAt)}, whole command ${timeText(process.uptime() * MS_IN_SECOND)}\n`);
    }
  }

  const indent = getOutputOptions().pretty ? 2 : undefined;
  const text = argv.json ? JSON.stringify(reply, null, indent) : dbxEditorTabReplyText(reply, { isFull: argv.full });
  const output = reply.ok || argv.json ? process.stdout : process.stderr;
  output.write(`${text}\n`);

  return reply.ok ? 0 : (EDITOR_TAB_REFUSAL_EXIT_CODES[reply.refusal.code] ?? CLI_EXIT_CODE_HANDLER);
}

function timeText(time: Milliseconds): string {
  return `${Math.round(time)} ms`;
}
