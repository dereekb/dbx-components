---
description: "msgraph-cli Teams: teams, channels, presence, chats and channel messages (send, `teams chat edit`, delete), `teams chat search` through Graph (KQL; admin consent) or over a dump archive on disk (`--dir`, no token), and `teams chat dump`, the incremental JSON + Markdown archive of chats with inline images, video clips and optional file attachments."
search: [teams chat dump, teams chat search, teams chat send, teams channel messages, chat archive, teams presence]
---

# Microsoft Graph CLI: Teams

Teams chats and channels with `msgraph-cli teams …`.
Hub: `dbx-claude-ref { ref: 'msgraph-cli' }` (`npx msgraph-cli docs msgraph-cli`) has the rules every command follows (token source only, `--yes` / `--dry-run` on writes, check the JSON output), setup, the global options, scopes and error codes.

## Teams

```bash
msgraph-cli teams list | channels <team> | presence [--user <id>] | files <team> <channel>
msgraph-cli teams chats [--with "Ada,Grace"] [--topic …] [--type …]
msgraph-cli teams chat messages <chat> [--since <iso>] [--top 50]   # --since: messages CREATED after it (not a change feed)
msgraph-cli teams chat search "<KQL>" [--top 25] [--offset N] [--all-pages [--max-pages 10]]   # Graph search; org admin consent (ChannelMessage.Read.All)
msgraph-cli teams chat search "<words>" --dir <dumpDir> [--regex] [--case-sensitive] [--chat <id>] [--with "Ada"] [--topic …] [--type …]
   #       [--from <name>] [--since <iso>] [--until <iso>] [--no-deleted] [--top 50]   # search a teams chat dump on disk; no token or scope
msgraph-cli teams chat dump <chat> | --all-chats | --with "Ada,Grace" [--topic …] [--type …] --dir <dir>   # incremental archive; re-run to update
   # also: [--since <iso>] [--lookback 7] [--attachments] [--no-hosted-contents] [--no-markdown] [--prune]
   #       [--max-messages 5000] [--max-bytes N] [--concurrency 3 (max 4)] [--idle-timeout 60]
msgraph-cli teams chat send <chat> --text "…" | --html "…" | --file msg.html
msgraph-cli teams chat edit <chat> <message> --text "…" | --html "…" | --file msg.html --yes   # your own message; Chat.ReadWrite (Read + Write)
msgraph-cli teams chat delete <chat> <message> [--undo] --yes
msgraph-cli teams channel send <team> <channel> --text "…"      # also: reply <team> <channel> <message>
msgraph-cli teams channel messages <team> <channel> [--replies]  # org admin consent (ChannelMessage.Read.All); works once granted organization-wide + allowedExtraScopes
msgraph-cli teams channel edit <team> <channel> <message> [--reply-to <parent>] --text "…" --yes   # org admin consent (ChannelMessage.ReadWrite)
msgraph-cli teams channel delete <team> <channel> <message> --yes  # org admin consent (ChannelMessage.ReadWrite); no standard preset
```

**Editing a message.** `teams chat edit` replaces the text of one of **your own** chat messages (`PATCH
/chats/{chat}/messages/{message}`, answered 204); Teams then shows it marked *Edited*. Get the message id from
`teams chat messages <chat>`. The new `--text` / `--html` / `--file` replaces the old body whole, so @mentions and
inline images of the original are not kept: put everything the message should say in the new body. Only the
sender can edit (another person's message answers 403, `SCOPE_DENIED`), and Graph refuses chats with a Skype
participant. `--dry-run` prints the PATCH. Output: `{ id, edited: true }`. `teams channel edit` does the same for a
channel post, or with `--reply-to <parent>` a reply, but it needs the admin-consent scope `ChannelMessage.ReadWrite`.

Every send (`chat send`, `channel send`, `channel reply`) needs `--yes`. Teams takes at most one message
per second per chat or channel and per user, and Microsoft's terms forbid using Teams as a log file, so
there is no bulk or repeat mode. Sends are paced to one per second even across separate runs (the last
send time is kept in `<configDir>/teams.last-send.json`). `teams chats --with` matches member names
locally and never echoes the chats that did not match. `chat delete --undo` restores a deleted message.

`chat messages --since <iso>` asks Graph for `lastModifiedDateTime gt <since>`, but Graph applies that filter to the
creation time for older messages: it returns the messages **created** after the instant, and edits, deletes and
reactions to older messages only sometimes. Use it to read what is new, not to find what changed; `teams chat dump`
handles changes with its lookback.

## Search chats (teams chat search)

`teams chat search` has two modes. Pick one with `--dir`.

- **Graph search** (no `--dir`) sends the query as KQL to Graph's Microsoft Search (`POST /search/query`, entity type
  `chatMessage`). It covers the 1:1, group, meeting and channel messages you can see, by relevance.
  - **Needs organization admin consent.** Graph refuses a Teams message search unless the token holds
    `ChannelMessage.Read.All` as well as `Chat.Read`, even when it would only return chat messages. Live (2026-11-14), a
    Read + Write token was refused with 403: "requires the following permissions: Chat.Read or Chat.ReadWrite,
    ChannelMessage.Read.All". Only a tenant admin can consent to `ChannelMessage.Read.All`, so this mode runs only once
    a tenant admin grants it organization-wide and the app tolerates it (`allowedExtraScopes`; `@dereekb/microsoft`
    SETUP.md), which puts it in every connection's token. A token without it is refused before any Graph call with `ADMIN_CONSENT_REQUIRED`
    (see "Commands that need organization (admin) consent" under `## Scopes` in the hub: `dbx-claude-ref { ref: 'msgraph-cli', section: 'scopes' }`).
  - **KQL.** Teams messages take `from:`, `to:` (1:1 only partly), `hasAttachment:`, `IsRead:`, `IsMentioned:`,
    `mentions:<user id without hyphens>` and `sent` (`sent>=2026-11-01`), e.g. `"budget from:ada sent>=2026-11-01"`.
    The archive-only options (`--from`, `--since`, `--with`, …) are refused with `INVALID_ARGUMENT`: put them in the KQL.
  - **Paging.** One run reads one page of `--top` results (at most 25, the default) from `--offset` (default 0).
    `--all-pages` reads pages until Graph has no more, up to `--max-pages` (default 10). Graph pages through at most
    1,000 results for a query, and cannot sort them.
  - **Output.** `{ hits: [{ id, chatId, channelIdentity?, createdDateTime, from, snippet, webUrl }], moreResultsAvailable,
    nextOffset? }`. `snippet` is Graph's summary with its highlight tags removed. A hit has no body: read the message with
    `teams chat messages <chatId>`, or follow `webUrl`. The response shape follows Graph's documentation and has not been
    checked against a live admin-consented tenant yet.
- **Archive search** (`--dir <dumpDir>`) searches a directory written by `teams chat dump`. It makes no Graph call, so it
  needs no token, scope or token source, and works with any preset. Archive first, then search as often as you like;
  re-run the dump to bring the archive up to date.
  - **Query.** Every word must appear (`"quoted phrases"` stay together), ignoring case unless `--case-sensitive`.
    `--regex` takes the query as a JavaScript regular expression. `""` matches every message, so the filters alone
    pick them. It searches each message's subject, body text (as in its `.md`) and attachment names.
  - **Filters.** `--chat <id>`, `--with` / `--topic` / `--type` (matched against each chat's `chat.json`, like
    `teams chats`), `--from` (a substring of the sender's name), `--since` / `--until` (creation time; message files are
    named by it, so files outside the range are skipped unread). Messages deleted after they were archived are searched
    and flagged `deleted: true`; `--no-deleted` skips them.
  - **Output.** `{ dir, chats, scanned, matches, hits, truncated }`, newest first. `--top` (default 50) caps `hits`;
    `matches` counts every match and `truncated` says whether `--top` dropped some. Each hit is `{ id, chatId, chat,
    createdDateTime, from, snippet, file, deleted? }`: `chat` is the topic, else the members' names; `snippet` is the
    text around the first match; `file` is the message's `.md` (`.json` when the dump wrote no Markdown) relative to
    `--dir`. A dump `--offset` / `--all-pages` / `--max-pages` is refused (`INVALID_ARGUMENT`).
  - **Cost.** It reads the JSON of every message in range, so a large archive takes seconds: narrow it with `--chat`,
    `--with` or `--since` when you can.
  - **Privacy.** Unlike `teams chat dump`, the output carries message text, sender names and chat names: it is a search.

## Archive chats to disk (teams chat dump)

- **Pick the chats.** `teams chat dump <chat> --dir <dir>` archives one chat; `--all-chats` archives every chat you are
  in; `--with` / `--topic` / `--type` (combinable, matched locally like `teams chats`) archive the chats that match.
  Exactly one of the three forms is required, and mixing them is refused (`INVALID_ARGUMENT`). Every run resolves the
  selection again (reading every page of your chat list, unless a chat id was given), so chats that newly match are
  added. A chat that no longer matches, or that you left, keeps its files and state but is not read.
- **One directory, many chats.** A dump directory belongs to one selection and one `--since`: re-running it with
  another is refused (`INVALID_ARGUMENT`). A re-run may omit `--since`; the stored value applies. A `--dir` that is not
  empty and holds no chat dump (for example a mail dump) is refused too. Layout (folders 0700, files 0600):
  ```
  <dir>/manifest.json                    selection hash, --since, the chat index, cumulative counts
  <dir>/chats/<chatKey>/chat.json        the chat as Graph returns it (topic, type, members); rewritten when it changes
  <dir>/chats/<chatKey>/manifest.json    the chat's mark, walk cursor, counts, messages and soft deletes
  <dir>/chats/<chatKey>/messages/<yyyy>/<mm>/<createdUtc>_<sha8>.json        the message as Graph returns it
  <dir>/chats/<chatKey>/messages/<yyyy>/<mm>/<createdUtc>_<sha8>.md          a Markdown rendering
  <dir>/chats/<chatKey>/messages/<yyyy>/<mm>/<createdUtc>_<sha8>/hosted/<sha8>.<ext>             inline images
  <dir>/chats/<chatKey>/messages/<yyyy>/<mm>/<createdUtc>_<sha8>/attachments/<sha8>_<name>       file attachments
  ```
  `<chatKey>` is a hash of the chat id and `<sha8>` a hash of the message id, so no id or name is in a path. Message
  files are dated by creation time, which never changes: an edit rewrites them in place, and
  `cat messages/2026/11/*.md` reads in order. A message with no date goes under `messages/undated/`.
- **What each message writes.** The `.json` always, first, so the text is kept even if a download fails. Then, by
  default, its inline images (`--no-hosted-contents` skips them): read through Graph's hostedContents, named by
  response type (png, jpg, gif, webp, bmp, svg; mp4 / mov for the short video clips Teams also serves this way; else
  bin), and never downloaded twice. With `--attachments` (off by default) its file attachments: each SharePoint /
  OneDrive link is resolved through `/shares` and streamed by drive item, so no pre-authenticated URL is used; folders, notebooks and malware-flagged items count as `unsupported`, and
  a file already on disk is not downloaded again. Quoted messages, cards and meeting links have nothing to download;
  they stay in the `.json`. The `.md` comes last (`--no-markdown` skips it): a `### <sender> · <created>` header with
  `(edited …)` / `(deleted …)` markers, the body converted from Teams HTML (bold, italics, strikethrough, code, quotes,
  lists, links, `@mentions`, emoji, local image links, and `[video](…)` links to the clips; runs of blank lines collapse to one), and a list of attachments
  (`[not downloaded]` when one failed). System events (members added, chat renamed, …) are archived like messages and
  render as `_membersAdded_`.
- **Change detection.** The first run reads the chat's whole history (or back to `--since`). Each later run reads
  only a window: the messages Graph returns for `lastModifiedDateTime gt <start>`, where the start is the earlier of
  the chat's mark minus 10 minutes and `now − --lookback` days (default 7). Each returned message is compared with the
  manifest by `lastModifiedDateTime`: unchanged is skipped, new or changed is written. The mark is set only when a
  chat's walk finishes, to its newest change (or the walk's start, when that is earlier), so messages that arrive
  during a long run fall inside the next window.
  - **Why a lookback and not just a high-water mark:** Graph applies that filter to the creation time for older
    messages. It returns every message created after the start in its current state (edited, reacted, deleted), but
    edits, reactions and most deletes of messages created *before* the start are not returned. Live checks found
    every edit and 98% of reactions within 7 days of posting, hence the default.
  - **What is missed:** changes to messages older than `--lookback`, and hard deletes (a retention policy purge):
    Graph keeps no tombstone a delegated read can see. `--lookback 0` reads only new messages; a large value (e.g.
    `--lookback 3650`) is a full re-check. When you use `--prune`, re-run with `--lookback 90` now and then to catch
    late deletes.
  - **Messages created before `--since`** are skipped on every run.
- **Deletions.** A soft-deleted message you already have keeps its `.json` and files as last archived (Graph has
  emptied the body), its `.md` gains a `Deleted: <time>` line, and it is recorded in the chat manifest's `removed`
  and counted in `removed`. `--prune` deletes that message's `.json`, `.md` and files instead. A message first seen
  deleted is recorded without files. A restored message (`chat delete --undo`) is written again.
- **Budgets and resume.** `--max-messages` (default 5000) is the most messages one run **writes**; unchanged messages
  don't count, so re-reading the lookback never starves later chats. `--max-bytes N` caps the bytes one run writes
  (it can overshoot by the files in flight; nothing is skipped). Either stops the run with `complete: false`; re-run
  to continue. Each chat's walk keeps its page cursor, so an interrupted walk resumes at the page it stopped on (a
  cursor Graph no longer accepts restarts that chat's window once, and written messages are skipped). Ctrl+C stops
  the run, removes partial files, saves the manifests and fails with `ABORTED`.
- **Pacing.** Teams allows one read per second per chat and per user, so every Teams read of a run (message pages,
  inline images, the chat list) is paced to one per second, and chats are read one at a time. `--concurrency`
  (default 3, max 4) is how many messages of a page are written at once, which mainly overlaps the SharePoint
  attachment downloads (those are not Teams reads and are not paced). A first run archives about 20 messages per
  second (live: 23,788 messages in 68 chats took about 19 minutes; 17–33 per second, slower with many inline images). A
  quiet re-run costs about two reads per chat, because Graph sends a next-page link after a filtered walk's last page
  and that page comes back empty (68 quiet chats take about 140 s). Microsoft asks that polling for
  changes happen at most once a day, so run it on demand, or at most daily when scheduled.
- **Failures.** An inline image or attachment that fails for good (not found, access denied, malware) does not fail
  its message: it is counted in `failed` / `failedCodes`, shown as `[not downloaded]`, recorded as missing, and tried
  again by the next run whose window returns the message. Graph refuses some inline images of old messages with 403
  even with `Chat.Read` (live: 3 of 4 images on one 2022 message; a plain `request GET` of the same `$value` gets the
  same 403); they count as `SCOPE_DENIED` and need no other token. A chat that cannot be read (for example one you left) is
  recorded, counted in `failed`, and skipped, and the run goes on with `complete: false`; a chat named by id that
  cannot be read fails the run. An outage or throttling that outlasts its retries, a rejected token after one re-mint,
  or a full disk stops the run with the manifests saved and the cursor at the unfinished page's start, and so do 10
  failures in a row (`TOO_MANY_FAILURES`). A re-run continues.
- **Output.** `{ dir, chats, written, skipped, removed, failed, files, unsupported, bytes, complete, failedCodes? }`.
  `chats` is the chats read this run, `files` the inline images and attachments written, and `complete: true` means
  every selected chat's walk finished. stderr shows `chat dump: 68 chats (3 new)` once, then progress at most every
  2 s: `chat dump: chat 12/68, 1250 messages read, 40 written, 2 removed, 0 failed` (chats finished so far).
- **Privacy.** stdout and stderr carry only counts, bytes and failure codes: no chat id, topic, member name, message
  id, content or URL. The top-level manifest holds hashes and dates; the chat manifests hold message ids and relative
  paths. `chat.json` (member names and addresses) and the message files hold the chat's content, 0600 inside the 0700
  `--dir`.
- **Data loss prevention.** When a DLP policy blocks a message, Teams empties its body without marking it deleted.
  If that happens inside the lookback, the next run rewrites the archived `.json` / `.md` with the emptied body.
