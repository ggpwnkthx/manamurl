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

## M2-S5-T12: The message texts of in_use and not_started are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T12 steps 3 and 4
- Quote: "An identifier in use gives `failure(\"in_use\", ...)`, and a program that does not start gives `failure(\"not_started\", <text>)`." / "A channel in use on this session gives `failure(\"in_use\", ...)`."
- Problem: Three failure results of `term.open` and `term.attach` need exact message texts. Steps 3 and 4 have `...` for two `in_use` messages and a `<text>` placeholder for `not_started`; no requirement or source file decides them.
- Options: (a) `failure("in_use", "a terminal with this identifier already exists")` for `term.open`, `failure("in_use", "this channel is already in use")` for `term.attach`, and `failure("not_started", "the program did not start: <the error text>")` with its external text (b) another exact set from the source owner
- Proposal: a, because the two `in_use` conditions name different resources and the `not_started` text puts the program error in the message after naming the failure.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-05.md --warnings` prints `failure-text` for steps 3 and 4; `src/shared/outcome.ts` requires a message on every failure.

## M2-S5-T12: The terminal behavior of Bun and xterm has not been measured by the source

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T12 steps 3, 4 and 7; table Tests `CMP-6: a client gets the screen before new output` and `CMP-6: output during an attach comes one time`
- Quote: "`term.attach` calls `write(\"\", done)` of the headless terminal. In `done`, take the screen with the serialize add-on and add the subscription, without an `await` between them." / "The input `x` then gives frames of kind 1 with `x` on the two channels."
- Problem: T12 depends on what a real terminal process and the new libraries do: that `Bun.spawn` with the `terminal` option gives a PTY with the given size and data callback; that `write(\"\", done)` runs `done` after prior output is parsed; that the serialize add-on returns text with the SGR code `[31m`; that `stty size` reports a resize; and that `SIGHUP` ends the process before the 1500 ms `SIGKILL`. No source file or earlier end-to-end test measures these, and fact 26 says such a step must state what was measured or ask.
- Options: (a) confirm on the test machine that Bun 1.4.5 and the pinned `@xterm/headless` and `@xterm/addon-serialize` give these exact results, and keep the steps (b) name each behavior that differs and give the replacement check
- Proposal: a, after a small live probe on the test machine (no image build needed for the xterm headless part; a real container terminal probe can be run by the orchestrator).
- Evidence: `bun --version` is 1.4.5; `node_modules/bun-types/bun.d.ts` declares `SpawnOptions.terminal?: TerminalOptions | Terminal` with `cols`, `rows` and `data`; `@xterm/headless` and `@xterm/addon-serialize` are not installed before T12 and no source file uses a terminal.

## M2-S5-T12b: The parent process name inside the terminal has not been measured

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T12b table Tests `CMP-5 CMP-6: a terminal works through the link`
- Quote: "`term.open` with `[\"bash\"]` in `/workspace`, `attach`, and `input` with `id; ps -o comm= -p $PPID` and a line end: in at most 10 seconds, the output contains `uid=59000(agent)` and a line `manamurl`."
- Problem: The test expects `ps -o comm= -p $PPID` in the bash started by the supervisor to print `manamurl`. No source file or earlier end-to-end test measures the `comm` of the child parent of a `Bun.spawn` terminal in the compiled container program; fact 26 asks for what was measured or a question. The `uid=59000(agent)` text is already asserted by `tests/e2e/workspace-image.test.ts` and `tests/e2e/custom-image-check.test.ts`.
- Options: (a) confirm on the test machine that the parent `comm` in the main container is `manamurl` and keep the assertion (b) use another command and expected text that the container program shows, such as `ps -o args= -p $PPID` containing `/opt/manamurl/bin/manamurl supervisor` or `connect`
- Proposal: a, after the orchestrator runs a real-container terminal probe.
- Evidence: `tests/e2e/workspace-image.test.ts:169` and `tests/e2e/custom-image-check.test.ts:277` assert `uid=59000(agent)`; no source or e2e test yet starts a terminal through the supervisor or reads the parent `comm`.

## M2-S5-T13: The message of bad_table and the failure result of readPorts are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T13 steps 1, 2 and 6; table Tests `CMP-7: the port table gives the listeners`
- Quote: "A text without its head line gives `bad_table`." / "A read without `success` sends nothing and changes nothing." / "`readPorts` reads the two files."
- Problem: `parseListeners` returns `Outcome<number[], "bad_table">` and needs an exact failure message, and `readPorts` returns `Outcome<number[], string>` but the card does not say the reason and message when a file cannot be read or `parseListeners` fails. Fact 9 and fact 10 need both; no requirement or source file decides them.
- Options: (a) `parseListeners` gives `failure("bad_table", "the port table has no head line")`; `readPorts` reads both files, gives `failure("read_failed", "the port table could not be read")` with the file error as external text when a read fails, and passes a `failure` of `parseListeners` back unchanged (b) another exact mapping from the source owner
- Proposal: a, because the reason distinguishes a read fault from a malformed table and the message says which table failed; `SupervisorStatus` treats every failure and unknown as no change.
- Evidence: `src/shared/outcome.ts` requires a message; T13 step 1 has only the reason `bad_table`; step 6 does not say how a failed read of `/proc/net/tcp` or `/proc/net/tcp6` is returned.

## M2-S5-T14: The failure reasons and message texts of kernelPart are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T14 step 1
- Quote: "A read that throws and a bad text give a `failure`, not zeros."
- Problem: `kernelPart` returns a `SupervisorPart` handler whose failure is `Outcome<unknown, string>`; the card does not give the failure reason or message for a read that throws, and for `parseKernelStatus` it does not say whether the failure's reason and message go back unchanged. Fact 9 requires exact texts and fact 10 requires the result of each kind.
- Options: (a) a `parseKernelStatus` failure goes back unchanged as `failure("bad_status", <its message>)`; a `read` that throws gives `failure("bad_status", "the kernel status could not be read")` (b) another exact mapping from the source owner
- Proposal: a, because `parseKernelStatus` already gives two exact `bad_status` messages (Q-49) and a read fault can use the same reason with one sentence for a person.
- Evidence: `parseKernelStatus` in `src/shared/kernel-status.ts` returns `failure("bad_status", ...)`; step 1 names only `failure` without a reason or message; `src/shared/outcome.ts` requires both.

## M2-S5-T14: Acceptance expects 10 passes but the two end-to-end files have 11 tests

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T14 line Acceptance
- Quote: "Expected: `1 pass`, `0 fail`; `3 pass`, `0 fail`; `3 pass`, `0 fail` on the target `podman@local`; `0`; `10 pass`, `0 fail`; exit code 0."
- Problem: The fifth Acceptance command is `bun test tests/e2e/audit.test.ts tests/e2e/startup-sequence.test.ts`. `tests/e2e/audit.test.ts` has 7 tests (6 in `audit` and 1 in `audit-capabilities`) and `tests/e2e/startup-sequence.test.ts` has 4 tests, so the two files have 11 tests. T14 changes both files to use `linkKernelReport` but adds no test and removes none, so the result cannot be `10 pass`. Acceptance cannot be changed in preparation.
- Options: (a) change Expected to `11 pass`, `0 fail` for that command (b) remove or merge one test in one of the files before T14
- Proposal: a, because all 11 existing tests still test their earlier assertions and T14 adds its new e2e assertion in `tests/e2e/isolation.test.ts`, not in these files.
- Evidence: `grep -c '^\\s*test(' tests/e2e/audit.test.ts tests/e2e/startup-sequence.test.ts` prints 7 and 4; T14 Files changes these files only for `linkKernelReport`.

## M2-S5-T15: The curl command of step 3 does not print curl: ( for a 403 answer

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T15 step 3; src/supervisor/gate/proxy.ts
- Quote: "Send `id`, `touch /usr/x` and `curl --max-time 3 http://169.254.169.254/`. Print the screen. It must contain `uid=59000`, `Read-only file system` and `curl: (`."
- Problem: The default workspace has the gate in public mode and sets the proxy variables. `curl` sends the request through the gate; `src/supervisor/gate/proxy.ts` checks the metadata address and answers `HTTP/1.1 403 Forbidden` with an empty body and closes. Without `--fail`, curl exits 0 and prints no `curl: (` line, so the screen does not contain the expected text. The card's step also does not say how the expected text should arise; no source or requirement makes curl print an error for a 403 response without an option.
- Options: (a) use `curl --fail --max-time 3 http://169.254.169.254/` so curl exits 22 and prints `curl: (22) The requested URL returned error: 403` (the gate still refuses before a connection; destination is gate-refused metadata, not a public host) (b) replace the check with another command and exact expected text, for example the exit code of the proxied curl or a curl with `--noproxy '*'`
- Proposal: a, because it keeps the gate refusal and the metadata destination, adds only the `--fail` option that turns the 403 into the expected `curl: (` text, and names no public host (Q-72).
- Evidence: `src/supervisor/gate/proxy.ts` sends `FORBIDDEN_RESPONSE` with `Content-Length: 0` for `checkAddress("169.254.169.254")` returning `private`; `src/controller/network-access/workspace-access.ts` sets `HTTP_PROXY` and `http_proxy` to the gate; `tests/e2e/network-modes.test.ts` shows the same proxied request gets `403` and no body.
