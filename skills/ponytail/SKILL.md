---
name: ponytail
description: Write less code - the smallest complete change (is it needed? does the codebase, the standard library or the platform already do it?). Use whenever you write or change code. Wraps DietrichGebert/ponytail (vendored, pinned, under upstream/), level full.
---

# Ponytail (DietrichGebert `ponytail`, vendored by the project kit)

## What to do

1. Read `upstream/ponytail/SKILL.md` and follow it at level **full** (its default). Use `lite` or `ultra`
   only when the owner asks. `upstream/` is a pinned, verbatim copy: never edit it (see
   `review-skills.lock.json` beside this skill's folder). Licence: MIT (`upstream/LICENSE`), by Dietrich Gebert.
2. The companion reports in `upstream/` (`ponytail-review`, `ponytail-audit`, `ponytail-debt`,
   `ponytail-gain`) are used only when someone asks for them by name.
3. Apply the adaptations below. They override the upstream text where they differ.

## Adaptations

- **The repo's own rules win.** Wherever the repo's CLAUDE.md (and the docs it points to) differs from
  ponytail, the repo wins: tests, type checks, reviews, permission checks, input validation, translations,
  notes. Ponytail decides how much code is written, never whether the work is tested, verified or reviewed.
- **Tests:** upstream asks for "one small test" for non-trivial logic only. Where the repo requires tests for
  new behaviour, write them.
- **Reviews:** `ponytail-review` is never a substitute for the `code-review` (or `differential-review`)
  skill. Use it only as an extra "what can be cut" pass when asked.
- **Scope:** "skip what nobody asked for" never drops anything the task or brief asks for. At `ultra`, push
  back in your reply; do not silently leave work out.
- **Not installed:** the plugin's lifecycle hooks, status band, cost ledger, webhook, auto-update, config
  files and `/ponytail` commands, and the `ponytail-help` card. "Levels" and "stop ponytail" are just words
  here; nothing persists between sessions.
- `ponytail-debt` writes a ledger file only when asked; keep it out of the repo unless the owner wants it.
