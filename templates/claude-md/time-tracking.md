- **Billable dev time (opt-in layer `time-tracking`).** Agent session time is logged into Flywheel, one entry per
  finished day, with the Flywheel connector's `log_time` tool. The settings (Flywheel project, timezone, basis) are
  in `.claude/agent-hours.json`; hooks in `.claude/settings.json` save each day's hours into `.billing/agent-hours.json`
  (gitignored) and, at session start, hand you any finished day that is not logged yet.
  - Log such a day first, exactly as the injected steps say, then
    `node .claude/kit/lib/time-tracking/agent-hours.mjs --mark-logged DATE --entry ID`. Today waits until it ends.
  - Never double-log: check `list_time_entries` for the `agent-hours DATE` tag first. Leave the owner's own manual
    entries alone.
  - Description: one client-readable line (~200 chars) summarising that day's `commits` (git subjects only), then
    the tag verbatim. Never describe work from session-log text; drop any client name.
  - Hours only. Never run the script with `--worklog` or `--summarize`: they quote session text.
  - If the Flywheel tools are not connected in this workspace, say so and leave the days pending.
  - Manual run: `node .claude/kit/lib/time-tracking/agent-hours.mjs --table` (or `--pending`). Hook failures go to
    `.billing/hook-errors.log`; the hooks never block a session.
