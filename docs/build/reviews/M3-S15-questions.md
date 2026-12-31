# M3-S15 preparation

## M3-S15 question 1 The attempts of the last host examination do not leave examineHost

- Task: M3-S15-T02
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T02 step 3 and Files; src/controller/hosts/examination.ts; src/controller/hosts/host-service.ts
- Quote: "3. In `host-service.ts`, keep the attempts of the last examination in memory. Add the method `engineCauses(hostId: string): { engine: string; cause: string }[]` to `HostService`: the result of `engineCauses(attempts)`, or an empty list before the first examination and when an engine is selected."
- Problem: `HostService` calls `examineHost`, which calls `selectEngine` internally and returns only `Outcome<HostFacts, ExaminationFailure>`; the attempts are local to `examineHost` and are not exposed to `host-service.ts`. The line Files changes `host-service.ts` but not `examination.ts`, and a second `selectEngine` call in `host-service.ts` would repeat engine commands.
- Options: (a) add `src/controller/hosts/examination.ts` to Files and let `examineHost` take an optional callback or give the attempts back in a compatible form, so `HostService` stores them; (b) let `HostService` call `selectEngine` itself before or after `examineHost` (duplicated engine commands, and `selectEngine` must be added to Uses)
- Proposal: (a), because `ExaminationAttempt` is made inside `examineHost` (M1-S2-T05) and one examination should not send the engine commands twice; an optional callback keeps the existing callers of `examineHost` unchanged.
- Evidence: `src/controller/hosts/examination.ts` lines 86-96 call `selectEngine` and return only `{ engine, system, mark, at }`; `src/controller/hosts/host-service.ts` line 303 calls `examineHost` and `HostService` has no `engineCauses` member.

## M3-S15 question 2 The host report test expects three load values not known, but HostView has no load without a host check

- Task: M3-S15-T02
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T02 step 4, test `DAT-33: load values are not known after a restart` and Files; src/controller/hosts/host-service.ts (`viewOf`); src/shared/host-view.ts; src/controller/hosts/host-state.ts
- Quote: "4. In `src/controller/hosts/host-report.ts`, export `readHostReport`. `view` comes from `hosts.view(host.id)`..." and "A second `HostService` on the same store, without an examination, gives a report whose three load values have the kind not known, and `hostReportLines` has no digit in the lines of these values."
- Problem: `viewOf` in the source only puts `load` into `HostView` when `status.load !== undefined`. A new `HostService` on an existing store has no status load, so `report.view.load` is absent, not three `Known` values with `known: false`. `HostLoad` also requires the two numbers `startsInProgress` and `failedStarts`, while the Done when says "no value 0"; the card does not say to change `viewOf` or those numbers.
- Options: (a) change `host-service.ts` (`viewOf` / the starting status) so a view without a load has `processorLoad`, `freeMemoryBytes` and `freeVolumeBytes` as `notKnown("no host check since the start")` and the two controller counts as 0, and state in Done when that the 0 rule applies only to the three host values; (b) keep `HostView.load` optional and have `readHostReport` add those three `notKnown` values to the report's view; (c) another cause text and count values
- Proposal: (a), because DAT-33 asks each client to show the load values as not known after a restart, `hostLines` prints load lines only when `view.load` exists, and `host-service.ts` is already in Files; the cause text already exists in `startingContainers` (`no host check since the start`).
- Evidence: `src/controller/hosts/host-service.ts` line 110 spreads `status.load` only when it is defined; `startingStatus` has no `load`; `src/shared/host-view.ts` declares `HostView.load?: HostViewLoad` and `hostLines` prints load lines only when it is defined.

## M3-S15 question 3 Debug engine command entries have no source and no exact text

- Task: M3-S15-T05
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T05 test `DGN-14: the level changes in the running controller`, step 4 and Files; src/controller/components/start-controller.ts; src/controller/engine-results/engine.ts; src/controller/diagnostics/events.ts
- Quote: "| `DGN-14: the level changes in the running controller` | `src/controller/diagnostics/calls.test.ts` | After `log.level` with `debug`, one engine command to the test engine adds an entry with the level `debug` to the log file. Before the call, the same command adds none. `process.pid` in the log entries of the controller is the same. |"
- Problem: No source file writes a log entry for each engine command at level `debug`; `start-controller.ts` constructs the engine programs without an `observe` callback, and `events.ts` has no event for an engine command. T05 Files changes only `logs.ts`, `calls.ts`, its test and `state.ts`, so the test cannot make an engine command add a debug entry. The exact event and message texts are not given by the specification or a card.
- Options: (a) add `src/controller/components/start-controller.ts` to Files and set `observe` on the local engine programs to log one entry at level `debug`, with exact event and message given in the card (for example event `engine.command`, message `The engine ran a command on host <host>.`, without arguments); (b) add the observation in another file (for example `engine-results/engine.ts`) with the same exact texts; (c) another text and location
- Proposal: (a), because only `start-controller.ts` builds the product `EnginePrograms`, and DGN-14 needs the level to reach engine command entries; the text must be fixed in the card because it is a new log event.
- Evidence: `grep -R 'level: "debug"' src/controller` prints only `src/controller/lifecycle/start-images.ts:119` (`image.progress`); `src/controller/engine-results/engine.ts:48` calls `engine.observe?.(argv, timeLimitMs)`, but `src/controller/components/start-controller.ts` line 305 uses `enginePrograms({ kind: "local" }, options.clock)` with no `observe`.

## M3-S15 question 4 The command-output end-to-end tests share one target home, one project and the workspace name red

- Task: M3-S15-T06, M3-S15-T08b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T06 step 5 and Tests; M3-S15-T08b step 5 and Tests; tests/e2e/command-output.test.ts; src/testing/e2e-target.ts (`forEachTarget`); src/testing/scripted-workspace.ts (M3-S3-T03)
- Quote: T06: "Run `manamurl new \"x\" --name red`, and wait until the stored state is `error`." and "`runCli([\"logs\", \"red\"], { home: target.home })`"; T08b: "start a workspace with `startScriptedWorkspace(target, { prompt: \"hello\", name: \"red\" })`" and "the row of `red` ... contains `unreachable`".
- Problem: Both cards change the same end-to-end file, and `forEachTarget` opens one `target.home` and one target for all tests of that describe; cleanup happens only in `afterAll` of the file. T06 creates workspace `red` (in state `error`) and needs a project for `manamurl new`, while T08b's `startScriptedWorkspace` creates a project with harness `scripted` only if no project exists and then creates workspace `red`. Running T06 before T08b leaves a project and the name `red`, so T08b fails with the wrong project or `name-in-use`; T06's `new` also has no project setup in T02b's part of the file.
- Options: (a) keep T08b on `red`, give T06 its own repository and project with `makeGitRepository` and `runCli([\"project\", \"add\", ...])` in step 5, and use a distinct workspace name (for example `broken`) in T06 and its Asserts; (b) keep T06 on `red` and give T08b a distinct project/workspace name; (c) another setup
- Proposal: (a), because T08b's `startScriptedWorkspace` needs to create the scripted project itself when none exists, while T06 only needs one failing workspace; distinct workspace names and project setup remove the shared-state collision and make each card pass in either order.
- Evidence: `src/testing/e2e-target.ts` lines 480-515 run one `beforeAll` per describe and cleanup in `afterAll`; `forEachTarget` comment says a file can share a workspace among its tests. M3-S3-T03 step 3 adds the project only "if there is no project yet". T02b step 5 adds no project.

## M3-S15 question 5 Gives of productImages drops the Promise fixed in the source and Q-199

- Task: M3-S15-T07
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T07 Gives `productImages`; src/controller/lifecycle/start-images.ts; docs/build/questions.md Q-199
- Quote: Card: "`productImages` in `src/controller/lifecycle/start-images.ts`: `productImages(builder: ImageBuilder, values: (host: LifecycleHost) => Outcome<ProductBuild, string>, progress?: BuildProgress): StartImages`". Source: "`productImages(builder: ImageBuilder, values: (host: LifecycleHost) => Promise<Outcome<ProductBuild, string>>): StartImages`".
- Problem: The source and the answer to Q-199 make `values` asynchronous (`Promise<Outcome<ProductBuild, string>>`), and the M3-S15-T06/T07 Uses entries are corrected to the source with `(M2-S11-T01, source)`. The Gives line of T07 still omits `Promise`, but preparation may not change Gives; a card whose Gives disagrees with the source cannot be implemented without changing the public signature.
- Options: (a) correct Gives of T07 to `productImages(builder: ImageBuilder, values: (host: LifecycleHost) => Promise<Outcome<ProductBuild, string>>, progress?: BuildProgress): StartImages` and update the step/test wording to await `values`; (b) keep the synchronous signature and change `start-images.ts` and all callers back (contradicts Q-199 and the source)
- Proposal: (a), because the source is the reference and Q-199 already decided that `productImages` takes an async `values`; T07 only adds the optional progress parameter.
- Evidence: `src/controller/lifecycle/start-images.ts` lines 31-34 show `Promise<Outcome<ProductBuild, string>>`; Q-199 answer says "`values` of `productImages` ... give `Promise<Outcome<ProductBuild, string>>`".

## M3-S15 question 6 start-controller cannot hand buildProgress to productImages because productImages is called in open-lifecycle.ts

- Task: M3-S15-T07
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T07 step 2 and Files; src/controller/lifecycle/open-lifecycle.ts line 128; src/controller/components/start-controller.ts lines 424-436
- Quote: "2. In `start-controller.ts`, add the field `buildProgress` to `Controller`, and give it to `productImages` as its optional third parameter."
- Problem: `productImages` is not called in `start-controller.ts`; it is called in `src/controller/lifecycle/open-lifecycle.ts` (`steps: makeStartSteps(productImages(parts.builder, parts.images), parts.agent)`). The line Files of T07 does not include `open-lifecycle.ts`, and `LifecycleParts` has no `buildProgress`. Adding the field to `Controller` alone cannot deliver it to `productImages`.
- Options: (a) add `src/controller/lifecycle/open-lifecycle.ts` to Files, add an optional `buildProgress?: BuildProgress` to `LifecycleParts` (or the options of `openLifecycle`), pass `controller.buildProgress` from `start-controller.ts` and call `productImages(parts.builder, parts.images, parts.buildProgress)`; (b) move the construction of the start images from `open-lifecycle.ts` into `start-controller.ts` (much larger change)
- Proposal: (a), because it is the small seam at the existing call site and keeps all other callers of `openLifecycle` working when the optional field is absent.
- Evidence: `src/controller/lifecycle/open-lifecycle.ts:128` has the only source call of `productImages`; `src/controller/components/start-controller.ts` passes `builder` and `images` into `openLifecycle` in the `lifecycle = openLifecycle(controller, { ... })` call.

## M3-S15 question 7 currentImages is synchronous in Gives but productBuild is asynchronous

- Task: M3-S15-T07b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T07b Gives `Controller.currentImages`, step 3; src/controller/images/product-build.ts; docs/build/questions.md Q-199; M3-S15-T08 Gives `readWorkspaceNotes`; docs/build/m3-agent/sprint-16.md line 607
- Quote: Gives: "`Controller.currentImages` in `src/controller/components/start-controller.ts`: `controller.currentImages(hostId: string, harnessId?: string): Known<CurrentImages>`"; step 3: "It calls `productBuild` with the present settings, the same programs as the start, and the architecture of the host facts of `hosts.status(hostId)`."
- Problem: `productBuild` is `async` and returns `Promise<Outcome<ProductBuild, ...>>` (source and Q-199), so a synchronous `currentImages` cannot await it. Making it async cascades to T08's synchronous `readWorkspaceNotes` and to M3-S16's `makeKeepRules` caller, and their Gives signatures are fixed in preparation.
- Options: (a) change Gives of T07b to `currentImages(hostId: string, harnessId?: string): Promise<Known<CurrentImages>>`, await it in the tests and in T08 (`readWorkspaceNotes` becomes `Promise<Map<string, WorkspaceNotes>>`, awaited by `stateHandlers`), and update the M3-S16 caller to await; (b) make `currentImages` synchronous by reading build settings without `productBuild` (duplicates build settings/certificate reading and contradicts Q-199); (c) another async seam
- Proposal: (a), because the source `productBuild` and Q-199 require async certificate/settings reading; `stateHandlers` can await a promise, and the later caller in M3-S16 can await too.
- Evidence: `src/controller/images/product-build.ts` line 10 is `export async function productBuild(...): Promise<Outcome<ProductBuild, "file_not_readable" | "no_certificate">>`; Q-199 answer says `productBuild` gives a `Promise` and its later callers await; T07b test calls `currentImages("local")` without await and T08 step 5 calls it synchronously.

## M3-S15 question 8 currentImages lacks the harness definition fields and the cause texts

- Task: M3-S15-T07b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T07b steps 1, 3, 4 and Uses; src/controller/images/harness-image.ts (M3-S6-T05b); src/controller/harnesses/definitions.ts (M3-S3-T01)
- Quote: "3. ... For `harnessId`, it takes the version and the `lock` of `readCurrentVersion`." and "4. Without host facts, without a current version of a harness with `npm`, or after a `failure` of `productBuild`, give `notKnown(<cause>)`."
- Problem: `HarnessPackage` needs `{ id, version, packageName, bin, lock }`, but `readCurrentVersion` gives only `version` and `record.lock`; the card does not say to read the harness definition for `packageName` and `bin`, nor to require `definition.npm`, and `Controller.harnesses`/`HarnessSet` are not in Uses. The four `<cause>` texts for the not-known results are also not given, and the "same programs as the start" are constructed inline in `start-controller.ts` rather than exposed as a value.
- Options: (a) add `Controller.harnesses` and `HarnessSet` to Uses and specify in step 3: get the definition with `controller.harnesses.get(harnessId)`, require its `npm` string, use `packageName` from `npm` and `bin` from the definition, with version and record.lock from `readCurrentVersion`; give the exact cause sentence for each not-known case (no host facts, unknown/incomplete harness, harness without npm or no current version, productBuild failure) and how the start programs are reused; (b) another source for packageName/bin and another cause set
- Proposal: (a), because `HarnessPackage` and `HarnessSet` fix those fields and lookups in earlier cards, and the card currently leaves both names and all not-known cause texts open; reading the harness definition also answers the "with `npm`" condition.
- Evidence: `src/controller/images/harness-image.ts` (M3-S6-T05b Gives) has `type HarnessPackage = { id: string; version: string; packageName: string; bin: string; lock: string }`; `src/controller/harnesses/definitions.ts` (M3-S3-T01) gives `HarnessSet.get(id)` and `KnownHarness` with `HarnessDefinition.npm` and `bin`; `src/controller/components/start-controller.ts` builds the container program files inline in the `images` callback.

## M3-S15 question 9 problemLines cannot print the workspace name of an agent-status row

- Task: M3-S15-T10b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T10b step 2 and Gives `problemLines`; M3-S4-T08b steps 2-3 and its test `AST-27 AST-31: status shows the question and the notice`; M3-S15-T09 `ProblemRow`
- Quote: T10b: "A row of the kind `agent-status` keeps the line that M3-S4-T05 gave it." M3-S4-T08b: "In `status.ts`, print after these lines one line `<workspace>: <cause>` for each entry of `objects.problem`." and its test expects `red: x`.
- Problem: M3-S4-T05 did not give a status line; M3-S4-T08b gave `<workspace>: <cause>` and resolves the workspace name from the workspace list (`red`, not its identifier). An `agent-status` `ProblemRow` has only `workspaceId`, `cause` and `at`; the Gives signature `problemLines(problems: readonly ProblemRow[]): string[]` receives no workspace list and cannot produce the workspace name. Moving all rows under the `Problems:` heading must also keep the old `red: x` line.
- Options: (a) keep the M3-S4-T08b loop in `status` for rows of kind `agent-status` (it still has the workspace list and produces `<workspace name>: <cause>`), and make `problemLines` return lines only for kind `controller`; correct the step 2 reference to M3-S4-T08b; (b) add `workspaceName` to `ProblemRow` and the state schema (changes M3-S15-T09/M3-S4 types); (c) print `workspaceId` only (breaks the M3-S4-T08b test and the specified text)
- Proposal: (a), because it preserves the M3-S4-T08b output and needs no API change; `problemLines` stays a pure formatter for the controller rows it receives.
- Evidence: M3-S4-T08b card step 3 and test expects `red: x`; T10b Gives `problemLines(problems: readonly ProblemRow[]): string[]`; T09 `ProblemRow` has `workspaceId?: string` and no workspace name field.

## M3-S15 question 10 restart changes the M3-S2-T10c prompt and breaks its test file not in Files

- Task: M3-S15-T11
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T11 steps 1-5 and Files; docs/build/m3-agent/sprint-02.md M3-S2-T10c steps 2-4 and its test `CLI-47 CLI-48: restart names the processes that it ends`; src/cli/commands/workspaces.test.ts
- Quote: T11: "Else print the lines of `moveQuestion(view)` on standard error, and add ` [y/N]` to the last one." and "Each other answer prints `The workspace did not change.` and ends with the exit code 1." Old test: "With a terminal and the answer `n`, `stderr` has `stop: process sleep 1000` before the question, and the target gets 0 calls `workspace.renew`."
- Problem: M3-S2-T10c already implements `restart` with `showEffect`/`confirmEffect` and its test expects the line `stop: process sleep 1000`. T11 replaces the terminal prompt with `moveQuestion` lines (`- node server.js`, `- bash`) and adds ` [y/N]`, so the old test fails (`stop: process ...` is absent). T11 Files changes `workspaces.ts` but not `src/cli/commands/workspaces.test.ts`, so `bun run check` fails. Step 5 also says to keep the no-terminal CLI-53 way and `--force` as M3-S2-T10 made them, but does not say whether those paths still call `showEffect`/`confirmEffect` and how the new `moveQuestion` lines combine with them.
- Options: (a) add `src/cli/commands/workspaces.test.ts` to Files and update the old restart assertions to the `moveQuestion` lines and the new refusal text; keep no-terminal through `confirmEffect`/`confirmation.add` and `--force` through `showEffect` plus `workspace.renew` as M3-S2-T10c does, with `moveQuestion` lines printed for terminal without `--force`; (b) print both the `showEffect` lines and the `moveQuestion` lines so the old assertion stays; (c) another split
- Proposal: (a), because T11's purpose is the `moveQuestion` text for a terminal without `--force`; the old test must change together with the command, while CLI-53 and `--force` must preserve their M3-S2-T10c behavior.
- Evidence: M3-S2-T10c card step 2-4 and test; `src/shared/move-view.ts` `moveQuestion` lines are `- <name>` and `Move <workspace> to the current image?`; T11 Files lists only `workspaces.ts` and new `restart.test.ts`.

## M3-S15 question 11 The new [y/N] prompts do not end in the space that runWithAnswer expects

- Task: M3-S15-T11, M3-S15-T12b, M3-S15-T15
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T11 step 2, M3-S15-T12b steps 2 and 5, M3-S15-T15 step 4; docs/build/m3-agent/sprint-11.md M3-S11-T12 step 5 (`src/testing/run-with-answer.ts`)
- Quote: T11: "add ` [y/N]` to the last one"; T12b: "ask `Add this directory as a project? [y/N]`" and "ask `Use the network mode allowlist? [y/N]`"; M3-S11-T12: "It types the next answer and Enter after each output that ends in `[y/N] ` or in the text `password: ` or `passphrase: `."
- Problem: `runWithAnswer` types an answer only after output that ends in `[y/N] ` with a trailing space. The prompts in T12b end in `[y/N]` without a space, and T11 adds ` [y/N]` without a space; T11/T12b tests use `bench.answer` (which uses `runWithAnswer`), and T15 uses `runWithAnswer` for `project add`. With the prompts as written the tests/demo will wait until timeout instead of answering.
- Options: (a) end the prompt texts in T11 step 2 and T12b steps 2 and 5 with `[y/N] ` (a trailing space), so they match `runWithAnswer` and the `Continue? [y/N] ` convention; (b) change `runWithAnswer` to trigger on `[y/N]` with or without a space (requires adding `src/testing/run-with-answer.ts` to Files of the cards or changing M3-S11-T12); (c) another trigger
- Proposal: (a), because the product prompt text is already given in the cards and a trailing space is the smallest change; it keeps `runWithAnswer` as M3-S11-T12 defines it and makes T11/T12b/T15 tests and the demo work.
- Evidence: M3-S11-T12 step 5 requires the output to end with `[y/N] ` (the code span includes the space); T12b step 2 has `Add this directory as a project? [y/N]` with no trailing space; T11 step 2 adds ` [y/N]` with no trailing space; T11/T12b tests use `answer`, T15 step 4 uses `runWithAnswer`.

## M3-S15 question 12 A handler cannot set a different next step from NEXT_STEP[code]

- Task: M3-S15-T12, M3-S15-T13, M3-S15-T14
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T12 step 5, M3-S15-T13 step 1, M3-S15-T14 step 2; docs/build/m3-agent/sprint-01.md M3-S1-T04 steps 1, 4 and M3-S1-T08 `Handler`/`withCode`
- Quote: T12: "Map `main_branch_needed` and `main_branch_absent` to `parameter-not-valid`, with the names of the branches in the cause and the next step `Give the name of the main branch.`"; T13: "The next step is `Correct the values and send the command again. No value changed.`"; T14: "the next step is `manamurl project set <project> --host <other host>`."
- Problem: A `Handler` returns `Outcome<unknown, ErrorCode>`, and `answerFor` of M3-S1-T04 builds the error with `next` from the global `NEXT_STEP[code]`; `withCode` of M3-S1-T08 only maps the reason to an `ErrorCode` and keeps the message. A handler cannot supply a per-call next sentence. Adding that ability would change the `Handler`/outcome/`answerFor` types and files of M3-S1, which are not in these cards' Files. The tests of these cards check the code and the cause, not the next sentence.
- Options: (a) drop the three card-specific next sentences and let `parameter-not-valid`/`object-in-use` use `NEXT_STEP[code]` from M3-S1-T04; update the three steps; (b) extend the handler result/API error/`answerFor` to carry a next step per handler and change the M3-S1-T04/T08 files and types; (c) another mechanism
- Proposal: (a), because M3-S1-T04 fixes the next step by code for every method and the existing tests only assert code and cause; if a person needs a different sentence per reason, option (b) requires a change in the M3-S1 cards first.
- Evidence: M3-S1-T04 step 4: "Build the error with `makeError`: `what` from the method definition, the cause from the message of the outcome, `next` from `NEXT_STEP`, and `external` from `externalText`"; M3-S1-T08 Gives `withCode<T>(outcome: Outcome<T>, codes: Record<string, ErrorCode>): Outcome<T, ErrorCode>`; T12/T13/T14 map to existing codes and cannot change `next`.

## M3-S15 question 13 The git server mode hang does not hang readOrigin (ls-remote)

- Task: M3-S15-T12
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T12 test `PRJ-6: an origin without an answer is not an origin without a branch`, Uses and Files; src/testing/git-server.ts mode `hang`; src/controller/git-flow/mirror.ts `readOrigin`
- Quote: "| `PRJ-6: an origin without an answer is not an origin without a branch` | same | `startGitServer` in the mode `hang`, with a `TestClock` at the limit: `project.preview` gives `unknown`, and no value `null` for `defaultBranch`. |"
- Problem: `readOrigin` sends `git ls-remote --symref -- source`, which uses `GET /<name>/info/refs?service=git-upload-pack` and (with protocol v2) a POST `git-upload-pack` with `command=ls-refs`. In `src/testing/git-server.ts`, the mode `hang` only holds a POST when `const isFetch = command.includes("command=fetch")`; a `ls-remote` answer is returned normally, so `service.preview` never reaches the timeout/`unknown`. T12 Files does not include `src/testing/git-server.ts`, so the test helper cannot be changed there.
- Options: (a) add `src/testing/git-server.ts` to T12 Files and make the mode `hang` also hold the advertise-refs answer or `command=ls-refs` (and keep the existing fetch hang behavior and git-server tests); (b) arrange a hanging origin inside the test with a local server helper added to Files; (c) another way to make `readOrigin` unknown
- Proposal: (a), because `startGitServer` is already in Uses and its `hang` mode is the test stand-in for no answer; holding `ls-refs`/advertise-refs lets the `TestClock` advance to `GIT_TIME_LIMIT_MS` (60000 ms) and makes `readOrigin` return `unknown`, without changing other tests.
- Evidence: `src/testing/git-server.ts` around the upload-pack POST has `const isFetch = command.includes("command=fetch"); if ((mode === "cut" || mode === "hang") && isFetch)`; `src/controller/git-flow/mirror.ts:22` runs `["ls-remote", "--symref", "--", source]`; `src/controller/git-flow/run-git.ts` has `GIT_TIME_LIMIT_MS = 60000`.

## M3-S15 question 14 T12b and T13 change project.ts and break project.test.ts, which Files does not name

- Task: M3-S15-T12b, M3-S15-T13
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T12b step 1 and Files, M3-S15-T13 step 2 and Files; docs/build/m3-agent/sprint-02.md M3-S2-T07b tests; src/cli/commands/project.test.ts
- Quote: T12b: "Call `project.preview` first. A failure or an unknown result ends the command without `project.add`." T13: "In `project set`, send an option for a number as the number if the text is a decimal number, and else as the text itself. The controller then refuses `4g` with its rule. The command refuses no value by itself." Old test: "`--pids many` gives `exitCode` 1 and no call."
- Problem: The existing M3-S2-T07b test file `src/cli/commands/project.test.ts` uses `RecordingTarget` through `makeCliBench`: `RecordingTarget` returns `success(null)` for a method without an `answers` entry, so after T12b adds `project.preview` before `project.add`, the old `project add` tests receive no preview object and fail. T13 changes `project set` so `--pids many` is sent to the controller (to get the refusal message), while the old test expects `exitCode` 1 and 0 target calls. Both cards omit `project.test.ts` from Files and Acceptance, so `bun run check` breaks it.
- Options: (a) add `src/cli/commands/project.test.ts` to Files of both T12b and T13; update the T12b project add tests to provide a `project.preview` answer in the target (or update their expectations), and update the T13 old test for `--pids many` to expect one `project.update` call and the refusal (adjusting any other non-decimal number case); (b) keep the old tests unchanged by special-casing the behavior (skip preview when target absent is not possible; keep CLI refusing non-decimal numbers contradicts T13 step 2 and its PRJ-11 test); (c) another split
- Proposal: (a), because the two cards intentionally change the command flow and validation, and the unit test file that asserts the old flow must change in the same cards so `bun run check` passes.
- Evidence: M3-S2-T07b card tests; M3-S1-T03 step 8 says a method without an entry in `RecordingTarget.answers` gives `success(null)`; T12b Files lists `src/cli/commands/project.ts` but not `src/cli/commands/project.test.ts`; T13 Files lists `src/cli/commands/project.ts` but not `src/cli/commands/project.test.ts`.

## M3-S15 question 15 T14 changes the host.remove stayed format and breaks host.test.ts, which Files does not name

- Task: M3-S15-T14
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T14 steps 1 and 3 and Files; docs/build/m3-agent/sprint-02.md M3-S2-T06b test `CLI-11 HST-49: host rm of a host in use names what uses it`; src/cli/commands/host.test.ts; src/shared/host-removal-view.ts
- Quote: T14: "the handler of `host.remove` gives for each entry of `stays` one entry of `stayed` with the name `<kind> <object>` and the cause." and "In `host rm`, make a list of `HostObjectEnd` from `stayed`: the first word of the name is the kind, the other text is the object, and the result is `stays`." Old test: "With `{ stayed: [{ name: \"v1\", cause: \"in use\" }] }`, `stdout` is `stays on b: v1: in use`."
- Problem: The old M3-S2-T06b test supplies a name without a kind (`v1`) and expects `stays on b: v1: in use`. T14's CLI takes the first word as kind, so with `v1` it produces kind `v1`, object `""` and `hostRemovalLines` prints `stays on b: v1 : in use` (and the kind is not `"image" | "volume"`). T14 Files changes `host.ts` but not `src/cli/commands/host.test.ts`, so `bun run check` fails the old test.
- Options: (a) add `src/cli/commands/host.test.ts` to T14 Files and update the old target answer to `{ stayed: [{ name: "volume v1", cause: "in use" }] }` with expected `stays on b: volume v1: in use`; (b) keep backward compatibility for a no-space name (for example print the old name), which contradicts step 1/3's `<kind> <object>` contract; (c) another format/option
- Proposal: (a), because T14 deliberately changes the `stayed` name to `<kind> <object>` and uses `hostRemovalLines`; the old test assertion corresponds to the previous protocol and must change with the card.
- Evidence: `src/shared/host-removal-view.ts` `hostRemovalLines` prints `stays on ${hostName}: ${end.kind} ${end.object}: ${cause}`; M3-S2-T06b test expectation; T14 Files lists `src/cli/commands/host.ts` and new `host-rm.test.ts` but not `src/cli/commands/host.test.ts`.

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S15-T02 needs `src/controller/hosts/examination.ts` (M1-S2-T05) to expose the attempts (question 1), and needs a change of `HostView`/starting status in `host-service.ts` for DAT-33 (question 2).
- M3-S15-T02b needs the e2e server startup of `tests/e2e/command-line.test.ts` (`startServe` M3-S2-T02 / `runCli` setup) and a host examination command (`manamurl doctor`, M3-S2-T06b) for step 5; neither is in Uses. It also changes `host.ts`, whose `HOST_COMMANDS` exists from M3-S2-T06b.
- M3-S15-T03 test needs the `manamurl serve` command behavior of M3-S2-T02 (`serve --listen`) and `main.ts` from M3-S2-T01; `serve` is not in Uses.
- M3-S15-T04 needs `workspace.start` method M3-S2-T10 and `manamurl start` command M3-S2-T10c (handlers/tests of `workspace.start`/`start`); neither is in Uses. It also changes `src/cli/commands/workspaces.ts` created by M3-S2-T08b and later changed by M3-S2-T10c.
- M3-S15-T05 test/step needs an engine-command debug observer in `start-controller.ts`/`engine.ts` (question 3), and test setup for a controller on a real test engine (`startTestController` M3-S1-T08b or `TestClock`/`SequenceIdSource`) is not in Uses.
- M3-S15-T05b step 2 needs the `state` method M3-S1-T10 (through `ApiClient`) to list hosts/workspaces before `selectHost`/`selectWorkspace`; `state` is not in Uses.
- M3-S15-T06 e2e needs a project setup (`makeGitRepository` M0-S1-T09 and `project add` M3-S2-T07b/T12b) and a distinct workspace name (question 4); it also uses `manamurl new` M3-S2-T08b and `manamurl logs` T05b (T05b is in Depends), and server setup from T02b/M3-S2-T02.
- M3-S15-T07 needs `src/controller/lifecycle/open-lifecycle.ts` (M2-S11-T01) to pass `BuildProgress` to `productImages` (question 6); its Gives signature also differs from the source (question 5).
- M3-S15-T07b needs `Controller.harnesses`/`HarnessSet` (M3-S3-T01) and the start programs built in `start-controller.ts` for the harness package (question 8), and its synchronous `currentImages` cannot call async `productBuild` (question 7).
- M3-S15-T08 uses `controller.lifecycle.links.get`/`LinkStatus` from M2-S9-T04b and M2-S5-T10b; `WorkspaceLinks` is not in Uses. It also uses `Store.get`/record fields through `workspaceKind` added above, and `Controller.currentImages` T07b as declared.
- M3-S15-T08b e2e needs server setup from T02b/M3-S2-T02 (`startServe`) and shares `tests/e2e/command-output.test.ts` state/name with T06 (question 4); its `ls`/`status` baseline comes from M3-S2-T02/T04/T08b.
- M3-S15-T09 test needs store seeding helpers (`openStore` M0-S2-T01b, `hostKind`/`projectKind`/`workspaceKind` M0-S3-T02/M0-S3-T02b, `startTestController` M3-S1-T08b or equivalent) that are not in Uses.
- M3-S15-T09b test needs `gateReplacement` record kind M2-S4-T09b (and maybe `openStore`) to check the record in the bench; `gateReplacement` is not in Uses.
- M3-S15-T10b needs the agent-status status line behavior of M3-S4-T08b and a workspace-name source for `problemLines` (question 9).
- M3-S15-T11 needs `showEffect`/`confirmEffect`/`confirmResult` from M3-S2-T09b if step 5 keeps the no-terminal/`--force` paths as M3-S2-T10c, and the existing restart behavior/test file of M3-S2-T10c (question 10); `readEffect` and `workspace.renew` are added to Uses above.
- M3-S15-T12 test needs `runProgram` (added) to create branches/detached HEAD, `git-server.ts` hang behavior for `readOrigin` (question 13), and `HarnessDefinition.domains`/`KnownHarness` from M3-S3-T01 for step 3; the handler custom next step conflicts with M3-S1-T04 (question 12).
- M3-S15-T12b needs `PROJECT_COMMANDS`/existing `project add` command from M3-S2-T07b, which is not in Uses, and the prompt trailing-space decision (question 11); its old `project.test.ts` is not in Files (question 14).
- M3-S15-T13 needs the existing `project set` command from M3-S2-T07b, not in Uses; custom next step (question 12), and old `project.test.ts` not in Files (question 14).
- M3-S15-T14 needs `hostKind`/`projectKind` or project setup for its test and the existing `host rm` command from M3-S2-T06b; custom next step (question 12), and old `host.test.ts` not in Files (question 15).
- M3-S15-T15 needs names/behavior of the commands and helpers it demonstrates that are not in Uses: `resolveDirectories`/`controllerFiles` (settings file path), `systemClock`/`systemIdSource`, `enginePrograms` or an `EnginePrograms` construction for the fake engine, `manamurl host` T02b, `manamurl logs` T05b, `manamurl new`/`ls` T08b, `manamurl project add` T12b, `manamurl project set` T13, `manamurl host rm` T14, `Model`/workspace setup for the failed start, and `startServe`/server lifecycle of M3-S2-T02; none are listed.

### (b) `Depends on` entries that the card's own names, files or behavior do not need

- M3-S15-T02 `Depends on: M3-S15-T01`: T02 uses no name, file or behavior of T01; its tests use `HostService`/`stateHandlers`/`startController`, not `cli-process-bench.ts`. It could start beside T01 (but it needs the questions 1 and 2 changes).
- M3-S15-T05 `Depends on: M3-S15-T01`: T05's steps and test use `startController`, `makeFakeEngine`, log files and `state.ts`; no name or file of T01 (`cli-process-bench.ts`) is used. It cannot be parallel only because T05 needs the new debug observer question.
- M3-S15-T07b `Depends on: M3-S15-T07`: T07b uses no `BuildProgress` name or `productImages` progress parameter of T07; it only shares the file `src/controller/components/start-controller.ts` (see c). Semantically it could start beside T07 if the shared file edit is serialized.
- M3-S15-T09 `Depends on: M3-S15-T01`: T09's step/test uses `startController`, `createProblems`, `findMissingReferences` and `stateHandlers`; it does not use `cli-process-bench.ts` or a name of T01. It could start beside T01.
- M3-S15-T09b `Depends on: M3-S15-T09`: T09b uses `createProblems`, `gateNotice`'s own Gives, `onHostOnline` and `resumeReplacement`; it does not use `ProblemRow`, `raiseStoreProblems` or a file changed by T09. It could start beside T09 (only the later `bun run check` of the sprint waits for both).
- M3-S15-T10b `Depends on: M3-S15-T09b`: T10b formats `ProblemRow` values and prints project notes; its tests construct a row with `next` directly and do not use `gateNotice`, `rulesText` or a file of T09b. It could start without T09b (it needs T09 `ProblemRow`, T08b/T10/T01).
- M3-S15-T12 `Depends on: M3-S15-T01`: T12 uses `startController`, `startGitServer`, `makeGitRepository`, `TestClock`, `runProgram`, not any name/file of T01 (`cli-process-bench.ts`). It could start beside T01.
- M3-S15-T14 `Depends on: M3-S15-T02b`: T14 uses `hostRemovalLines`/`HostObjectEnd`, `hostHandlers`, `startCliBench`, `startController`/`serveController`/`runCli`, not the new `manamurl host` command or `hostReportLines` of T02b; only `host.ts` is a shared file (see c). It can start beside T02b if the shared file edit is serialized.
- M3-S15-T15 `Depends on: M3-S15-T03, M3-S15-T04, M3-S15-T11`: the script steps in T15 do not run the absent-program check T03, the seccomp/start warnings T04, or `restart` T11; they use `host`, `status`, `project add`, `project set`, `host rm`, `new`, `ls`, `logs` and the start failure/explanation. These three dependencies could be dropped from the script's build order (they remain sprint deliveries through other cards).

### (c) Files that several cards of this sprint change

- `src/cli/commands/host.ts` (T02b, T14): T02b adds the separate `host [<host>]` command entry; T14 changes the existing `host rm` run handler and imports `hostRemovalLines`/`HostObjectEnd`. Different declarations/functions; only the import block is shared. Separate lines after M3-S2-T06b.
- `src/cli/commands/project.ts` (T12b, T13): T12b changes `project add` (preview, prompts, `--main-branch`); T13 changes `project set` (number text parsing, publish warning). Different command handlers; only shared imports/option helpers. Separate lines.
- `src/cli/commands/status.ts` (T08b, T10b): T08b adds workspace-note lines and the shared printer; T10b adds project-note lines and `Problems:` after the last table. Both modify the same print flow/run body around the tables; sequence them (or merge the print edits).
- `src/cli/commands/workspaces.ts` (T04, T08b, T11): T04 changes `new`/`start` warning output; T08b changes `ls` table/note output; T11 changes `restart` prompt/answer. Different command handlers, but all three change the file and its imports; T04 and T11 both touch command run bodies. Separate lines in different handlers, only imports shared; sequence only for conflict safety.
- `src/controller/components/start-controller.ts` (T07, T07b, T09): T07 adds `buildProgress` to `Controller` and initializes it; T07b adds `currentImages` to `Controller` and initializes it; T09 imports/calls `raiseStoreProblems` after store open. The two Controller member additions and the start-controller import block touch nearby lines; separate additions in the type/object literal, plus T09 in `startController`. Separate lines, shared imports.
- `src/controller/lifecycle/start-images.ts` (T06, T07): both change the same `productImages` function: T06 changes its failure/unknown message to `buildErrorText`, T07 changes its signature/`onProgress` and calls `buildProgress.end`. Same declaration/function body; must run in sequence.
- `src/controller/projects/calls.ts` (T12, T13): T12 adds `project.preview`, adds `mainBranch` passing and maps main-branch failures; T13 changes the `project.update` error cause/next for check settings. Both edit `projectHandlers` (different handler blocks/mapping helpers) and imports; mostly separate lines but the shared mapping helper/imports are read by both. Sequence if the handler table/mapping is changed together.
- `src/controller/server-interface/state.ts` (T02, T05, T08, T09, T10): T02 adds host `report` field/fill; T05 adds `diagnosticsHandlers` to `productHandlers`; T08 adds workspace `notes`; T09 adds controller problem rows/`ProblemRow` handling; T10 adds project `notes`. Different schema/object fields and handler additions; `productHandlers` join list and imports are shared. Separate additions per object/group; only the import/join block overlaps.
- `src/shared/api/state.ts` (T02, T08, T09, T10): T02 adds `report` to host schema; T08 adds `notes` to workspace schema; T09 adds `ProblemRow` and changes the `problem` list type; T10 adds `notes` to project schema. Different schemas/types (T09 changes problem list); separate lines except shared imports/`z` helpers.
- `tests/e2e/command-output.test.ts` (T02b, T06, T08b): T02b creates the file and its `forEachTarget`/server setup; T06 adds a failed-build test and needs project/name setup; T08b adds a scripted workspace test with the same `red` name on the same target home/server. All share the file-level `beforeAll`/target state; together with question 4 they are not independent additions and must be merged/sequenced.
- Shared test files created by these cards are otherwise single-card: `src/cli/commands/workspace-notes.test.ts` (T08b), `status-problems.test.ts` (T10b), `project-set.test.ts` (T13), `host-rm.test.ts` (T14), `restart.test.ts` (T11), etc.; only the files listed above are changed by more than one card.
