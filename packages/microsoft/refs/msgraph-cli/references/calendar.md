---
description: "msgraph-cli Outlook calendar: `calendar list` (calendarView), `get`, `calendar create` for timed (`--start` + `--duration` / `--end`) and all-day events, with local times read in the mailbox's time zone, and `calendar delete`."
search: [calendar create, calendar list, calendar delete, outlook event, all-day event, event time zone]
---

# Microsoft Graph CLI: Calendar

The Outlook calendar with `msgraph-cli calendar …`.
Hub: `dbx-claude-ref { ref: 'msgraph-cli' }` (`npx msgraph-cli docs msgraph-cli`) has the rules every command follows (token source only, `--yes` / `--dry-run` on writes, check the JSON output), setup, the global options, scopes and error codes.

### Calendar

```bash
msgraph-cli calendar list [--start <iso>] [--end <iso>] [--top 50] [--tz "<zone>"]   # calendarView; start defaults to now
msgraph-cli calendar get <id>
msgraph-cli calendar create --subject "…" --start 2026-11-20T15:00 --duration 30m       # or --end <t>; in your mailbox's time zone
msgraph-cli calendar create --subject "…" --all-day --start 2026-12-03 [--end 2026-12-04]   # --end is the last day (inclusive)
   # also: [--event-tz "<zone>"] [--location …] [--body …] [--online-meeting] [--show-as free|busy|oof|…] [--no-reminder] [--attendee a@x.com --yes] [--dry-run]
msgraph-cli calendar delete <id> [--cancel --comment "…"] --yes
```

`calendar create` writes to the user's Outlook calendar, so use it (not a phone or device calendar tool) when the
event must land in Outlook. It needs Read + Write (`Calendars.ReadWrite`).

- **Times.** A local `--start` / `--end` (`2026-11-20T15:00`, no `Z` or offset) is read in `--event-tz`, which
  defaults to the **mailbox's** time zone (`GET /me/mailboxSettings/timeZone`, `MailboxSettings.Read`), never the
  machine's: a cloud sandbox runs in UTC, and 3 pm must mean 3 pm in the user's Outlook. `--event-tz` takes a
  Windows or IANA name (`"Pacific Standard Time"`, `"America/Denver"`). A value with `Z` or an offset is an instant
  and is sent as UTC. When the mailbox time zone cannot be read, a local time is refused (`INVALID_ARGUMENT`)
  with a suggestion to pass `--event-tz`.
- **Length.** `--end`, or `--duration` in minutes or hours and minutes (`30`, `45m`, `1h`, `1h30m`).
- **All-day.** `--all-day --start <first day> [--end <last day>]`, dates only; the last day is inclusive, as Outlook
  shows it.
- **Invitations.** Each `--attendee` is sent an invitation when the event is created, so it needs `--yes`; with none,
  no `--yes` is needed. `--online-meeting` adds a Teams link.
- **Output.** `{ id, webLink, invitationsSent, start, end, isAllDay? }`: `start` / `end` as sent, so you can check
  the zone the event landed in.
