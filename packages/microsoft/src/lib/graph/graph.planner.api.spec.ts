import { describe, expect, it } from 'vitest';
import { type FetchHandler } from '@dereekb/util/fetch';
import { microsoftGraphFactory } from './graph.factory';
import {
  type MicrosoftGraphPlannerTask,
  isMicrosoftGraphPlannerReadScopeGranted,
  listMyPlannerTasks,
  loadPlannerPlanContext,
  microsoftGraphPlannerChecklistItems,
  microsoftGraphPlannerCompareOrderHints,
  microsoftGraphPlannerGroupPlansRequest,
  microsoftGraphPlannerMyPlansRequest,
  microsoftGraphPlannerMyTasksRequest,
  microsoftGraphPlannerPlanBucketsRequest,
  microsoftGraphPlannerPlanDetailsRequest,
  microsoftGraphPlannerPlanRequest,
  microsoftGraphPlannerPlanTasksRequest,
  microsoftGraphPlannerPriorityLabel,
  microsoftGraphPlannerReferences,
  microsoftGraphPlannerTaskCategories,
  microsoftGraphPlannerTaskDetailsRequest,
  microsoftGraphPlannerTaskRequest,
  microsoftGraphPlannerTaskStatus,
  microsoftGraphPlannerTaskSummary
} from './graph.planner.api';

function recordingGraph(answer: (request: Request) => Response) {
  const requests: Request[] = [];
  const fetchHandler: FetchHandler = async (request) => {
    requests.push(request.clone());
    return answer(request);
  };

  const { graphContext } = microsoftGraphFactory({ fetchHandler })({ accessTokenGetter: () => 'token' });
  return { graphContext, requests };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(body == null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('planner', () => {
  describe('requests', () => {
    it('builds every read path with ids encoded and no query', () => {
      // models: planneruser-list-tasks, planneruser-list-plans, plannergroup-list-plans, plannerplan-get, plannerplandetails-get, plannerplan-list-buckets, plannerplan-list-tasks, plannertask-get, plannertaskdetails-get — none documents OData params
      const id = 'a/b';
      const requests = [
        microsoftGraphPlannerMyTasksRequest(),
        microsoftGraphPlannerMyPlansRequest(),
        microsoftGraphPlannerGroupPlansRequest(id),
        microsoftGraphPlannerPlanRequest(id),
        microsoftGraphPlannerPlanDetailsRequest(id),
        microsoftGraphPlannerPlanBucketsRequest(id),
        microsoftGraphPlannerPlanTasksRequest(id),
        microsoftGraphPlannerTaskRequest(id),
        microsoftGraphPlannerTaskDetailsRequest(id)
      ];

      expect(requests.map((x) => x.path)).toEqual(['/me/planner/tasks', '/me/planner/plans', '/groups/a%2Fb/planner/plans', '/planner/plans/a%2Fb', '/planner/plans/a%2Fb/details', '/planner/plans/a%2Fb/buckets', '/planner/plans/a%2Fb/tasks', '/planner/tasks/a%2Fb', '/planner/tasks/a%2Fb/details']);
      requests.forEach((x) => {
        expect(x.method).toBe('GET');
        expect(x.query).toBeUndefined();
      });
    });
  });

  describe('scope', () => {
    it('accepts Tasks.Read and the broader Planner scopes only', () => {
      // models: planneruser-list-tasks#permissions — Tasks.Read least privileged; Tasks.ReadWrite, Group.Read.All, Group.ReadWrite.All also accepted
      expect(isMicrosoftGraphPlannerReadScopeGranted(['tasks.read'])).toBe(true);
      expect(isMicrosoftGraphPlannerReadScopeGranted(['Tasks.ReadWrite'])).toBe(true);
      expect(isMicrosoftGraphPlannerReadScopeGranted(['Group.Read.All'])).toBe(true);
      expect(isMicrosoftGraphPlannerReadScopeGranted(['Group.ReadWrite.All'])).toBe(true);
      expect(isMicrosoftGraphPlannerReadScopeGranted(['User.Read', 'Mail.Read'])).toBe(false);
      expect(isMicrosoftGraphPlannerReadScopeGranted(undefined)).toBe(false);
    });
  });

  describe('listMyPlannerTasks()', () => {
    it('follows @odata.nextLink and reports the unread link when stopped at maxPages', async () => {
      // models: planneruser-list-tasks — pages via @odata.nextLink
      const graph = recordingGraph((request) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? '0');
        return jsonResponse({ value: [{ id: `t${page}` }], '@odata.nextLink': `https://graph.microsoft.com/v1.0/me/planner/tasks?page=${page + 1}` });
      });

      const result = await listMyPlannerTasks(graph.graphContext)({ maxPages: 2 });

      expect(result.items.map((x) => x.id)).toEqual(['t0', 't1']);
      expect(result.pageCount).toBe(2);
      expect(result.nextLink).toContain('page=2');
      expect(graph.requests).toHaveLength(2);
    });

    it('returns no nextLink after the last page', async () => {
      const graph = recordingGraph(() => jsonResponse({ value: [{ id: 't0' }] }));
      const result = await listMyPlannerTasks(graph.graphContext)();
      expect(result.items).toHaveLength(1);
      expect(result.nextLink).toBeUndefined();
    });
  });

  describe('loadPlannerPlanContext()', () => {
    it('reads the plan, its details and buckets in exactly 3 GETs', async () => {
      // models: plannerplan-get, plannerplandetails-get, plannerplan-list-buckets
      const graph = recordingGraph((request) => {
        const path = new URL(request.url).pathname;
        let body: unknown = { id: 'p1', title: 'Plan' };

        if (path.endsWith('/details')) {
          body = { id: 'p1', categoryDescriptions: { category1: 'Red' } };
        } else if (path.endsWith('/buckets')) {
          body = { value: [{ id: 'b1', name: 'To do' }] };
        }

        return jsonResponse(body);
      });

      const context = await loadPlannerPlanContext(graph.graphContext)('p1');

      expect(graph.requests).toHaveLength(3);
      expect(context.plan?.title).toBe('Plan');
      expect(context.details?.categoryDescriptions?.['category1']).toBe('Red');
      expect(context.buckets?.[0].name).toBe('To do');
    });
  });

  describe('helpers', () => {
    it('maps percentComplete to a status at the boundaries', () => {
      // models: plannertask percentComplete — 0 not started, 1–99 in progress, 100 completed
      expect(microsoftGraphPlannerTaskStatus(0)).toBe('notStarted');
      expect(microsoftGraphPlannerTaskStatus(1)).toBe('inProgress');
      expect(microsoftGraphPlannerTaskStatus(50)).toBe('inProgress');
      expect(microsoftGraphPlannerTaskStatus(99)).toBe('inProgress');
      expect(microsoftGraphPlannerTaskStatus(100)).toBe('completed');
      expect(microsoftGraphPlannerTaskStatus(undefined)).toBe('notStarted');
    });

    it('maps priority 0–10 to the Planner UI labels', () => {
      // models: plannertask priority — 0–1 urgent, 2–4 important, 5–7 medium, 8–10 low
      const labels = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(microsoftGraphPlannerPriorityLabel);
      expect(labels).toEqual(['urgent', 'urgent', 'important', 'important', 'important', 'medium', 'medium', 'medium', 'low', 'low', 'low']);
      expect(microsoftGraphPlannerPriorityLabel(undefined)).toBeUndefined();
    });

    it('orders hints by character code', () => {
      // models: planner-order-hint-format — the documented ordinal sequence
      const sequence = [' 5637!', '5637', '5637 adhg!', 'adhg', 'adhg !'];
      expect([...sequence].reverse().sort(microsoftGraphPlannerCompareOrderHints)).toEqual(sequence);
      expect(microsoftGraphPlannerCompareOrderHints('Z', 'a')).toBeLessThan(0);
      expect(microsoftGraphPlannerCompareOrderHints(undefined, 'a')).toBeGreaterThan(0);
    });

    it('returns checklist items in orderHint order', () => {
      // models: plannerchecklistitem — keyed by id, ordered by orderHint
      const items = microsoftGraphPlannerChecklistItems({ checklist: { c2: { title: 'Second', orderHint: '8585', isChecked: true }, c1: { title: 'First', orderHint: '8586 !' }, c0: { title: 'Zeroth', orderHint: ' 1' } } });
      expect(items).toEqual([
        { id: 'c0', title: 'Zeroth', isChecked: false },
        { id: 'c2', title: 'Second', isChecked: true },
        { id: 'c1', title: 'First', isChecked: false }
      ]);
    });

    it('decodes reference keys and keeps a malformed one', () => {
      // models: plannerexternalreferences — keys are URLs with %, ., :, @, # encoded
      const references = microsoftGraphPlannerReferences({
        references: {
          'https%3A//contoso%2Esharepoint%2Ecom/teams/agile/documents/AnnualReport%2Epptx': { alias: 'Annual Report', type: 'PowerPoint', previewPriority: ' !' },
          'https://example.com/100%': { previewPriority: '!' }
        }
      });

      expect(references).toEqual([{ url: 'https://contoso.sharepoint.com/teams/agile/documents/AnnualReport.pptx', alias: 'Annual Report', type: 'PowerPoint' }, { url: 'https://example.com/100%' }]);
    });

    it('returns applied categories in slot order, named by the plan details', () => {
      // models: plannerappliedcategories, plannercategorydescriptions
      const task = { appliedCategories: { category10: true, category2: true, category3: false } };
      expect(microsoftGraphPlannerTaskCategories(task)).toEqual(['category2', 'category10']);
      expect(microsoftGraphPlannerTaskCategories(task, { categoryDescriptions: { category2: 'Blocked', category10: '' } })).toEqual(['Blocked', 'category10']);
    });
  });

  describe('microsoftGraphPlannerTaskSummary()', () => {
    const task: MicrosoftGraphPlannerTask = {
      id: 't1',
      '@odata.etag': 'W/"x"',
      planId: 'p1',
      bucketId: 'b2',
      title: 'Write report',
      orderHint: '85',
      assigneePriority: '86',
      percentComplete: 50,
      priority: 3,
      dueDateTime: '2026-12-05T00:00:00Z',
      createdBy: { user: { id: 'u-me' } },
      appliedCategories: { category1: true },
      assignments: { 'u-other': { orderHint: '1' }, 'u-me': { orderHint: '2' } },
      checklistItemCount: 3,
      activeChecklistItemCount: 1,
      conversationThreadId: 'thread',
      previewType: 'automatic'
    };

    it('puts me first, uses me for the creator and drops the ordering fields', () => {
      // models: plannertask, plannerassignments
      const summary = microsoftGraphPlannerTaskSummary(task, { meId: 'u-me' });

      expect(summary).toEqual({
        id: 't1',
        title: 'Write report',
        status: 'inProgress',
        percentComplete: 50,
        priority: 'important',
        planId: 'p1',
        bucketId: 'b2',
        categories: ['category1'],
        hasDescription: false,
        referenceCount: 0,
        assignees: ['me', 'u-other'],
        dueDateTime: '2026-12-05T00:00:00Z',
        createdBy: 'me',
        checklistDone: 2,
        checklistTotal: 3
      });
      expect(summary).not.toHaveProperty('orderHint');
      expect(summary).not.toHaveProperty('@odata.etag');
    });

    it('adds names only when given a plan context, and details when given details', () => {
      const plain = microsoftGraphPlannerTaskSummary(task);
      expect(plain.assignees).toEqual(['u-other', 'u-me']);
      expect(plain).not.toHaveProperty('planTitle');

      const expanded = microsoftGraphPlannerTaskSummary(task, {
        meId: 'u-me',
        planContext: { plan: { id: 'p1', title: 'Q4' }, details: { id: 'p1', categoryDescriptions: { category1: 'Finance' } }, buckets: [{ id: 'b2', name: 'Doing' }] },
        details: { id: 't1', description: 'Due Friday', checklist: { c1: { title: 'Draft', isChecked: true, orderHint: '1' } } }
      });

      expect(expanded.planTitle).toBe('Q4');
      expect(expanded.bucketName).toBe('Doing');
      expect(expanded.categories).toEqual(['Finance']);
      expect(expanded.description).toBe('Due Friday');
      expect(expanded.checklist).toEqual([{ id: 'c1', title: 'Draft', isChecked: true }]);
      expect(expanded.references).toEqual([]);
    });
  });
});
