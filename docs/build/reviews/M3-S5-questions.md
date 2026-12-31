## M3-S5 question 1 The result of say is not given when linkToWorkspace gives a failure

- Task: M3-S5-T01b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T01b step 3
- Quote: "Else make a delivery identifier with 32 hexadecimal digits, and send one `agent.tell` with `request` of the link of `linkToWorkspace` ..."
- Problem: `linkToWorkspace` returns `Outcome<WorkspaceLink, "workspace-no-answer">`, and M3-S1-T08b step 2 gives its failure as `failure("workspace-no-answer", "The workspace has no link.")`. The card gives no result for `say` when that call fails, although `say` returns `Outcome<Delivery, ErrorCode>`.
- Options: (a) return the same `failure("workspace-no-answer", "The workspace has no link.")`; (b) return `success({ status: "failed", cause: "The workspace has no link." })`; (c) return `success({ status: "maybe" })`
- Proposal: a, because `workspace-no-answer` is an `ErrorCode` of table 28 and conventions.md section 5.1 propagates a failure of a remote call.
- Evidence: M3-S1-T08b step 2 gives `failure("workspace-no-answer", "The workspace has no link.")`; M3-S5-T01b gives `say(...): Promise<Outcome<Delivery, ErrorCode>>`.
- Status: open

## M3-S5 question 2 The cause text of say for a refused reason other-terminal is not given

- Task: M3-S5-T01b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T01b step 4
- Quote: "`refused` gives `{ status: "failed", cause }`, with the cause `The agent is not idle.` for `not-idle`, and `The agent terminal closed.` for `terminal-closed`."
- Problem: M3-S5-T01 step 3 answers `refused` with reason `other-terminal` when the supervisor's terminal differs from the request. T01b gives the cause text for two reasons but not for `other-terminal`; T04b later changes that answer to an error, but T01b must answer before T04b exists.
- Options: (a) cause `The input authorization is for a different terminal.` (the message of M3-S5-T04 step 2); (b) cause `The input authorization is for a terminal that is not the present agent terminal.` (the refusal text of M3-S5-T04b step 2); (c) cause `other-terminal`
- Proposal: a, because T04 step 2 already gives this message for the `other-terminal` refusal at the same time as the reasons T01b maps; T04b later replaces the result with `refusalError`.
- Evidence: M3-S5-T01 step 3 names `other-terminal`; M3-S5-T04 step 2 gives the message for it; M3-S5-T01b step 4 lists only `not-idle` and `terminal-closed`.
- Status: open

## M3-S5 question 3 DeliveryRecord.prune is void but must save the pruned file

- Task: M3-S5-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T03 Gives row `DeliveryRecord` and step 5, and test `DLV-8: the record keeps asked and new identifiers`
- Quote: "`class DeliveryRecord { constructor(path: string, clock: Clock); lost: boolean; load(): Promise<Outcome<true, \"not-readable\">>; get(id: string): Found<DeliveryEntry>; attempt(id: string): Saved; submitted(id: string): Saved; restore(id: string): void; prune(keep: ReadonlySet<string>): void }`"
- Problem: Step 5 says `prune` keeps the identifiers in the file, and the test reads the file after 600 calls of `submitted` and `prune` and expects 501 entries. Every save is an atomic write with mode 0600, fsync and rename that M3-S5-T02 gives the type `Saved` (`Promise<Outcome<true, "not-saved">>`), but `prune` is declared `void`, so the caller cannot await its save or learn that it failed.
- Options: (a) change the Gives signature of `prune` to `prune(keep: ReadonlySet<string>): Saved`, and update the Uses rows of M3-S5-T05 and M3-S5-T06 to that signature; (b) keep `void` and make `prune` write the file synchronously, with no result to report a failure
- Proposal: a, because M3-S5-T02 step 2 makes every save report `not-saved` and be complete before the next step, and the test cannot wait for a void promise.
- Evidence: M3-S5-T02 Gives `Saved = Promise<Outcome<true, "not-saved">>` and step 2; M3-S5-T03 Gives `prune(...): void`; M3-S5-T03 test `DLV-8` reads the file after `prune`.
- Status: open

## M3-S5 question 4 Deliveries.tell has no rule for a terminal that disappeared before the second check

- Task: M3-S5-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T04 step 5
- Quote: "Call `checkInput` with new values of `deps.state()` and `deps.terminalId()` again after `attempt` and immediately before the write of `Enter` (DLV-19)."
- Problem: `deps.terminalId()` returns `string | undefined` and step 4 now answers `not-idle` when it is `undefined` before the paste. The card does not say what the second check does when the terminal disappears between the paste and `Enter`: `checkInput` needs a `string` terminal identifier, and the card gives neither that result nor the reason for the answer.
- Options: (a) treat `undefined` like a failure `not-idle`: do not write `Enter`, call `restore`, and answer `{ status: "refused", written: "part", reason: "not-idle" }`; (b) use the reason `terminal-closed` as for a refused `Enter` in M3-S5-T01 step 5; (c) still write `Enter` because the paste was accepted
- Proposal: a, because step 4 already gives the reason `not-idle` for an absent terminal, and writing `Enter` without a terminal cannot reach the agent.
- Evidence: M3-S5-T01 Gives `DeliveryDeps.terminalId(): string | undefined`; M3-S5-T04 step 4 gives `not-idle` without a terminal; M3-S5-T04 step 5 gives only the result at a `failure` of `checkInput`.
- Status: open

## M3-S5 question 5 The Done-when row says send reads state only with --force, but it reads state to select the workspace without it

- Task: M3-S5-T04c
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T04c Done when row 2, step 5, and M3-S5-T01c step 1
- Quote: "- [ ] The command reads `state` only with `--force`." and "Without `--force`, call `agent.say` without `force`, as before."
- Problem: Both `send` and `say` must read the state to get `objects.workspace` for `selectWorkspace` (T01c step 1 and T04c step 1). Thus `send` without `--force` also reads `state`, and the Done-when row cannot be true.
- Options: (a) reword the Done-when row to "The command reads the agent terminal from `state` only with `--force`."; (b) remove the state read for workspace selection without `--force`
- Proposal: a, because the workspace identifier must come from the state (M3-S1-T10 gives no other list of workspaces), and the extra read that T04c adds is only the terminal entry for `--force`.
- Evidence: M3-S5-T01c step 1 uses `selectWorkspace` on `objects.workspace`; M3-S5-T04c step 5 says the call without `--force` is "as before".
- Status: open

## M3-S5 question 6 The cause text of FieldContent with kind not-known is not given

- Task: M3-S5-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T05 Gives row `FieldContent`, steps 3 and 4
- Quote: "`type FieldContent = { kind: \"text\"; text: string } | { kind: \"not-known\"; cause: string }`"
- Problem: The card says `lost`, a text `[Pasted <n> characters]`, and each harness that is not `generic` give `not-known`, but it gives no `cause` text for any of these three cases. `FieldContent` requires a `cause` string and no specification or source decides it.
- Options: (a) one cause for all three, for example `The previous text is not known.`; (b) one cause for each case: `The input field is not known.` for `lost`, `The input field is too long to read.` for the paste placeholder, and `The harness has no input field reader.` for another adapter; (c) cause is the empty text
- Proposal: b, because the three cases have different facts behind them, and the cause is the only data that tells them apart when diagnosis is needed.
- Evidence: M3-S5-T05 Gives requires `cause: string`; steps 3 and 4 name the cases without a text; docs/specs/agents/delivery.md DLV-22 names only the result "not known".
- Status: open

## M3-S5 question 7 The typed prompt of a resumed or lost conversation has no delivery identifier rule

- Task: M3-S5-T06c
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T06c step 1, and `src/controller/lifecycle/agent-start.ts` `runResumeAgentStep`
- Quote: "`runAgentStep` gives it for `promptRoute: \"terminal\"` and the command `first`, with the prompt after `withSetupNotice`. The `deliveryId` is the first 32 hexadecimal digits of the SHA-256 of `task-<workspace identifier>`. A repeat thus has the same identifier."
- Problem: `runResumeAgentStep` calls `openAgentTerminal(context, commands, commands.first(text))` in two places: once with the task prompt for `resume_then_first` and once with `LOST_CONVERSATION_TEXT` for `resume_then_lost_text`. The card gives only the task-prompt identifier derived from `task-<workspace identifier>`; if the lost-conversation text uses that identifier after the task prompt was recorded as submitted, the supervisor answers `submitted` without typing the new text.
- Options: (a) give the task prompt the identifier of `task-<workspace identifier>` and give `LOST_CONVERSATION_TEXT` the first 32 hexadecimal digits of the SHA-256 of `lost-<workspace identifier>`; (b) derive the identifier from the text as well as the workspace, for example the SHA-256 of `task-<workspace identifier>-<text>`; (c) do not send `typed` in `runResumeAgentStep`, so route `terminal` does not type the prompt after a resume
- Proposal: a, because a repeat of the same start keeps the same identifier (the task prompt and the lost-conversation text each repeat unchanged), and LFC-23 says the lost conversation text is a different text that must be typed once.
- Evidence: `src/controller/lifecycle/agent-start.ts` lines 378 and 441 call `commands.first`; M3-S5-T06c step 1 gives one identifier; docs/specs/workspaces/lifecycle.md LFC-22 and LFC-23 require the lost-conversation text instead of the task prompt.
- Status: open

## M3-S5 question 8 The effect of workspace.renew is not defined when the second others read for drafts is not success

- Task: M3-S5-T06c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T06c step 4
- Quote: "`processesThatEnd` keeps its result; read `drafts` with `requestRead` of the same method."
- Problem: The card tells `calls.ts` to add draft items to the effect from a second `others` request, but it does not say what the effect of `workspace.renew` is when that `requestRead` gives `failure` or `unknown`. M3-S2-T10 step 6 makes the effect not known when processes are not known, and an omitted draft would let a restart delete it without showing it to the person.
- Options: (a) if the second `others` read is `failure` or `unknown`, the effect is not known, as when processes are not known; (b) add no draft items and keep the effect from the processes
- Proposal: a, because the person must see every draft that the restart deletes, and M3-S2-T10 step 6 already treats unknown process data as an unknown effect.
- Evidence: M3-S2-T10 step 6 "If the processes are not known, the effect is not known."; M3-S5-T06c step 4 gives no result for a failed draft read.
- Status: open

## M3-S5 question 9 The new queue record types break tests and helpers of M0-S3 that the card does not list in Files

- Task: M3-S5-T07
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T07 Gives rows `QueueEntryRecord` and `queueStatusKind`, step 1 and line Files
- Quote: "`type QueueEntryRecord = { ... deliveryStatus: \"waits\" | \"maybe\"; cause?: string }`" and "`const queueStatusKind: RecordKind<{ workspaceId: string; paused: boolean; revision: number; lastSubmitAt?: number; active?: { entryId?: string; group?: string; deliveryId: string } }>`"
- Problem: The source types of M0-S3-T06b accept any text in `deliveryStatus` and a queue status with only `workspaceId` and `paused`. Existing source files `src/controller/data-model/message-records.test.ts`, `remove.test.ts`, `remove-others.test.ts` and `revisions.test.ts` use values `delivered`, `queued`, `waiting`, `sent` and queue status objects without `revision`. Narrowing `deliveryStatus` to a union and making `revision` required fails their type check and schema use, and T07 Files does not name those files.
- Options: (a) add those test files to M3-S5-T07 Files so that their fixture values become `waits` or `maybe` and their queue status fixtures get `revision: 0`, without changing what the tests assert; (b) make `deliveryStatus` remain `string` in the record schema and accept a missing `revision` as 0; (c) let the failing tests be changed by a later card
- Proposal: a, because the card wants the narrower record type and the additions are only valid fixture data; the plan forbids weakening tests but not correcting fixture values to a new schema.
- Evidence: `src/controller/data-model/message-records.test.ts` line 84 `deliveryStatus: "delivered"` and line 86 queueStatus without `revision`; `remove.test.ts` line 100 `deliveryStatus: "waiting"` and lines 103-106 queueStatus without `revision`; `remove-others.test.ts` line 304 `deliveryStatus: "waiting"`; `revisions.test.ts` lines 111 and 121 `deliveryStatus: "queued"`.
- Status: open

## M3-S5 question 10 The messages and the unknown-identifier results of MessageQueue changes are not given

- Task: M3-S5-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T07 steps 3, 5, 6 and 7
- Quote: "`parameter-not-valid`", "`revision-old`", "`state-not-permitted`" and "`object-not-known`" in `QueueRefusal`
- Problem: `Q<T>` is `Promise<Outcome<T, QueueRefusal>>` and `Outcome` failure needs a `message` for a person. Steps 4 gives the two `resource-limit` messages, but the card gives no message for an empty text, an old revision, a state-not-permitted change or an absent entry, and it does not say which methods give `object-not-known` for an unknown entry identifier or an out-of-range `to` for `move`.
- Options: (a) give each sentence in the card: `The message is empty.`, `The queue changed. Read it again.`, `The message is being delivered or changed.`, `The queue has no such entry.`, and for `move` with `to` below 1 or above the number of entries `parameter-not-valid` with `The position is not in the queue.`; (b) use the same messages as the CLI in M3-S5-T14b for position errors and rely on `revision-old` and `state-not-permitted` from the server-interface error table
- Proposal: a, because every `QueueRefusal` must carry one exact message before T07b maps it to an error code, and the CLI messages of T14b are about a person's position, not the queue internal bounds.
- Evidence: `Outcome.failure(reason, message)` requires a message (docs/build/conventions.md section 5.1); M3-S5-T07 step 4 gives messages only for `resource-limit`; T07b step 3 maps each `QueueRefusal` reason to an error code without a message.
- Status: open
