# M3-S16 preparation

Question <k> of the preparation is Q-<k + 517> of docs/build/questions.md (Q-518 to Q-530).

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S16-T01 step 4 names `setHostState` of the bench (M3-S12-T07c) but its Uses is already at 12 entries and has no entry for `LifecycleBench.setHostState`.
- M3-S16-T02 step 4 needs a way to make a mirror reference and a removal record for `DAT-38`; no entry names `makeRemovalRecord`, `removeWorkspaceRecords` or a record kind. The test `DAT-23` also uses `present()` of the problems without naming a problem key or `problems` entry.
- M3-S16-T03 tests use `manamurl removed --json` (M3-S11-T12b/c) and the removal record text; no entry names that command or record.
- M3-S16-T04 step 2 needs a Git LFS reader function/file not in its Uses or Files (question 3).
- M3-S16-T07 step 4 uses a migration-style store copy and `save` of `Controller.credentials` with NewLogin/LoginValues values; no helper for the copy is named.
- M3-S16-T08 needs `serveTarget`, `SCRIPTED_PACKAGE`, `Controller.settings`, `addException`, `ensureVersionImages`, `Controller.versionImages` and a host-entry option in `buildImage` (questions 4 and 5); its test also needs a lock-integrity check function (question 6).
- M3-S16-T08b needs `startTestContainer`, a controller/bench with `harnesses`/`versionSchedule`, a `HostEngine` builder and link request recording (question 7).
- M3-S16-T09 step 5 needs controller/server/project/start/approval/removal/image-list helpers and an exact 1.3.0 exit-1 program (question 9); `setLastGood` behavior for an absent host version record is open (question 8).
- M3-S16-T10 step 2 needs a bare origin repository under `startGitHostServer(root)`; no entry names the git command or `git clone --bare` helper.
- M3-S16-T11b step 3 needs scripted-definition copy, registration, controller/workspace start and record-reading helpers (question 10).
- M3-S16-T12b step 2 reads a process environment on the second host and step 4 runs `ssh -O check`; it now names `SecondHost.ssh`, `workspaceNames`, `controlPath`, `resolveDirectories` and `runProgram`.
- M3-S16-T12c needs `Controller.credentials`, `runProgram`, `makeGitRepository`/project setup, hosts list and `StoredLogin` (question 11).
- M3-S16-T12d needs controller/project/workspace helpers, `SelectionDeps` for `selectVersion`, approval and integrity-change calls (question 12).
- M3-S16-T13 needs `openE2eTarget`, controller/server/project, credentials/secrets and cleanup helpers (question 13).

### (b) `Depends on` entries that the card's own names, files or behavior do not need

- M3-S16-T02 `Depends on: M3-S16-T01`: T02 uses `removeWorkspace`/`readRemovalEffect` from M3-S12 and changes `delete-objects.ts`; it uses no file or name of T01. The two can start at the same time.
- M3-S16-T03 `Depends on: M3-S16-T01`: T03 changes `remove.ts` and its tests; it uses no name or file changed by T01. It can start beside T01 (both need the earlier M3-S12 product).
- M3-S16-T08b `Depends on: M3-S16-T08`: it uses no file or name of T08 (T08 creates only tests and its own harness-download tests); it can start after the earlier M3-S6 cards without T08.
- M3-S16-T10b `Depends on: M3-S16-T10`: T10b creates only `tests/e2e/volume-commits.test.ts`; it uses no name or file of T10 (T10 changes only test files too). It can start beside T10.
- M3-S16-T11b `Depends on: M3-S16-T11`: T11b creates only test files and uses no name or file changed by T11 (`messages.ts`, `read.ts`); it can start beside T11 after the earlier M3-S5 cards.
- M3-S16-T12c `Depends on: M3-S16-T12b`: T12c uses `addSecondHost`/`SecondHost` from T12, not a name or file changed by T12b (`host.ts`). It can start after T12 and T07 beside T12b.
- M3-S16-T12d `Depends on: M3-S16-T08`: T12d uses `addSecondHost` from T12 and the earlier M3-S6 harness images; it uses no name or file of T08. It can start beside T08 after T12.
- M3-S16-T13 `Depends on` entries it does not need: T04, T05b, T06, T08b, T10b, T11b, T12b, T12c, T12d, T02 (its script uses product commands and the helpers of T03, T07, T09, T12; it does not use the test files or new product names of those cards). T13 depends on T03 (rm output lines), T07 (`makeKnownTexts`/`findKnownTexts`), T09 (`pruneHostImages`), T12 (`addSecondHost`); the others can start in parallel.

### (c) Files that several cards of this sprint change

- `src/testing/snapshot-procedures.ts`: T05 creates it, T05b appends entries to `SNAPSHOT_PROCEDURES`; the additions are separate entries, the initial file must exist first (T05b depends on T05).
- `src/supervisor/snapshot/procedures.test.ts`: T05 creates it, T05b adds two test rows/entries; separate test blocks/lines, shared import header only.
- No other file in `Files` is changed by two cards of this sprint. `tests/e2e/known-texts.test.ts`, `tests/e2e/publication-hooks.test.ts`, `tests/e2e/volume-commits.test.ts`, `src/cli/commands/host.ts` (only T12b changes it), `src/controller/harnesses/start-agent.ts` (only T08b) and `src/controller/lifecycle/start.ts` (only T09) each have one changing card; the later cards that use `src/testing/second-host.ts` and `src/testing/known-texts.ts` only read them.
