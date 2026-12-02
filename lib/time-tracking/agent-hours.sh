#!/usr/bin/env bash
# Automatic billable-time logging (project kit layer "time-tracking"; see TIME-TRACKING.md in the kit).
# Called by lib/hooks/run.sh, never wired into settings directly.
#
#   agent-hours.sh snapshot [--force]   Stop / SessionEnd: save per-day hours into .billing/agent-hours.json.
#                                       Runs in the background, at most every 20 minutes (always on --force).
#   agent-hours.sh start                SessionStart: snapshot, then hand the agent any finished day that is
#                                       not yet logged in Flywheel, so it logs it before anything else.
#
# A hook cannot call MCP tools, so the actual log_time call is made by the agent at the start of the next
# session. NO-OP when .claude/agent-hours.json is missing. NEVER fails or blocks a session: every step is
# allowed to fail, and what failed goes to .billing/hook-errors.log. Only run inside Phoenix Studio so far.
set -u
cat >/dev/null 2>&1 # hook input is not needed
ROOT="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." 2>/dev/null && pwd)}"
[ -n "$ROOT" ] && [ -f "$ROOT/.claude/agent-hours.json" ] || exit 0
cd "$ROOT" 2>/dev/null || exit 0
command -v node >/dev/null 2>&1 || exit 0
export AGENT_HOURS_ROOT="$ROOT"
script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/agent-hours.mjs"
[ -f "$script" ] || exit 0
stamp=.billing/.last-snapshot
mkdir -p .billing 2>/dev/null || exit 0
errlog=.billing/hook-errors.log

# macOS has neither `timeout` nor `setsid` by default: use them when present, plain commands otherwise.
limited() { if command -v timeout >/dev/null 2>&1; then timeout 90 "$@"; else "$@"; fi; }
detached() { if command -v setsid >/dev/null 2>&1; then setsid nohup "$@"; else nohup "$@"; fi; }

case "${1:-}" in
  snapshot)
    if [ "${2:-}" != "--force" ] && [ -n "$(find "$stamp" -mmin -20 2>/dev/null)" ]; then exit 0; fi
    touch "$stamp" 2>/dev/null
    detached node "$script" --snapshot >/dev/null 2>>"$errlog" </dev/null &
    exit 0
    ;;
  start)
    touch "$stamp" 2>/dev/null
    limited node "$script" --snapshot 2>>"$errlog" || true
    pending=$(node "$script" --pending 2>>"$errlog") || exit 0
    node - "$pending" 2>>"$errlog" <<'EOF' || exit 0
let data;
try { data = JSON.parse(process.argv[2]); } catch { process.exit(0); }
const { project, pending } = data;
if (!project || !Array.isArray(pending) || !pending.length) process.exit(0);
const lines = pending.map(p =>
  `- ${p.spent_on}: ${p.minutes} min | tag: ${p.tag} | commits: ${(p.commits || []).join(' ; ') || '(none)'}`);
const context = [
  `AUTOMATIC TIME LOGGING (this project's standing instruction, CLAUDE.md "Billable dev time"):`,
  `${pending.length} finished day(s) of agent time are not yet logged in Flywheel. Before other work:`,
  `1. Flywheel MCP list_time_entries for project ${project.id} ("${project.name}"); skip any day whose "agent-hours DATE" already appears.`,
  `2. log_time for each remaining day: project ${project.id}, billable true, spent_on, minutes, and description =`,
  `   one client-readable line (~200 chars) summarising its commits, then a space and the tag verbatim.`,
  `3. node .claude/kit/lib/time-tracking/agent-hours.mjs --mark-logged DATE --entry <returned id> (also for skipped`,
  `   days, with the existing entry id).`,
  `4. Tell the user in one line what was logged. If the Flywheel tools are unavailable, say so and leave the days pending.`,
  ...lines,
].join('\n');
process.stdout.write(JSON.stringify({
  hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context },
}));
EOF
    exit 0
    ;;
esac
exit 0
