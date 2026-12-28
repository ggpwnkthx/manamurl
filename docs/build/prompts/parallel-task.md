---
description: Do one named task card of the build plan in a session that an orchestrator started, then stop
argument-hint: "<task-id>"
---
Do exactly one task of the build plan: `$1`. An orchestrator started this session on a branch of its own. Other sessions do other cards of the same sprint at the same time.

1. Run `git status --short`. If it lists changes that are not yours, stop and report them.
2. Read `AGENTS.md` at the root (`docs/build/AGENTS.md` if the root has none yet), with its section "When an orchestrator gave you the task".
3. Do the working loop of AGENTS.md for `$1`, from step 1 to step 11. Do not run `plan.py next`.

Rules for this session:

- The card is the complete order. Do not do more than the card. Change only the files of its line `Files` and those that AGENTS.md permits.
- Run `python3 docs/build/tools/plan.py verify $1` after the card is shown. For each name of the line `Uses`, the file in the source is the reference.
- Write the tests of the card first, with the names that the card gives.
- If something is unclear or two texts disagree, do not guess, and do not write `questions.md`. Commit what you have with the message `$1: work in progress`, do not run `plan.py done`, and end with the lines of a question entry: Kind, Where, Quote, Problem, Options, Proposal, Evidence.
- If the task is complete, end with three lines: the task identifier, the last line of the last Acceptance command, and the commit hash.

Stop after this one task. Do not start a different one.
