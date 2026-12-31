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
