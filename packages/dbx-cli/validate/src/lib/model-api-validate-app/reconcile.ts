/**
 * Joins declarations with handlers and emits issues for the reconciliation
 * gaps the validator surfaces.
 */

import type { DeclaredEntry, HandlerEntry, ModelSummary, ReconciledEntry, ValidateIssue } from './types.js';
import type { CrudVerb } from '@dereekb/dbx-cli/manifest-extract';
import { checkHandlerNaming } from './naming.js';
import { checkHandlerMcpReadOnly } from './mcp-read-only.js';
import { checkDeclaredDescription } from './description.js';

export interface ReconcileInput {
  readonly declared: readonly DeclaredEntry[];
  readonly handlers: readonly HandlerEntry[];
  readonly modelFilter?: string | undefined;
}

export interface ReconcileResult {
  readonly entries: readonly ReconciledEntry[];
  readonly issues: readonly ValidateIssue[];
  readonly summaries: readonly ModelSummary[];
  readonly errorCount: number;
  readonly warningCount: number;
}

interface CellKey {
  readonly model: string;
  readonly verb: CrudVerb;
  readonly specifier: string | undefined;
}

/**
 * Builds the key that pairs a declaration with the handler wired for it.
 *
 * @param cell - The model, verb and specifier of a declaration or handler.
 * @returns The key shared by both sides of the same CRUD cell.
 */
export function keyOf(cell: CellKey): string {
  return `${cell.model}|${cell.verb}|${cell.specifier ?? '__none__'}`;
}

/**
 * Input to {@link reconcileDeclared}.
 */
interface ReconcileDeclaredInput {
  readonly declared: readonly DeclaredEntry[];
  readonly handlerMap: ReadonlyMap<string, HandlerEntry>;
  readonly seenKeys: Set<string>;
  readonly entries: ReconciledEntry[];
  readonly issues: ValidateIssue[];
}

/**
 * Iterates declared CRUD entries, pairs each with its handler (if any),
 * appends a {@link ReconciledEntry}, and emits `MISSING_HANDLER` issues
 * for entries the app does not wire.
 *
 * @param input - Declared entries, handler lookup, plus output buffers.
 */
function reconcileDeclared(input: ReconcileDeclaredInput): void {
  const { declared, handlerMap, seenKeys, entries, issues } = input;
  for (const d of declared) {
    const key = keyOf(d);
    seenKeys.add(key);
    const handler = handlerMap.get(key);
    entries.push({ model: d.model, verb: d.verb, specifier: d.specifier, declared: d, handler });
    if (!handler) {
      const specifierSuffix = d.specifier ? `.${d.specifier}` : '';
      issues.push({
        code: 'MISSING_HANDLER',
        severity: 'error',
        model: d.model,
        verb: d.verb,
        specifier: d.specifier,
        message: `Declared in \`${d.sourceFile}:${d.line}\` (params: \`${d.paramsTypeName ?? '?'}\`) but no handler is wired in the app's \`${d.verb}\` map for \`${d.model}\`${specifierSuffix}.`,
        source: `${d.sourceFile}:${d.line}`
      });
    }
  }
}

interface FlagOrphanHandlersInput {
  readonly handlers: readonly HandlerEntry[];
  readonly seenKeys: Set<string>;
  readonly entries: ReconciledEntry[];
  readonly issues: ValidateIssue[];
}

/**
 * Adds an `ORPHAN_HANDLER` issue for every handler whose verb/specifier
 * cell was not consumed by a declaration. Appends a synthetic
 * {@link ReconciledEntry} so the output table stays exhaustive.
 *
 * @param input - Handlers to flag plus output buffers.
 */
function flagOrphanHandlers(input: FlagOrphanHandlersInput): void {
  const { handlers, seenKeys, entries, issues } = input;
  for (const h of handlers) {
    const key = keyOf(h);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    entries.push({ model: h.model, verb: h.verb, specifier: h.specifier, declared: undefined, handler: h });
    const specifierSuffix = h.specifier ? `.${h.specifier}` : '';
    issues.push({
      code: 'ORPHAN_HANDLER',
      severity: 'error',
      model: h.model,
      verb: h.verb,
      specifier: h.specifier,
      message: `Handler \`${h.handlerName}\` is wired in the app's \`${h.verb}\` map (\`${h.sourceFile}:${h.line}\`) for \`${h.model}\`${specifierSuffix} but no firebase-component \`<model>.api.ts\` declares this CRUD entry.`,
      source: `${h.sourceFile}:${h.line}`
    });
  }
}

/**
 * Reconciles declared CRUD entries against discovered handlers, producing
 * per-model summaries, per-cell statuses, `MISSING_HANDLER` /
 * `ORPHAN_HANDLER` errors, plus the per-handler `HANDLER_NAMING_MISMATCH`
 * errors and `HANDLER_MCP_READ_ONLY_UNSET` warnings, and the per-declaration
 * `MISSING_DESCRIPTION` warnings.
 *
 * @param input - Declared entries, handler entries, and an optional model filter.
 * @returns The reconciled entries, summaries, issues, and aggregate counts.
 */
export function reconcile(input: ReconcileInput): ReconcileResult {
  const wanted = input.modelFilter ? normalize(input.modelFilter) : undefined;
  const declaredFiltered = wanted ? input.declared.filter((d) => normalize(d.model) === wanted) : input.declared;
  const handlersFiltered = wanted ? input.handlers.filter((h) => normalize(h.model) === wanted) : input.handlers;
  const handlerMap = new Map<string, HandlerEntry>();
  for (const h of handlersFiltered) {
    handlerMap.set(keyOf(h), h);
  }
  const seenKeys = new Set<string>();
  const entries: ReconciledEntry[] = [];
  const issues: ValidateIssue[] = [];
  reconcileDeclared({ declared: declaredFiltered, handlerMap, seenKeys, entries, issues });
  flagOrphanHandlers({ handlers: handlersFiltered, seenKeys, entries, issues });
  for (const h of handlersFiltered) {
    const namingIssue = checkHandlerNaming(h);
    if (namingIssue) issues.push(namingIssue);
    const mcpReadOnlyIssue = checkHandlerMcpReadOnly(h);
    if (mcpReadOnlyIssue) issues.push(mcpReadOnlyIssue);
  }
  for (const d of declaredFiltered) {
    const descriptionIssue = checkDeclaredDescription(d);
    if (descriptionIssue) issues.push(descriptionIssue);
  }
  entries.sort(compareEntries);
  issues.sort((a, b) => a.model.localeCompare(b.model) || (a.verb ?? '').localeCompare(b.verb ?? '') || (a.specifier ?? '').localeCompare(b.specifier ?? ''));
  const summaries = buildSummaries(entries, issues);
  const warningCount = issues.filter((x) => x.severity === 'warning').length;
  const errorCount = issues.length - warningCount;
  return { entries, issues, summaries, errorCount, warningCount };
}

function buildSummaries(entries: readonly ReconciledEntry[], issues: readonly ValidateIssue[]): readonly ModelSummary[] {
  const byModel = new Map<string, { declaredCount: number; handledCount: number; matchedCount: number; errorCount: number; warningCount: number }>();
  for (const e of entries) {
    const summary = byModel.get(e.model) ?? { declaredCount: 0, handledCount: 0, matchedCount: 0, errorCount: 0, warningCount: 0 };
    if (e.declared) summary.declaredCount += 1;
    if (e.handler) summary.handledCount += 1;
    if (e.declared && e.handler) summary.matchedCount += 1;
    byModel.set(e.model, summary);
  }
  for (const issue of issues) {
    const summary = byModel.get(issue.model);
    if (summary && issue.severity === 'warning') {
      summary.warningCount += 1;
    } else if (summary) {
      summary.errorCount += 1;
    }
  }
  return Array.from(byModel.entries())
    .map(([model, s]) => ({ model, ...s }))
    .sort((a, b) => a.model.localeCompare(b.model));
}

function compareEntries(a: ReconciledEntry, b: ReconciledEntry): number {
  return a.model.localeCompare(b.model) || a.verb.localeCompare(b.verb) || (a.specifier ?? '').localeCompare(b.specifier ?? '');
}

function normalize(value: string): string {
  return value.replace(/Identity$/i, '').toLowerCase();
}
