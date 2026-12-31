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
- Proposal: (a), because Gives writes `statusTested: boolean` and step 3 depends on an explicit value; the two T04 tests exercise structured event and record signals, so `statusTested: true` keeps their assertions.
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
- Evidence: `AgentStatus` in M3-S3-T05 has `source`, `stopped`, `exitCode` and `signal`; `StatusSource` is `"process" | "event" | "record" | "activity" | "screen" | "none"`; M3-S3-T08b uses `agentStatusSchema` before T07, and T07 does not say which schema checks remain.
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

## M3-S4 question 15 M3-S4-T09b adds onTurn to AgentRunOptions but does not give its type or list it in Gives

- Task: M3-S4-T09b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T09b Gives and step 1
- Quote: "In `agent-run.ts`, add the optional option `onTurn` to `AgentRun`. Call it one time for each `turn-end` that sets the state, with the `runId`, `at` and the `text` of the signal, or an empty text."
- Problem: The card changes `AgentRunOptions` and `AgentRun` in `agent-run.ts` but Gives lists only `recordTurn`; it also does not give the callback type or the order of its parameters. A later card (M3-S4-T10 uses `AgentRunOptions` from T05c) and a test that constructs `AgentRun` need the member name and signature.
- Options: (a) add the updated `AgentRunOptions` with `onTurn?: (turn: { runId: string; at: number; text: string }) => void` to Gives and name the object parameter in step 1 (b) pass the three values as three callback parameters in the order `runId, at, text`
- Proposal: (a), because Options objects in this sprint are named-field objects (`AgentRunOptions`, `AgentOpenParams`), and one `turn` object cannot be mixed up in order; the text is cut to its last 20000 characters before the call.
- Evidence: M3-S4-T05c Gives `AgentRunOptions` and `AgentRun`; M3-S4-T09b Files changes `src/supervisor/agent-status/agent-run.ts` but Gives only `recordTurn`.
- Status: open

## M3-S4 question 16 recordTurn gives no result for a refused or unanswered transact and no result for empty text

- Task: M3-S4-T09b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T09b step 3 and Gives recordTurn
- Quote: "It writes one record of `keptTextKind` in `Store.transact`: ... An empty text writes nothing."
- Problem: `recordTurn` returns `Promise<Outcome<true>>`, but the step gives no result when `Store.transact` gives `failure` with a `StoreRefusal` or `unknown`, and it does not say what an empty text returns. The listener in `start-controller.ts` also has no rule for what to do with a failure or unknown of `recordTurn`.
- Options: (a) an empty text returns `success(true)` without a transact; a `failure` of the transact gives `failure(reason, message, externalText)`; an `unknown` gives `unknown(cause, message, externalText)`; step 4 logs a non-success of `recordTurn` once with `{ level: "warn", event: "agent.turn_not_stored", message: "The final text of a turn was not stored.", workspace: <workspaceId>, code: "store-not-writable", cause: <result.message> }` and changes nothing else (b) another result mapping and listener action
- Proposal: (a), because conventions 5.1 requires `failure` and `unknown` to travel back unchanged, and `Store.transact` already gives both; `runBackgroundTask` cannot be used inside the `onStateEvent` listener, so a warn entry is the smallest report that keeps the text out of the log.
- Evidence: `Store.transact` signature from M0-S2-T04 in the Uses of T09b; `Outcome` in conventions 5.1; `LogInput` requires `event` and `message` and a `warn` entry needs `code` and `cause`.
- Status: open

## M3-S4 question 17 The 20000-character cut of a turn text does not say whether it counts code points

- Task: M3-S4-T09b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T09b step 1
- Quote: "Cut the text to its last 20000 characters. This limit is an addition to the specification."
- Problem: A JavaScript `slice` counts UTF-16 code units and can cut an astral character into a lone surrogate, while counting code points keeps each character. The card does not say which, and the analogous limit `limitDetail` in M3-S4-T06 explicitly counts code points so that no pair is cut.
- Options: (a) count code points (for example `Array.from(text).slice(-20000).join("")`) so that no character is cut (b) count UTF-16 code units and allow a cut pair
- Proposal: (a), because AST-32 already requires a cut not to damage a character and a lone surrogate is not well-formed text; the limit stays 20000 characters.
- Evidence: `docs/build/spec-gaps.md` row "Length of the turn text that the supervisor sends | the last 20000 characters | M3-S4-T09b"; M3-S4-T06 step 1 says "Count code points, so that no pair is cut."
- Status: open

## M3-S4 question 18 M3-S4-T10 adds recordPath to AgentRunOptions but its Gives line does not list the changed type

- Task: M3-S4-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T10 Gives and step 5
- Quote: "The path of the record is a new optional field `recordPath` of `AgentRunOptions`, which only the player sets."
- Problem: The card changes `AgentRunOptions` in `src/supervisor/agent-status/agent-run.ts`, but its Gives line lists only the fixture types and functions. Its Uses entry for `AgentRunOptions` is the M3-S4-T05c signature without `recordPath`, so the registry and later cards cannot see the new field.
- Options: (a) add the new `AgentRunOptions` signature with `recordPath?: string` to the Gives line of M3-S4-T10 (b) pass the record path another way without changing `AgentRunOptions`
- Proposal: (a), because step 5 names the field and `AgentRun` needs it to make its `RecordReader` read the player's temporary file; M3-S4-T09b also changes `AgentRunOptions` and needs the same Gives rule.
- Evidence: M3-S4-T05c Gives `AgentRunOptions = { runId: string; terminal: string; clock: Clock; statusInterface?: string; statusTested: boolean; onChange(status: AgentStatus): void; screen(): string[]; lastInputAt(): number | undefined }`; M3-S4-T10 Files changes `agent-run.ts` but Gives has no `AgentRunOptions`.
- Status: open

## M3-S4 question 19 playFixture does not say which AgentRun options and adapter it builds

- Task: M3-S4-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T10 step 4 and Gives playFixture
- Quote: "It makes a real `AgentRun` with a `TestClock` from 0, a temporary file as its record and a headless terminal as its screen. For each signal, it advances the clock to `at`: `event` calls `hook`, `record` appends the line, `output` writes to the terminal and calls `output`, and `exit` calls `ended`."
- Problem: The step does not give the `adapter` parameter's effect on the `AgentRun` options. `AgentRunOptions` requires `statusTested` and `statusInterface` decides whether events and the record are read at all; with `statusTested: false` every `idle` becomes `unknown` (M3-S4-T05c), and without `statusInterface: "generic"` every event and record line is ignored. It also does not say what `lastInputAt()` returns or that the record reader's asynchronous read is awaited after a record line.
- Options: (a) for `adapter: "generic"` use `statusInterface: "generic"`, `statusTested: true`, `terminal: "agent-fixture"`, `runId: "fixture"`, `recordPath` as the temporary file, `screen` from the headless terminal, `lastInputAt: () => undefined`, `onChange: () => {}`; after appending a record line advance to a multiple of 200 ms and wait for the reader timer so the line is processed before noting status; for another adapter value a later card adds its mapping (b) another set of fixed options and read step
- Proposal: (a), because `playFixture` must produce the states that the fixtures expect in `idle` (so trust is true) and read both structured sources (so the generic interface is selected), and the record reader reads only on its clock timer.
- Evidence: M3-S4-T05c step 3 masks `idle` when `statusTested` is false; M3-S3-T08 step 2 sets `unknown` when `statusInterface` is not `generic`; M3-S4-T01 step 3 reads the record each 200 ms on the `Clock`.
- Status: open

## M3-S4 question 20 changeLetters does not give the escape sequences it leaves unchanged

- Task: M3-S4-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T10 step 7
- Quote: "Export `changeLetters`: a copy in which each letter of `output` data becomes the next one of the alphabet, and `z` becomes `a`. Escape sequences, events and record lines stay the same."
- Problem: The card does not name the escape sequence grammar (CSI, OSC, other ESC forms), it does not say whether only lowercase `a` to `z` changes or capital letters too, and does not say what happens to bytes that are not letters or escape sequences. Two players can render different screens for the same fixture.
- Options: (a) change only ASCII lowercase `a` to `z` to the next letter; leave every other character, and copy each ANSI escape sequence as ESC followed by `[` and parameters and final byte, or ESC followed by `]` up to BEL or ST, or ESC followed by one byte, unchanged (b) another exact rule
- Proposal: (a), because the scripted harness and headless terminal emit lowercase command output and ANSI CSI/OSC escapes; shifting only lowercase letters keeps the escape sequences that position the cursor and style text, and any other byte stays as it is.
- Evidence: `docs/specs/agents/agent-status.md` AST-49 says "all letters of the screen text changed"; M3-S3-T02 scripted harness prints ANSI input field sequences `ESC ] 133 ; B BEL` and `ESC [ ? 2004 h`.
- Status: open

## M3-S4 question 21 The scripted harness --version text disagrees with conventions section 7 and does not name the file hashed

- Task: M3-S4-T11
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T11 step 1 against docs/build/conventions.md section 7
- Quote: "`--version` prints `scripted-` and the first 12 digits of the SHA-256 of the text of its program file, and ends." vs the table row "`--version` | prints the version of its package | M3-S4-T11"
- Problem: Conventions section 7 gives one meaning for `--version`, and the card gives a hash text that has no package. The card also does not say whether "its program file" is the source `src/testing/scripted-harness/main.ts` or the built single file in `seed`; the recorder starts the built file, so the two versions differ.
- Options: (a) keep the card's form `scripted-<first 12 hex digits of SHA-256>` and correct the conventions row with the person plus a row in `docs/build/spec-gaps.md`, defining the file as the built program text from `buildScripted` (b) keep the conventions row and print the product package version
- Proposal: (a), because AST-47 requires the version in a fixture to name the harness version that made it, and a hash of the built program distinguishes two builds while a fixed package version does not; the hash must be over the built program so the recorder and `samples.test.ts` compute the same value.
- Evidence: `docs/build/conventions.md` section 7 table row `--version`; M3-S4-T11 step 2 builds the program with `buildScripted` and starts it, and step 5 writes the text that `--version` printed into `version`.
- Status: open

## M3-S4 question 22 The recorder has no input script for the fourteen conditions

- Task: M3-S4-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T11 step 3 and step 4
- Quote: "Do each entry of `CONDITIONS` in a new run of the program. Save the events, the new record lines, the output and the exit code with their times after the start." / "`long-tool` uses `$ sleep 1`."
- Problem: Only `long-tool` gets a prompt or a directive. For the other thirteen conditions the card gives no prompt, key, or directive, and the scripted harness can make several conditions in more than one way (for example `permission` and `question` can only use `$ !ask`, `two-prompts` needs two `prompt-open` events, `interrupt` needs an interrupt, and `turn-end-background` needs a background process). Different recipes make different signals and expected states.
- Options: (a) list one exact prompt, key and directive for each condition in the card, using the scripted harness language of conventions section 7 and the hook command where a condition needs an event that has no directive (for example `ready`: start with `$ true` and wait for its end; `turn-end`: `$ echo hi`; `turn-end-background`: `$ sleep 2 &`; `permission` and `question`: `$ !ask go` with and without an answer; `answer-yes`: `$ !ask go`, key `y`; `answer-no`: `$ !ask go`, key `n`; `two-prompts`: a line that emits two `prompt-open` hooks then one `prompt-answer`; `interrupt`: `$ sleep 10` then 0x03; `signed-out`, `limited`, `failed`: `$ !fail signed-out x`, `$ !fail limited x`, `$ !fail failed x`; `exited`: `$ !exit 0`) (b) let the recorder choose the recipe in its own file without a card list
- Proposal: (a), because the fixture data must be reproducible from the card and different recipes make different `at` values and different `expected` states; a person should choose the exact recipe before the recorder is written.
- Evidence: `CONDITIONS` has 14 ids in M3-S4-T10 step 1; M3-S3-T02 gives the only directives `$ !ask` and `$ !exit`; conventions section 7 adds `$ !fail` and `$ !helper`.
- Status: open

## M3-S4 question 23 The expected list of a fixture has no rule for its times, sources and background values

- Task: M3-S4-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T11 step 5 against M3-S4-T10 ExpectedState
- Quote: "Write `expected` from `states` of `CONDITIONS` and never from the player."
- Problem: `ExpectedState` is `{ at: number; state: string; source: string; background?: number }`. The step gives the state values from `CONDITIONS` but not the `at` of each entry, the `source` (`event`, `record`, `activity`, `process` or `none`) or the `background` number. A fixture can have one entry or several, and `compareFixture` compares source and optional background.
- Options: (a) write one expected entry for each signal at whose time the state's permitted state is reached, with `at` equal to that signal's time, `state` the permitted state from `CONDITIONS`, `source` the source that the fixture's signal gives (`event` for an event signal, `record` for a record line, `process` for exit, `activity`/`screen` for output), and `background` equal to the `background` field of the `turn-end` event only when `CONDITIONS` has `background: true` (b) write one expected entry at the last signal time with the state and source of that last signal
- Proposal: (a), because each expected state then has the time of the signal that must produce it and the same source that a real run shows; the last-only form would miss a state that must hold between signals, and AST-48 needs the source compared too.
- Evidence: M3-S4-T10 Gives `ExpectedState = { at: number; state: string; source: string; background?: number }` and step 6 compares source and expected background; M3-S4-T11 step 5 gives only the state source.
- Status: open

## M3-S4 question 24 The quiet harness definition and its full PATH are not given

- Task: M3-S4-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T12 step 3 and M3-S4-T04 step 8
- Quote: "The harness of this project is a copy of the scripted definition with the identifier `quiet` and with `/home/agent/bin` first in `env.PATH`." / "add a second item `quiet` to the file `harnessDefinitions` of the target: a copy of the scripted definition with `/home/agent/bin` first in `env.PATH`."
- Problem: Neither card gives the complete value of `env.PATH`, and the scripted definition has no `PATH` member to put `/home/agent/bin` before; the container `PATH` comes from `images/workspace/Containerfile`. T12 also has no helper to write a second definition: `writeScriptedDefinition` is the only definition helper in its Uses and writes only the `scripted` item. Without a base `PATH`, the quiet harness cannot find `sh`, `bun` or `manamurl`.
- Options: (a) define the quiet item from the written `scripted` item with `id: "quiet"` and `env.PATH` equal to `/home/agent/bin:/home/agent/.local/bin:/opt/manamurl/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`, write both items to `harnessDefinitions` before `startServe` in T04 and before `serve` in T12, and select the harness with `project add ... --harness quiet` in T12 (b) another exact `PATH` value and writer
- Proposal: (a), because `images/workspace/Containerfile` sets `PATH=/home/agent/.local/bin:/opt/manamurl/bin:${PATH}` on Ubuntu's default `/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`, and this value keeps every program that the scripted harness needs while making `/home/agent/bin/manamurl` win.
- Evidence: `images/workspace/Containerfile` line 8; `images/pins.json` `osImage` is `docker.io/library/ubuntu`; M3-S3-T02b step 3 writes only one item in `writeScriptedDefinition`.
- Status: open

## Order

### (a) Cards that need a name, file or behavior of another card not in their Depends on or Uses

- M3-S4-T07: step 5 changes the notice listener in `start-controller.ts` and needs `AgentNotices` of M3-S4-T05 (`onStatus`, `list`), but `AgentNotices` is not in its Uses; it is reached only through the Depends chain T07 -> T06 -> T05c -> T05b -> T05.
- M3-S4-T08c: step 3 needs the workspace record with `parentId` and the orchestrator role (`WorkspaceRecord` of M0-S3-T02b or `Workspace` of M3-S1-T10, and how to read a workspace of the store), but no such type or file is in its Uses; it only has `agentView`. It also needs the unknown-time state in `AgentNotices` of M3-S4-T05 (question 13).
- M3-S4-T09b: steps 1 and 2 change `AgentRun` and `AgentRunOptions` from M3-S4-T02b/T05c and send the event `turn` whose schema M3-S4-T05b gives; its Uses lists only `AgentRuns` and has no `AgentRun`, `AgentRunOptions` or `turn` entry, and its Depends on is only T09. It also needs the changed type in Gives (question 15).
- M3-S4-T12: step 3 uses the harness definition copy that M3-S4-T04 step 8 also describes and the `launch` command of M3-S3-T09b, and step 4 uses the notice cause of M3-S4-T05; none is in its Uses (it has only the M0 helpers and `writeScriptedDefinition`). T11 in Depends gives the earlier chain for the status behavior, but not the quiet definition recipe (question 24).

### (b) Depends on entries that no name, file or behavior needs

- M3-S4-T05b -> M3-S4-T05: T05b changes the catalog, agent-start and start-command; it uses no name or behavior of T05 and shares no file with it. It could be built with T05.
- M3-S4-T06 -> M3-S4-T05c: T06 uses no name or behavior of T05c; it depends only on `MachineState` of T03. They share `machine.ts` and `machine.test.ts`, and the expected `17 pass` of T06 includes the test that T05c adds (see c).
- M3-S4-T08c -> M3-S4-T08b: T08c changes `notices.ts`, `notices.test.ts` and `start-controller.ts` and uses `agentView` of T08 and `AgentNotices` of T05, not anything from T08b; it shares no file with T08b and could be built with it after T08.
- M3-S4-T09b -> M3-S4-T09: T09b uses no name, file or behavior of T09 (`agent-needs.ts`, `quote.ts`, `news.ts`). It needs earlier cards (T05b for event `turn`, T05c/T07 for `AgentRun`), but T09b and T10 both depend on T09 and both change `agent-run.ts` (see c).
- M3-S4-T10 -> M3-S4-T09: T10 uses `AgentRun`/`AgentRunOptions` of T02b/T05c and no name of T09; T09 is only the chain to earlier cards. It could depend on T07 or T09b, but it shares `agent-run.ts` with T09b.
- M3-S4-T12 -> M3-S4-T09b: T12 uses no turn text, `recordTurn` or `onTurn`; it needs T11 (samples test and fixtures) and the status behavior reached through T11's chain. It shares no file with T09b.

### (c) Files that several cards of M3-S4 change

- `src/supervisor/agent-status/agent-run.ts` (T01, T02b, T03, T04, T05c, T07, T09b, T10): T01 adds the record reader start/stop, T02b changes the constructor options and adds `output`, T03 adds the settle timer, T04 adds source watch, T05c adds `statusTested`, T07 changes `onChange` and `hello`, T09b adds `onTurn`, T10 adds `recordPath`. The changes to `AgentRunOptions`, the constructor and the `hook`/`ended`/`status` lines are the same lines; the cards cannot be built independently.
- `src/supervisor/agent-status/machine.ts` (T01, T02, T03, T04, T05c, T06): T01 changes `MachineState` and `step`, T02 adds `applyWeak`/`isReadyForInput`, T03 adds `settle` and `activeSince`/`lastOutput`, T04 adds `dropSource`, T05c adds `withoutTrust`, T06 adds `promptTexts` and changes `message`/`cause`. The `MachineState` declaration and the `step`/`applyWeak` lines are changed by several cards; the new exports `dropSource` and `withoutTrust` are separate, but they read the same type.
- `src/supervisor/agent-status/machine.test.ts` (T01, T03, T05c, T06): each card adds separate tests; all append at the end of the same file, so the test blocks are separate but adjacent.
- `src/supervisor/agent-status/generic.ts` (T01, T02): T01 changes `readGenericEvent` and adds `GENERIC_RECORD_PATH` and `readGenericRecordLine`; T02 adds `genericScreenShowsPrompt` as a new export. Separate lines and functions.
- `src/supervisor/agent-status/agent-run.test.ts` (T02b, T05c): T02b changes the `AgentRun` options objects in existing tests to add `screen` and `lastInputAt`, and T05c changes the same options objects to add `statusTested`; the same lines are changed.
- `src/controller/agent-status/notices.ts` (T05, T08c): T05 creates `AgentNotice`/`AgentNotices` and their methods; T08c adds `UNKNOWN_LIMIT_MS`, `OrchestratorNews` and new state/methods on `AgentNotices`. New exports and methods, but T08c also changes the class members that T05 makes (question 13).
- `src/controller/agent-status/notices.test.ts` (T05, T08c): T05 creates the first three tests, T08c adds three more at the end. Separate test lines.
- `src/controller/components/start-controller.ts` (T05, T07, T08c, T09b): T05 adds the `agentNotices` field and its listeners; T07 changes the same listener lines to call `receiveStatus`/`lastAgentStatus` first; T08c adds the background examination setup and cleanup; T09b adds the `turn` event listener and `recordTurn`. T07 changes lines that T05 adds; the T08c and T09b additions are separate but in the same start body.
- `src/controller/server-interface/state.ts` (T05, T07, T08): T05 adds the `problem` list; T07 changes the `agent` field to use `lastAgentStatus`; T08 changes the same `agent` field to use `agentView` and `lastKnown`. T07 and T08 change the same agent lines; T05's problem list is separate.
- `src/shared/api/state.ts` (T05, T08): T05 adds `ProblemObject` and the `problem` list; T08 adds `lastKnown` to the agent fields. Separate declarations and fields in the same types.
- `tests/e2e/agent.test.ts` (T03, T04, T06, T07): each card adds tests at the end; T04 also changes the before-start setup to write the `quiet` harness definition. The test blocks are separate additions; the setup line is T04 only.
