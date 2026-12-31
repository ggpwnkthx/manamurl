# M3-S12 preparation

Question <k> of the preparation is Q-<k + 545> of docs/build/questions.md (Q-546 to Q-567).

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S12-T03 needs the method `workspace.remove` from M3-S2-T11 (`src/shared/api/workspaces.ts`) for its handler and effect registration; the card names `manamurl rm` but not the method.
- M3-S12-T03 also needs `manamurl removed` from M3-S11-T12c for its e2e test (`manamurl removed --json`), which is not in Uses.
- M3-S12-T04 needs the fields of `IgnoredFiles` (`paths`, `more`, `bytes`) from M3-S10-T09b and the `SnapshotReport`/`SavedWork` shape from M3-S11-T01/T02c for `report.ignored`; only `readRemovalEffect` is in Uses, not those types.
- M3-S12-T06 and M3-S12-T07 need a change to `src/controller/lifecycle/transitions.ts` (`changeState`/`StateChange`) for the same-transaction mark/removal writes; the file is in neither Files nor Uses (questions 7 and 10).
- M3-S12-T06's e2e test "Call the restart" needs the restart action (`restartWorkspace` of M2-S8-T02 or the CLI/API restart from M3-S2-T10), which is not in Uses.
- M3-S12-T07 needs `makeRemovalRecord`, `removalAnswer` and `removeWorkspaceRecords` from M3-S11-T11 and M0-S3-T09 for the post-T14 part moved into `continue-removal.ts`; they are not in Uses (step 2 says "the removal record" only).
- M3-S12-T07 needs `HostEngine`, `workspaceNames` and the volume-read behavior for step 3's absence check; they are not in Uses (question 11).
- M3-S12-T08's step 1 needs an action string and failure texts for `onlyPerson`/`not_found`/`not_offline`; question 12. Its `removeLostHostRecords` Uses entry still carries the old M0-S3-T09b signature while its own Gives has the new `options` signature.
- M3-S12-T09 needs `projectKind`, `workspaceKind`, `taskKind`, `scheduleKind`, `secretKind` and `removalKind` for its tests; these were added as `source` Uses entries. It also needs the `ProjectRecords` update behavior for the `removing` mark (question 16).
- M3-S12-T09b's `projectRemovalDeps` needs `Controller.credentials` and `openSecrets` (both in Uses) and `finishProjectRemovals` at the start of `start-controller.ts`; T09b Files changes `start-controller.ts` and T07 also changes it (see (c)).
- M3-S12-T09c step 1 needs `state` (M3-S1-T10) to select the project; it was added to Uses. Step 4 needs the message composition from question 17.
- M3-S12-T10 needs the after-T14 code of T07 and the effect helper details of question 18; its tests need task/schedule records from M3-S11/M3-S12-T09.
- M3-S12-T10b needs `serveTarget` (M3-S9-T01b), `manamurl ls` (M3-S2-T08b), `controllerFiles` (M0-S3-T12) and `runGit` (M1-S5-T01) to inspect the controller and mirror; they were added to Uses.
- M3-S12-T11 needs `makeSnapshotDeps` for its new test and the project/removal record kinds; they were added. Step 6 needs the `deleteRemoval` failure mapping of question 19.
- M3-S12-T11b needs `RecordingTarget` (M3-S1-T03) and `makeCliBench` (M3-S2-T04) for the recording-target test; they were added to Uses.
- M3-S12-T11c needs `projectRemovalDeps` (M3-S12-T09b) and the removal of a project with saved work; it was added to Uses.
- M3-S12-T12 needs `makeSnapshotDeps` for its unit test and `projectKind`, `hostKind`, `repositoryLabels`; they were added. It needs the cleanup-record delete rule of question 20.
- M3-S12-T13 needs the roadmap's commands (`manamurl serve`, `host add`, `project add`, `send`, `queue`, `checkpoint`, `restore`, `publish`, `approve`), the scripted harness writer `writeScriptedDefinition` (M3-S3-T02b) or `buildScripted`, and the program path/build rule; they are not in Uses (questions 21 and 22).

### (b) `Depends on` entries that the card's own names, files or behavior do not need

- M3-S12-T05 `Depends on: M3-S12-T04`: T05 uses no name or behavior of T04; T04 does not change `remove-workspace.ts` or any T05 file except the appended tests in `tests/e2e/removal.test.ts`. T05 can start after T03 (it uses `deleteWorkspaceObjects`, `SavedWork`, `stopContainers`, `runForSnapshot` and `removeWorkspace`).
- M3-S12-T07b `Depends on: M3-S12-T07`: T07b is a new e2e test file and uses only names from T01b/T03/T05/M3-S11 (`removeWorkspace`, `readRemovalEffect`, `makeSnapshotDeps`, `listRemovals`, `startScriptedWorkspace`, `serveTarget`, `runGit`); it needs no name, file or behavior of T07.
- M3-S12-T07c `Depends on: M3-S12-T07b`: T07b changes only a new test file; T07c changes `start.ts`, `open-lifecycle.ts`, `lifecycle-bench.ts` and a new test. It uses no name or behavior of T07b and could start after T07 (or earlier after its own Uses cards are present).
- M3-S12-T09 `Depends on: M3-S12-T08`: T09 uses no name, file or behavior of T08; its Files share only `src/shared/records/projects.ts` with T07, not T08. T09 could start after T07 (and after T04 for `stableEffect`).
- M3-S12-T10 `Depends on: M3-S12-T09c`: T10 uses no name, file or behavior of T09c (the CLI command); it changes `remove-project.ts`, `remove-project.test.ts`, `start.ts` and `create-workspace.ts`, and could start after T09b.
- M3-S12-T11 `Depends on: M3-S12-T10b`: T10b changes only the e2e test file; T11 changes `remove-project.ts`, `saved-work-list.ts`, the new removed-mirrors module and `shared/api/projects.ts`. T11 needs T10's `remove-project.ts` state but no name or behavior of T10b; it could start after T10.
- M3-S12-T12 `Depends on: M3-S12-T11c`: T12 uses no name of T11c (`listRemovedMirrors`, `project.removed`), and its Files share only `tests/e2e/project-removal.test.ts` with T11c (separate test blocks). T12 could start after T11, whose `remove-project.ts` change it needs.

### (c) Files that several cards change

- `src/controller/lifecycle/removal/remove-workspace.ts` (T01b create; T02, T03, T05, T06, T07 change): the changes touch the same function `removeWorkspace` and its `saveWork`/decision/removal-effect/final-snapshot/start/continue-removal code; same lines, must run in sequence.
- `src/controller/lifecycle/removal/remove-workspace.test.ts` (T01b create; T02 change): T02 appends the `SNP-48` test row to T01b's file; separate lines (only imports shared).
- `tests/e2e/removal.test.ts` (T01b create; T02, T03, T04, T05, T06, T07 change): each later card appends test blocks; separate test lines, only the import header is shared.
- `src/controller/lifecycle/removal/removal-effect.ts` (T03 create; T04 change): T04 changes `readRemovalEffect` by adding volume sizes/ignored files and stable effect ids; same function lines, sequence.
- `src/shared/records/projects.ts` (T07 change; T09 change): T07 adds the workspace `removal` field/schema and T09 adds the project `removing` field/schema; separate fields in separate schema declarations, separate lines (both only extend their own record).
- `src/controller/components/start-controller.ts` (T07 change; T09b change): T07 passes the second parameter to `connectLifecycle`; T09b calls `finishProjectRemovals` after the controller parts are made. Different lines and different wiring points; separate lines (import block shared).
- `src/controller/lifecycle/start.ts` (T07c change; T10 change): T07c adds `hostState` to `LifecycleDeps`; T10 changes `startWorkspace` to refuse a project in `removing`; different declarations/functions, separate lines.
- `src/controller/projects/remove-project.ts` (T09 create; T10, T11, T12 change): T10 changes `readProjectEffect`/`removeProject` for agents, T11 changes `removeProject` for the mirror/`cleanMirror`, and T12 changes `removeProject`'s transaction and end for host cleanup; these touch the same `removeProject`/`readProjectEffect` bodies, so sequence is required.
- `src/controller/projects/remove-project.test.ts` (T09 create; T10 change): T10 appends four tests; separate test rows/lines, shared imports only.
- `src/shared/api/projects.ts` (T09b change; T11 change): T09b adds `project.remove`; T11 adds `project.removed`; separate definitions/lines.
- `src/controller/projects/calls.ts` (T09b change; T11c change): T09b adds `projectRemovalDeps`, the `project.remove` effect registration and handler; T11c adds the `project.removed` handler; separate lines (imports and the handlers map shared but new entries separate).
- `src/controller/projects/calls.test.ts` (T09b change; T11c change): T09b adds four tests and T11c appends one; separate test rows/lines.
- `tests/e2e/project-removal.test.ts` (T10b create; T11c, T12 change): T11c and T12 append separate test blocks; separate lines, shared imports/setup.
- `scripts/demo/m3.sh` is created by T13 and changed later by M3-S13-T14 (not in this sprint); no overlap with another card of M3-S12.
