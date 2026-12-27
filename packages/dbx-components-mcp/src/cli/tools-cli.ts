/**
 * The MCP tools as shell commands.
 *
 * For agents and scripts that do not have the MCP server: every tool works
 * through `tools call`, and the ones needed most have short forms. The commands
 * use the same tool table as the server, so the answers are the same.
 *
 * The answer goes to stdout and problems go to stderr, so a JSON answer stays
 * parseable in a pipe.
 */
import { cutString } from '@dereekb/util';
import { readAllStdin } from '@dereekb/dbx-cli';
import { loadServerContext } from '../server.js';
import { callDbxTool, createDbxTools } from '../tools/index.js';
import type { DbxTool, ToolResult } from '../tools/types.js';
import { formatToolHelp, parseToolArgs, ToolUsageError } from './tool-args.js';

// MARK: Commands
const BIN_NAME = 'dbx-components-mcp';

/**
 * First words of the commands in this file.
 */
const COMMAND_GROUPS: ReadonlySet<string> = new Set(['search', 'get', 'css', 'ui', 'color', 'tools']);

/**
 * Commands of their own for the tools an agent needs first, or most while it
 * styles a component, and the tool each one calls.
 */
const SHORT_FORMS: ReadonlyMap<string, string> = new Map([
  ['search', 'dbx_search'],
  ['get', 'dbx_get'],
  ['css token', 'dbx_css_token_lookup'],
  ['css class', 'dbx_css_class_lookup'],
  ['ui smell-check', 'dbx_ui_smell_check'],
  ['color smell-check', 'dbx_color_smell_check']
]);

/**
 * Usage of the commands in this file, for the top-level usage of the bin.
 */
export const TOOLS_CLI_USAGE = [
  `  ${BIN_NAME} search encoded array field [--areas css,form]  Search every catalog, or only some areas`,
  `  ${BIN_NAME} get css-token/--dbx-primary-color          Print the entry with an id from the search`,
  `  ${BIN_NAME} css token "muted text"                     Find a design token by intent, value or name`,
  `  ${BIN_NAME} css class dbx-flex-bar                     Find a CSS utility class by name or intent`,
  `  ${BIN_NAME} ui smell-check <file>...                   Check component HTML / SCSS for hand-rolled styles`,
  `  ${BIN_NAME} color smell-check <file>...                Check for repeated inline color configs`,
  `  ${BIN_NAME} tools list [words]                         List the MCP tools`,
  `  ${BIN_NAME} tools call <tool> [words] [--<input> <value>] [--input '<json>' | --input -]`,
  '                                                                Call any MCP tool; add --help for its flags'
].join('\n');

/**
 * Whether the first argument of the bin belongs to {@link runToolsCli}.
 *
 * @param command - The first argument.
 * @returns `true` for `tools` and the first words of the short forms.
 */
export function isToolsCliCommand(command: string): boolean {
  return COMMAND_GROUPS.has(command);
}

type ToolsCliCommand = { readonly kind: 'usage' } | { readonly kind: 'list'; readonly words: readonly string[] } | { readonly kind: 'call'; readonly tool: string; readonly argv: readonly string[] };

function isHelpFlag(arg: string | undefined): boolean {
  return arg === '--help' || arg === '-h';
}

function readCommand(argv: readonly string[]): ToolsCliCommand {
  const [group, name, ...rest] = argv;
  const oneWordTool = SHORT_FORMS.get(group);
  const shortFormTool = SHORT_FORMS.get(`${group} ${name}`);
  let result: ToolsCliCommand;
  if (oneWordTool !== undefined) {
    result = { kind: 'call', tool: oneWordTool, argv: argv.slice(1) };
  } else if (isHelpFlag(name) || (group === 'tools' && isHelpFlag(rest[0]))) {
    result = { kind: 'usage' };
  } else if (shortFormTool !== undefined) {
    result = { kind: 'call', tool: shortFormTool, argv: rest };
  } else if (group === 'tools' && name === 'list') {
    result = { kind: 'list', words: rest };
  } else if (group === 'tools' && name === 'call' && rest.length > 0) {
    result = { kind: 'call', tool: rest[0], argv: rest.slice(1) };
  } else {
    throw new ToolUsageError(name === 'call' ? 'Which tool? Run `tools list` for their names.' : `Unknown command: ${argv.join(' ')}`);
  }
  return result;
}

// MARK: Tools
const MAX_LISTED_DESCRIPTION_LENGTH = 120;
const MAX_TOOL_SUGGESTIONS = 5;

/**
 * Reduces the ways to write a tool name to one: with or without `dbx_`, with
 * dashes, or with the `mcp__<server>__` prefix an MCP client gives it.
 *
 * @param name - The name as typed or as advertised.
 * @returns The name to compare.
 */
function normalizeToolName(name: string): string {
  return name
    .toLowerCase()
    .replace(/^mcp__.+?__/, '')
    .replaceAll('-', '_')
    .replace(/^dbx_/, '');
}

function findTool(tools: readonly DbxTool[], name: string): DbxTool {
  const wanted = normalizeToolName(name);
  const tool = tools.find((x) => normalizeToolName(x.definition.name) === wanted);
  if (tool === undefined) {
    const words = new Set(wanted.split('_'));
    const nearest = tools
      .map(({ definition }) => ({
        name: definition.name,
        score: normalizeToolName(definition.name)
          .split('_')
          .filter((word) => words.has(word)).length
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.name.length - b.name.length)
      .slice(0, MAX_TOOL_SUGGESTIONS);
    const suggestion = nearest.length > 0 ? ` Nearest: ${nearest.map((x) => x.name).join(', ')}.` : '';
    throw new ToolUsageError(`Unknown tool \`${name}\`.${suggestion} Run \`tools list\` for all ${tools.length}.`);
  }
  return tool;
}

function formatToolList(tools: readonly DbxTool[], words: readonly string[]): string {
  const rows = tools.map(({ definition }) => `${definition.name}  ${cutString((definition.description ?? '').split('\n', 1)[0], MAX_LISTED_DESCRIPTION_LENGTH)}`);
  const matches = rows.filter((row) => words.every((word) => row.toLowerCase().includes(word.toLowerCase())));
  return matches.length > 0 ? matches.join('\n') : `No tool matches \`${words.join(' ')}\`.`;
}

/**
 * Maps a result to an exit code. A lookup that found nothing has answered: some
 * tools mark it as an error for MCP clients, but a shell would report the
 * command as failed.
 *
 * @param result - The result of the tool.
 * @returns `0` when the tool answered, `1` when it reports an error or violations.
 */
function toolResultExitCode(result: ToolResult): number {
  return result.isError === true && result.catalog === undefined ? 1 : 0;
}

// MARK: Entry point
/**
 * Input to {@link runToolsCli}.
 */
export interface RunToolsCliInput {
  /**
   * The arguments of the bin, starting with the command itself (`tools`, `css`, …).
   */
  readonly argv: readonly string[];
  /**
   * Prints an answer to stdout.
   */
  readonly log?: (message: string) => void;
  /**
   * Prints a problem to stderr.
   */
  readonly errorLog?: (message: string) => void;
  /**
   * Loads the tool table. Defaults to every tool of the server, with the config
   * of the current folder.
   */
  readonly loadTools?: () => Promise<readonly DbxTool[]>;
  /**
   * Reads all of stdin, for `--input -`.
   */
  readonly readStdin?: () => Promise<string>;
}

/**
 * Exit code of one {@link runToolsCli} call.
 */
export interface RunToolsCliResult {
  readonly exitCode: number;
}

async function loadAllTools(): Promise<readonly DbxTool[]> {
  const context = await loadServerContext({ quiet: true });
  return createDbxTools(context.tools);
}

/**
 * Runs one shell command against the tool table.
 *
 * Exit codes: `0` when the tool answered, also when nothing matched; `1` when
 * it reports an error or violations; `2` when the command is wrong.
 *
 * @param input - The arguments, plus hooks for output, stdin and the tool table.
 * @returns The exit code. Wrong usage is printed, not thrown.
 */
export async function runToolsCli(input: RunToolsCliInput): Promise<RunToolsCliResult> {
  const { argv, log = console.log, errorLog = console.error, loadTools = loadAllTools, readStdin = readAllStdin } = input;
  let exitCode = 0;
  let help = `${BIN_NAME} --help`;
  try {
    const command = readCommand(argv);
    if (command.kind === 'usage') {
      log(`Usage:\n${TOOLS_CLI_USAGE}`);
    } else if (command.kind === 'list') {
      log(formatToolList(await loadTools(), command.words));
    } else {
      const tools = await loadTools();
      const { definition } = findTool(tools, command.tool);
      const callCommand = [BIN_NAME, ...argv.slice(0, argv.length - command.argv.length)].join(' ');
      help = `${callCommand} --help`;
      const parsed = await parseToolArgs({ definition, argv: command.argv, readStdin });
      if (parsed.kind === 'help') {
        log(formatToolHelp(definition, callCommand));
      } else {
        const result = await callDbxTool(tools, definition.name, parsed.input);
        log(result.content.map((block) => block.text).join('\n\n'));
        exitCode = toolResultExitCode(result);
      }
    }
  } catch (error) {
    if (!(error instanceof ToolUsageError)) {
      throw error;
    }
    errorLog(`${error.message}\nRun \`${help}\` for usage.`);
    exitCode = 2;
  }
  return { exitCode };
}
