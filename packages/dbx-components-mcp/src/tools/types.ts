/**
 * Shared types for dbx-components-mcp tools.
 *
 * Each tool exports a {@link DbxTool} describing its MCP `tools/list` entry
 * and a pure `run(args)` handler. The central dispatcher in `./index.ts`
 * iterates these, sets the `tools/list` and `tools/call` request handlers
 * exactly once, and routes calls by tool name.
 */
import type { CallToolResult, Tool } from '@modelcontextprotocol/server';
import { CATALOG_META_KEY, type CatalogOutcome } from './_catalog/catalog-entry.js';

/**
 * Shape of an MCP `tools/call` result. Mirrors the SDK's `CallToolResult` but
 * pinned to the text content subset we produce.
 */
export interface ToolResult {
  readonly content: readonly { readonly type: 'text'; readonly text: string }[];
  readonly isError?: boolean;
  /**
   * Which catalog entries the result served, or the query that matched none.
   * Set by the catalog tools only. It is for session recorders and not for the
   * model, so {@link toCallToolResult} puts it in `_meta` and never in `content`.
   */
  readonly catalog?: CatalogOutcome | undefined;
}

/**
 * A registered dbx-components-mcp tool. `run` must be synchronous or async and
 * is expected to swallow its own errors, returning `{ isError: true }` rather
 * than throwing, so the dispatcher can emit a clean MCP response either way.
 */
export interface DbxTool {
  readonly definition: Tool;
  run(args: unknown): ToolResult | Promise<ToolResult>;
}

/**
 * Helper that builds a plain text error ToolResult. Used by tool handlers
 * when payload validation fails.
 *
 * @param message - The user-facing error message to embed in the result.
 * @returns A `ToolResult` with `isError: true` and the message as text content.
 */
export function toolError(message: string): ToolResult {
  const result: ToolResult = { content: [{ type: 'text', text: message }], isError: true };
  return result;
}

/**
 * Widens a {@link ToolResult} into the SDK's `CallToolResult`. The SDK types
 * `tools/call` handler returns from the method name and its `content` array is
 * mutable, so the dispatcher copies our deeply-readonly result across that one
 * boundary rather than loosening {@link ToolResult} itself.
 *
 * A `catalog` outcome goes into `_meta`, which clients do not show to the model.
 *
 * @param result - The tool handler's result.
 * @returns An equivalent `CallToolResult` the SDK will accept.
 */
export function toCallToolResult(result: ToolResult): CallToolResult {
  const content = result.content.map(({ type, text }) => ({ type, text }));
  const callToolResult: CallToolResult = {
    content,
    ...(result.isError === undefined ? {} : { isError: result.isError }),
    ...(result.catalog === undefined ? {} : { _meta: { [CATALOG_META_KEY]: result.catalog } })
  };
  return callToolResult;
}
