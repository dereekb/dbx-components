import { type CliTokenSource, CliError } from '@dereekb/dbx-cli';
import {
  type MicrosoftGraphContext,
  type MicrosoftGraphPlannerPlan,
  type MicrosoftGraphPlannerPlanContext,
  type MicrosoftGraphPlannerTask,
  type MicrosoftGraphPlannerTaskDetails,
  MICROSOFT_GRAPH_PLANNER_READ_SCOPE,
  MicrosoftGraphError,
  isMicrosoftGraphPlannerReadScopeGranted,
  loadPlannerPlanContext,
  microsoftGraphPlannerCompareOrderHints,
  microsoftGraphPlannerTaskDetailsRequest,
  microsoftGraphRequest
} from '@dereekb/microsoft';
import { type Maybe, filterUndefinedValues, runAsyncTasksForValues } from '@dereekb/util';
import { MSGRAPH_CLI_NAME } from '../config/cli.config';

/**
 * Default number of task pages `planner tasks` reads before it stops and warns.
 */
export const DEFAULT_MSGRAPH_CLI_PLANNER_MAX_PAGES = 20;

/**
 * The most tasks `planner tasks --details` loads details for (one GET each). Above it the command refuses before
 * any details call.
 */
export const MSGRAPH_CLI_PLANNER_MAX_DETAILS = 100;

/**
 * How many plan-context or task-details reads run at once.
 */
export const MSGRAPH_CLI_PLANNER_CONCURRENCY = 4;

/**
 * The `--status` filter of the planner commands.
 */
export type MsGraphCliPlannerStatusFilter = 'open' | 'completed' | 'all';

export const MSGRAPH_CLI_PLANNER_STATUS_FILTERS: readonly MsGraphCliPlannerStatusFilter[] = ['open', 'completed', 'all'];

// MARK: Filter
/**
 * The client-side filter of a task list (Graph documents no OData query parameters on the Planner lists).
 */
export interface MsGraphCliPlannerTaskFilter {
  /**
   * `open` keeps tasks below 100% complete, `completed` keeps tasks at 100%. Defaults to `all`.
   */
  readonly status?: Maybe<MsGraphCliPlannerStatusFilter>;
  readonly planId?: Maybe<string>;
  /**
   * Keeps tasks due strictly before this instant. A task with no due date is dropped.
   */
  readonly dueBefore?: Maybe<Date>;
  /**
   * Keeps tasks due at or after this instant. A task with no due date is dropped.
   */
  readonly dueAfter?: Maybe<Date>;
}

/**
 * Returns whether a task passes the filter.
 *
 * @param task - The task.
 * @param filter - The filter.
 * @returns True when the task is kept.
 */
export function msGraphCliPlannerTaskMatches(task: Pick<MicrosoftGraphPlannerTask, 'percentComplete' | 'planId' | 'dueDateTime'>, filter: MsGraphCliPlannerTaskFilter): boolean {
  const completed = (task.percentComplete ?? 0) >= 100;
  const status = filter.status ?? 'all';
  let result = status === 'all' || (status === 'completed' ? completed : !completed);

  if (result && filter.planId) {
    result = task.planId === filter.planId;
  }

  if (result && (filter.dueBefore || filter.dueAfter)) {
    const due = task.dueDateTime ? new Date(task.dueDateTime).getTime() : undefined;
    result = due != null && !Number.isNaN(due) && (!filter.dueBefore || due < filter.dueBefore.getTime()) && (!filter.dueAfter || due >= filter.dueAfter.getTime());
  }

  return result;
}

/**
 * Sorts tasks into the "Assigned to me" order (`assigneePriority`, by character code).
 *
 * @param tasks - The tasks.
 * @returns A new sorted array.
 */
export function sortMsGraphCliPlannerTasksByAssigneePriority<T extends Pick<MicrosoftGraphPlannerTask, 'assigneePriority'>>(tasks: readonly T[]): T[] {
  return [...tasks].sort((a, b) => microsoftGraphPlannerCompareOrderHints(a.assigneePriority, b.assigneePriority));
}

/**
 * Sorts tasks into their plan's list order (`orderHint`, by character code).
 *
 * @param tasks - The tasks.
 * @returns A new sorted array.
 */
export function sortMsGraphCliPlannerTasksByOrderHint<T extends Pick<MicrosoftGraphPlannerTask, 'orderHint'>>(tasks: readonly T[]): T[] {
  return [...tasks].sort((a, b) => microsoftGraphPlannerCompareOrderHints(a.orderHint, b.orderHint));
}

// MARK: Reads
/**
 * Reads the signed-in user's id (`GET /me?$select=id`), so their id can be shown as `me`. `User.Read` is in every
 * preset; when the read fails anyway the ids are left as they are.
 *
 * @param graphContext - The Graph context.
 * @returns The user id, or undefined when it could not be read.
 */
export async function readMsGraphCliMeId(graphContext: MicrosoftGraphContext): Promise<Maybe<string>> {
  try {
    const me = await microsoftGraphRequest(graphContext)<{ readonly id?: Maybe<string> }>({ method: 'GET', path: '/me', query: { $select: 'id' } });
    return me.id ?? undefined;
  } catch {
    return undefined;
  }
}

function isMsGraphCliPlannerSkippableError(error: unknown): error is MicrosoftGraphError {
  return error instanceof MicrosoftGraphError && (error.status === 403 || error.status === 404);
}

/**
 * Loads plan contexts (plan, details, buckets) once per plan for one run. A plan answering 403 or 404 is skipped
 * with a warning instead of failing the command.
 */
export interface MsGraphCliPlannerPlanContextCache {
  /**
   * Loads one plan's context; a second call for the same plan reuses the first (in-flight) read.
   */
  load(planId: string): Promise<Maybe<MicrosoftGraphPlannerPlanContext>>;
  /**
   * Loads several plans' contexts, {@link MSGRAPH_CLI_PLANNER_CONCURRENCY} at once.
   */
  loadAll(planIds: readonly string[]): Promise<Map<string, Maybe<MicrosoftGraphPlannerPlanContext>>>;
  /**
   * One warning per skipped plan.
   */
  readonly warnings: string[];
}

/**
 * Creates a per-run {@link MsGraphCliPlannerPlanContextCache}.
 *
 * @param graphContext - The Graph context.
 * @returns The cache.
 */
export function msGraphCliPlannerPlanContextCache(graphContext: MicrosoftGraphContext): MsGraphCliPlannerPlanContextCache {
  const loadContext = loadPlannerPlanContext(graphContext);
  const promises = new Map<string, Promise<Maybe<MicrosoftGraphPlannerPlanContext>>>();
  const warnings: string[] = [];

  function load(planId: string): Promise<Maybe<MicrosoftGraphPlannerPlanContext>> {
    let promise = promises.get(planId);

    if (!promise) {
      promise = loadContext(planId).catch((e: unknown) => {
        if (isMsGraphCliPlannerSkippableError(e)) {
          warnings.push(`Plan ${planId} could not be read (${e.status}); its tasks are shown without plan, bucket or label names.`);
          return undefined;
        }

        throw e;
      });

      promises.set(planId, promise);
    }

    return promise;
  }

  async function loadAll(planIds: readonly string[]): Promise<Map<string, Maybe<MicrosoftGraphPlannerPlanContext>>> {
    const result = new Map<string, Maybe<MicrosoftGraphPlannerPlanContext>>();
    const distinct = Array.from(new Set(planIds));

    await runAsyncTasksForValues(
      distinct,
      async (planId) => {
        result.set(planId, await load(planId));
      },
      { maxParallelTasks: MSGRAPH_CLI_PLANNER_CONCURRENCY }
    );

    return result;
  }

  return { load, loadAll, warnings };
}

/**
 * Loads the details of each task, {@link MSGRAPH_CLI_PLANNER_CONCURRENCY} at once.
 *
 * @param graphContext - The Graph context.
 * @param taskIds - The task ids.
 * @returns The details by task id.
 */
export async function loadMsGraphCliPlannerTaskDetails(graphContext: MicrosoftGraphContext, taskIds: readonly string[]): Promise<Map<string, MicrosoftGraphPlannerTaskDetails>> {
  const request = microsoftGraphRequest(graphContext);
  const result = new Map<string, MicrosoftGraphPlannerTaskDetails>();

  await runAsyncTasksForValues(
    [...taskIds],
    async (taskId) => {
      result.set(taskId, await request<MicrosoftGraphPlannerTaskDetails>(microsoftGraphPlannerTaskDetailsRequest(taskId)));
    },
    { maxParallelTasks: MSGRAPH_CLI_PLANNER_CONCURRENCY }
  );

  return result;
}

/**
 * Refuses `--details` before any details call when more than {@link MSGRAPH_CLI_PLANNER_MAX_DETAILS} tasks remain.
 *
 * @param taskCount - The number of tasks left after filtering.
 * @throws {CliError} `INVALID_ARGUMENT` when over the cap.
 */
export function assertMsGraphCliPlannerDetailsCount(taskCount: number): void {
  if (taskCount > MSGRAPH_CLI_PLANNER_MAX_DETAILS) {
    throw new CliError({ message: `--details reads one task at a time and ${taskCount} tasks match; the limit is ${MSGRAPH_CLI_PLANNER_MAX_DETAILS}.`, code: 'INVALID_ARGUMENT', suggestion: 'Narrow the tasks with --plan, --status or --due-before / --due-after, or read one task with planner task <id>.' });
  }
}

// MARK: Plan output
/**
 * One plan in `planner plans`.
 */
export interface MsGraphCliPlannerPlanSummary {
  readonly id: string;
  readonly title?: Maybe<string>;
  readonly containerType?: Maybe<string>;
  readonly containerId?: Maybe<string>;
  readonly createdDateTime?: Maybe<string>;
}

/**
 * Flattens a plan for `planner plans` / `planner plan`.
 *
 * @param plan - The plan.
 * @returns The flat plan, unset fields omitted.
 */
export function msGraphCliPlannerPlanSummary(plan: MicrosoftGraphPlannerPlan): MsGraphCliPlannerPlanSummary {
  return filterUndefinedValues({ id: plan.id, title: plan.title ?? undefined, containerType: plan.container?.type ?? undefined, containerId: plan.container?.containerId ?? undefined, createdDateTime: plan.createdDateTime ?? undefined });
}

/**
 * Returns a plan's named labels, by slot. Unnamed slots are left out.
 *
 * @param context - The plan context.
 * @returns The label names by slot key.
 */
export function msGraphCliPlannerNamedCategories(context: Maybe<MicrosoftGraphPlannerPlanContext>): Record<string, string> {
  const result: Record<string, string> = {};

  Object.entries(context?.details?.categoryDescriptions ?? {})
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0)
    .sort(([a], [b]) => Number(a.slice('category'.length)) - Number(b.slice('category'.length)))
    .forEach(([key, name]) => {
      result[key] = name;
    });

  return result;
}

// MARK: Scope and errors
const PLANNER_RECONNECT_HINT = `Tasks.Read was added to both Microsoft presets after older connections were made. Reconnect at the same level (Switch to Read / Switch to Read + Write under Connected Accounts; no admin is needed), then run ${MSGRAPH_CLI_NAME} auth token-source refresh, which drops the cached pre-reconnect token. Check the token's scopes with ${MSGRAPH_CLI_NAME} auth show.`;
const PLANNER_MEMBERSHIP_HINT = 'Planner reads only the plans of groups you belong to and plans shared with you. Premium plans (Project for the web) are not readable through Microsoft Graph.';

/**
 * Refuses a planner command before any Graph call when the token reports scopes and none of them reads Planner. A
 * token that reports no scopes is let through; Graph then decides.
 *
 * @param input - The token source.
 * @param input.tokenSource - The run's token source; its token is minted when none is cached.
 * @returns Whether a Planner read scope is known to be granted (`undefined` when the token reports no scopes).
 * @throws {CliError} `SCOPE_DENIED` when the token lacks every Planner read scope.
 */
export async function assertMsGraphCliPlannerScope(input: { readonly tokenSource: Pick<CliTokenSource, 'loadToken'> }): Promise<Maybe<boolean>> {
  const { scopes } = await input.tokenSource.loadToken();
  let granted: Maybe<boolean>;

  if (scopes.length > 0) {
    if (!isMicrosoftGraphPlannerReadScopeGranted(scopes)) {
      throw new CliError({ message: `planner commands need ${MICROSOFT_GRAPH_PLANNER_READ_SCOPE}, which this token does not have.`, code: 'SCOPE_DENIED', suggestion: PLANNER_RECONNECT_HINT });
    }

    granted = true;
  }

  return granted;
}

/**
 * Maps a planner command's Graph error: a 403 to `SCOPE_DENIED` with the membership hint (preceded by the reconnect
 * hint when the token's scopes are unknown), a 404 to `NOT_FOUND`. Anything else passes through.
 *
 * @param error - The thrown value.
 * @param granted - Whether a Planner read scope is known to be granted; `undefined` when unknown.
 * @returns The mapped error.
 */
export function msGraphCliPlannerError(error: unknown, granted: Maybe<boolean>): unknown {
  let result = error;

  if (error instanceof MicrosoftGraphError) {
    if (error.status === 403) {
      result = new CliError({ message: error.message, code: 'SCOPE_DENIED', suggestion: granted ? PLANNER_MEMBERSHIP_HINT : `${PLANNER_RECONNECT_HINT} ${PLANNER_MEMBERSHIP_HINT}` });
    } else if (error.status === 404) {
      result = new CliError({ message: error.message, code: 'NOT_FOUND', suggestion: 'Check the plan / task / group id. List your tasks with planner tasks and your plans with planner plans.' });
    }
  }

  return result;
}

/**
 * Runs a planner command's Graph calls: checks the scope ({@link assertMsGraphCliPlannerScope}), runs, then maps
 * errors ({@link msGraphCliPlannerError}).
 *
 * @param input - The token source and the calls.
 * @param input.tokenSource - The run's token source.
 * @param input.run - The Graph calls.
 * @returns The calls' result.
 */
export async function runMsGraphCliPlannerRead<T>(input: { readonly tokenSource: Pick<CliTokenSource, 'loadToken'>; readonly run: () => Promise<T> }): Promise<T> {
  const granted = await assertMsGraphCliPlannerScope(input);

  try {
    return await input.run();
  } catch (e) {
    throw msGraphCliPlannerError(e, granted);
  }
}
