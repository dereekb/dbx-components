import { type Request as ExpressRequest } from 'express';
import { CLIENT_CAPABILITIES_META_KEY, CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY, createMcpHandler, type CallToolResult, type Tool } from '@modelcontextprotocol/server';
import { McpServerFactoryService, type McpCompactDetailsResult, type McpCompactSearchResult, type McpCompactToolNames, type McpMethodKind } from '@dereekb/firebase-server/mcp';
import { type FirebaseServerAuthData } from '@dereekb/firebase-server';
import { createTestFunctionContextAuthData } from '@dereekb/firebase-server/test';
import { type APP_CODE_PREFIXApiAuthorizedUserTestContextFixture, type APP_CODE_PREFIXApiFunctionContextFixture } from './fixture';

/**
 * In-process driver for the API_APP_NAME MCP surface.
 *
 * Resolves {@link McpServerFactoryService} from the Nest test module and drives it through
 * `createMcpHandler` — the same per-request, stateless entry `McpController` serves 2026-07-28
 * traffic with. `handler.fetch` answers in-process, so no socket is ever opened and the URL below
 * is never dialed.
 */

/**
 * The protocol revision these tests speak. Requests carrying the `_meta` envelope below are
 * classified as modern and served by `createMcpHandler`'s 2026-07-28 leg.
 */
const MCP_TEST_PROTOCOL_VERSION = '2026-07-28';

/**
 * The `_meta` envelope every modern request must carry. The entry rejects a request with
 * `-32602` when any of these keys is missing.
 */
const MCP_TEST_ENVELOPE = {
  [PROTOCOL_VERSION_META_KEY]: MCP_TEST_PROTOCOL_VERSION,
  [CLIENT_INFO_META_KEY]: { name: 'API_APP_NAME-test', version: '1.0.0' },
  [CLIENT_CAPABILITIES_META_KEY]: {}
} as const;

/**
 * Input for {@link dispatchMcpRequest}.
 */
interface DispatchMcpRequestInput {
  /**
   * The Nest-resolved MCP server factory under test.
   */
  readonly factory: McpServerFactoryService;
  /**
   * The caller's Firebase auth data, or `undefined` for an anonymous call.
   */
  readonly auth: FirebaseServerAuthData | undefined;
  /**
   * The spec method to invoke (`tools/call`, `tools/list`).
   */
  readonly method: string;
  /**
   * The method params, augmented here with the modern `_meta` envelope.
   */
  readonly params: Record<string, unknown>;
  /**
   * Tool name for `tools/call`, mirrored into the required `Mcp-Name` header.
   */
  readonly toolName?: string;
}

/**
 * Dispatches one JSON-RPC request against a freshly-built MCP server.
 *
 * @param input - The factory, auth, method, params, and optional tool name.
 * @returns The JSON-RPC `result` payload.
 */
async function dispatchMcpRequest(input: DispatchMcpRequestInput): Promise<unknown> {
  const { factory, auth, method, params, toolName } = input;
  const handler = createMcpHandler(() => factory.createServer({ auth, rawRequest: {} as ExpressRequest }), { responseMode: 'json' });

  try {
    const response = await handler.fetch(
      new Request('http://API_APP_NAME.test/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          // SEP-2243 requires the modern entry's header and body to agree on the method (and, for
          // tools/call, the tool name); a mismatch or omission is answered with -32020.
          'MCP-Protocol-Version': MCP_TEST_PROTOCOL_VERSION,
          'Mcp-Method': method,
          ...(toolName == null ? {} : { 'Mcp-Name': toolName })
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: MCP_TEST_ENVELOPE } })
      })
    );

    const payload = (await response.json()) as { result?: unknown; error?: { code: number; message: string } };

    if (payload.error == null) {
      return payload.result;
    }

    throw new Error(`MCP ${method} failed with ${payload.error.code}: ${payload.error.message}`);
  } finally {
    await handler.close();
  }
}

async function loadAuthData(u: APP_CODE_PREFIXApiAuthorizedUserTestContextFixture, scopes?: string): Promise<FirebaseServerAuthData> {
  const userRecord = await u.loadUserRecord();
  const authData = (await createTestFunctionContextAuthData(u.instance.testContext.auth, userRecord)) as FirebaseServerAuthData;
  // When `scopes` is provided, attach a validated OIDC token so the MCP scope filter treats the
  // caller as an OIDC bearer (matching how `McpServerFactoryService` resolves scopes). Omitting it
  // leaves the caller as a plain Firebase auth, which bypasses scope filtering.
  return scopes == null ? authData : ({ ...authData, oidcValidatedToken: { sub: authData.uid, scope: scopes } } as unknown as FirebaseServerAuthData);
}

/**
 * Parameters for {@link callMcpTool}.
 */
export interface CallMcpToolParams {
  /**
   * API function fixture providing the Nest module + Firebase Auth.
   */
  readonly f: APP_CODE_PREFIXApiFunctionContextFixture;
  /**
   * Authorized user fixture whose Firebase Auth identity scopes the call.
   */
  readonly u: APP_CODE_PREFIXApiAuthorizedUserTestContextFixture;
  /**
   * MCP tool name (e.g. `'APP_CODE_PREFIX_LOWER_api_read'`). Run a method through {@link callMcpMethod} instead.
   */
  readonly name: string;
  /**
   * Tool arguments forwarded to call-model dispatch as the `data` envelope.
   */
  readonly args: Record<string, unknown>;
  /**
   * Optional space-delimited OIDC scope string. When set, the caller is treated as an OIDC bearer
   * carrying these scopes (exercising the per-verb + per-function scope filter); omit for a plain
   * Firebase caller that bypasses scope filtering.
   */
  readonly scopes?: string | undefined;
}

/**
 * Parameters for {@link callMcpToolAnonymous}.
 */
export interface CallMcpToolAnonymousParams {
  /**
   * API function fixture providing the Nest module.
   */
  readonly f: APP_CODE_PREFIXApiFunctionContextFixture;
  /**
   * MCP tool name to dispatch.
   */
  readonly name: string;
  /**
   * Tool arguments forwarded as the `data` envelope.
   */
  readonly args: Record<string, unknown>;
}

/**
 * Dispatches a single MCP `tools/call` through the real dispatch chain as an authenticated user.
 *
 * @param params - Config object with `{ f, u, name, args }`.
 * @returns The MCP `CallToolResult` — including `structuredContent` for the handler's raw return.
 */
export async function callMcpTool(params: CallMcpToolParams): Promise<CallToolResult> {
  const { f, u, name, args, scopes } = params;
  const factory = f.instance.nest.get(McpServerFactoryService);
  const auth = await loadAuthData(u, scopes);
  return (await dispatchMcpRequest({ factory, auth, method: 'tools/call', params: { name, arguments: args }, toolName: name })) as CallToolResult;
}

/**
 * Dispatches a `tools/call` with no auth context — used to prove the dispatch chain still
 * rejects unauthenticated callers when invoked through the MCP surface.
 *
 * @param params - Config object with `{ f, name, args }`.
 * @returns The MCP `CallToolResult` (expected to have `isError: true`).
 */
export async function callMcpToolAnonymous(params: CallMcpToolAnonymousParams): Promise<CallToolResult> {
  const { f, name, args } = params;
  const factory = f.instance.nest.get(McpServerFactoryService);
  return (await dispatchMcpRequest({ factory, auth: undefined, method: 'tools/call', params: { name, arguments: args }, toolName: name })) as CallToolResult;
}

/**
 * Returns the registered tool definitions from `tools/list`.
 *
 * @param f - API function fixture providing the Nest module.
 * @param u - Authorized user fixture (auth is required by the factory; tool listing itself is auth-insensitive).
 * @param scopes - Optional space-delimited OIDC scope string. When set, the caller is treated as an
 *   OIDC bearer carrying these scopes so the scope filter applies; omit for a plain Firebase caller.
 * @returns The list of registered MCP {@link Tool} definitions.
 */
export async function listMcpTools(f: APP_CODE_PREFIXApiFunctionContextFixture, u: APP_CODE_PREFIXApiAuthorizedUserTestContextFixture, scopes?: string): Promise<ReadonlyArray<Tool>> {
  const factory = f.instance.nest.get(McpServerFactoryService);
  const auth = await loadAuthData(u, scopes);
  const result = (await dispatchMcpRequest({ factory, auth, method: 'tools/list', params: {} })) as { tools: ReadonlyArray<Tool> };
  return result.tools;
}

/**
 * Runs `server/discover` for the user and returns the server's advertised instructions and capabilities.
 *
 * @param f - API function fixture providing the Nest module.
 * @param u - Authorized user fixture; the instructions' method examples are drawn from this caller's visible methods.
 * @returns The discover result.
 */
export async function discoverMcpServer(f: APP_CODE_PREFIXApiFunctionContextFixture, u: APP_CODE_PREFIXApiAuthorizedUserTestContextFixture): Promise<{ readonly instructions?: string; readonly capabilities?: Record<string, unknown> }> {
  const factory = f.instance.nest.get(McpServerFactoryService);
  const auth = await loadAuthData(u);
  return (await dispatchMcpRequest({ factory, auth, method: 'server/discover', params: {} })) as { instructions?: string; capabilities?: Record<string, unknown> };
}

// MARK: Compact Surface
/**
 * Returns the compact tool names the app's MCP server resolved at boot (`APP_CODE_PREFIX_LOWER_api_search`, `APP_CODE_PREFIX_LOWER_api_read`, …).
 *
 * Specs resolve names here instead of spelling them as literals: a renamed tool then fails the positive assertions
 * loudly, rather than turning every `not.toContain(name)` into a vacuous pass.
 *
 * @param f - API function fixture providing the Nest module.
 * @returns The resolved compact tool names.
 */
export function mcpCompactToolNames(f: APP_CODE_PREFIXApiFunctionContextFixture): McpCompactToolNames {
  return f.instance.nest.get(McpServerFactoryService).compactToolNames;
}

/**
 * Parameters for {@link callMcpMethod}.
 */
export interface CallMcpMethodParams {
  readonly f: APP_CODE_PREFIXApiFunctionContextFixture;
  readonly u: APP_CODE_PREFIXApiAuthorizedUserTestContextFixture;
  /**
   * Which compact router to call through: `read` (`APP_CODE_PREFIX_LOWER_api_read`), `write` (`APP_CODE_PREFIX_LOWER_api_write`) or `destructive`
   * (`APP_CODE_PREFIX_LOWER_api_destructive`).
   */
  readonly kind: McpMethodKind;
  /**
   * The method id (`profile.update`, `model-get`, …) or one of its aliases.
   */
  readonly method: string;
  /**
   * The method's arguments, sent as the router's `params`.
   */
  readonly params?: unknown;
  /**
   * Extra top-level router arguments (e.g. a `reason`, or a stray key to prove it is rejected).
   */
  readonly extraArgs?: Record<string, unknown>;
  /**
   * Optional space-delimited OIDC scope string. See {@link CallMcpToolParams.scopes}.
   */
  readonly scopes?: string;
}

/**
 * Runs one method through the compact `read` / `write` / `destructive` router tool.
 *
 * @param params - Config object with `{ f, u, kind, method, params }`.
 * @returns The router's `CallToolResult` — the method's normal result, or `isError` for an unknown, hidden or wrong-kind method.
 */
export async function callMcpMethod(params: CallMcpMethodParams): Promise<CallToolResult> {
  const { f, u, kind, method, params: methodParams, extraArgs, scopes } = params;
  const name = mcpCompactToolNames(f)[kind];
  return callMcpTool({ f, u, name, args: { method, ...(methodParams === undefined ? undefined : { params: methodParams }), ...extraArgs }, scopes });
}

/**
 * Parameters for {@link callMcpMethodAnonymous}.
 */
export interface CallMcpMethodAnonymousParams {
  readonly f: APP_CODE_PREFIXApiFunctionContextFixture;
  /**
   * Which compact router to call through. See {@link CallMcpMethodParams.kind}.
   */
  readonly kind: McpMethodKind;
  /**
   * The method id or one of its aliases.
   */
  readonly method: string;
  /**
   * The method's arguments, sent as the router's `params`.
   */
  readonly params?: unknown;
}

/**
 * Runs one method through the compact `read` / `write` / `destructive` router tool with no auth context — used to prove the router
 * still rejects unauthenticated callers.
 *
 * @param params - Config object with `{ f, kind, method, params }`.
 * @returns The router's `CallToolResult` (expected to have `isError: true`).
 */
export async function callMcpMethodAnonymous(params: CallMcpMethodAnonymousParams): Promise<CallToolResult> {
  const { f, kind, method, params: methodParams } = params;
  const name = mcpCompactToolNames(f)[kind];
  return callMcpToolAnonymous({ f, name, args: { method, ...(methodParams === undefined ? undefined : { params: methodParams }) } });
}

/**
 * Parameters for {@link searchMcpMethods}.
 */
export interface SearchMcpMethodsParams {
  readonly f: APP_CODE_PREFIXApiFunctionContextFixture;
  readonly u: APP_CODE_PREFIXApiAuthorizedUserTestContextFixture;
  readonly query: string;
  /**
   * Only methods of this model type.
   */
  readonly model?: string;
  /**
   * Only read, write or destructive methods. `destructive` also matches a method a param can make destructive.
   */
  readonly kind?: McpMethodKind;
  readonly limit?: number;
  /**
   * Number of matches to skip, for paging.
   */
  readonly offset?: number;
  /**
   * Optional space-delimited OIDC scope string. See {@link CallMcpToolParams.scopes}.
   */
  readonly scopes?: string;
}

/**
 * Searches the caller's visible methods through the compact `search` tool.
 *
 * @param params - Config object with `{ f, u, query }` plus optional filters.
 * @returns The ranked search result.
 */
export async function searchMcpMethods(params: SearchMcpMethodsParams): Promise<McpCompactSearchResult> {
  const { f, u, query, model, kind, limit, offset, scopes } = params;
  const name = mcpCompactToolNames(f).search;
  const result = await callMcpTool({ f, u, name, args: { query, ...(model == null ? undefined : { model }), ...(kind == null ? undefined : { kind }), ...(limit == null ? undefined : { limit }), ...(offset == null ? undefined : { offset }) }, scopes });

  if (result.isError) {
    throw new Error(`${name} failed: ${JSON.stringify(result.content)}`);
  }

  return result.structuredContent as unknown as McpCompactSearchResult;
}

/**
 * Parameters for {@link describeMcpMethod}.
 */
export interface DescribeMcpMethodParams {
  readonly f: APP_CODE_PREFIXApiFunctionContextFixture;
  readonly u: APP_CODE_PREFIXApiAuthorizedUserTestContextFixture;
  /**
   * The method id or alias.
   */
  readonly method: string;
  /**
   * Optional space-delimited OIDC scope string. See {@link CallMcpToolParams.scopes}.
   */
  readonly scopes?: string;
}

/**
 * Result of {@link describeMcpMethod}.
 */
export interface DescribeMcpMethodResult {
  /**
   * The raw `CallToolResult` (`isError` for an unknown or hidden method).
   */
  readonly result: CallToolResult;
  /**
   * The method's details, when the call succeeded.
   */
  readonly details?: McpCompactDetailsResult;
}

/**
 * Reads one method's parameter and output schema through the compact `details` tool.
 *
 * @param params - Config object with `{ f, u, method }`.
 * @returns The raw result plus the parsed details on success.
 */
export async function describeMcpMethod(params: DescribeMcpMethodParams): Promise<DescribeMcpMethodResult> {
  const { f, u, method, scopes } = params;
  const name = mcpCompactToolNames(f).details;
  const result = await callMcpTool({ f, u, name, args: { method }, scopes });
  return { result, ...(result.isError ? undefined : { details: result.structuredContent as unknown as McpCompactDetailsResult }) };
}
