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
