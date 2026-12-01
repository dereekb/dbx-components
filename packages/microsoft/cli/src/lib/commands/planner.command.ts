import {
  type MicrosoftGraphPlannerPlan,
  type MicrosoftGraphPlannerPlanContext,
  type MicrosoftGraphPlannerTask,
  type MicrosoftGraphPlannerTaskDetails,
  type MicrosoftGraphPlannerTaskSummary,
  listMyPlannerTasks,
  loadPlannerPlanContext,
  microsoftGraphPlannerCompareOrderHints,
  microsoftGraphPlannerGroupPlansRequest,
  microsoftGraphPlannerMyPlansRequest,
  microsoftGraphPlannerPlanTasksRequest,
  microsoftGraphPlannerTaskDetailsRequest,
  microsoftGraphPlannerTaskRequest,
  microsoftGraphPlannerTaskSummary,
  microsoftGraphCollectPages,
  microsoftGraphRequest,
  microsoftGraphRequestAllPages
} from '@dereekb/microsoft';
import { type Maybe } from '@dereekb/util';
import type { Argv, CommandModule } from 'yargs';
import { msGraphCommandHandler } from '../middleware/auth.middleware';
import { parseMsGraphCliDateOption } from '../util/option';
import { outputMsGraphCliResult } from '../util/output';
import {
  DEFAULT_MSGRAPH_CLI_PLANNER_MAX_PAGES,
  MSGRAPH_CLI_PLANNER_STATUS_FILTERS,
  type MsGraphCliPlannerStatusFilter,
  type MsGraphCliPlannerTaskFilter,
  assertMsGraphCliPlannerDetailsCount,
  loadMsGraphCliPlannerTaskDetails,
  msGraphCliPlannerNamedCategories,
  msGraphCliPlannerPlanContextCache,
  msGraphCliPlannerPlanSummary,
  msGraphCliPlannerTaskMatches,
  readMsGraphCliMeId,
  runMsGraphCliPlannerRead,
  sortMsGraphCliPlannerTasksByAssigneePriority,
  sortMsGraphCliPlannerTasksByOrderHint
} from '../util/planner';

function statusOption<T>(yargs: Argv<T>, defaultStatus: MsGraphCliPlannerStatusFilter) {
  return yargs.option('status', { type: 'string', choices: MSGRAPH_CLI_PLANNER_STATUS_FILTERS as MsGraphCliPlannerStatusFilter[], default: defaultStatus, describe: 'open (below 100% complete), completed, or all' });
}

function warningsMeta(warnings: readonly string[]): Record<string, unknown> | undefined {
  return warnings.length > 0 ? { warnings: [...warnings] } : undefined;
}

export const PLANNER_TASKS_COMMAND: CommandModule = {
  command: 'tasks',
  describe: 'List the Planner tasks assigned to you ("Assigned to me"), in your assignee order',
  builder: (yargs: Argv) =>
    statusOption(yargs, 'open')
      .option('plan', { type: 'string', describe: 'Keep only the tasks of this plan id' })
      .option('due-before', { type: 'string', describe: 'Keep only tasks due before this date or instant (undated tasks are dropped)' })
      .option('due-after', { type: 'string', describe: 'Keep only tasks due at or after this date or instant (undated tasks are dropped)' })
      .option('expand', { type: 'boolean', default: false, describe: 'Add plan title, bucket name and label names (3 reads per distinct plan)' })
      .option('details', { type: 'boolean', default: false, describe: 'Add description, checklist and references (1 read per task; at most 100 tasks)' })
      .option('max-pages', { type: 'number', default: DEFAULT_MSGRAPH_CLI_PLANNER_MAX_PAGES, describe: 'Stop after this many pages of tasks' }),
  handler: msGraphCommandHandler(async (argv: any, { graphContext, tokenSource }) => {
    const filter: MsGraphCliPlannerTaskFilter = { status: argv.status ?? 'open', planId: argv.plan, dueBefore: parseMsGraphCliDateOption('due-before', argv.dueBefore), dueAfter: parseMsGraphCliDateOption('due-after', argv.dueAfter) };
    const maxPages = argv.maxPages ?? DEFAULT_MSGRAPH_CLI_PLANNER_MAX_PAGES;
    const warnings: string[] = [];

    const summaries = await runMsGraphCliPlannerRead({
      tokenSource,
      run: async () => {
        const [page, meId] = await Promise.all([listMyPlannerTasks(graphContext)({ maxPages }), readMsGraphCliMeId(graphContext)]);

        if (page.nextLink) {
          warnings.push(`Stopped after ${page.pageCount} pages (--max-pages ${maxPages}); more tasks remain unread. Raise --max-pages to read them.`);
        }

        const tasks = sortMsGraphCliPlannerTasksByAssigneePriority(page.items.filter((task) => msGraphCliPlannerTaskMatches(task, filter)));

        if (argv.details) {
          assertMsGraphCliPlannerDetailsCount(tasks.length);
        }

        const planCache = msGraphCliPlannerPlanContextCache(graphContext);
        const [planContexts, details] = await Promise.all([
          argv.expand ? planCache.loadAll(tasks.map((x) => x.planId).filter((x): x is string => Boolean(x))) : undefined,
          argv.details
            ? loadMsGraphCliPlannerTaskDetails(
                graphContext,
                tasks.map((x) => x.id)
              )
            : undefined
        ]);
        warnings.push(...planCache.warnings);

        return tasks.map((task) => microsoftGraphPlannerTaskSummary(task, { meId, planContext: task.planId ? planContexts?.get(task.planId) : undefined, details: details?.get(task.id) }));
      }
    });

    outputMsGraphCliResult(summaries, warningsMeta(warnings));
  })
};

export const PLANNER_TASK_COMMAND: CommandModule = {
  command: 'task <id>',
  describe: 'Read one Planner task with its description, checklist, references, plan, bucket and label names',
  builder: (yargs: Argv) => yargs.positional('id', { type: 'string', demandOption: true, describe: 'The task id' }),
  handler: msGraphCommandHandler(async (argv: any, { graphContext, tokenSource }) => {
    const request = microsoftGraphRequest(graphContext);
    const planCache = msGraphCliPlannerPlanContextCache(graphContext);
    const taskId = String(argv.id);

    const summary = await runMsGraphCliPlannerRead({
      tokenSource,
      run: async () => {
        const task = await request<MicrosoftGraphPlannerTask>(microsoftGraphPlannerTaskRequest(taskId));
        const [details, meId, planContext] = await Promise.all([request<MicrosoftGraphPlannerTaskDetails>(microsoftGraphPlannerTaskDetailsRequest(taskId)), readMsGraphCliMeId(graphContext), task.planId ? planCache.load(task.planId) : undefined]);
        return microsoftGraphPlannerTaskSummary(task, { meId, planContext, details });
      }
    });

    outputMsGraphCliResult(summary, warningsMeta(planCache.warnings));
  })
};

export const PLANNER_PLANS_COMMAND: CommandModule = {
  command: 'plans',
  describe: "List the Planner plans shared with you, or a group's plans with --group (a team's id is its group id; see teams list)",
  builder: (yargs: Argv) => yargs.option('group', { type: 'string', describe: 'A Microsoft 365 group (or team) id: list its plans instead' }),
  handler: msGraphCommandHandler(async (argv: any, { graphContext, tokenSource }) => {
    const request = argv.group ? microsoftGraphPlannerGroupPlansRequest(String(argv.group)) : microsoftGraphPlannerMyPlansRequest();
    const plans = await runMsGraphCliPlannerRead({ tokenSource, run: () => microsoftGraphRequestAllPages(graphContext)<MicrosoftGraphPlannerPlan>({ path: request.path }) });
    outputMsGraphCliResult(plans.map(msGraphCliPlannerPlanSummary));
  })
};

export const PLANNER_PLAN_COMMAND: CommandModule = {
  command: 'plan <id>',
  describe: "Read a Planner plan: its named labels and buckets in order, and with --tasks every task in the plan (whoever it's assigned to)",
  builder: (yargs: Argv) =>
    statusOption(yargs.positional('id', { type: 'string', demandOption: true, describe: 'The plan id' }).option('tasks', { type: 'boolean', default: false, describe: "Add the plan's tasks, in plan order" }), 'all').option('max-pages', {
      type: 'number',
      default: DEFAULT_MSGRAPH_CLI_PLANNER_MAX_PAGES,
      describe: 'With --tasks, stop after this many pages of tasks'
    }),
  handler: msGraphCommandHandler(async (argv: any, { graphContext, tokenSource }) => {
    const planId = String(argv.id);
    const maxPages = argv.maxPages ?? DEFAULT_MSGRAPH_CLI_PLANNER_MAX_PAGES;
    const warnings: string[] = [];

    const output = await runMsGraphCliPlannerRead({
      tokenSource,
      run: async () => {
        const [context, taskPage, meId] = await Promise.all([
          loadPlannerPlanContext(graphContext)(planId),
          argv.tasks ? microsoftGraphCollectPages(graphContext)<MicrosoftGraphPlannerTask>({ path: microsoftGraphPlannerPlanTasksRequest(planId).path, maxPages }) : undefined,
          argv.tasks ? readMsGraphCliMeId(graphContext) : undefined
        ]);
        let tasks: Maybe<MicrosoftGraphPlannerTaskSummary[]>;

        if (taskPage) {
          if (taskPage.nextLink) {
            warnings.push(`Stopped after ${taskPage.pageCount} pages (--max-pages ${maxPages}); more tasks remain unread. Raise --max-pages to read them.`);
          }

          tasks = sortMsGraphCliPlannerTasksByOrderHint(taskPage.items.filter((task) => msGraphCliPlannerTaskMatches(task, { status: argv.status ?? 'all' }))).map((task) => microsoftGraphPlannerTaskSummary(task, { meId, planContext: context }));
        }

        return planOutput(planId, context, tasks);
      }
    });

    outputMsGraphCliResult(output, warningsMeta(warnings));
  })
};

function planOutput(planId: string, context: MicrosoftGraphPlannerPlanContext, tasks: Maybe<MicrosoftGraphPlannerTaskSummary[]>) {
  const buckets = [...(context.buckets ?? [])].sort((a, b) => microsoftGraphPlannerCompareOrderHints(a.orderHint, b.orderHint)).map((bucket) => ({ id: bucket.id, name: bucket.name ?? '' }));
  return { ...msGraphCliPlannerPlanSummary(context.plan ?? { id: planId }), categories: msGraphCliPlannerNamedCategories(context), buckets, ...(tasks ? { tasks } : {}) };
}

export const PLANNER_COMMAND: CommandModule = {
  command: 'planner',
  describe: 'Read your Microsoft Planner tasks and plans (read only; Tasks.Read)',
  builder: (yargs: Argv) => yargs.command(PLANNER_TASKS_COMMAND).command(PLANNER_TASK_COMMAND).command(PLANNER_PLANS_COMMAND).command(PLANNER_PLAN_COMMAND).demandCommand(1, 'Please specify a planner subcommand.'),
  handler: () => undefined
};
