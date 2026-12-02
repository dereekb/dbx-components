---
name: msgraph-cli
description: "The `msgraph-cli` command (the `msgraph-cli` bin of `@dereekb/microsoft`, run as `npx msgraph-cli`; this doc ships with that package and prints with `npx msgraph-cli docs`) for a user's Outlook mail, shared mailboxes, automatic replies, calendar, OneDrive / SharePoint files, Teams chats and channels (send, edit with `teams chat edit`, delete) and Microsoft Planner tasks and plans (read only: `planner tasks` for the Assigned to me view, `planner task`, `planner plans`, `planner plan`; `Tasks.Read`) through Microsoft Graph, plus a raw Graph `request`. Bulk mail changes: `mail delete` / `mail move` select by filter in the same command (`--folder inbox --from <addr>`, `--since`, `--category`, or `--search`), capped per run (`--max-messages`, `--max-seconds`) and re-runnable until `complete: true`, or take hundreds of ids in ONE call (`--ids-file`, which also reads a saved `mail list` output); either way the writes go through `$batch`, 20 per HTTP call. `mail tag` marks a selection with an Outlook category to review before acting on exactly it (`mail delete --category <name>`; `mail untag` removes the tag), and `mail undo` moves the last move or delete back from its undo journal. Attachments: `mail reply` / `forward` / `draft create` / `send` attach local files (`--attach`) and OneDrive / SharePoint files (`--attach-item <id or /path>` with `--site` / `--drive`) directly. Calendar: `calendar create` makes an Outlook event (`--start 2026-11-20T15:00 --duration 30m`, `--all-day`), reading local times in the mailbox's time zone. Bulk downloads: `files download-folder` copies a SharePoint / OneDrive folder to disk recursively and re-syncs it on re-run, `mail dump` dumps a folder (delta), a filtered list or a search, with `--attachments-only`, and `teams chat dump` keeps an incremental archive of Teams chats (JSON + Markdown per message, inline images and video clips, optional file attachments). `teams chat search` searches Teams messages through Graph (KQL; needs organization admin consent) or, with `--dir`, searches a `teams chat dump` archive on disk with no token or scope. It authenticates ONLY through a token source: each run borrows an access token minted from an app's Microsoft external connection by `<app>-cli external-token <providerType>` (no `auth login`). Covers setup (`auth token-source set/use/show/clear`, `auth show`), the global `--token-source` option and the `MSGRAPH_CLI_TOKEN_SOURCE` / `MSGRAPH_CLI_TOKEN_COMMAND` / `MSGRAPH_CLI_CONFIG_DIR` env vars, the Read / Read + Write presets and which commands need which scope, the commands that need organization (admin) consent and how they are flagged and refused, `--yes` / `--dry-run` on writes, the JSON output, and the error codes (`NOT_CONFIGURED`, `TOKEN_REJECTED`, `SCOPE_DENIED`, `ADMIN_CONSENT_REQUIRED`, `CONFIRMATION_REQUIRED`, `RATE_LIMITED`, `NOT_FOUND`, `ABORTED`, `INSUFFICIENT_SPACE`, …)."
search: [msgraph-cli, Microsoft Graph token source, msgraph-cli setup, msgraph-cli error codes, admin consent, msgraph-cli scopes, raw graph request, microsoft planner]
---

# Microsoft Graph CLI

Read and change a user's Outlook mail, calendar, OneDrive / SharePoint files and Teams messages, and read
their Microsoft Planner tasks, with the `msgraph-cli` command. It ships as the `msgraph-cli` bin of `@dereekb/microsoft` (the `./cli`
export; peers `@dereekb/dbx-cli` and `yargs`). Inside a workspace that depends on it, run it as
`npx msgraph-cli …`. Config lives in `~/.msgraph-cli/config.json` and cached tokens in
`~/.msgraph-cli/.tokens.json` (`MSGRAPH_CLI_CONFIG_DIR` moves both). For maintainers, the source is
dbx-components `packages/microsoft/cli` (nx project `microsoft-cli`).

**Docs:** these docs ship inside `@dereekb/microsoft` (`refs/msgraph-cli/REF.md` plus the sub-docs in
`refs/msgraph-cli/references/`), so they match the installed version. `npx msgraph-cli docs` lists them;
`npx msgraph-cli docs msgraph-cli` prints this hub and `npx msgraph-cli docs msgraph-cli/mail` a sub-doc.

msgraph-cli holds **no Microsoft credential of its own**. Each token comes from an app's Microsoft
external connection, minted by the app's CLI. The server side of that mint (ceilings, error codes) is
the `external-connection-token` reference: `dbx-claude-ref { ref: 'external-connection-token' }`. The
token-source machinery msgraph-cli is built on is
`dbx-claude-ref { ref: 'external-connection-token', doc: 'token-source' }`.

This hub holds the rules, setup, auth and config commands, the raw `request`, the global options, scopes and
error codes. Each command group is a sub-doc (`dbx-claude-ref { ref: 'msgraph-cli', doc: '<key>' }`, or
`npx msgraph-cli docs msgraph-cli/<key>`):

| sub-doc | answers |
|---|---|
| `mail` | Reading, searching and dumping mail; drafts, send, `send-bulk`, reply, forward; bulk `mail move` / `mail delete`; `mail tag`; `mail undo`; attachments; signatures from the app; shared mailboxes; automatic replies |
| `calendar` | `calendar list` / `get` / `create` / `delete`, all-day events, local times in the mailbox's time zone |
| `files` | OneDrive / SharePoint `files` commands, `download-folder`, reading .xlsx cells with `files sheet`, picking a SharePoint drive, library scopes |
| `teams` | Teams, channels, presence, chats and channel messages, `teams chat search`, the `teams chat dump` archive |
| `planner` | Read-only Planner: `planner tasks` ("Assigned to me"), `planner task`, `planner plans`, `planner plan`, the reconnect needed for `Tasks.Read`, what Graph cannot see |

## Important Rules

1. **Token source only.** There is no `auth login`. Set up a token source first (see Setup); with none, every Graph command fails with `NOT_CONFIGURED` and exit code 4.
2. **Check the JSON output after each command.** `ok: true` means success; `ok: false` carries `code` and usually a `suggestion`.
3. **The token carries the connection's whole grant.** There is no per-command scope narrowing: what a command may do is set by the preset the user connected with (Read or Read + Write) and the app login's ceiling.
4. **Writes that send, delete or change settings need `--yes`.** Without it they fail with `CONFIRMATION_REQUIRED`. Mail writes also take `--dry-run`, which prints the Graph calls without running them. Run `--dry-run` first when unsure.
5. **Never print or log tokens.** `auth show` and `auth token-source show` never print the token; don't work around that. The CLI redacts JWTs (`eyJ…`) and `Bearer …` in its error output.
6. **The app side must exist first** (ref `external-connection-token`): a Microsoft connection made in the app with a preset, `tokenExport` on the provider's policy, a `providerScopes` ceiling for the provider, and an app-CLI env preset whose login carries `token.external` **and** the provider's ceiling scope.
7. **Bulk changes go in ONE command, never a loop.** Select by filter in the same command: `mail delete --mailbox billing@example.com --folder inbox --from noreply@vendor.com --yes` (or `mail move … --to archive`) lists the matching ids itself and sends the writes through `$batch`, 20 per HTTP call. A run acts on at most 1000 messages and stops starting new batches after 90 s. When either cuts it short, the output says `complete: false` with `remaining`: re-run the same command (moved and deleted messages leave the folder). Ids still work (arguments or `--ids-file`), passed all at once. Deleting 450 messages is one command, not 450.
8. **Attach OneDrive / SharePoint files directly.** `mail reply` / `forward` / `draft create` / `send` take `--attach-item <item id or /path>` (with `--site <url>` or `--drive <id>` for SharePoint): the CLI downloads the file and attaches it. There is no need to download it yourself first.
9. **Moves and deletes can be undone.** `mail move` and `mail delete` (not `--hard`) save an undo journal and print `undo.command`; `mail undo` moves those messages back. For a selection you are unsure of, tag it first (`mail tag --category <name> …`), review it (`mail list --category <name>`, or in Outlook), then act with `--category <name>`.

## Setup (one time)

```bash
# 1. In the app, connect Microsoft with the "Read" or "Read + Write" access level.
# 2. Log the app CLI in with an env preset that carries token.external + the Microsoft ceiling scope.
<app>-cli auth login --env <preset>
# 3. Point msgraph-cli at the app CLI's mint command.
npx msgraph-cli auth token-source set "<app>-cli external-token <providerType> --env <preset>"
npx msgraph-cli auth token-source set "<app>-cli external-token <providerType> --env <prod-preset>" --name prod
# 4. Check it (mints a token if none is cached; never prints the token).
npx msgraph-cli auth show
```

`<providerType>` is `microsoft` unless the app registered the provider under another name (for
example `ms_graph`).

**A handed-off app CLI login lapses.** When the app CLI was logged in with `auth handoff` (a bearer
credential, typical for a cloud agent), that login cannot be refreshed and lapses at its `expiresAt` (one hour
unless the app raised its cap). Graph tokens minted before then keep working until their own expiry, but no new
one can be minted. msgraph-cli tracks it:

- `auth show` reports it under `tokenSource.credential`: `{ expiresAt, refreshable: false, minutesLeft, lapsed, renewal }`.
- Within 10 minutes of the lapse (or after it, while the cached token still works), the first Graph call of each
  run prints ONE line on stderr (stdout JSON is unchanged), for example:

  ```text
  msgraph-cli: the app CLI login behind this token source lapses in 7 min (2026-11-18T23:59:00.000Z) and cannot be refreshed. Renew it now, between steps, rather than mid-task. Mint a fresh claim code with the MCP server's CLI token tool (`<prefix>_cli_token`) and run `<app>-cli auth handoff <code> --env <env>`. Then run `msgraph-cli auth token-source refresh` so the next command mints through it.
  ```

- When you see it, finish the current step, renew the app CLI login as the line says, run
  `msgraph-cli auth token-source refresh`, then go on. Don't start a long bulk command (`mail dump`,
  `files download-folder`, a large `mail delete`) on a login with minutes left.

An app CLI older than this (or a refreshable `auth login`) reports no `credential`, and nothing is printed.

## Quick Reference

Run `npx msgraph-cli <command> --help` for every option.

### Auth, Config, Docs

```bash
msgraph-cli auth token-source set "<token-command>" [--name <name>]
msgraph-cli auth token-source use <name>          # `use default` returns to the unnamed source
msgraph-cli auth token-source show                # alias: list. Saved sources, the one in effect, env overrides (never the token)
msgraph-cli auth token-source clear [--name <name>]
msgraph-cli auth token-source refresh [--name <name>]  # drop the cached token: the next command mints again (after renewing a handoff login, and to re-read the app's server defaults)
msgraph-cli auth show [--token-source <name>]     # the active source, its token's scopes and expiry, when a handed-off app CLI login lapses (tokenSource.credential), and which admin-consent commands it can run; fails when it cannot mint
msgraph-cli config set signature-file <path>      # appended to new messages, replies and forwards from your own mailbox
msgraph-cli config set signature-file <path> --mailbox <addr>  # the signature of mail sent from / as <addr>
msgraph-cli config set mailboxes a@x.com,b@x.com  # shared mailboxes for `mail mailboxes check`
msgraph-cli config get | unset <key>
msgraph-cli config export                          # the local signatures as connection settings, for `<app>-cli connection-data import <providerType> --file -`
msgraph-cli output set|show|clear                 # saved --pick / --dump-dir defaults
msgraph-cli docs [topic]                          # these docs
```

### Mail, Calendar, Files, Teams, Planner

The command groups live in the sub-docs, each with its commands and how they behave:

- **Mail** (`mail …`) → `dbx-claude-ref { ref: 'msgraph-cli', doc: 'mail' }`. Sections: Mail (read), Mail (write), Bulk move / delete, Tag, review, then act, Undo, Attachments, Signatures from the app (server defaults), Automatic replies.
- **Calendar** (`calendar …`) → `doc: 'calendar'`.
- **Files** (`files …`, OneDrive / SharePoint) → `doc: 'files'`. Sections: Files (OneDrive / SharePoint), SharePoint and OneDrive file handling.
- **Teams** (`teams …`) → `doc: 'teams'`. Sections: Teams, Search chats (teams chat search), Archive chats to disk (teams chat dump).
- **Planner** (`planner …`, read only) → `doc: 'planner'`.

### Raw Request (Escape Hatch)

```bash
msgraph-cli request GET /me
msgraph-cli request GET /me/mailFolders --all-pages [--max-pages 20]
msgraph-cli request GET /me/messages --query '{"$top":5,"$select":"subject,from"}'
msgraph-cli request PATCH /me/messages/<id> --body '{"isRead":true}'
msgraph-cli request PUT /me/drive/root:/a.txt:/content --body-file a.txt [--content-type text/plain]
```

Methods are `GET`, `POST`, `PUT`, `PATCH` and `DELETE`; paths are relative to
`https://graph.microsoft.com/v1.0`. `--header`, `--include-headers` and `--raw-out` are there for the
odd call. `--all-pages` follows `@odata.nextLink` and works only on a `GET` with no body.

## Global Options and Env Vars

| Option / variable | What it does |
| --- | --- |
| `--token-source <name>` | Use a saved token source for this run |
| `-v`, `--verbose` | Verbose output |
| `--pick <fields>` / `--pick-all` | Keep only these fields (per item of a collection's `value`) / ignore the saved pick |
| `--dump-dir <dir>` | Write full results to a directory |
| `--set-pick` / `--set-dump-dir` | Save those defaults for the command |
| `--idle-timeout <s>` | Downloads (`files download`, `files download-folder`, `mail get --mime`, `mail dump`, `teams chat dump`): abort a body that sends no bytes for this many seconds (default 60). The timer starts once the headers arrive |
| `--concurrency <n>` | Bulk downloads: how many items run at once. `files download-folder` default 4 (max 8), `mail dump` and `teams chat dump` default 3 (max 4). Out of range is `INVALID_ARGUMENT` |
| `MSGRAPH_CLI_TOKEN_SOURCE` | Name of the saved source to use |
| `MSGRAPH_CLI_TOKEN_COMMAND` | A token command to use as is (unnamed, not saved) |
| `MSGRAPH_CLI_CONFIG_DIR` | Config directory (default `~/.msgraph-cli/`) |

The active source is the first of: `--token-source`, `MSGRAPH_CLI_TOKEN_SOURCE`,
`MSGRAPH_CLI_TOKEN_COMMAND`, the saved `use` selection, the saved unnamed source. An unknown name
fails instead of falling through. Parsing is strict, and there is no `--version`.

**stderr lines.** Besides progress and throttle lines, a Graph command prints at most one
`msgraph-cli: the app CLI login behind this token source lapses …` line per run when a handed-off app CLI login
is within 10 minutes of lapsing (see Setup). stdout carries only the JSON result.

## Scopes

The app's Microsoft presets (`MICROSOFT_USER_EXTERNAL_CONNECTION_SCOPE_PRESETS` in `@dereekb/firebase`).
Every scope in them is user-consentable, so connecting never needs an administrator:

| Preset (key) | Scopes |
| --- | --- |
| Read (`read`, the default) | `User.Read Mail.Read Calendars.Read Files.Read.All Sites.Read.All Tasks.Read` |
| Read + Write (`readwrite`) | Read, plus `Mail.ReadWrite Mail.Send MailboxSettings.Read MailboxSettings.ReadWrite Mail.ReadWrite.Shared Mail.Send.Shared Calendars.ReadWrite Files.ReadWrite.All Team.ReadBasic.All Channel.ReadBasic.All Chat.Read Chat.ReadWrite Presence.Read ChannelMessage.Send` (20 in all) |

| Commands | Need |
| --- | --- |
| `mail list/search/get/get-many/dump`, `calendar list/get`, `files search/list/get/drive/download/download-folder/sheet` | Read |
| `mail draft/send/send-bulk/reply/forward/move/copy/delete/tag/untag/undo`, `mail auto-reply set/off/restore`, `calendar create/delete`, `files upload/mkdir/rename/move/copy/delete` | Read + Write. `--attach-item` also reads the drive (`Files.Read.All`, plus `Sites.Read.All` for `--site`); `calendar create` with a local time reads the mailbox time zone (`MailboxSettings.Read`) |
| `--mailbox` / `--send-as` (shared mailboxes) | Read + Write (`*.Shared`) **and** an Exchange permission on that mailbox |
| `teams list/channels/chats/chat …/presence`, `teams chat send/edit/delete`, `teams channel send/reply` | Read + Write |
| `teams chat dump` | Read + Write (`Chat.Read`). `--attachments` also uses `Files.Read.All`, which both presets carry |
| `teams chat search` (Graph) | `Chat.Read` **and** `ChannelMessage.Read.All` (admin consent) |
| `teams chat search --dir` | Nothing: it reads a dump on disk |
| `planner tasks/task/plans/plan` | Read (`Tasks.Read`). A connection made before `Tasks.Read` joined the presets lacks it: reconnect at the same level, then `auth token-source refresh` |
| `teams channel messages/edit/delete` | `ChannelMessage.Read.All` / `ChannelMessage.ReadWrite` (admin consent). Neither Read nor Read + Write grants them. Reads (`ChannelMessage.Read.All`) run on any connection once a tenant admin grants that scope organization-wide and the app tolerates it (`allowedExtraScopes`); edits and deletes need a preset that requests `ChannelMessage.ReadWrite` |

### Commands that need organization (admin) consent

Some Graph scopes can only be consented to by a tenant admin, for the whole organization. Neither standard preset
carries one, so the commands that need them run only through a token source whose connection carries the scope:

- **Read commands** (`teams channel messages`, Graph `teams chat search`) work on **any** connection, Read included,
  once a tenant admin grants `ChannelMessage.Read.All` organization-wide and the app lists it in its Microsoft provider
  policy's `allowedExtraScopes` (`@dereekb/microsoft` SETUP.md, "Optional: grant one read-only scope to the whole
  organization"). Entra then puts the scope in every token. `auth show` reports `available: true` once a freshly
  minted token carries it; a cached token keeps its old scopes until it is minted again.
- **Write commands** (`teams channel edit` / `delete`, which need `ChannelMessage.ReadWrite`) still need a connection
  made with a preset that requests the scope. An app cannot tolerate a write scope organization-wide.

| Command | Admin-consent scope | Without it |
| --- | --- | --- |
| `teams chat search` (Graph) | `ChannelMessage.Read.All` | `teams chat dump`, then `teams chat search --dir` |
| `teams channel messages` | `ChannelMessage.Read.All` | none |
| `teams channel edit` | `ChannelMessage.ReadWrite` | none |
| `teams channel delete` | `ChannelMessage.ReadWrite` | none |

They are marked three ways:

- **Help.** Their `--help` description carries `[org admin consent: <scope>]`.
- **Refused up front.** Before any Graph call, the command checks the token's granted scopes. When they are known and
  lack the scope, it fails with `ADMIN_CONSENT_REQUIRED` and a suggestion naming the scope (and the alternative, if
  any), so no request is sent. A token that reports no scopes is let through, and a Graph 403 then maps to
  `SCOPE_DENIED` with the same suggestion.
- **`auth show`** lists them under `adminConsent` with `available: true|false` for the active token:
  `[{ "command": "teams chat search", "scope": "ChannelMessage.Read.All", "available": false }, …]`.

The list is `MSGRAPH_CLI_ADMIN_CONSENT_COMMANDS` in `@dereekb/microsoft/cli`; the admin-consent scopes are
`MICROSOFT_GRAPH_ADMIN_CONSENT_SCOPES` in `@dereekb/microsoft`.

## Output Format

```json
{"ok": true, "data": {...}, "meta": {...}}
{"ok": false, "error": "message", "code": "SCOPE_DENIED", "suggestion": "..."}
```

## Error Codes

**From msgraph-cli itself**

| Code | Meaning | What to do |
| --- | --- | --- |
| `NOT_CONFIGURED` | No token source is configured (exit 4) | `msgraph-cli auth token-source set "<app>-cli external-token <providerType> --env <preset>"` |
| `TOKEN_REJECTED` | Graph returned 401; the cached token was already cleared | Re-run; if it repeats, `msgraph-cli auth show` |
| `SCOPE_DENIED` | Graph returned 403: the grant lacks the scope (or, with `--mailbox`, the Exchange permission) | Reconnect with Read + Write. Channel reads/deletes and Graph chat search need an admin-consented grant that no standard preset gives |
| `ADMIN_CONSENT_REQUIRED` | An admin-consent command (`teams chat search` without `--dir`, `teams channel messages/edit/delete`) was refused before any Graph call: the token's scopes lack the scope it needs | Use a token source whose connection a tenant admin consented with that scope; for chat search, `teams chat search --dir <dump>` instead. For a read scope (`ChannelMessage.Read.All`), a tenant admin can grant it organization-wide once the app tolerates it (`allowedExtraScopes`); then mint a fresh token. `auth show` lists what the token can run |
| `CONFIRMATION_REQUIRED` | A send / delete / settings change ran without `--yes` | Re-run with `--yes`, or `--dry-run` to preview |
| `RATE_LIMITED` | Graph returned 429. It is retried automatically up to 3 times, honoring `Retry-After`; this code shows only when it persists | Wait and retry |
| `NOT_FOUND` | No item, mail folder, mailbox, library, saved auto-reply backup, or undo journal (left to undo) | Check the id / path / `--mailbox`; mutable mail ids change when a message moves. `mail undo --list` shows the journals |
| `UNDO_JOURNAL_UNWRITABLE` | A move or delete could not write its undo journal; nothing was changed | `--undo-file <path>` to write it elsewhere, or `--no-undo` |
| `SERVICE_UNAVAILABLE` / `TIMEOUT` | Graph is down or did not answer in time. `TIMEOUT` also covers a download that stalled for `--idle-timeout` seconds | Retry; check the Microsoft service status. On a slow connection raise `--idle-timeout` |
| `DOWNLOAD_INCOMPLETE` | A download ended before its `Content-Length`; no partial file is left | Retry (a bulk download re-run resumes) |
| `ABORTED` | A download or bulk download was stopped (Ctrl+C); finished files are kept and the manifest saved | Re-run the same command to resume |
| `INSUFFICIENT_SPACE` | `files download-folder`: the disk cannot hold the files to download plus a 256 MiB margin | Free space, or copy in parts with `--max-bytes` |
| `TOO_MANY_FAILURES` | A bulk download stopped after 10 failures in a row; the manifest is saved | Check the connection and access, then re-run |
| `NOT_A_DRAFT` | `mail send <id>` on a message already sent | Use `mail reply` / `mail forward` |
| `CROSS_DRIVE_MOVE` | `files move` into another drive | `files copy <id> --to-drive <driveId> --wait`, then `files delete <id> --yes` |
| `TOO_MANY_RECIPIENTS` | `mail send-bulk` has more than 500 rows left and no `--limit` | Pass `--limit` |
| `INVALID_ARGUMENT` | Bad JSON in `--query` / `--body`, `--all-pages` misuse, a missing id or path, conflicting options (ids mixed with a selection, `$search` with a filter) | Fix the arguments |
| `API_ERROR` | Any other Graph error | Read `error` |
| `ERROR` (exit 4) | Unknown `--token-source` name | Check `auth token-source show` |

**Throttling.** When Graph answers 429 (any request), or 503 / 504 / 509 to a read, msgraph-cli pauses every request of
the run for the `Retry-After` time (backing off when there is none) and retries up to 3 times. It does not wait longer
than 60 s per retry. Each pause prints one line on stderr, with the status and the wait only:
`msgraph-cli: throttled by Microsoft Graph (429); waiting 12 s`. In a bulk download, an item that is still throttled
after those retries is retried again by the download (up to 4 attempts, 1–60 s apart) before it counts as failed.

**Passed through from the app CLI.** The token is minted lazily on the first Graph call. When the
token command fails, msgraph-cli shows the **app CLI's** code and suggestion (exit 1):

| Code | Cause | What to do |
| --- | --- | --- |
| `AUTH_FORBIDDEN` (server `SCOPE_FORBIDDEN`) | The app login holds no Microsoft ceiling scope | `auth login` the app CLI with an env preset carrying the ceiling scope |
| `AUTH_FORBIDDEN` (server `SCOPE_FORBIDDEN`, with excess scopes) | The connection grants scopes this login may not mint, and its tokens cannot be narrowed | Reconnect Microsoft in the app with a narrower access level, or log the app CLI in with a preset carrying the wider ceiling scope. When `excessScopes` names only an admin-consent read scope (e.g. `ChannelMessage.Read.All`), the organization granted it but the app has not tolerated it yet (`allowedExtraScopes`): reconnecting will not help, the app must list it |
| `AUTH_HANDOFF_EXPIRED` | The app CLI's handed-off bearer credential lapsed (one hour by default; the stderr warning above announces it 10 minutes ahead) | Re-mint it (ref `cli-handoff`), then `msgraph-cli auth token-source refresh`; msgraph-cli needs no other change |
| Not connected / expired (409) | The user has no Microsoft connection, or it expired | Connect (or reconnect) Microsoft in the app |
| `CREDENTIAL_PROCESS_FAILED` / `_TIMEOUT` / `_INVALID_OUTPUT` / `_ERROR` | The token command could not run, hung (60 s), printed no JSON, or failed without a code | Run the token command by hand with `DBX_CLI_CREDENTIAL_PROCESS=1` to see its output |

## Known Rough Edges

- **`auth token-source show` vs `auth show`.** `token-source show` never runs the command; `auth show` mints when nothing is cached.
- **A handed-off app CLI login cannot be refreshed.** It lapses at its cap (one hour unless the app raised it), so a long session has to renew it once an hour. msgraph-cli warns 10 minutes ahead on stderr; renew between steps. Until the cached Graph token is re-minted after a renewal (`auth token-source refresh`), the warning keeps the old expiry.
- **Graph cannot list the shared mailboxes a user may open.** Save them with `config set mailboxes …`, then `mail mailboxes check`.
- **Channel reads, edits and deletes need admin consent** (`ChannelMessage.Read.All` / `.ReadWrite`), even for the user's own posts. Reads become available on every connection once a tenant admin grants `ChannelMessage.Read.All` organization-wide and the app tolerates it (`allowedExtraScopes`). Chat messages do not need it: `teams chat edit` / `delete` run on Read + Write.
- **Graph's Teams message search needs admin consent too** (`ChannelMessage.Read.All`), even when it would only return 1:1 and group chat messages. The same organization-wide grant enables it. Without it, search a `teams chat dump` archive with `teams chat search --dir`.
- **Graph's `lastModifiedDateTime` filter on chat messages acts on creation time for older messages.** It returns the messages created after the instant, and edits, deletes and reactions to older ones only sometimes, so `teams chat messages --since` is not a change feed and `teams chat dump` re-reads a lookback window instead.
- **`teams chat dump` does not see hard deletes.** A message a retention policy purged simply stops coming back; there is no delegated delta or tombstone for chats, so its archived files stay.
- **Premium Planner plans are invisible to Graph.** Tasks in Premium plans (Project for the web / Dataverse), Microsoft To Do tasks and flagged mail show in Planner's "My Tasks" view but not in `planner tasks`; Graph's Planner API does not serve them.
- **`teams chat dump` keeps no edit history.** Graph keeps only the current version of a message, and the dump rewrites a changed message in place.

## When Uncertain

```bash
msgraph-cli --help
msgraph-cli mail --help
msgraph-cli docs
```
