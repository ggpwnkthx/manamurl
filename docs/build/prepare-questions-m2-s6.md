# Open questions from the preparation of M2-S6

## M2-S6-T01b: the message of bad_parameters in tcpOpenHandler is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T01b step 1
- Quote: "Other values give `failure(\"bad_parameters\", <message of the schema>)`."
- Problem: The card gives a placeholder in angle brackets instead of an exact message text. Fact 9 requires the exact message of every failure result, and no requirement or source file fixes the text of a schema failure.
- Options: (a) use one fixed message `failure("bad_parameters", "The parameters of tcp.open are not correct.")` for every schema failure (b) use another exact fixed text from the source owner
- Proposal: a, because the parameter validation is the same for every bad parameter and the text does not expose library details.
- Evidence: `src/shared/outcome.ts` requires a message on each failure; step 1 has only `<message of the schema>`.

## M2-S6-T01c: the messages of handleDeviceOpen and the reserve failure of openForward are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T01c steps 2 and 4
- Quote: "Call `reserve` and `open` of the table, then send `tcp.open` with `{ channel, port }`." / "A channel below this value or above 4294967295 gives `failure(\"bad_parameters\", \"The channel is not permitted.\")`."
- Problem: Step 2 does not say what `openForward` does when `reserve` gives its `failure` result. Step 4 gives an exact message only for a channel outside the range, not for a missing or non-integer channel or for a bad port or malformed parameters. Fact 10 requires the handling of each result kind, and fact 9 requires exact messages.
- Options: (a) `openForward` throws a `Bug` when the fresh number cannot be reserved; `handleDeviceOpen` gives `failure("bad_parameters", "The channel is not permitted.")` for a channel outside the range and `failure("bad_parameters", "The parameters of device.open are not correct.")` for every other schema failure (b) another exact mapping from the source owner
- Proposal: a, because the controller's own fresh channel cannot be in use, and the two bad-parameter cases are a bad channel range and malformed parameters.
- Evidence: `ForwardTable.reserve` returns `Outcome<true, "in_use">`; step 4 gives only the channel-range text; `src/shared/outcome.ts` requires a message.

## M2-S6-T03: the definition of a busy connection disagrees with Transport

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T03 step 2
- Quote: "A connection is busy if it has unconfirmed or queued bytes. Its share is the larger of `MINIMUM_SHARE_BYTES` and `TOTAL_SHARE_BYTES` divided by the number of busy connections, rounded down."
- Problem: `docs/specs/hosts/transport.md` section 3 defines a busy connection as one with more than 16 KiB of unconfirmed data, while the card counts any unconfirmed or queued bytes and has no threshold. The two definitions give different shares and different totals for the 12-connection test.
- Options: (a) keep the card's formula (unconfirmed or queued bytes counts as busy) and treat the term in Transport as imprecise (b) follow the Transport term (more than 16384 bytes of unconfirmed data) and state the share when no connection is busy, at least 32768 bytes
- Proposal: a, because TRN-46's verification needs queued data to count while 12 connections send without a limit and the test table asserts the card's limit.
- Evidence: `docs/specs/hosts/transport.md` terms table row "busy connection"; TRN-46 and the test `TRN-46: the unconfirmed data of 12 connections stays at 1 MiB or less`.

## M2-S6-T04: the messages of not_saved and not_readable of the operation record are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T04 steps 2 and 5
- Quote: "A write that the disk refuses gives `failure(\"not_saved\", <error text>)`, in `begin` and in `end`." / "`openOperationRecord(path: string, clock: Clock): Outcome<OperationRecord, \"not_readable\">`"
- Problem: The card gives a placeholder `<error text>` for `not_saved` and no message text at all for the `not_readable` failure of `openOperationRecord`. Fact 9 requires exact messages.
- Options: (a) `failure("not_saved", "The operation record could not be saved.", <error text>)` and `failure("not_readable", "The operation record could not be read.", <error text>)`, with the disk error as `externalText` (b) another exact pair from the source owner
- Proposal: a, because it follows Q-99 (`the port table could not be read` with the file error as external text) and keeps the disk text in the external-text field.
- Evidence: `src/shared/outcome.ts` has an optional `externalText`; step 5 has `<error text>`; step 2 names only the reason `not_readable`.

## M2-S6-T05: the bad_answer text and the end failure of runRecordedChange are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T05 steps 2 and 5
- Quote: "If `record.end` fails, give `not_known` also." / "an answer that `changeAnswerSchema` refuses gives `unknown(\"bad_answer\", ...)`."
- Problem: The card does not give the message of the `not_known` answer after a failed `record.end`, nor the message of the `bad_answer` unknown. Fact 9 requires exact texts.
- Options: (a) after a failed `record.end`, give `{ state: "not_known", message: <the message of the end failure> }`; for a refused answer give `unknown("bad_answer", "The answer of the change does not have the fields of its operation.")` (b) another exact pair from the source owner
- Proposal: a, because the end failure already has a message and the bad-answer text matches the existing link-session text style.
- Evidence: step 2 has no message for the end failure; step 5 has `...` for bad_answer; `src/shared/outcome.ts` requires a message.

## M2-S6-T05b: startSupervisor cannot return not_readable, earlier tests and an end-to-end file are not named

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T05b step 2, line Files and line Acceptance
- Quote: "A record that is not readable ends the start with the `failure` `not_readable`." / "Files: change `src/shared/link/catalog.ts`; change `src/supervisor/terminals.ts`; change `src/supervisor/supervisor.ts`; change `src/supervisor/main.ts`; create `src/supervisor/terminal-changes.test.ts`; change `src/testing/link-pair.ts`; change `tests/e2e/link.test.ts`"
- Problem: The existing `startSupervisor` signature is `Outcome<Supervisor, "cannot_listen">` and the card's Gives does not change it, so it cannot return the reason `not_readable`. The mandatory `op` in `term.open` and `term.close` and the ChangeAnswer answer break earlier tests in `src/shared/link/schemas.test.ts` and `src/supervisor/terminals.test.ts` that the Files line does not name. The Acceptance line does not run `tests/e2e/link.test.ts`, although the card changes that file and its Done when says it must pass.
- Options: (a) widen `startSupervisor` to `Outcome<Supervisor, "cannot_listen" | "not_readable">` and give the `openOperationRecord` failure back; put `src/shared/link/schemas.test.ts` and `src/supervisor/terminals.test.ts` in Files only for the new field and answer; add `bun test tests/e2e/link.test.ts` to Acceptance (b) another owner decision
- Proposal: a, because the card must report the record failure, the earlier test files build the changed requests, and fact 27 requires the changed end-to-end file in Acceptance.
- Evidence: `src/supervisor/supervisor.ts` line 99 has `Promise<Outcome<Supervisor, "cannot_listen">`; `src/shared/link/schemas.test.ts` parses `term.open` without `op`; `src/supervisor/terminals.test.ts` calls `term.open` and `term.close` over `LinkSession`.

## M2-S6-T06: the generation change needs src/supervisor/status.ts and earlier test files that Files does not name

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T06 step 2, line Files and line Acceptance
- Quote: "In `schemas.ts`, add `generation` to `TerminalDetails`: thus it is in the result of `term.open`, in the answer of `hello` and in the event `terminals`. Add it also as a mandatory parameter to `term.attach`, `term.detach` and `term.resize`."
- Problem: Adding the mandatory field to `TerminalDetails` makes `copyTerminal` in `src/supervisor/status.ts` fail the type check, and adding the parameter to the three session requests breaks `src/supervisor/status.test.ts`, `src/supervisor/terminals.test.ts`, `src/shared/link/schemas.test.ts`, `src/controller/transport/workspace-status.test.ts` and `tests/e2e/link.test.ts`; none of these files is in Files. Acceptance also omits the changed end-to-end file.
- Options: (a) allow changing `src/supervisor/status.ts` to copy `generation` and those earlier test files only for the new field and parameter, and add `bun test tests/e2e/link.test.ts` to Acceptance (b) another owner decision
- Proposal: a, because the shared type and the three session schemas require the field and no other source change can make the earlier tests pass.
- Evidence: `src/supervisor/status.ts` `copyTerminal` builds a `TerminalDetails` object with five fields; `src/shared/link/schemas.test.ts` has `term.attach` and `term.detach` without generation; `tests/e2e/link.test.ts` calls `term.attach` without generation.

## M2-S6-T06b: Acceptance omits the end-to-end link test that the card changes

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T06b line Files and line Acceptance
- Quote: "Files: change `src/controller/transport/terminal-clients.ts`; change `src/controller/transport/terminal-clients.test.ts`; change `tests/e2e/link.test.ts`; change `scripts/dev/demo-m2-s5.ts`" / "```sh\nbun test src/controller/transport/terminal-clients.test.ts\nbun run check\n```"
- Problem: The card changes `tests/e2e/link.test.ts` and its Done when says that file still passes on the test target, but Acceptance does not run it. Fact 27 requires each end-to-end file whose assertions depend on the changed terminal path in Acceptance.
- Options: (a) add `bun test tests/e2e/link.test.ts` to Acceptance with its expected pass count (b) another owner decision
- Proposal: a, because the file is changed by this card and its link session uses the new generation.
- Evidence: line Files names `tests/e2e/link.test.ts`; line Acceptance has only the unit command and `bun run check`; Done when says "`tests/e2e/link.test.ts` still passes on the test target."

## M2-S6-T07: adding the term.type schema breaks the earlier schema test not in Files

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T07 step 1, line Files
- Quote: "In `catalog.ts`, replace `notReady` of `term.type`: the parameters are `{ terminal, generation, text, submit }` with a text of at most 1048576 bytes (addition to the specification: the limit), and the answer is `InputResult`."
- Problem: `src/shared/link/schemas.test.ts` asserts that exactly 15 catalog methods have a ready schema and loops over each with `validParams`; making `term.type` ready breaks that test, and the file is not in Files.
- Options: (a) allow changing `src/shared/link/schemas.test.ts` to add a `term.type` sample and update the count to 16 (b) another owner decision
- Proposal: a, because the schema test must cover each ready method of the catalog and no assertion of behavior is weakened.
- Evidence: `src/shared/link/schemas.test.ts` line 60 expects `ready.length` to be 15 and `validParams` has no `term.type`.

## M2-S6-T08: Acceptance omits the end-to-end link test whose event assertions depend on the supervisor change

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T08 line Files and line Acceptance
- Quote: "Files: create `src/shared/link/state-event.ts`; create `src/supervisor/state-events.ts`; create `src/supervisor/state-events.test.ts`; change `src/supervisor/status.ts`; change `src/supervisor/status.test.ts`; change `src/supervisor/supervisor.ts`; change `src/supervisor/main.ts`"
- Problem: This card changes the program inside the images (`src/supervisor/status.ts`, `supervisor.ts`, `main.ts`) and changes how state events and their revision are produced. `tests/e2e/link.test.ts` has the CMP-7 test whose assertions depend on those events, but Acceptance runs only the unit test and `bun run check`. Fact 27 requires the dependent end-to-end file in Acceptance.
- Options: (a) add `bun test tests/e2e/link.test.ts` to Acceptance with its expected pass count (b) another owner decision
- Proposal: a, because the end-to-end CMP-7 assertions exercise the changed status-event path.
- Evidence: `tests/e2e/link.test.ts` lines 305-374 assert status events for ports and terminals; line Acceptance has no `bun test tests/e2e/link.test.ts`.

## M2-S6-T08b: the WorkspaceStatus.apply change breaks tests/e2e/link.test.ts not in Files or Acceptance

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T08b step 5, line Files and line Acceptance
- Quote: "In `workspace-status.ts`, change `apply` to the form `{ set, removed }` of the items of M2-S6-T08, with the same checks of each value as before."
- Problem: `tests/e2e/link.test.ts` calls `status.apply(name, data)` from `onEvent` with an unknown data value, which no longer matches the new `StateChanges` parameter, and its assertions use the event path in `WorkspaceStatus`. The card's Files does not name this end-to-end file and Acceptance does not run it.
- Options: (a) allow changing `tests/e2e/link.test.ts` to call the new `apply` form and add it to Acceptance with its expected pass count (b) another owner decision
- Proposal: a, because the test uses the changed method directly and fact 27 requires the end-to-end file in Acceptance.
- Evidence: `tests/e2e/link.test.ts` lines 307-311 call `status.apply(name, data)`; line Files names only `workspace-status.ts` and `workspace-status.test.ts`.

## M2-S6-T09: the new term.read answer and line limit break earlier tests not in Files

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T09 step 5, line Files
- Quote: "In `catalog.ts`, change the parameters of `term.read` so that a line count of 2001 is permitted (LNK-27), and the answer is `{ lines: string[]; cut: boolean }`."
- Problem: The answer change from `{ text, cut }` to `{ lines, cut }` breaks `src/supervisor/terminals.test.ts`, `src/controller/transport/workspace-link.test.ts` and `src/shared/link/session.test.ts`, which use the old field. The line limit change also contradicts `src/shared/link/schemas.test.ts`, which asserts that `lines: 2001` is refused. None of these files is in Files.
- Options: (a) allow changing those earlier tests only for the new `lines` field and the new permitted limit (the schema test's `lines: 2001` expectation becomes accepted) (b) another owner decision
- Proposal: a, because LNK-27 requires the 2001-line request to be answered with 2000 lines and a cut mark, and the old answer field is replaced by the card.
- Evidence: `src/shared/link/schemas.test.ts` line 88 asserts `term.read` with 2001 lines is false; `src/shared/link/session.test.ts` uses `{ text, cut }`; `src/controller/transport/workspace-link.test.ts` uses `{ text: \"\", cut: false }`.

## M2-S6-T10: openInside has no message texts for absent and not_readable, and the schema test is not named

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T10 steps 2 and 3, line Files
- Quote: "`ENOENT` and `ENOTDIR` give `absent`. Each other error gives `not_readable` with the error text."
- Problem: The card gives no exact message for the `absent` failure and no exact message text for `not_readable` (only "with the error text"). Making `fs.read` and `fs.list` ready also breaks `src/shared/link/schemas.test.ts` (ready count and missing samples), which Files does not name.
- Options: (a) `failure("absent", "The path does not exist.")` and `failure("not_readable", "The path could not be read.", <error text>)`; allow changing `src/shared/link/schemas.test.ts` to add the two samples and update the ready count (b) another exact pair and owner decision
- Proposal: a, because `outside` already has a fixed sentence and the file error belongs in `externalText`, and the schema test must cover each ready method.
- Evidence: step 2 names only the reasons; `src/shared/link/schemas.test.ts` expects 15 ready entries and has no `fs.read` or `fs.list` sample.

## M2-S6-T11: the no_undo_point message is not given, and the fs.write schema breaks earlier tests not in Files

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T11 step 5, line Files
- Quote: "Its `failure` and its `unknown` give `failure(\"no_undo_point\", <their message>)`, and `change` does not run." / "In `catalog.ts`, `fs.write` has the parameters ... and the answer `changeAnswerSchema`"
- Problem: The card uses a placeholder for the `no_undo_point` message. Making `fs.write` ready also breaks `src/shared/link/schemas.test.ts` (ready count and missing sample) and `src/shared/link/session.test.ts` (its LNK-6 test expects `fs.write` to be not permitted, now it gets bad parameters), and neither file is in Files.
- Options: (a) `failure("no_undo_point", "no undo point could be made: <their message>")`; allow changing those two test files only for the fs.write sample, the ready count and the LNK-6 expected refusal text (b) another exact text and owner decision
- Proposal: a, because a person must see that the missing undo point is the cause, and the tests need the new ready schema.
- Evidence: step 5 has `<their message>`; `src/shared/link/schemas.test.ts` has no `fs.write` sample; `src/shared/link/session.test.ts` line 282 expects `not permitted: fs.write`.

## M2-S6-T12: readStatusEvent has no exact message for the other bad_event failures

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T12 steps 1, 2 and 3
- Quote: "Each other name gives `failure(\"bad_event\", \"The event has a name that is not known.\")`." / "A deeper value, or a `state` or `kind` that does not match, gives `bad_event`."
- Problem: Only the unknown-name failure has an exact message. A bad `state` or `kind`, a deeper value, a text in a fixed-word place and any other invalid value all give `bad_event` without a message text. Fact 9 requires exact messages.
- Options: (a) use `failure("bad_event", "The event has a value that is not correct.")` for every value or shape failure other than the unknown name (b) another exact message from the source owner
- Proposal: a, because it keeps the existing unknown-name message and gives a fixed sentence for every malformed value.
- Evidence: step 1 gives only the unknown-name text; steps 2 and 3 name `bad_event` without a text; `src/shared/outcome.ts` requires a message.

## M2-S6-T13b: the connection_lost message for a closed link is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T13b step 4
- Quote: "A state `refused` or `closed` ends the watch with `unknown(\"connection_lost\", ...)`."
- Problem: The card uses `...` for the unknown message. Fact 9 requires the exact text.
- Options: (a) use `unknown("connection_lost", "the link is closed before the snapshot ended")` (b) use the existing text `unknown("connection_lost", "the link is closed before the answer")` (c) another exact text from the source owner
- Proposal: a, because the watch is not a request and the message must say what was lost.
- Evidence: step 4 has `...`; `src/shared/outcome.ts` requires a message; existing link texts use `the link is closed before the answer`.

## M2-S6-T14: the new TerminalClient field breaks files not in Files and Acceptance omits the link end-to-end test

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T14 line Gives, line Files and line Acceptance
- Quote: "`type TerminalClient = { onScreen(screen: string, cols: number, rows: number): void; onOutput(bytes: Uint8Array): void; onLinkClosed(): void; onTerminalEnded(): void }`"
- Problem: Adding the required `onTerminalEnded` member to `TerminalClient` breaks `tests/e2e/link.test.ts` and `scripts/dev/demo-m2-s5.ts`, which build client objects with only the old three members. Neither file is in Files. The card also changes the supervisor program, and Acceptance does not run `tests/e2e/link.test.ts` even though that file depends on the link and terminal behavior.
- Options: (a) allow changing `tests/e2e/link.test.ts` and `scripts/dev/demo-m2-s5.ts` to add the new member (only giving the new field), and add `bun test tests/e2e/link.test.ts` to Acceptance (b) another owner decision
- Proposal: a, because the new member is a necessary field of the shared client type and the end-to-end link test relies on the changed supervisor program.
- Evidence: `tests/e2e/link.test.ts` line 277 builds a client with `onScreen`, `onOutput` and `onLinkClosed`; `scripts/dev/demo-m2-s5.ts` line 27 defines a client object; line Acceptance has no `tests/e2e/link.test.ts`.

## M2-S6-T15: the demonstration cannot drop a state event through LinkedWorkspace

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T15 step 5
- Quote: "Step 5 drops one state event in the function that gives the bytes to the link, and prints that a new link opened and that the port list is complete."
- Problem: `makeLinkedWorkspace` returns a `LinkedWorkspace` with only `link`, `exec`, `cleanup`, `engine`, `workspaceId` and `main`; the `WorkspaceLink` inside has no hook to drop one state event. The card's Files can create only the demonstration script, so it cannot add a filter to `LinkedWorkspace` or `WorkspaceLink`.
- Options: (a) build the demonstration's link itself with a filter in the same way `makeLinkPair` does, after creating the workspace, without changing `LinkedWorkspace`'s Gives (b) add a filter option to `LinkedWorkspace` in M2-S6-T02 (a card of that task) and use it here (c) another owner solution
- Proposal: a, because the demonstration can create its workspace through `makeLinkedWorkspace`'s workspace and wrap its byte process, or the owner can choose b if the helper is the intended seam.
- Evidence: `LinkedWorkspace` in M2-S6-T02 has no filter field; `WorkspaceLink` takes `open` in its constructor but `makeLinkedWorkspace` creates it internally; step 5 requires dropping an event to force a revision gap.
