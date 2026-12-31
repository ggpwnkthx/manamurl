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

## M3-S1 question 2 The exact next-step sentences of NEXT_STEP are not given

- Task: M3-S1-T04
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T04 step 1; src/shared/api/errors.ts `NEXT_STEP`
- Quote: "export `ApiError`, `apiErrorSchema` with the fields of table 27, and `NEXT_STEP` with one sentence for each `ErrorCode`, for example `Correct the value and try again.` for `parameter-not-valid`."
- Problem: The specification gives table 28's condition for each code but no next-step sentence, and only one example is in the card. The `NEXT_STEP` value is shown in every error answer under DGN-24.
- Options: (a) add one exact sentence for every code of `ERROR_CODES` to step 1 of the card; (b) keep one fixed sentence for all codes; the tests of API-12 DGN-16 check only that the keys equal `ERROR_CODES` and that no sentence is empty
- Proposal: (a), because DGN-16 requires a next step that gives the person one action, and table 28 gives the condition of each code but not the action.
- Evidence: `src/shared/errors/error-codes.ts` and table 28 of `docs/specs/interfaces/server-interface.md`; the test `API-12 DGN-16` asserts only the keys and non-empty values.
- Status: open

## M3-S1 question 3 The Host form of an IPv6 address in windowAddresses is not given

- Task: M3-S1-T05
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T05 step 1 and step 2; M3-S1-T01 step 2
- Quote: "The result is `127.0.0.1:<port>`, `localhost:<port>` and `<address>:<port>` without a double entry." / "the header `Host` in small letters must be in the list."
- Problem: For the permitted loopback address `::1`, `<address>:<port>` gives `::1:4310`, but an HTTP `Host` header and T01's URL use `[::1]:4310`. The card does not state whether `windowAddresses` adds the square brackets for IPv6.
- Options: (a) `windowAddresses` writes `[<address>]:<port>` when the address contains `:`, as T01's `url` does; (b) keep `<address>:<port>` and refuse all IPv6 Host headers
- Proposal: (a), because T01 permits `::1` and gives its URL with square brackets, and a browser sends the bracketed form in the `Host` and `Origin` headers.
- Evidence: `docs/build/m3-agent/sprint-01.md` M3-S1-T01 step 2: "`url` is `http://<address>:<port>`, with square brackets around an IPv6 address."
- Status: open
