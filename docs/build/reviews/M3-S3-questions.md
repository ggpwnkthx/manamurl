# M3-S3 preparation

Question <k> of the preparation is Q-<k + 353> of docs/build/questions.md (Q-354 to Q-373).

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
