# Git handoff: External connections: allow named extra scopes past the over-grant and mint-ceiling checks

A dbx-claude git-handoff thread: a message-only branch (never merged) carrying one queue item's work from **Michelles-MacBook-Air** to **dbmbp**. The code lands on `dbx-claude/work/external-connections-allow-named-extra-scopes-past-the-over-grant-and-mint-ceili`.

- **State:** sent (round 1)
- **Next:** dbmbp works the task and posts a `result`
- **Base:** `develop` @ `5f1478f`
- **On done:** parked for review

## Messages

| seq | kind | from | at |
| --- | --- | --- | --- |
| 0001 | task | Michelles-MacBook-Air | 2026-12-01T14:42:28.269Z |

## By hand

- On dbmbp: `dbx-claude run --git-handoffs` (or `dbx-claude handoff check`) claims the task, imports it into the queue and posts the result when it closes.
- On Michelles-MacBook-Air: the same pass applies the result. `dbx-claude handoff list` shows every thread; `dbx-claude handoff recall <id>` takes the work back.
- The task is `messages/0001-task.md` (a later `task` revises it); attachments sit in `messages/<seq>/`.
