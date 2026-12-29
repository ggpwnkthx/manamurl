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
