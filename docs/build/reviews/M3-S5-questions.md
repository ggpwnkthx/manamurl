# M3-S5 preparation

Question <k> of the preparation is Q-<k + 426> of docs/build/questions.md (Q-427 to Q-450).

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
