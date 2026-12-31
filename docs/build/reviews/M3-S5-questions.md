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

## M3-S5 question 11 The card does not say how or for which entries the cause of an isEligible wait is stored

- Task: M3-S5-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T08 steps 2, 5, 6, Done when row 1, and M3-S5-T11 test `DLV-46: a harness without a structured source gets no automatic message`
- Quote: "`refused` removes `active` and keeps the entry with the cause of its wait." and "- [ ] Each entry that waits has a cause in words in the state."
- Problem: `isEligible` returns a `cause` for pause, active, limited, not-idle, just-idle, no-new-turn and structured false, but the card never says that the scheduler writes this cause into queue entries or which entries get it. Step 6 only speaks of a refused `agent.tell`, whose `TellAnswer.reason` is a code such as `draft` or `task-prompt`, and gives no sentence for it. The Done-when row and the T11 test require both queued entries to show the DLV-46 sentence while the scheduler examines them.
- Options: (a) after each `examine`, store `result.cause` in every non-held entry of the workspace that is not `maybe` and not after a `maybe` entry, and for a refused `agent.tell` map `not-idle` to `The agent is not idle.`, `draft` to `A person is typing in the terminal.`, `task-prompt` to `The task prompt is being typed.`, and another reason to its `reason`; clear `cause` when the entry becomes active; (b) update only the head entry, and change the T11 test; (c) add a method to `MessageQueue` that stores one workspace cause instead of one per entry
- Proposal: a, because T11 expects every entry in `queue.list` to have the cause, and a person sees the cause of each entry in the queue table (M3-S5-T14b).
- Evidence: M3-S5-T08 step 2 gives causes; step 5 sends only the head entry; step 6 speaks only of a refused answer; M3-S5-T11 test says "Each entry of `queue.list` has the cause of DLV-46 for 5000 ms".
- Status: open

## M3-S5 question 12 The meaning of DeliveryFacts.idleSince and of an absent idleSince is not given

- Task: M3-S5-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T08 Gives row `DeliveryFacts`, steps 3 and 4
- Quote: "`idleSince?: number`" and "With `turnSinceSubmit`, or without a `lastSubmitAt`: less than `IDLE_WAIT_MS` after `idleSince` gives `The agent just became idle.` and `again` (DLV-32)."
- Problem: The card does not say how the scheduler computes `idleSince`, although `ReceivedStatus` has `ageMs` and `receivedAt` and no absolute start time (`AgentStatus` of M3-S3-T05 has no `since`). It also does not say what `isEligible` does when the state is `idle` and `idleSince` is absent.
- Options: (a) the scheduler sets `idleSince` to `status.receivedAt - status.ageMs` for a status whose state is `idle` and leaves it absent otherwise; in `isEligible`, when the 3-second rule applies and `idleSince` is absent, give `The agent just became idle.` with `again: now + IDLE_WAIT_MS`; (b) the scheduler sets `idleSince` to the time it first sees an `idle` status and an absent `idleSince` gives `ok`; (c) make `idleSince` required for every status delivery
- Proposal: a, because `ageMs` is the age of the status from its start, so `receivedAt - ageMs` is the time the agent became idle, and an absent time must not skip DLV-32.
- Evidence: M3-S3-T05 Gives `AgentStatus = { runId; state; source; ageMs; ... }` without an absolute start time; M3-S4-T07 Gives `ReceivedStatus = AgentStatus & { receivedAt: number }`; M3-S5-T08 step 3 uses `idleSince` without defining it.
- Status: open

## M3-S5 question 13 The card does not name how say adds a maybe entry with the same deliveryId

- Task: M3-S5-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T09 step 6 and M3-S5-T07 Gives rows `MessageQueue` and `QueueChanges`
- Quote: "For a `maybe` of `say`, make a queue entry with the same `deliveryId` and the mark `maybe`, so that the person sees it. The `Delivery` has its `queueId`."
- Problem: `MessageQueue.add(workspaceId, text)` makes a new `deliveryId` by M3-S5-T07 step 3, and the only method that sets `maybe` named in the card is `markMaybe(id, cause)`, which needs an existing entry and does not change its `deliveryId`. No method is given to add an entry with a given `deliveryId` and the mark `maybe`.
- Options: (a) add a method to `MessageQueue`, for example `addMaybe(workspaceId: string, text: string, deliveryId: string, cause: string): Promise<Outcome<StoredEntry, QueueRefusal>>`, used by `say`; (b) add an optional `deliveryId` parameter to `add` and let T09 pass it; (c) add a `setDeliveryId` method
- Proposal: a, because the entry is created with the mark `maybe` and the original delivery identifier in one transaction, and `add` keeps its M3-S5-T07 signature.
- Evidence: M3-S5-T07 step 3 "a new `deliveryId` with 32 hexadecimal digits"; M3-S5-T09 step 5 gives only `markMaybe(id, cause)`; M3-S5-T09 step 6 requires the same delivery identifier and the mark `maybe`.
- Status: open

## M3-S5 question 14 The scheduler cannot read the stored active delivery through the given MessageQueue signature

- Task: M3-S5-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T09 step 7 and M3-S5-T07 Gives row `MessageQueue`
- Quote: "After a start of the controller, the scheduler continues each stored `active` with `retry: true` and its stored `deliveryId`, before it examines an entry."
- Problem: M3-S5-T07 Gives `MessageQueue.status(workspaceId)` as `{ paused: boolean; revision: number }` and only `list` returns entries; neither exposes the stored `active` (`{ entryId?, group?, deliveryId }`) of `queueStatusKind`, and there is no method to list the workspaces that have an active delivery. M3-S5-T09 changes `queue.ts` but names no reader for `active`.
- Options: (a) add `active(workspaceId: string): Found<{ entryId?: string; group?: string; deliveryId: string }>` and `workspacesWithActive(): { workspaceId: string; entryId?: string; group?: string; deliveryId: string }[]` to `MessageQueue`; (b) let `status(workspaceId)` include `active?`; (c) read `queueStatusKind` directly in the scheduler through `controller.store`
- Proposal: a, because the queue owns its record kinds (M3-S5-T07 step 2) and the scheduler gets all workspaces that need continuation after a restart.
- Evidence: M3-S5-T07 Gives `queueStatusKind` contains `active?: { entryId?: string; group?: string; deliveryId: string }`; its `MessageQueue.status` return type has no `active`; M3-S5-T09 step 7 expects the scheduler to find every stored `active`.
- Status: open

## M3-S5 question 15 The result of deliverWithRetry is not given for every sequence up to the third request

- Task: M3-S5-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T09 steps 2, 3 and 4
- Quote: "If an answer is `refused` with `record-not-saved`, send the same `deliveryId` with `retry: true` and `recordCheck: false`. If this one is `unknown`, the result is `maybe` (DLV-11). There are at most three requests."
- Problem: The card does not give the result when the second or third request is refused with `record-not-saved` again, or when a first `unknown` followed by `retry: true` gets `refused` with `record-not-saved` and the third request is `unknown` or refused again. It also does not say which request fields the third request keeps.
- Options: (a) a loop of at most three requests: `unknown` -> `retry: true, recordCheck: true` after `waitForLink`; `record-not-saved` -> `retry: true, recordCheck: false`; when the third request ends with `unknown` or `record-not-saved`, the result is `maybe`; (b) at most two requests on each path, and a second `record-not-saved` gives `failed` for `automatic: false` and `waits` for `automatic: true`
- Proposal: a, because DLV-10 and DLV-11 both protect against duplicate text, so a further unanswered write must end as `maybe`, and the "at most three requests" limit then covers the chain `unknown` -> `retry true` -> `record-not-saved` -> `retry false`.
- Evidence: M3-S5-T09 steps 2 and 3 name only the first follow-up of each kind and the limit of three requests without a result for the third refusal.
- Status: open

## M3-S5 question 16 The card does not say when the stored active delivery ends after a maybe or a final answer

- Task: M3-S5-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T09 steps 5, 6 and 7, and M3-S5-T08 step 6
- Quote: "An answer that is lost keeps `active` for M3-S5-T09." and "After a start of the controller, the scheduler continues each stored `active` with `retry: true` and its stored `deliveryId`, before it examines an entry."
- Problem: M3-S5-T08 step 6 says an answer that is lost keeps `active` for T09, but T09 never says when the stored `active` is removed after the retries end. It speaks only of `markMaybe(id, cause)` and then step 7 expects a later controller start to continue the same `active`. If `active` remains after a `maybe`, DLV-27 blocks every later automatic delivery and T10 step 3 waits forever.
- Options: (a) keep `active` only while `deliverWithRetry` has an unanswered request; when it returns `maybe`, `waits`, `failed` or `sent`, remove `active` in the same transaction as the entry change; (b) keep `active` on `maybe` until a person uses Send now; (c) keep `active` on `maybe` until the entry is deleted
- Proposal: a, because after the final `maybe` result no request is active any more, and DLV-27 allows only one active automatic request at a time.
- Evidence: M3-S5-T08 step 6 "An answer that is lost keeps `active` for M3-S5-T09."; M3-S5-T09 steps 5 and 6 have no removal of `active`; M3-S5-T10 step 3 waits for the end of `active`.
- Status: open

## M3-S5 question 17 The card does not define a failed Send now for reasons other than the prompt reasons

- Task: M3-S5-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T10 steps 4, 5 and Done when row 2
- Quote: "The reasons `prompt-open`, `state-unknown` and `other-terminal`: a call with `text` removes its entry and gives `refusalError`. A call with `id` keeps the entry with `sendNow` and gives `waits`." and "- [ ] No answer `failed` leaves an entry in the queue."
- Problem: `deliverWithRetry` for `automatic: false` gives `failed` for every refused reason not named in step 4 (`not-idle`, `draft`, `task-prompt`), for example `terminal-closed` (M3-S5-T01) or `record-not-saved` if the retry also fails. The card does not say what Send now does with the entry, its `sendNow` mark, the `Delivery.cause` text or the `Delivery` status for these reasons.
- Options: (a) for a `failed` result remove the entry for a call with `text` or `id`, and return `{ status: "failed", cause }` with the cause texts of M3-S5-T01b and M3-S5-T04b (`The agent terminal closed.` for `terminal-closed`, and the message of `checkInput` or `refusalError` otherwise); (b) keep the entry for a call with `id` and return `waits` with the cause, and remove only a text entry; (c) return `waits` for every refused reason and never `failed`
- Proposal: a, because Done when row 2 forbids a `failed` answer that leaves an entry, and the cause texts already exist in M3-S5-T01b and M3-S5-T04b for the reasons that can arrive.
- Evidence: M3-S5-T01b step 4 gives `The agent terminal closed.` for `terminal-closed`; M3-S5-T04b steps 2 and 4 give `refusalError` for prompt reasons; M3-S5-T10 step 5 names only the prompt reasons and Done when row 2 forbids `failed` with an entry.
- Status: open

## M3-S5 question 18 The failure messages of authorize and Authorization.useFor are not given

- Task: M3-S5-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T11 steps 1 and 2, Gives rows `Authorization` and `authorize`
- Quote: "`force` from an actor other than `person` gives `not-permitted` (DLV-48)." and "A different `deliveryId` gives `used` (DLV-47)."
- Problem: `authorize` returns `Outcome<Authorization | undefined, "not-permitted">` and `useFor` returns `Outcome<string, "used">`; both are `failure` results of the shared `Outcome` type, which requires a message for a person. The card gives neither message, and no specification or source decides them.
- Options: (a) `failure("not-permitted", "Only a person can permit input to a terminal.")` for `authorize`, and `failure("used", "The input authorization was already used for another message.")` for `useFor`; (b) use `failure("not-permitted", "The input authorization does not come from a person.")` and `failure("used", "This authorization is for one message only.")`
- Proposal: a, because each sentence names the refused actor or the reason in the terms of DLV-47 and DLV-48.
- Evidence: docs/build/conventions.md section 5.1 `failure<R extends string>(reason: R, message: string, ...)`; M3-S5-T11 steps 1 and 2 name only the reasons.
- Status: open

## M3-S5 question 19 The exact log entry for each authorization is not given

- Task: M3-S5-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T11 step 4 and Done when row 2
- Quote: "Write one log entry for each authorization, with the workspace and the terminal and without the text of the message." and "- [ ] The log has each authorization with the workspace and without the text."
- Problem: `Logger.log` needs a `level`, an `event` name and a `message` (M0-S4-T04), and the card gives none of them, nor whether the entry is written for a successful authorization, a refusal, or each use of an `Authorization`. It also does not say which call site writes it, because `authorize` has no logger or workspace, while the person call sites in `queue-calls.ts`, `sendAsPerson` and `say` have the controller and workspace.
- Options: (a) the callers write one entry at level `info` with event `delivery.authorization`, message `The person authorized input to terminal <terminal>.`, `workspace: <workspaceId>`, without text, once for each successful `authorize` with a force (and an entry with level `warn` only if a refusal is logged); (b) put the logger and workspace in `Authorize` context and log inside `authorize` for every success and refusal; (c) log one entry each time `useFor` is called with a delivery identifier
- Proposal: a, because the existing log entries use short event names and workspace fields (M0-S4-T04/T07), the authorization is granted by `authorize`, and a refusal has no terminal authorization to log. The call sites have the workspace and controller logger.
- Evidence: M3-S5-T11 step 4 names only the required fields; `authorize(actor, force)` has no `Logger` or workspace parameter; docs/build/conventions.md section 5.5 and `src/shared/log/log-entry.ts` require level, event and message.
- Status: open

## M3-S5 question 20 The order of news messages with equal time and the value of a group identifier are not given

- Task: M3-S5-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T12 steps 3 and 4, and test `DLV-29: all waiting news go in one delivery`
- Quote: "Else it puts all messages without a group into a new group in one transaction, with one new `deliveryId` (DLV-29)." and "`text` is `[Manamurl]`, a line feed, and the messages by their time with one empty line between them."
- Problem: The card does not give the value of the new `group` field (`string`), and it orders messages only "by their time". `AgentMessageRecord` has only `at` and a random `id` from `newLongId`, so two messages added at the same `TestClock` time have no defined order; the test expects `a`, `b`, `c` in the order of the three `add` calls.
- Options: (a) `group` and `deliveryId` are both `newLongId(ids)` values (two new identifiers), and messages with equal `at` keep the order in which `Store.list(agentMessageKind)` returns them, with the store key `[receiverId, id]` deciding that order; (b) `group` is the new `deliveryId`, and a new field or the insertion order in the store decides the order of equal times; (c) the test advances the `TestClock` between `add` calls and production leaves equal-time order undefined
- Proposal: b, because the text must be the same at each call for the same group, and an order that a person wrote should follow the order of writing; equal `at` can be resolved by the `LongId` order only if the ids are time-ordered, which `newLongId` is not.
- Evidence: `newLongId(ids)` is `hexOf(ids.randomBytes(16))` (`src/shared/records/identifiers.ts`), not time-ordered; M0-S3-T06b `agentMessageKind` key is `[receiverId, id]`; M3-S5-T12 test DLV-29 expects `[Manamurl]\na\n\nb\n\nc`.
- Status: open

## M3-S5 question 21 The error body of the news-not-known problem and the failure results of NewsQueue are not given

- Task: M3-S5-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T12 step 6 and Gives row `NewsQueue`
- Quote: "After `maybe`, call `markMaybe`: the scheduler does not send the group again, and one problem `news-not-known` tells the person." and "`class NewsQueue { add(...): Promise<Outcome<string, \"store-not-writable\">>; nextBatch(...): Promise<Outcome<Found<NewsBatch>>>; sent(batch): Promise<Outcome<true>>; markMaybe(batch): Promise<Outcome<true>> }`"
- Problem: `Problems.raise(key, error: ErrorBody)` requires `what`, `cause`, `next`, `code`, `outcome` and `request` (M0-S4-T06/T08), but the card gives only the key `news-not-known`. It also gives no failure reason or message for `nextBatch`, `sent` and `markMaybe` when a store transaction is refused.
- Options: (a) for the problem use code `result-not-known`, outcome `"not known"`, what `The Manamurl news did not reach the agent.`, cause `The answer of the agent to the news is not known.`, next `Look at the agent terminal before you send the news again.`; for a store refusal all three methods give `failure("store-not-writable", <the store message>)`; (b) another exact body and another exact failure reason
- Proposal: a, because `result-not-known` is the table-28 code for an effect that is not known, the words name the effect and the next action, and the store message is already a sentence from M0-S2.
- Evidence: M3-S4-T08 problem example in M3-S1-T08c/M3-S4 cards uses `makeError` with all six fields; `Problems.raise` signature in M0-S4-T08; M3-S5-T12 step 6 gives only the key.
- Status: open

## M3-S5 question 22 The result of say --queue is not given when queue.add fails

- Task: M3-S5-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T14 step 1
- Quote: "In `messages.ts`, `say --queue` calls `queue.add` and gives a wait with `The message is in the message queue at position <n>.`"
- Problem: `queue.add` returns a failure with `resource-limit` or another `QueueRefusal` (for example a text above 100000 characters or a full queue). The card does not say what `say --queue` returns then: the `what`, `cause` and exit code of this failure are not given.
- Options: (a) use `resultOf` on the call outcome with what `The text did not go into the message queue.` and text `The message is in the message queue at position <position>.`, so the server cause and next step are printed and the exit code is 1; (b) a `commandFailure` with the returned error code and the server message as cause
- Proposal: a, because `queue.add` returns the server error with its cause and next step, and `output.ts` already formats `resultOf` failures (M3-S2-T04).
- Evidence: M3-S5-T07 step 4 returns `resource-limit` failures with messages; M3-S5-T14 step 1 names only the successful wait text; M3-S2-T04 `resultOf` takes a `what` and a `toText`.
- Status: open

## M3-S5 question 23 The output of queue without a workspace is not given

- Task: M3-S5-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T14b step 1
- Quote: "Without a workspace, it does this for each workspace whose queue has an entry."
- Problem: The table has only the columns `POSITION`, `TEXT`, `STATUS` and `CAUSE`, so with several workspaces a person cannot tell which queue a row belongs to, and the card does not say whether it prints one table for each workspace with a heading, or one combined table with the workspace name.
- Options: (a) one table for each workspace, preceeded by a line `<workspace name>:` on standard output, in the order of `objects.workspace`; (b) one table with an added `WORKSPACE` column; (c) one table with no workspace name
- Proposal: a, because the columns of step 1 keep their given names and each queue is shown separately, as `queue [workspace]` shows it.
- Evidence: M3-S5-T14b step 1 names only the four columns and says "for each workspace whose queue has an entry"; `QueueEntry` has `workspaceId` but no workspace name.
- Status: open

## M3-S5 question 24 The failure messages and CLI result of askYesNo without a terminal are not given

- Task: M3-S5-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T14b Gives row `askYesNo` and step 5
- Quote: "`askYesNo(question: string, context: CliContext): Promise<Outcome<true, \"refused\" | \"no-terminal\">>`" and "Without a terminal, it fails and changes nothing."
- Problem: `Outcome` failures need a message. `confirmEffect` of M3-S2-T09b gives `The person did not confirm.` for the answer `n`, but the card gives no message for `no-terminal`, and for `queue clear` it gives neither the exit code nor the `what`/`cause`/`next` of the failure or the text when the answer is `n` or there is no terminal.
- Options: (a) `askYesNo` gives `failure("refused", "The person did not confirm.")` and `failure("no-terminal", "The question needs a terminal.")`; `queue clear` maps both to `commandFailure("confirmation-necessary", "The message queue was not cleared.", <message>)`, exit code 1; (b) `no-terminal` gives another message and `queue clear` returns `waits`
- Proposal: a, because `confirmResult` of M3-S2-T09b maps `refused` to `commandFailure("confirmation-necessary", ...)`, and the card says clear changes nothing without a terminal, not that it waits.
- Evidence: M3-S2-T09b step 2 gives the refusal message `The person did not confirm.`; M3-S2-T09b step 5 maps `refused` to `confirmation-necessary`; M3-S5-T14b step 5 names no message or result.
- Status: open

## Order

### (a) Cards that need a name, file or behavior of another card not in Depends on or Uses

- M3-S5-T08: step 5 sends `agent.tell` over a workspace link, but its Uses has `TellRequest` and `TestController`/`TestSupervisor` and no link accessor such as `linkToWorkspace` or `WorkspaceLink` (M3-S1-T08b). It is from an earlier sprint, so it is not in Depends on, but the link accessor is not in Uses either.
- M3-S5-T09 and M3-S5-T10: their new tests in `retry.test.ts` and `send-now.test.ts` need a running controller and a test supervisor; this preparation added `startTestController` (M3-S1-T08b) and `startTestSupervisor` (M2-S5-T04) to Uses. The cards need the helper names from earlier sprints, not from another card of this sprint.

### (b) Depends on entries that no name, file or behavior needs

- M3-S5-T06d depends on M3-S5-T06c. Its Files are `src/shared/delivery.ts`, `input-check.ts/test` and `deliver.ts/test`; it uses `MachineState`, `Deliveries` and `InputRefusal`, none from T06c. It could be built at the same time as T06c.
- M3-S5-T07 depends on M3-S5-T01b. T07 uses only M0 names (`newLongId`, `Store.transact` and the M0 queue record kinds); its Files do not overlap T01b. It could be built at the same time as T01b.
- M3-S5-T13 depends on M3-S5-T01. T13 uses only M0 and M3-S4 names; its Files do not overlap T01. It could be built at the same time as T01.
- M3-S5-T14b depends on M3-S5-T11. T14b's Files (`queue.ts` command, `command.ts`, `confirm.ts`) and its Uses (`queue.list/delete/send`, `messageResult`, selection, `askYesNo`) need T14 and T10, not T11; its tests do not call an authorization. It could be built at the same time as T11 after T14.
- M3-S5-T15 depends on M3-S5-T12 and M3-S5-T13. The demonstration steps use queue commands (`queue`, `queue pause`, `queue add`, `queue move`, `queue resume`), `send --force` and the delivery record failure, none of which uses news batches or agent-text quotes. T15 needs T14b (and through it T14/T04c/T10), not T12 or T13.

### (c) Files that several cards change

- `src/cli/command.ts`: T01c adds `MESSAGE_COMMANDS` and T14b adds `QUEUE_COMMANDS`; both add one entry to the same `COMMANDS` list and an import line (separate additions, same list).
- `src/cli/commands/messages.test.ts`: T01c creates, T14 appends test blocks; separate additions.
- `src/cli/commands/messages.ts`: T01c creates, T04c changes the `send` run for `--force`, T14 changes `say` (`--queue`) and result text with workspace; T04c and T14 can touch the same `send`/`say` run lines.
- `src/controller/components/start-controller.ts`: T06c adds the `told` listener, T07b adds `queue`, T08 starts the scheduler, T12 adds `news`; mostly separate fields/initializers but several insert into the same controller type and start sequence.
- `src/controller/delivery/queue-calls.ts`: T07b creates the handlers and hold, T10 changes the `queue.send` handler to `sendNow`, T11 changes the same handler to `authorize`; T10 and T11 change the same lines.
- `src/controller/delivery/queue.ts`: T07 creates, T08 adds `setActive`, T09 adds `markMaybe`/stored active handling, T10 adds `defer` and send-now ordering; mostly separate methods, but T09 and T10 both touch queue status and ordering code.
- `src/controller/delivery/say.test.ts`: T01b creates, T04b adds refusal tests, T09 changes the existing lost-answer test; T09 changes lines of the T01b test.
- `src/controller/delivery/say.ts`: T01b creates, T04b changes authorization check/refusal, T09 changes retry/maybe, T10 routes through `sendNow`, T11 changes to `sendAsPerson` and `Authorization`; T09, T10 and T11 change the same `say` function body.
- `src/controller/delivery/scheduler.test.ts`: T08 creates, T12 adds news tests and setup; mostly appended tests but shared setup may change.
- `src/controller/delivery/scheduler.ts`: T08 creates, T09 adds `deliverWithRetry`, T10 adds send-now handling, T11 adds `structured`, T12 adds news ordering; these change the same `examine`/selection/eligibility lines.
- `src/controller/delivery/send-now.ts`: T10 creates, T11 changes `authorization` from `string` to `Authorization` and adds `sendAsPerson`; T11 changes the existing signature/parameter lines.
- `src/controller/server-interface/state.ts`: T01b adds `messageHandlers`, T07b adds `queueHandlers`; separate handler registrations.
- `src/shared/delivery.ts`: T01 creates, T03 adds `keep`, T06d adds `limitTry`; T03 and T06d change the same `TellRequest` type/schema lines.
- `src/shared/link/catalog.ts`: T01 changes `agent.tell`, T06b changes `term.open` and `told`; separate catalog entries/lines.
- `src/shared/records/messages.ts`: T07 changes `queueEntry`/`queueStatus`, T12 changes `agentMessage`; separate schemas/record kinds.
- `src/supervisor/delivery/deliver.test.ts`: T01 creates, T02, T03, T04, T05, T06d append tests; mostly separate test blocks, shared helpers may change.
- `src/supervisor/delivery/deliver.ts`: T01 creates, T02 adds record, T03 adds repeat/prune, T04 adds `checkInput`, T05 adds field/retry, T06 adds drafts, T06b adds task prompt, T06d adds limit try; many cards change the same `tell` sequence and `DeliveryDeps`/`deliveryPart` lines.
- `src/supervisor/delivery/input-check.test.ts`: T04 creates, T06d appends a test; separate addition.
- `src/supervisor/delivery/input-check.ts`: T04 creates, T06d changes the `checkInput` signature and limited branch; same lines.
- `src/supervisor/delivery/record.test.ts`: T02 creates, T03 changes/extends the entry tests; mostly appended tests.
- `src/supervisor/delivery/record.ts`: T02 creates, T03 changes `DeliveryEntry`/`load` and adds `prune`; T03 changes the existing schema/load lines.
- `src/supervisor/main.ts`: T01 adds `deliveryPart`, T02 adds record/load, T06 adds drafts; all three change the same `parts`/setup lines.
- `src/supervisor/terminals.ts`: T01 adds `write`, T05 adds OSC marker/`inputField`, T06 adds draft calls and optional `drafts` dependency; mostly separate members but T01/T05/T06 add to the same class and constructor deps.
- `tests/e2e/delivery.test.ts`: T01c creates, T04c changes setup and adds question tests, T08 adds a queue test, T11 adds shell/authorization tests, T14 adds a `say --queue` test; mostly appended tests, T04c/T08 may change the same beforeAll/setup lines.
