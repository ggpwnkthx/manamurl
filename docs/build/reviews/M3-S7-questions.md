# M3-S7 preparation

Question <k> of the preparation is Q-<k + 225> of docs/build/questions.md (Q-226 to Q-259).

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S7-T02: credential-store.test.ts needs `openStore`, `ALL_RECORD_KINDS` and a test clock/id source to build a store and directories; none is in `Uses` or `Depends on` (M0-S2-T01b, M0-S3-T02, M0-S1-T08).
- M3-S7-T03: calls.test.ts needs `startTestController` (M3-S1-T08b), `createCallTarget` (M3-S1-T08) and the `state` method (M3-S1-T10) to exercise the handler and state list; only `productHandlers`, `stateHandlers`, `Handler` and `SCRIPTED` are listed.
- M3-S7-T04b: the end-to-end test needs the test target/controller helpers (`forEachTarget` from M1-S1-T12, `startTestController` from M3-S1-T08b, and engine inspection helpers) not in `Uses`/`Depends on`.
- M3-S7-T04c: step 3 sends `term.type` through the room link and needs `requestChange`/`WorkspaceLink` from M2-S6-T05, not in `Uses`; the e2e test also needs `startTestController` (M3-S1-T08b).
- M3-S7-T05: step 5 uses `ClaudeFactName` facts added by M3-S7-T01 (only transitively behind T02-T04c) and the test `LGN-45: the view of a harness names its providers` needs a controller from `startTestController` (M3-S1-T08b), neither in direct `Uses` nor `Depends on`.
- M3-S7-T08: needs `Controller.harnesses`/`HarnessSet` (M3-S3-T01), `workspaceKind` and `Store` (M0-S3-T02b, M0-S2-T10, M0-S3-T01) to read the workspace and write copy records; the test also needs `SCRIPTED` (M3-S3-T02b) and `startTestSupervisor` (M2-S5-T04), none listed.
- M3-S7-T08b: `login.out` needs the harness list behind `Controller.harnesses` (M3-S3-T01) for `keyNameOf` and `Store.list`/delete (M0-S2-T10) for copy records; not listed.
- M3-S7-T10b: needs `Controller.harnesses`/`HarnessSet` (M3-S3-T01), `workspaceKind`/`Store` (M0-S3-T02b, M0-S2-T10) and `Controller.credentials` (M3-S7-T02) to find the harness and read/store the login; not in `Uses`.
- M3-S7-T11: the pseudo-terminal test needs `makeCliBench`/`CliBench` (M3-S2-T04), not in `Uses` (question 26).
- M3-S7-T12b: needs `agentRunKind`/`workspaceKind` and `Store.list` (M0-S3-T02b, M0-S3-T05/M0-S2-T10) to find newest runs and workspaces of the host, and `Controller.loginChanges` (M3-S7-T08b) to call `sendToAll`; none listed.
- M3-S7-T13: needs the `state` method (M3-S1-T10), `makeCliBench`/`CliBench` (M3-S2-T04) for login.test and the demo/CLI connection types from M3-S2-T01; not in `Uses`.
- M3-S7-T14: needs `startTestController` (M3-S1-T08b) and a credential-store fixture for workspace-rules.test.ts, plus the `start.ts`/`route-check.ts` behavior in question 33; not in `Uses` or `Depends on`.

### (b) `Depends on` that no name, file or behavior of the depender needs

- M3-S7-T02 -> M3-S7-T01: T02 uses no name, file or behavior of T01 (the facts file is not read by credential-store).
- M3-S7-T03c -> M3-S7-T03b: harnessImages uses selectVersion/ensureVersionImages/harnessImages, not the key environment or start-agent changes of T03b.
- M3-S7-T04 -> M3-S7-T03c: account-server does not call harnessImages or any file/name of T03c.
- M3-S7-T05 -> M3-S7-T04c: T05 uses AccountElement (T04) and buildHarnessEnvironment (T03b), not sign-in.ts or login.open/save (T04c).
- M3-S7-T07 -> M3-S7-T06: login-put installs generic copy content and does not call makeWorkspaceCopy or assertNoRefreshToken; it needs T02/T03 for LoginPutParams/credentials but not T06.
- M3-S7-T10 -> M3-S7-T09: login-look only uses readCopyRecord (T07) and installLogins (T07); removeInstalledCopies (T09) is not used.
- M3-S7-T12 -> M3-S7-T11: T12 reads the existing `host.logins` record through hostPermitsLogins; it uses no name, file or behavior added by T11.
- M3-S7-T12 -> M3-S7-T10b: T12 uses T05, T03b, T08 and T04; no name or behavior of T10b is in its `Uses` (the shared send-logins.ts overlap is listed in (c)).
- M3-S7-T14 -> M3-S7-T13: T14 uses no CLI command, demo script or name from T13.

### (c) Files that several cards of this sprint change

- `src/controller/components/start-controller.ts` (T02, T04b, T08b, T12b, T14): T02/T04b/T08b/T12b add separate fields and initialisers (`credentials`, `rooms`, `loginChanges`, policy-change object); T14 changes the existing lifecycle parts/open call with `extras` and `ruleSources`, so its lines touch the existing call region and can conflict with the added fields.
- `src/controller/harnesses/start-agent.ts` (T03b, T08, T12): T03b adds environment values to the request before `term.open`; T08 inserts the `sendLogins` call before `term.open` in the same region; T12 changes the agent-run record write. T03b and T08 touch the same pre-open region.
- `src/controller/logins/calls.ts` (T03, T04c, T08b, T10b): T03 creates the handler table; T04c, T08b and T10b each add separate handler entries; T08b also changes the existing `login.token`/`login.save` handler bodies to call `sendToAll`, and T10b adds the `login.adopt` handler and `loginListOf` argument. The additions are separate lines except T08b's edit inside handlers T03/T04c created.
- `src/controller/logins/harness-environment.ts` (T03b, T05, T12): T03b creates the key selection; T05 replaces the selection body with `selectCredentials`; T12 modifies the `selectCredentials` call to add `hostLogins`. T05 and T12 change the same call/body lines.
- `src/controller/logins/select-credentials.ts` and `.test.ts` (T05, T12): T05 creates the function and tests; T12 changes `SelectionInput`, `LeftOutCause`, the environment/files/projectLogins handling and the tests. Same lines in the same function.
- `src/controller/logins/send-logins.ts` (T08, T10b, T12): T08 creates `loginListOf`/`sendLogins`; T10b adds the optional `also` parameter and copy content; T12 changes the `selectCredentials` call and host-policy filtering. T10b and T12 both change `loginListOf` lines; T12 also changes `sendLogins` line.
- `src/shared/api/logins.ts` (T03, T04c, T08b, T10b): each card adds separate method definitions and types (`login.token`/`Login`, five room methods/`RoomView`, three record methods, `login.adopt`); separate added blocks, no existing line changed.
- `src/shared/link/catalog.ts` (T07, T10): T07 fills the `login.put` row; T10 fills the `login.look` and `login.changed` rows. Separate catalogue entries on separate lines.
- `src/supervisor/logins/copy-record.ts` (T07, T09): T07 creates the file with record read/write/remove; T09 adds `removeInstalledCopies` as separate new lines.
- `src/supervisor/supervisor.ts` (T07, T10): T07 adds the `login.put` handler; T10 adds two handler entries; all are separate additions in the handler table (same surrounding block, no shared line).
- `src/testing/scripted-harness/definition.ts` (T03, T04): T03 adds `secrets` to `SCRIPTED`; T04 adds `accounts`, `domains` and `signIn`. Separate fields of the same object literal; same lines if formatted as one object edit.
- `tests/e2e/login-policy.test.ts` (T12, T12b): T12b adds test rows to the file T12 creates; separate test blocks.
- `tests/e2e/login-room.test.ts` (T04b, T04c): T04c adds test rows to the file T04b creates; separate test blocks.
- `tests/e2e/login-transfer.test.ts` (T08, T08b): T08b adds test rows to the file T08 creates; separate test blocks.
