---
description: "msgraph-cli OneDrive / SharePoint files: `files search` / `list` / `get` / `drive` / `download` / `download-folder` (recursive, re-syncs on re-run) / `sheet` (read an .xlsx's cells) / `upload` / `mkdir` / `rename` / `move` / `copy` / `delete`, picking a SharePoint drive with `--site` / `--drive`, the scopes a library needs, and editing a workbook (download, edit locally, upload back)."
search: [onedrive files, sharepoint drive, files download-folder, files upload, files sheet xlsx, sharepoint site url]
---

# Microsoft Graph CLI: Files (OneDrive / SharePoint)

OneDrive and SharePoint files with `msgraph-cli files …`.
Hub: `dbx-claude-ref { ref: 'msgraph-cli' }` (`npx msgraph-cli docs msgraph-cli`) has the rules every command follows (token source only, `--yes` / `--dry-run` on writes, check the JSON output), setup, the global options, scopes and error codes.

## Files (OneDrive / SharePoint)

```bash
msgraph-cli files search "<text>" [--top 25]
msgraph-cli files list [<folderId> | --path Documents] [--type file|folder|package] [--all-pages] [--next <nextLink>]  # a folder's items
msgraph-cli files get <id> | --path "/Documents/plan.docx"     # metadata
msgraph-cli files drive                                        # the drive's details
msgraph-cli files download <id> --out plan.docx                # via /contentStream (graph.microsoft.com only); to email a file, use mail reply/forward/draft --attach-item <id> instead
msgraph-cli files download-folder [<folderId> | --path "Tech talk"] --dir ./tech-talk [--dry-run]   # recursive copy; re-run to sync
   # also: [--concurrency 4 (max 8)] [--idle-timeout 60] [--max-files N] [--max-bytes N] [--prune]
msgraph-cli files sheet <id> | --path "/Reports/roster.xlsx" --list           # an .xlsx's worksheets
msgraph-cli files sheet <id> [--sheet Texas] [--range A1:F200] [--header] [--text]   # read cells (read-only)
msgraph-cli files upload ./plan.docx [--to-path Documents] [--conflict fail|replace|rename]
msgraph-cli files mkdir Documents/Reports
msgraph-cli files rename <id> --name new.docx | move <id> --to-path Archive | copy <id> [--to-drive <driveId>] [--wait]
msgraph-cli files delete <id> [--hard] --yes
```

Every files command takes `--drive <id>`, or `--site <url> [--library <name>]` for SharePoint (needs
`Sites.Read.All`). Default: the user's own OneDrive. `move` stays within a drive (`CROSS_DRIVE_MOVE`
otherwise): copy, then delete. `upload` uses one PUT up to 4 MB, and an upload session above that, in
chunks of `--chunk-size` bytes (default 10 MiB, rounded down to a multiple of 320 KiB). `copy --wait`
polls Graph's copy monitor until the copy finishes. `delete --hard` deletes permanently (no recycle bin).

## SharePoint and OneDrive file handling

- **Pick the drive once.** Each `files` command reads the user's OneDrive by default. For SharePoint, pass
  `--site <https://<tenant>.sharepoint.com/sites/<name>> [--library <name>]`; the site's default library is
  `Documents`. `--site` costs two extra Graph calls on every run (site, then its libraries), so for repeated
  work resolve it once with `files drive --site … [--library …]` and pass the returned id as `--drive <id>`.
- **Find items.** Browse with `files list` (a folder by id or `--path`, the drive root when neither), or search
  with `files search "<text>"`. Use the `id`s these return: an id is stable across renames and moves in the same
  drive, and a path is not.
- **`files list` output** is compact: `{ items: [{ id, name, type: "file"|"folder"|"package", size, childCount (folders),
  mimeType (files), modified }], nextLink? }`. A `package` is a OneNote notebook: it is listed, but it cannot be
  downloaded. `--urls` adds each `webUrl`. `--type file|folder|package` keeps only that type. `--full` returns raw
  driveItems, which are about 10× larger on OneDrive and about 17× larger on a
  SharePoint folder of 850 items (2.6 MB raw against 150 KB compact). They also carry a pre-authenticated
  `@microsoft.graph.downloadUrl`, so avoid `--full` unless you need a field the summary drops.
- **Paging.** One run reads one page (`--top`, default 200) and returns `nextLink` when more remain: pass it back
  with `files list --next "<nextLink>"`. `--all-pages` follows the links itself, up to `--max-pages` (default
  20), and still returns `nextLink` if it stopped early.
- **Then act on an id.** `files get <id>` for metadata, `files sheet <id>` for an `.xlsx`, `files download <id>
  --out <file>` for the bytes. Keep the same `--drive` / `--site` on every call: an id only means something
  inside its drive.
- **Scopes.** Reading a SharePoint library needs `Files.Read.All` (both presets). Resolving `--site` also needs
  `Sites.Read.All` (both presets). Writes need Read + Write.
- **Copy a folder to disk** with `files download-folder [<folderId> | --path <folder>] --dir <dir>`, plus the usual
  `--drive` / `--site [--library]`. `--path /` copies a whole library. It reads the folder tree, then downloads every
  file, `--concurrency` at a time (default 4, max 8). Start with `--dry-run`.
  - **Layout.** The folder's *contents* go directly into `--dir`, keeping the sub-folder tree. Empty remote folders
    become empty local folders, and each file gets the remote modification time. Folders are 0700 and files 0600.
    The command keeps its manifest in `<dir>/.msgraph-cli-download.json` and partial files in
    `<dir>/.msgraph-cli-download.parts/`, which it empties at the start of each run. A `--dir` that is not empty and
    has no manifest is refused (`INVALID_ARGUMENT`), and so is a `--dir` holding a copy of another drive or folder.
  - **Names.** Characters a local file system rejects are replaced; Unicode and leading dots are kept. Two names that
    clash locally (by case, or after replacing characters) are told apart with a ` (<hash>)` suffix.
  - **Resume.** Re-run the same command. Only finished files are recorded, so the re-run downloads the rest. A file
    that is already on disk with the remote size and modification time, but missing from the manifest, is adopted
    without a download.
  - **Change detection.** Each run reads the whole folder tree again: 5 listing calls for 850 items. A file is skipped
    when its content tag matches the manifest (`cTag`, else `quickXorHash`, else `eTag`), its size matches, and the
    local copy exists with that size. A file renamed or moved remotely, with the same content, is renamed locally
    instead of downloaded again.
  - **One-way mirror.** The copy follows the remote. A local file edited to a different size is downloaded again.
  - **`--prune`** deletes the local copies of files removed remotely, and then any folders that become empty. It only
    deletes files the manifest recorded, never a file the command did not download. Without it, removals are only
    recorded in the manifest. Removals are decided only after a complete read of the folder tree.
  - **`--dry-run`** reads the folder tree and prints `{ dir, dryRun, folders, files, bytes, toDownload,
    toDownloadBytes, unchanged, renamed, removed, unsupported }`. It writes nothing and does not create `--dir`.
  - **Budgets.** `--max-files N` / `--max-bytes N` cap one run. The rest is counted in `deferred`, and a re-run
    continues.
  - **Free space.** Before downloading, the command checks that the disk can hold the files to download (capped by
    `--max-bytes`) plus a 256 MiB margin, and fails with `INSUFFICIENT_SPACE` when it can't: free space, or copy in
    parts with `--max-bytes`.
  - **Unsupported items.** OneNote notebooks (`package`), shortcuts to another drive (`remoteItem`) and files
    SharePoint flagged as malware are skipped and counted in `unsupported`.
  - **Failures.** A file that fails (not found, access denied, or retries used up) is counted in `failed` and
    `failedCodes`, and the run goes on; the next run retries it. A rejected token after one re-mint, a full or
    read-only disk, Ctrl+C (`ABORTED`) and 10 failures in a row (`TOO_MANY_FAILURES`) stop the run. The manifest is
    saved first, and no partial file is left behind.
  - **Output.** `{ dir, folders, files, written, skipped, renamed, removed, failed, unsupported, deferred, bytes,
    complete, failedCodes? }`. `complete: true` means the tree was read in full and nothing failed or was deferred.
    stderr shows progress at most every 2 s (`download-folder: 120/850 files, 1.2 GB/9.8 GB, 2 failed`).
  - **Privacy.** stdout and stderr carry only counts, bytes and failure codes: no names, paths, ids or URLs. The
    manifest (0600, in the 0700 `--dir`) holds item ids and relative paths. Each file is read through its `/content`
    request, so no pre-authenticated download URL is ever requested, stored or printed.
  - **Hosts.** `/content` answers with a redirect to SharePoint (`<tenant>.sharepoint.com`, or
    `<tenant>-my.sharepoint.com` for OneDrive), so `download-folder` (like `teams chat dump --attachments`) needs
    those hosts reachable as well as `graph.microsoft.com`. It keeps `/content` because the SharePoint download is
    not counted against Graph's throttling. `files download` and `--attach-item` use `/contentStream` instead, which
    only needs `graph.microsoft.com`.

`files sheet` reads an `.xlsx` through Excel on the server (no download), read-only:

- With no `--sheet`, it reads the first worksheet; `--sheet` matches a name (case-insensitive) or an id.
  An unknown sheet is `NOT_FOUND`, and the suggestion lists the workbook's sheets.
- With no `--range`, it reads the sheet's used range, skipping cells that only carry formatting
  (`--no-values-only` keeps them). `--range` takes an A1 address within the sheet (`A1:F200`, `$A$1:$C$1`).
- Output: `{ sheet, address, rowCount, columnCount, rows }`. `rows` holds arrays of raw values (numbers stay
  numbers, an empty cell is `""`). `--header` turns each row after the first into an object keyed by the
  first row (a blank header becomes `column_<n>`, a repeated one `Name_2`). `--text` gives the displayed
  (formatted) text instead.
- It returns only the values, which is roughly 6× smaller than a raw `request GET …/usedRange` (that also
  carries text, formulas, number formats and value types). `--header` repeats the keys on every row, so it is
  larger than plain arrays: use it when the columns matter more than the size.
- Big sheets: read them in pieces with `--range` (e.g. `A1:Y500`, then `A501:Y1000`); one used-range read
  returns everything at once.
- A SharePoint workbook works the same way through `--drive <driveId>` (or `--site` / `--library`) plus the
  item id or `--path`. It needs `Files.Read.All`, which both presets carry.
- To edit a workbook, or for analysis a cell dump can't do (formulas, charts, pivots), `files download` it and
  use a local xlsx tool (openpyxl, exceljs, or the xlsx skill), then `files upload --conflict replace` it back.
