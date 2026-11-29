---
description: "msgraph-cli Outlook mail: reading and searching (`mail list` / `get` / `search` / `dump`), composing and sending (drafts, `send`, `send-bulk`, `reply`, `forward`), bulk `mail move` / `mail delete` by filter or `--ids-file` through `$batch`, `mail tag` to review a selection first, `mail undo`, local and OneDrive / SharePoint attachments, signatures from the app's connection data, shared mailboxes and automatic replies."
search: [mail bulk delete, mail move, mail undo, mail tag review, mail attachments, mail signature, automatic replies, shared mailbox]
---

# Microsoft Graph CLI: Mail

Outlook mail with `msgraph-cli mail …`: read, write, bulk changes, undo, attachments, signatures and automatic replies.
Hub: `dbx-claude-ref { ref: 'msgraph-cli' }` (`npx msgraph-cli docs msgraph-cli`) has the rules every command follows (token source only, `--yes` / `--dry-run` on writes, check the JSON output), setup, the global options, scopes and error codes.

## Mail (read)

```bash
msgraph-cli mail list [--folder inbox] [--since <iso>] [--until <iso>] [--from <addr>] [--unread] [--has-attachments] [--category <name>] [--top N]
msgraph-cli mail search "<KQL>" [--top 25] [--folder inbox] [--all-pages [--max-pages 20]]   # e.g. "from:ada@example.com received>=2026-11-01"
msgraph-cli mail get <id> [--format text|html] [--select a,b] [--mime --out message.eml]
msgraph-cli mail get-many <id…> | --ids-file ids.txt                    # $batch, 20 per call, in order
msgraph-cli mail dump --dir <dir> [--folder inbox] [--since <iso>] [--eml] [--attachments] [--idle-timeout 60]   # delta; re-running resumes
msgraph-cli mail dump --dir <dir> [--from <addr>] [--since <iso>] [--until <iso>] [--unread] [--has-attachments] [--all-folders]   # list mode
msgraph-cli mail dump --dir <dir> --search "<KQL>" [--folder inbox]      # search mode (every folder unless --folder)
   # also: [--attachments-only] [--max-messages 500] [--max-bytes N] [--concurrency 3 (max 4)] [--prune (delta only)]
```

`mail dump --eml` / `--attachments`, `mail get --mime` and `files download` stream each body to disk (0600, through a
`.part` file renamed into place), so a large file never sits in memory. `--idle-timeout <s>` (default 60) aborts a body
that stops sending bytes; a stalled or short body leaves no partial file, and `mail dump` saves its manifest first, so a
re-run resumes the page. The idle timer starts once the response headers arrive, so the wait for headers is bounded by
the 30 s client timeout instead: an `--idle-timeout` below 30 s does not shorten it.

**`mail dump` modes.** The options pick one of three modes; a re-run into the same `--dir` resumes and writes only new
or changed messages (by `changeKey`):

- **Delta** (the default; `--folder`, `--since`): reads one folder's changes through delta query. `--since` applies to
  the first run only. It tracks removals: `--prune` deletes their files, otherwise they are only recorded.
- **List** (any of `--until`, `--from`, `--unread`, `--has-attachments`, `--all-folders`; `--since` then joins the
  filter on every run): a filtered message list. `--all-folders` reads every folder of the mailbox (refused with
  `--folder`). A run stopped by `--max-messages` resumes from where it stopped; a finished run lets the next one re-walk
  the whole selection, which costs one listing call per 100 messages and fetches bodies only for new or changed
  messages. It does not track removals, so `--prune` is refused (`INVALID_ARGUMENT`).
- **Search** (`--search "<KQL>"`): a `$search` across every folder, or within `--folder`. Graph cannot combine
  `$search` with a filter, so `--since` / `--until` / `--from` / `--unread` / `--has-attachments` are refused with it
  (`INVALID_ARGUMENT`): put them in the KQL. Paging and `--prune` work as in list mode. Graph's `$search` returns
  at most 275 messages (as `mail search --all-pages` does), so for a larger selection use list mode.

A dump directory belongs to one mailbox, folder and id type (`--mutable-ids`), and a list or search dump also to its
mode and selection: re-running it with different values is refused (`INVALID_ARGUMENT`). The manifest holds a hash of
the selection and mailbox, never the filter, search or address itself. Delta dumps keep their existing manifest
format, so older dumps resume unchanged.

- **`--attachments-only`** writes only the file attachments of messages that have any
  (`messages/<yyyy>/<mm>/<stamp>_<hash>/attachments/…`): no `.json`, `.md` or `.eml`, and no body reads. It implies
  `--attachments`, and it works in every mode.
- **`--concurrency <n>`** (default 3, max 4; Outlook allows 4 concurrent requests per mailbox) is how many messages are
  written at once.
- **Ctrl+C** stops the run, removes partial files, saves the manifest and fails with `ABORTED`; re-run to resume.
- Output: `{ dir, written, skipped, removed, failed, bytes, complete }`. A failed message is counted and the run goes
  on; `complete: false` means a re-run has more to do.

The mail read and write commands take `--mailbox <address>` for a shared or delegated mailbox, and return
immutable ids (`--mutable-ids` for the default ones). `mail search` cannot take `--since` / `--from`
(Graph cannot combine `$search` with a filter): put them in the KQL, or use `mail list`.

## Mail (write)

```bash
msgraph-cli mail draft create --to a@x.com --subject "…" --body "…" [--html] [--attach f.pdf] [--attach-item <id|/path> [--site <url> | --drive <id>]]
msgraph-cli mail draft update <draftId> [--subject …] [--body …]
msgraph-cli mail send <draftId> --yes                                   # or compose: --to --subject --body [--attach …] [--attach-item …] --yes
msgraph-cli mail send-bulk --file rows.csv --template body.html --subject "Hi {{name}}" --yes [--limit N] [--progress-file p.json]
msgraph-cli mail reply <id> [--all] --comment "…" [--attach f.pdf] [--attach-item <id|/path> [--site <url> | --drive <id>]] --yes | --draft
msgraph-cli mail forward <id> --to a@x.com [--comment "…"] [--attach …] [--attach-item …] --yes | --draft
msgraph-cli mail delete --folder inbox --from <addr> [--since …] [--until …] [--unread] [--has-attachments] [--category <name>] --yes   # selects in the same call
msgraph-cli mail delete --folder inbox --search "<KQL>" --yes          # search selection (re-run while complete is false)
msgraph-cli mail move   --folder <id|name> --from <addr> --to archive  # also --whole-folder; [--max-messages 1000] [--max-seconds 90]
msgraph-cli mail move   <id…> | --ids-file ids.json --to archive        # ids still work; also: copy (ids only)
msgraph-cli mail tag    --category "<name>" --folder inbox --from <addr> # mark for review; mail untag --category "<name>" removes it
msgraph-cli mail undo   [<journal>] [--list] [--to <folder>] [--dry-run] # move the last move/delete's messages back
msgraph-cli mail delete <id…> | --ids-file ids.json [--hard] --yes      # [--all-results] prints every row
msgraph-cli mail mailboxes check [a@x.com …] [--no-write]            # probe shared-mailbox read / write
msgraph-cli mail auto-reply get [--show-messages]
msgraph-cli mail auto-reply set [--start 2026-12-22T17:00 --end 2027-01-02T08:00 [--tz "<zone>"]] --internal-file in.html [--external-file out.html] [--audience …] --yes   # local times: mailbox time zone unless --tz
msgraph-cli mail auto-reply off --yes | restore --yes                  # each saves the previous setting first
```

## Bulk move / delete

`mail delete` and `mail move` select their messages **in the same command**: they list the matching ids
themselves, then send the writes through Graph `$batch`, 20 per HTTP call, retrying throttled items after
`Retry-After`. Never loop one id per command: a command per message costs a process start, a token read and a round
trip each, and 450 of them outlast a tool call's time limit.

```bash
msgraph-cli mail delete --mailbox billing@example.com --folder inbox --from noreply@vendor.com --dry-run   # count + sample; nothing changes
msgraph-cli mail delete --mailbox billing@example.com --folder inbox --from noreply@vendor.com --yes       # re-run while complete is false
msgraph-cli mail move   --mailbox ops@example.com --folder <id> --since 2026-01-01 --to <id>               # between folders
msgraph-cli mail delete --folder deleteditems --from noreply@vendor.com --hard --yes                       # then purge (permanent)
```

| Option | Selects |
| --- | --- |
| `--folder <id\|name>` | The source folder. Default `inbox`, never every folder |
| `--from <addr>` | The sender's address |
| `--since <iso>` / `--until <iso>` | Received at or after / before |
| `--unread` / `--has-attachments` | Only unread / only with file attachments |
| `--category <name>` | Only messages with this Outlook category |
| `--search "<KQL>"` | A `$search` in `--folder` instead of the filters above |
| `--whole-folder` | Every message in an explicit `--folder`, no filter |
| `--max-messages <n>` (`--limit`) | The most messages one run acts on (default 1000) |
| `--max-seconds <s>` | Stop starting new `$batch` calls after this long (default 90; 0 = no limit) |

- **Ids or a selection, never both.** Ids (arguments or `--ids-file`) with any selection option, `--max-messages` or
  `--max-seconds` are refused (`INVALID_ARGUMENT`). `--search` takes no filter (Graph cannot combine `$search` with
  `$filter`; put them in the KQL: `from:… received>=… category:"…"`) and no `--whole-folder`. `--folder` alone is
  refused: add a filter, or `--whole-folder` to act on everything in it. `mail copy` takes ids only.
- **Folders.** The default is `inbox`, never `/messages` (which includes Deleted Items). A soft delete never selects
  from `deleteditems` (it would re-move them in place). A selected `--hard` delete only purges `--folder deleteditems`,
  so every filter-chosen permanent delete was a recoverable soft delete first. A move never targets its own source.
  These are checked by name before any call, then by resolved folder id after a two-GET pre-flight that also fails
  early with `NOT_FOUND` on a misspelled `--folder` / `--to`.
- **Collect, then act.** Every matching id is listed first (`$select=id`, up to 1000 per page, `$count=true`),
  then written, so deleting cannot shift the paging.
- **Budget and re-runs.** A run acts on at most `--max-messages` and stops starting new `$batch` calls after
  `--max-seconds` (counted from the start, token mint included; a throttle wait never outlasts it). Cut short, the
  output says `complete: false`, `stopped: "max-messages" | "max-seconds"` and `remaining`. Re-run the same command:
  moved and deleted messages leave the folder, so it continues. Failed rows are counted in `failed`; a re-run picks
  them up too.
- **Search.** A `--search` selection is scoped to `--folder` (default `inbox`). Graph's `$search` may stop at 250–1000
  results without saying so, so from 250 hits the output says `complete: false`, `stopped: "search-cap"` and no
  `remaining`: re-run until `complete` is true. Hits that already left the folder (the index lags) are skipped and
  counted in `stale`.
- **`--dry-run`** runs only the reads (the pre-flight and the listing), needs no `--yes`, and prints `matched`,
  `toAct`, `complete`, the listing GET and the first 3 write requests.
- **Ids.** `--ids-file` reads ids one per line, a JSON array of ids or of objects with `id`, or the saved JSON output
  of `mail list` / `mail search` (with or without `--all-pages`). `mail search` returns at most 275 messages however
  many pages you ask for.
- **Progress.** Above 100 messages, stderr shows a line per 100: `mail delete: 200/450 done, 1 failed`. If a run is
  cut off, re-running it is safe: a delete moves to Deleted Items again (with immutable ids, the default, the id is
  unchanged) and a `--hard` delete answers `404` for the ids already gone.
- **Output.** `{ total, ok, failed, results }`, plus for a selection `matched`, `complete`, `folder` (and `to` for a
  move; `stopped`, `remaining`, `stale` when they apply), and `undo: { file, command }` when an undo journal was
  written (see Undo). Above 50 messages a move or delete lists only the failed rows
  in `results` and counts the rest in `omitted`; `--all-results` lists every row. `copy` always lists every row,
  because each copy's `newId` is its result.
- **`--hard`** sends `permanentDelete`: it skips Deleted Items and you can't recover it (it sits in Recoverable Items ›
  Purges until the retention period ends). It writes no undo journal.

## Tag, review, then act

For a large or uncertain selection, mark it first, look at it, then act on exactly what was marked. `mail tag` adds
an Outlook category (visible in Outlook, and to `mail list --category`). It selects like `mail delete` (ids, or
`--folder` default `inbox` plus filters or `--search`, `--max-messages`, `--max-seconds`), reads each message's
categories, and PATCHes only the messages that lack it (skipped ones are counted in `alreadyTagged`; a high count
on the first run means the name is already in use). The category travels with the message, so a tagged delete can be
undone from any later session.

```bash
msgraph-cli mail tag    --mailbox billing@example.com --folder inbox --from noreply@vendor.com --category "msgraph-cli: delete"
msgraph-cli mail list   --mailbox billing@example.com --folder inbox --category "msgraph-cli: delete" --all-pages --top 100 --pick id,subject,from   # or look in Outlook
msgraph-cli mail delete --mailbox billing@example.com --folder inbox --category "msgraph-cli: delete" --yes
# wrong? same session: mail undo; any time later:
msgraph-cli mail move   --mailbox billing@example.com --folder deleteditems --category "msgraph-cli: delete" --to inbox
# done reviewing: drop the tag everywhere
msgraph-cli mail untag  --mailbox billing@example.com --category "msgraph-cli: delete"
```

- Use a dedicated name, e.g. `"msgraph-cli: delete"`, so `mail untag` removes only what `mail tag` added. Outlook
  shows a category that is not in its master list without a color; that is fine.
- `mail untag --category <name>` selects every message that carries it, in **every folder** by default (so tags left
  on deleted or moved messages go too); `--folder` and the list filters narrow it, `--search` is refused. With ids it
  skips those without the category (`notTagged`).
- Neither needs `--yes` (metadata only, and each reverses the other); both take `--dry-run` (the reads run, a sample
  of the PATCH bodies is printed). A PATCH replaces the whole category list, so each message's other categories are
  read first and kept. Re-run while `complete` is false: a tag skips what it already tagged and keeps paging.

## Undo

Every `mail move` and soft `mail delete` (ids or selection; not `--hard`, `copy`, `tag`/`untag` or `--dry-run`) saves
an undo journal and prints `undo: { file, command }`. `mail undo` moves those messages back where they came from.

```bash
msgraph-cli mail undo                                   # the newest journal with anything left to undo
msgraph-cli mail undo ~/.msgraph-cli/undo/20261119T020301Z-delete-3fa9c2d1.json   # one run: its undo.command
msgraph-cli mail undo --list [--mailbox billing@example.com]                        # the newest 20 journals
msgraph-cli mail undo <journal> --to inbox              # a journal of an ids run (its folders are unknown)
```

- **Where.** `<configDir>/undo/` (`~/.msgraph-cli/undo`, mode 0700; each journal 0600), newest 50 kept.
  `--undo-file <path>` writes it elsewhere (never pruned); `--no-undo` skips it. If the journal cannot be written the
  run fails **before acting** (`UNDO_JOURNAL_UNWRITABLE`). The journal holds the mailbox, folders and message ids
  only: no filter, search text or subject. It is written as the run goes, so a run that was cut off still leaves a
  journal of what it moved.
- **How.** `mail undo` moves the journal's ids back to its source folder (or `--to`) through `$batch`, within
  `--max-seconds` (default 90), using the journal's mailbox (a different `--mailbox` is refused). It records what it
  moved back, so a re-run continues and a fully undone journal answers `alreadyUndone: true`. Output: the per-id
  results plus `file`, `restoredTo`, `remaining` and `complete`. No `--yes` needed; `--dry-run` prints the first 3
  moves.
- **Ids runs.** A move or delete given ids does not know their folders, so its journal has no source and `mail undo`
  needs `--to inbox` (or another folder).
- **Limits.** Messages purged from Deleted Items since the run (a `--hard` delete, emptying the folder, retention)
  can't come back: they fail with `404` rows. A journal lives on the machine that ran the command. From another session
  or sandbox, restore by filter or tag instead: `mail move --folder deleteditems --from noreply@vendor.com --to inbox`,
  or exactly with `… --category <name> --to inbox`.

## Attachments

`--attach <file>` (repeat) attaches local files. `--attach-item <ref>` (repeat) attaches OneDrive / SharePoint files:
the CLI reads the item, downloads it and attaches it as a file, so there is no separate `files download` step. A
`<ref>` starting with `/` is a path from the drive root (`"/Insurance/COI 2026.pdf"`), anything else a drive item id
(from `files list` / `files search`). The drive is `--site <url> [--library <name>]` or `--drive <id>`, the same
options the `files` commands take, and your own OneDrive without either.

```bash
# Reply with a certificate of insurance from SharePoint attached
msgraph-cli mail reply <id> --comment "Our COI is attached." \
  --site https://contoso.sharepoint.com/sites/Ops --attach-item "/Insurance/COI 2026.pdf" --draft   # check it in Outlook, then:
msgraph-cli mail send <draftId> --yes
```

- `mail reply` / `forward` with attachments go through their draft: create the reply draft, add the attachments,
  then send it (unless `--draft`). `draft create` and `send` take both options too.
- Up to 3 MB together the attachments go in the same requests; above that a draft uploads them in sessions (up to
  150 MB each), and a one-shot `mail send` (no draft id) refuses them. A folder or a OneNote notebook is refused.
- `--dry-run` reads each drive item's name and size (no download) and lists them in its `note`.
- `--attach-item` needs `Files.Read.All` (both presets) and, for `--site`, `Sites.Read.All`.
- `--attach-item` and `files download` read the bytes through Graph's `/contentStream`, which `graph.microsoft.com`
  serves itself, so they work where only that host is reachable (a sandbox egress allow-list).

`--send-as <address>` sends from a shared mailbox (with `--mailbox`). Graph cannot read the Outlook
signature (no `mailboxSettings` field, no roaming-signature API): export it once from Outlook on the web
to a file and `config set signature-file <file>`. The signature is picked by the address a message is
sent as: your own mailbox gets `signature-file`; `--mailbox <addr>` / `--send-as <addr>` gets the file
saved with `config set signature-file <file> --mailbox <addr>`, and none when there is none (never your
own). A local `<img src>` in an HTML signature (relative to the file) is attached inline as `cid:`; a
reply or forward whose signature has images goes through its draft (create, attach, send).
`--signature-file <file>` uses another file for one command; `--no-signature` leaves it off.

## Signatures from the app (server defaults)

An app can store signatures for you (its `UserExternalConnectionData`, data type `mail_signature`,
encrypted per user). When its CLI mints with them, the token bundle carries them as `settings`, and
msgraph-cli caches them with the token. Each item is keyed by `me` (your own mailbox) or a sending
address, and holds `{ html }` or `{ text }`.

The first that applies wins:

1. `--no-signature`: none.
2. `--signature-file <file>`.
3. The local signature saved for the address the message is sent as (`config set signature-file …`).
4. The server item for that same address (`me` for your own mailbox).
5. None. A `--mailbox` / `--send-as` address with neither gets none: never yours, never `me`.

Server signatures are used as stored: images must be web (https) URLs, because nothing is embedded
from disk. `config export` refuses a signature that shows a local image. `--dry-run` resolves the
server signature too (it may mint); when the token source fails, the preview omits it and adds
`warnings: ["server defaults unavailable (<code>)"]`.

Nothing fills the store in for you: Graph cannot read the Outlook signature, so it stays empty until a person
or a model saves one. Save it once, and every machine that mints through the app gets it. `<providerType>` is the
app's name for its Microsoft connection: `microsoft` in the demo, but each app picks its own, and any other name is
refused (`PROVIDER_NOT_ALLOWED`). `userExternalConnection.read.data` lists the app's data types with their provider.

- **Through MCP** (a model can do this at any time): call the app MCP method
  `userExternalConnection.update.data` with `<prefix>_api_write`:
  `{ providerType: '<providerType>', set: [{ dataType: 'mail_signature', itemKey: 'me' | 'support@x.com', value: { html: '<p>…</p>' } }] }`.
  `value` holds exactly one of `html` or `text`, at most 64 KB; there are at most 50 items. Removing goes through
  `<prefix>_api_destructive`: `unset: [{ dataType: 'mail_signature', itemKey: 'me' }]`, or `clear: true` for all of
  the provider's data. `userExternalConnection.read.data` lists what is stored.
- **Through the CLI:** `<app>-cli connection-data set <providerType> mail_signature <me|address> --file sig.html`
  (everyday login; `connection-data list` / `unset` too). `msgraph-cli config export | <app>-cli connection-data
  import <providerType> --file -` uploads every local signature at once.
- **Then refresh:** run `msgraph-cli auth token-source refresh`. A saved signature arrives with the next minted
  token, so until then (or until the cached token expires, within the hour) msgraph-cli keeps the old defaults.

For app developers: the token carries `settings` only when the app CLI registers a data adapter for the provider
(`passthroughCliExternalConnectionDataAdapter({ dataTypes: [MICROSOFT_MAIL_SIGNATURE_USER_EXTERNAL_CONNECTION_DATA_TYPE] })`
from `@dereekb/dbx-cli`), which makes `external-token` mint with `?include=data`. Without one, msgraph-cli falls back
to the local signature files.

## Automatic replies

Every auto-reply change first saves the current setting to `<configDir>/auto-reply.backup.json`.
`restore` swaps the saved and current settings, so a second `restore` undoes the first. A local `--start` / `--end` (no `Z` or offset; a bare date means its midnight) is read in `--tz`, which
defaults to the mailbox's time zone (`MailboxSettings.Read`), never the machine's; a value with `Z` or an offset is an
instant, sent as UTC. `set` takes
`--status disabled|alwaysEnabled|scheduled` (default: `scheduled` with `--start`/`--end`, else
`alwaysEnabled`) and `--audience none|contactsOnly|all` for external senders.
