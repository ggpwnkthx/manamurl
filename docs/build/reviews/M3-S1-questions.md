## M3-S1 question 1 The message texts of the server contact failures are not given

- Task: M3-S1-T02
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T02 steps 2 and 7
- Quote: "Each other read error gives `failure(\"not_readable\", ...)`. A text that is not JSON, an absent field, and a token that `parseSecret` refuses give `failure(\"not_correct\", ...)`." / "If the write fails, stop the server and return `failure(\"file-not-writable\", ...)`."
- Problem: The specification tables 9 and 27 do not give the message texts of these three failures, and no existing source file reads or writes the server contact file. `plan.py check --warnings` reports a failure-text warning for both steps.
- Options: (a) `not_readable` keeps the message of `readPrivateFile` (the disk error text), `not_correct` is `failure("not_correct", "The server contact file is not correct.")`, and `file-not-writable` keeps the message of `writeServerContact` (the disk error text); (b) another exact set of texts
- Proposal: (a), because `src/controller/data-model/private-file.ts` already returns the disk error text for the two file errors and one fixed sentence for invalid contents keeps the token out of every message.
- Evidence: `src/controller/data-model/private-file.ts` `readPrivateFile` and `writePrivateFile`; `plan.py check docs/build/m3-agent/sprint-01.md --warnings` lines for M3-S1-T02 steps 2 and 7.
- Status: open

## M3-S1 question 2 The exact next-step sentences of NEXT_STEP are not given

- Task: M3-S1-T04
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T04 step 1; src/shared/api/errors.ts `NEXT_STEP`
- Quote: "export `ApiError`, `apiErrorSchema` with the fields of table 27, and `NEXT_STEP` with one sentence for each `ErrorCode`, for example `Correct the value and try again.` for `parameter-not-valid`."
- Problem: The specification gives table 28's condition for each code but no next-step sentence, and only one example is in the card. The `NEXT_STEP` value is shown in every error answer under DGN-24.
- Options: (a) add one exact sentence for every code of `ERROR_CODES` to step 1 of the card; (b) keep one fixed sentence for all codes; the tests of API-12 DGN-16 check only that the keys equal `ERROR_CODES` and that no sentence is empty
- Proposal: (a), because DGN-16 requires a next step that gives the person one action, and table 28 gives the condition of each code but not the action.
- Evidence: `src/shared/errors/error-codes.ts` and table 28 of `docs/specs/interfaces/server-interface.md`; the test `API-12 DGN-16` asserts only the keys and non-empty values.
- Status: open

## M3-S1 question 3 The Host form of an IPv6 address in windowAddresses is not given

- Task: M3-S1-T05
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T05 step 1 and step 2; M3-S1-T01 step 2
- Quote: "The result is `127.0.0.1:<port>`, `localhost:<port>` and `<address>:<port>` without a double entry." / "the header `Host` in small letters must be in the list."
- Problem: For the permitted loopback address `::1`, `<address>:<port>` gives `::1:4310`, but an HTTP `Host` header and T01's URL use `[::1]:4310`. The card does not state whether `windowAddresses` adds the square brackets for IPv6.
- Options: (a) `windowAddresses` writes `[<address>]:<port>` when the address contains `:`, as T01's `url` does; (b) keep `<address>:<port>` and refuse all IPv6 Host headers
- Proposal: (a), because T01 permits `::1` and gives its URL with square brackets, and a browser sends the bracketed form in the `Host` and `Origin` headers.
- Evidence: `docs/build/m3-agent/sprint-01.md` M3-S1-T01 step 2: "`url` is `http://<address>:<port>`, with square brackets around an IPv6 address."
- Status: open

## M3-S1 question 4 Handler.examine has two return types in the card

- Task: M3-S1-T08
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T08 Gives `Handler` and step 1, step 7, table Tests row `API-16: a repeat after an interruption examines the effect`
- Quote: Gives: "`examine?(params: unknown, context: CallContext): Promise<Outcome<unknown, ErrorCode>>`"; step 1: "Its `success` has a value of the type `Found<unknown>`: found with the result of the method, or absent."; test: "`examine` with `success(found(5))` gives 5 ... `success(ABSENT)` gives 1 run"
- Problem: The Gives signature says the success value of `examine` is `unknown`, while step 1, step 7 and the tests require `success` with a `Found<unknown>` value. The signature cannot be changed in this preparation session (Gives is fixed).
- Options: (a) change the Gives signature of `Handler.examine` to `Promise<Outcome<Found<unknown>, ErrorCode>>`; (b) change step 1, step 7 and the tests to use an `Outcome<unknown>` value
- Proposal: (a), because the tests pass `success(found(5))` and `success(ABSENT)`, and the later cards (M3-S2-T08 `lifecycleHandlers`, M3-S2-T13 `terminal.shell`) expect `examine` to answer a `Found` value or `ABSENT`.
- Evidence: M3-S1-T08 Gives `Handler`; step 1 and step 7; test row `API-16: a repeat after an interruption examines the effect`; `docs/build/m3-agent/sprint-02.md` M3-S2-T08 step 6 says `examine` gives its `workspaceObject` or `ABSENT`.
- Status: open

## M3-S1 question 5 The failure messages of operation-id-absent and operation-id-reused are not given

- Task: M3-S1-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T08 steps 4 and 5
- Quote: "Without `context.operation`, give `failure(\"operation-id-absent\", ...)`." / "A different method or hash gives `failure(\"operation-id-reused\", ...)` and runs nothing (API-17)."
- Problem: The card gives neither message text, and no specification decides them. `plan.py check --warnings` reports failure-text warnings for steps 4 and 5.
- Options: (a) `failure("operation-id-absent", "The change has no operation identifier.")` and `failure("operation-id-reused", "the operation identifier belongs to a different operation")`; (b) another exact pair
- Proposal: (a), because the second text is the existing message of `src/controller/store/run-operation.ts` for the same condition, and the first states the table 28 condition of `operation-id-absent`.
- Evidence: `src/controller/store/run-operation.ts` `reusedIdentifier`; table 28 of `docs/specs/interfaces/server-interface.md`; `plan.py check docs/build/m3-agent/sprint-01.md --warnings` lines for M3-S1-T08 steps 4 and 5.
- Status: open

## M3-S1 question 6 The message texts of the client results that are not known are not given

- Task: M3-S1-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T09 steps 4 and 5
- Quote: step 4: "`outcome: \"not known\"` gives `unknown(\"no_answer\", <cause>)`."; step 5: "Without a connection, give `unknown(\"no_answer\", ...)`; at the time limit `unknown(\"timeout\", ...)`; for a connection that ends in the answer `unknown(\"connection_lost\", ...)`; for each other body `unknown(\"bad_answer\", ...)`."
- Problem: The specification gives the result kinds and the client is told to record not known, but no message text is given for these five cases. The card has placeholders in both steps.
- Options: (a) use `error.cause` for the server's `outcome: "not known"`; `"The server did not answer."` for no connection; `"the request has no answer before its time limit"` for timeout; `"the link is closed before the answer"` for connection lost; and `"the answer does not have the fields of its operation"` for bad answer; (b) another exact set of texts
- Proposal: (a), because the timeout and bad-answer texts already exist in `src/shared/link/session.ts`, the server error already gives its `cause`, and the no-connection text matches the supervisor no-answer wording.
- Evidence: `src/shared/link/session.ts` lines 27 and 29 (`TIMEOUT_TEXT`, `BAD_ANSWER_TEXT`); `src/controller/transport/workspace-link.ts` `CONNECTION_LOST_TEXT`; `docs/build/m3-agent/sprint-01.md` M3-S1-T09 steps 4 and 5.
- Status: open

## M3-S1 question 7 The sources of several fields of Workspace in workspaceObject are not given

- Task: M3-S1-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T10 step 5; table 16 row `Workspace` of `docs/specs/interfaces/server-interface.md`
- Quote: "Export `workspaceObject`. It reads the record with `workspaceKind`; `state` is the stored state, and `shown.state` of the view gives `shown`. `terminals` has one entry for each of `terminals()` of `statusOf`, and is empty without an open link."
- Problem: Table 16 requires `harness`, `branch`, `base`, `stateAt`, `controlled`, and `route` (and optional `model`, `role`, `parentId`, `cause`, `archivedAt`, `pinnedAt`). The card gives sources only for `state`, `shown` and `terminals`; no source is given for `stateAt`, `controlled`, `route`, `cause`, or the mapping of `harness`/`model` from the workspace record or project.
- Options: (a) `harness` and `model` from the record's `startSettings` (or project defaults), `branch`/`base` from the record, `controlled` from `view.own`, `cause` from `view.shown.cause`, `route` `"fail"` if the record has `networkFault` else `"ok"`, `stateAt` from the controller clock, `role`/`parentId` from the record, and omit `archivedAt`, `pinnedAt`, `agent` and `progress` until M3-S2/M3-S3 add them; (b) another exact mapping
- Proposal: (a), because each named field has that source in the existing record or view, and the later cards M3-S2-T08 and M3-S3-T08b add `pinnedAt` and `agent` in separate steps.
- Evidence: `src/shared/records/projects.ts` `workspaceSchema`; `src/controller/lifecycle/workspace-view.ts` `WorkspaceView`; `src/controller/lifecycle/create-workspace.ts` `startSettings`; `docs/build/spec-gaps.md` row "Fields of a workspace record for clients" (M3-S2-T08).
- Status: open

## M3-S1 question 8 The source of Host.facts and lastCheck in hostObject is not given

- Task: M3-S1-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T10 step 4; table 16 rows `Host` and `HostFacts`
- Quote: "The host state comes from `controller.hosts.status`. `containersKnown` is `true` only for an `online` host with a container list."
- Problem: Table 16 gives the `Host` object optional `facts` and `lastCheck`, but the card gives no source or conversion for them. Existing `HostFacts` has `engine`/`system`/`mark` with `Known` values and uses the processor name `x86_64`, while table 16 uses flat names such as `arch` with `"x64"`, and `cgroup`/`nesting` have no direct existing fact.
- Options: (a) fill `facts` only from known members of `status.facts` with the table 16 names and map `x86_64` to `x64`, leave unknown and unsupported facts out, and use `status.lastGoodCheck` for `lastCheck` or omit it when absent; (b) another exact mapping
- Proposal: (a), because table 16 says an absent fact field means that the fact is not known, and the existing `Known` values already say which facts are known.
- Evidence: `src/controller/hosts/examination.ts` `HostFacts`; `src/controller/hosts/engine-facts.ts` `EngineFacts`; `src/controller/hosts/system-facts.ts` `SystemFacts`; `src/controller/hosts/host-state.ts` `HostStatus`.
- Status: open

## M3-S1 question 9 The result of agent.seen when Store.put fails is not given

- Task: M3-S1-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T10 step 8; M3-S1-T10c test row `STO-3: a change that the store refuses gives its cause`
- Quote: "`agent.seen` writes a `seenMarkKind` record with `Store.put`: the workspace, the turn and `clock.now()`." / test: "`agent.seen` gives `failure` with the reason `store-not-writable`. `error.cause` contains `disk refused the write`, and `state` has no seen mark."
- Problem: `Store.put` returns `Outcome<number, StoreRefusal>`, whose reasons are `not_writable`, `invalid`, `write_timeout` and `bad_record`, not an `ErrorCode`. The card does not say whether `agent.seen` maps that failure to `store-not-writable` or how it keeps the store message; `Handler.run` requires `Outcome<unknown, ErrorCode>`.
- Options: (a) a `failure` of `Store.put` gives `failure("store-not-writable", result.message)` and an `unknown` gives `unknown(result.cause, result.message)`; (b) another exact mapping
- Proposal: (a), because it keeps the store's message (which contains the disk refusal) and T10c expects `store-not-writable`; `withCode` in M3-S1-T08 already makes the same mapping for store refusals.
- Evidence: `src/controller/store/store.ts` `StoreRefusal` and `Store.put`; `src/controller/server-interface/call-target.ts` planned `Handler`; `docs/build/m3-agent/sprint-01.md` M3-S1-T10c test row STO-3.
- Status: open

## Order

### Cards that need another card not in `Depends on` or `Uses`

- M3-S1-T03, M3-S1-T05, M3-S1-T06 and M3-S1-T07 change `src/server/server.ts` and its server options, created by M3-S1-T01, but do not name M3-S1-T01 in `Depends on` or `Uses`. They still reach T01 through the dependency chain (`T02 -> T01`, `T04 -> ... -> T01`, `T05 -> ... -> T01`, `T06 -> ... -> T01`).
- The other M3-S1 cards that use an M3-S1 name or an M3-S1 file name that card in `Uses` or reach it through the chain of `Depends on`. (M3-S1-T09's uses of T03 and T04 are in `Uses`; its direct `Depends on` is reported below.)

### `Depends on` that no name, file or behavior needs

- M3-S1-T08 depends on M3-S1-T04, but uses only `Controller` (T02), `CallContext`/`CallTarget` (T03), M0 names and new files. It could depend on M3-S1-T03 instead and run at the same time as M3-S1-T04.
- M3-S1-T08b depends on M3-S1-T08, but uses only `Controller` (T02) and M2 names/files. It could run at the same time as M3-S1-T08.
- M3-S1-T08d depends on M3-S1-T08b, but uses only `ProjectSettingKey` and `PROJECT_SETTINGS` of M1. It has no M3 dependency and could run at the same time as M3-S1-T08b.
- M3-S1-T09 depends on M3-S1-T06 and M3-S1-T08, but uses only M0 names, `METHODS`/`CallContext`/`RecordingTarget`/`defineMethod` (T03), and `apiErrorSchema`/`ApiError` (T04). It needs M3-S1-T04 (which brings T03), and both current dependencies could be removed if T04 is put in `Depends on`.

### Files that several cards of this sprint change

- `src/server/server.ts` (T01 creates; T02, T03, T05, T06, T07 change): not only separate additions. T02, T03, T05 and T07 change the one `ServerOptions` declaration line, and T02, T03, T05, T06 and T07 each change the route handling and start of `startServer`.
- `src/shared/api/method.ts` (T03 creates; T04 changes): T04 changes the existing `MethodDefinition` declaration line; not a separate addition.
- `src/server/calls.ts` (T03 creates; T04, T06, T09 change): T06 changes the `CallDeps` declaration and adds the `login.code` branch; T04 changes the error path and request logging in `handleCall`; T09 changes the `CallContext` headers in `handleCall`. These touch the same type and function, not only separate lines.
- `src/server/calls.test.ts` (T03 creates; T04, T09 change): T04 and T09 add or change tests in the same file; the test helpers and imports are shared, though the test rows are separate lines.
- `src/server/serve.ts` (T02 creates; T10b, T10c change): T10b changes the `serveController` body; T10c adds the separate `startAndServe` export and calls `serveController`. T10c's addition is separate, but it depends on T10b's behavior.
- `src/server/serve.test.ts` (T02 creates; T10b, T10c change): T10b and T10c append separate test rows; a client helper and imports are shared.
- `src/controller/components/start-controller.ts` (T02, T08b change): T02 completes the `Controller` type (already present in the source), T08b changes the `startController` options and passes the open function; the declarations are separate, but T08b uses the `Controller` of T02.
- `src/controller/components/workspace-access.ts` (T08b creates; T08c changes): T08c adds the separate `statusOf` export and its imports; otherwise separate lines.
- `src/controller/components/workspace-access.test.ts` (T08b creates; T08c changes): T08c adds separate tests at the end; imports are shared.
- `src/testing/test-controller.ts` (T08b creates; T08c changes): T08c adds the separate `benchController` export and its imports; otherwise separate lines.
