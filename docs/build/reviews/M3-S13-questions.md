# M3-S13 preparation questions

## M3-S13 question 1 e2e-target makeSshRoute has no control-socket directory

- Task: M3-S13-T02b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T02b step 4 and step 5; src/testing/e2e-target.ts
- Quote: "For a target with `ssh://`, `engine.route` comes from `makeSshRoute` with the user, the host and the port of the entry."
- Problem: `makeSshRoute` requires `options.directory` for the control sockets, but the card gives no value for it in `e2e-target.ts`; `startController` in T02b step 2 uses `controlSockets` of `resolveDirectories`, while `openE2eTarget` creates the temporary home after reading the target. The test target must also choose the same directory or an explicit temporary directory.
- Options: (a) `openE2eTarget` creates `home` first and uses `resolveDirectories({ ...process.env, MANAMURL_HOME: home }, homedir(), tmpdir(), process.getuid()).controlSockets` for `makeSshRoute`; (b) it uses a directory below its temporary `home`.
- Proposal: a, because the route of `target.engine` then shares the control sockets with the controller that `serveTarget` starts with `MANAMURL_HOME=home`.
- Evidence: `makeSshRoute(ssh, { directory, clock, env? })` in T02; `resolveDirectories` returns `controlSockets`; existing `openE2eTarget` creates `home` after reading the engine version.

## M3-S13 question 2 Acceptance count of T02b is 17, but the source has 16 and T02b adds 2 tests

- Task: M3-S13-T02b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T02b Acceptance and Tests
- Quote: "Expected: `17 pass`, `0 fail`; `1 pass`, `0 fail`; exit code 0."
- Problem: `bun test src/controller/hosts/host-service.test.ts src/testing/e2e-target.test.ts` currently prints 16 pass (11 in host-service.test.ts and 5 in e2e-target.test.ts), and T02b adds one test to each file, which gives 18, not 17. Acceptance cannot be changed by preparation.
- Options: (a) change the expected count to 18; (b) name the existing test that T02b removes or merges.
- Proposal: a, because tests must not be deleted and the two new test rows add two tests.
- Evidence: current `bun test src/controller/hosts/host-service.test.ts src/testing/e2e-target.test.ts` prints `16 pass, 0 fail`; T02b Tests has two new rows, one in each file.

## M3-S13 question 3 runHostCommand cannot return the failures required by T03 and T04

- Task: M3-S13-T03
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T03 step 3, M3-S13-T04 step 5 and test TRN-55, Uses entries for runHostCommand
- Quote: "`runHostCommand` then gives this `failure` and starts no process." and "`runHostCommand` gives `failure` with the reason `symbolic_link`".
- Problem: `runHostCommand` is declared in M1-S1-T01 and still in the Uses lines as `Promise<Outcome<CommandOutput, never>>`, but T03 and T04 require a `failure` with reason `bad_target` or a control-directory reason. Neither T03 nor T04 gives the new return type, and the Files list alone cannot change a Gives declaration.
- Options: (a) change the `runHostCommand` signature in the cards that change it to `Promise<Outcome<CommandOutput, string>>` (or the union of route refusal reasons); (b) return `unknown` instead of `failure`.
- Proposal: a, because both tests assert `failure` and all callers already switch over `failure`/`unknown`; a failure reason from routing is a local refusal, not an unknown answer from a host.
- Evidence: `src/controller/transport/host-command.ts` line 232 has `Promise<Outcome<CommandOutput, never>>`; T03 test checks `bad_target` in `routeCommand` and T04 test checks `symbolic_link` from `runHostCommand`.

## M3-S13 question 4 The failure message texts of parseSshTarget and routeCommand bad_target are not given

- Task: M3-S13-T03
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T03 steps 1 to 3 and check warning failure-text
- Quote: "A bad target of a stored record gives `failure(\"bad_target\", ...)`."
- Problem: The step gives an ellipsis instead of the message, and `parseSshTarget` also gives `bad_target` without a message text. `checkNewHost` must keep the existing HST-2 test, which requires the message to contain `the target "<target>"`, `nonempty` and `hyphen`.
- Options: (a) give one exact sentence for `parseSshTarget` and use it for `checkNewHost` `target_not_valid`, keeping those words; (b) give different sentences for `bad_target` and `target_not_valid`.
- Proposal: a with `the target "<target>" is not valid: it must be nonempty, must not start with a hyphen and must match the SSH target pattern`, because one text serves both callers and keeps the existing test's words.
- Evidence: `check-warnings` reports `failure-text` on T03 step 3; `src/controller/hosts/host-values.test.ts` HST-2 expects `the target`, `nonempty` and `hyphen`.

## M3-S13 question 5 openControlDirectory failure message texts are not given

- Task: M3-S13-T04
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T04 step 5 and Gives openControlDirectory
- Quote: "The message has the path and the cause."
- Problem: The card gives a content rule but not the exact sentence for each of `symbolic_link`, `wrong_owner`, `wrong_mode`, `not_a_directory` and `no_permission`. The result reaches a person as the reason that `ssh` did not start.
- Options: (a) give one exact sentence per reason, for example `<path> is a symbolic link.`, `<path> has a different owner.`, `<path> has permissions that are too open.`, `<path> is not a directory.`, `No permission to examine <path>.`; (b) reuse the messages of `directories.ts` where they exist and add the missing two.
- Proposal: a, because all five reasons are separate and each message names the path and the cause in the same form.
- Evidence: `src/controller/installation/directories.ts` has `No permission to make <path>.` and `<path> is not a directory.`; no source gives messages for the three new reasons.

## M3-S13 question 6 The path_too_long message of controlPath is not given

- Task: M3-S13-T05
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T05 step 2 and Gives controlPath
- Quote: "A path above 90 bytes gives `path_too_long`: `ssh` adds up to 17 characters while it makes the socket, and the system permits 108 bytes."
- Problem: The failure reason is fixed but no message text is given, and the message is shown when a host cannot use its control socket.
- Options: (a) give the sentence `<directory> is too long for a control socket; the control path must be at most 90 bytes.`; (b) give the length and the limit in another fixed sentence.
- Proposal: a, because it states the path, the 90-byte rule and the reason of the limit from TRN-16/step 2.
- Evidence: T05 step 2 gives the limit and reason but no message; no specification text gives an error sentence.

## M3-S13 question 7 WaitQueue interrupted message and the <limit> placeholder are not fixed

- Task: M3-S13-T06
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T06 steps 2 and 3
- Quote: "After `waitLimitMs`, end the wait with `unknown(\"timeout\", \"<limit> commands run on the host. This command was not sent.\")`." and "If the signal aborts during the wait, end the wait immediately with `unknown(\"interrupted\", ...)`."
- Problem: Step 2 has the placeholder `<limit>` rather than saying whether it is the constructor's numeric limit, and step 3 has no message text at all. Tests check only the cause, so implementations can choose incompatible person-facing texts.
- Options: (a) state that `<limit>` is the number `limit` of the `WaitQueue` and give the interrupted message as `The wait ended. This command was not sent.`; (b) use `CAUSE_TEXT.interrupted` (`Cancelled command`) for the interrupted message.
- Proposal: a, because both wait failures tell the person the same fact that TRN-53 guarantees, and the timeout message already says it.
- Evidence: step 2 and 3; `src/shared/outcome.ts` defines `CAUSE_TEXT.interrupted = "Cancelled command"` but the card does not require it.

## M3-S13 question 8 openSlots has no result for parseSshTarget or controlPath failure and no user id

- Task: M3-S13-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T08 step 2 and Gives openSlots
- Quote: "It first calls `parseSshTarget` and `openControlDirectory`. A `failure` of the second one gives `directory_not_safe`."
- Problem: `openSlots` returns only `"login_failed" | "directory_not_safe"`, but `parseSshTarget` can fail with `bad_target` and `controlPath` can fail with `path_too_long`. The step does not map those failures and does not give the `userId` argument of `openControlDirectory` or the message of `directory_not_safe`.
- Options: (a) add `"bad_target"` and `"path_too_long"` to the result reasons of `openSlots` and return their messages unchanged; (b) map both to `login_failed` with their messages; also state `openControlDirectory(directory, process.getuid())` as in T04 step 5.
- Proposal: a, because the caller needs to distinguish an unsafe directory from an invalid target or an overlength path; also pass `process.getuid()` and use the message of `openControlDirectory` for `directory_not_safe`.
- Evidence: Gives `openSlots(...): Promise<Outcome<number, "login_failed" | "directory_not_safe">>`; T03 gives `parseSshTarget: Outcome<string,"bad_target">`, T05 gives `controlPath: Outcome<string,"path_too_long">`, T04 step 5 uses `process.getuid()`.

## M3-S13 question 9 The usage failure text for an invalid --workspaces value is not given

- Task: M3-S13-T08b
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T08b step 2
- Quote: "`--workspaces` takes an integer from 1 to 100, the limit of the workspace maximum. The default is 8. Another value is a usage failure."
- Problem: `CommandSpec.validate` returns a string that the CLI prints as the usage failure, but the card does not give that string. A person who types `--workspaces 0` sees it.
- Options: (a) give the exact sentence `--workspaces must be an integer from 1 to 100.`; (b) reuse the maximum sentence of `HostRefusal`: `the maximum <n> is not an integer from 1 to 100`.
- Proposal: a, because it names the option the person typed rather than a host setting.
- Evidence: M3-S2-T01 step 2 passes the text of `validate` as the usage failure; `src/controller/hosts/host-values.ts` has the maximum sentence for `host set`.

## M3-S13 question 10 T09 step 4 changes manamurl status, but status.ts is not in Files

- Task: M3-S13-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T09 step 4 and Files
- Quote: "In the CLI, `manamurl status` and `manamurl host add` print `Run: <hint>` on standard error for a host with a hint, one time for each host. Put this into the function of `host.ts` that prints a host."
- Problem: `manamurl status` is implemented in `src/cli/commands/status.ts` (M3-S2-T02), which is not in T09 Files, and no function of `host.ts` is named by M3-S2-T02 or M3-S2-T06b as the shared host printer. Without changing `status.ts` the test `manamurl status prints Run: ...` cannot pass.
- Options: (a) add `src/cli/commands/status.ts` to T09 Files and have it call an exported host-printing function of `host.ts` that prints `Run: <hint>`; (b) let `status.ts` print the hint itself from the HostView and keep host.ts for host add.
- Proposal: a, because step 4 asks for one printing function and `status.ts` owns the status table rows.
- Evidence: M3-S2-T02 creates `status.ts`; M3-S2-T06b creates `host.ts` without changing `status.ts`; T09 Files lists `host.ts` but not `status.ts`.

## M3-S13 question 11 Acceptance count of T09 is 16, but after T02b and T09 the files have 17 tests

- Task: M3-S13-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T09 Acceptance and Tests
- Quote: "Expected: `16 pass`, `0 fail`; `6 pass`, `0 fail`; exit code 0."
- Problem: `host-service.test.ts` has 11 tests now, T02b adds one and T09 adds one (13); `src/cli/commands/host-login.test.ts` has 3 tests from T08b and T09 adds one (4). The sum is 17, not 16, and tests must not be deleted.
- Options: (a) change the expected count to 17; (b) name the test that is merged or removed.
- Proposal: a, because the two new rows are required and no row says a test is removed.
- Evidence: current `bun test src/controller/hosts/host-service.test.ts` prints 11 pass; T02b adds 1 and T09 adds 1; T08b creates 3 tests in cli host-login.test.ts and T09 adds 1.

## M3-S13 question 12 The output texts of a successful host login probe and a failed check are not given

- Task: M3-S13-T09
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T09 steps 5 and 6
- Quote: "Print `<host> is online` and the engine with its version." and "If a check of the probe fails, print its cause and end with the exit code 1."
- Problem: The card gives no line format for the engine and its version, no wording for the probe check result, and no prefix for the cause. The HST-38 test checks only exit code and status, so different implementations would print different text.
- Options: (a) one line `<host> is online with <engine> <version>.` and for a failed check the line `Cause: <cause>`; (b) two lines `<host> is online` and `Engine: <engine> <version>`, with `Cause: <cause>` for a failed check.
- Proposal: b, because the host view in `host-service.ts` already shows the engine as `<kind> <version>` and the card already uses two facts; a failed check uses the CLI cause form `Cause: <cause>`.
- Evidence: `src/controller/hosts/host-service.ts` `viewOf` builds the engine text as `${facts.engine.kind} ${facts.engine.version.value}`; M3-S2-T04 prints `Cause: <cause>` for a failure.

## M3-S13 question 13 The synthetic SavedWork and SnapshotReport of a head-only lost workspace are not complete

- Task: M3-S13-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T10 step 6
- Quote: "The `savedWork` for `makeRemovalRecord` then has a report with `result: \"incomplete\"`, this commit as `head` and `snapshot`, `index: null`, and the one reference."
- Problem: `SavedWork` also requires `mirror`, `prefix` and `at`, and `SnapshotReport` requires `branch`, `omitted`, `ignored`, `nested`, `lfs` and the `name` of its one reference; the card gives none of these values. The schema cannot be built without choosing them.
- Options: (a) give the values: `mirror` from `controllerFiles(deps.dirs).mirror(project)`, `prefix` = `refs/manamurl/<id>/`, `at` = `deps.clock.now()`, report `{ result: "incomplete", branch: null, head: commit, snapshot: commit, index: null, refs: [{ name: "snapshot", commit }], omitted: [], ignored: { paths: [], more: 0, bytes: 0 }, nested: [], lfs: [] }`; (b) another fixed set of values.
- Proposal: a, because these are the empty/default values of the schema and only `refs: [{ name: "snapshot", commit }]` describes the new snapshot reference.
- Evidence: M3-S11-T01 SnapshotReport fields and M3-S11-T02c SavedWork fields; T10 step 6 names only result, head, snapshot, index and the reference.

## M3-S13 question 14 T12 step 2 cannot abort a stop or removal in progress from lost-host.ts

- Task: M3-S13-T12
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T12 step 2 and Files
- Quote: "A stop, a start or a removal in progress ends first: its engine command gets the abort signal of `WorkspaceLocks` and gives `unknown`."
- Problem: `WorkspaceLocks.abort` only aborts the signal of the lock's `work` callback. The M3-S12 removal and M2 stop sequences are not specified to pass that signal to an `abortableEngine`, and T12 Files changes only `src/controller/hosts/lost-host.ts` and its test. The test `HST-66: a removal that was in progress does not continue` holds `volume rm`, so without changing the removal/stop code the hold never ends and the lock cannot be taken.
- Options: (a) add the removal/stop files (for example `src/controller/lifecycle/removal/remove-workspace.ts`, `delete-objects.ts`, `stop.ts`) to T12 Files and make their engine commands use `abortableEngine` with the lock signal; (b) change the test and step so that an in-progress operation is waited for instead of aborted.
- Proposal: a, because the test holds `volume rm` and requires the workspace to become adopted with no new `rm`, which needs the held command to end from the lock signal before the record write.
- Evidence: `src/controller/lifecycle/stop.ts` passes no signal to `stopContainers`; M3-S12-T01b step 2 only says "Do all other work in runControlled with the sequence removal"; no M3-S12 step mentions `abortableEngine`.

## M3-S13 question 15 `manamurl ls` cannot show the word adopted before M4-S13

- Task: M3-S13-T12
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T12 test HST-66 and M3-S13-T14 steps 4 and 5; docs/specs/workspaces/lifecycle.md LFC-52 and LFC-59; docs/build/m2-workspace/sprint-07.md Carried
- Quote: "`manamurl ls` prints the two workspaces with the word `adopted`."
- Problem: LFC-52 (the word "adopted" in the two clients) is carried in M2-S7 to M4-S13, M3-S2-T08b `ls` prints STATE from `shown.state` without `adopted`, and the `Workspace` API type has no adopted field; T12 and T14 Files do not include the CLI ls or state code. HST-66 and LFC-59 say the word adopted, so the card and the carried plan disagree.
- Options: (a) add the CLI/state files (`src/cli/commands/workspaces.ts`, `src/controller/server-interface/state.ts`, `src/shared/api/state.ts`) to T12 and print adopted now, and drop LFC-52 from the M4-S13 carrier; (b) keep LFC-52 at M4-S13 and change T12's test to assert `lifecycle.adopted: true` in the store and unchanged engine objects, and change T14 step 5 to check the adopted field rather than the word.
- Proposal: b, because the M2-S7 Carried table explicitly puts the CLI/window word at M4-S13 while M3-S13 still verifies HST-66 through the adopted records and unchanged objects.
- Evidence: M2-S7 Carried row says `LFC-52 ... M4-S13`; M3-S2-T08b says `STATE` is field `shown`; M3-S1-T10 step 5 sets `shown` from `shown.state`; `src/shared/shown-state.ts` has `adopted` only as a boolean in ShownState.

## M3-S13 question 16 Adding an SSH host for a same-machine test server conflicts with HST-52 same_engine

- Task: M3-S13-T12
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T12 step 4, M3-S13-T13 step 1, M3-S13-T08b test TRN-20 and M3-S13-T09 test HST-38; docs/specs/hosts/hosts.md section 4.2 and HST-52; src/controller/hosts/examination.ts
- Quote: "call `serveTarget`, start a test server with its own directory and port, add it as a host and make two workspaces on it."
- Problem: The test SSH server is on the same machine and uses the same rootless Podman storage as the controller's `local` host. `serveTarget` waits until the local host is online, which makes `examineHost` write the host mark, and a second host record that reads the same mark gets `failure("same_engine", ...)`. The tests in T08b, T09, T12 and T13 therefore cannot add the SSH host on the same engine.
- Options: (a) give the test SSH server its own engine storage (for example a different `HOME`/`XDG_DATA_HOME` in the ssh session) so the host mark differs; (b) for an SSH target, use the target controller's `local` host record (its route is the SSH target) and do not add a second host; for local runs start the server with a different storage; (c) change the test to add the host before the local host is examined.
- Proposal: a, because it keeps the host-add, host-login and lost-host steps of the cards and HST-52's same-engine rule without depending on a race.
- Evidence: `src/controller/hosts/examination.ts` refuses `same_engine` for any other record with the same mark; `serveTarget` waits for `hosts.status("local").state === "online"`; `scripts/e2e/sshd-start.sh` runs as the same user and has no separate engine storage.

## M3-S13 question 17 remote-host.test.ts does not say where its SSH target and server come from

- Task: M3-S13-T13
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T13 steps 1, 3 and 4 and Acceptance
- Quote: "In `remote-host.test.ts`, call `serveTarget`, add the host with `manamurl host add <user>@127.0.0.1 --port <port> --logins off`" and "`bun test tests/e2e/remote-host.test.ts`" expects `1 pass`.
- Problem: With no `MANAMURL_E2E_HOSTS`, the target is `podman@local`, which has no `<user>@127.0.0.1` or `<port>`. The card uses `forEachTarget` and the sshd scripts but does not say whether the test always starts its own sshd on a free port, how it chooses the target on `podman@local` and on the SSH target, or how it gets `<port>`. It also does not list `listenOnFreePort` or `openE2eTarget` in Uses.
- Options: (a) the test always starts its own sshd with `MANAMURL_E2E_SSHD_DIR` and a free port from `listenOnFreePort`, uses the printed `<user>@127.0.0.1:<port>` for host add, and uses the `forEachTarget` target only as the engine of the test controller; (b) for an SSH target it adds that target's entry and for a local target it starts its own server.
- Proposal: a, because the test then has one behavior for the standalone command and for both `MANAMURL_E2E_HOSTS` runs, and add `listenOnFreePort` to Uses.
- Evidence: T13 Uses has `forEachTarget` and both sshd scripts but no `listenOnFreePort`; conventions 6.4 says the default target is `podman@local`; T01 and M3-S16 use `listenOnFreePort` with `MANAMURL_E2E_SSHD_PORT`.

## M3-S13 question 18 T14 steps need workspace, status, takeover and removal names that Uses does not list

- Task: M3-S13-T14
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T14 steps 3 to 6 and Uses
- Quote: "Step 3 starts a workspace on the host and prints its commit in the mirror. Step 4 ends the server, waits for `offline`, and runs `manamurl host lost` with the answer `y`. Step 5 starts the server again and prints `manamurl ls` with the word `adopted`. Step 6 does a takeover, removes the workspace and prints the empty engine lists."
- Problem: The demo script needs `manamurl new`, `manamurl status`, `manamurl rm` and `manamurl removed`, a way to read the mirror commit, a controller or helper for the takeover (the CLI `takeover` is M5-S3), and an engine list; none of these names are in Uses. `manamurl host lost` and `host login` are present, but they are not enough for the steps.
- Options: (a) add the needed names to Uses: `manamurl new`, `manamurl status`, `manamurl rm`, `manamurl removed`, `serveTarget`, `planTakeover`, `takeOver`, `fetchWorkspaceHead` (or `runGit`) and `manamurl takeover` if it exists; (b) rewrite steps 3 and 6 to use only already listed names and give the exact function names.
- Proposal: a, because these are the existing commands and functions of M3-S2, M3-S9, M3-S11 and M2-S9 and the script must use real product calls; also state the helper that executes each step.
- Evidence: T14 Uses lists only `m3.sh`, sshd scripts, `manamurl host login`, `manamurl host lost`, `manamurl ls`, `runWithAnswer` and `manamurl host add`; M2-S9 says `manamurl takeover` is M5-S3; M3-S12-T13 Uses lists `manamurl new`, `manamurl status`, `manamurl rm`, `manamurl removed`.

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S13-T10b needs `Removal` from M3-S2-T11 in its Gives result (`removed: Removal[]`) but `Removal` is not in its Uses.
- M3-S13-T11 needs the `Removal` fields `mirror` and `saved` from M3-S2-T11 in step 5, not in Uses.
- M3-S13-T12 needs `forEachTarget` from M1-S1-T12 for its e2e test; this entry is added to Uses above.
- M3-S13-T14 needs `manamurl new` (M3-S2-T08b), `manamurl status` (M3-S2-T02), `manamurl rm` (M3-S2-T11), `manamurl removed` (M3-S11-T12c), `serveTarget` (M3-S9-T01b), `planTakeover`/`takeOver` (M2-S9-T07/M2-S9-T06), a mirror read (`fetchWorkspaceHead` M3-S9-T01 or `runGit` M1-S5-T01), and the adopted output of `manamurl ls` (M3-S2-T08b, not before M4-S13 per LFC-52). None are in its Uses.
- M3-S13-T13 needs `listenOnFreePort` (M0-S1-T09) and an `E2eTarget` source or `openE2eTarget` (M1-S1-T12) if it starts its own server as proposed in question 17; neither is in Uses.
- M3-S13-T08 test needs `slotForSession` (M3-S13-T05) for the ControlPath values of links 0 and 8; this entry is added to Uses above.
- M3-S13-T05 test needs `openHostEngine` (M2-S1-T01) to get a HostEngine for the link streams; this entry is added to Uses above.
- M3-S13-T08b tests need `startTestController` (M3-S1-T08b) to seed the server that `serveController` serves; this entry is added to Uses above.
- M3-S13-T09 step 4 needs `src/cli/commands/status.ts` from M3-S2-T02, which is not in Files (question 10).
- M3-S13-T03 and M3-S13-T04 need a new `runHostCommand` failure signature that neither card's Gives nor Uses lists (question 3).

### (b) `Depends on` entries that the card's own names, files or behavior do not need

- M3-S13-T02 `Depends on: M3-S13-T01`: T02 uses no script or test file of T01; its tests use `fake-ssh.ts`, so T02 could start beside T01.
- M3-S13-T08 `Depends on: M3-S13-T07`: T08 uses only T02, T03, T04 and T05 names and creates new files `host-login.ts` and its test; it does not use `runTransfer`, `transfers` or any file changed by T07.
- M3-S13-T10 `Depends on: M3-S13-T09`: T10 uses `forgetWorkspacesOfLostHost` from M3-S12-T08 and files `lost-host.ts`/test only; it does not use `sshHint`, host login or any file changed by T09.
- M3-S13-T14 `Depends on: M3-S13-T13`: T14 uses no name or file of T13 (`remote-host.test.ts` is only a test); it can start after T12 and T11, though its acceptance check of the SSH suite waits for T13.

### (c) Files that several cards change

- `src/controller/transport/host-command.ts` (T02, T03, T04, T05, T06, T07): changes the same declarations `HostRoute`, `routeCommand` and `runHostCommand`; these are not separate lines, so the cards must run in sequence.
- `src/controller/transport/ssh-route.ts` (T02, T05, T06, T07): each card changes the same `SshRoute` declaration and `makeSshRoute`; sequence only.
- `src/controller/transport/ssh-arguments.ts` (T02, T03): T02 creates the file; T03 adds the separate constant/export `SSH_TARGET`/`parseSshTarget` and changes no existing line. Separate lines.
- `src/controller/transport/ssh-route.test.ts` (T02, T03): T03 appends test rows; separate lines (shared import header only).
- `src/controller/transport/host-engine.ts` (T05 only) and `src/controller/lifecycle/open-lifecycle.ts` (T05 only): no overlap.
- `src/controller/hosts/host-service.ts` (T02b, T09): T02b adds `sshAccess` and `productAccess`; T09 changes `sshHint` and its callers in `offlineStatus`, so different declarations, though both touch imports. Separate lines in behavior, only the import block is shared.
- `src/controller/hosts/host-service.test.ts` (T02b, T09): each card adds one separate test row; separate lines.
- `src/cli/commands/host.ts` (T08b, T09, T11): T08b creates the `host login` handler, T09 changes that same handler and adds the hint printer, T11 adds the separate `host lost` handler. T08b/T09 overlap the same lines; T11 adds separate lines.
- `src/cli/commands/host-login.test.ts` (T08b, T09): T09 appends a test; separate lines.
- `tests/e2e/ssh.test.ts` (T02b, T03, T05, T08b, T09): all cards add separate test blocks; only the import block at the top is shared.
- `src/controller/hosts/lost-host.ts` (T10, T12): both change `forgetWorkspacesOfLostHost`, and T12 wraps the store write in locks; same lines.
- `src/controller/hosts/lost-host.test.ts` (T10, T12): T12 appends one test to T10's tests; separate lines.
- `src/controller/git-flow/engine-push.ts` (T02b, T07): T02b changes the address construction and T07 wraps the push in `runTransfer`, both in `enginePush` around the same push call; sequence.
- `src/controller/transport/ssh-route.ts` and `src/controller/transport/host-command.ts` are shared by the T05/T06/T07 transfer/queue work; no other shared file changes in two cards except `scripts/e2e/sshd-start.sh`/`sshd-stop.sh` (T01 creates; T02b, T12, T13, T14 use but do not change) and `scripts/demo/m3.sh` (T12 creates; T14 changes).
