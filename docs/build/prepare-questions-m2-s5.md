## M2-S5-T01: The message texts of the frame failures are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T01 steps 2, 4 and 5; table Tests
- Quote: "A length above the limit gives `too_large`." / "Below 5 or above the limit gives `bad_length`. A kind above 5 gives `bad_kind`." / "If not, give `bad_json`."
- Problem: Each failure result of `encodeFrame` and `FrameReader` has a reason but the card gives no message text for it. Fact 9 requires the exact message text in the card, and no specification or source file decides these four messages.
- Options: (a) `failure("too_large", "the frame is larger than 32 MiB")`, `failure("bad_length", "the frame length is not valid")`, `failure("bad_kind", "the frame kind is not valid")` and `failure("bad_json", "the frame message is not valid JSON")` (b) another exact set of four texts from the source owner
- Proposal: a, because each text names the frame fault and the limit from TRN-38 and TRN-39.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-05.md --warnings` does not flag these because the steps do not write `failure("reason", ...)`, but `src/shared/outcome.ts` requires a message on every failure.

## M2-S5-T02: The message text of bad_message is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T02 step 1; table Tests `TRN-59: each message has the fields of table 3`
- Quote: "A field of the form that is absent gives `bad_message`."
- Problem: `parseMessage` returns `Outcome<LinkMessage, "bad_message">` and a failure needs a message text. The card gives the reason but not the exact message, and no requirement or source file decides it.
- Options: (a) one text for each refused form: `failure("bad_message", "the link message does not have the form of table 3")` (b) another exact text from the source owner
- Proposal: a, because the one text covers every absent or wrong field of the four forms and names table 3 of Transport.
- Evidence: `src/shared/outcome.ts` requires `message` on each failure; no link message source exists before M2-S5-T02.

## M2-S5-T03: The message texts of LinkSession results are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T03 steps 1, 2 and 3
- Quote: "`encodeFrame` with `too_large` gives this failure" / "At the limit, give `unknown(\"timeout\", ...)`. `close()` gives `unknown(\"connection_lost\", ...)`" / "give `unknown(\"bad_answer\", ...)`"
- Problem: The card gives the failure reasons and unknown causes but no exact message texts for `too_large`, `timeout`, `connection_lost` and `bad_answer`. Fact 9 requires the exact message text in the card, and no specification or source file decides them for the link session.
- Options: (a) `failure("too_large", "the frame is larger than 32 MiB")`, `unknown("timeout", "the request has no answer before its time limit")`, `unknown("connection_lost", "the link is closed before the answer")` and `unknown("bad_answer", "the answer does not have the fields of its operation")` (b) another exact set of texts from the source owner
- Proposal: a, because each text names the condition and distinguishes no answer from a wrong answer; the `too_large` text agrees with M2-S5-T01.
- Evidence: `src/shared/outcome.ts` has `CAUSE_TEXT` for engine commands, but no link-session text; the card writes `...` in each of the three steps.

## M2-S5-T05: The message texts of cannot_listen and connection_lost are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T05 steps 1, 5 and 7
- Quote: "A listener that fails gives `cannot_listen`." / "`requestController` sends through it, and gives `unknown(\"connection_lost\", ...)` if there is none." / "`cannot_listen` prints the message to standard error and gives 1."
- Problem: The failure of `startSupervisor` and the unknown result of `requestController` need exact message texts. The card gives neither; no requirement or source file decides them.
- Options: (a) `failure("cannot_listen", "the supervisor cannot listen on its socket")` and `unknown("connection_lost", "the controller is not connected")` (b) another exact pair from the source owner
- Proposal: a, because each text names the side and the condition; the `cannot_listen` text is also the text that `runSupervisorProgram` writes to standard error in step 7.
- Evidence: `src/shared/outcome.ts` requires a message on each failure and unknown; the card writes `...` only for `connection_lost` and omits the message of `cannot_listen`.
