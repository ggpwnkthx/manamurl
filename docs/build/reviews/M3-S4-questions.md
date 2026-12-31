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

## M3-S4 question 3 dropSource has a now parameter but no rule for since and the other fields

- Task: M3-S4-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T04 step 5 and Gives dropSource
- Quote: "`dropSource(state: MachineState, source: \"event\" | \"record\", cause: string, now: number): MachineState`" / "It removes the newest signal of this source and all `prompts`. The state then comes from the newest signal of the other source. Without one, it is `unknown` with the source `none` and the cause of the source that stopped (AST-26)."
- Problem: The signature has a `now` value that the step never uses, and the step does not give `since`, the `message` or the weak-source fields after the source is dropped. Without a rule, a dropped source can keep an old age or cause, and with the other source the age must come from that signal's `at` or from `now`.
- Options: (a) with the other source, rebuild the state from its newest signal with `since` equal to that signal's `at`, remove `cause` and `message`, and clear `prompts`, `activeSince` and `lastOutput`; without one, give `unknown` with source `none`, `since: now`, the given `cause`, and the same cleared fields other than `event`/`record` (b) keep all fields except the dropped signal and set `since` to `now` in both cases
- Proposal: (a), because AST-26 says the state comes from the other source and section 4.6 says the age is the time after the last signal that agrees with the state; `now` is then the start of `unknown` when no structured source is left.
- Evidence: `MachineState` has `since`, `message?`, `activeSince?` and `lastOutput?`; M3-S4-T04 step 5 names only the removed signal and prompts.
- Status: open

## M3-S4 question 4 The warn log entry of a stopped status source has no event, message or code

- Task: M3-S4-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T05 step 3
- Quote: "Write each new notice one time to the log with the level `warn`, the workspace and the cause."
- Problem: Diagnostics table 1 requires `event`, `message` and `code` in addition to `level`, `workspace` and `cause` at level `warn`; the card gives none of these three texts. Two implementations can log the same notice with different searchable names.
- Options: (a) `{ level: "warn", event: "agent.source_stopped", message: "The status of the agent is less certain.", workspace: <workspaceId>, code: "agent-status-source-stopped", cause: <the notice cause> }` (b) another set of exact event, message and code
- Proposal: (a), because one event name covers both stopped sources and the message matches the sentence of the notice; the code is a fixed lowercase name as table 1 of Diagnostics asks.
- Evidence: `docs/specs/quality/diagnostics.md` section 4.2 table 1 rows `event`, `message` and `code`; `LogInput` in `src/shared/log/log-entry.ts` requires `event` and `message`.
- Status: open

## M3-S4 question 5 Making statusTested required in AgentCommands changes files that Files does not name

- Task: M3-S4-T05b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T05b Files and step 2
- Quote: "- Files: change `src/shared/link/catalog.ts`; change `src/controller/lifecycle/agent-start.ts`; change `src/controller/lifecycle/agent-start.test.ts`; change `src/controller/harnesses/start-command.ts`; change `src/controller/harnesses/start-command.test.ts`" / "In `agent-start.ts`, add `statusTested: boolean` to `AgentCommands`, and send it in each `term.open` of an agent."
- Problem: `AgentCommands` is a required-field type constructed as object literals in many source files that Files does not name, so making `statusTested` required makes `bun run check` fail in those files. Examples are `src/controller/lifecycle/after-takeover.test.ts`, `interrupted-start.test.ts`, `lost-answer.test.ts`, `reconcile.test.ts`, `restart.test.ts`, `src/controller/nested-engine/start-engine.test.ts`, `src/testing/e2e-lifecycle.ts`, `src/testing/lifecycle-bench.ts`, the `tests/e2e/*.test.ts` files of M2 and the `scripts/demo/m2.ts` and `scripts/dev/demo-*.ts` files.
- Options: (a) permit this card to change each file that constructs an `AgentCommands` literal only to add `statusTested` (false for the M2 agent commands, true where the commands come from a harness with complete fixtures or the generic interface), and list those files in Files (b) make `statusTested` optional with an absent value counting as false (but Gives and step 2 ask for a required boolean)
- Proposal: (a), because Gives and step 2 require the boolean on the type, and adding the field to the old literals changes no test assertion; the same files also need the `files` field that M3-S3-T02c adds.
- Evidence: `grep -rn 'AgentCommands' src tests scripts` lists the literals; the current type in `src/controller/lifecycle/agent-start.ts` has four required members and those files give exactly those four.
- Status: open

## M3-S4 question 6 Making statusTested required in AgentRunOptions changes the T04 test file that Files does not name

- Task: M3-S4-T05c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T05c Files and Gives AgentRunOptions
- Quote: "- Files: change `src/supervisor/agent-status/machine.ts`; change `src/supervisor/agent-status/machine.test.ts`; change `src/supervisor/agent-status/agent-run.ts`; change `src/supervisor/agent-status/agent-run.test.ts`" / "`type AgentRunOptions = { runId: string; terminal: string; clock: Clock; statusInterface?: string; statusTested: boolean; onChange(status: AgentStatus): void; screen(): string[]; lastInputAt(): number | undefined }`"
- Problem: M3-S4-T04, which comes before this card, creates `AgentRun` objects in `src/supervisor/agent-status/source-watch.test.ts` with the `AgentRunOptions` of M3-S4-T02b, which has no `statusTested` member. After this card makes `statusTested` required, that test file no longer type-checks and it is not in Files.
- Options: (a) permit this card to change `src/supervisor/agent-status/source-watch.test.ts` only to add `statusTested: true` to each `AgentRun` construction, and list it in Files (b) make `statusTested` optional in `AgentRunOptions` with absent counting as false
- Proposal: (a), because Gives writes `statusTested: boolean` and step 3 depends on an explicit value; the two T04 tests need the normal untrusted false? no, they test a structured event and record state, so `statusTested: true` keeps their assertions.
- Evidence: M3-S4-T04 test `AST-26: after a stop only the other source counts` and `AST-26: without a structured source left the state is unknown` construct an `AgentRun`; `AgentRunOptions` from M3-S4-T02b has `{ runId, terminal, clock, statusInterface?, onChange, screen, lastInputAt }`.
- Status: open

## M3-S4 question 7 M3-S4-T06 changes MachineState but its Gives line does not list the new field

- Task: M3-S4-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T06 Gives and step 2
- Quote: "let `prompts` keep its sequence, and keep the texts in a new optional field `promptTexts: Record<string, string>` of `MachineState`."
- Problem: The card changes the exported type `MachineState` in `src/supervisor/agent-status/machine.ts`, but its Gives line lists only `DETAIL_LIMIT` and `limitDetail`. The plan's registry of names and the types that later cards see therefore keep the old `MachineState` without `promptTexts`, and the card rules say a card cannot change its Gives line.
- Options: (a) add the new `MachineState` signature with `promptTexts?: Record<string, string>` to the Gives line of M3-S4-T06 (b) keep the prompt texts in a private side table in `machine.ts` so `MachineState` does not change
- Proposal: (a), because `step` is a pure function over `MachineState` and must keep the prompt identifier and its text together; a side table would have no entry in the pure state and could leak between tests.
- Evidence: M3-S3-T07 gives `MachineState` without `promptTexts`; M3-S4-T01 and M3-S4-T03 list each changed `MachineState` signature in Gives.
- Status: open

## M3-S4 question 8 T07 changes noteAgentEnd in agent-start.ts, which Files does not name

- Task: M3-S4-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T07 Files and step 5
- Quote: "- Files: create `src/controller/agent-status/receive.ts`; ... change `src/controller/components/start-controller.ts`; change `src/supervisor/agent-status/agent-run.ts`; change `tests/e2e/agent.test.ts`" / "The state of the controller, `noteAgentEnd` and the notices then use `lastAgentStatus` in place of `agent()`."
- Problem: `noteAgentEnd` is in `src/controller/lifecycle/agent-start.ts`, which is not in the Files line of M3-S4-T07, and it currently calls `agent()` of `statusOf` from M3-S3-T08b. The card asks that it use `lastAgentStatus` instead, which cannot be changed in a file outside Files.
- Options: (a) add `src/controller/lifecycle/agent-start.ts` to the Files of M3-S4-T07 and change `noteAgentEnd` only from `statusOf(...).agent()` to `lastAgentStatus(workspaceId)` (b) leave `noteAgentEnd` on `statusOf(...).agent()` and only change the state and notices
- Proposal: (a), because AST-34 and step 5 want one place, `receiveStatus`, to accept status data, and `noteAgentEnd` must see the checked status with its `receivedAt` from the same source as the state.
- Evidence: `grep -n 'noteAgentEnd' src/controller/lifecycle/agent-start.ts` shows the definition in that file; M3-S3-T08b Files names `src/controller/lifecycle/agent-start.ts`.
- Status: open

## M3-S4 question 9 subscribe and receiveStatus have no logger for an exception of a listener

- Task: M3-S4-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T07 step 4 and Gives subscribe
- Quote: "Export `lastAgentStatus`, which gives `ABSENT` before the first status, and `subscribe`, whose result removes the listener. An exception in one listener goes to the log, and the others are called."
- Problem: `receive.ts` has no logger parameter or `Logger` in its Given signatures or Uses, and controller code may not use `console` (rule R8). Thus the required log entry has no logger and no event, message, code or request fields.
- Options: (a) add an exported setup function `setStatusLogger(logger: Logger): void` to `receive.ts` that `startController` calls with its logger, and log `{ level: "error", event: "agent.status_listener_failed", message: "A status listener failed.", code: "internal-error", cause: <text of the error> }` for each throw (b) change `subscribe(listener, onError?)` or `receiveStatus` to take a logger parameter (c) another way to log
- Proposal: (a), because `subscribe` is used by M4-S1 without a logger and `receiveStatus` has a fixed Gives signature; one controller has one logger and its start sets it, as other controller parts get theirs at start.
- Evidence: `LogInput` requires `event` and `message`; diagnostics table 1 requires `code` and `cause` at level `error`; `scripts/check-rules.ts` R8 refuses `console.` outside cli, agentcmd, scripts and tests.
- Status: open

## M3-S4 question 10 receiveStatus gives no rule for most fields of AgentStatus and for the source after a bad state or age

- Task: M3-S4-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T07 step 2
- Quote: "A state that is not in `AGENT_STATES` gives `unknown`. `ageMs` must be a number from 0 to 31536000000; else use 0 and the state `unknown`. `background` must be an integer from 0 to 10000, else leave it out. `message` and `cause` go through `limitDetail`."
- Problem: The card says `receiveStatus` checks each value and is the only place that accepts an AgentStatus, but it gives no check or result for `source`, `stopped`, `exitCode` and `signal`, no result for a non-string `message` or `cause`, and no `source` value when the state or `ageMs` is invalid. A status with `state: "bad"` could keep `source: "event"` or become `source: "none"`; both are possible under the text.
- Options: (a) check `source` is one of the `StatusSource` values (else `none`), `stopped` is an array of only `"event"` and `"record"` (else leave out), `exitCode` is an integer from 0 to 255 (else leave out), `signal` is a nonempty string (else leave out), a non-string `message` or `cause` is left out, and a bad `state` or `ageMs` keeps a valid `source` if there is one and otherwise uses `none` (b) another set of checks and fallbacks
- Proposal: (a), because those are the fields and types of M3-S3-T05 `AgentStatus`, a bad value of one field must not remove a good source, and `unknown` with a known source still tells a reader which source disagreed; `none` states that no source is known.
- Evidence: `AgentStatus` in M3-S3-T05 has `source`, `stopped`, `exitCode` and `signal`; `Source` is `"process" | "event" | "record" | "activity" | "screen" | "none"`; M3-S3-T08b uses `agentStatusSchema` before T07, and T07 does not say which schema checks remain.
- Status: open

## M3-S4 question 11 agentView for an unreachable workspace does not say which other status fields stay

- Task: M3-S4-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T08 step 3
- Quote: "If `shown` of the workspace in `viewsOf` is `unreachable`, give `state: \"unknown\"`, the source `none`, the cause `The workspace does not answer.`, `lastKnown` with the last state, and its age (AST-40)."
- Problem: An `AgentView` is an `AgentStatus`, so it also has `message`, `background`, `exitCode`, `signal` and `stopped`. The step replaces the state, source and cause and adds `lastKnown`, but does not say whether the old message, background count, exit code, signal and stopped sources stay on an unreachable view. A person can see those fields and a reader can use them.
- Options: (a) keep `receivedAt` and the computed `ageMs`, set `lastKnown` to the last state, and leave out `message`, `background`, `exitCode`, `signal` and `stopped` (b) keep every field of the last status and change only `state`, `source`, `cause` and `lastKnown`
- Proposal: (a), because table 4 of Agent status gives a client for `unknown` only the cause, the last known state and its age, and an old message or exit code of an unreachable workspace would show stale data as present.
- Evidence: `docs/specs/agents/agent-status.md` table 4 row `unknown`; `AgentStatus` in M3-S3-T05 has the five optional fields; M3-S4-T08 Gives `AgentView = Omit<AgentStatus, "runId"> & { runId: string; lastKnown?: AgentState }`.
- Status: open

## M3-S4 question 12 The exact agentText form without a source or an age is not given

- Task: M3-S4-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T08b step 1
- Quote: "In `agent-column.ts`, let `agentText` give `unknown (last: <lastKnown>, <age>)` for a view with `lastKnown`. A view without a source or an age gives `not known` in its place, and never `0 s`."
- Problem: "in its place" does not give the exact complete string for the cases, for example `unknown (not known, 3 h)`, `unknown (event, not known)` or `unknown (last: working, not known)`. The existing `agentText` of M3-S3-T08c always writes `<state> (<source>, <age>)`, and a test or a person needs one exact text.
- Options: (a) write the word `not known` in the place of each missing part inside the parentheses, as `unknown (not known, not known)`, `idle (event, not known)` and `unknown (last: working, not known)`, and keep the rest of M3-S3-T08c unchanged (b) another exact form
- Proposal: (a), because it keeps the existing form of M3-S3-T08c, puts the fixed word `not known` of the glossary in the missing slot, and never prints `0 s`.
- Evidence: M3-S3-T08c step 1 gives `<state> (<source>, <age>)`; `AgentStatus` has required `source` and `ageMs`, so missing values can only come from old or damaged state data.
- Status: open

## M3-S4 question 13 AgentNotices has no Given member that takes a view, a parent workspace or an OrchestratorNews

- Task: M3-S4-T08c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T08c Gives and steps 1 to 3
- Quote: "`OrchestratorNews` ... Its stand-in in this sprint is a list in memory in `AgentNotices`." / "If `agentView` of a workspace gives `unknown` ... make one notice ... If the workspace object has the field `parentId`, whose agent is an orchestrator, give the notice to `OrchestratorNews.add` and not to `list()`."
- Problem: The card changes `notices.ts` and `notices.test.ts` but its Gives line gives no new method on `AgentNotices` and no way to give it a workspace view, a test `OrchestratorNews` or a parent workspace. `AgentNotices` from M3-S4-T05 has only `onStatus(workspaceId, status)` and `list()`, and its constructor has only `{ logger, clock }`; the test cannot inject the `OrchestratorNews` object that it counts.
- Options: (a) add to `AgentNotices` a constructor option `news?: OrchestratorNews`, a method `onView(workspaceId: string, view: AgentView, parentIsOrchestrator: boolean): void`, and a method `add(workspaceId, notice)` that implements `OrchestratorNews` for the in-memory stand-in; `onView` tracks the first time of `unknown` for the run and makes the notice (b) put the check in a separate exported function that takes `AgentNotices`, `OrchestratorNews`, the view and the parent flag
- Proposal: (a), because the card says the stand-in is a list in memory in `AgentNotices`, and `onView` lets the test pass 240000 ms unknown, one idle and 240000 ms unknown without a controller; the parent flag is decided by the caller that has the workspace records.
- Evidence: M3-S4-T05 Gives `class AgentNotices { constructor(deps: { logger: Logger; clock: Clock }); onStatus(workspaceId: string, status: AgentStatus): void; list(): AgentNotice[] }`; M3-S4-T08c Gives lists only `UNKNOWN_LIMIT_MS` and `OrchestratorNews`.
- Status: open

## M3-S4 question 14 The 10000 ms examination loop has no owner, start, stop or task name

- Task: M3-S4-T08c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T08c step 4 and Uses runBackgroundTask
- Quote: "The next notice for the same run can come only after a known state. Examine each workspace each 10000 ms on the `Clock`, in `runBackgroundTask` of the controller."
- Problem: The card does not say which function starts the loop, who stops it when the controller stops, which name `runBackgroundTask` gets, or what the task returns so that a failure raises or ends a problem. `start-controller.ts` is in Files but has no Given function for this loop, and `Controller` has no reference to `AgentNotices` with the unknown-time state (M3-S4-T05 adds only the field).
- Options: (a) `startController` starts one `runBackgroundTask` named `"agent-status-unknown"` when it makes `AgentNotices`; its task sets one `clock.after(10000, tick)` timer, on each tick calls `onView` for each workspace of the store and returns `success(true)`, and the task timer is cancelled in `controller.stop()` (b) another start, name, stop and return
- Proposal: (a), because `runBackgroundTask` already logs a throw or failure as the problem `task:<name>` and keeps the controller alive, one timer cancels cleanly at stop, and every tick returns `success(true)` so no problem stays for the normal case.
- Evidence: `runBackgroundTask` in `src/controller/diagnostics/background.ts` takes `name` and a task that returns `Promise<Outcome<true>>`; its key is `task:${name}`; `startController` in `src/controller/components/start-controller.ts` makes and stops the controller fields.
- Status: open
