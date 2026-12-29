# Questions from the preparation of M2-S2

## M2-S2-T01: the exact message for bad_report is not given

- Task: M2-S2-T01
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T01 step 2
- Quote: "An absent `HostConfig` or `Config` gives `failure(\"bad_report\", ...)`."
- Problem: The card gives the reason `bad_report` but leaves the message text open; the failure also covers every other schema failure of `parseReport`.
- Options: (a) every schema failure gives `failure("bad_report", "the engine report is not readable")` (b) separate exact sentences name the absent object or invalid field
- Proposal: a, because the reason already identifies the fault for code and one sentence covers all schema failures.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-02.md --warnings` prints WARNING [failure-text] at M2-S2-T01 step 2

## M2-S2-T06: the exact messages for bad_status are not given

- Task: M2-S2-T06
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T06 step 1
- Quote: "An absent line and a line that is there two times give `failure(\"bad_status\", ...)`."
- Problem: The card gives the reason `bad_status` but not the message for an absent line or for a line that is there two times.
- Options: (a) use `failure("bad_status", "the kernel status has no <field> line")` for an absent line and `failure("bad_status", "the kernel status has more than one <field> line")` for a repeated line, with `<field>` one of `CapEff`, `CapBnd`, `NoNewPrivs` and `Seccomp` (b) use one message for both cases
- Proposal: a, because the field and the fault are then visible to a person without opening the status text.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-02.md --warnings` prints WARNING [failure-text] at M2-S2-T06 step 1

## M2-S2-T06: the message and external text of no_answer are not given

- Task: M2-S2-T06
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T06 step 2
- Quote: "An exit code that is not 0 gives `unknown(\"no_answer\", <stderr>)`."
- Problem: `unknown` needs a Manamurl message and may carry the program text as `externalText`; the step puts the program's stderr in the message and names neither the exact message nor the external text.
- Options: (a) use `unknown("no_answer", "the kernel status could not be read", stderr)` (b) use `unknown("no_answer", `the kernel status could not be read: ${stderr}`)`
- Proposal: a, because the program's stderr is outside text and belongs in `externalText`.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-02.md --warnings` prints WARNING [failure-text] at M2-S2-T06 step 2

## M2-S2-T07: the message of audit_failed for an empty list or a list without a workspace target is not given

- Task: M2-S2-T07
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T07 step 5
- Quote: "`passed` is `true` only if the list of targets has the role `workspace`, each container has a check, and each check is `ok`. Else give `failure(\"audit_failed\", \"<container>: <check>\")` with one `<container>: <check>` for each check that is not `ok`, joined with `, `."
- Problem: An empty list, a list without a target of the role `workspace` or a container without a check can fail `passed` while there is no non-ok check from which the message template can be built.
- Options: (a) use `failure("audit_failed", "the list of containers has no main container")` for an empty list or no workspace target and `failure("audit_failed", "<container>: no checks")` for a container without a check (b) use another exact sentence
- Proposal: a, because that sentence already decides the same case in `checkpoint` of `startup-sequence.ts`.
- Evidence: source `src/controller/containers/startup-sequence.ts` line 21; the card test requires an empty list to give `audit_failed`

## M2-S2-T08: auditRecorder on a closed store cannot give a result without a change of store.ts

- Task: M2-S2-T08
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T08 line Files and test ISO-36
- Quote: "On a closed store, `auditRecorder` does not give `success`."
- Problem: `Store.transact` with a write after `store.close()` never answers, because `store.ts` keeps no closed mark and sends the write to the terminated worker; the line Files does not permit changing `src/controller/store/store.ts`.
- Options: (a) permit the card to change `src/controller/store/store.ts` so that `transact` gives `failure("not_writable", ...)` after `close()` (b) remove this assertion from the test
- Proposal: a, because a closed store should refuse a write and other callers get the same protection.
- Evidence: a probe calling `openStore`, `close()`, then `transact` with one `put` on the same store did not answer after 1000 ms; `transactInternal` and `runTransact` have no closed check
