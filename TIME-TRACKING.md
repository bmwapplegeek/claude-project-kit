# The `time-tracking` layer (opt-in)

Logs the agent's working time into Flywheel (a CRM with time entries), one entry per finished day. It is **off unless you ask for it**: no preset includes it, and updating a repo that does
not have it installs nothing of it.

**Status: only ever run inside Phoenix Studio.** The pieces that depend on where Claude Code keeps its session
logs, and on `npx`, `timeout` and `setsid`, are written to fail quietly, but they have not been tested on a
laptop, in CI or in another hosted workspace. Try it on a scratch day before relying on the hours.

## How it works

1. `agent-hours.mjs` asks [agent-hours](https://github.com/pmochine/agent-hours) (pinned version, fetched with
   `npx`) for each day's hours from the Claude Code session logs, and turns them into time entries: minutes, the
   day, and a description made from that day's git commit subjects plus a tag, `[agent-hours YYYY-MM-DD ...]`.
2. Hooks save those numbers into a ledger, `.billing/agent-hours.json` (gitignored), when a session stops and ends,
   because session logs can disappear with a throwaway session home. Today is never logged: a day is final only
   once it is over.
3. At session start the hook hands the agent every finished day not yet logged, with the steps to log it.
4. **The agent, not the hook, makes the entry.** A hook cannot call a connector. The agent calls the Flywheel
   connector's `list_time_entries` (to skip a day whose tag is already there) and `log_time`, then records the
   entry id in the ledger with `--mark-logged`. Logged days are frozen, so a day is never logged twice.

**The Flywheel connector must be connected in the workspace** where the agent runs. Without it the days stay
pending and the agent says so; nothing is lost and nothing is logged.

## Opt in

Say to the agent: *"Install the project kit's time-tracking layer."* Or run the installer yourself, listing
the layers you already have plus the new one:

```bash
node /tmp/project-kit-vX.Y.Z/install.mjs --target . --with core,jobs,phoenix,time-tracking
```

(`--with` replaces the list, so name every layer the repo already uses; `installed.json` in `.claude/kit/` shows
them.) Then:

```bash
cp .claude/agent-hours.example.json .claude/agent-hours.json   # fill in your own values, then commit it
```

Until `.claude/agent-hours.json` exists, every hook of the layer does nothing. The file is yours: the installer
never writes it, and an unedited example (project id 0) is refused by the script.

## Settings: `.claude/agent-hours.json`

| Field | Meaning |
|---|---|
| `flywheelProject.id` | The Flywheel project's number (a positive whole number). Not 0: that is the example's placeholder. |
| `flywheelProject.name` | The project's exact name, shown to the agent so it picks the right project. |
| `timezone` | An IANA name such as `Europe/London`. Decides where a day starts and ends. Default: the machine's. |
| `basis` | `attention` (direct work plus supervised time, the human share; default), `total` (whole merged timeline) or `strict`. |

## What the layer adds to a repo

- `.claude/kit/lib/time-tracking/agent-hours.mjs` and `agent-hours.sh`, and a `time-tracking` section in the
  kit's CLAUDE.md block.
- `.claude/agent-hours.example.json` (placeholders only), created once.
- Three entries in `.claude/settings.json` that call the kit's hook runner: SessionStart, Stop, SessionEnd.
- A `.billing/` line in the kit's `.gitignore` block.

Remove it by installing again without `time-tracking` in `--with`: its files, hook entries and CLAUDE.md section go,
and `.claude/agent-hours.json` and the ledger stay where they are.

## Safety

The hook never blocks or fails a session: no `node`, no settings file, a broken settings file, no session logs,
no network for `npx`, a read-only folder: each ends in a silent exit, with the reason in `.billing/hook-errors.log`
when there is one. Descriptions come from commit subjects only; the script has no option that quotes session text.
