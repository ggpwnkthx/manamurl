# M3-S11 preparation

Question <k> of the preparation is Q-<k + 480> of docs/build/questions.md (Q-481 to Q-517).

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S11-T02b step 1 moves the engine fetch of `takeCommits` into a helper that step 2 calls from `fetch-workspace.ts`; the helper has no name, exported signature or Gives entry, and its message question is question 1.
- M3-S11-T09 step 2 needs `linkKernelReport` (M2-S2-T07?/M2-S1-T14 kernel-report) and `auditRecorder` to build `auditMain` from `createAudit` for a link; neither is in Uses (questions 8 to 10).
- M3-S11-T09b step 6 changes `runForSnapshot`, but `src/controller/snapshot/snapshot-run.ts` is not in Files (question 37).
- M3-S11-T10 step 2 needs `workspaceKind` and `WorkspaceRecord` to select the records of the host; neither is in Uses (questions 12 to 15).
- M3-S11-T11 step 1 requires changing five earlier test files that construct `RemovalRecord`; they are not in Files (question 16).
- M3-S11-T12 tests need a way to insert two removal records, for example `removalKind` (M0-S3-T05) or `makeRemovalRecord`/`removeWorkspaceRecords`; none is in Uses (questions 17 to 19).
- M3-S11-T12b step 3 needs `runGit` and `controllerFiles` to list the references in the mirror; neither is in Uses (question 21).
- M3-S11-T12c step 3 needs the method `state` (M3-S1-T10) to read project names, and its test needs `removalKind` or `makeRemovalRecord`/`removeWorkspaceRecords` to seed records; none is in Uses (questions 22 and 23).
- M3-S11-T13 step 3 reads the Git LFS objects of pointer files, and its test needs a report built by `takeSnapshot` with the data of T06, T07 and T08; no LFS type or `SnapshotRef` entry is in Uses (questions 24 and 25).
- M3-S11-T14 step 1 needs `src/supervisor/supervisor.ts` in Files to pass `prepare` and `recovery` from `repo.init` to `initRepository` (question 26).
- M3-S11-T14b step 2 uses `createFromRemoval` and step 7 returns its reasons; the failure texts and mappings are questions 28 to 30.
- M3-S11-T14c step 1 needs `workspaceObject` and `viewsOf` to answer with `Workspace`, and step 4 needs `selectWorkspace` for duplicate names; its test needs `workspaceKind` to read the workspace record for `makeRemovalRecord`; none is in Uses, and Uses is at the 12-entry limit (questions 32 and 34).
- M3-S11-T15 steps 3, 6 and 7 need a way to run git in the mirror and in the new workspace and to select objects for cleanup, for example `runProgram` and `workspaceNames`; neither is in Uses (question 36). It also has the three controller calls that question 35 covers.

### (b) `Depends on` entries that no name, file or behavior needs

- M3-S11-T02b `Depends on: M3-S11-T02`: T02b needs no file or name of T02; it uses M3-S9-T01's `fetchWorkspaceHead` and M1-S5-T10's `takeCommits`. It could start before T01/T02.
- M3-S11-T03 `Depends on: M3-S11-T02c`: T03 uses T01's `takeSnapshot` and M3-S10's `runSafeGit`/`buildTrees`; it touches no file of T02c (`snapshot.ts` vs `snapshot-report.ts`/`save-work.ts`). It could start after T01 beside T02, T02b and T02c.
- M3-S11-T08 `Depends on: M3-S11-T07b`: T08 uses T06's `listOtherCommits`, T07's nested reports and T01's `takeSnapshot`; T07b changes only controller files. T08 could start after T07 beside T07b.
- M3-S11-T11 `Depends on: M3-S11-T10`: T11 uses T02c's `SavedWork`, T01's `SnapshotReport` and M0's `removeWorkspaceRecords`, and touches no file of T10. It could start after T02c beside T03 to T10.
- M3-S11-T13 `Depends on: M3-S11-T12c`: T13 uses T01's report and `takeSnapshot`, T06/T07's report data and M3-S10's `runSafeGit`; it needs no CLI or removal file of T12c. It could start after T07/T08 beside T09b to T12c.

### (c) Files that several cards of this sprint change

- `src/supervisor/snapshot/snapshot.ts` (T01, T03, T04, T05, T06, T07, T08): T01 creates the file; T03 to T08 change the same function `takeSnapshot` and the same report steps (index commit, compare, limit, other commits, nested, LFS). Same lines; sequence only.
- `src/controller/snapshot/save-work.ts` (T02c, T07b, T08b, T09, T09b): T02c creates the file; T07b, T08b and T09 change the same declaration `SnapshotDeps`, `makeSnapshotDeps` and `saveRunningWork` (questions and calls in sequence). T09b adds the new `saveWork` function at separate lines, but in the same file. Sequence for T02c -> T07b -> T08b -> T09, then T09b.
- `src/controller/snapshot/snapshot-run.ts` (T09, T09b, T10): T09 creates it; T09b changes the `snapshotRun` write in `runForSnapshot` (but the file is missing from T09b Files, question 37); T10 changes the audit path of `runForSnapshot` and adds `endInterruptedRuns`. Same function and nearby lines; sequence.
- `src/shared/records/projects.ts` (T09b, T14b): T09b adds the optional `savedWork` field; T14b adds the optional `recoveryOf` field. Separate new field lines in the same `workspaceSchema` object; only the surrounding block is shared.
- `src/controller/lifecycle/start-steps.ts` (T09, T14b): T09 moves the container start into `startMainContainer`; T14b changes `runCheckout` for `recoveryOf`. Different functions and declarations; separate lines, only imports shared.
- `src/shared/link/catalog.ts` (T02, T14): T02 replaces the rows `repo.snapshot` and `snapshot`; T14 adds `prepare`/`recovery` to `RepositoryInit` and the row `repo.init`. Different declarations and rows; separate lines.
- `src/shared/snapshot-report.ts` (T01, T02c): T01 creates the types and schemas; T02c adds the new `SavedWork` type and schema at separate appended lines.
- `src/controller/snapshot/calls.ts` (T12b, T14c): T12b creates `removalHandlers` with `removal.list` and `removal.delete`; T14c adds `workspace.fromRemoval` in the same map. Same function map, separate entry lines but same block; sequence.
- `src/controller/snapshot/save-work.test.ts` (T02c, T07b, T08b): T02c creates it; T07b and T08b append separate tests; only imports shared.
- `tests/e2e/snapshot.test.ts` (T02c, T05, T06, T07b, T08b): T02c creates it; T05, T06, T07b and T08b append separate test blocks; only imports shared.
- `src/controller/snapshot/snapshot-run.test.ts` (T09, T09b, T10): T09 creates it; T09b and T10 append separate test blocks; only imports shared.
- `src/controller/snapshot/calls.test.ts` (T12b, T14c): T12b creates it; T14c appends one test; separate lines.
- `tests/e2e/snapshot-run.test.ts` (T09b, T10): T09b creates it; T10 appends one test; separate lines.
- No other file is changed by more than one card of this sprint; all other Files entries create or change one file each.
