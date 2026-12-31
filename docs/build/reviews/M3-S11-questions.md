# M3-S11 preparation questions

## M3-S11 question 1 Exact failure and unknown texts of fetchFromWorkspace are not given

- Task: M3-S11-T02b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T02b step 4
- Quote: "An absent reference gives `failure(\"no_ref\", ...)`, a refused object `failure(\"bad_object\", ...)`, each other error of git `failure(\"git_failed\", ...)`. A broken connection, and a failure of `deps.hostOf`, give `unknown(\"connection_lost\", ...)`."
- Problem: The card gives the four reasons but no message text for any of them, and `failure` and `unknown` require a message. The specification SNP-25 and git-flow give no text for these four cases.
- Options: (a) `no_ref`: "The workspace has no such reference."; `bad_object`: "The workspace sent an object that the mirror refused."; `git_failed`: "The commits of the workspace could not be copied."; `unknown("connection_lost")`: `CAUSE_TEXT.connection_lost` of `src/shared/outcome.ts` (b) another fixed set of texts, with the stderr in `externalText`.
- Proposal: a, because the sentences say what was copied and why, and `CAUSE_TEXT.connection_lost` is already the text that `src/controller/git-flow/run-git.ts` uses for a lost connection.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 4 of M3-S11-T02b for `bad_object`, `git_failed` and `no_ref`; `CAUSE_TEXT.connection_lost` is "No connection to the host" in `src/shared/outcome.ts`.
