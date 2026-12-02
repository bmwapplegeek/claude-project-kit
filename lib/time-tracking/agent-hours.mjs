// Billable dev time for Flywheel (project kit layer "time-tracking"): per-day hours from this project's
// Claude Code session logs, via agent-hours (https://github.com/pmochine/agent-hours, pinned below), shaped as
// Flywheel time entries. It never talks to Flywheel itself: the agent makes the entry with the Flywheel
// connector's log_time tool (see TIME-TRACKING.md in the kit). Settings come from .claude/agent-hours.json
// (copy .claude/agent-hours.example.json and fill it in).
//
//   node .claude/kit/lib/time-tracking/agent-hours.mjs [--table]     entries from the logs right now
//   node .claude/kit/lib/time-tracking/agent-hours.mjs --snapshot    save them into the ledger (quiet)
//   node .claude/kit/lib/time-tracking/agent-hours.mjs --pending     finished days in the ledger not yet logged
//   node .claude/kit/lib/time-tracking/agent-hours.mjs --mark-logged YYYY-MM-DD --entry <flywheel id>
//   options: --basis attention|total|strict  --since YYYY-MM-DD  --include-today
//
// The session logs can vanish with the session (a workspace whose Claude home is thrown away between
// sessions), so agent-hours.sh snapshots the per-day numbers into .billing/agent-hours.json (gitignored) and, at
// session start, hands the agent the pending days to log. Each description carries a tag
// ("agent-hours YYYY-MM-DD") so no day is logged twice. `commits` lists that day's commit subjects; the
// description opens with a short summary of them.
//
// Hours come from the session logs; descriptions come from git only. Never add --worklog here: it quotes
// prompts and commands from the session logs.
//
// Only run inside Phoenix Studio so far. Where Claude Code keeps its session logs on another setup is
// agent-hours' business, not this script's: if it finds none, the ledger simply stays empty.
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const AGENT_HOURS = 'agent-hours@0.6.0';

// <root>/.claude/kit/lib/time-tracking/agent-hours.mjs -> <root>. AGENT_HOURS_ROOT is for tests.
const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.AGENT_HOURS_ROOT || path.resolve(here, '..', '..', '..', '..');
const CONFIG = path.join(root, '.claude', 'agent-hours.json');
const LEDGER = path.join(root, '.billing', 'agent-hours.json');
const SHAPE = '{"flywheelProject": {"id": 123, "name": "..."}, "timezone": "Europe/London", "basis": "attention"}';

let config;
try {
  config = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
} catch {
  console.error(`Missing or unreadable ${CONFIG}: copy .claude/agent-hours.example.json there and fill it in. Shape: ${SHAPE}`);
  process.exit(1);
}
const FLYWHEEL_PROJECT = config.flywheelProject;
if (!Number.isInteger(FLYWHEEL_PROJECT?.id) || FLYWHEEL_PROJECT.id <= 0 || typeof FLYWHEEL_PROJECT.name !== 'string' || !FLYWHEEL_PROJECT.name.trim()) {
  console.error(`${CONFIG}: flywheelProject needs a positive whole "id" and a "name" (the example file's id 0 is a placeholder). Shape: ${SHAPE}`);
  process.exit(1);
}
const TIMEZONE = config.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
try {
  new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE });
} catch {
  console.error(`${CONFIG}: "${TIMEZONE}" is not a timezone name (use an IANA name such as Europe/London).`);
  process.exit(1);
}
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const basis = opt('--basis', config.basis ?? 'attention');
const BASES = {
  total: d => d.totalHours, //            merged timeline, 10-min idle cap (agent-hours "standard")
  attention: d => d.attentionHours, //    direct interaction + supervised (human share only)
};
if (!BASES[basis] && basis !== 'strict') {
  console.error(`Unknown --basis ${basis}: use total, attention or strict.`);
  process.exit(1);
}
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date());

const readLedger = () => {
  try {
    return JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
  } catch {
    return { project: FLYWHEEL_PROJECT, basis, days: {} };
  }
};
const writeLedger = ledger => {
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
  const tmp = `${LEDGER}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(ledger, null, 2) + '\n');
  fs.renameSync(tmp, LEDGER);
};

if (args.includes('--mark-logged')) {
  const date = opt('--mark-logged');
  const entry = Number(opt('--entry'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !Number.isInteger(entry)) {
    console.error('Usage: --mark-logged YYYY-MM-DD --entry <flywheel time entry id>');
    process.exit(1);
  }
  const ledger = readLedger();
  ledger.days[date] = { ...ledger.days[date], logged: { entry, at: new Date().toISOString() } };
  writeLedger(ledger);
  console.log(`${date} marked logged (Flywheel entry ${entry}).`);
  process.exit(0);
}

if (args.includes('--pending')) {
  const pending = Object.entries(readLedger().days)
    .filter(([date, d]) => date < today && !d.logged && d.minutes > 0)
    .map(([date, d]) => ({ spent_on: date, ...d }));
  console.log(JSON.stringify({ project: FLYWHEEL_PROJECT, pending }, null, 2));
  process.exit(0);
}

const run = extra => {
  try {
    return JSON.parse(
      execFileSync(
        'npx',
        ['-y', AGENT_HOURS, '--json', '--source', 'claude', '--timezone', TIMEZONE, ...extra],
        { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 << 20 },
      ),
    );
  } catch (err) {
    // A workspace with no session logs yet (or a pruned range) is not an error here.
    if (/no sessions found/i.test(`${err.stdout}${err.stderr}`)) return { byDay: [], projectDir: '(no logs)' };
    throw err;
  }
};

const since = opt('--since');
const report = run(['--by-day', '--split', ...(since ? ['--since', since] : [])]);

const hoursFor = d => {
  if (basis !== 'strict') return BASES[basis](d);
  // byDay has no strict column; ask for the single day.
  return run(['--since', d.date, '--until', d.date]).strictTotalHours;
};

// The day's commit subjects (project timezone), type prefix dropped. Docs/test/chore only when that is
// all the day has.
const commitsOn = date => {
  let subjects;
  try {
    subjects = execFileSync(
      'git',
      ['log', '--all', '--no-merges', `--since=${date} 00:00`, `--until=${date} 23:59:59`, '--reverse', '--format=%s'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, TZ: TIMEZONE } },
    ).split('\n').filter(Boolean);
  } catch {
    return []; // not a git repo, or no commits yet
  }
  const parsed = subjects.map(s => {
    const m = s.match(/^(\w+(?:\+\w+)*)(?:\(([^)]*)\))?!?:\s*(.*)$/);
    return m ? { type: m[1], text: m[2] ? `${m[2]}: ${m[3]}` : m[3] } : { type: '', text: s };
  });
  const minor = c => /^(docs|test|chore|test\+docs)$/.test(c.type);
  const main = parsed.filter(c => !minor(c));
  return (main.length ? main : parsed).map(c => c.text);
};

const draftSummary = commits => {
  if (!commits.length) return 'Development session';
  let out = '';
  for (const [i, c] of commits.entries()) {
    const next = out ? `${out}; ${c}` : c;
    if (next.length > 160) return `${out}; +${commits.length - i} more`;
    out = next;
  }
  return out;
};

// The ledger keeps today too (snapshots run all day), so --snapshot implies --include-today.
const keepToday = args.includes('--include-today') || args.includes('--snapshot');
const entries = report.byDay
  .filter(d => keepToday || d.date < today)
  .map(d => {
    const hours = hoursFor(d);
    const commits = commitsOn(d.date);
    const tag =
      `[agent-hours ${d.date} · ${basis} ${hours.toFixed(2)}h: direct ${d.handsOnHours.toFixed(2)} / ` +
      `supervised ${d.supervisedHours.toFixed(2)} / AI ${d.aiAutonomousHours.toFixed(2)}]`;
    return {
      spent_on: d.date,
      minutes: Math.round(hours * 60),
      billable: true,
      project: FLYWHEEL_PROJECT.id,
      description: `${draftSummary(commits)} ${tag}`,
      tag,
      commits,
    };
  })
  .filter(e => e.minutes > 0);

if (args.includes('--snapshot')) {
  // Logged days are frozen. Otherwise keep the larger figure: once a session's log is pruned, a
  // later run sees less of that day than an earlier snapshot did.
  const ledger = readLedger();
  for (const { spent_on, ...e } of entries) {
    const old = ledger.days[spent_on];
    if (old?.logged) continue;
    ledger.days[spent_on] =
      old && old.minutes > e.minutes ? { ...old, commits: e.commits } : { ...e, snapshotAt: new Date().toISOString() };
  }
  ledger.snapshotAt = new Date().toISOString();
  writeLedger(ledger);
} else if (args.includes('--table')) {
  for (const e of entries) console.log(`${e.spent_on}  ${String(e.minutes).padStart(4)} min  ${e.description}`);
  console.log(`logs: ${report.projectDir}  basis: ${basis}  today (${today}) ${keepToday ? 'included' : 'skipped'}`);
} else {
  console.log(JSON.stringify({ basis, today, logs: report.projectDir, project: FLYWHEEL_PROJECT, entries }, null, 2));
}
