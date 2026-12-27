/**
 * `dbx_form_examples` tool.
 *
 * Surfaces curated multi-field form compositions ("contact form", "sign-up",
 * "address form"). Complements `dbx_form_lookup` — lookup shows a SINGLE field's
 * docs, examples show how to compose several into a working form.
 */
import type { Tool } from '@modelcontextprotocol/server';
import { type } from 'arktype';
import { EXAMPLE_PATTERNS, getExamplePattern, type ExampleDepth, type ExamplePattern } from './data/patterns/form-patterns.js';
import { createCatalogEntry, type DbxCatalog } from './_catalog/catalog.js';
import { toolError, type DbxTool, type ToolResult } from './types.js';

const DEPTH_VALUES = ['minimal', 'brief', 'full'] as const;

// MARK: Tool advertisement
const DBX_FORM_EXAMPLES_TOOL: Tool = {
  name: 'dbx_form_examples',
  description: [
    'Get curated multi-field @dereekb/dbx-form compositions — e.g. "contact-form", "sign-up-form", "address-form", "date-range-filter", "tag-picker".',
    '',
    'Pass `pattern="list"` to see every available composition. Pass any slug for a copy-paste-ready example at the requested depth (`minimal`, `brief`, or `full`).',
    '',
    'This complements `dbx_form_lookup`, which covers single-field docs. Reach for `dbx_form_examples` when the question is "how do I compose several form helpers together?"'
  ].join('\n'),
  inputSchema: {
    type: 'object',
    properties: {
      pattern: {
        type: 'string',
        description: 'Pattern slug, or "list" to browse every available pattern.'
      },
      depth: {
        type: 'string',
        enum: [...DEPTH_VALUES],
        description: "Code detail level. 'minimal' is the shortest; 'full' includes imports, the FormConfig wrapper, and the value-type interface.",
        default: 'full'
      }
    },
    required: ['pattern']
  }
};

// MARK: Input validation
const ExamplesArgsType = type({
  pattern: 'string',
  'depth?': "'minimal' | 'brief' | 'full'"
});

interface ParsedExamplesArgs {
  readonly pattern: string;
  readonly depth: ExampleDepth;
}

function parseExamplesArgs(raw: unknown): ParsedExamplesArgs {
  const parsed = ExamplesArgsType(raw);
  if (parsed instanceof type.errors) {
    throw new TypeError(`Invalid arguments: ${parsed.summary}`);
  }
  const result: ParsedExamplesArgs = {
    pattern: parsed.pattern,
    depth: parsed.depth ?? 'full'
  };
  return result;
}

// MARK: Formatting
function formatPatternCatalog(): string {
  const lines: string[] = [`# Form example patterns (${EXAMPLE_PATTERNS.length})`, '', 'Call `dbx_form_examples pattern="<slug>"` for a full example.', ''];
  for (const pattern of EXAMPLE_PATTERNS) {
    const usesText = pattern.usesFormSlugs.map((s) => code(s)).join(', ');
    lines.push(`## ${pattern.name}`, '', `- **slug:** \`${pattern.slug}\``, `- **summary:** ${pattern.summary}`, `- **uses:** ${usesText}`, '');
  }
  return lines.join('\n').trimEnd();
}

function formatPattern(pattern: ExamplePattern, depth: ExampleDepth): string {
  const snippet = pattern.snippets[depth];
  const usesText = pattern.usesFormSlugs.map((s) => code(s)).join(', ');
  const sections: string[] = [`# ${pattern.name}`, '', pattern.summary, '', `**slug:** \`${pattern.slug}\` · **depth:** \`${depth}\` · **uses:** ${usesText}`, '', '```ts', snippet, '```'];
  if (pattern.notes && depth === 'full') {
    sections.push('', '## Notes', '', pattern.notes);
  }
  if (depth !== 'full') {
    sections.push('', `→ Call \`dbx_form_examples pattern="${pattern.slug}" depth="full"\` for imports, FormConfig wrapper, and value-type interface.`);
  }
  return sections.join('\n');
}

function formatNotFound(slug: string): string {
  const available = EXAMPLE_PATTERNS.map((p) => code(p.slug)).join(', ');
  return [`No example pattern matched \`${slug}\`.`, '', `Available patterns: ${available}.`, '', 'Call `dbx_form_examples pattern="list"` for summaries.'].join('\n');
}

function code(value: string): string {
  return '`' + value + '`';
}

// MARK: Catalog
/**
 * Lists the form examples for `dbx_search` and `dbx_get`.
 *
 * @returns The `form-example` catalog.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function createFormExampleCatalog(): DbxCatalog {
  return {
    name: 'form-example',
    title: 'Form examples',
    tool: 'dbx_form_examples',
    load: async () => EXAMPLE_PATTERNS.map((pattern) => createCatalogEntry({ catalog: 'form-example', key: pattern.slug, name: pattern.name, description: pattern.summary, tags: pattern.usesFormSlugs, render: () => formatPattern(pattern, 'full') }))
  };
}

// MARK: Handler
/**
 * Tool handler for `dbx_form_examples`. Resolves a form example pattern from
 * the registry and renders it at the requested depth.
 *
 * @param rawArgs - The unvalidated tool arguments from the MCP runtime.
 * @returns The formatted pattern text, or an error result when args fail validation.
 */
export function runFormExamples(rawArgs: unknown): ToolResult {
  let result: ToolResult;
  try {
    const args = parseExamplesArgs(rawArgs);
    const lowered = args.pattern.trim().toLowerCase();
    let text: string;
    if (lowered === 'list' || lowered === 'catalog' || lowered === 'all') {
      text = formatPatternCatalog();
    } else {
      const pattern = getExamplePattern(args.pattern);
      text = pattern ? formatPattern(pattern, args.depth) : formatNotFound(args.pattern);
    }
    result = { content: [{ type: 'text', text }] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    result = toolError(message);
  }
  return result;
}

export const FORM_EXAMPLES_TOOL: DbxTool = {
  definition: DBX_FORM_EXAMPLES_TOOL,
  run: runFormExamples
};
