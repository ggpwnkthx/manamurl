# M3-S4 preparation

Question <k> of the preparation is Q-<k + 259> of docs/build/questions.md (Q-260 to Q-283).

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
