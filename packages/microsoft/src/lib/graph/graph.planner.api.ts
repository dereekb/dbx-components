import { type ISO8601DateString, type Maybe } from '@dereekb/util';
import { isMicrosoftGraphScopeGranted, type MicrosoftGraphScope } from '../oauth/oauth.scope';
import { type MicrosoftGraphRequestInput, microsoftGraphRequest } from './graph.api';
import { type MicrosoftGraphContext } from './graph.config';
import { type MicrosoftGraphCollectPagesResult, microsoftGraphCollectPages } from './graph.page';
import { type MicrosoftGraphIdentitySet, type MicrosoftGraphPage } from './graph.type';

// MARK: Types
/**
 * One of a plan's 25 label slots, `category1` through `category25`.
 */
export type MicrosoftGraphPlannerCategoryKey = `category${number}`;

/**
 * The labels applied to a task: each applied slot is `true`. A slot set to `false` is not applied.
 */
export type MicrosoftGraphPlannerAppliedCategories = Partial<Record<MicrosoftGraphPlannerCategoryKey, boolean>>;

/**
 * One assignee of a task, keyed by the user id in {@link MicrosoftGraphPlannerTask.assignments}.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannerassignment
 */
export interface MicrosoftGraphPlannerAssignment {
  readonly assignedBy?: Maybe<MicrosoftGraphIdentitySet>;
  readonly assignedDateTime?: Maybe<ISO8601DateString>;
  readonly orderHint?: Maybe<string>;
}

/**
 * The subset of a Graph `plannerTask` this package reads.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannertask
 */
export interface MicrosoftGraphPlannerTask {
  readonly id: string;
  readonly '@odata.etag'?: Maybe<string>;
  readonly planId?: Maybe<string>;
  readonly bucketId?: Maybe<string>;
  readonly title?: Maybe<string>;
  /**
   * The task's position in its plan's list view.
   */
  readonly orderHint?: Maybe<string>;
  /**
   * The task's position in the assignee's "Assigned to me" list.
   */
  readonly assigneePriority?: Maybe<string>;
  /**
   * 0 not started, 1–99 in progress, 100 completed.
   */
  readonly percentComplete?: Maybe<number>;
  /**
   * 0 (highest) to 10 (lowest). The Planner UI shows 0–1 as urgent, 2–4 important, 5–7 medium and 8–10 low.
   */
  readonly priority?: Maybe<number>;
  readonly startDateTime?: Maybe<ISO8601DateString>;
  readonly dueDateTime?: Maybe<ISO8601DateString>;
  readonly createdDateTime?: Maybe<ISO8601DateString>;
  readonly completedDateTime?: Maybe<ISO8601DateString>;
  readonly createdBy?: Maybe<MicrosoftGraphIdentitySet>;
  readonly completedBy?: Maybe<MicrosoftGraphIdentitySet>;
  readonly hasDescription?: Maybe<boolean>;
  readonly previewType?: Maybe<string>;
  readonly referenceCount?: Maybe<number>;
  readonly checklistItemCount?: Maybe<number>;
  /**
   * The checklist items not yet checked.
   */
  readonly activeChecklistItemCount?: Maybe<number>;
  readonly conversationThreadId?: Maybe<string>;
  readonly appliedCategories?: Maybe<MicrosoftGraphPlannerAppliedCategories>;
  /**
   * The assignees, keyed by user id.
   */
  readonly assignments?: Maybe<Record<string, MicrosoftGraphPlannerAssignment>>;
}

/**
 * One checklist item of a task, keyed by its id in {@link MicrosoftGraphPlannerTaskDetails.checklist}.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannerchecklistitem
 */
export interface MicrosoftGraphPlannerChecklistItem {
  readonly title?: Maybe<string>;
  readonly isChecked?: Maybe<boolean>;
  readonly orderHint?: Maybe<string>;
  readonly lastModifiedDateTime?: Maybe<ISO8601DateString>;
  readonly lastModifiedBy?: Maybe<MicrosoftGraphIdentitySet>;
}

/**
 * One attachment link of a task, keyed by its URL (with `%`, `.`, `:`, `@` and `#` percent-encoded) in
 * {@link MicrosoftGraphPlannerTaskDetails.references}.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannerexternalreference
 */
export interface MicrosoftGraphPlannerExternalReference {
  readonly alias?: Maybe<string>;
  /**
   * The kind of resource, e.g. `PowerPoint`, `Word`, `Excel` or `Other`.
   */
  readonly type?: Maybe<string>;
  /**
   * An order hint: the reference sorted first is shown in the task's preview.
   */
  readonly previewPriority?: Maybe<string>;
  readonly lastModifiedDateTime?: Maybe<ISO8601DateString>;
  readonly lastModifiedBy?: Maybe<MicrosoftGraphIdentitySet>;
}

/**
 * The subset of a Graph `plannerTaskDetails` this package reads.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannertaskdetails
 */
export interface MicrosoftGraphPlannerTaskDetails {
  readonly id: string;
  readonly description?: Maybe<string>;
  readonly previewType?: Maybe<string>;
  readonly checklist?: Maybe<Record<string, MicrosoftGraphPlannerChecklistItem>>;
  readonly references?: Maybe<Record<string, MicrosoftGraphPlannerExternalReference>>;
}

/**
 * What a plan belongs to: a group (Microsoft 365 group or team), a roster, a project or a driveItem.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannerplancontainer
 */
export interface MicrosoftGraphPlannerPlanContainer {
  readonly containerId?: Maybe<string>;
  readonly type?: Maybe<string>;
  readonly url?: Maybe<string>;
}

/**
 * The subset of a Graph `plannerPlan` this package reads.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannerplan
 */
export interface MicrosoftGraphPlannerPlan {
  readonly id: string;
  readonly title?: Maybe<string>;
  readonly owner?: Maybe<string>;
  readonly createdDateTime?: Maybe<ISO8601DateString>;
  readonly createdBy?: Maybe<MicrosoftGraphIdentitySet>;
  readonly container?: Maybe<MicrosoftGraphPlannerPlanContainer>;
}

/**
 * The subset of a Graph `plannerPlanDetails` this package reads.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannerplandetails
 */
export interface MicrosoftGraphPlannerPlanDetails {
  readonly id: string;
  /**
   * The label names, by slot. An unnamed slot is null or absent.
   */
  readonly categoryDescriptions?: Maybe<Partial<Record<MicrosoftGraphPlannerCategoryKey, Maybe<string>>>>;
  readonly sharedWith?: Maybe<Record<string, boolean>>;
}

/**
 * The subset of a Graph `plannerBucket` this package reads.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannerbucket
 */
export interface MicrosoftGraphPlannerBucket {
  readonly id: string;
  readonly name?: Maybe<string>;
  readonly planId?: Maybe<string>;
  readonly orderHint?: Maybe<string>;
}

/**
 * A plan with its details and buckets, used to name a task's plan, bucket and labels. Any part may be missing
 * (e.g. when the user cannot read the plan).
 */
export interface MicrosoftGraphPlannerPlanContext {
  readonly plan?: Maybe<MicrosoftGraphPlannerPlan>;
  readonly details?: Maybe<MicrosoftGraphPlannerPlanDetails>;
  readonly buckets?: Maybe<readonly MicrosoftGraphPlannerBucket[]>;
}

// MARK: Scope
/**
 * The least-privileged delegated scope that reads Planner tasks and plans.
 */
export const MICROSOFT_GRAPH_PLANNER_READ_SCOPE: MicrosoftGraphScope = 'Tasks.Read';

/**
 * Every delegated scope Graph accepts for the Planner reads, least privileged first.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/planneruser-list-tasks#permissions
 */
export const MICROSOFT_GRAPH_PLANNER_READ_ACCEPTED_SCOPES: readonly MicrosoftGraphScope[] = [MICROSOFT_GRAPH_PLANNER_READ_SCOPE, 'Tasks.ReadWrite', 'Group.Read.All', 'Group.ReadWrite.All'];

/**
 * Returns whether the granted scopes include any scope Graph accepts for the Planner reads.
 *
 * @param scopes - The granted scopes.
 * @returns True when Planner can be read.
 */
export function isMicrosoftGraphPlannerReadScopeGranted(scopes: Maybe<readonly string[]>): boolean {
  return MICROSOFT_GRAPH_PLANNER_READ_ACCEPTED_SCOPES.some((scope) => isMicrosoftGraphScopeGranted(scopes, scope));
}

// MARK: Requests
function plannerGet(path: string): MicrosoftGraphRequestInput {
  return { method: 'GET', path };
}

/**
 * Builds the GET of the tasks assigned to the signed-in user. Requires `Tasks.Read`.
 *
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/planneruser-list-tasks
 */
export function microsoftGraphPlannerMyTasksRequest(): MicrosoftGraphRequestInput {
  return plannerGet('/me/planner/tasks');
}

/**
 * Builds the GET of the plans shared with the signed-in user. Requires `Tasks.Read`.
 *
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/planneruser-list-plans
 */
export function microsoftGraphPlannerMyPlansRequest(): MicrosoftGraphRequestInput {
  return plannerGet('/me/planner/plans');
}

/**
 * Builds the GET of a group's plans. Requires `Tasks.Read`.
 *
 * @param groupId - The Microsoft 365 group id (a team's id is its group id).
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/plannergroup-list-plans
 */
export function microsoftGraphPlannerGroupPlansRequest(groupId: string): MicrosoftGraphRequestInput {
  return plannerGet(`/groups/${encodeURIComponent(groupId)}/planner/plans`);
}

/**
 * Builds the GET of a plan. Requires `Tasks.Read`.
 *
 * @param planId - The plan id.
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/plannerplan-get
 */
export function microsoftGraphPlannerPlanRequest(planId: string): MicrosoftGraphRequestInput {
  return plannerGet(`/planner/plans/${encodeURIComponent(planId)}`);
}

/**
 * Builds the GET of a plan's details (its label names). Requires `Tasks.Read`.
 *
 * @param planId - The plan id.
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/plannerplandetails-get
 */
export function microsoftGraphPlannerPlanDetailsRequest(planId: string): MicrosoftGraphRequestInput {
  return plannerGet(`/planner/plans/${encodeURIComponent(planId)}/details`);
}

/**
 * Builds the GET of a plan's buckets. Requires `Tasks.Read`.
 *
 * @param planId - The plan id.
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/plannerplan-list-buckets
 */
export function microsoftGraphPlannerPlanBucketsRequest(planId: string): MicrosoftGraphRequestInput {
  return plannerGet(`/planner/plans/${encodeURIComponent(planId)}/buckets`);
}

/**
 * Builds the GET of every task in a plan, whoever it is assigned to. Requires `Tasks.Read`.
 *
 * @param planId - The plan id.
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/plannerplan-list-tasks
 */
export function microsoftGraphPlannerPlanTasksRequest(planId: string): MicrosoftGraphRequestInput {
  return plannerGet(`/planner/plans/${encodeURIComponent(planId)}/tasks`);
}

/**
 * Builds the GET of a task. Requires `Tasks.Read`.
 *
 * @param taskId - The task id.
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/plannertask-get
 */
export function microsoftGraphPlannerTaskRequest(taskId: string): MicrosoftGraphRequestInput {
  return plannerGet(`/planner/tasks/${encodeURIComponent(taskId)}`);
}

/**
 * Builds the GET of a task's details (description, checklist and references). Requires `Tasks.Read`.
 *
 * @param taskId - The task id.
 * @returns The request.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/plannertaskdetails-get
 */
export function microsoftGraphPlannerTaskDetailsRequest(taskId: string): MicrosoftGraphRequestInput {
  return plannerGet(`/planner/tasks/${encodeURIComponent(taskId)}/details`);
}

// MARK: Reads
export interface ListMyPlannerTasksInput {
  /**
   * Stops after this many pages. Defaults to `DEFAULT_MICROSOFT_GRAPH_MAX_PAGES`.
   */
  readonly maxPages?: Maybe<number>;
}

/**
 * Lists the tasks assigned to the signed-in user, following `@odata.nextLink`. Requires `Tasks.Read`.
 *
 * Graph documents no OData query parameters on this list, so filter the result client-side.
 *
 * @param context - Fetch function and access-token source each request is sent with.
 * @returns Function that collects the tasks; `nextLink` is set when the read stopped at `maxPages`.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/planneruser-list-tasks
 */
export function listMyPlannerTasks(context: MicrosoftGraphContext): (input?: Maybe<ListMyPlannerTasksInput>) => Promise<MicrosoftGraphCollectPagesResult<MicrosoftGraphPlannerTask>> {
  const collect = microsoftGraphCollectPages(context);
  return (input) => collect<MicrosoftGraphPlannerTask>({ path: microsoftGraphPlannerMyTasksRequest().path, maxPages: input?.maxPages });
}

/**
 * Loads a plan, its details and its buckets in parallel. Requires `Tasks.Read`.
 *
 * @param context - Fetch function and access-token source each request is sent with.
 * @returns Function that loads the plan context. Rejects when any of the three reads fails.
 */
export function loadPlannerPlanContext(context: MicrosoftGraphContext): (planId: string) => Promise<MicrosoftGraphPlannerPlanContext> {
  const request = microsoftGraphRequest(context);

  return async (planId) => {
    const [plan, details, buckets] = await Promise.all([
      request<MicrosoftGraphPlannerPlan>(microsoftGraphPlannerPlanRequest(planId)),
      request<MicrosoftGraphPlannerPlanDetails>(microsoftGraphPlannerPlanDetailsRequest(planId)),
      request<MicrosoftGraphPage<MicrosoftGraphPlannerBucket>>(microsoftGraphPlannerPlanBucketsRequest(planId))
    ]);
    return { plan, details, buckets: buckets.value ?? [] };
  };
}

// MARK: Helpers
/**
 * A task's progress, as the Planner UI shows it.
 */
export type MicrosoftGraphPlannerTaskStatus = 'notStarted' | 'inProgress' | 'completed';

/**
 * A task's priority, as the Planner UI shows it.
 */
export type MicrosoftGraphPlannerPriorityLabel = 'urgent' | 'important' | 'medium' | 'low';

/**
 * Returns a task's status from its `percentComplete`: 100 completed, 1–99 in progress, otherwise not started.
 *
 * @param percentComplete - The task's `percentComplete`.
 * @returns The status.
 */
export function microsoftGraphPlannerTaskStatus(percentComplete: Maybe<number>): MicrosoftGraphPlannerTaskStatus {
  let result: MicrosoftGraphPlannerTaskStatus = 'notStarted';

  if (percentComplete != null && percentComplete >= 100) {
    result = 'completed';
  } else if (percentComplete != null && percentComplete > 0) {
    result = 'inProgress';
  }

  return result;
}

/**
 * Returns the Planner UI label of a task priority: 0–1 urgent, 2–4 important, 5–7 medium, 8–10 low.
 *
 * @param priority - The task's `priority`.
 * @returns The label, or undefined when the priority is unset.
 *
 * @see https://learn.microsoft.com/en-us/graph/api/resources/plannertask#properties
 */
export function microsoftGraphPlannerPriorityLabel(priority: Maybe<number>): Maybe<MicrosoftGraphPlannerPriorityLabel> {
  let result: Maybe<MicrosoftGraphPlannerPriorityLabel>;

  if (priority != null) {
    if (priority <= 1) {
      result = 'urgent';
    } else if (priority <= 4) {
      result = 'important';
    } else if (priority <= 7) {
      result = 'medium';
    } else {
      result = 'low';
    }
  }

  return result;
}

/**
 * Compares two Planner order hints. Graph orders them by character code (ordinal), not by locale, so this
 * never uses `localeCompare`. A missing hint sorts last.
 *
 * @param a - The first hint.
 * @param b - The second hint.
 * @returns Negative when `a` sorts first, positive when `b` does, 0 when equal.
 *
 * @see https://learn.microsoft.com/en-us/graph/planner-order-hint-format
 */
export function microsoftGraphPlannerCompareOrderHints(a: Maybe<string>, b: Maybe<string>): number {
  let result: number;

  if (a == null || b == null) {
    result = (a == null ? 1 : 0) - (b == null ? 1 : 0);
  } else if (a < b) {
    result = -1;
  } else if (a > b) {
    result = 1;
  } else {
    result = 0;
  }

  return result;
}

/**
 * A checklist item, flattened.
 */
export interface MicrosoftGraphPlannerChecklistItemSummary {
  readonly id: string;
  readonly title: string;
  readonly isChecked: boolean;
}

/**
 * Returns a task's checklist in display (`orderHint`) order.
 *
 * @param details - The task details.
 * @returns The checklist items.
 */
export function microsoftGraphPlannerChecklistItems(details: Maybe<Pick<MicrosoftGraphPlannerTaskDetails, 'checklist'>>): MicrosoftGraphPlannerChecklistItemSummary[] {
  return Object.entries(details?.checklist ?? {})
    .sort(([, a], [, b]) => microsoftGraphPlannerCompareOrderHints(a.orderHint, b.orderHint))
    .map(([id, item]) => ({ id, title: item.title ?? '', isChecked: item.isChecked ?? false }));
}

/**
 * A task reference (attachment link), flattened.
 */
export interface MicrosoftGraphPlannerReferenceSummary {
  readonly url: string;
  readonly alias?: Maybe<string>;
  readonly type?: Maybe<string>;
}

/**
 * Returns a task's references in preview (`previewPriority`) order, with each URL key decoded. A key that does
 * not decode (a malformed `%` escape) is kept as is.
 *
 * @param details - The task details.
 * @returns The references.
 */
export function microsoftGraphPlannerReferences(details: Maybe<Pick<MicrosoftGraphPlannerTaskDetails, 'references'>>): MicrosoftGraphPlannerReferenceSummary[] {
  return Object.entries(details?.references ?? {})
    .sort(([, a], [, b]) => microsoftGraphPlannerCompareOrderHints(a.previewPriority, b.previewPriority))
    .map(([key, reference]) => {
      let url: string;

      try {
        url = decodeURIComponent(key);
      } catch {
        url = key;
      }

      return { url, ...(reference.alias ? { alias: reference.alias } : {}), ...(reference.type ? { type: reference.type } : {}) };
    });
}

function plannerCategoryNumber(key: string): number {
  return Number(key.slice('category'.length));
}

/**
 * Returns a task's applied labels in slot order: only the slots set to `true`, each mapped to its name in the
 * plan details when that name is non-empty, else left as its slot key (`category3`).
 *
 * @param task - The task.
 * @param planDetails - The plan details carrying the label names, when loaded.
 * @returns The labels.
 */
export function microsoftGraphPlannerTaskCategories(task: Pick<MicrosoftGraphPlannerTask, 'appliedCategories'>, planDetails?: Maybe<Pick<MicrosoftGraphPlannerPlanDetails, 'categoryDescriptions'>>): string[] {
  const names = planDetails?.categoryDescriptions ?? {};

  return Object.entries(task.appliedCategories ?? {})
    .filter(([, applied]) => applied === true)
    .map(([key]) => key)
    .sort((a, b) => plannerCategoryNumber(a) - plannerCategoryNumber(b))
    .map((key) => names[key as MicrosoftGraphPlannerCategoryKey] || key);
}

/**
 * The value {@link microsoftGraphPlannerTaskSummary} uses for the signed-in user in place of their user id.
 */
export const MICROSOFT_GRAPH_PLANNER_ME = 'me';

/**
 * The compact, flat view of a task {@link microsoftGraphPlannerTaskSummary} returns.
 */
export interface MicrosoftGraphPlannerTaskSummary {
  readonly id: string;
  readonly title: string;
  readonly status: MicrosoftGraphPlannerTaskStatus;
  readonly percentComplete: number;
  readonly priority?: Maybe<MicrosoftGraphPlannerPriorityLabel>;
  readonly planId?: Maybe<string>;
  readonly bucketId?: Maybe<string>;
  /**
   * The label names, or slot keys when the plan details were not loaded or the slot is unnamed.
   */
  readonly categories: string[];
  readonly hasDescription: boolean;
  readonly referenceCount: number;
  /**
   * The assignees: `me` first, then other users by id.
   */
  readonly assignees: string[];
  readonly startDateTime?: Maybe<ISO8601DateString>;
  readonly dueDateTime?: Maybe<ISO8601DateString>;
  readonly createdDateTime?: Maybe<ISO8601DateString>;
  readonly completedDateTime?: Maybe<ISO8601DateString>;
  /**
   * `me` or a user id.
   */
  readonly createdBy?: Maybe<string>;
  /**
   * `me` or a user id.
   */
  readonly completedBy?: Maybe<string>;
  readonly checklistDone?: Maybe<number>;
  readonly checklistTotal?: Maybe<number>;
  readonly planTitle?: Maybe<string>;
  readonly bucketName?: Maybe<string>;
  readonly description?: Maybe<string>;
  readonly checklist?: Maybe<MicrosoftGraphPlannerChecklistItemSummary[]>;
  readonly references?: Maybe<MicrosoftGraphPlannerReferenceSummary[]>;
}

export interface MicrosoftGraphPlannerTaskSummaryInput {
  /**
   * The signed-in user's id. Matching user ids become `me`.
   */
  readonly meId?: Maybe<string>;
  /**
   * The task's plan context, which adds `planTitle`, `bucketName` and label names.
   */
  readonly planContext?: Maybe<MicrosoftGraphPlannerPlanContext>;
  /**
   * The task details, which add `description`, `checklist` and `references`.
   */
  readonly details?: Maybe<MicrosoftGraphPlannerTaskDetails>;
}

/**
 * Returns the compact, flat view of a task: the Planner UI's status and priority labels, `me` in place of the
 * signed-in user's id, label names, and (when given) plan, bucket and details fields. Fields that only order or
 * version the task (`orderHint`, `assigneePriority`, `@odata.etag`, `conversationThreadId`, `previewType`) are
 * dropped; read the raw task for them.
 *
 * @param task - The task.
 * @param input - The signed-in user's id, plan context and task details.
 * @returns The summary. Unset optional fields are omitted.
 */
export function microsoftGraphPlannerTaskSummary(task: MicrosoftGraphPlannerTask, input?: Maybe<MicrosoftGraphPlannerTaskSummaryInput>): MicrosoftGraphPlannerTaskSummary {
  const { meId, planContext, details } = input ?? {};
  const userRef = (id: Maybe<string>): Maybe<string> => (id != null && id === meId ? MICROSOFT_GRAPH_PLANNER_ME : (id ?? undefined));
  const assigneeIds = Object.keys(task.assignments ?? {});
  const assignees = [...assigneeIds.filter((id) => id === meId).map(() => MICROSOFT_GRAPH_PLANNER_ME), ...assigneeIds.filter((id) => id !== meId)];
  const percentComplete = task.percentComplete ?? 0;

  const summary: Record<string, unknown> = {
    id: task.id,
    title: task.title ?? '',
    status: microsoftGraphPlannerTaskStatus(percentComplete),
    percentComplete,
    priority: microsoftGraphPlannerPriorityLabel(task.priority),
    planId: task.planId,
    bucketId: task.bucketId,
    categories: microsoftGraphPlannerTaskCategories(task, planContext?.details),
    hasDescription: task.hasDescription ?? false,
    referenceCount: task.referenceCount ?? 0,
    assignees,
    startDateTime: task.startDateTime,
    dueDateTime: task.dueDateTime,
    createdDateTime: task.createdDateTime,
    completedDateTime: task.completedDateTime,
    createdBy: userRef(task.createdBy?.user?.id),
    completedBy: userRef(task.completedBy?.user?.id)
  };

  const checklistTotal = task.checklistItemCount ?? 0;

  if (checklistTotal > 0) {
    summary['checklistDone'] = checklistTotal - (task.activeChecklistItemCount ?? 0);
    summary['checklistTotal'] = checklistTotal;
  }

  if (planContext) {
    summary['planTitle'] = planContext.plan?.title;
    summary['bucketName'] = planContext.buckets?.find((bucket) => bucket.id === task.bucketId)?.name;
  }

  if (details) {
    summary['description'] = details.description || undefined;
    summary['checklist'] = microsoftGraphPlannerChecklistItems(details);
    summary['references'] = microsoftGraphPlannerReferences(details);
  }

  Object.keys(summary).forEach((key) => {
    if (summary[key] == null) {
      delete summary[key];
    }
  });

  return summary as unknown as MicrosoftGraphPlannerTaskSummary;
}
