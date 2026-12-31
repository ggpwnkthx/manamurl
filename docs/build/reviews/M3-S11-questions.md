# M3-S11 preparation questions

## M3-S11 question 1 Exact failure and unknown texts of fetchFromWorkspace are not given

- Task: M3-S11-T02b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T02b step 4
- Quote: "An absent reference gives `failure(\"no_ref\", ...)`, a refused object `failure(\"bad_object\", ...)`, each other error of git `failure(\"git_failed\", ...)`. A broken connection, and a failure of `deps.hostOf`, give `unknown(\"connection_lost\", ...)`."
- Problem: The card gives the four reasons but no message text for any of them, and `failure` and `unknown` require a message. The specification SNP-25 and git-flow give no text for these four cases.
- Options: (a) `no_ref`: "The workspace has no such reference."; `bad_object`: "The workspace sent an object that the mirror refused."; `git_failed`: "The commits of the workspace could not be copied."; `unknown("connection_lost")`: `CAUSE_TEXT.connection_lost` of `src/shared/outcome.ts` (b) another fixed set of texts, with the stderr in `externalText`.
- Proposal: a, because the sentences say what was copied and why, and `CAUSE_TEXT.connection_lost` is already the text that `src/controller/git-flow/run-git.ts` uses for a lost connection.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 4 of M3-S11-T02b for `bad_object`, `git_failed` and `no_ref`; `CAUSE_TEXT.connection_lost` is "No connection to the host" in `src/shared/outcome.ts`.

## M3-S11 question 2 saveRunningWork without a link has no cause and text, and the result of requestChange is not mapped

- Task: M3-S11-T02c
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T02c step 3
- Quote: "`saveRunningWork` takes the link of `deps.links.get`; without one, give `unknown`. Send `repo.snapshot` with `requestChange` and the operation identifier as `op`, and wait with `watchSnapshot(clock, link, operationId)`, which starts before the request. A `failure` gives `failure(\"snapshot_failed\", <its message>)`, an `unknown` stays."
- Problem: "give `unknown`" gives no cause or message, and the card says only what a failure or unknown of the watch does, not what a failure or unknown of `requestChange` does.
- Options: (a) without a link give `unknown("connection_lost", "The workspace has no link.")`; a `failure` of `requestChange` gives `failure("snapshot_failed", <its message>)` and an `unknown` of `requestChange` stays; the watch is awaited after the request returns `success` (b) without a link give `unknown("no_answer", CAUSE_TEXT.no_answer)`; map the request the same way and stop the watch when the request fails.
- Proposal: a, because `WorkspaceLinks.get` has no link only when the link is closed, and a refused request is a failed snapshot like a failed watch.
- Evidence: `src/shared/outcome.ts` requires a message and a cause; `requestChange` in `src/controller/transport/workspace-link.ts` returns `Outcome<unknown>` with failure or unknown results; step 3 names only the watch result.

## M3-S11 question 3 The message text of failure("copy_failed", ...) is not given

- Task: M3-S11-T02c
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T02c steps 5 and 6
- Quote: "An `unknown` goes back unchanged, a `failure` becomes `copy_failed`." / "If one is absent or differs from the report, return `failure(\"copy_failed\", ...)`."
- Problem: The card gives the reason `copy_failed` twice but no message for either case, and `failure` requires one.
- Options: (a) a failure of `fetchRefs` gives `failure("copy_failed", <its message>)`; an absent or different commit gives `failure("copy_failed", "The mirror does not have the commit of the snapshot.")`; (b) one fixed message "The snapshot could not be copied to the mirror." in both cases.
- Proposal: a, because the message of `fetchRefs` says which copy failed, and the commit comparison needs its own sentence that a commit in the report was not in the mirror.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 6 of M3-S11-T02c; `src/shared/outcome.ts` requires `message`.

## M3-S11 question 4 findNested has a not_readable result but no condition or message

- Task: M3-S11-T07
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T07 step 1 and step 7
- Quote: "`findNested(repo: string): Promise<Outcome<string[], \"not_readable\">>`" / "If `findNested` gives `failure`, return the failed report of T01 step 7."
- Problem: The card does not say when `findNested` gives `not_readable` nor the failure message, and T01 step 7 names only the message of `runSafeGit` as the text of a failed report.
- Options: (a) a read of a directory or a `.git` entry that fails with an error other than `ENOENT` gives `failure("not_readable", "The working tree could not be read.", <error text>)`, and the failed report takes this failure message as `failure`; (b) `findNested` never gives a failure and skips a directory that cannot be read.
- Proposal: a, because the signature has the reason `not_readable`, and Q-115 sets the same sentence form "The path could not be read." for a filesystem read failure.
- Evidence: `src/shared/outcome.ts` requires a message for `failure`; T07 step 1 names only the reason; T01 step 7 names only `runSafeGit`.

## M3-S11 question 5 The large_file item of listLfsData has no cause text, and a pointer that is both large and absent has no item rule

- Task: M3-S11-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T08 steps 3 to 5
- Quote: "If the size is above `limitBytes`, add an omitted item with the path, the type `large_file` and the size." / "If the file `.git/lfs/objects/<first 2 digits>/<next 2 digits>/<oid>` is absent, add an omitted item with the type `other` and the cause `the Git LFS data is not in the workspace`."
- Problem: `OmittedItem` requires a `cause`, and step 3 gives none for `large_file`; step 4 gives a cause but not the path. Steps 3 and 4 are two independent conditions, so a pointer with a large size and no data has no rule whether it gives one item or two.
- Options: (a) the `large_file` cause is "The Git LFS file is larger than the large-file limit."; the `other` item has the pointer path; each condition adds its item, so a pointer can give both items; (b) the missing-data item wins when both hold, and only it is added.
- Proposal: a, because `OmittedItem` needs a path and a cause for each item, and the two conditions describe two different losses (the size limit and the absent data), as SNP-46 and SNP-47 do.
- Evidence: `OmittedItem` in `src/shared/effect.ts` is `{ path: string; type: string; size?: number; cause: string }`; step 3 names no cause and step 4 names no path.

## M3-S11 question 6 copyLfsObjects gives no condition or messages for absent_object and bad_hash

- Task: M3-S11-T08b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T08b steps 1 and 2
- Quote: "`copyLfsObjects(deps: LifecycleDeps, workspaceId: string, directory: string, objects: LfsData[]): Promise<Outcome<true, \"absent_object\" | \"bad_hash\">>`" / "An `oid` that does not match `^[0-9a-f]{64}$` gives `failure(\"bad_hash\", ...)` before it becomes a part of a path. A broken stream gives `unknown(\"connection_lost\", ...)`."
- Problem: The card gives no condition or message for `absent_object`, no message for `bad_hash`, and no message for `connection_lost`; the moved code of `collectLfsData` in M3-S10-T08 names `absent_object` "with the path" but no exact sentence.
- Options: (a) an absent object gives `failure("absent_object", "The Git LFS data of <path> is not in the workspace.")`; a wrong hash gives `failure("bad_hash", "The Git LFS data of <path> does not have the expected hash.")`; a broken stream gives `unknown("connection_lost", CAUSE_TEXT.connection_lost)`; (b) another exact set of messages, using the object identifier in place of the path.
- Proposal: a, because the pointer has the path that the person knows, and `CAUSE_TEXT.connection_lost` is the text that `src/controller/git-flow/run-git.ts` uses for a lost connection.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for `bad_hash` in step 2; `src/shared/outcome.ts` requires a message; `Gives` has `absent_object` with no step that states when it happens.

## M3-S11 question 7 The message of failure("copy_failed", ...) in saveRunningWork for copyLfs is not given

- Task: M3-S11-T08b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T08b step 5
- Quote: "A `failure` gives `failure(\"copy_failed\", ...)`, an `unknown` goes back unchanged. In the two cases, the old saved work stays."
- Problem: The card gives the reason `copy_failed` but no message, and `failure` requires one.
- Options: (a) `failure("copy_failed", <its message>)`, keeping the message of `copyLfs`; (b) one fixed message "The Git LFS data could not be copied beside the mirror.".
- Proposal: a, because the failure of `copyLfs` says whether the object was absent or had a wrong hash (see question 6), and the same rule as for the failure of `fetchRefs` in M3-S11-T02c keeps that cause.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 5 of M3-S11-T08b; `src/shared/outcome.ts` requires `message`.

## M3-S11 question 8 The failure message texts of runForSnapshot are not given

- Task: M3-S11-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09 steps 4 and 6
- Quote: "If this write fails, return `failure(\"container_failed\", ...)` and send no engine command." / "A `failure` of `startMainContainer` or of the link gives `container_failed`. An `unknown` stays `unknown`. A result of `auditMain` that is not `success` gives `snapshot_failed`."
- Problem: The card gives no message for a failed write of the mark, no message for a failure of `startMainContainer` or of the link, and no message for a non-success of `auditMain`.
- Options: (a) a failed write gives `failure("container_failed", "The snapshot run could not be marked in the store.")`; a failure of `startMainContainer` or of the link gives `failure("container_failed", <its message>)`; a non-success of `auditMain` gives `failure("snapshot_failed", "The audit of the snapshot run failed: <message of the audit>")`; (b) another exact set of texts.
- Proposal: a, because the store failure is not an engine failure, the messages of the start and the link keep their cause, and the audit text is the one that M3-S11-T10 step 1 gives for the same audit result.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 4 of M3-S11-T09; `src/shared/outcome.ts` requires `message`; step 6 names only the reasons.

## M3-S11 question 9 runForSnapshot has no paramsHash for its runOperation request

- Task: M3-S11-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09 step 3
- Quote: "It runs in `runOperation` with the method `snapshot.run`, the workspace identifier as the object and the given operation identifier."
- Problem: The request of `runOperation` also needs `paramsHash`, and the card does not give its value. A repeat of the same operation identifier is refused with `operation_id_reused` when `paramsHash` differs.
- Options: (a) `paramsHash` is the SHA-256 hex of `JSON.stringify({ workspaceId })`; (b) its SHA-256 hex of the workspace identifier alone; (c) the empty text.
- Proposal: a, because it hashes the JSON input that names the workspace, as M2-S4-T08 does for `startReplacement` with `JSON.stringify(input)`.
- Evidence: `src/controller/store/run-operation.ts` `OperationRequest` has `paramsHash: string`; `src/controller/network-access/resume-replacement.ts` lines 207-215 build `paramsHash` with `createHash("sha256").update(JSON.stringify(input)).digest("hex")`.

## M3-S11 question 10 The result of deps.hostOf during the cleanup of a snapshot run is not given

- Task: M3-S11-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09 step 7
- Quote: "In each case, call `deps.links.close` and `stopContainers` with the `engine` of `deps.hostOf` (SNP-41)."
- Problem: `deps.hostOf(hostId)` returns an `Outcome` and can give `failure` or `unknown`; the card does not say what `runForSnapshot` returns then, nor whether `snapshotRun` stays true.
- Options: (a) a `failure` or `unknown` of `hostOf` keeps `snapshotRun: true` and returns `unknown("no_answer", "The main container of the snapshot run possibly still runs.")`; (b) it returns the failure of `hostOf` and keeps `snapshotRun: true`.
- Proposal: a, because the card cannot know that the main container stopped when it cannot get the host, and the same sentence describes a stop whose answer is absent.
- Evidence: `LifecycleDeps.hostOf` in `src/controller/lifecycle/start.ts` returns `Outcome<LifecycleHost, string>`; step 7 gives this sentence only for a failure or unknown of `stopContainers`.

## M3-S11 question 11 The message of failure("copy_failed", ...) for the savedWork write is not given

- Task: M3-S11-T09b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09b step 3
- Quote: "After a `success`, store `savedWork` with `valid: true`. If this write fails, return `failure(\"copy_failed\", ...)`."
- Problem: The card gives the reason `copy_failed` but no message, and `failure` requires one.
- Options: (a) `failure("copy_failed", <its message>)`, keeping the message of the store write; (b) one fixed message "The saved work could not be recorded in the store.".
- Proposal: a, because the store failure already has a message that names why the record was not saved, as other cards keep the message of a failed store transaction.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 3 of M3-S11-T09b; `src/shared/outcome.ts` requires `message`.

## M3-S11 question 12 The message of failure("container_failed", ...) in endInterruptedRuns is not given

- Task: M3-S11-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T10 step 3
- Quote: "A `failure` of `stopContainers` gives `failure(\"container_failed\", ...)`, and `unknown` stays `unknown`. In the two cases, `snapshotRun` stays `true`."
- Problem: The card gives the reason `container_failed` but no message, and `failure` requires one.
- Options: (a) `failure("container_failed", <its message>)`, keeping the message of `stopContainers`; (b) one fixed message "The main container of the snapshot run could not be stopped.".
- Proposal: a, because `stopContainers` has the failure reason `still_running` and a message that names the container state.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 3 of M3-S11-T10; `src/shared/outcome.ts` requires `message`.

## M3-S11 question 13 The lock sequence name of endInterruptedRuns is not given

- Task: M3-S11-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T10 step 2
- Quote: "it calls `stopContainers` in the lock of the workspace."
- Problem: `WorkspaceLocks.run` needs a sequence name, and `busy` returns that name; the card gives no name.
- Options: (a) `"snapshot_run"`; (b) `"snapshot"`; (c) `"reconcile"`.
- Proposal: a, because it names the snapshot run that the lock protects, and the other cards use the same style of name (`host_online`, `route`, `takeover`).
- Evidence: `src/controller/lifecycle/workspace-lock.ts` `run(workspaceId, sequence, work)`; Q-159 chose `host_online` for the same kind of missing lock name in onHostOnline.

## M3-S11 question 14 The result of deps.hostOf in endInterruptedRuns is not given

- Task: M3-S11-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T10 steps 2 and 3
- Quote: "For each workspace record of the host with `snapshotRun: true` and no snapshot run in this process, it calls `stopContainers` in the lock of the workspace."
- Problem: `stopContainers` needs the engine of `deps.hostOf(record.hostId)`, which returns an `Outcome` and can give `failure` or `unknown`; the card gives no result for that case nor whether earlier workspaces keep their `snapshotRun` false.
- Options: (a) a `failure` of `hostOf` gives `failure("container_failed", <its message>)`, an `unknown` goes back unchanged, and `snapshotRun` stays `true`; (b) both give `unknown("no_answer", "The main container of the snapshot run possibly still runs.")` and `snapshotRun` stays `true`.
- Proposal: a, because it keeps the failure reason `container_failed` of the Gives signature and the cause of the host result, and stops the sequence before claiming that the container stopped.
- Evidence: `LifecycleDeps.hostOf` returns `Outcome<LifecycleHost, string>`; `endInterruptedRuns` returns `Outcome<string[], "container_failed">`.

## M3-S11 question 15 The handling of a non-success result of endInterruptedRuns in host-events is not given

- Task: M3-S11-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T10 step 4
- Quote: "In `host-events.ts`, call `endInterruptedRuns` in `onHostOnline` and at each host check, before `reconcileHost`. A host that did not answer thus gets a new try at its next host check."
- Problem: Both callers return `Promise<void>`, and the card does not say whether a `failure` or `unknown` of `endInterruptedRuns` is logged, stops the host check, or is ignored before `reconcileHost`.
- Options: (a) await it and ignore a non-success result; continue with `reconcileHost`, with no log entry; (b) log a warn entry and continue; (c) stop the host check on a non-success.
- Proposal: a, because the card gives no log fields, and the mark stays true so the next host check tries again; the next card can add a log entry if needed.
- Evidence: `onHostOnline` and `ReconcileHost` return `Promise<void>` in `src/controller/lifecycle/host-events.ts`; step 4 names no log fields and no result handling.

## M3-S11 question 16 Files does not name the earlier test files that must update a RemovalRecord

- Task: M3-S11-T11
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T11 Files and step 1
- Quote: "Files: change `src/shared/records/runs.ts`; change `src/controller/caller.ts`; create `src/controller/snapshot/removal-record.ts`; create `src/controller/snapshot/removal-record.test.ts`" / "In the earlier tests that make such a record, correct only the values of these fields."
- Problem: Changing `RemovalRecord` to require `mirror` and to hold `OmittedItem[]` in `omitted` breaks five earlier test files that construct this record with `omitted: []` or strings and without `mirror`: `src/controller/data-model/missing-references.test.ts`, `src/controller/data-model/remove-others.test.ts`, `src/controller/data-model/remove.test.ts`, `src/controller/data-model/workspace-records.test.ts` and `src/controller/diagnostics/failed-starts.test.ts`. None of them is in Files.
- Options: (a) add these five files to Files, only to add `mirror` and change the type of `omitted` (and the sample values in `workspace-records.test.ts`) in the records that they construct; (b) another owner decision.
- Proposal: a, because TypeScript checks these test fixtures, and the card already asks for only the values of these fields to change.
- Evidence: `grep -rn "omitted: \\[\\]" src` finds those five test files; `src/shared/records/runs.ts` has `mirror` and `omitted: z.array(z.string())` now.

## M3-S11 question 17 The action text that deleteRemoval gives to onlyPerson is not given

- Task: M3-S11-T12
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12 step 3
- Quote: "It calls `onlyPerson` first, thus an agent, an orchestrator and an automatic operation get `failure(\"person_only\", ...)` before a read of the mirror (SNP-63)."
- Problem: `onlyPerson` builds the message `Only a person can ${action}.` and the card does not give the `action` text.
- Options: (a) `action` is `"delete saved work"`, giving `Only a person can delete saved work.`; (b) `action` is `"delete a removal record"`.
- Proposal: a, because SNP-63 and the reason of this check are about the deletion of saved work.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 3 of M3-S11-T12; `src/controller/caller.ts` line 11 has `failure("person_only", \`Only a person can ${action}.\`)`.

## M3-S11 question 18 The mapping of the results of deleteRemovalRecord to the reasons of deleteRemoval is not given

- Task: M3-S11-T12
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12 step 4
- Quote: "It calls `deleteRemovalRecord` with `work`, and `loss` as `lossConfirmed`. Its function `deleteSavedWork` deletes all references below `refs/manamurl/<id>/` in one `git update-ref --stdin` transaction with `runGit`. The record goes away only after this `success`."
- Problem: `deleteRemovalRecord` gives `failure("absent", ...)` for a missing record and gives a store failure as its own reason; `runGit` can give `failure` `git_refused` or `git_absent`, or `unknown`. The card's Gives has `not_found`, `not_saved` and `git_refused` with no rule or messages for these results.
- Options: (a) `absent` gives `failure("not_found", "There is no removal <workspaceId>.")`; `loss_not_confirmed` keeps its failure and message; a failure of `deleteSavedWork` or a store failure gives `failure("git_refused", "The saved work could not be deleted.", <its message>)` for the git reasons and `failure("not_saved", <its message>)` for a store failure; an `unknown` goes back unchanged; (b) another exact mapping and messages.
- Proposal: a, because the Gives reasons match those three cases, and the git failure text stays in `externalText` while the message names the saved work.
- Evidence: `src/controller/data-model/remove-others.ts` lines 148-176 return `failure("absent", ...)`, `failure("loss_not_confirmed", ...)`, the result of `deleteSavedWork`, or the result of `store.transact`; `src/controller/git-flow/run-git.ts` has `GitRefusal = "git_refused" | "git_absent"` and unknown causes.

## M3-S11 question 19 runWithAnswer has no message texts for not_found and timeout

- Task: M3-S11-T12
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12 step 5
- Quote: "An absent program gives `not_found`, `timeoutMs` (default 30000) gives `unknown(\"timeout\")`."
- Problem: Both results need a message, and the card gives neither.
- Options: (a) `failure("not_found", "The program <name> does not exist.")` and `unknown("timeout", "<name> did not end in <timeoutMs> ms.")`, as `runProgram` of `src/testing/run-program.ts` gives; (b) another exact pair.
- Proposal: a, because `runWithAnswer` is a test helper next to `runProgram` and the two tests can assert the same sentences; the program name is `argv[0]`.
- Evidence: `src/shared/outcome.ts` requires a message; `src/testing/run-program.ts` lines 27 and 51 give exactly those two messages.

## M3-S11 question 20 The `what` sentences of removal.list, removal.delete and workspace.fromRemoval are not given

- Task: M3-S11-T12b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12b step 1
- Quote: "In `src/shared/api/removals.ts`, define the three methods of `Gives` with `defineMethod`. The classes are `read` for `removal.list`, `record` for `removal.delete` and `host` for `workspace.fromRemoval`."
- Problem: `MethodDefinition` requires `what: string`, one sentence for a failure, and the card gives no `what` for any of the three methods.
- Options: (a) `removal.list`: "The removal records could not be listed."; `removal.delete`: "The removal record could not be deleted."; `workspace.fromRemoval`: "The workspace could not be made from the saved work."; (b) another set of sentences.
- Proposal: a, because each sentence names the action of the method that failed, as the example `The workspace did not stop.` in M3-S1-T03 does.
- Evidence: `src/shared/api/method.ts` (M3-S1-T03) has `MethodDefinition = { name; class; params; result; what }`; step 1 names only the classes.

## M3-S11 question 21 The effect of removal.delete has no rule for its reference names, its ref source or an absent record

- Task: M3-S11-T12b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12b step 3
- Quote: "The effect has one item `{ kind: \"removal\", id, name, action: \"delete\" }`. With `work: true`, it also has one item `{ kind: \"reference\", id: <reference>, name: <reference>, action: \"delete\" }` for each git reference below the prefix."
- Problem: The card does not give the text of `<reference>` (the full `refs/manamurl/<id>/<name>` or the short `<name>`), does not name the helper that lists the references in the mirror (`runGit` and `controllerFiles` are not in Uses), and does not say the result of the effect read when the removal record or its project is absent.
- Options: (a) `<reference>` is the full reference name `refs/manamurl/<id>/<name>`; the read uses `runGit` and `controllerFiles` in the mirror of the record project; an absent removal record gives `failure("object-not-known", "There is no removal record <id>.")`; (b) `<reference>` is the short name below the prefix and an absent record gives an empty effect.
- Proposal: a, because the full reference is what the person or a later command deletes, and `showEffect` prints `<action>: <kind> <name>` where the full reference is unambiguous.
- Evidence: `src/shared/effect.ts` `EffectItem` has `id` and `name` as text; `T12b` Uses has no `runGit` or `controllerFiles`; step 4 only says the handler maps `not_found` of `deleteRemoval`.

## M3-S11 question 22 The failure result of `removed rm` for an absent or ambiguous name is not given

- Task: M3-S11-T12c
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12c step 4
- Quote: "`manamurl removed rm <workspace> [--work]` finds the removal record with `selectWorkspace` on the names of `removal.list`. If more than one record has the name, it prints each one with its time and its identifier and ends with a failure."
- Problem: The card gives no output or failure text for an absent name, no failure text for the ambiguous case after the list of records, and no output format for the lines with time and identifier.
- Options: (a) an absent name returns `selectionFailure("workspace", outcome)` of `selectWorkspace` (message `No workspace has the name <name>.`); for an ambiguous name print one line `<at in ISO UTC> <id> <name>` for each matching record, then return `selectionFailure("workspace", outcome)` (message `More than one agrees: <names with commas>.`); (b) another exact pair of outputs and texts.
- Proposal: a, because it uses the selection helper of M3-S2-T05 and its existing messages, and the extra lines tell the person which identifier to type.
- Evidence: `selectWorkspace` in M3-S2-T05 gives `absent` with `No workspace has the name <name>.` and `ambiguous` with `More than one agrees: <names with commas>.`; `selectionFailure` makes a `commandFailure` with `object-not-known`.

## M3-S11 question 23 The summary and option help texts of `removed` and `removed rm` are not given

- Task: M3-S11-T12c
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12c step 1
- Quote: "In `removed.ts`, export `REMOVED_COMMANDS` with `removed` and `removed rm`, and add the list to `COMMANDS` in `src/cli/command.ts`."
- Problem: `CommandSpec` requires a `summary` and each `OptionSpec` a `help` text, and the card gives neither for the two commands.
- Options: (a) summary of `removed`: "Lists the removal records with the location and the size of the saved work."; summary of `removed rm`: "Deletes a removal record. With `--work`, also deletes its saved work."; help of `--work`: "Also delete the saved work."; (b) another set of texts.
- Proposal: a, because the two summaries are the descriptions of the two rows of section 4 of `docs/specs/interfaces/command-line.md`, and the help repeats the condition of `--work`.
- Evidence: `docs/specs/interfaces/command-line.md` lines 314-316; `CommandSpec` and `OptionSpec` in M3-S2-T01 have `summary` and `help` as required strings.

## M3-S11 question 24 The failure messages of not_empty and bad_report in recoverWork are not given

- Task: M3-S11-T13
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T13 steps 1 and 6
- Quote: "Refuse a repository that has files other than `.git` with `failure(\"not_empty\", ...)`." / "an absolute path, a part `..` or `.git`, or a parent that is a symbolic link gives `failure(\"bad_report\", ...)`."
- Problem: The card gives the two reasons but no message for either, and `failure` requires one; Q-48 gives a bad_report sentence for an engine report, not for a snapshot report.
- Options: (a) `failure("not_empty", "The repository is not empty.")` and `failure("bad_report", "The report of the snapshot is not valid.")`; (b) another exact pair.
- Proposal: a, because each sentence names the refused condition, and the snapshot report is not an engine report.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for steps 1 and 6 of M3-S11-T13; `src/shared/outcome.ts` requires `message`.

## M3-S11 question 25 The refspec for a nested recovery and the rule for an empty nested path are not given

- Task: M3-S11-T13
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T13 steps 1 and 6
- Quote: "Each commit of `report.refs` is already in the repository below `RECOVERY_REFS<name>`, and each one of a nested report below `RECOVERY_REFS` + `nested/<number>/<name>`." / "fetch `RECOVERY_REFS` + `nested/<number>/*` from `repo`, and call `recoverWork` there with its report"
- Problem: `recoverWork` of a nested repository looks for its references below `RECOVERY_REFS<name>`, but the parent has them below `RECOVERY_REFS nested/<number>/<name>`; the card gives no destination for the fetch. It also does not say whether an empty nested path is refused with `bad_report` as in M3-S11-T07b.
- Options: (a) fetch into the nested repository with `+refs/manamurl/recovery/nested/<number>/*:refs/manamurl/recovery/*`; an empty nested path gives `failure("bad_report", "The report of the snapshot is not valid.")`; (b) another refspec and rule.
- Proposal: a, because `recoverWork` then finds its own references at the one location that step 1 gives, and M3-S11-T07b already refuses an empty path from the agent.
- Evidence: step 1 names `RECOVERY_REFS<name>` for `report.refs`; step 6 gives no `:refs/...` destination; T07b step 1 refuses an empty path.

## M3-S11 question 26 The supervisor handler drops prepare and recovery, and supervisor.ts is not in Files

- Task: M3-S11-T14
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14 Files and step 1
- Quote: "Files: change `src/shared/link/catalog.ts`; change `src/supervisor/repository-init.ts`; change `src/supervisor/repository-init.test.ts`" / "add the optional fields `prepare` and `recovery` to `RepositoryInit`, thus to the parameters of the row `repo.init`."
- Problem: The `repo.init` handler in `src/supervisor/supervisor.ts` builds a new `RepositoryInit` with only `branch`, `base`, `mainBranch`, `authorName` and `authorEmail`; without a change there, the new `prepare` and `recovery` values are dropped before `initRepository` receives them. `supervisor.ts` is not in Files.
- Options: (a) add `src/supervisor/supervisor.ts` to Files and copy `prepare` and `recovery` when present into the `input` of `repo.init`; (b) another owner decision.
- Proposal: a, because the link request cannot reach `initRepository` otherwise, and the card's tests do not cover the link path.
- Evidence: `src/supervisor/supervisor.ts` lines 529-540 build `input` from `params` without `prepare` or `recovery`.

## M3-S11 question 27 The Acceptance count of T14 is 9, but the file has 7 tests and the card adds 3

- Task: M3-S11-T14
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14 Acceptance
- Quote: "Expected: `9 pass`, `0 fail`; exit code 0."
- Problem: `src/supervisor/repository-init.test.ts` has 7 tests, and the table of T14 adds 3 tests to that file; the Done when line requires the 7 earlier tests to stay, so the count is 10.
- Options: (a) change the expected count to `10 pass`; (b) another owner decision about a test to remove.
- Proposal: a, because all 7 existing tests stay and the card adds 3 rows.
- Evidence: `grep -n '^test(' src/supervisor/repository-init.test.ts` prints 7 tests; the Tests table of M3-S11-T14 has 3 rows in that file.

## M3-S11 question 28 The failure messages and the mapping of createFromRemoval are not given

- Task: M3-S11-T14b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14b steps 2 and 3
- Quote: "An absent removal record gives `not_found`, one without `saved` or `report` gives `no_saved_work`, and an absent project gives `project_absent`. No record is made in these cases."
- Problem: The card gives the reasons but no messages for them and no result for a failure or unknown of `createWorkspace`.
- Options: (a) `not_found`: `failure("not_found", "There is no removal record <removedId>.")`; `no_saved_work`: `failure("no_saved_work", "The removed workspace <name> has no saved work.")`; `project_absent`: `failure("project_absent", "There is no project <projectId>.")`; a failure of `createWorkspace` gives `failure("start_failed", <its message>)` and an unknown stays an unknown; (b) another exact set and mapping.
- Proposal: a, because `no_saved_work` is the same sentence that M3-S11-T14c step 2 uses, `project_absent` is the sentence of `start-steps.ts` and `create-workspace.ts`, and the start failure keeps its cause.
- Evidence: `src/supervisor` and `src/controller/lifecycle/start-steps.ts` use `There is no project <projectId>.`; `src/shared/outcome.ts` requires `message`.

## M3-S11 question 29 The default host of createFromRemoval when the host of the removal record is not online is not given

- Task: M3-S11-T14b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14b step 3
- Quote: "The default host is the host of the removal record, if it is there and `online`."
- Problem: `createWorkspace` needs a `hostId`, and the input `hostId` is optional; the card does not say what happens when the removed workspace host is not online or cannot be read.
- Options: (a) when the input has no `hostId`, read `deps.hostOf(record.hostId)`; only a success with state `online` uses that host, and any other result gives `failure("start_failed", "The host of the removed workspace is not online.")`; (b) use the host `local` in that case.
- Proposal: a, because a recovery of a workspace of an offline host cannot start there, and the card gives no rule to move it to another host.
- Evidence: `CreateInput` has required `hostId: string` in `src/controller/lifecycle/create-workspace.ts`; `LifecycleDeps.hostOf` returns `Outcome<LifecycleHost, string>`; the step says only "if it is there and online".

## M3-S11 question 30 The failure messages of sendRecovery are not given

- Task: M3-S11-T14b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14b steps 5 and 7
- Quote: "A `failure` of a send gives `send_failed`, one of the request gives `recovery_failed`, and `unknown` stays `unknown`."
- Problem: The card gives no message for `send_failed` or `recovery_failed`, and it does not say whether an empty `report.lfs` list is still passed to `sendLfsObjects` or how a failure of `sendLfsObjects` is mapped.
- Options: (a) a failure of `enginePush` or `sendLfsObjects` gives `failure("send_failed", <its message>)`; a failure of either `repo.init` request gives `failure("recovery_failed", <its message>)`; an unknown stays unchanged; `sendLfsObjects` is called with an empty list and returns success; (b) another exact mapping and messages.
- Proposal: a, because the messages of the inner calls already say what failed, and the reason of the Gives entry names whether the copy or the repository request failed.
- Evidence: `sendRecovery` in Gives has the reasons `send_failed` and `recovery_failed`; `src/shared/outcome.ts` requires `message`; step 7 names no message.
