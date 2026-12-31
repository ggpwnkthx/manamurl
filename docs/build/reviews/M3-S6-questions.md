# M3-S6 preparation questions

## M3-S6 question 1 The message text of no_integrity in the registry query is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 3
- Quote: "If `versions[<v>].dist.integrity` is absent or does not match `^sha512-[A-Za-z0-9+/]+={0,2}$`, give `failure("no_integrity", ...)` (TST-64)."
- Problem: The card gives the reason `no_integrity` but no message text. TST-64 and `docs/specs/agents/harnesses.md` decide only that such a version must not be used, and no source file has this function yet.
- Options: (a) `failure("no_integrity", "The package registry gave no integrity value for <package name> <version>.")` (b) `failure("no_integrity", "The package registry gave no integrity value.")`
- Proposal: a, because the message names the package and version that the registry refused, as the bad_version message names the fault.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 3 gives a failure without the text of its message: no_integrity
- Status: open

## M3-S6 question 2 The message text of refused for a 4xx status is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 4
- Quote: "A status of 400 to 499 gives `failure("refused", ...)`."
- Problem: The card gives the reason `refused` but no message text for an answer of the registry with a 4xx status. No requirement or source file decides the text.
- Options: (a) `failure("refused", "The package registry refused the request for <package name>.")` (b) `failure("refused", "The package registry answered with status <status>.")`
- Proposal: a, because it names the operation and the package, and the status is not needed to tell a person what failed.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 4 gives a failure without the text of its message: refused
- Status: open

## M3-S6 question 3 The message text of refused for an absent exact version is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 5
- Quote: "A version that `versions` does not have gives `failure("refused", ...)`."
- Problem: The card gives the reason `refused` but no message text when an exact requested version is absent from the registry answer. No requirement or source file decides the text.
- Options: (a) `failure("refused", "The package registry has no version <version> of <package name>.")` (b) `failure("refused", "The package registry gave no such version.")`
- Proposal: a, because the message names the package and the exact version that the registry does not have.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 5 gives a failure without the text of its message: refused
- Status: open

## M3-S6 question 4 The unknown message texts of the registry query are not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 4
- Quote: "No answer at the limit gives `unknown("timeout", ...)`. A closed connection gives `unknown("connection_lost", ...)`. A status of 500 or more, or a body that the schema refuses, gives `unknown("bad_answer", ...)`."
- Problem: The card gives the three unknown causes but no message text for any of them. `CAUSE_TEXT` of `src/shared/outcome.ts` exists, but no requirement or source file says that this function uses it.
- Options: (a) `unknown("timeout", "The package registry did not answer.")`, `unknown("connection_lost", "The package registry closed the connection.")` and `unknown("bad_answer", "The package registry gave an answer that is not readable.")` (b) `CAUSE_TEXT.timeout`, `CAUSE_TEXT.connection_lost` and `CAUSE_TEXT.bad_answer` of `src/shared/outcome.ts`
- Proposal: a, because each text names the package registry as the service that did not answer, unlike the generic labels of `CAUSE_TEXT`.
- Evidence: none
- Status: open
