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

## M2-S5-T05b: Done when asks for no sleep infinity in src, but earlier tests contain it and Files does not name them

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T05b line Files and Done when; src/controller/containers/container-spec.test.ts; src/controller/containers/create-container.test.ts
- Quote: "`grep -rn \"sleep.*infinity\" src` prints nothing."
- Problem: After step 3 changes `SUPERVISOR_COMMAND`, `src/controller/containers/container-spec.test.ts` has seven literal `command: ["tini", "--", "sleep", "infinity"]` values and `src/controller/containers/create-container.test.ts` has `command: ["sleep", "infinity"]`. The command in Done when still matches both files, and the line Files of T05b does not name either test file, so the card cannot make Done when true.
- Options: (a) add `src/controller/containers/container-spec.test.ts` and `src/controller/containers/create-container.test.ts` to Files and replace their literal test command with a neutral command such as `["sleep", "1"]` (the tests do not assert the command) (b) narrow the Done when command to the production file `src/controller/containers/main-container.ts` and `src/testing/workspace-target.ts`
- Proposal: a, because the card replaces the main container command and the Done when condition is about the production source; the two tests only use a command string as test data and their assertions stay.
- Evidence: `grep -rn 'sleep.*infinity' src` lists container-spec.test.ts lines 20, 51, 77, 105, 151, 260, 278; create-container.test.ts line 13; main-container.ts lines 17-18.

## M2-S5-T05b: Acceptance omits the isolation end-to-end test whose Done when requires it

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T05b line Acceptance and Done when; tests/e2e/isolation.test.ts
- Quote: "`bun test tests/e2e/isolation.test.ts` passes with the new command."
- Problem: Fact 27 says each end-to-end file whose assertions depend on the program inside the image must be in the card's Acceptance. T05b changes the main container command from `sleep infinity` to the supervisor program, and `tests/e2e/isolation.test.ts` runs its checks in that main container; its Done when names the file but its Acceptance does not run it. Acceptance cannot be changed in preparation.
- Options: (a) add `bun test tests/e2e/isolation.test.ts` to Acceptance with expected `2 pass`, `0 fail` on `podman@local` (b) state that the file is checked by Done when only
- Proposal: a, because fact 27 asks for the e2e file whose assertions depend on the changed program in Acceptance, and the file is already named in Done when.
- Evidence: T05b Acceptance runs only `guest-socket.test.ts`, `tests/e2e/supervisor.test.ts`, `tests/e2e/containers.test.ts` and `bun run check`; `tests/e2e/isolation.test.ts` has 2 tests and creates the main container through `makeTestWorkspace`.

## M2-S5-T05b: The message text of cannot_listen is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T05b step 2
- Quote: "If one of the two listeners fails, stop the other and give `cannot_listen`."
- Problem: The new guest listener failure path in `startSupervisor` and `startGuestSocket` returns `Outcome<..., "cannot_listen">` with a message. The card gives no message text, and the question on T05 for the same failure is on an earlier card.
- Options: (a) use the same text as T05: `failure("cannot_listen", "the supervisor cannot listen on its socket")` (b) another exact text from the source owner
- Proposal: a, because both listeners belong to the same supervisor start and should give the same failure.
- Evidence: `startGuestSocket` Gives returns `Outcome<{ stop(): Promise<void> }, "cannot_listen">`; `startSupervisor` Gives returns `Outcome<Supervisor, "cannot_listen">`; step 2 names `cannot_listen` twice without a text.

## M2-S5-T06b: Adding openStream to HostEngine breaks the earlier resume-replacement test

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T06b line Files and Gives; src/controller/network-access/resume-replacement.test.ts
- Quote: "`HostEngine` in `src/controller/containers/host-engine.ts`: `interface HostEngine { ... openStream(args: string[]): ByteProcess }`"
- Problem: `src/controller/network-access/resume-replacement.test.ts` of M2-S4-T09b builds a `HostEngine` object literal in `withThrowAfter` with only `facts`, `read`, `change`, `run`, `inspect` and `readHostFile`. Adding the necessary member `openStream` to the interface makes that earlier test file fail the type check. T06b Files does not name `src/controller/network-access/resume-replacement.test.ts`, and fact 1 says a card that breaks an earlier test file must name it in Files; Q-44 covers only the input types of M2-S1.
- Options: (a) add `src/controller/network-access/resume-replacement.test.ts` to Files of T06b and add `openStream: (args) => next(() => inner.openStream(args))` to `withThrowAfter` (b) make `openStream` optional on `HostEngine` (not permitted by Gives)
- Proposal: a, because the wrapper forwards each engine method and the new method belongs there; no assertion or test name changes.
- Evidence: `grep -rn "readHostFile:" src tests scripts` finds only `src/controller/network-access/resume-replacement.test.ts:122`; `src/testing/recording-engine.ts` is already in T06b Files.

## M2-S5-T07: The message texts of connection_lost and not_open are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T07 step 4
- Quote: "If the link goes down before that, and in each other state than `open`, give `unknown(\"connection_lost\", ...)` without a send. `sendData` gives `not_open` in each state other than `open`."
- Problem: The request result and the `sendData` failure need exact message texts. The card gives neither; no requirement or source file decides them.
- Options: (a) `unknown("connection_lost", "the link is not open")` and `failure("not_open", "the link is not open")` (b) another exact pair from the source owner
- Proposal: a, because both paths refuse an operation when the link is not in the `open` state, and the message names the state.
- Evidence: `src/shared/outcome.ts` requires a message on each failure and unknown; step 4 has `...` for `connection_lost` and no text for `not_open`.

## M2-S5-T09: The message text of bad_answer of engineWaitAnswer is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T09 step 4; table Tests `LNK-14: an answer without details is true or false`
- Quote: "Each other value gives `unknown(\"bad_answer\", ...)`."
- Problem: `engineWaitAnswer` returns an unknown result with cause `bad_answer` for each refused answer but the card gives no message text. Fact 9 requires the exact message text; no requirement or source file decides it.
- Options: (a) `unknown("bad_answer", "the answer of engine.wait is not correct")` (b) use `CAUSE_TEXT.bad_answer` (`"Answer not readable"`) from `src/shared/outcome.ts` (c) another exact text from the source owner
- Proposal: a, because it names the operation whose answer is refused and does not reuse the generic engine text for a supervisor answer.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-05.md --warnings` does not flag step 4 because it writes `unknown("bad_answer", ...)` with an ellipsis; `src/shared/outcome.ts` defines `CAUSE_TEXT.bad_answer` for engine answers.

## M2-S5-T10: The cause and message of the unknown result of an old request are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T10 step 6; table Tests `TRN-32 TRN-33` and Done when
- Quote: "All open requests of the old session give `unknown`. Do not send them again on the new link."
- Problem: The card does not give the cause or exact message of that unknown result, and a timeout, a process end and a `close()` are different paths in the session. Fact 9 requires the exact message text and fact 10 requires the result of each path.
- Options: (a) use `unknown("connection_lost", "the link is closed before the answer")` for every open request of the old session, the same text as M2-S5-T03, when the session closes on a process end or a ping failure (b) use another exact cause and text from the source owner
- Proposal: a, because TRN-41 says the request is unanswered when the link closes, and M2-S5-T03 already defines the close result of `LinkSession`.
- Evidence: `src/shared/outcome.ts` requires a cause and message on every unknown; step 6 names `unknown` without either; T10 step 3 closes the session only on the end of the process.
