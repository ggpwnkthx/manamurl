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
