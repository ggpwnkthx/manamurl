# M3-S9 preparation

Question <k> of the preparation is Q-<k + 567> of docs/build/questions.md (Q-568 to Q-605).

## Order

### (a) Cards that need a name, file or behavior of another card not in their own `Depends on` or `Uses`

- M3-S9-T02: the test of `checkTargetBranch` calls `controller.projects.set` (`ProjectService.set`, M1-S5-T05b), which is not in `Uses` (`Controller.projects` names only the service, M1-S5-T15).
- M3-S9-T05b: the test of `origin-runner.test.ts` calls `pushCommit` and so needs `startGitFlowBench` (M3-S9-T01), which is not in `Uses`; step 4 also names callers that belong to cards not in `Uses` (M3-S9-T02 `check-branch.ts`, plus existing M1/M2 files; see question 12).
- M3-S9-T06: `run-git.ts` imports `runHostCommand` and the process-group kill is in `src/controller/transport/host-command.ts` (M1-S1-T01/M1-S1-T03), not in `Uses`; the change to that file is not in `Files` (question 15).
- M3-S9-T07: the test of an origin that does not answer calls `startTestController` (M3-S1-T08b), which was removed from `Uses` to stay under the 12-entry limit; steps 2 and 5 use the workspace and project records (`workspaceKind`, `projectKind`, M0-S3-T02b) and `Store.put`, `Store.transact` (M0-S2-T01b, M0-S2-T04), none in `Uses`.
- M3-S9-T07b: test `readRepositoryStatus` and `countCommits` read the workspace and project records (`workspaceKind`, `projectKind`, M0-S3-T02b) and `readRef`/`workspaceRef` (M1-S5-T10) without those entries in `Uses`; the controller test uses `defaultScript` (M2-S5-T04) and `runProgram` (M0-S1-T09) not in `Uses`.
- M3-S9-T08: step 2 reads workspace and project records (`workspaceKind`, `projectKind`, M0-S3-T02b), and steps 4 and 5 store and list requests (`Store.list`, `Store.put`, M0-S2-T01b/M0-S2-T10) without those entries in `Uses`; the test of the origin branch calls `runProgram` (M0-S1-T09) not in `Uses`.
- M3-S9-T08b: step 4 (same `op` twice) needs an operation record with `runOperation` and `Store` (M0-S2-T11), which is in no `Uses` entry and no `Files` entry (question 22).
- M3-S9-T09: the test makes requests with `requestPublication` (M3-S9-T08), which is in `Depends on` (T08) but not in `Uses`; steps 5 and 6 store and change requests with `Store.put`/`Store.transact` (M0-S2) and read `workspaceKind`/`projectKind` (M0-S3-T02b) without entries.
- M3-S9-T09b: the test makes a request with `requestPublication` (M3-S9-T08), which is neither in `Uses` nor directly in `Depends on` (T08 is only transitive through T09); step 5 reads requests with `Store.list` (M0-S2-T10) without an entry.
- M3-S9-T10: step 5 uses the guest-socket behavior `startGuestSocket(path, answer)` and `SupervisorPart.onGuestLine` from M3-S3-T06b, which is in no `Depends on` or `Uses` entry; the e2e test needs `publicationRequestKind` (M0-S3-T06b, added to `Uses`) and a way to read the request identifier.
- M3-S9-T11: tests need `makeGitRepository` and `runProgram` (M0-S1-T09) and a way to set the project setting to `allow` (`ProjectService.set`/`Store.put`, M1-S5-T05b/M0-S2), none in `Uses`.
- M3-S9-T12: the e2e test needs `waitForMarker` or `waitForText` of `src/testing/scripted-workspace.ts` (M3-S3-T03), not in `Uses`; the unit tests need a client adapter around `RecordingTarget` not named by `Uses`.
- M3-S9-T12b: the e2e test needs `waitForMarker` or `waitForText` (M3-S3-T03), removed from `Uses` to stay under the 12-entry limit; the unit test needs an in-memory terminal stream or a pseudo-terminal helper not named in `Uses`.
- M3-S9-T13: `pullToDirectory` needs the workspace and project records (`workspaceKind`, `projectKind`, M0-S3-T02b) and the test needs `runProgram` (M0-S1-T09), none in `Uses` after the entry limit.
- M3-S9-T14: the script needs `startScriptedWorkspace`/`E2eTarget` (M3-S3-T03/M1-S1-T12) for `waitForText`, `ProjectService.set` or project records to set `deny`/`allow`, and engine helpers `workspaceNames`, `repositoryVolumeName`, `readEngine`, `changeEngine`, `controllerFiles`, `workspaceKind`, `projectKind` (M0/M1/M2 cards) for cleanup; none are in `Uses` (questions 37 and 38).

### (b) `Depends on` that no name, file or behavior of that card needs

- M3-S9-T02 `Depends on: M3-S9-T01b`: T02 uses only `startGitFlowBench` of M3-S9-T01 and M0/M1 source files, not `served-target.ts`, `scripted-workspace.ts` or `e2e-target.ts` of T01b; T01 alone suffices.
- M3-S9-T04 `Depends on: M3-S9-T02b`: T04 changes only `src/testing/git-server.ts` and its test and uses only M0 helpers; T02b's `workspace.publish`/`Published` are not used.
- M3-S9-T06 `Depends on: M3-S9-T03b`: T06 changes `run-git.ts` and creates `progress.test.ts`; it uses no `handover.ts` name, file or behavior and T03b uses no T06 behavior.
- M3-S9-T07 `Depends on: M3-S9-T06`: T07 creates `verify-operation.ts` and changes publish/fetch/start-controller; it uses no timeout or progress behavior of T06, and its tests use `hang-after-push`, not the idle limit.
- M3-S9-T07b `Depends on: M3-S9-T07`: T07b changes repository status, supervisor and calls; it uses `RepositoryStatus`/`repo.status` of T02b, `fetchWorkspaceHead` of T01 and M1/M2 helpers, not `verify-operation.ts`.
- M3-S9-T08 `Depends on: M3-S9-T07`: T08 creates `publication-request.ts` and changes message records; it uses `publishCommit`/`checkTargetBranch` of T02/T02b and `fetchWorkspaceHead` of T01, not `verifyPush`/`continuePublications` of T07.
- M3-S9-T09b `Depends on: M3-S9-T08b`: T09b defines `inbox.publication`/`inbox.publish` and state list; it uses `decideRequest` of T09, `publishCommit` of T02b and M3-S1 handlers, not `agentPublish` or the link schema of T08b.
- M3-S9-T11 `Depends on: M3-S9-T09b`: T11 changes target branch, push, publish, publication request and calls; it uses `decideRequest` of T09, `requestPublication` of T08 and `publishCommit`/`publishAsPerson` of T02b, not `inbox-calls.ts`, `inbox.ts` or `PublicationView` of T09b.
- M3-S9-T13b `Depends on: M3-S9-T12`: T13b creates `src/cli/commands/pull.ts` and its tests; it uses `workspace.pull` of T13 and M3-S2/M3-S3 helpers, not `statusText` or `PUBLISH_COMMANDS` of T12. Both change `src/cli/command.ts` only by separate additions (see (c)), so they can run together if the merge keeps both additions.

### (c) Files changed by several cards of this sprint

- `src/controller/git-flow/run-git.ts` (T01, T05, T06): T01 adds `GitCall.env/settings`, environment overrides and a refused text; T05 adds `GIT_ASKPASS`/`SSH_ASKPASS` and `returned error: 30`; T06 adds `--progress`, the `// GIT-28` comment and the timeout message. Within `gitEnvironment`/`runGit` T01 and T05 add adjacent but separate lines, and T06 changes the argument/result handling; merge needs care in the same function body but adds separate lines.
- `src/controller/git-flow/publish.ts` (T02b create, T07, T11): T07 changes `publishCommit` around the push and open record; T11 changes `publishCommit` before the push and adds `replaces`/`foreign_branch`/`branch_moved` plus `PublishInput`/`PublishRefusal`. T07 and T11 change the same `publishCommit` lines and order matters; they are not separate additions.
- `src/controller/git-flow/push.ts` (T02 create, T05b, T11): T05b changes the origin call to `controller.runOrigin`; T11 adds `examineTarget`, the lease flag and `branch_moved` in the same `pushCommit`; same lines, not independent.
- `src/controller/git-flow/publication-request.ts` (T08 create, T11): T11 adds the `foreign_branch` -> open-request branch in the same `requestPublication`; same function body, not a separate registry addition.
- `src/controller/git-flow/calls.ts` (T02b create, T07b, T11, T13): T02b creates `gitFlowHandlers`; T07b adds the `repo.status` handler; T11 changes the existing `workspace.publish` handler and its refusal mapping; T13 adds the `workspace.pull` handler. T07b and T13 add separate entries; T11 changes lines of the existing `workspace.publish` entry, so T11 needs T02b merged first.
- `src/controller/git-flow/verify-operation.ts` (T07 create, T09): T09 changes `continuePublications` for `approved` requests in the function created by T07; same function body, not separate additions.
- `src/controller/components/start-controller.ts` (T05b, T07, T08b): T05b adds `runOrigin` field/initialization; T07 adds `openPublicationKind` to the store kinds and calls `continuePublications` after the start; T08b calls `registerSupervisorRequests`. These are mostly separate additions at different places, but all three edit the controller setup and return area.
- `src/controller/server-interface/state.ts` (T02b, T09b): T02b adds `gitFlowHandlers` to `productHandlers`; T09b adds the `inbox` list to `state`/`stateHandlers`. Separate functions/additions; could merge independently.
- `src/shared/api/repository.ts` (T02b create, T09b, T13): T09b adds `PublicationView`; T13 adds `Pulled` and `workspace.pull`; separate additions to the same new file.
- `src/shared/link/catalog.ts` (T02b, T08b): T02b gives `repo.status` link schemas; T08b gives `agent.publish` schemas; separate entries, independent additions.
- `src/supervisor/supervisor.ts` (T07b, T10): T07b adds the `repo.status` link handler; T10 routes guest-socket `agent.publish`; different areas and separate additions.
- `src/cli/command.ts` (T12, T12b, T13b): each adds imports and one `*_COMMANDS` spread to `COMMANDS`; separate additions to the same array/import block, mergeable if all are kept.
- `tests/e2e/cli-publish.test.ts` (T12 create, T12b change): T12b appends tests to the file created by T12; T12b needs T12 first.
