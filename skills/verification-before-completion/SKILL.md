---
name: verification-before-completion
description: Evidence before claims - run the check that proves it and read the output before saying work is done, fixed or passing, before a commit, PR or report. Use before every completion claim. Wraps obra/superpowers verification-before-completion (vendored, pinned, under upstream/).
---

# Verification before completion (Superpowers `verification-before-completion`, vendored by the project kit)

## What to do

1. Read `upstream/SKILL.md` and apply its gate before any claim that work is done, fixed or passing.
   `upstream/` is a pinned, verbatim copy: never edit it (see `review-skills.lock.json` beside this
   skill's folder). Licence: MIT (`upstream/LICENSE`), by Jesse Vincent.
2. Apply the adaptations below. They override the upstream text where they differ.

## Adaptations

- **The repo's own rules win** wherever they differ, above all on what to run and where.
- **"Run the FULL command" means the check that fits the change and the repo's rules** (for example the
  affected tests and the type check), not a full suite the repo says to leave to CI. Then claim exactly what
  you ran: "the affected tests pass", never "all tests pass".
- **Reports still list what passed, what failed and what was not verified.** This skill adds evidence; it
  never shortens that list.
- **Verifying never means deploying, publishing, restarting or rolling back** anything.
- **Red-green check of a regression test:** undo the fix by editing the file and restore it the same way.
  Never `git stash`, `git checkout` or `git reset` in a shared checkout to do it.
