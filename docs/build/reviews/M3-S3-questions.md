# M3-S3 preparation questions

## M3-S3 question 1 The refused entry of a missing element or unreadable file has no cause or element

- Task: M3-S3-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T01 steps 5 and 6; `HarnessSet.refused` in `src/controller/harnesses/definitions.ts`
- Quote: "Each entry of `refused` of the file, with its `item` as `id`, and an item with a `missingElement` after the merge, goes into `refused` with its element. A `failure` of `readHarnessFile` gives one entry in `refused` with the identifier `harnesses.json`, and all built-in definitions stay."
- Problem: `refused` is `{ id: string; element: string; cause: string }[]`, but step 5 gives no `element` or `cause` for a `readHarnessFile` failure, and no `cause` for an item refused by `missingElement`. HRN-12 requires each client to show the identifier, element and cause, so these fields are user-visible.
- Options: (a) for a missing element use `cause` `The harness <id> has no element <element>.` (the text of step 6) and for a file failure use `element: ""` and the failure message as `cause`; (b) another exact pair of values for each case
- Proposal: a, because step 6 already gives that sentence for the same missing element, and the message of `readHarnessFile` is the only cause the file gives.
- Evidence: `plan.py check docs/build/m3-agent/sprint-03.md` gives 0 errors; no test in this sprint asserts these fields.
- Status: open

## M3-S3 question 2 seed() has no mirror for project-service knownValues

- Task: M3-S3-T01b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T01b test `PRJ-9: a project can select a harness of the set`; M3-S1-T08b step 6 in docs/build/m3-agent/sprint-01.md
- Quote: "On `startTestController` after `seed()`, `set` of the project service with `{ harness: "shell" }` gives `success`" (M3-S3-T01b) and "`seed` writes in one transaction a project `demo` and a workspace `red` ... Each other mandatory field of the two records has a fixed value that its schema accepts." (M3-S1-T08b step 6)
- Problem: `ProjectService.set` calls `knownValues`, which calls `listBranches` on the project's mirror; M3-S1-T08b step 6 creates store records only and no mirror, so `set` returns the git refusal before it checks the harness.
- Options: (a) the test creates the project mirror branch before `set` (with `makeGitRepository` or a bare repository at `controllerFiles(...).mirror(projectId)`), or M3-S1-T08b's seed makes the mirror; (b) `knownValues` treats an absent mirror as empty branches for this check
- Proposal: a, because `knownValues` must report a failed git read and not hide it, and the mirror is test setup rather than product behavior.
- Evidence: `src/controller/projects/project-service.ts` lines 123-138 call `listBranches` before returning `success`; no mirror is mentioned in M3-S1-T08b step 6.
- Status: open

## M3-S3 question 3 AgentCommands gains a required field files, but Files omits the files that construct it

- Task: M3-S3-T02c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c Files, Gives and step 1
- Quote: "type AgentCommands = { first(taskPrompt: string): string[]; resume(): string[]; promptRoute: \"argument\" | \"terminal\"; env: Record<string, string>; files: Record<string, string>; statusInterface?: string }" and "The tests of M2-S7 give empty files."
- Problem: `files` is required, but `Files` names only `agent-start.ts`, `agent-start.test.ts` and `lost-answer.ts`, while AgentCommands literals also exist in `src/controller/components/start-controller.ts`, the M2 lifecycle tests, `src/testing/lifecycle-bench.ts`, `src/testing/e2e-lifecycle.ts`, the M2 demo scripts and several `tests/e2e` files. `bun run check` fails with missing `files` in files that the card does not permit changing.
- Options: (a) add those files to `Files` and give them `files: {}` (or `makeAgentCommands(...).files` in T04's files); (b) make `files` optional in `AgentCommands`
- Proposal: a, because the Gives signature requires `files` and `openAgentTerminal` in T02d must read it; the listed files are callers of the type.
- Evidence: `grep -rn "AgentCommands = {" src scripts tests` lists `after-takeover.test.ts`, `lost-answer.test.ts`, `interrupted-start.test.ts`, `reconcile.test.ts`, `restart.test.ts`, `nested-engine/start-engine.test.ts`, `testing/e2e-lifecycle.ts`, `testing/lifecycle-bench.ts`, `scripts/demo/m2.ts`, `scripts/dev/demo-controller.ts`, `scripts/dev/demo-m2-s7.ts`..`s11.ts`, `tests/e2e/nested-start.test.ts`, `tests/e2e/ownership.test.ts`, `tests/e2e/reconcile.test.ts`, `tests/e2e/start-image.test.ts`, `tests/e2e/start.test.ts`, `tests/e2e/stop.test.ts`; `start-controller.ts` line 449 has an inline literal.
- Status: open

## M3-S3 question 4 Step 6 changes lookups of terminal agent in files outside Files

- Task: M3-S3-T02c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c Files and step 6
- Quote: "Use it at each place in `src/controller/lifecycle/` that looks for the terminal `agent`."
- Problem: The places are `src/controller/lifecycle/read-before-start.ts` (`AGENT_TERMINAL`), `reconcile.ts` and `after-takeover.ts`, and the tests that assert terminal `agent` (`lost-answer.test.ts`, `interrupted-start.test.ts`, `reconcile.test.ts`, `restart.test.ts`, `after-takeover.test.ts`, `read-before-start.test.ts`, and the e2e lifecycle tests) are not in `Files`. With only the listed files changed, the new identifier is not recognized and several tests in `bun run check` fail.
- Options: (a) add these source and test files to `Files`; (b) narrow step 6 to `agent-start.ts` only (which would not make `readMain` recognize new identifiers)
- Proposal: a, because HRN-5 and the existing `readMain`/`reconcile` checks must recognize every `agent-...` terminal, and the tests must follow the new identifier.
- Evidence: `grep -rn "AGENT_TERMINAL\|\"agent\"" src/controller/lifecycle` lists `read-before-start.ts:127`, `reconcile.ts:60`, `after-takeover.ts:19`, and tests comparing `call.params.terminal === "agent"`.
- Status: open

## M3-S3 question 5 The new agent terminal identifier is not used to read its state or close it

- Task: M3-S3-T02c
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c steps 5 and 6; `readTerminalState` and `closeAgentTerminal` in `src/controller/lifecycle/agent-start.ts`
- Quote: "In `openAgentTerminal`, use a new terminal identifier `agent-<10 digits of the operation identifier>` in place of `agent` for each new agent run." and "Use it at each place in `src/controller/lifecycle/` that looks for the terminal `agent`."
- Problem: After `openAgentTerminal` opens `agent-<10 hex digits>`, `readTerminalState` and `closeAgentTerminal` still send `term.state` and `term.close` for `AGENT_TERMINAL` (`"agent"`). The card does not say how the resume/retry path learns the opened terminal identifier, so it waits on a terminal that does not exist.
- Options: (a) derive the identifier from the stored `lifecycle.agentOp` (`agent-` plus its first 10 digits) in those requests, as T09 step 7 does in `examine`; (b) change `openAgentTerminal` to return the terminal identifier and pass it to the wait and close calls now
- Proposal: a, because T02c leaves the `openAgentTerminal` return type as `Outcome<true>` and the operation identifier is already stored in `lifecycle.agentOp` by `setAgentStartMark`.
- Evidence: `src/controller/lifecycle/agent-start.ts` lines 204 and 313 pass `AGENT_TERMINAL` to `term.state` and `term.close`.
- Status: open

## M3-S3 question 6 writeAgentFiles has no source for the operation identifier of each fs.write

- Task: M3-S3-T02d
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02d Gives and step 2; `requestChange` in `src/controller/transport/workspace-link.ts`
- Quote: "`writeAgentFiles` in `src/controller/lifecycle/agent-start.ts`: `writeAgentFiles(link: WorkspaceLink, files: Record<string, string>): Promise<Outcome<true>>`" and "For each entry of `files`, send `fs.write` with `requestChange`, the contents in Base64 and `saveVersion: \"absent\"`."
- Problem: `requestChange(link, method, params, op)` requires a 32-hex operation identifier (`operationSchema` of `catalog.ts`), and the `op` is recorded by the supervisor to answer a repeat without a second effect. `writeAgentFiles` receives neither an `IdSource`, a `Clock`, nor an operation identifier, so it cannot make a valid operation identifier per file without a guess or a global clock/IdSource.
- Options: (a) give `writeAgentFiles` a parameter that makes operation identifiers (for example `nextOperation: () => string`, or `ids: IdSource; clock: Clock`), or pass the identifiers from `openAgentTerminal`; (b) use a deterministic 32-hex value derived from the path and contents; (c) use `systemClock`/`systemIdSource` inside `writeAgentFiles`
- Proposal: a, because conventions section 5.5 requires a caller to pass the clock and identifier source, and a deterministic value makes different contents on the same path look like a changed request of the same operation.
- Evidence: `src/shared/link/catalog.ts` line 81: `const operationSchema = z.string().regex(/^[0-9a-f]{32}$/);`; `requestChange` line 620 takes `op: string`.
- Status: open

## M3-S3 question 7 The Gives signature of makeStartSteps drops the existing givenAudit parameter

- Task: M3-S3-T03
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T03 Gives and step 1; `src/controller/lifecycle/start-steps.ts` lines 367-371
- Quote: "`makeStartSteps` in `src/controller/lifecycle/start-steps.ts`: `makeStartSteps(images: StartImages, agent: AgentCommands | AgentStep): StartStep[]`"
- Problem: The existing function has a third parameter `givenAudit?: Audit` and callers pass it (`makeLifecycleBench` calls `makeStartSteps(DEFAULT_IMAGES, DEFAULT_AGENT, audit)`). The Gives line cannot be changed during preparation and, if followed literally, breaks those callers; the card's Files do not include `lifecycle-bench.ts`.
- Options: (a) change Gives to `makeStartSteps(images: StartImages, agent: AgentCommands | AgentStep, givenAudit?: Audit): StartStep[]`; (b) remove the parameter and change all callers
- Proposal: a, because the source signature already has the optional parameter and keeping it preserves all callers.
- Evidence: `plan.py verify M3-S3-T03` prints `DIFFERENT makeStartSteps ... parameters in the card: (images, agent); in the file: (images, agent, givenAudit)`.
- Status: open

## M3-S3 question 8 T03 needs helpers that Uses does not list, and Uses is already at the 12-entry maximum

- Task: M3-S3-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T03 Uses; step 2, step 3 and step 5
- Quote: "`agentStepOf` ... gets the harness of the start settings of the workspace"; "makes a client from `readConnection`"; "`exec` runs the engine command `exec` for the main container"
- Problem: Step 2 needs `workspaceKind` (`src/shared/records/projects.ts`, M0-S3-T02b) to read the workspace record; step 5 needs `workspaceNames` (`src/controller/data-model/object-names.ts`, M2-S1-T08) for the main container name; step 3 needs a way from `target.home` to `ManamurlDirectories` (`resolveDirectories`, `src/controller/installation/directories.ts`, M0-S1-T12). None is in Uses, and Uses already has 12 entries, which `plan.py check` limits to 12.
- Options: (a) raise the Uses limit for this card or let it exceed 12, and add `workspaceKind`, `workspaceNames` and `resolveDirectories`; (b) keep 12 and replace lower-priority entries (which ones?) with these three; (c) permit constructing container names and directories in the test helper without the product helpers
- Proposal: a, because each helper is a product name with one definition and hard-coding `manamurl-<id>` or directory layout in a test helper would duplicate it; the alternative is to replace the old `makeStartSteps` entry (its new signature is in Gives) and still exceed 12 by two.
- Evidence: `src/controller/data-model/object-names.ts` defines `workspaceNames`; `src/shared/records/projects.ts` defines `workspaceKind`; `src/controller/installation/directories.ts` defines `resolveDirectories`; `plan.py check` rejects a 13th entry.
- Status: open

## M3-S3 question 9 The TST-11 file rule catches nine e2e files that Files does not name

- Task: M3-S3-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T04 Files, step 5 and test `TST-11: each lifecycle test uses the scripted harness`
- Quote: "A file that contains `createWorkspace(`, `workspace.create`, `startScriptedWorkspace` or `\"new\"` must contain `forEachTarget(`, and one of `startScriptedWorkspace`, `buildScripted` and `\"scripted\"`." and the test expects "The list of the files that break the rule is `[]`."
- Problem: In the present source, twelve files below `tests/e2e/` contain `createWorkspace(`; Files changes only `start`, `stop` and `reconcile`. The other nine (`custom-start`, `e2e-lifecycle`, `nested-start`, `ownership`, `refresh`, `repository-volume`, `start-image`, `started-workspace`, `workspace-output`) contain no `startScriptedWorkspace`, `buildScripted` or `"scripted"`, so the new rule reports them and its test fails.
- Options: (a) add those nine files to `Files` and change them to the scripted harness (or split them into a follow-up card and raise the card's Files limit); (b) limit the rule to a named list of lifecycle files (the ones this card changes, `command-line.test.ts` and `agent.test.ts`), or to files that pass `AgentCommands` to a start
- Proposal: a, because TST-11 says the lifecycle tests use the scripted harness, and the alternative leaves a rule that names files it cannot change.
- Evidence: `for f in tests/e2e/*.test.ts; do grep -l 'createWorkspace(' "$f"; done` lists the twelve files; `grep -L -E 'startScriptedWorkspace|buildScripted|"scripted"'` on the other nine returns all nine.
- Status: open

## M3-S3 question 10 The term.open answer has no decided place for runId, and requestChange returns only result

- Task: M3-S3-T05
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T05 step 1 and step 6; `term.open` in `src/shared/link/catalog.ts`; `requestChange` in `src/controller/transport/workspace-link.ts`
- Quote: "In `catalog.ts`, add the optional field `statusInterface` (text) to the parameters of `term.open`, and the optional field `runId` to its answer." and "adds its `env` to the process and `runId` to the answer"
- Problem: The existing answer of `term.open` is `changeAnswerSchema` (`{ state: "done", result: ... }`), and `requestChange` returns only `result`. If `runId` is put on the answer envelope, the controller loses it and `workspace-link.ts` (not in Files) must change; if it is put in `result`, the answer schema statement in step 1 and T09 step 2 ("the `runId` of the answer of `term.open`") must say so.
- Options: (a) `runId` is an optional field of the `result` object (with `TerminalDetails`), and the `term.open` catalog answer schema is narrowed to accept `result: { ...terminalDetails, runId?: string }`; (b) `runId` is an optional field of the change answer envelope, and T05/T09 also change `change-answer.ts`/`workspace-link.ts` to keep it
- Proposal: a, because `requestChange` and all controller callers already use the `result` object, and T05's Files do not include `workspace-link.ts` or `change-answer.ts`; the T09 controller can then read `runId` from the result.
- Evidence: `src/shared/link/catalog.ts` lines 190-193 use `answer: changeAnswerSchema`; `src/controller/transport/workspace-link.ts` lines 629-643 return `parsed.data.result` and drop other envelope fields.
- Status: open

## M3-S3 question 11 The cause text written when a hook is ignored is not given

- Task: M3-S3-T06b
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T06b steps 1 and 3; `handleHook` and `AgentRuns.onGuestLine`
- Quote: "A different or an absent `runId` calls `onIgnored` one time with a cause that does not contain the body." and "`onIgnored` writes the cause to standard error."
- Problem: The card fixes only that the cause does not contain the body; the exact sentence written to standard error is user-visible and no specification text gives it. A test in this sprint does not assert it, but later work and the Done when row ("No body of an event is in a log") depend on the text.
- Options: (a) `The hook has run identifier <runId>, not the present run <runId>.` for a different run and `The hook has no run identifier.` for an absent one; (b) another exact pair of sentences
- Proposal: a, because each names the problem to a person and contains no body of the event.
- Evidence: no text for ignored hooks exists in `docs/specs/agents/agent-status.md` section 4.3 or in `src/`; the card only requires the cause not to contain the body.
- Status: open

## M3-S3 question 12 readGenericEvent gives no validation rule for a missing or non-string event field

- Task: M3-S3-T07
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T07 steps 2 and 3; `readGenericEvent` in `src/supervisor/agent-status/generic.ts`
- Quote: "An unknown word, or a field with a wrong type, gives `not-readable` with the cause `The event <word> is not known.` or `The event <word> is not complete.` An absent `background` counts as 0."
- Problem: For a text that is JSON but not an object, or an object whose `event` field is absent or not a string (the test gives `{"event":5}`), `<word>` does not exist. The card also does not say which other fields are required for each event name or whether unknown extra fields are refused.
- Options: (a) a non-object or an `event` field that is not a string gives `not-readable` with `The event <word> is not complete.` where `<word>` is `String(value)` for a present value and `missing` when absent; the required fields are those of `SignalData`, with `background` and `text` optional; extra fields are ignored; or (b) another exact rule
- Proposal: a, because it keeps the card's two cause templates, fixes a value for every input, and follows the fields that `SignalData` already declares.
- Evidence: `{"event":5}` is required by the test `AST-18: the generic adapter reads each event name` to give `not-readable`, and step 3 gives only the two templates with `<word>`.
- Status: open

## M3-S3 question 13 The 32-hex run identifier of T05 does not fit the agentRunKind schema's 10-hex ShortId

- Task: M3-S3-T08b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T08b step 5 and test `AST-7: state has the exit code`; M3-S3-T05 step 5; `src/shared/records/runs.ts` lines 6-12
- Quote: T05 step 5: "`open` makes a new `AgentRun` whose identifier has 32 hexadecimal digits of the `IdSource`"; T08b step 5: "write a record of `agentRunKind` with the workspace, the `runId` ..."; source `agentRunSchema`: `runId: ShortId` (10 of `0-9a-f`)
- Problem: `Store.put` validates the record with `agentRunSchema` and refuses a 32-hex `runId` as `invalid`, so the record write and AST-7's `endedAt` check fail. Neither T05's nor T08b's Files include `src/shared/records/runs.ts` to widen the schema.
- Options: (a) change `AgentRunRecord.runId` in `src/shared/records/runs.ts` from `ShortId` to `LongId` (32 hex) and add that file to T08b's Files, because the supervisor makes the run identifier without a controller request as data-model section 4 says for long identifiers; (b) keep the schema and make T05 use a 10-hex `newShortId`
- Proposal: a, because T05 specifies 32 hexadecimal digits and the supervisor makes the value independently, while the current source schema allowed only a controller short identifier.
- Evidence: `src/shared/records/runs.ts`: `runId: ShortId`; `src/shared/records/identifiers.ts`: `ShortId` is `^[0-9a-f]{10}$` and `LongId` is `^[0-9a-f]{32}$`.
- Status: open

## M3-S3 question 14 WorkspaceStatus has no way to get the Clock of the link

- Task: M3-S3-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T08b Files and step 2; `WorkspaceStatus` constructor in `src/controller/transport/workspace-status.ts`
- Quote: "Add `agent()`: this object after `agentStatusSchema`, with `receivedAt` from the `Clock` of the link" and Files do not include `src/controller/transport/workspace-link.ts`
- Problem: `WorkspaceStatus` currently takes only `{ onBadEvent? }`, and the existing link creates it without a clock (or does not create it at all in the present source). T08b's Files cannot change `workspace-link.ts` so the link cannot pass its `Clock`, yet AST-2 requires `receivedAt` of the `TestClock`.
- Options: (a) add an optional `clock?: Clock` to the `WorkspaceStatus` constructor (default `systemClock`) and add `workspace-link.ts` to `Files` so the link passes its `deps.clock`; (b) keep the constructor and add a `clock` parameter to `agent(receivedAt)`? (but the Gives signature has no parameter); (c) use `systemClock` always
- Proposal: a, because the link already has a `Clock` in `LinkDeps` and tests can pass `TestClock` to the same constructor while production and link tests use the link's clock.
- Evidence: `src/controller/transport/workspace-status.ts` lines 78-80: `constructor(options?: { onBadEvent?: (name: string) => void })`; `src/controller/transport/workspace-link.ts` line 115 has `private readonly stateEvents = new StateEventReader()` and no `WorkspaceStatus`.
- Status: open

## M3-S3 question 15 The startedAt and endedAt values of the agentRun record are not given

- Task: M3-S3-T08b
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T08b steps 5 and 6
- Quote: "After its answer, write a record of `agentRunKind` with the workspace, the `runId`, the `harness` and the `model` of its start settings, `harnessVersion: \"not known\"` and `startedAt`." and "`noteAgentEnd` ... writes `endedAt` into this record if `agent()` has the state `exited`."
- Problem: `AgentRunRecord.startedAt` is a required Timestamp, but the `term.open` answer gives only a `runId` (T05 step 1); the card does not say whether `startedAt` is the controller's time of the answer or a supervisor time, nor which clock gives `endedAt`. A controller clock and a host clock can differ (agent-status section 4.6).
- Options: (a) both values are `controller.clock.now()` at the moment the answer arrives and at the moment `noteAgentEnd` observes `exited`; (b) `startedAt` comes from the supervisor (add it to the `term.open` answer) and `endedAt` is the controller's time; (c) another exact source
- Proposal: a, because the controller writes this record, `Clock` is the controller's only clock in hand, and the card's test only requires `endedAt` to be present and time limits are not exact.
- Evidence: `src/shared/records/runs.ts` requires `startedAt: Timestamp`; T05 step 1 lists only `runId` as added to the `term.open` answer.
- Status: open

## M3-S3 question 16 AgentContext drops the signal that runAgentStep and openAgentTerminal use

- Task: M3-S3-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T09 Gives (`AgentContext`, `startAgent`, `launchAgent`) and step 2; `src/controller/lifecycle/agent-start.ts`
- Quote: "`AgentContext = Pick<StartContext, \"workspaceId\" | \"deps\" | \"hello\">`" and "let `runAgentStep` and `openAgentTerminal` take an `AgentContext`"
- Problem: Both functions use `context.signal` for `interrupted()`, the 500/1000 ms wait ticks and `waitForAgentEnd`. `AgentContext` has no `signal`, and `startAgent(controller, workspace, options?)` has no signal parameter, so `agentStepOf` cannot pass the start's `StartContext.signal` and `launchAgent` cannot pass the signal from `WorkspaceLocks.run`. Removing those checks changes cancellation behavior, but the card does not say to remove them.
- Options: (a) add `signal: AbortSignal` to `AgentContext`, give `startAgent` a signal (or read it from `options`/an added parameter) from `agentStepOf`'s `StartContext` and from `launchAgent`'s lock, and pass it to `runAgentStep`/`openAgentTerminal`; (b) keep `AgentContext` without `signal` and use a never-aborted signal (`new AbortController().signal`) in both functions
- Proposal: a, because a start must still stop at an interruption and `WorkspaceLocks.run` and `StartContext` both supply a signal.
- Evidence: `src/controller/lifecycle/agent-start.ts` uses `context.signal` at lines 40, 49, 114, 129, 147, 177, 190, 198, 210, 254, 285, 300, 331, 348, 363, 377, 391, 414, 419, 442.
- Status: open

## M3-S3 question 17 launchAgent cannot see a running agent terminal before a link is open

- Task: M3-S3-T09
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T09 steps 3 and 5; `statusOf` in `src/controller/components/workspace-access.ts`
- Quote: "An agent terminal whose process runs gives `agent_runs`. Then it calls `startAgent` with its options."
- Problem: `statusOf` gives `ABSENT` without an open link (M3-S1-T08c), and `startAgent` is the function that calls `links.connect`. If a controller restarts while an agent runs, the link is closed; `launchAgent` would not see the running agent from `statusOf` and could call `startAgent`, which opens a link and starts a second agent, violating LFC-15.
- Options: (a) `launchAgent` calls `links.connect` first (inside the lock) and checks the `hello.terminals` list for a running agent terminal, then passes that `hello`/link to `startAgent`; (b) keep `statusOf` and treat `ABSENT` as `workspace-no-answer` or `agent_runs` instead of allowing a start
- Proposal: a, because the supervisor keeps each running terminal in its `hello` list (lifecycle section 4.7) and `links.connect` is the only source of that list before a link is open.
- Evidence: `src/controller/components/workspace-access.ts` returns `ABSENT` when `openLink` finds no open link; `src/controller/lifecycle/workspace-links.ts` `connect` sends `hello` and returns `terminals` in `HelloAnswer`.
- Status: open

## M3-S3 question 18 HarnessObject has no decided values for an entry of refused

- Task: M3-S3-T10
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T10 step 5 and Gives `HarnessObject`
- Quote: "`type HarnessObject = { id: string; name?: string; structuredSource: boolean; terms: boolean; refused?: { element: string; cause: string } }`" and "one entry for each harness of `list()` and for each entry of `refused`. `structuredSource` and `terms` come from `checkForPerson`."
- Problem: A `refused` entry has no `KnownHarness` and no `status`, so `checkForPerson` cannot be called for it; the card does not say what `structuredSource`, `terms` and `name` are for such an entry.
- Options: (a) for a refused entry use `id` of the refused item, no `name`, `structuredSource: false`, `terms: false`, and `refused: { element, cause }`; (b) another fixed set of values
- Proposal: a, because a refused definition has no usable definition to pass to `checkForPerson`, and the client needs the refused element and cause without claiming a structured source or terms.
- Evidence: `HarnessSet.refused` is `{ id: string; element: string; cause: string }[]`; `checkForPerson` takes `KnownHarness`, and `HarnessObject` has no optional `structuredSource` or `terms`.
- Status: open

## M3-S3 question 19 The cause text inside the orchestrator refusal message is not given

- Task: M3-S3-T10
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T10 step 2
- Quote: "The message is `The harness <id> cannot be used by an orchestrator: <cause>.`"
- Problem: The card names three cause words in the return type (`no-structured-source`, `no-status-fixtures`, `not-built-in`) but does not say whether `<cause>` is that word or a sentence. This message goes to a person through `harness-not-available`.
- Options: (a) `<cause>` is the reason word, for example `The harness shell cannot be used by an orchestrator: no-structured-source.`; (b) `<cause>` is a sentence per reason (give the three sentences)
- Proposal: a, because the card already gives the three exact words as the reasons and names no other sentences.
- Evidence: `checkForOrchestrator` Gives has reasons `"no-structured-source" | "no-status-fixtures" | "not-built-in"`; the test only asserts the substring `cannot be used by an orchestrator`.
- Status: open

## M3-S3 question 20 The demonstration cleanup names objects of this controller by a label that does not exist

- Task: M3-S3-T11
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T11 step 5; docs/specs/interfaces/data-model.md table 11
- Quote: "remove the containers, volumes and networks with the label `manamurl.managed=1` of this controller"
- Problem: Table 11 has no label that identifies the controller; `manamurl.managed=1` marks every Manamurl object on the host, and `manamurl.workspace` and `manamurl.project` identify the demo's workspace and project. A script that removes only by `manamurl.managed=1` can delete another controller's objects, while no rule chooses the filter for the repository volume.
- Options: (a) track the workspace identifiers and project identifier from `ls --json` and the `project add` answer, and remove objects with `manamurl.managed=1` plus `manamurl.workspace` of those workspaces (containers, workspace volumes and networks) and `manamurl.project` of the demo (repository volume); (b) filter only `manamurl.managed=1` and rely on a host with no other controller
- Proposal: a, because it removes exactly the objects that the script made and also covers the repository volume by its project label.
- Evidence: `docs/specs/interfaces/data-model.md` table 11 lists `manamurl.managed`, `manamurl.workspace` and `manamurl.project`, and no controller label.
- Status: open

## Order

### (a) Cards that need a name, file or behavior of a card not in their `Depends on` or `Uses`

- M3-S3-T03 needs M3-S3-T02b's behavior (`e2e-target.ts` writes the scripted definition for each target home); it is reachable only through T03 -> T02d -> T02c -> T02b.
- M3-S3-T03b needs M3-S3-T02c's `AgentCommands` (`files`, `statusInterface`) and M3-S3-T02d's `agent-start.ts` changes (`writeAgentFiles`, `openAgentTerminal`) because it edits that file; both are reachable only through T03.
- M3-S3-T08b needs M3-S3-T03b's changes in `src/controller/lifecycle/agent-start.ts` (the schedule adds same-file ordering) and M3-S3-T02c's `AgentCommands.statusInterface`/`runId` (only transitive).
- M3-S3-T09 needs M3-S3-T03b's `agent-start.ts` changes (same file, not in `Depends on` or `Uses`) and M3-S3-T08b's `agent-start.ts`/status changes (reachable through T08c -> T08b, but T08b is not named).
- M3-S3-T09b needs M3-S3-T03b's changes in `tests/e2e/agent.test.ts` (same file; T08c is transitive through T09, T03b is not).
- M3-S3-T10 needs M3-S3-T08b's changes in `src/shared/api/state.ts` and `src/controller/server-interface/state.ts` (reachable through T09 -> T08c -> T08b; T08b is not named).
- M3-S3-T10b needs M3-S3-T09b's change in `src/cli/commands/workspaces.ts` (same file; the schedule adds same-file ordering, but T09b is not in `Depends on` or `Uses`).

### (b) `Depends on` entries that no name, file or behavior needs

- M3-S3-T02c -> M3-S3-T02b: T02c uses only `KnownHarness` from T01; it does not use `buildScripted`, `SCRIPTED` or `writeScriptedDefinition`. It could start after T01.
- M3-S3-T04 -> M3-S3-T03b: T04 uses T03's `startScriptedWorkspace`, T02b's `buildScripted`/`writeScriptedDefinition`, T02c's `makeAgentCommands` and T01's `loadHarnesses`; it uses no behavior of T03b and has no common file with T03b. It could start after T03.
- M3-S3-T05 -> M3-S3-T03: T05 uses only M2 link/supervisor pieces and its own new files; it needs no name or file of T03 and can be built at the same time as T03.
- M3-S3-T06 -> M3-S3-T05: T06 uses `SUPERVISOR_WORDS` from M2 and its own agentcmd files; it needs no name, file or behavior of T05 and can be built at the same time as T05.
- M3-S3-T08b -> M3-S3-T08: T08b uses T05's `AgentStatus`/schema and the `agent-start.ts` changes of T03b/T02c, not `AgentRun.hook`/`machine` from T08; its files do not overlap T08's files. It could start after T03b and T05, at the same time as T08.
- M3-S3-T09 -> M3-S3-T08c: T09 uses no CLI column or `agentText`; it needs T08b's state data and the `agent-start.ts` changes, so it could run at the same time as T08c after T08b.
- M3-S3-T10 -> M3-S3-T09: T10 uses T01's `KnownHarness`/`HarnessSet` and the M3-S2 handlers; it uses no `agent.launch` behavior of T09. Its `lifecycle/calls.ts` edit is separate from T09's handler addition, so it could run at the same time as T09.

### (c) Files that several cards of this sprint change

- `src/controller/components/start-controller.ts` (T01, T01b, T03, T08b): T01 and T01b change the same lines (the harness load and where it is placed before the project service); T03 changes the `agent` default line; T08b adds the `noteAgentEnd` subscriptions in separate lines.
- `src/controller/lifecycle/agent-start.ts` (T02c, T02d, T03b, T08b, T09): T02c, T02d and T08b change the same `openAgentTerminal` lines (terminal identifier, write files before the mark, `statusInterface` and the agent-run record); T03b and T09 change the same `runAgentStep`/`setAgentStartMark` lines (setup notice and the returned run id), and T09 changes the signatures of both functions.
- `src/controller/lifecycle/agent-start.test.ts` (T02c, T02d, T03b): T02c changes existing test literals/expectations; T02d and T03b add new tests at separate lines.
- `src/controller/harnesses/start-agent.ts` (T03, T09): T09 changes the body of `agentStepOf` created by T03 and adds `startAgent`/`launchAgent`; the `agentStepOf` lines are changed by both.
- `src/controller/harnesses/start-agent.test.ts` (T03, T09): T03 creates the file and T09 adds four tests; the test additions are separate, with shared imports at the top.
- `tests/e2e/agent.test.ts` (T03, T03b, T08c, T09b): each card adds separate test blocks; imports and shared helpers at the top are changed by several of them.
- `src/supervisor/agent-status/agent-run.ts` (T05, T06b, T08): T05 creates the class, T06b adds `onGuestLine`, and T08 changes the same `onGuestLine` accept callback and the `AgentRun` constructor/status/hook lines.
- `src/supervisor/agent-status/agent-run.test.ts` (T05, T08): T05 creates the file with four tests; T08 adds three tests at separate lines, with shared helpers at the top.
- `src/shared/api/state.ts` (T08b, T10): T08b changes the `Workspace` `agent` type; T10 adds `HarnessObject` and the `harness` list to the state schema; these are separate additions, but both touch the state schema area.
- `src/controller/server-interface/state.ts` (T08b, T10): T08b fills `agent` in `workspaceObject`; T10 adds the `harness` objects to the state handler; largely separate functions/lines.
- `src/cli/commands/workspaces.ts` (T08c, T09b, T10b): T08c adds the `AGENT` column in `ls`; T09b adds the `launch` command; T10b adds the notice in `new --harness`; these are separate lines.
- `src/controller/lifecycle/calls.ts` (T09, T10): T09 adds the `agent.launch` handler; T10 changes the existing `workspace.create` handler; these are separate handler lines.
