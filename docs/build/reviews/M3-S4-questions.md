# M3-S4 preparation questions

## M3-S4 question 1 The cause texts and field checks of a not-readable record line are not given

- Task: M3-S4-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T01 steps 1 and 4
- Quote: "A line that is not JSON, or has a different `type`, gives `not-readable`." / "A line of more than 1048576 bytes gives `not-readable`, and the reader continues at the next line."
- Problem: A `not-readable` signal carries a `cause` that a person sees, and neither the card nor the specification gives that text for a record line that is not JSON, has another type, has an absent or wrong `at`, or is longer than the limit. The card also does not say that a wrong or absent `at` is not-readable.
- Options: (a) use the form of M3-S3-T07 with the word record: `The record is not JSON.` for a line that is not JSON, `The record <type> is not known.` for a different type, `The record is not complete.` for an absent or wrong `at`, and `The record line is longer than 1048576 bytes.` for the limit, counting a line over the limit as not-readable and continuing at the next line (b) another set of exact causes and field checks
- Proposal: (a), because M3-S3-T07 already gives `The event is not JSON.`, `The event <word> is not known.` and `The event <word> is not complete.` for the same adapter, and the record line is the second form of that data.
- Evidence: M3-S3-T07 step 3 in docs/build/m3-agent/sprint-03.md gives the event causes; `SignalData` has `{ type: "not-readable"; cause: string }` and `docs/specs/agents/agent-status.md` AST-35 gives no cause text.
- Status: open

## M3-S4 question 2 The age and the kept fields of a state made unknown by a weak source are not given

- Task: M3-S4-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T02 step 4 and M3-S4-T03 steps 1 to 3
- Quote: "For `prompt-shown` in a state other than `waiting`, `exited` and `unknown`, it gives `unknown` with the source `screen` and the cause `The terminal shows a question that the harness did not report.` It does not change `event`, `record`, `prompts` and `background`." / "`applyWeak` gives `unknown` with the source `activity` and the cause `The terminal shows output although the turn ended.`"
- Problem: Neither step says what `since` becomes when a weak source turns the state into `unknown`, nor whether `message` and `activeSince` remain; `status()` computes `ageMs` from `since`, so a card that chooses another value changes the age that a client sees. T02 keeps `event`, `record`, `prompts` and `background` for `prompt-shown` but gives no rule for `since` or `message`.
- Options: (a) set `since` to the `at` of the weak signal that makes the state `unknown`, replace `cause` with its cause, remove `message`, and keep `event`, `record`, `prompts`, `background`, `activeSince` and `lastOutput` (b) keep the old `since` and every field other than `state`, `source` and `cause`
- Proposal: (a), because section 4.6 says the age is the time after the last signal that agrees with the state, and a weak signal that gives `unknown` is the last signal that agrees with `unknown`, while the structured signal fields must remain for `settle` to give the state from the newest one (AST-15).
- Evidence: `docs/specs/agents/agent-status.md` section 4.6 and AST-2; M3-S4-T03 step 3 needs `lastOutput`, `event`, `record`, `prompts` and `background` after the state became `unknown`.
- Status: open
