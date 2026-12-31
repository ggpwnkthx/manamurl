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
