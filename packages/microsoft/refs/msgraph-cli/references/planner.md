---
description: "msgraph-cli Microsoft Planner, read only (`Tasks.Read`): `planner tasks` lists the \"Assigned to me\" tasks (`--status`, `--plan`, `--due-before` / `--due-after`, `--expand` for plan / bucket / label names, `--details` for description, checklist and references), `planner task <id>`, `planner plans [--group <id>]` and `planner plan <id> [--tasks]`. Covers the reconnect an older connection needs for `Tasks.Read`, the output fields, ordering, request cost, and what Graph cannot see (Premium plans, To Do, flagged mail)."
search: [planner tasks, microsoft planner, assigned to me, planner plan, Tasks.Read]
---

# Microsoft Graph CLI: Planner

Microsoft Planner tasks and plans with `msgraph-cli planner …`. **Read only.**
Hub: `dbx-claude-ref { ref: 'msgraph-cli' }` (`npx msgraph-cli docs msgraph-cli`) has the rules every command follows (token source only, check the JSON output), setup, the global options, scopes and error codes.

### Planner

```bash
msgraph-cli planner tasks [--status open|completed|all] [--plan <planId>] [--due-before <date>] [--due-after <date>] [--expand] [--details] [--max-pages 20]
msgraph-cli planner task <taskId>                        # one task, fully expanded
msgraph-cli planner plans [--group <groupId>]            # plans shared with you, or a group's (a team's id is its group id: teams list)
msgraph-cli planner plan <planId> [--tasks [--status open|completed|all]]
```

- **Scope.** Every planner command needs `Tasks.Read` (`Tasks.ReadWrite`, `Group.Read.All` or
  `Group.ReadWrite.All` also work). Both standard presets (Read, Read + Write) carry it, and a user can consent to it
  without an admin. A token that reports scopes without one is refused before any Graph call (`SCOPE_DENIED`).
- **Connections made before Planner support.** `Tasks.Read` joined the presets later, so an older connection lacks it
  (its access-level chip disappears in the app until then). Reconnect **at the same level** (Switch to Read / Switch
  to Read + Write under Connected Accounts; no admin needed), then run `msgraph-cli auth token-source refresh`, which
  drops the cached pre-reconnect token. `msgraph-cli auth show` lists the token's scopes.
- **`planner tasks`** is Planner's "My Tasks → Assigned to me": the tasks assigned to you, in your own assignee order
  (`assigneePriority`). `--status` defaults to `open` (below 100% complete). Graph filters nothing server-side on
  these lists, so the filters run in the CLI after every page is read. A `--due-*` filter drops tasks with no due date.
  The output is a bare array of task summaries, so `--pick id,title` applies to each task.
- **Task fields.**

  | Field | Notes |
  | --- | --- |
  | `id`, `title`, `planId`, `bucketId` | always |
  | `status` | `notStarted` (0%), `inProgress` (1–99%), `completed` (100%); `percentComplete` beside it |
  | `priority` | `urgent` (0–1), `important` (2–4), `medium` (5–7), `low` (8–10) |
  | `categories` | applied labels in slot order: names with `--expand` (or `planner task`), else `category1`… |
  | `assignees` | `me` first, then other users by **id** (no names: the presets do not read other users) |
  | `hasDescription`, `referenceCount` | always |
  | `startDateTime`, `dueDateTime`, `createdDateTime`, `completedDateTime` | when set |
  | `createdBy`, `completedBy` | `me` or a user id, when set |
  | `checklistDone`, `checklistTotal` | when the task has a checklist |
  | `planTitle`, `bucketName` | with `--expand`, and on `planner task` |
  | `description`, `checklist[]` (`id`, `title`, `isChecked`), `references[]` (`url`, `alias`, `type`) | with `--details`, and on `planner task` |

  Ordering fields (`orderHint`, `assigneePriority`), `@odata.etag`, `conversationThreadId` and `previewType` are
  dropped; read the raw task with `request` for them.
- **Ordering.** Tasks, buckets and checklist items keep Planner's order (order hints compared by character code);
  references are in preview order with their URL keys decoded.
- **Request cost.** `planner tasks` reads the task pages plus `GET /me` (to show you as `me`). `--expand` adds 3 reads
  per distinct plan (plan, details, buckets). `--details` adds 1 read per task left after filtering, and refuses
  (`INVALID_ARGUMENT`) above 100 tasks before any of them: narrow with `--plan`, `--status` or `--due-*`. Both run at
  most 4 reads at once.
- **Warnings.** `meta.warnings` notes a task read stopped by `--max-pages` (more tasks remain) and a plan skipped under
  `--expand` because it answered 403 / 404 (its tasks are still listed, without names).
- **`planner plans`** lists only plans **shared with** you; a group's plans need `--group <groupId>`. Output:
  `{ id, title, containerType, containerId, createdDateTime }[]`.
- **`planner plan`** prints `{ id, title, containerType, containerId, createdDateTime, categories, buckets, tasks? }`:
  `categories` holds only the named labels (`{ category1: "Finance" }`), `buckets` (`{ id, name }`) are in board order,
  and `--tasks` adds every task in the plan, whoever it is assigned to, in plan order (`--status` defaults to `all`).
- **What Graph cannot see.** Tasks in **Premium plans** (Project for the web / Dataverse), **Microsoft To Do** tasks
  and **flagged mail** appear in Planner's "My Tasks" view but are not served by the Graph Planner API, so
  `planner tasks` can show fewer items than the app.
- **Raw equivalents.** `msgraph-cli request GET /me/planner/tasks`, `/me/planner/plans`, `/groups/<id>/planner/plans`,
  `/planner/plans/<id>` (`/details`, `/buckets`, `/tasks`), `/planner/tasks/<id>` (`/details`).
- **`SCOPE_DENIED` means one of two things.** Before any call: the token lacks `Tasks.Read` (reconnect as above).
  From Graph (403) with `Tasks.Read` held: you can read only plans of groups you belong to and plans shared with you,
  and Premium plans are not readable through Graph. A 404 is `NOT_FOUND`: check the plan / task / group id.
