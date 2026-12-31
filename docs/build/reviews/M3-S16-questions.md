## M3-S16 question 1 The different-label removal message and next step conflict with the removal helper and Outcome

- Task: M3-S16-T02
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T02 step 3 and test `DAT-23: a volume with a different label gives one message`; src/controller/containers/remove-object.ts; src/shared/outcome.ts
- Quote: "In `delete-objects.ts`, the failure for a different label has the message `<object> has a different label: <label>. Manamurl did not remove it.` and the next step `Examine the object with the engine. Then remove the workspace again.` Return it one time, also if two objects have a different label: name each of them."
- Problem: M2-S1-T11 and Q-28 already fix the labels-differ message as `<name>: the label <key> is <value> and not <expected>. Examine the object and remove it with the engine if you do not need it.`, and an `Outcome` failure has no field for a next step. The test also asks for a non-empty next step and for `present()` problems, but no problem key, error body, or exact text for two objects is given, and the `deleteWorkspaceObjects` Gives result has only the reason `objects_stay`.
- Options: (a) keep the message of `labelDifference` from Q-28 and M2-S1-T11, return it once for the first object, and get the next step from the server error code `engine-refused` (M3-S1-T04 `NEXT_STEP`); the test checks the server error, not a problem (b) change `delete-objects.ts` to inspect every object first, compose one message naming all objects in a fixed separator, and raise one problem with a named key and the new next text
- Proposal: a, because the source and the earlier answer already decide the message, and T02 Files cannot change `remove-object.ts`, the API type or the problem records; if the test really needs separate error-body fields, (b) needs a named problem key and a separator added to the card.
- Evidence: src/controller/containers/remove-object.ts `labelDifference`; docs/build/questions.md Q-28; docs/build/m3-agent/sprint-12.md M3-S12-T01 step 6; `Outcome` in src/shared/outcome.ts has only `reason`, `message`, `externalText`.

## M3-S16 question 2 `Nothing was saved: <failure>` has no source field in Removal

- Task: M3-S16-T03
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T03 step 4 and test `CLI-54 CLI-19: the confirmed loss is in the record and in the output`; docs/specs/interfaces/server-interface.md table 16 row `Removal`
- Quote: "For a removal without saved work it prints `Nothing was saved: <failure>` in their place."
- Problem: The API `Removal` type of table 16 has no `failure`, `confirmedLoss` or `report` field: it has only `saved?`, `omitted`, `lossConfirmed` and the other row fields. The removal record keeps `confirmedLoss` and `report`, but M3-S11-T11 does not change `src/shared/api/workspaces.ts` and T03 Files changes only `remove.ts` and its tests, so `remove.ts` has no value to print after `Nothing was saved: `.
- Options: (a) make `removalAnswer` include `confirmedLoss?: Text` in `Removal` (update the type/schema of M3-S2-T11 and table 16, and M3-S11-T11), and T03 prints `confirmedLoss` as `<failure>`; an absent value prints the empty text (b) move the text into the removal record's `why` field and print `why`
- Proposal: a, because M3-S12-T01b step 7 and M3-S11-T11 step 4 put the failure text in `confirmedLoss` (the spec-gap row for M3-S11-T11 adds it to the removal record), and `why` is the separate removal reason.
- Evidence: docs/specs/interfaces/server-interface.md line 654 (fields of `Removal`); docs/build/m3-agent/sprint-11.md M3-S11-T11 step 4; docs/build/spec-gaps.md row "Mirror and report in a removal record".

## M3-S16 question 3 The Git LFS reader parameter has no function or file in the card

- Task: M3-S16-T04
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T04 step 2, Files and tests LNK-41; M3-S11-T01 `SnapshotOptions`; M3-S11-T08 `listLfsData`
- Quote: "Give the function that reads the data of a Git LFS file as a parameter with the product function as its default, so that a test can make it slow. It gives its bytes in pieces of at most 8388608 bytes, and each piece counts as progress."
- Problem: The card does not name the function or the file that owns it, and Files lists only `src/supervisor/snapshot/snapshot-request.ts`. The given snapshot code has only `takeSnapshot` with `onProgress` and a `take` parameter in `makeSnapshotHandler`; `listLfsData` only reads pointers, and the controller's `copyLfsObjects` is not in supervisor snapshot. The slow-snapshot test expects a real snapshot of 40 LFS files to take 20 minutes of the clock, so it is not clear which product function reads those bytes.
- Options: (a) name a new optional reader parameter on `takeSnapshot`/`SnapshotOptions` (default reads each `.git/lfs/objects` file in pieces of at most 8388608 bytes and reports progress), and add `src/supervisor/snapshot/snapshot.ts` to Files (b) keep Files and use the existing `take` parameter of `makeSnapshotHandler` with a test function that reads the 40 files and advances the clock, so no product reader is added
- Proposal: a, because step 2 asks for a product function as the default and LNK-41 is about the real snapshot, but the card must name the function and include its file; if only the progress handler is the subject, b is smaller.
- Evidence: docs/build/m3-agent/sprint-11.md M3-S11-T01 `SnapshotOptions` and M3-S11-T02 `makeSnapshotHandler`; M3-S11-T08 step 1; docs/build/m3-agent/sprint-16.md T04 Files.

## M3-S16 question 4 T08 step 1 lacks the controller, settings, approval and image-build names

- Task: M3-S16-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T08 step 1, Files and Uses; M3-S6-T09 `addException`; M3-S6-T11 `selectVersion`; M3-S6-T02 `SCRIPTED_PACKAGE`; M3-S6-T05b `ensureVersionImages`
- Quote: "In the end-to-end test, start `startRegistryServer`, publish the version `1.0.0` with `publishScriptedHarness`, and set `build.registry` to its address and `build.network` to `host`. Approve the version with an exception of a person, and build the image through `selectVersion`."
- Problem: The test has no controller, no way to set the global settings, no way to register the `scripted-package` harness definition, no person call to approve an exception, and no image function for the `SelectionDeps` of `selectVersion`. None of those helpers is in Uses or named in a step, and Files adds only tests.
- Options: (a) add to Uses `serveTarget`, `SCRIPTED_PACKAGE`, `Controller.settings`, `addException`, `ensureVersionImages` and `Controller.versionImages`, write the `SCRIPTED_PACKAGE` definition to the target's `harnesses.json` before `serveTarget`, set the two settings, call `addException` for 1.0.0 and wait for its approval before `selectVersion` (b) use `openE2eLifecycle` with changed `parts.images` and give the test its own controller/exception path
- Proposal: a, because those are the existing names of M3-S6, M3-S7 and M3-S9 and the test stays on the real target; it uses all 12 Uses slots of the card.
- Evidence: M3-S6-T11 `SelectionDeps`; M3-S6-T05b `ensureVersionImages`; M3-S6-T09 `addException`; M3-S6-T02 `SCRIPTED_PACKAGE`; M3-S9-T01b `serveTarget`; current T08 Uses has 6 entries.

## M3-S16 question 5 The build has no host-entry option for the IMG-16 block

- Task: M3-S16-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T08 step 3; src/controller/images/build.ts `ImageDefinition` and `buildImage`; M1-S3-T01
- Quote: "For IMG-16, add the names `registry.npmjs.org` and `registry.yarnpkg.com` with the address 127.0.0.1 to the build with the option for a host entry of the engine. A download from the public registry thus fails."
- Problem: `ImageDefinition` and `buildImage` have no field or option for a host entry, and no step names one; the engine build arguments are assembled in `src/controller/images/build.ts`, which is not in T08 Files. The card changes only test files, so the product cannot receive `--add-host` for those two names.
- Options: (a) add `hosts?: Readonly<Record<string, string>>` to `ImageDefinition`, emit `--add-host` in `buildImage` for both engines, and add `src/controller/images/build.ts` (and `build.test.ts` if needed) to T08 Files (b) leave product code unchanged and make the test use a wrapper engine program that adds the host entries to build calls
- Proposal: a, because IMG-16's verification requires blocking the public registry for the product build, and `buildImage` is the one place that composes the engine build command.
- Evidence: src/controller/images/build.ts lines 16-20 and 58-76 have no host-entry field or argument.

## M3-S16 question 6 No product function checks a stored lock file for a missing integrity value before a build

- Task: M3-S16-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T08 test `TST-51: a lock file without an integrity value builds no image`; M3-S6-T05 `resolvePackageLock`; M3-S6-T05b `harnessImageDefinition`; M3-S6-T05b `ensureVersionImages`
- Quote: "A package of the version record whose lock text has one package without `integrity` gives a `failure`, and the test engine got no `build`."
- Problem: `harnessImageDefinition` is a pure function returning an `ImageDefinition`; `resolvePackageLock` returns an existing `lock` text without reading it; `ensureVersionImages` passes the lock to the builder and would send a `build` command. No function named by the card or any giving card parses the stored lock and refuses a package without `integrity` before `build`, and T08 Files contains only test files.
- Options: (a) add a lock check in `ensureVersionImages` (or in `resolvePackageLock` when `lock` is already stored) that parses `packages` and returns a failure naming the package before `builder.ensure`; add `src/controller/images/image-set.ts` or `src/controller/harnesses/package-lock.ts` to T08 Files (b) move this test to the card that owns lock integrity validation and check the parser there
- Proposal: a, because TST-51 requires each image definition to check its downloads, and the test asserts the engine got no `build` command; the validation must run before `builder.ensure`.
- Evidence: M3-S6-T05 step 1 returns an existing `lock`; M3-S6-T05b step 5 calls `ensureWorkspaceImages` without validating `lock`; T08 Files lists no product file.

## M3-S16 question 7 T08b tests need container and controller helpers not in Uses

- Task: M3-S16-T08b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T08b steps 3 and 4, tests AST-28 and HRN-6; M3-S6-T07 `startTestContainer`; M3-S6-T05b `buildStartCommand`; M3-S1-T08b `startTestController`
- Quote: "Start this harness in a test container with the arguments and the environment of `buildStartCommand`, and with the test server as its package registry."
- Problem: The card's Uses has no `startTestContainer`, no controller with `harnesses`/`versionSchedule`, no `HostEngine` builder or host facts for the test container, and no way to see the recorded `term.open` requests for AST-28. It also has only 3 free Uses slots, which are not enough for the existing helper names.
- Options: (a) add `startTestContainer`, `openHostEngine`, `readEngineFacts`, `startTestController` and `startTestSupervisor` to Uses (or replace existing test-only entries) and state the exact HarnessTestContext values for the target (b) use `serveTarget`/`startScriptedWorkspace` and a real workspace for HRN-6, and a bench for AST-28, adding those helpers instead
- Proposal: a, because the test needs the real test container for HRN-6 and the link requests for AST-28; the exact context fields should be named in step 4.
- Evidence: current T08b Uses has 9 entries; M3-S6-T07 step 3 `startTestContainer`; M3-S1-T08b `startTestController`; M3-S6-T11b `term.open` `statusTested` field.

## M3-S16 question 8 `setLastGood` has no behavior when the host version record is absent

- Task: M3-S16-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T09 step 1, step 3 and test `IMG-36: only a start that reaches running sets the image`; src/shared/records/hosts.ts `HarnessOnHostRecord`
- Quote: "In `keep-rules.ts`, export `setLastGood`. It writes the image name into the host version record of the harness (table 2 of Data model, row \"Harness version on a host\") of `harnessOnHostKind` as `lastGoodImage`."
- Problem: The card does not say what `setLastGood` does when `harnessOnHostKind` has no record for the host and harness. A bench start with the default harness may have no such record because no version was selected, yet the test says a start to `running` with image `a` sets `lastGood` to `a`. The required `versions` field of the record would also have to be chosen.
- Options: (a) on an absent record, put a new record `{ hostId, harness, versions: [], lastGoodImage: imageName }` and return `success` (b) on an absent record return `failure("store_failed", ...)` and seed the host version record in the bench test before the start
- Proposal: a, because IMG-36 says the image that started a workspace is the last good image, and a harness without a package version has no harness-version record yet; `versions: []` states that no version is known there.
- Evidence: `harnessOnHostSchema` in src/shared/records/hosts.ts requires `hostId`, `harness`, `versions`; M3-S6-T11 only writes that record when `selectVersion` has a current version; T09 test uses `makeLifecycleBench` and `startWorkspace`.

## M3-S16 question 9 T09 end-to-end test lacks the controller, approval and failing-1.3.0 setup

- Task: M3-S16-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T09 step 5 and test `IMG-34 IMG-36: a real host keeps two versions and the last good image`; M3-S6-T06/T09; M3-S6-T11b; M3-S6-T02
- Quote: "In the end-to-end test, approve the versions 1.0.0, 1.1.0 and 1.2.0 one after the other, start one workspace with each of them, and remove the workspaces. Then publish 1.3.0 with a program that exits with 1."
- Problem: The card names no helper to start the controller/server/project, to approve versions (M3-S6 tests and exceptions), to build or start workspaces on the target, to remove them, or to read the engine image list after `pruneHostImages`. It also does not say how `publishScriptedHarness` makes the 1.3.0 program exit with 1 (`replace` needs an exact `from` and `to`, which are not given).
- Options: (a) add the needed names to Uses (`serveTarget`, `makeGitRepository`, `Controller.settings`, `Controller.versionImages`, `ensureVersionImages`, `addException`, `runCli` or `startScriptedWorkspace`) and state the exact replacement that makes 1.3.0 exit with 1 (b) move this end-to-end test into the existing `tests/e2e/harness-selection.test.ts` and reuse its helpers
- Proposal: a, because the test is new in T09 and needs a real host image list; the missing names and the exact 1.3.0 program text must be in the card. Uses is already at 12 entries, so the card needs a choice of entries to replace.
- Evidence: current T09 Uses has 12 entries and no `serveTarget`/`addException`/`Controller.versionImages`; M3-S6-T02 `publishScriptedHarness` only replaces existing text; M3-S6-T11b test file is `tests/e2e/harness-selection.test.ts`.

## M3-S16 question 10 T11b end-to-end test lacks the scripted-typed definition and workspace setup

- Task: M3-S16-T11b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T11b step 3 and test `LFC-23: a harness without a prompt argument gets its task`; M3-S3-T02b; M3-S3-T03; M3-S9-T01b
- Quote: "In the end-to-end test, use a copy of the scripted definition with the prompt route `type` and the identifier `scripted-typed`. The conversation record of the harness shows each prompt that it got."
- Problem: The card does not name how the copy is made or registered, how the controller/server and project are started for the scripted-typed harness, or how the test reads `/home/agent/.scripted/record.jsonl` after `manamurl restart --force`. Uses has no `buildScripted`/`SCRIPTED`, `controllerFiles`, `serveTarget`, `startScriptedWorkspace` or `workspaceNames`, and is already at 12 entries.
- Options: (a) add the missing names to Uses (replace `runProgram` if `ScriptedWorkspace.exec` is enough), state that the test writes a modified copy of `buildScripted()`/`SCRIPTED` into `harnesses.json` before `serveTarget`, adds a project with harness `scripted-typed`, starts it with `manamurl new --harness scripted-typed`, and reads the record with `workspace.exec` or `runProgram` (b) use `openE2eLifecycle` with a changed `builtInHarnesses` part and give the test its own controller/workspace reader
- Proposal: a, because `writeScriptedDefinition` and `buildScripted` already define the file format and the scripted program, and the test must use a real controller and container.
- Evidence: current T11b Uses has 12 entries; M3-S3-T02b `writeScriptedDefinition`; M3-S3-T03 `startScriptedWorkspace` fixes the harness `scripted`; M3-S3-T03 step 5 `exec`; M3-S2-T08b `new` has `--harness`.

## M3-S16 question 11 T12c needs credentials, project setup and engine inspection names beyond the 12 Uses slots

- Task: M3-S16-T12c
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T12c steps 1, 2, 3 and 5; M3-S7-T02 `Controller.credentials`; M3-S8-T05 `selectRenewalHost`; M3-S8-T01 `runRenewal`
- Quote: "Save an account with a refresh token of `startAccountServer`. Call `selectRenewalHost` with the hosts of the controller and `runRenewal` with its result."
- Problem: The card needs a project before `manamurl new` and `manamurl publish`, a way to save the account login with a refresh token (`Controller.credentials`/`NewLogin`), the hosts list for `selectRenewalHost`, the `StoredLogin` for `runRenewal`, and inspection of the local and second engines during the renewal. None is in its 12 Uses entries, and `SecondHost` is a return type already shown by `addSecondHost` while `runProgram`/`makeGitRepository`/`workspaceNames` are absent.
- Options: (a) remove the redundant `SecondHost` Uses entry, add `Controller.credentials`, `runProgram` and `makeGitRepository` (or `serveTarget.addProject`), and state the exact project/host-login setup and how the local engine is inspected; take the hosts list from `manamurl status --json` (b) split the test into two cards or reduce its Uses by using CLI commands for login, project and workspace creation and `runCli` JSON output for the hosts
- Proposal: a, because the card already uses `serveTarget.controller`, `startAccountServer`, `runRenewal` and `selectRenewalHost`; the missing names are existing product/test names, and the exact account save values are needed for LGN-34.
- Evidence: current T12c Uses has 12 entries including `SecondHost`; `Controller.credentials` is M3-S7-T02; `runProgram` is M0-S1-T09; `makeGitRepository` is M0-S1-T09; `selectRenewalHost` needs `{ id, name, state, logins }[]`.

## M3-S16 question 12 T12d lacks controller, selection, approval and per-host integrity setup

- Task: M3-S16-T12d
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T12d steps 1 to 4 and tests IMG-46, HRN-25, HST-58; M3-S6-T11 `selectVersion`; M3-S6-T02 `publishScriptedHarness`; M3-S6-T09 `addException`
- Quote: "For HRN-25, publish and approve the version 1.0.0 of the scripted harness, start a workspace on each host, then approve 1.1.0. Let the registry server refuse the archive of 1.1.0 for the second host: change its integrity value before the first build there."
- Problem: The card names no helper to start a server/project for the target, create the custom image project (the project must exist before `manamurl project set --image`), read files in the main containers of two hosts, or call `selectVersion` (which needs `SelectionDeps` and an image function). It also does not say how `publishScriptedHarness` changes the integrity value of 1.1.0 after the target host already built it, or how to create the objects of a different controller for HST-58.
- Options: (a) add to Uses `serveTarget`, `makeGitRepository`, `workspaceNames`, `Controller.versionImages`/`ensureVersionImages` and `addException` (removing `SecondHost`, which `addSecondHost` already returns), and state the exact calls that republish 1.1.0 with a bad integrity for the second host and that create the foreign-labeled objects (b) move the HRN-25 part to a controller test that uses `startGitFlowBench`/`startTestController`, and keep only the two real-host assertions in T12d
- Proposal: a, because the assertions require `selectVersion` results and real engine contents on both hosts; the exact integrity replacement and foreign-object commands must be in the card because `publishScriptedHarness` has only a fixed `replace` and `integrity` option.
- Evidence: current T12d Uses has 10 entries; `selectVersion` needs `SelectionDeps` (`store`, `images`); M3-S6-T02 `publishScriptedHarness` takes `PublishOptions` with `integrity`; M3-S9-T01b `serveTarget`; M3-S2-T06b `project set`.

## M3-S16 question 13 T13 demonstration lacks its controller, project, engine and secret setup names

- Task: M3-S16-T13
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T13 steps 1, 3, 5 and 6; Gives none; M1-S1-T12 `openE2eTarget`; M3-S9-T01b `serveTarget`; M3-S8-T06 `openSecrets`; M3-S7-T02 `Controller.credentials`
- Quote: "Step 3 sets a login and a secret of `makeKnownTexts`, builds the images, and examines that `findKnownTexts` gives an empty list. Step 4 runs `pruneHostImages`, and prints the versions that stay."
- Problem: The script needs an `E2eTarget` for `addSecondHost`, a running controller/server and project, ways to save the login and secret with `makeKnownTexts` values, to build images, to start a workspace on the second host, and to clean up all engine objects. Its Uses contains only `runCli`, `runWithAnswer`, `runProgram`, `addSecondHost`, `makeKnownTexts`, `findKnownTexts` and `pruneHostImages`; it has no `openE2eTarget`, controller, credentials/secrets, project or workspace helpers, and no step states the exact CLI answers or cleanup engine calls.
- Options: (a) add to Uses `openE2eTarget`, `serveTarget`, `makeGitRepository`, `Controller.credentials`, `openSecrets` and `Controller.settings` (or state the exact CLI commands for project/login/secret), and specify how the script starts the workspace on the second host and cleans up engine objects (b) make the script use only CLI commands through `runCli` and read the controller from a `serve` process started by `runCli`
- Proposal: a, because the demonstration already calls `pruneHostImages(controller, hostId)` and `addSecondHost(target)`, so it needs the real `E2eTarget` and `Controller`; the secret/login setup and cleanup must be named.
- Evidence: current T13 Uses has 7 entries; M1-S1-T12 `openE2eTarget`; M3-S9-T01b `serveTarget`; M3-S8-T06 `openSecrets`; M3-S7-T02 `Controller.credentials`; M3-S16-T09 `pruneHostImages`.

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
