---
name: systematic-debugging
description: Find the root cause before fixing - reproduce, gather evidence, one hypothesis at a time, failing test first. Use for any bug, test failure or fault whose cause is not already proven. Wraps obra/superpowers systematic-debugging (vendored, pinned, under upstream/).
---

# Systematic debugging (Superpowers `systematic-debugging`, vendored by the project kit)

## What to do

1. Read `upstream/SKILL.md` and follow its four phases. It routes to `upstream/root-cause-tracing.md`,
   `upstream/defense-in-depth.md` and `upstream/condition-based-waiting.md`. `upstream/` is a pinned,
   verbatim copy: never edit it (see `review-skills.lock.json` beside this skill's folder). Licence: MIT
   (`upstream/LICENSE`), by Jesse Vincent.
2. Apply the adaptations below. They override the upstream text where they differ.

## Adaptations

- **The repo's own rules win** wherever they differ: how and where tests run, heavy-work limits, deploys.
- **Other Superpowers skills are not installed.** For `superpowers:test-driven-development`, write the
  failing test with the repo's own test framework. For `superpowers:verification-before-completion`, use
  the `verification-before-completion` skill beside this one.
- **Not vendored:** `find-polluter.sh` and `condition-based-waiting-example.ts`. To find a polluting test,
  run test files one at a time yourself, within the repo's rules for running tests.
- **Instrumentation is temporary and safe:** never print a secret or token (print SET/UNSET as upstream
  does), and remove debug logging before you commit unless it is meant to stay.
- **"Bugs in production" means investigate, read-only.** Gathering evidence never means deploying,
  restarting, rolling back or writing to production data; use the logs and read-only tools the repo allows.
- **"Discuss with your human partner":** if you cannot ask (a dispatched job), stop at that point and report
  what you found, what you tried and the decision you need.
- **Defense in depth, in proportion:** add the checks the bug class justifies; prefer the repo's central
  validation and permission helpers over copies at every layer.
