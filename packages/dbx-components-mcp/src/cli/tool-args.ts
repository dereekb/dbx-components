/**
 * Turns shell arguments into the input of a tool.
 *
 * The flags of a tool are not declared anywhere: they are read from its
 * `inputSchema`, so every tool the server registers can be called from a shell
 * without more wiring. See `tools-cli.ts` for the commands.
 */
import { parseArgs, type ParseArgsConfig } from 'node:util';
import type { Tool } from '@modelcontextprotocol/server';
import { camelOrPascalToScreamingSnake, type Maybe } from '@dereekb/util';

// MARK: Tool inputs
/**
 * How the text of a flag becomes the value of an input.
 *
 * - `text`: as it is.
 * - `number` / `boolean`: converted.
 * - `list`: an array of strings, one per repeated flag.
 * - `json`: parsed. Used for objects, arrays of objects and unions.
 */
export type ToolInputKind = 'text' | 'number' | 'boolean' | 'list' | 'json';

/**
 * One input of a tool, as a shell flag.
 */
export interface ToolInput {
  /**
   * Name of the input in the tool's schema, e.g. `scssPath`. Also accepted as a flag.
   */
  readonly name: string;
  /**
   * The flag without its dashes, e.g. `scss-path`.
   */
  readonly flag: string;
  readonly kind: ToolInputKind;
  readonly required: boolean;
  readonly description: string;
  /**
   * The accepted values, when the schema lists them.
   */
  readonly options?: Maybe<readonly string[]>;
}

/**
 * The parts of a JSON schema property that decide how its flag is read.
 */
interface ToolInputSchemaProperty {
  readonly type?: string;
  readonly description?: string;
  readonly enum?: readonly string[];
  readonly items?: { readonly type?: string };
}

function toolInputKind(property: ToolInputSchemaProperty): ToolInputKind {
  let result: ToolInputKind;
  switch (property.type) {
    case 'string':
      result = 'text';
      break;
    case 'number':
    case 'integer':
      result = 'number';
      break;
    case 'boolean':
      result = 'boolean';
      break;
    case 'array':
      result = property.items?.type === 'string' ? 'list' : 'json';
      break;
    default:
      result = 'json';
  }
  return result;
}

/**
 * Reads the inputs of a tool from its schema.
 *
 * @param definition - The tool as advertised in `tools/list`.
 * @returns The inputs, in schema order.
 */
export function readToolInputs(definition: Tool): readonly ToolInput[] {
  const properties = (definition.inputSchema.properties ?? {}) as Readonly<Record<string, ToolInputSchemaProperty>>;
  const required = new Set(definition.inputSchema.required);
  return Object.entries(properties).map(([name, property]) => ({
    name,
    flag: camelOrPascalToScreamingSnake(name).toLowerCase().replaceAll('_', '-'),
    kind: toolInputKind(property),
    required: required.has(name),
    description: property.description ?? '',
    options: property.enum
  }));
}

// MARK: Plain words
/**
 * Picks the input that words without a flag belong to.
 */
interface PlainWordsRule {
  /**
   * Completes the help sentence `Words without a flag are …`.
   */
  readonly help: string;
  /**
   * @param text - The words, joined by spaces.
   * @returns The name of the input they fill.
   */
  readonly pickInput: (text: string) => string;
}

/**
 * Text that is a CSS value or the name of a variable, and not a description of one.
 */
const CSS_VALUE_PATTERN = /^(?:#|--|\$|var\(|rgba?\(|hsla?\(|\.?\d)/i;

/**
 * One word with a dot or a dash, e.g. `.truncate` or `dbx-flex-bar`.
 */
const CSS_CLASS_NAME_PATTERN = /^[^\s.-]*[.-]\S*$/;

/**
 * Rules of the tools whose schema has no single required text input to go by.
 */
const PLAIN_WORDS_RULES: Readonly<Record<string, PlainWordsRule>> = {
  dbx_css_token_lookup: { help: 'the `--value` when they look like a CSS value or a variable name, else the `--intent`', pickInput: (text) => (CSS_VALUE_PATTERN.test(text) ? 'value' : 'intent') },
  dbx_css_class_lookup: { help: 'the `--name` when they are one word with a dot or a dash, else the `--intent`', pickInput: (text) => (CSS_CLASS_NAME_PATTERN.test(text) ? 'name' : 'intent') },
  dbx_ui_smell_check: { help: 'file `--paths`', pickInput: () => 'paths' },
  dbx_color_smell_check: { help: 'file `--paths`', pickInput: () => 'paths' },
  dbx_explain_rule: { help: 'the `--code`', pickInput: () => 'code' }
};

function plainWordsRule(definition: Tool, inputs: readonly ToolInput[]): Maybe<PlainWordsRule> {
  const requiredTexts = inputs.filter((input) => input.required && input.kind === 'text');
  const [onlyText] = requiredTexts;
  return PLAIN_WORDS_RULES[definition.name] ?? (requiredTexts.length === 1 ? { help: `the \`--${onlyText.flag}\``, pickInput: () => onlyText.name } : undefined);
}

// MARK: Parsing
/**
 * A call that cannot be made because its arguments are wrong. The message is
 * written for the person or agent at the shell.
 */
export class ToolUsageError extends Error {
  override readonly name = 'ToolUsageError';
}

/**
 * Input to {@link parseToolArgs}.
 */
export interface ParseToolArgsInput {
  readonly definition: Tool;
  /**
   * The arguments after the tool's name.
   */
  readonly argv: readonly string[];
  /**
   * Reads all of stdin, for `--input -`.
   */
  readonly readStdin: () => Promise<string>;
}

/**
 * What the arguments ask for: the tool's help, or a call with this input.
 */
export type ParsedToolArgs = { readonly kind: 'help' } | { readonly kind: 'call'; readonly input: Readonly<Record<string, unknown>> };

/**
 * Flags every tool has: its help, and its whole input as JSON.
 */
const COMMON_FLAGS: ReadonlySet<string> = new Set(['help', 'input']);

/**
 * A CSS variable typed as a plain word (`css token --dbx-padding-3`). It looks
 * like a flag, and no tool has a flag with these prefixes.
 */
const CSS_VARIABLE_WORD_PATTERN = /^--(?:dbx|mat|mdc)-/;

/**
 * Reads the arguments of one tool call.
 *
 * Flags win over the same input in `--input`. Strict parsing is off because it
 * refuses a value that starts with dashes (`--value --dbx-padding-3`), so the
 * checks it would do are done here.
 *
 * @param config - The tool, its arguments, and how to read stdin.
 * @returns The input to call the tool with, or a request for its help.
 * @throws {ToolUsageError} When a flag is unknown, has a wrong value, or is missing.
 */
export async function parseToolArgs(config: ParseToolArgsInput): Promise<ParsedToolArgs> {
  const { definition, argv, readStdin } = config;
  const inputs = readToolInputs(definition);
  const { help, json, flags, words } = readTokens(inputs, argv);
  let result: ParsedToolArgs;
  if (help) {
    result = { kind: 'help' };
  } else {
    const jsonText = json === '-' ? await readInputFromStdin(readStdin) : json;
    const input: Record<string, unknown> = jsonText === undefined ? {} : parseJsonInput(jsonText);
    for (const [toolInput, values] of flags) {
      input[toolInput.name] = convertFlagValues(toolInput, values);
    }
    if (words.length > 0) {
      addPlainWords({ definition, inputs, input, words });
    }
    const missing = inputs.filter((x) => x.required && input[x.name] === undefined);
    if (missing.length > 0) {
      throw new ToolUsageError(`Missing ${missing.map(formatFlag).join(' and ')}.`);
    }
    result = { kind: 'call', input };
  }
  return result;
}

interface ReadTokensResult {
  readonly help: boolean;
  /**
   * Text of `--input`.
   */
  readonly json: string | undefined;
  readonly flags: ReadonlyMap<ToolInput, readonly string[]>;
  readonly words: readonly string[];
}

function readTokens(inputs: readonly ToolInput[], argv: readonly string[]): ReadTokensResult {
  const inputsByFlag = new Map(inputs.flatMap((input) => [input.name, input.flag].map((flag) => [flag, input] as const)));
  const options: NonNullable<ParseArgsConfig['options']> = { help: { type: 'boolean', short: 'h' }, input: { type: 'string' } };
  for (const [flag, input] of inputsByFlag) {
    options[flag] = { type: input.kind === 'boolean' ? 'boolean' : 'string' };
  }

  const isKnownFlag = (text: string) => text.startsWith('--') && (inputsByFlag.has(text.slice(2)) || COMMON_FLAGS.has(text.slice(2)));
  const flags = new Map<ToolInput, string[]>();
  const words: string[] = [];
  let help = false;
  let json: string | undefined;
  let openBoolean: ToolInput | undefined;

  const { tokens } = parseArgs({ args: [...argv], options, strict: false, allowPositionals: true, tokens: true });
  for (const token of tokens) {
    const previousBoolean = openBoolean;
    openBoolean = undefined;
    if (token.kind === 'positional') {
      if (previousBoolean !== undefined && (token.value === 'true' || token.value === 'false')) {
        flags.set(previousBoolean, [token.value]); // `--flag false`, which parseArgs reads as a flag and a word
      } else {
        words.push(token.value);
      }
    } else if (token.kind === 'option') {
      const input = inputsByFlag.get(token.name);
      const isBoolean = token.name === 'help' || input?.kind === 'boolean';
      if (input === undefined && !COMMON_FLAGS.has(token.name)) {
        assertIsCssVariableWord(token, inputs);
        words.push(token.rawName);
      } else if (!isBoolean && (token.value === undefined || (!token.inlineValue && isKnownFlag(token.value)))) {
        throw new ToolUsageError(`\`${token.rawName}\` needs a value.`);
      } else if (token.name === 'help') {
        help = true;
      } else if (input === undefined) {
        json = token.value;
      } else {
        flags.set(input, [...(flags.get(input) ?? []), token.value ?? 'true']);
        openBoolean = isBoolean && token.value === undefined ? input : undefined;
      }
    }
  }
  return { help, json, flags, words };
}

function formatFlagNames(flags: readonly string[]): string {
  return flags.map((flag) => `--${flag}`).join(', ');
}

/**
 * Tells a CSS variable that parseArgs took for a flag from a flag that does not exist.
 *
 * @param token - The flag no input goes by.
 * @param token.rawName - The flag as typed.
 * @param token.value - Its inline value, which a variable name cannot have.
 * @param inputs - The inputs of the tool, to name its flags.
 * @throws {ToolUsageError} When the token is not the name of a CSS variable.
 */
function assertIsCssVariableWord(token: { readonly rawName: string; readonly value?: string | undefined }, inputs: readonly ToolInput[]): void {
  if (token.value !== undefined || !CSS_VARIABLE_WORD_PATTERN.test(token.rawName)) {
    const flags = formatFlagNames([...inputs.map((x) => x.flag), ...Array.from(COMMON_FLAGS)]);
    throw new ToolUsageError(`Unknown flag \`${token.rawName}\`. Flags: ${flags}. Put \`--\` before words that start with a dash.`);
  }
}

async function readInputFromStdin(readStdin: () => Promise<string>): Promise<string> {
  try {
    return await readStdin();
  } catch (error) {
    throw new ToolUsageError(`\`--input -\` could not read stdin: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function parseJson(flag: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ToolUsageError(`\`--${flag}\` is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function parseJsonInput(text: string): Record<string, unknown> {
  const value = parseJson('input', text);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ToolUsageError('`--input` must be a JSON object with the inputs of the tool.');
  }
  return { ...value };
}

function convertFlagValues(input: ToolInput, values: readonly string[]): unknown {
  let result: unknown;
  if (input.kind === 'list') {
    result = values;
  } else if (values.length > 1) {
    throw new ToolUsageError(`\`--${input.flag}\` takes one value and was given ${values.length}.`);
  } else {
    result = convertFlagValue(input, values[0]);
  }
  return result;
}

function convertFlagValue(input: ToolInput, value: string): unknown {
  let result: unknown;
  switch (input.kind) {
    case 'number':
      result = Number(value);
      if (value.trim() === '' || Number.isNaN(result)) {
        throw new ToolUsageError(`\`--${input.flag}\` must be a number, not \`${value}\`.`);
      }
      break;
    case 'boolean':
      if (value !== 'true' && value !== 'false') {
        throw new ToolUsageError(`\`--${input.flag}\` must be true or false, not \`${value}\`.`);
      }
      result = value === 'true';
      break;
    case 'json':
      result = parseJson(input.flag, value);
      break;
    default:
      if (input.options && !input.options.includes(value)) {
        throw new ToolUsageError(`\`--${input.flag}\` must be one of ${input.options.join(', ')}, not \`${value}\`.`);
      }
      result = value;
  }
  return result;
}

interface AddPlainWordsInput {
  readonly definition: Tool;
  readonly inputs: readonly ToolInput[];
  /**
   * The input collected so far, which the words are added to.
   */
  readonly input: Record<string, unknown>;
  readonly words: readonly string[];
}

function addPlainWords({ definition, inputs, input, words }: AddPlainWordsInput): void {
  const text = words.join(' ');
  const name = plainWordsRule(definition, inputs)?.pickInput(text);
  const target = inputs.find((x) => x.name === name);
  if (target === undefined) {
    throw new ToolUsageError(`\`${text}\` needs a flag. Flags: ${formatFlagNames(inputs.map((x) => x.flag))}.`);
  }
  const current = input[target.name];
  if (target.kind === 'list') {
    input[target.name] = [...(Array.isArray(current) ? current : []), ...words];
  } else if (current === undefined) {
    input[target.name] = convertFlagValue(target, text);
  } else {
    throw new ToolUsageError(`\`${text}\` is a second value for \`--${target.flag}\`.`);
  }
}

// MARK: Help
const FLAG_VALUE_LABELS: Readonly<Record<ToolInputKind, string>> = {
  text: ' <text>',
  number: ' <number>',
  boolean: '',
  list: ' <text>',
  json: " '<json>'"
};

function formatFlag(input: ToolInput): string {
  return `\`--${input.flag}${FLAG_VALUE_LABELS[input.kind]}\``;
}

/**
 * Renders the help of a tool: how to call it, its description and its flags.
 *
 * @param definition - The tool as advertised in `tools/list`.
 * @param command - The shell command that calls it.
 * @returns The help text.
 */
export function formatToolHelp(definition: Tool, command: string): string {
  const inputs = readToolInputs(definition);
  const words = plainWordsRule(definition, inputs);
  const flagLines = inputs.map((input) => {
    const notes = [input.required ? 'Required.' : '', input.description, input.options ? `One of: ${input.options.join(', ')}.` : '', input.kind === 'list' ? 'Repeat the flag for more values.' : ''];
    return `  --${input.flag}${FLAG_VALUE_LABELS[input.kind]}  ${notes.filter((note) => note.length > 0).join(' ')}`;
  });
  return [`Usage: ${command}${words ? ' [words]' : ''} [flags]`, ...(words ? [`Words without a flag are ${words.help}.`] : []), '', definition.description ?? '', '', 'Flags:', ...flagLines, "  --input '<json>'  All inputs as one JSON object. `--input -` reads it from stdin.", '  --help  Show this message.'].join('\n');
}
