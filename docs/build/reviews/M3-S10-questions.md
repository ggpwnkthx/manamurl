## M3-S10 question 1 openPullRequest uses settings.mainBranch or the default branch, but neither the source of the default branch nor the result of its absence is given

- Task: M3-S10-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T01 step 7
- Quote: "`base` (`settings.mainBranch` of the project, or the default branch)"
- Problem: The card names no function that reads the default branch; the only source function is `readOrigin` in `src/controller/git-flow/mirror.ts`, which is not in `Uses`, and it can give failure, unknown or `found: false`. The result of `openPullRequest` for these cases is not given, and its failure union has no reason for an absent main branch.
- Options: (a) add `readOrigin` to `Uses`; use `settings.mainBranch` when it is a string, else use `defaultBranch.item` of `readOrigin(controller.clock, project.source)`, map a failure or unknown of `readOrigin` to the same result, and an absent default branch to `failure("not_supported", "The project has no main branch.")` (b) use only `settings.mainBranch`, because `src/controller/projects/project-service.ts` always stores a main branch on add and set (a project record without one refuses before an addition)
- Proposal: b, because the stored project record always has `settings.mainBranch` from `project-service.ts` lines 198-213 and 318-392, and the Gives failure union has no reason for an absent main branch.
- Evidence: none

## M3-S10 question 2 pullRequestLines gives no exact line for failed checks

- Task: M3-S10-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T02 step 6
- Quote: "`checks: <n> failed` with their names"
- Problem: The step leaves open how the failed check names are joined to the line (separator, punctuation and whether their URLs are shown), and neither the specification nor the source gives this text. A client shows this line for every pull request with failed checks.
- Options: (a) `checks: <n> failed: <name1>, <name2>` with the names joined by `, ` through `inlineOutside` when needed (b) one line `checks: <n> failed` followed by one line per failed check with its name and URL
- Proposal: a, because the card pattern `checks: <n> failed` stays the prefix and every other line in `pullRequestLines` is one line.
- Evidence: none

## M3-S10 question 3 the PullRequest comment bodies cannot be marked as OutsideText with source service as the card requires

- Task: M3-S10-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T02 step 5 and Done when; M3-S10-T01 Gives `PullRequest` and step 3
- Quote: "The bodies of the comments go to a client as text from outside with the source `service`." and "`comments: { author: string; body: string; path?: string; line?: number }[]`"
- Problem: API-18 requires an `outside` entry on the method definition for each field that holds an `OutsideText`, but `workspace.pr` is defined in M3-S10-T01 without one and `src/shared/api/repository.ts` is not in the Files of M3-S10-T02. The `PullRequest` type also gives `body` as `string`, while `OutsideText` is a class instance.
- Options: (a) change M3-S10-T01 step 3 to define `workspace.pr` with `outside: { "comments.body": "service" }` and let M3-S10-T02 wrap each body with `outsideText(body, "service")` before returning it (the `PullRequest` field type stays `string` as table 16 says) (b) change the `PullRequest` type to `OutsideText` and add `src/shared/api/repository.ts` to the Files of M3-S10-T02
- Proposal: a, because table 16 gives the wire field as Text and API-18 says an OutsideText in a named field becomes its raw text in the answer.
- Evidence: none

## M3-S10 question 4 readPullRequest has no head commit for the check-runs request when the state request fails

- Task: M3-S10-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T02 step 1
- Quote: "`/pulls/<n>` (`open`, `closed`, or `merged` if `merged_at` is there), `/commits/<head>/check-runs`"
- Problem: The step does not say where `<head>` comes from, and the stored `PullRequestRecord` has only the branch, not a commit. If `/pulls/<n>` does not answer or gives no head, the client cannot make the check-runs request.
- Options: (a) take the head commit from the successful `/pulls/<n>` answer and, without one, put `checks` and `state` into `unknown` without sending the checks request (b) use the stored workspace branch as the commit reference of the check-runs request
- Proposal: a, because the check-runs request is for the head commit that the pull request state names, and `b` would ask the host about a branch name when the state is not known.
- Evidence: none

## M3-S10 question 5 workspace.fromIssue gives no ErrorCode for the failures of readIssue

- Task: M3-S10-T03b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T03b step 3
- Quote: "If the issue is not `success`, it makes no workspace."
- Problem: `readIssue` can fail with `refused`, `auth`, `not_supported` or `incomplete`, and the handler returns an `ErrorCode`; the step does not say which code each reason gives. The project.issues handler of M3-S10-T03 maps `refused`, `auth` and `not_supported` but has no mapping for `incomplete` either.
- Options: (a) use the mapping of project.issues: `refused` -> `provider-refused`, `auth` -> `login-absent`, `not_supported` -> `function-not-available`, and map `incomplete` to `result-not-known` or `provider-refused` (b) another exact mapping
- Proposal: a with `incomplete` -> `provider-refused`, because the git host refused to give the full list of comments and the operation did not start.
- Evidence: none

## M3-S10 question 6 the state project cannot get externalAddresses without changing src/shared/api/state.ts

- Task: M3-S10-T04b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T04b step 1 and Files
- Quote: "Give the project in the state its `externalAddresses`."
- Problem: The `Project` type and the schema of the `state` method are in `src/shared/api/state.ts` (M3-S1-T10 step 1), and the Files of this card name only `src/controller/server-interface/state.ts`. A field added in the controller state handler is refused or absent from the state schema.
- Options: (a) add `change src/shared/api/state.ts` and an optional `externalAddresses: ExternalAddress[]` field to the `Project` schema (an addition to the specification) (b) do not put `externalAddresses` on the state project and let clients read it from another method
- Proposal: a, because the card requires the state to give `externalAddresses` and M3-S15-T08 changes `src/shared/api/state.ts` in the same way for its optional `notes` field.
- Evidence: `src/shared/api/state.ts` does not exist yet; M3-S1-T10 gives `state` and `Project` there and its step 1 says the schema has exactly the fields of table 16.

## M3-S10 question 7 T05 adds methods to GitHostServer without a Gives entry for the changed type

- Task: M3-S10-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T05 step 8 and Gives
- Quote: "Add the batch interface with upload, download and `verify` to `git-host-server.ts` below `/<o>/<r>.git/info/lfs`, with `setLfsMode(\"ok\" | \"403\" | \"hang\" | \"bad-data\")` and `lfsObjects(): string[]`."
- Problem: `GitHostServer` is given by M3-S10-T01 without these two members, and T05 has no Gives entry for its changed signature. T05's own tests and the tests of T05b, T06, T07, T08 and T15b call `setLfsMode` and `lfsObjects` on values returned by `startGitHostServer`, so they have no declared members.
- Options: (a) add a Gives entry for the changed `GitHostServer` in T05 with `setLfsMode(mode: "ok" | "403" | "hang" | "bad-data"): void; lfsObjects(): string[]` (b) add a separate helper type or function for the LFS stand-in
- Proposal: a, because `GitHostServer` is the type that `startGitHostServer` returns and the later cards call these members on it.
- Evidence: none

## M3-S10 question 8 askLfsServer has no mapping for HTTP statuses other than 401, 403 and 404

- Task: M3-S10-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T05 step 6
- Quote: "Status 401 and 403 give `auth`, and 404 gives `absent`."
- Problem: `LfsRefusal` has the value `refused`, but the step gives no status that produces it; a status such as 500 or 422 has no result. The specification does not give this mapping.
- Options: (a) each status from 300 that is not 401, 403 or 404 gives `refused`, with the answer text in `externalText` (b) only 5xx gives `refused` and another mapping for 3xx/4xx
- Proposal: a, because `refused` is the remaining refusal of `LfsRefusal`, as in `askGitHost` (M3-S10-T01 step 6) where each other status from 300 gives `refused`.
- Evidence: none

## M3-S10 question 9 adding the step name large_data to StartStep has no Gives entry

- Task: M3-S10-T05b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T05b step 6 and Gives
- Quote: "In `start.ts`, add the step name `large_data` to `StartStep`."
- Problem: `StartStep` is given by M2-S7-T01 with the old union of names, and T05b has no Gives entry for the changed type. `largeDataStep` returns `StartStep`, so the new name is not part of its declared return type, and later cards that use `StartStep` see the old union.
- Options: (a) add a Gives entry for the changed `StartStep` in T05b with the name union including `large_data` (b) keep the old type and use a separate type for the new step
- Proposal: a, because the card changes the exported type in `src/controller/lifecycle/start.ts` and all start steps share it.
- Evidence: none

## M3-S10 question 10 planLargeData cannot know the kind of an AbsentItem

- Task: M3-S10-T05b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T05b Gives and step 1; M3-S10-T06b step 1
- Quote: "`planLargeData<T extends { path: string; size: number }>(items: readonly T[], limit: number): { send: T[]; absent: AbsentItem[] }`" and "Each other item is absent with the cause `limit`"
- Problem: `AbsentItem` requires `kind: "lfs" | "submodule"`, but the input type of `planLargeData` has only `path` and `size`, and its callers in T06b pass both LFS pointers and submodules. The function cannot choose `kind` for an item that does not fit the limit.
- Options: (a) add a `kind: "lfs" | "submodule"` field to the input constraint of `planLargeData` (the two callers add it) (b) pass the kind as a second parameter to `planLargeData`
- Proposal: a, because the return type already requires `kind`, and both callers know whether their item is an LFS file or a submodule.
- Evidence: none

## M3-S10 question 11 ABSENT_CAUSES has no exact cause and next step for eight of its nine causes

- Task: M3-S10-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T07 step 1 and Done when
- Quote: "one cause and one next step for each word, for example `waits_for_approval` with `An approval of the address is absent.` and `Run: manamurl inbox`."
- Problem: Only `waits_for_approval` has an exact text; the other eight words of `AbsentCause` (`refused`, `address_type`, `auth`, `no_answer`, `bad_hash`, `no_commit`, `limit`, `depth`) have no cause sentence or next step, and the Done when row requires both the person and the agent to use `ABSENT_CAUSES`.
- Options: (a) give one exact `{ cause, next }` pair for each of the nine words, for example: `refused` -> `The address is refused.` / `Run: manamurl inbox`; `address_type` -> `The address type is not permitted.` / `Use an https or ssh address.`; `auth` -> `The login was refused.` / `Run: manamurl login <address>`; `no_answer` -> `There was no answer.` / `Try again.`; `bad_hash` -> `The data had the wrong hash.` / `Try again.`; `no_commit` -> `The commit is not at the address.` / `Check the submodule commit.`; `limit` -> `The data is larger than the limit.` / `Reduce the large data.`; `depth` -> `The submodule is too deep.` / `Remove a level of submodules.` (b) use the cause word itself in the cause sentence and an empty next step for causes without a repair
- Proposal: a, because the person and the agent see these sentences, and the card already gives a sentence and a `Run:` next step for one word.
- Evidence: none

## M3-S10 question 12 absentText uses <cause> without saying whether it is the cause word or the ABSENT_CAUSES sentence

- Task: M3-S10-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T07 step 2 and Done when
- Quote: "one line `<path> (<cause>)` for each item" and "The causes for the person and for the agent come from `ABSENT_CAUSES`."
- Problem: An `AbsentItem.cause` is one of the nine words, while `ABSENT_CAUSES` maps each word to a cause sentence and a next step. The card does not say whether `<cause>` in the agent text is the word or the sentence, and the Done when row says the agent's causes also come from `ABSENT_CAUSES`.
- Options: (a) put `ABSENT_CAUSES[item.cause].cause` in the parenthesis, for example `big.bin (There was no answer.)` (b) put the cause word `item.cause` in the parenthesis
- Proposal: a, because the Done when row says the causes for the agent come from `ABSENT_CAUSES`, and a sentence tells an agent more than the word `no_answer`.
- Evidence: none

## M3-S10 question 13 the state workspace cannot get absentData and its per-item cause and next step without changing src/shared/api/state.ts

- Task: M3-S10-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T07 step 6 and Files
- Quote: "In `state.ts`, give the workspace `absentData` and the cause and the next step of each item."
- Problem: The `Workspace` type and the schema of the `state` method are in `src/shared/api/state.ts` (M3-S1-T10 step 1), and the Files of this card name only `src/controller/server-interface/state.ts`. The item shape in the state is also not given: `AbsentItem` has only the cause word, not the cause sentence and next step.
- Options: (a) add `change src/shared/api/state.ts` and an optional `absentData: AbsentItem[] | "not_known"` and the `ABSENT_CAUSES` text in the workspace state object (for example each item gets `cause` and `next` strings, an addition to the specification) (b) add only `absentData: AbsentItem[] | "not_known"` to the workspace state and let the client get the cause text from `ABSENT_CAUSES`
- Proposal: a, because step 6 requires the state to give the cause text and next step of each item, and the workspace record has only the cause word.
- Evidence: none

## M3-S10 question 14 publishCommit has no result mapping for a failure or unknown of the LFS upload

- Task: M3-S10-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T08 step 3
- Quote: "A `failure` or an `unknown` ends the publication before the push starts (GIT-65). Its message is `The Git LFS data of <paths with a comma> is not at the origin: <message of the failure>. Nothing was pushed.`"
- Problem: `publishCommit` returns `Outcome<Published, PublishRefusal>` where `PublishRefusal` has only `rejected`, `refused_by_origin`, `auth` and `git_failed`, while the LFS operations return `LfsRefusal` (`auth`, `refused`, `bad_hash`, `absent`), `absent_object`, `bad_hash`, `git_failed` or an unknown cause. The step gives the message but not the failure reason or the unknown cause.
- Options: (a) `auth` gives `failure("auth", ...)`, each other failure gives `failure("git_failed", ...)`, and an `unknown` goes back unchanged (b) every LFS failure gives `failure("git_failed", ...)` and an unknown gives `unknown("...", ...)`
- Proposal: a, because `PublishRefusal` already has `auth` and `git_failed`, and an unknown result of upload must stay unknown under GIT-65.
- Evidence: none

## M3-S10 question 15 publishCommit has no failure reason and exact message for an unapproved lfs.url

- Task: M3-S10-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T08 step 4
- Quote: "A different `lfs.url` in the commit needs `approved` of `addressDecision`; else the publication gives a `failure` with the address and the next step `manamurl inbox`."
- Problem: The step gives neither the `PublishRefusal` reason nor the `what`/message text for this failure; `PublishRefusal` has no `not_approved` or `waiting` reason.
- Options: (a) give `failure("git_failed", "The Git LFS address <address> is not approved. Run: manamurl inbox")` (b) add a new refusal reason to `PublishRefusal` and give its exact message
- Proposal: a, because the existing reasons cover a refused operation with `git_failed` and the card already names the next step `manamurl inbox`.
- Evidence: none

## M3-S10 question 16 handOver has no result for a failure of collectLfsData or sendLfsObjects

- Task: M3-S10-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T08 step 5
- Quote: "In `handOver`, call `collectLfsData` for the sender, and after the push `sendLfsObjects` with `controller.lifecycle` for the receiver only (GIT-63)."
- Problem: `handOver` returns `Outcome<{ reference: string; commit: string }, "no_relation" | "no_commits" | GitRefusal>`, while `collectLfsData` can fail with `absent_object` or `bad_hash` and `sendLfsObjects` returns `Outcome<true>` with an unknown possible. The step does not say what `handOver` returns in these cases, or whether the push still happens.
- Options: (a) call `collectLfsData` before the push and map `absent_object` and `bad_hash` to `failure("git_refused", ...)` with their message, and if `sendLfsObjects` is not `success` map a failure to `git_refused` and an unknown to unknown with the same cause (b) add `absent_object` and `bad_hash` to the `handOver` failure type and keep its result
- Proposal: a, because the existing failure union has only `GitRefusal` for git content failures and GIT-63 says the receiver gets the full contents, so a missing object must be a failure before the push.
- Evidence: none

## M3-S10 question 17 the Checkpoint field id is not given a value anywhere

- Task: M3-S10-T09b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T09b Gives `Checkpoint`, step 3 and step 5
- Quote: "`type Checkpoint = { n: number; why: CheckpointCause; at: number; id: string; head: string; branch: string; prompt?: string; label?: string }`"
- Problem: Table 16 of Server interface requires `id: Text`, but the JSON line of the checkpoint commit names only `n`, `why`, `at`, `head`, `branch`, `prompt`, `label`, `conflict` and `omitted`, and no step says what `id` contains or how `listCheckpoints` and `readCheckpoint` fill it. Every client of `checkpoint.list` and `checkpoint.take` sees this field.
- Options: (a) `id` is the full commit identifier of the checkpoint commit (the second commit made by `takeCheckpoint`) (b) `id` is the git reference text `refs/manamurl/checkpoints/<n>` (c) another value
- Proposal: a, because the checkpoint is a commit and `head` already holds the branch commit that is its first parent, so the two identifiers are different and `id` names the checkpoint itself.
- Evidence: none

## M3-S10 question 18 the Checkpoint branch is not given when buildTrees returns a null branch

- Task: M3-S10-T09b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T09b step 2; M3-S10-T09 Gives `Trees`
- Quote: "Without a commit in the repository, `head` is an empty text."
- Problem: `Trees.branch` is `string | null` (M3-S10-T09 Gives), but `Checkpoint.branch` is a required `string` and step 2 only decides `head` for a repository without a commit or on a detached HEAD.
- Options: (a) `branch` is an empty text when `Trees.branch` is null (as for `head`) (b) `branch` is the name that `git symbolic-ref --short HEAD` gives when there is one, and an empty text otherwise
- Proposal: a, because it is consistent with the empty `head` text and the card gives no command for the branch.
- Evidence: none

## M3-S10 question 19 the failed checkpoint of takeCheckpoint has no exact cause text

- Task: M3-S10-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T10 step 7
- Quote: "For `failed`, the checkpoint stays, and `omitted` has one item `other` with the path `.` and the cause."
- Problem: The step ends at "and the cause" without giving the text, and no requirement or source gives it. The cause is shown to the person and the agent as an omitted item.
- Options: (a) use the message of the failed step, for example `Git did not save this file.` or the `git_failed` message (b) use a fixed text `The checkpoint could not be compared with the repository.`
- Proposal: b, because a fixed text tells the person that the whole tree was not checked and does not depend on which of the three steps failed.
- Evidence: none

## M3-S10 question 20 compareTree has two cause texts but no rule which difference gives which

- Task: M3-S10-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T10 step 5
- Quote: "A difference that no omitted item explains gives an item `other` with the cause `The file changed while Manamurl saved it.` or `Git did not save this file.`"
- Problem: The step gives two causes for the same result and no condition that selects between them. SNP-8 only requires a path and a cause.
- Options: (a) use `The file changed while Manamurl saved it.` when the second hash of the file differs from the first, and `Git did not save this file.` when the file is absent from the tree or its saved hash is not the disk hash (b) always use one of the two texts, for example `Git did not save this file.`
- Proposal: a, because step 4 says to compare a different file one more time, which tells whether the disk changed during the save.
- Evidence: none

## M3-S10 question 21 T12 adds beforeInput to DeliveryDeps without a Gives entry for the changed type

- Task: M3-S10-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T12 step 3 and Gives
- Quote: "In `deliver.ts`, `Deliveries` gets the dependency `beforeInput?: (text: string) => Promise<void>`"
- Problem: `DeliveryDeps` is given by M3-S5-T06b without `beforeInput`, and T12 has no Gives entry for the changed type. The constructor of `Deliveries` and its callers in `supervisor.ts` and in the M3-S5 tests use `DeliveryDeps`.
- Options: (a) add a Gives entry for the changed `DeliveryDeps` in T12 with `beforeInput?: (text: string) => Promise<void>` (b) pass `beforeInput` as a separate parameter of the `Deliveries` constructor
- Proposal: a, because the card already changes `DeliveryDeps` in `deliver.ts` and all callers get it from the same type.
- Evidence: none

## M3-S10 question 22 TurnCheckpoints.tell has no exact cause text for a slow or failed checkpoint

- Task: M3-S10-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T12 step 4
- Quote: "`tell` gets each different cause one time, and the supervisor writes it as one line on standard error, which goes into its log."
- Problem: The step does not give the cause text for the two conditions, a checkpoint that reaches the 30 second limit and a checkpoint that fails. The line goes into the log and is shown to a person.
- Options: (a) `The checkpoint before the delivery took 30 seconds.` and `The checkpoint before the delivery failed: <message>` (b) use the message of the timeout or failure without another sentence
- Proposal: a, because the first sentence names the 30 second condition and the second keeps the message of a failed checkpoint.
- Evidence: none

## M3-S10 question 23 checkpoint.plan has no result for an origin that refuses or has no branch

- Task: M3-S10-T13b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T13b step 2
- Quote: "If the commit of the branch there is in `commits`, `ok` is `false` with `The origin has a commit after this checkpoint.` An origin without an answer gives `ok` `false` with `It is not known if the origin has a later commit.`"
- Problem: `runOrigin` can also fail with `auth`, `insecure`, `redirect`, `git_refused` or `git_absent`, and the origin can have no branch of the workspace. The step gives `move` only for a later commit and for an unknown result.
- Options: (a) a failure of `runOrigin` gives `ok: false` with `It is not known if the origin has a later commit.`, and an absent branch gives `ok: true` (b) a failure gives the failure result of `checkpoint.plan` instead of a plan
- Proposal: a, because the person cannot be told that no later commit exists when the origin refused or has no branch, and `ok: true` is safe only when the branch is absent because no commit is there.
- Evidence: none

## M3-S10 question 24 the restore notice has no source for controller.news.add

- Task: M3-S10-T13b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T13b step 4
- Quote: "After a restore, and unless `tell` is `false`, call `controller.news.add` with `A person restored the files of checkpoint <n>. Read a file again before you change it.`"
- Problem: `NewsQueue.add(workspaceId, news)` takes `news: { text: string; source: string }`, and the step does not give the source. M3-S5-T12 uses `manamurl` for an automatic message and an agent name for an agent message.
- Options: (a) source `manamurl` (b) source `person`
- Proposal: a, because the message is written by the controller after the restore and M3-S5-T12 gives `manamurl` the actor `{ kind: "automatic" }` and the text source `service`.
- Evidence: none

## M3-S10 question 25 checkpoint.restore has no exact cause text for state-not-permitted

- Task: M3-S10-T13b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T13b step 3
- Quote: "With `branch` and `move.ok` `false`, or with an agent state other than `idle` or `exited` and without `anyway`, it gives `state-not-permitted` with the cause."
- Problem: The step does not give the cause text. For a moved origin the `move.why` text exists, but for an agent state in a turn or an unknown state no sentence is given; one test uses both `working` and an unknown state.
- Options: (a) for a refused branch move use `move.why`; for an agent state use `The agent is in state <state>. Use --force to restore anyway.` and for an unknown state `The agent state is not known. Use --force to restore anyway.` (b) use one fixed sentence `The agent is not idle. Use --force to restore anyway.` for both agent cases
- Proposal: a, because the person must see which state blocks the restore, and an unknown state is not the same as a working one.
- Evidence: none

## M3-S10 question 26 workingDiff does not say what its path parameter does

- Task: M3-S10-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T14 Gives `workingDiff` and step 4
- Quote: "`workingDiff(repository: string, base: string, path?: string): Promise<Outcome<{ base: string; version: string; files: ChangedFile[]; text: string; cut: boolean }, \"git_failed\">>`"
- Problem: `workingDiff` has an optional `path`, and table 22 of Server interface says `repo.diff` reads the list of changed files or the diff of one file, but step 4 never says how `path` changes `files` and `text`. It can filter both, filter only `text`, or do nothing.
- Options: (a) when `path` is given, `files` has only the entry of that path and the diff command adds `-- <path>` so `text` is the diff of that one file (b) when `path` is given, `files` still has all changed files and only `text` is limited to that path
- Proposal: a, because table 22 names the result as the list or the diff of one file, and a client that asks for one file does not need the other files.
- Evidence: none

## M3-S10 question 27 the Hit fields snippet, passage and source are not given a shape

- Task: M3-S10-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T14b step 3
- Quote: "`snippet` and `passage` have the line, with `hit` for each word of the query."
- Problem: `Hit` has both `snippet` and `passage` as arrays of `{ text: string; hit?: boolean }` and an optional `source`, but the step gives neither the difference between the two arrays, nor how a line is split into their items, nor the value of `source`. The window and the CLI both show these fields.
- Options: (a) `snippet` and `passage` have the same single item: the matching line split into whitespace-separated words, each with `hit: true` when it matches a query word, and `source` is the record path (b) `snippet` has the matching words with `hit`, and `passage` has the neighbouring lines without `hit`; `source` is absent
- Proposal: a, because the step says both have the line with `hit` for each word, and the record path is the only source the supervisor has.
- Evidence: none

## M3-S10 question 28 the state cannot get a savedCommand list without changing src/shared/api/state.ts

- Task: M3-S10-T15
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T15 step 1 and Files
- Quote: "In `state.ts`, add the list `savedCommand` with `id`, `name`, `projects`, `text` and `atStart`."
- Problem: The `state` method and the schemas of its `objects` lists are in `src/shared/api/state.ts` (M3-S1-T10 step 1), and the Files of this card name only `src/controller/server-interface/state.ts`. The state result schema would not contain the new list.
- Options: (a) add `change src/shared/api/state.ts` and the `savedCommand` list schema with the five fields named in step 1 (an addition to the specification) (b) do not put `savedCommand` in the state and let the CLI list it from the saved-command methods
- Proposal: a, because step 1 requires the state list and M3-S15-T08 changes `src/shared/api/state.ts` in the same way for its optional fields.
- Evidence: none

## M3-S10 question 29 the workspace.publish answer gets pr without a changed Published type or repository.ts in Files

- Task: M3-S10-T01b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T01b step 4 and Files; M3-S9-T02b Gives `Published` and `workspace.publish`
- Quote: "In `calls.ts`, the answer of `workspace.publish` has `pr` or `prError`, never the two."
- Problem: `Published` and the result schema of `workspace.publish` are in `src/shared/api/repository.ts`, and M3-S9-T02b gives `Published = { branch; head; note?; prError? }` without `pr`. M3-S10-T01b has no Gives entry for the changed type and does not list `src/shared/api/repository.ts` in `Files`, so the `pr` field of table 24 cannot be added to the method result type or schema.
- Options: (a) add a Gives entry for `Published` with `pr?: PullRequest` in M3-S10-T01b and `change src/shared/api/repository.ts` in its Files (b) return `pr` in `calls.ts` without changing the declared type and schema
- Proposal: a, because table 24 of Server interface gives `pr?: PullRequest` in the `workspace.publish` result and the CLI step 5 prints its address.
- Evidence: none

## Order

### Cards that need a name, file or behavior of another card that is not in `Depends on` or `Uses`

- `M3-S10-T15b` needs the CLI behavior of `M3-S10-T13b` (`manamurl checkpoint` and `manamurl restore`) in step 6, but `M3-S10-T13b` is neither in its `Depends on` nor in its `Uses`.

### `Depends on` entries that no name, file or behavior of the card needs

- `M3-S10-T02` depends on `M3-S10-T01b`, but all its `Uses` from this sprint are from `M3-S10-T01`. `M3-S10-T01b` is only needed on the path to `M3-S10-T01`, and both cards change `src/controller/git-flow/calls.ts` in separate places.
- `M3-S10-T08` depends on `M3-S10-T05b`, but its `Uses` from this sprint are only from `M3-S10-T01`, `M3-S10-T04` and `M3-S10-T05`; it neither imports nor changes a file of `M3-S10-T05b`.
- `M3-S10-T12` depends on `M3-S10-T11`, but its `Uses` from this sprint are only from `M3-S10-T09` and `M3-S10-T09b`; it uses no name or behavior of `M3-S10-T11`, and only shares `src/supervisor/supervisor.ts` by adding separate lines.
- `M3-S10-T13` depends on `M3-S10-T12`, but it uses `M3-S10-T09`, `M3-S10-T09b`, `M3-S10-T10` and `M3-S10-T11`; it uses no name or behavior of `M3-S10-T12` and only shares `src/supervisor/supervisor.ts` and `src/shared/link/catalog.ts` by adding separate rows or handlers.
- `M3-S10-T14` depends on `M3-S10-T13`, but its only `Uses` from this sprint is from `M3-S10-T09`; it uses no checkpoint name or behavior, and only shares `src/supervisor/supervisor.ts` and `src/shared/link/catalog.ts` by adding separate rows or handlers.
- `M3-S10-T15` depends on `M3-S10-T14b`, but its only `Uses` from this sprint is `command.run` from `M3-S10-T14`; it uses no CLI name or behavior of `M3-S10-T14b`, and only shares `src/controller/server-interface/state.ts` and `src/cli/command.ts` by adding separate entries.

### Files that several cards of this sprint change

- `src/cli/command.ts` (`M3-S10-T03b`, `M3-S10-T13b`, `M3-S10-T14b`, `M3-S10-T15`): each adds a separate group of command entries to `COMMANDS`; separate lines.
- `src/cli/commands/status.ts` (`M3-S10-T02`, `M3-S10-T07`): both add output to the same `status` command function; `M3-S10-T02` adds the pull-request lines and `M3-S10-T07` adds the absent lines. They can be separate lines if the insertion points differ, but they edit the same command block.
- `src/controller/git-flow/calls.ts` (`M3-S10-T01b`, `M3-S10-T02`, `M3-S10-T03`, `M3-S10-T03b`): `M3-S10-T01b` changes the existing `workspace.publish` handler, `M3-S10-T02` and `M3-S10-T03` add new handler entries, and `M3-S10-T03b` changes the `workspace.fromIssue` handler entry that `M3-S10-T03` adds. So `M3-S10-T03` and `M3-S10-T03b` change the same lines; the others add separate entries.
- `src/controller/git-flow/lfs-client.ts` (`M3-S10-T05`, `M3-S10-T08`): `M3-S10-T05` creates the file and `M3-S10-T08` adds `uploadLfs`; separate new export/lines.
- `src/controller/git-flow/publish.ts` (`M3-S10-T01b`, `M3-S10-T08`): `M3-S10-T01b` changes the publication result/pull-request path and `M3-S10-T08` changes `publishCommit` to upload LFS data; separate functions/blocks.
- `src/controller/git-flow/send-large-data.ts` (`M3-S10-T05b`, `M3-S10-T06b`, `M3-S10-T07`): `M3-S10-T05b` creates the file; `M3-S10-T06b` and `M3-S10-T07` both change `sendLargeData` and `largeDataStep`. `M3-S10-T06b` adds submodule collection and bundles, and `M3-S10-T07` adds the total time limit and absence reporting; they touch the same two functions.
- `src/controller/server-interface/state.ts` (`M3-S10-T04b`, `M3-S10-T07`, `M3-S10-T13b`, `M3-S10-T14b`, `M3-S10-T15`): `M3-S10-T13b`, `M3-S10-T14b` and `M3-S10-T15` add separate handler maps; `M3-S10-T04b` and `M3-S10-T07` change the state output objects, separate fields but in the state handler output.
- `src/shared/api/repository.ts` (`M3-S10-T01`, `M3-S10-T03`): `M3-S10-T01` adds the repository types and `workspace.pr`, and `M3-S10-T03` adds `project.issues` and `workspace.fromIssue`; separate additions.
- `src/shared/checkpoint.ts` (`M3-S10-T09b`, `M3-S10-T11`, `M3-S10-T13`): each adds separate types, schemas or exports; separate lines.
- `src/shared/link/catalog.ts` (`M3-S10-T06`, `M3-S10-T09b`, `M3-S10-T11`, `M3-S10-T13`, `M3-S10-T14`): each adds separate rows to `LINK_CATALOG`; separate lines.
- `src/shared/records/projects.ts` (`M3-S10-T04`, `M3-S10-T05`): `M3-S10-T04` adds `ExternalAddress` and its project field, and `M3-S10-T05` adds `AbsentItem`, `AbsentCause` and the workspace `absentData` field; different schemas and separate additions.
- `src/supervisor/snapshot/checkpoint.ts` (`M3-S10-T09`, `M3-S10-T09b`, `M3-S10-T10`, `M3-S10-T12`): `M3-S10-T09b` and `M3-S10-T10` change the same `takeCheckpoint` function and its result; `M3-S10-T12` adds a separate `makeUndoPoint` export.
- `src/supervisor/supervisor.ts` (`M3-S10-T06b`, `M3-S10-T09b`, `M3-S10-T11`, `M3-S10-T12`, `M3-S10-T13`, `M3-S10-T14`): the handler rows are separate entries/lines; `M3-S10-T12` also adds the delivery and agent-signal hooks, separate lines.
- `src/testing/git-host-server.ts` (`M3-S10-T01`, `M3-S10-T05`): `M3-S10-T01` creates the server, and `M3-S10-T05` adds the LFS batch routes and the `setLfsMode` and `lfsObjects` members; separate new section and methods.
