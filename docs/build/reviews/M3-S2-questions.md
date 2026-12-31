# M3-S2 questions

## M3-S2 question 1 The placeholder `function-not-available` message of `status` is not given

- Task: M3-S2-T01
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T01 step 7
- Quote: "Its `run` gives `commandFailure(\"function-not-available\", ...)` until M3-S2-T02."
- Problem: `commandFailure` takes `what` and `cause` as required text, but the card gives neither for the temporary `status` command. The implementer must invent user-visible text that no specification or source gives.
- Options: (a) give the exact `what` and `cause` for this temporary result (b) state that the temporary result may use a fixed pair of texts chosen by the implementer
- Proposal: a, because the result is printed to a person and every other failure in the sprint has fixed text.
- Evidence: none
- Status: open
