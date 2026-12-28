import { describe, expect, it } from 'vitest';
import type { Tool } from '@modelcontextprotocol/server';
import { formatToolHelp, parseToolArgs, readToolInputs, ToolUsageError } from './tool-args.js';

type Properties = NonNullable<Tool['inputSchema']['properties']>;

function tool(name: string, properties: Properties, required: string[] = []): Tool {
  return { name, description: `About ${name}.\nMore about it.`, inputSchema: { type: 'object', properties, required } };
}

const TEXT = { type: 'string' };

const LOOKUP = tool('dbx_pipe_lookup', { topic: { ...TEXT, description: 'What to look up.' }, depth: { type: 'string', enum: ['brief', 'full'] } }, ['topic']);
const TOKEN = tool('dbx_css_token_lookup', { intent: TEXT, value: TEXT, role: { type: 'string', enum: ['color', 'spacing'] } });
const CLASS = tool('dbx_css_class_lookup', { name: TEXT, intent: TEXT, parent: TEXT, includeChildren: { type: 'boolean' } });
const SMELL_CHECK = tool('dbx_ui_smell_check', { scssPath: TEXT, paths: { type: 'array', items: TEXT }, projectConventions: { type: 'object' } });
const SCAFFOLD = tool('dbx_filter_scaffold', { model_name: TEXT, filter_type: TEXT, preset_keys: { type: 'array', items: TEXT }, sources: { type: 'array', items: { type: 'object' } }, limit: { type: 'integer' } }, ['model_name', 'filter_type']);
const DECODE = tool('dbx_model_decode', { data: { oneOf: [{ type: 'string' }, { type: 'object' }] }, key: TEXT });

function parse(definition: Tool, argv: readonly string[], stdin?: string) {
  return parseToolArgs({ definition, argv, readStdin: () => (stdin === undefined ? Promise.reject(new Error('stdin is a terminal')) : Promise.resolve(stdin)) });
}

describe('parseToolArgs()', () => {
  describe('flags', () => {
    it.each<[string, { readonly definition: Tool; readonly argv: readonly string[]; readonly input: object }]>([
      ['a value that starts with dashes', { definition: TOKEN, argv: ['--value', '--dbx-padding-3'], input: { value: '--dbx-padding-3' } }],
      ['an inline value', { definition: TOKEN, argv: ['--intent=muted text'], input: { intent: 'muted text' } }],
      ['the name of the input', { definition: SMELL_CHECK, argv: ['--scssPath', 'a.scss'], input: { scssPath: 'a.scss' } }],
      ['the name with dashes', { definition: SMELL_CHECK, argv: ['--scss-path', 'a.scss'], input: { scssPath: 'a.scss' } }],
      ['snake case inputs', { definition: SCAFFOLD, argv: ['--model-name', 'Job', '--filter_type', 'JobFilter'], input: { model_name: 'Job', filter_type: 'JobFilter' } }],
      ['one value of a list', { definition: SMELL_CHECK, argv: ['--paths', 'a.scss'], input: { paths: ['a.scss'] } }],
      ['a repeated list', { definition: SMELL_CHECK, argv: ['--paths', 'a.scss', '--paths', 'a.html'], input: { paths: ['a.scss', 'a.html'] } }],
      ['a number', { definition: SCAFFOLD, argv: ['--model-name', 'Job', '--filter-type', 'F', '--limit', '5'], input: { model_name: 'Job', filter_type: 'F', limit: 5 } }],
      ['a boolean', { definition: CLASS, argv: ['--include-children'], input: { includeChildren: true } }],
      ['a boolean set inline', { definition: CLASS, argv: ['--include-children=false'], input: { includeChildren: false } }],
      ['a boolean set by the next word', { definition: CLASS, argv: ['--include-children', 'false', '--parent', 'dbx-list'], input: { includeChildren: false, parent: 'dbx-list' } }],
      ['an object', { definition: SMELL_CHECK, argv: ['--project-conventions', '{"cardWrapperClasses":["a"]}'], input: { projectConventions: { cardWrapperClasses: ['a'] } } }],
      ['a list of objects', { definition: SCAFFOLD, argv: ['--model-name', 'Job', '--filter-type', 'F', '--sources', '[{"name":"a"}]'], input: { model_name: 'Job', filter_type: 'F', sources: [{ name: 'a' }] } }],
      ['a union', { definition: DECODE, argv: ['--data', '{"a":1}'], input: { data: { a: 1 } } }]
    ])('should read %s', async (_label, { definition, argv, input }) => {
      expect(await parse(definition, argv)).toEqual({ kind: 'call', input });
    });
  });

  describe('words without a flag', () => {
    it.each<[Tool, readonly string[], object]>([
      [LOOKUP, ['cut', 'text'], { topic: 'cut text' }],
      [LOOKUP, ['cutText', '--depth', 'full'], { topic: 'cutText', depth: 'full' }],
      [TOKEN, ['muted text'], { intent: 'muted text' }],
      [TOKEN, ['muted', 'text'], { intent: 'muted text' }],
      [TOKEN, ['3d', 'shadow'], { value: '3d shadow' }],
      [TOKEN, ['--dbx-padding-3'], { value: '--dbx-padding-3' }],
      [TOKEN, ['--mat-sys-primary', '--role', 'color'], { value: '--mat-sys-primary', role: 'color' }],
      [TOKEN, ['--', '--app-gap'], { value: '--app-gap' }],
      [TOKEN, ['var(--dbx-padding-3)'], { value: 'var(--dbx-padding-3)' }],
      [TOKEN, ['$dbx-padding-3'], { value: '$dbx-padding-3' }],
      [TOKEN, ['#FFF'], { value: '#FFF' }],
      [TOKEN, ['rgba(0,0,0,0.6)'], { value: 'rgba(0,0,0,0.6)' }],
      [TOKEN, ['.5rem'], { value: '.5rem' }],
      [CLASS, ['dbx-pt2'], { name: 'dbx-pt2' }],
      [CLASS, ['.truncate'], { name: '.truncate' }],
      [CLASS, ['truncate'], { intent: 'truncate' }],
      [CLASS, ['two-line list'], { intent: 'two-line list' }],
      [SMELL_CHECK, ['a.scss', 'a.html'], { paths: ['a.scss', 'a.html'] }],
      [SMELL_CHECK, ['--paths', 'a.scss', 'a.html'], { paths: ['a.scss', 'a.html'] }],
      [tool('dbx_explain_rule', { code: TEXT }), ['hardcoded-radius'], { code: 'hardcoded-radius' }]
    ])('should fill the input of $name with %s', async (definition, argv, input) => {
      expect(await parse(definition, argv)).toEqual({ kind: 'call', input });
    });
  });

  describe('--input', () => {
    it('should take the whole input as JSON, and let flags win', async () => {
      expect(await parse(LOOKUP, ['--input', '{"topic":"a","depth":"brief"}', '--depth', 'full'])).toEqual({ kind: 'call', input: { topic: 'a', depth: 'full' } });
    });

    it('should read stdin for a dash', async () => {
      expect(await parse(LOOKUP, ['--input', '-'], '{"topic":"a"}\n')).toEqual({ kind: 'call', input: { topic: 'a' } });
    });
  });

  it.each<[string, { readonly definition: Tool; readonly argv: readonly string[]; readonly message: string }]>([
    ['an unknown flag', { definition: TOKEN, argv: ['--intnet', 'muted text'], message: 'Unknown flag `--intnet`. Flags: --intent, --value, --role' }],
    ['a variable name with a value', { definition: TOKEN, argv: ['--dbx-padding-3=1'], message: 'Unknown flag `--dbx-padding-3`' }],
    ['a flag without a value', { definition: TOKEN, argv: ['--intent'], message: '`--intent` needs a value' }],
    ['a flag followed by another flag', { definition: TOKEN, argv: ['--intent', '--role', 'color'], message: '`--intent` needs a value' }],
    ['a repeated single value', { definition: TOKEN, argv: ['--intent', 'a', '--intent', 'b'], message: '`--intent` takes one value and was given 2' }],
    ['words next to their own flag', { definition: TOKEN, argv: ['--intent', 'a', 'b'], message: '`b` is a second value for `--intent`' }],
    ['words when no flag is obvious', { definition: SCAFFOLD, argv: ['Job'], message: '`Job` needs a flag. Flags: --model-name' }],
    ['a missing input', { definition: LOOKUP, argv: [], message: 'Missing `--topic <text>`' }],
    ['two missing inputs', { definition: SCAFFOLD, argv: [], message: 'Missing `--model-name <text>` and `--filter-type <text>`' }],
    ['a value that is not an option', { definition: TOKEN, argv: ['--role', 'colour'], message: '`--role` must be one of color, spacing, not `colour`' }],
    ['a number that is none', { definition: SCAFFOLD, argv: ['--limit', 'many'], message: '`--limit` must be a number' }],
    ['a boolean that is none', { definition: CLASS, argv: ['--include-children=maybe'], message: '`--include-children` must be true or false' }],
    ['broken JSON', { definition: SMELL_CHECK, argv: ['--project-conventions', '{a'], message: '`--project-conventions` is not valid JSON' }],
    ['an input that is no object', { definition: LOOKUP, argv: ['--input', '["a"]'], message: '`--input` must be a JSON object' }],
    ['a dash without piped input', { definition: LOOKUP, argv: ['--input', '-'], message: '`--input -` could not read stdin: stdin is a terminal' }]
  ])('should refuse %s', async (_label, { definition, argv, message }) => {
    const error = await parse(definition, argv).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolUsageError);
    expect((error as ToolUsageError).message).toContain(message);
  });

  it.each([[['--help']], [['-h']], [['cutText', '--help']]])('should ask for the help with %j', async (argv) => {
    expect(await parse(LOOKUP, argv)).toEqual({ kind: 'help' });
  });
});

describe('readToolInputs()', () => {
  it('should read a schema without properties as no inputs', () => {
    expect(readToolInputs({ name: 'dbx_none', inputSchema: { type: 'object' } })).toEqual([]);
  });
});

describe('formatToolHelp()', () => {
  it('should show the usage, the description and the flags', () => {
    const help = formatToolHelp(LOOKUP, 'dbx-components-mcp tools call pipe-lookup');
    expect(help).toContain('Usage: dbx-components-mcp tools call pipe-lookup [words] [flags]\nWords without a flag are the `--topic`.');
    expect(help).toContain('More about it.');
    expect(help).toContain('  --topic <text>  Required. What to look up.');
    expect(help).toContain('  --depth <text>  One of: brief, full.');
  });

  it('should not offer words when the tool has no input for them', () => {
    expect(formatToolHelp(SCAFFOLD, 'x')).toContain('Usage: x [flags]\n');
  });
});
