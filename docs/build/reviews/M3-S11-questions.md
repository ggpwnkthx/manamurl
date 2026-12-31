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
