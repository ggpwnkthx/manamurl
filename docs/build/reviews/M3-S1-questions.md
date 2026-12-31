## M3-S1 question 1 The message texts of the server contact failures are not given

- Task: M3-S1-T02
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T02 steps 2 and 7
- Quote: "Each other read error gives `failure(\"not_readable\", ...)`. A text that is not JSON, an absent field, and a token that `parseSecret` refuses give `failure(\"not_correct\", ...)`." / "If the write fails, stop the server and return `failure(\"file-not-writable\", ...)`."
- Problem: The specification tables 9 and 27 do not give the message texts of these three failures, and no existing source file reads or writes the server contact file. `plan.py check --warnings` reports a failure-text warning for both steps.
- Options: (a) `not_readable` keeps the message of `readPrivateFile` (the disk error text), `not_correct` is `failure("not_correct", "The server contact file is not correct.")`, and `file-not-writable` keeps the message of `writeServerContact` (the disk error text); (b) another exact set of texts
- Proposal: (a), because `src/controller/data-model/private-file.ts` already returns the disk error text for the two file errors and one fixed sentence for invalid contents keeps the token out of every message.
- Evidence: `src/controller/data-model/private-file.ts` `readPrivateFile` and `writePrivateFile`; `plan.py check docs/build/m3-agent/sprint-01.md --warnings` lines for M3-S1-T02 steps 2 and 7.
- Status: open
