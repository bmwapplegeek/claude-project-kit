// The opt-in time-tracking layer. Run: node --test test/*.test.mjs
// Every repo is a throwaway under the OS temp dir; a stub `npx` stands in for the hours tool, so nothing here
// touches the network, the real session logs or any CRM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT, RUN_SH, makeRepo, runHook, tmp } from './helpers.mjs';
import { install, mergeSettings, plannedFiles, registry } from '../install.mjs';

const quiet = { log: () => {}, download: false };
const run = (target, o = {}) => install({ target, preset: null, with: null, dryRun: false, force: false, ...quiet, ...o });
const read = (dir, rel) => readFileSync(join(dir, rel), 'utf8');
const LAYER = 'time-tracking';
const REPO_RUN = (r) => join(r, '.claude/kit/lib/hooks/run.sh');
const SCRIPT = (r) => join(r, '.claude/kit/lib/time-tracking/agent-hours.mjs');

test('off by default: no preset names the layer, and a preset install carries none of its pieces', () => {
  const reg = registry();
  assert.equal(reg.layers[LAYER].optIn, true);
  for (const [name, list] of Object.entries(reg.presets)) assert.ok(!list.includes(LAYER), `preset ${name}`);
  for (const [name, def] of Object.entries(reg.layers)) {
    if (def.optIn) for (const [p, list] of Object.entries(reg.presets)) assert.ok(!list.includes(name), `${name} in ${p}`);
  }
  for (const preset of ['basic', 'phoenix']) {
    const r = makeRepo();
    const rep = run(r, { preset });
    assert.ok(!rep.layers.includes(LAYER));
    assert.ok(!existsSync(join(r, '.claude/kit/lib/time-tracking')));
    assert.ok(!existsSync(join(r, '.claude/agent-hours.example.json')));
    const s = JSON.parse(read(r, '.claude/settings.json'));
    assert.deepEqual(Object.keys(s.hooks).sort(), ['PreToolUse', 'SessionStart']);
    assert.equal(s.hooks.SessionStart.length, 2);
    assert.doesNotMatch(read(r, '.gitignore'), /\.billing/);
    assert.doesNotMatch(read(r, 'CLAUDE.md'), /Billable dev time/);
  }
  assert.deepEqual(mergeSettings({}, false, ['core', 'jobs', 'phoenix']), mergeSettings({}), 'layers without hooks add none');
});

test('an update of a repo that has no time-tracking installs nothing of it', () => {
  const r = makeRepo();
  run(r, { preset: 'phoenix' });
  const rep = run(r);
  assert.deepEqual(rep.layers, ['core', 'jobs', 'phoenix']);
  for (const k of ['added', 'updated', 'removed', 'merged', 'kept']) assert.deepEqual(rep[k], [], k);
});

test('installs when asked: files, three hooks, rules, .billing ignored, example only; removed by leaving it out', () => {
  const r = makeRepo();
  const rep = run(r, { with: ['core', 'jobs', LAYER] });
  assert.deepEqual(rep.layers, ['core', 'jobs', LAYER]);
  for (const f of ['.claude/kit/lib/time-tracking/agent-hours.mjs', '.claude/kit/lib/time-tracking/agent-hours.sh', '.claude/agent-hours.example.json']) {
    assert.ok(existsSync(join(r, f)), f);
  }
  assert.ok(statSync(join(r, '.claude/kit/lib/time-tracking/agent-hours.sh')).mode & 0o100, 'hook script is executable');
  assert.ok(!existsSync(join(r, '.claude/agent-hours.json')), 'the repo supplies its own settings; the installer never writes them');
  const s = JSON.parse(read(r, '.claude/settings.json'));
  assert.equal(s.hooks.SessionStart.length, 3);
  assert.match(s.hooks.SessionStart[2].hooks[0].command, /run\.sh" time-start$/);
  assert.equal(s.hooks.SessionStart[2].hooks[0].timeout, 120);
  assert.match(s.hooks.Stop[0].hooks[0].command, /run\.sh" time-snapshot$/);
  assert.match(s.hooks.SessionEnd[0].hooks[0].command, /run\.sh" time-snapshot-force$/);
  assert.match(read(r, '.gitignore'), /\.claude\/kit\/bin\/\n\.billing\/\n/);
  assert.match(read(r, 'CLAUDE.md'), /Billable dev time \(opt-in layer `time-tracking`\)/);
  assert.match(read(r, 'CLAUDE.md'), /--mark-logged DATE --entry ID/);

  // an update with no --with keeps it, byte for byte
  const again = run(r);
  assert.deepEqual(again.layers, ['core', 'jobs', LAYER]);
  for (const k of ['added', 'updated', 'removed', 'merged', 'kept']) assert.deepEqual(again[k], [], k);

  // the repo's own settings and ledger survive taking the layer out
  writeFileSync(join(r, '.claude/agent-hours.json'), '{"keep":"me"}\n');
  const out = run(r, { with: ['core', 'jobs'] });
  assert.ok(out.removed.includes('.claude/kit/lib/time-tracking/agent-hours.mjs'));
  assert.ok(!existsSync(join(r, '.claude/kit/lib/time-tracking')));
  assert.equal(read(r, '.claude/agent-hours.json'), '{"keep":"me"}\n');
  const s2 = JSON.parse(read(r, '.claude/settings.json'));
  assert.deepEqual(Object.keys(s2.hooks).sort(), ['PreToolUse', 'SessionStart']);
  assert.doesNotMatch(read(r, 'CLAUDE.md'), /Billable dev time/);
});

test('no installed path of the layer carries a scanner keyword', () => {
  const KEYWORD = /access|auth|credential|creds|key|passw(or)?d|secret|token/i;
  const paths = [...plannedFiles(['core', LAYER]).keys()].filter((p) => /time-tracking|agent-hours/.test(p));
  assert.ok(paths.length >= 3);
  assert.deepEqual(paths.filter((p) => KEYWORD.test(p)), []);
});

test('the example settings are placeholders: no real project, no address, no secret', () => {
  const text = readFileSync(join(KIT, 'templates/time-tracking/agent-hours.example.json'), 'utf8');
  const j = JSON.parse(text);
  assert.equal(j.flywheelProject.id, 0);
  assert.deepEqual(Object.keys(j).sort(), ['basis', 'flywheelProject', 'timezone']);
  assert.doesNotMatch(text, /@|https?:|password|secret|token/i);
});

// ---- the hook: a no-op without settings, and it never fails a session ------------------------------------

/** A repo with the layer installed, and a PATH whose `npx` is a stub that finds no session logs. */
function withLayer({ npx = 'echo "no sessions found" >&2; exit 1' } = {}) {
  const r = makeRepo();
  run(r, { with: ['core', LAYER] });
  const bin = tmp('kit-stub-bin-');
  writeFileSync(join(bin, 'npx'), `#!/bin/sh\n${npx}\n`);
  chmodSync(join(bin, 'npx'), 0o755);
  return { r, env: { PATH: `${bin}:${process.env.PATH}` } };
}
const hook = (r, event, env) => runHook(REPO_RUN(r), event, '{}', { projectDir: r, env });
/** The hours script itself, the way the hook calls it. */
const script = (r, env, ...args) => spawnSync('node', [SCRIPT(r), ...args], {
  cwd: r, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: r, ...env },
});
const config = (r, text) => writeFileSync(join(r, '.claude/agent-hours.json'), text);
const GOOD = '{"flywheelProject":{"id":7,"name":"Example project"},"timezone":"UTC","basis":"attention"}';
const ledger = (r, days) => {
  mkdirSync(join(r, '.billing'), { recursive: true });
  writeFileSync(join(r, '.billing/agent-hours.json'), JSON.stringify({ project: { id: 7, name: 'Example project' }, basis: 'attention', days }));
};
const DONE = { minutes: 90, tag: '[agent-hours 2020-01-02 · attention 1.50h: direct 1.00 / supervised 0.50 / AI 0.00]', commits: ['first change', 'second change'], billable: true };

test('hook without .claude/agent-hours.json: exit 0, no output, nothing created', () => {
  const { r, env } = withLayer();
  for (const ev of ['time-start', 'time-snapshot', 'time-snapshot-force']) {
    const res = hook(r, ev, env);
    assert.equal(res.status, 0, ev);
    assert.equal(res.stdout, '', ev);
  }
  assert.ok(!existsSync(join(r, '.billing')), 'no ledger folder without settings');
});

test('hook in the plugin install (no repo copy of the kit) does nothing, even with settings', () => {
  const r = makeRepo();
  mkdirSync(join(r, '.claude'));
  config(r, GOOD);
  for (const ev of ['time-start', 'time-snapshot']) {
    const res = runHook(RUN_SH, ev, '{}', { projectDir: r });
    assert.equal(res.status, 0);
    assert.equal(res.stdout, '');
  }
  assert.ok(!existsSync(join(r, '.billing')));
});

test('session start hands over finished unlogged days only, and tells the agent how to log them', () => {
  const { r, env } = withLayer();
  config(r, GOOD);
  ledger(r, {
    '2020-01-01': { ...DONE, minutes: 30, logged: { entry: 5, at: '2020-01-02T00:00:00Z' } },
    '2020-01-02': DONE,
    '2999-12-31': { ...DONE, minutes: 45 }, // not over yet: never offered
  });
  const res = hook(r, 'time-start', env);
  assert.equal(res.status, 0, res.stderr);
  const ctx = JSON.parse(res.stdout).hookSpecificOutput;
  assert.equal(ctx.hookEventName, 'SessionStart');
  assert.match(ctx.additionalContext, /1 finished day\(s\)/);
  assert.match(ctx.additionalContext, /project 7 \("Example project"\)/);
  assert.match(ctx.additionalContext, /2020-01-02: 90 min \| tag: \[agent-hours 2020-01-02/);
  assert.match(ctx.additionalContext, /first change ; second change/);
  assert.doesNotMatch(ctx.additionalContext, /2020-01-01:|2999-12-31:/);
  assert.match(ctx.additionalContext, /\.claude\/kit\/lib\/time-tracking\/agent-hours\.mjs --mark-logged DATE/);
});

test('--mark-logged freezes a day: it is never offered again, and a later snapshot cannot change it', () => {
  const { r, env } = withLayer();
  config(r, GOOD);
  ledger(r, { '2020-01-02': DONE });
  const mark = (extra) => script(r, env, ...extra);
  const m = mark(['--mark-logged', '2020-01-02', '--entry', '99']);
  assert.equal(m.status, 0, m.stderr);
  assert.equal(JSON.parse(read(r, '.billing/agent-hours.json')).days['2020-01-02'].logged.entry, 99);
  assert.equal(hook(r, 'time-start', env).stdout, '', 'nothing pending any more');
  assert.equal(mark(['--snapshot']).status, 0);
  const d = JSON.parse(read(r, '.billing/agent-hours.json')).days['2020-01-02'];
  assert.equal(d.minutes, 90);
  assert.equal(d.logged.entry, 99);
});

test('never fails a session: broken settings, the unedited example, a failing hours tool, no node', () => {
  const { r, env } = withLayer();
  config(r, '{not json');
  for (const ev of ['time-start', 'time-snapshot-force']) {
    const res = hook(r, ev, env);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, '');
  }
  writeFileSync(join(r, '.claude/agent-hours.json'), read(r, '.claude/agent-hours.example.json'));
  assert.equal(hook(r, 'time-start', env).status, 0, 'the example (id 0) is refused quietly');
  assert.equal(hook(r, 'time-start', env).stdout, '');
  const direct = script(r, env, '--pending');
  assert.equal(direct.status, 1);
  assert.match(direct.stderr, /placeholder/);

  // a tool that crashes for another reason: the pending days already in the ledger are still handed over
  const bad = withLayer({ npx: 'echo "boom" >&2; exit 3' });
  config(bad.r, GOOD);
  ledger(bad.r, { '2020-01-02': DONE });
  const res = hook(bad.r, 'time-start', bad.env);
  assert.equal(res.status, 0);
  assert.match(JSON.parse(res.stdout).hookSpecificOutput.additionalContext, /2020-01-02/);
  assert.match(read(bad.r, '.billing/hook-errors.log'), /boom/);

  // no node on PATH at all: run.sh steps aside
  const nonode = runHook(REPO_RUN(r), 'time-start', '{}', { projectDir: r, env: { PATH: '/nonexistent' } });
  assert.equal(nonode.status, 0);
});

test('a snapshot with no session logs leaves the ledger readable and logs nothing', () => {
  const { r, env } = withLayer();
  config(r, GOOD);
  const res = script(r, env, '--snapshot');
  assert.equal(res.status, 0, res.stderr);
  const l = JSON.parse(read(r, '.billing/agent-hours.json'));
  assert.deepEqual(l.days, {});
  assert.equal(hook(r, 'time-start', env).stdout, '');
});
