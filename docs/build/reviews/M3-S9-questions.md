# M3-S9 questions

## M3-S9 question 1 checkTargetBranch leaves open the result for a failure of readOrigin

- Task: M3-S9-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T02 step 5 and `checkTargetBranch` in `src/controller/git-flow/check-branch.ts`
- Quote: "An unknown result of `readOrigin` stays `unknown`, and an origin without a default branch counts only the main branch of the project."
- Problem: `readOrigin` returns `Failure<GitRefusal>` as well as `unknown`, but `checkTargetBranch` has only the failure reasons `main_branch` and `bad_name`, and the card does not say what a failure of `readOrigin` gives. Returning `success(true)` would fail open for GIT-37.
- Options: (a) give `unknown("connection_lost", <message of readOrigin>)` for every `failure` and `unknown` of `readOrigin` (b) give a new failure reason for the failure and add it to the `Gives` signature of `checkTargetBranch` (c) continue to the name check without the default branch when `readOrigin` fails
- Proposal: a, because GIT-37 must not permit a branch when the default branch cannot be read, and `checkTargetBranch` has no reason for a git refusal.
- Evidence: `readOrigin` in `src/controller/git-flow/mirror.ts` returns `Promise<Outcome<Origin, GitRefusal>>`; step 5 names only `unknown` and the success case.
- Status: open

## M3-S9 question 2 the newer_commit failure gives neither its message nor where the mirror commit goes

- Task: M3-S9-T02b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T02b step 2 and `publishAsPerson` in `src/controller/git-flow/publish.ts`
- Quote: "If the commit of the mirror is not `commit`, it gives `failure(\"newer_commit\", ...)` with the commit of the mirror, and no push starts."
- Problem: The step does not give the message of the `newer_commit` failure, and an `Outcome` failure has `message` and optional `externalText` only, so it is not stated where the commit of the mirror appears. The same reason is requested by T09 step 3 and is mapped to `commit-changed` in T02b step 5.
- Options: (a) message `The workspace has a newer commit.` and the mirror commit in `externalText` (b) both the sentence and the commit in `message`, for example `The workspace has the newer commit <commit>.`, with no `externalText` (c) another exact pair
- Proposal: b, because GIT-35 requires the person to see the new commit, and a failure result has no structured field for it.
- Evidence: `src/shared/outcome.ts` defines `failure(reason, message, externalText?)`; T11 step 2 explicitly puts another commit in `externalText`, while this step does not.
- Status: open

## M3-S9 question 3 the what and next texts of prError are not given

- Task: M3-S9-T02b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T02b step 3 and `workspace.publish` in `src/shared/api/repository.ts`
- Quote: "the cause `No git host interface is available for this origin.`, the operation identifier as `request`, and a text for `what` and `next`, until M3-S10."
- Problem: The step gives the code, outcome, cause and request of `prError` but only asks for "a text" for `what` and `next`, which are required user-visible fields of `ErrorBody`.
- Options: (a) `what`: `The pull request was not made.`, `next`: `Make the pull request on the git host.` (b) `what`: `The branch was published without a pull request.`, `next`: `Open a pull request from the branch on the git host.` (c) other exact texts
- Proposal: a, because it states the absent function and a direct next step without pretending the publication failed.
- Evidence: `ErrorBody` in `src/shared/errors/error-message.ts` makes `what` and `next` required non-empty texts; no text for them was found in docs/specs or earlier questions.
- Status: open

## M3-S9 question 4 publishCommit gives only the identifier of its runOperation request

- Task: M3-S9-T02b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T02b step 1 and `runOperation` in `src/controller/store/run-operation.ts`
- Quote: "It calls `checkTargetBranch`, then `pushCommit` through `runOperation` ... The `id` for `runOperation` is the first 32 hexadecimal digits of the SHA-256 of `push:<operation>`: the server has a record with `operation` itself."
- Problem: `runOperation` also requires `method`, `object` and `paramsHash`, and it refuses a repeat with the same identifier whose method or hash differs. The card gives only the derived identifier, so two implementations could disagree about the recorded operation.
- Options: (a) `method` `"workspace.publish"`, `object` the workspace identifier, `paramsHash` the SHA-256 of the JSON of `{ workspaceId, commit, branch }` with sorted keys (b) `method` `"git.push"`, `object` the branch name, `paramsHash` the SHA-256 of the JSON of `{ commit, branch }` with sorted keys (c) another exact set of fields
- Proposal: a, because the record belongs to the publication operation of that workspace and the commit and branch are the two values that GIT-34 fixes.
- Evidence: `runOperation` compares `request.method` and `request.paramsHash` with the stored record (`src/controller/store/run-operation.ts`).
- Status: open

## M3-S9 question 5 saveGitLogin gives no identifier, provider or rule for replacing an old login

- Task: M3-S9-T04b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T04b step 2 and `saveGitLogin` in `src/controller/logins/git-login.ts`
- Quote: "Save the login with the identifier and the name `<host>` or `<host>:<port>`, the group `git`, `git` `{ host, user }`, `projects` `[]` and `gitOnly` `true`. ... A login for the same host is replaced."
- Problem: The step names neither the login `id` nor its `provider` value, and `CredentialStore.save` keys a login by `[id, provider]`; it also does not say whether replacing a login for the same host reuses the old identifier or removes the old record.
- Options: (a) `provider` is `"git"`, `id` is the old login identifier for the same scheme, host and port, or `newShortId(controller.ids)` when there is none, and the save uses that key (b) `provider` is `"git"`, a new `newShortId(controller.ids)` is made on each save and `removeLogin` removes the old login for the same host first (c) another exact set
- Proposal: a, because `provider` must pass `ProviderId` (it cannot hold a host name with dots), and reusing the identifier keeps copies and records that name the login valid.
- Evidence: `LoginRecord.id` is a `ShortId` and `LoginRecord.provider` is a `ProviderId` in `src/shared/records/identifiers.ts`; `NewLogin` and `CredentialStore.save` are in M3-S7-T02.
- Status: open

## M3-S9 question 6 GitAccount has no place for the scheme and the port that gitLoginFor compares

- Task: M3-S9-T04b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T04b steps 2 and 3, and `GitAccount` in `src/shared/records/credentials.ts`
- Quote: "`git` `{ host, user }`" and "It compares the scheme, the host and the port of `address` with the logins of the group `git`."
- Problem: `GitAccount` in M3-S7-T02 has only `host` and `user`, and the card Files does not include `src/shared/records/credentials.ts`, yet `gitLoginFor` must compare the scheme and the port as well as the host. The name field has only the host and port, so the scheme has no place.
- Options: (a) `GitAccount.host` holds the origin `scheme://host[:port]` (for example `https://git.example` or `http://127.0.0.1:99`), and `gitLoginFor` compares that origin with the address, while `name` keeps `<host>` or `<host>:<port>` (b) change `GitAccount` in `src/shared/records/credentials.ts` to `{ origin, host, port?, user }` and add that file to the card Files (c) another exact encoding
- Proposal: a, because the card Files cannot change the record schema and a loopback `http` login and an `https` login of one host need different matches.
- Evidence: `GitAccount` is `{ host: string; user: string }` in the M3-S7-T02 Gives; step 2 of T04b says `git { host, user }`.
- Status: open

## M3-S9 question 7 The insecure failure of saveGitLogin and gitLoginFor has no message text

- Task: M3-S9-T04b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T04b steps 1 and 3 and the tests of GIT-14
- Quote: "`http` gives `insecure`, except for `127.0.0.1`, `[::1]` and `localhost` (GIT-14)." and "gives `failure(\"insecure\", ...)`."
- Problem: Both `saveGitLogin` and `gitLoginFor` return `failure` with reason `insecure`, but the card gives no message text, and the person sees that message.
- Options: (a) `The address does not use encryption.` for both (b) a message that names the address and the three loopback exceptions
- Proposal: a, because the same refusal applies to both functions and does not need to repeat an address that can contain a user name.
- Evidence: `check --warnings` reports `[failure-text] step 3 gives a failure without the text of its message: insecure`; no message was found in docs/specs or earlier questions.
- Status: open

## M3-S9 question 8 The git.login handler gives no code for a CredentialRefusal

- Task: M3-S9-T04b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T04b step 4 and `git.login` in `src/shared/api/logins.ts`
- Quote: "Define `git.login` with the class `external` and add its handler. `bad_address` and `insecure` give `parameter-not-valid`."
- Problem: `saveGitLogin` also returns `CredentialRefusal` (`not_readable`, `not_writable`, `store_refused`), and the step does not say which error code each gives, although the handler must return an `ErrorCode`.
- Options: (a) use the same mapping as the login handlers of M3-S7-T03: `not_readable` gives `file-not-readable`, `not_writable` and `store_refused` give `file-not-writable` or `store-not-writable` (b) `not_readable` gives `file-not-readable`, `not_writable` gives `file-not-writable`, `store_refused` gives `store-not-writable`
- Proposal: b, because `store_refused` is the store refusing the record, not the private files, and table 28 has `store-not-writable` for that case.
- Evidence: `CredentialRefusal` has the three reasons in M3-S7-T02; T04b step 4 names codes for only `bad_address` and `insecure`.
- Status: open

## M3-S9 question 9 runOriginCommand has no result for a CredentialRefusal

- Task: M3-S9-T05
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05 step 1 and `OriginRefusal` in `src/controller/git-flow/origin-command.ts`
- Quote: "`OriginRefusal = \"auth\" | \"insecure\" | \"redirect\" | GitRefusal`" and "With a login, the first try is `runGit` with the values of `gitCredentialCall`"
- Problem: `gitCredentialCall` can return `failure` with `CredentialRefusal` (`not_readable`, `not_writable`, `store_refused`), but `runOriginCommand` returns only `OriginRefusal`, which does not include those reasons. The step says only that `insecure` ends the function before git starts.
- Options: (a) map each `CredentialRefusal` to `failure("git_refused", <its message>, <its externalText>)` (b) add `CredentialRefusal` to `OriginRefusal` in the Gives of the card (c) map each `CredentialRefusal` to `failure("auth", <its message>)`
- Proposal: b, because a broken login file is not a refusal of git and the caller must not fall back to the git configuration of the person as if the login had been refused.
- Evidence: `gitCredentialCall` in T04b returns `Outcome<Found<...>, "insecure" | CredentialRefusal>`; `OriginRefusal` has no `CredentialRefusal`.
- Status: open

## M3-S9 question 10 the redirect check leaves open a failed fetch or a missing Location

- Task: M3-S9-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05 step 2 and `runOriginCommand` in `src/controller/git-flow/origin-command.ts`
- Quote: "read the target one time with `fetch(<address>/info/refs?service=git-upload-pack, { redirect: \"manual\" })`, without a login. A target with the same scheme, host and port gives one more first try with that address."
- Problem: The step does not give the result when this `fetch` fails (no answer, timeout or a response that is not a redirect and has no `Location` header). It also does not say which result the first failed try gives when its stderr contains `returned error: 30` but the fetch shows no redirect.
- Options: (a) a failed fetch gives `unknown("connection_lost", <its message>)`; a response without `Location` gives `failure("redirect", <message of the first try>)` or `failure("git_refused", ...)` (b) a failed fetch gives `failure("redirect", "<host> did not say where it sends git. The login did not go there.")` and a response without `Location` gives the same (c) another exact result and text
- Proposal: a, because an unanswered redirect check is not known, and a response without a target cannot name a second host; the first try stays a failure.
- Evidence: no result or text for these branches appears in the step or in docs/specs/workspaces/git-flow.md section 4.6.
- Status: open

## M3-S9 question 11 the SSH auth message is not given in full

- Task: M3-S9-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05 step 5 and the test of GIT-16
- Quote: "give `failure(\"auth\", \"<git host> refused the login. Run: manamurl login <scheme>://<host and port>\")` (GIT-16). For an SSH address, the message has `Examine the SSH key for <host>.`"
- Problem: For an SSH address the step does not say whether the `Run: manamurl login ...` sentence stays in the message or is replaced, nor the complete message around `Examine the SSH key for <host>.`
- Options: (a) `<host> refused the login. Examine the SSH key for <host>.` (b) `<host> refused the login. Run: manamurl login <scheme>://<host and port>. Examine the SSH key for <host>.` (c) another exact sentence
- Proposal: a, because `manamurl login <address>` stores a token for an HTTP or HTTPS git host, not an SSH key.
- Evidence: the step gives the HTTP form in full but only a phrase for SSH; GIT-16 asks for the name of the git host and the command `manamurl login <address>`.
- Status: open

## M3-S9 question 12 Files omits the callers that the mirror signatures change

- Task: M3-S9-T05b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05b `Files` and step 4
- Quote: "change `src/controller/git-flow/mirror.ts`; change `src/controller/git-flow/refresh.ts`; change `src/controller/projects/project-service.ts`; change `src/controller/git-flow/push.ts`; change `src/controller/components/start-controller.ts`" and step 4 "Correct each other caller that the type check names."
- Problem: Changing `readOrigin`, `fetchOrigin` and `makeMirror` and adding a required `run` to `RefresherDeps` and `ProjectServiceDeps` changes files that the card Files does not permit: `src/controller/git-flow/check-branch.ts`, `src/controller/projects/change-source.ts`, `src/controller/store/recovery.ts`, `src/controller/git-flow/mirror.test.ts`, `src/controller/git-flow/refresh.test.ts`, `src/controller/git-flow/sync.test.ts`, `src/controller/git-flow/workspace-refs.test.ts`, `src/controller/lifecycle/create-workspace.test.ts`, `src/controller/lifecycle/settings-refusal.test.ts`, `src/controller/lifecycle/start-refusal.test.ts`, `src/controller/projects/change-source.test.ts`, `src/controller/projects/project-image.test.ts`, `src/controller/projects/project-service.test.ts`, `src/testing/lifecycle-bench.ts`, `src/testing/project-deps.ts`, `tests/e2e/refresh.test.ts`; and `recoverRecords` in `recovery.ts` only receives `LifecycleDeps`, which has no `runOrigin`.
- Options: (a) add those files to `Files`, add `run: OriginRunner` to the deps of recovery or to `LifecycleDeps` and pass it through `open-lifecycle.ts` (which also needs `Files`) (b) make the new `run` optional in `RefresherDeps` and `ProjectServiceDeps` with a default that calls `runGit`, so old tests compile without change (c) another set of files
- Proposal: a, because GIT-10 requires every operation with the origin, also a recovery, to use the stored login, and an optional default would let a production caller silently skip it.
- Evidence: `grep -rn 'makeMirror\|readOrigin\|fetchOrigin\|createRefresher\|createProjectService' src tests` lists all the callers and test files above; `src/controller/store/recovery.ts:162` calls `makeMirror(deps.clock, ...)`.
- Status: open

## M3-S9 question 13 readOrigin loses the signal parameter that its callers use

- Task: M3-S9-T05b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05b Gives and step 1
- Quote: "`readOrigin(run: OriginRunner, source: string): Promise<Outcome<{ branches: string[]; defaultBranch: Found<string> }, string>>`" and "In `readOrigin`, `fetchOrigin` and `makeMirror`, replace the parameter `clock` by `run`"
- Problem: The Gives of `readOrigin` drops the parameter `signal?: AbortSignal`, while the source declaration has it, `fetchOrigin` and `makeMirror` in the same Gives keep it, and `project-service.ts` passes `signal` to `readOrigin` in three places. Replacing only `clock` keeps `signal`.
- Options: (a) keep `signal?: AbortSignal` in `readOrigin` and make the Gives `readOrigin(run: OriginRunner, source: string, signal?: AbortSignal): Promise<Outcome<{ branches: string[]; defaultBranch: Found<string> }, string>>` (b) drop the signal parameter and remove the three arguments in `project-service.ts`
- Proposal: a, because the card text says to replace only `clock`, and the other two functions keep the signal.
- Evidence: source `src/controller/git-flow/mirror.ts:12-15` is `readOrigin(clock: Clock, source: string, signal?: AbortSignal)`; `project-service.ts:184,319,524` call `readOrigin(deps.clock, ..., signal)`.
- Status: open

## M3-S9 question 14 the public results of project service and refresher have no place for the new origin refusal reasons

- Task: M3-S9-T05b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05b Gives and steps 1 and 2
- Quote: "`readOrigin(run: OriginRunner, source: string): Promise<Outcome<{ branches: string[]; defaultBranch: Found<string> }, string>>`" and "Give it to the project service and to the refresher as `run` in their `deps`."
- Problem: `readOrigin`, `fetchOrigin` and `makeMirror` now return a failure with reason `string`, which can be `auth`, `insecure`, `redirect` or a `CredentialRefusal`, but `Refresher.refresh` returns only `GitRefusal | "not_found" | "not_saved"`, `ProjectService.add` and `setSource` return `AddRefusal`, and `ProjectService.set` returns `SetRefusal`, none of which contain those reasons. The card does not say which public reason and message they become.
- Options: (a) add the new reasons to `AddRefusal`, `SetRefusal`, `Refresher`, and `RefreshResult`, keeping the message and external text of the origin command (b) map `auth`, `insecure`, `redirect` and each `CredentialRefusal` to `git_refused` at the refresher and project service boundary, keeping the message (c) another exact mapping
- Proposal: b, because the existing callers of project service and refresher show a git refusal to the client, and the user-visible message still names the login or redirect problem; changing public unions would touch more cards than this card names.
- Evidence: source `refresh.ts:25-33` lists only `GitRefusal | "not_found" | "not_saved"`; `project-service.ts:15-47` lists `AddRefusal` and `SetRefusal` with `GitRefusal` only.
- Status: open

## M3-S9 question 15 T06 needs the process group end in host-command.ts, which Files omits

- Task: M3-S9-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T06 `Files` and step 3
- Quote: "At the limit, end the full process group of git, with `SIGTERM` and after 5 seconds with `SIGKILL`: the engine command of an `ext::` address is a child of git." and `Files: change src/controller/git-flow/run-git.ts; create src/controller/git-flow/progress.test.ts`
- Problem: `runGit` calls `runHostCommand` in `src/controller/transport/host-command.ts`, which spawns the child and kills only `process_` with `process_.kill(...)` and `KILL_DELAY_MS = 1500`. Ending the full process group and waiting 5 seconds are changes of that file, which the card `Files` does not name; the test also checks that the script process has no process.
- Options: (a) add `src/controller/transport/host-command.ts` and, if they need change, its tests to `Files`, and kill the process group there with 5 seconds or a `killDelayMs` passed from `runGit` (b) start git in its own process group from `runGit` without changing `host-command.ts` by another mechanism that the card names
- Proposal: a, because `runHostCommand` owns the `Bun.spawn` call and the current `process_.kill` cannot send a signal to the child of an `ext::` engine command.
- Evidence: `src/controller/transport/host-command.ts:246-253` spawns without a new process group; `stop()` at lines 360-368 calls `process_.kill("SIGTERM")` and `process_.kill("SIGKILL")` with `KILL_DELAY_MS = 1500`.
- Status: open

## M3-S9 question 16 verifyPush leaves open the result when originAddress fails

- Task: M3-S9-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T07 step 1 and `verifyPush` in `src/controller/git-flow/verify-operation.ts`
- Quote: "It calls `controller.runOrigin(address, { args: (a) => [\"ls-remote\", \"--\", a, \"refs/heads/<branch>\"] })` with the address of `originAddress`. ... Each result that is not a `success` gives `unknown(\"connection_lost\", <its message>)`."
- Problem: `originAddress` returns `Outcome<string, \"git_failed\">`, and can itself be a `failure` or an `unknown`. The step gives a result for a non-success result of `runOrigin` only, not for a non-success result of `originAddress`.
- Options: (a) a non-success `originAddress` gives `unknown(\"connection_lost\", <its message>)` (b) a `failure` gives `failure(\"git_failed\", <its message>)` and an `unknown` stays `unknown` (c) another exact result
- Proposal: a, because `verifyPush` has no failure reason in its result type, and a check that cannot find the origin address is a check without an answer.
- Evidence: `originAddress` in T02 step 1 returns `Promise<Outcome<string, \"git_failed\">>`; `verifyPush` in T07 Gives returns `Promise<Outcome<\"done\" | \"not_done\">>`.
- Status: open

## M3-S9 question 17 verifyFetch does not say which unknown it gives for a failed or absent readRef

- Task: M3-S9-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T07 step 2 and `verifyFetch` in `src/controller/git-flow/verify-operation.ts`
- Quote: "compares the commit with `readRef` of `refs/manamurl/<workspace identifier>/head` in the mirror. Equal commits are `done`, others `not_done`. A read that is not a `success` gives `unknown` with its cause."
- Problem: `readRef` returns `Outcome<Found<string>, GitRefusal>`, whose non-success results are `failure` with a reason (`git_refused` or `git_absent`) and `unknown` with an `UnknownCause`. `unknown()` accepts only an `UnknownCause`, so "with its cause" does not define a value for a `failure`, and it also does not say whether an absent head (`Found` with `found: false`) is `not_done` or an `unknown`.
- Options: (a) `found: false` is `not_done`; an `unknown` stays the same; a `failure` gives `unknown(\"connection_lost\", <its message>)` (b) `found: false` gives `unknown(\"bad_answer\", <message>)`; an `unknown` stays; a `failure` gives `unknown(\"connection_lost\", <its message>)` (c) another exact mapping
- Proposal: a, because an absent reference is a fact and means the mirror does not have the commit, while a failed read of the mirror gives no answer.
- Evidence: `readRef` in `src/controller/git-flow/workspace-refs.ts` returns `Outcome<Found<string>, GitRefusal>`; `unknown(cause, message)` in `src/shared/outcome.ts`.
- Status: open

## M3-S9 question 18 readRepositoryStatus gives no result for bad_object or unknown of fetchWorkspaceHead

- Task: M3-S9-T07b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T07b step 3 and `readRepositoryStatus` in `src/controller/git-flow/repository-status.ts`
- Quote: "Without `commit`, it calls `fetchWorkspaceHead`." and `readRepositoryStatus(...): Promise<Outcome<RepositoryStatus, "no_branch" | "git_failed">>`
- Problem: `fetchWorkspaceHead` returns failure reasons `no_branch`, `bad_object` and `git_failed`, and can return `unknown`. The result type of `readRepositoryStatus` has no `bad_object` reason and the step does not say what a failure or unknown of `fetchWorkspaceHead` becomes.
- Options: (a) `no_branch` stays `no_branch`, `bad_object` and `git_failed` become `failure("git_failed", <its message>, <its externalText>)`, and an `unknown` stays `unknown` (b) add `bad_object` to the failure type of `readRepositoryStatus` and keep every reason (c) every failure becomes `git_failed`
- Proposal: a, because the existing failure type has `no_branch` and `git_failed`, and an unknown cannot become a failure without an answer from git.
- Evidence: `fetchWorkspaceHead` in T01 has `Outcome<{ commit: string }, "no_branch" | "bad_object" | "git_failed">`; `readRepositoryStatus` in T07b Gives has `"no_branch" | "git_failed"`.
- Status: open

## M3-S9 question 19 a failed log or diff command leaves commits or files with no result value

- Task: M3-S9-T07b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T07b steps 3 and 4 and `RepositoryStatus` in `src/shared/api/repository.ts`
- Quote: "If the base or a command fails, `ahead` is `not_known`, and `causes` has the cause."
- Problem: `RepositoryStatus.commits` is `Commit[]` and `RepositoryStatus.files` is `ChangedFile[]` with no `not_known` value. The card does not say what these fields hold when the `log` or `diff` command fails, and `docs/build/conventions.md` section 5.1 says a failed read never becomes an empty list; the card also says `ahead` is `not_known` for such a failure, so returning a failure is not what the step says.
- Options: (a) add `"not_known"` to `commits` and `files` in `RepositoryStatus`, and set the failed field to `"not_known"` while `causes` gets the cause (b) return `failure("git_failed", ...)` for a failed log or diff command, and keep `ahead: "not_known"` only for a failed base or count (c) keep an empty list with the cause in `causes`
- Proposal: a, because this follows the value `not_known` that the same card adds for `ahead`, `dirty` and `dirtyFiles`, and it does not turn a failed read into a clean empty result.
- Evidence: `RepositoryStatus` in T02b Gives has arrays for `commits` and `files`; `docs/build/conventions.md` section 5.1 rule 2.
- Status: open

## M3-S9 question 20 requestPublication does not give id, at or decidedAt values for a request record

- Task: M3-S9-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T08 steps 4 and 5 and `PublicationRequestRecord` in `src/shared/records/messages.ts`
- Quote: "store the request with the commit of the mirror and the state `open`" and "store the request with the state `published`, the decision `approved` and `by` with the kind `automatic` and the name `publish setting`"
- Problem: The card does not say how the identifier of a new request is made, which time goes into `at`, whether an updated open request gets a new `at`, or which `decidedAt` the `published` request of the `allow` setting gets. `PublicationRequestRecord` has `at: number`, `decidedAt?: number`, and `id` of type `LongId`.
- Options: (a) `id` is `newLongId(controller.ids)`, `at` is `controller.clock.now()` on each request also for an open request that is updated, and `decidedAt` is that same time for a `published` record (b) another exact set of values
- Proposal: a, because `LongId` is the identifier type of the record, the clock gives the time, and GIT-54 publishes without a person at that moment.
- Evidence: `publicationRequestSchema` in `src/shared/records/messages.ts` has `id: LongId`, `at: Timestamp` and an optional `decidedAt`; `newLongId` is in `src/shared/records/identifiers.ts`.
- Status: open

## M3-S9 question 21 requestPublication does not say how it reads the subject of the commit

- Task: M3-S9-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T08 step 6
- Quote: "Without a title, use the subject of the commit."
- Problem: The step does not name a function or a git command that reads the subject of the commit from the mirror, nor what the title is if that read fails. The mirror path is known from `controllerFiles(controller.directories).mirror(project.id)`.
- Options: (a) `runGit(controller.clock, { directory: mirror, args: ["log", "-1", "--format=%s", commit] })`, use its trimmed standard output, and if it is not `success` or the text is empty use the empty title (b) another exact command and fallback
- Proposal: a, because `runGit` is the existing mirror reader and `log -1 --format=%s` gives exactly the subject; an empty title is valid in the record schema.
- Evidence: T07b step 3 uses the same format field `%s` for subjects; `PublicationRequestRecord.title` is `string` in `src/shared/records/messages.ts`.
- Status: open

## M3-S9 question 22 no card says where the repeated agent.publish operation is recorded

- Task: M3-S9-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T08b step 4, M3-S9-T08 steps 4 and 5, and `Files`
- Quote: "The same `op` two times gives the same answer and stores one request."
- Problem: `requestPublication` receives `operation`, but T08 steps 4 and 5 do not use it to record an operation or a result, and T08b step 2 only passes `op` to `requestPublication`; T08b Files does not name `src/controller/git-flow/publication-request.ts`, so the handler cannot add the record there either. `docs/specs/interfaces/link-messages.md` LNK-16 and LNK-17 require the receiver to record a change with its operation identifier before it starts and the result after it ends.
- Options: (a) T08 wraps the body of `requestPublication` in `runOperation` with `id` = `operation`, `method` = `"agent.publish"`, `object` = `workspaceId` and `paramsHash` = the SHA-256 of the JSON of `input` with sorted keys, and T08b adds `src/controller/git-flow/publication-request.ts` to its Files if any change remains (b) T08b `agentPublish` wraps the call in `runOperation` with those fields (c) another exact place and set of fields
- Proposal: a, because `requestPublication` already takes `operation` and owns the store write of the request, so one record covers the store write and the answer for both the `open` and `published` cases; no new file is needed if T08 does it.
- Evidence: T08 Gives `requestPublication(controller, workspaceId, input, operation)` and has no mention of `operation` in its steps; T08b step 2 says it returns the `Outcome` of `requestPublication`; T08b Files lists only catalog, agent-publish, start-controller and the test.
- Status: open

## M3-S9 question 23 The not_a_person failure of decideRequest has no message text

- Task: M3-S9-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T09 step 2
- Quote: "An actor whose `kind` is not `person` gives `failure(\"not_a_person\", ...)` as the first check (GIT-36)."
- Problem: The message of the `not_a_person` failure is not given, and the person or client sees it.
- Options: (a) `Only a person can decide about a publication.` (b) `Only a person can approve or refuse a publication request.`
- Proposal: a, because the same check covers approval and refusal and names the restriction of GIT-36.
- Evidence: `check --warnings` reports `[failure-text] step 2 gives a failure without the text of its message: not_a_person`; no message was found in docs/specs or earlier questions.
- Status: open

## M3-S9 question 24 decideRequest gives no operation identifier to publishCommit

- Task: M3-S9-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T09 step 5 and `publishCommit` in M3-S9-T02b
- Quote: "Then call `publishCommit` with the commit and the branch of the request (GIT-34), then store `published`."
- Problem: `publishCommit(controller, input, operation)` requires an operation identifier, but `decideRequest(controller, requestId, input, actor)` has no operation parameter and the step does not say which identifier it passes. The value also determines the identifier of the `runOperation` record in T02b step 1.
- Options: (a) pass the `requestId` (b) make a new operation identifier with `newOperationId(controller.ids, controller.clock)` for each approval (c) add an `operation` parameter to `decideRequest` in the Gives and pass the operation of `inbox.publish`
- Proposal: b, because two publications of two different requests must not share one `runOperation` identifier, and a repeated call of one approval returns `decided` before a push.
- Evidence: T09 `decideRequest` signature has no operation; T02b `publishCommit` has `operation: string` and derives `runOperation` id from `push:<operation>`; `newOperationId` is in `src/shared/records/identifiers.ts`.
- Status: open

## M3-S9 question 25 decideRequest and continuePublications leave open their results for failures and unknowns

- Task: M3-S9-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T09 steps 3, 4, 5 and 6
- Quote: "If the workspace does not answer, continue with the request: its commit is in the mirror." and "A `failure` of the push stores the state `open` again." and "In `continuePublications`, a request in the state `approved` becomes `published` if `verifyPush` gives `done`, and `open` again if it gives `not_done`."
- Problem: Several non-success results are not mapped: (1) a known `failure` or `unknown` of `fetchWorkspaceHead` in step 3, (2) a `failure` or `unknown` of `readRepositoryStatus` in `readRequestView` in steps 1 and 4, (3) the returned `Outcome` when `publishCommit` fails or gives `unknown` in step 5, and (4) the state and problem when `verifyPush` gives `unknown` for an `approved` request in `continuePublications` step 6.
- Options: (a) step 3: only an `unknown` of `fetchWorkspaceHead` continues with the request, and a `failure` returns that failure reason; readRequestView maps `no_branch` and `git_failed` to `git_failed`, an `unknown` stays, and `ahead: \"not_known\"` gives `unknown(\"no_answer\", <first cause>)`; a failed or unknown push is returned unchanged and a `failure` sets `open` while an `unknown` keeps `approved`; continuePublications keeps an `approved` request and raises no problem on an unknown check (b) another exact mapping for each of the four cases
- Proposal: a, because it keeps GIT-35's commit check and GIT-29's "not known" apart, and leaves the open `approved` request for the next controller start as required by the open-publication record.
- Evidence: `fetchWorkspaceHead` and `readRepositoryStatus` have failure and unknown results; `publishCommit` returns `Outcome<Published, PublishRefusal>` which includes `unknown`; `verifyPush` returns `Promise<Outcome<\"done\" | \"not_done\">>` which also includes `unknown`.
- Status: open

## M3-S9 question 26 OutsideSource has no value for the workspace that the Done when row names

- Task: M3-S9-T09b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T09b `Done when` and `src/shared/outside-text.ts`
- Quote: "The title and the body are marked as text from outside with the workspace as the source."
- Problem: `OutsideSource` is `"agent" | "repository" | "skill" | "web_page" | "service"`, so there is no `"workspace"` source for `outsideText` or for the `outside` map of `MethodDefinition`, and `src/shared/outside-text.ts` is not in this card's Files. Also `PublicationView` has `title: string` and `body: string`, while an `OutsideText` is a class value.
- Options: (a) use source `"agent"` for both fields: `outside: { title: "agent", body: "agent" }` on `inbox.publication`, and put `outsideText(title, "agent")` and `outsideText(body, "agent")` in the result with the workspace identifier as its context (b) add `"workspace"` to `OutsideSource` in `src/shared/outside-text.ts` and add that file to Files, and use that source (c) another exact marking
- Proposal: a, because the existing source list names an agent rather than a workspace and API-18 only checks the source value against the `outside` map; no new `OutsideSource` member is needed.
- Evidence: `src/shared/outside-text.ts:1` defines the five values; T09b Files does not include `outside-text.ts`; M3-S1-T04 says `outside` has paths of fields with their `OutsideSource`.
- Status: open

## M3-S9 question 27 runPublish gives no rule for the operation identifier op

- Task: M3-S9-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T10 step 1 and `runPublish` in `src/agentcmd/commands/publish.ts`
- Quote: "It writes one JSON line `{ \"method\": \"agent.publish\", \"params\": { \"title\", \"body\", \"op\" } }`"
- Problem: The step does not say how `op` is made from `io.ids`, which is the only source in the `runPublish` signature; `newOperationId` needs a `Clock` and `IdSource.randomId` gives letters outside hexadecimal, while the link parameter `op` must match `^[0-9a-f]{32}$`.
- Options: (a) use `newLongId(io.ids)` (32 hexadecimal digits from `randomBytes(16)`) (b) change `io` in the Gives to add `clock: Clock` and use `newOperationId(io.ids, clock)`
- Proposal: a, because the signature already gives `ids` and no clock, and `OperationId` in `src/shared/records/identifiers.ts` accepts 32 hexadecimal digits.
- Evidence: `runPublish` Gives has `ids: IdSource` only; `operationSchema` in `src/shared/link/catalog.ts` is `^[0-9a-f]{32}$`; `newLongId` and `newOperationId` in `src/shared/records/identifiers.ts`.
- Status: open

## M3-S9 question 28 runPublish has no Clock for its 600 second limit

- Task: M3-S9-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T10 step 3 and `runPublish` in `src/agentcmd/commands/publish.ts`
- Quote: "Without an answer in 600 seconds, or after an `unknown`, print `The result is not known. Run the command again.` on standard error and exit with 2."
- Problem: The `runPublish` `io` parameter has `socketPath`, `out`, `err` and `ids` but no `Clock`, so the 600 second limit has no time source; `docs/build/conventions.md` section 5.5 forbids a direct timer call outside the clock files and rule R7 checks it.
- Options: (a) add `clock: Clock` to `io` in the Gives and use `clock.after(600000, ...)` (b) use `systemClock` inside `runPublish` (c) another exact time source and constant name
- Proposal: a, because `main.ts` and unit tests can pass a `Clock` with the other `io` fields and the time limit can be tested without a real 600 seconds.
- Evidence: T10 Gives `runPublish(args: string[], io: { socketPath: string; out(text: string): void; err(text: string): void; ids: IdSource }): Promise<number>`; `docs/build/conventions.md` section 5.5.
- Status: open

## M3-S9 question 29 the answer line of guest.sock for agent.publish has no form

- Task: M3-S9-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T10 steps 1 and 5 and `src/supervisor/guest-socket.ts`
- Quote: "reads one line with an `Outcome`" and "In `supervisor.ts`, a line of `guest.sock` with the method `agent.publish` goes there"
- Problem: The guest socket of M3-S3-T06b answers other lines with JSON of the form `{"ok":true}` or `{"ok":false,"e":"not available"}`, while `answerAgentPublish` returns an `Outcome` and `runPublish` must read an `Outcome` from the line. The card does not give the JSON fields that encode success, failure and unknown on this line, so the supervisor, `runPublish` and the test socket of T10 can disagree.
- Options: (a) the supervisor writes `JSON.stringify(outcome)` (`{"kind":"success","value":...}`, `{"kind":"failure","reason":...,"message":...}`, `{"kind":"unknown","cause":...,"message":...}`) and `runPublish` parses that object with `kind` (b) the supervisor keeps the `{"ok":...}` form with extra fields for the `Outcome` and `runPublish` reads them (c) another exact form
- Proposal: a, because the step says the line is an `Outcome`, and it needs no lossy conversion of `success`, `failure` and `unknown`.
- Evidence: `src/supervisor/guest-socket.ts` has `NOT_AVAILABLE_LINE = '{"ok":false,"e":"not available"}\n'`; M3-S3-T06b answer returns strings; T10 step 1 says reads one line with an `Outcome`.
- Status: open

## M3-S9 question 30 branch_moved and confirmation-necessary give no message or detail place for the origin commit

- Task: M3-S9-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T11 steps 3 and 4 and the test of GIT-40
- Quote: "A porcelain line with `stale info` gives `branch_moved` with the new commit at the origin." and "`foreign_branch` and `branch_moved` give the code `confirmation-necessary`, with the commit at the origin in the detail."
- Problem: `pushCommit` returns `Outcome<{ note?: string }, PushRefusal | "branch_moved">`, which has no field for the commit of the branch at the origin, and step 3 gives no message or `externalText` for `branch_moved`. Step 4 says the commit is "in the detail" but `Handler.run` returns `Outcome<unknown, ErrorCode>` with no details field, and `ErrorBody` has only `externalText`. T12 step 5 needs the branch and the commit at the origin to print the confirmation question.
- Options: (a) step 3 gives `failure("branch_moved", "<branch> at the origin leads to <new commit>, which this workspace did not publish.", "<new commit>")`, and the `workspace.publish` handler puts that commit in `externalText` for both `foreign_branch` and `branch_moved`, which T12 reads from `ApiError.external` or the failure message (b) add a result field to `pushCommit` and a detail to the handler (c) another exact message and field
- Proposal: a, because it uses the existing failure message/external text of T11 step 2 for `foreign_branch`, needs no type change in `Gives`, and gives T12 both the branch from its argument and the commit from the error text.
- Evidence: T11 Gives `pushCommit` has no commit field; `ErrorBody` in `src/shared/errors/error-message.ts` has `external` and no `details`; T12 step 5 prints the branch and `<commit>` for `confirmation-necessary`.
- Status: open

## M3-S9 question 31 the test of an unknown target branch cannot hang with the present hang mode

- Task: M3-S9-T11
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T11 test `GIT-39: an unknown branch state is not absent` and M3-S9-T04 step 3 and `src/testing/git-server.ts`
- Quote: "With the mode `hang` of the git server and the idle limit of the clock, the result is `unknown`, and no `POST` arrived."
- Problem: `startGitServer` in M3-S9-T04 keeps the mode `hang` for a `POST` with `command=fetch` only (`src/testing/git-server.ts`, `if ((mode === "cut" || mode === "hang") && isFetch)`), and a `git ls-remote` first gets the advertisement with `GET` and then normally sends a `POST` with `command=ls-refs` in git protocol v2. Thus the mode `hang` neither hangs the `ls-remote` of `examineTarget` nor leaves "no POST" as the request sequence.
- Options: (a) `hang` also hangs the `GET /<name>/info/refs` answer or the `ls-refs` POST, and the test expects one request that does not finish, not "no POST" (b) the test uses the mode `stop-in-answer` or a server that sends the advertisement slowly (c) another exact mode and assertion
- Proposal: a, because GIT-39 needs a branch read that has no answer, and the existing server mode already means a transfer that hangs; the test should assert that no push `POST` with `git-receive-pack` arrived, not that no POST arrived.
- Evidence: `src/testing/git-server.ts` hangs in `mode === "hang" && isFetch`; `git ls-remote` in the git protocol sends `command=ls-refs`; T11 step 1 uses `ls-remote`, while the test says "no `POST` arrived".
- Status: open

## M3-S9 question 32 statusText leaves open its short commit, cause and source parameter

- Task: M3-S9-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T12 step 1 and `statusText` in `src/cli/commands/publish.ts`
- Quote: "`statusText(status: RepositoryStatus, branch: string, source: string): string`" and "one line `<short commit> <subject>` for each commit ... and `Commits: not known (<cause>)` for a number that is not known."
- Problem: The step does not give the length of `<short commit>`, which entry of `status.causes` is `<cause>` when it is empty or has several entries, or what the `source` parameter of `statusText` is used for; step 1 names only `branch` and `inlineOutside` (which takes one text). Binary files also have `ChangedFile.binary`, and the step gives no line for them.
- Options: (a) `<short commit>` is the first 7 digits of `Commit.id`; `<cause>` is `status.causes[0] ?? "the cause is not known"`; `source` is unused in the text (or passed to no helper); a binary file prints `<additions> <deletions> <path>` with its numbers; (b) first 8 digits and the joined causes; (c) another exact set
- Proposal: a, because existing CLI commit references use a 7-digit short commit and the first cause is the one that stopped the count; keeping `source` in the signature for T12b needs no change.
- Evidence: `statusText` Gives has `source: string`; step 1 does not use it; `inlineOutside(text: string): string` in M3-S2-T12; no earlier question gives a short commit length.
- Status: open

## M3-S9 question 33 the command printed for confirmation-necessary without a terminal is not given

- Task: M3-S9-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T12 step 5 and the test `CLI-29: force replaces only the shown commit`
- Quote: "Without a terminal and without `--force`, change nothing, print the command with `--force` and exit with 1."
- Problem: The step gives no exact text for the printed command or its stream (standard output or standard error), and does not say how the branch and commit at the origin are read from the `confirmation-necessary` error.
- Options: (a) print `Run: manamurl publish <workspace> --force` on standard error, and read the branch from the command argument or `status.branch` and the commit from the `confirmation-necessary` error text/detail; (b) another exact line and stream
- Proposal: a, because `manamurl publish <workspace> --force` is the command of T12 step 3 without optional arguments, and the next-step pattern of the CLI puts a `Run:` command on standard error.
- Evidence: T12 step 5 has no exact command text; T11 step 4 only says the code is `confirmation-necessary` with the commit in the detail; the CLI error `next` pattern appears in other cards.
- Status: open

## M3-S9 question 34 InboxDecision.print and the second line of inbox do not fit one text result

- Task: M3-S9-T12b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T12b steps 2 and 3 and `InboxDecision` in `src/cli/commands/inbox.ts`
- Quote: "For a publication, a second line has the last line of `statusText` (GIT-26)." and "`approve` for a publication prints `statusText`, the title and the body as a quote (`quoteOutside`)"
- Problem: `InboxDecision.print` returns one `text` for the entry, but `approve` needs `statusText` followed by a title and body quote, while `inbox` needs specifically the last line of `statusText` (the GIT-26 line) after the table. If `print` returns the full contents, the last line is the end of the body quote and not the GIT-26 line; if `print` returns only `statusText`, `approve` has no title and body from it. The step also does not give the `source` argument for `statusText` or `quoteOutside` (`PublicationView` has `workspaceId`, no workspace name).
- Options: (a) `print` returns the full display text in the order `statusText`, title, quoted body, and `inbox` keeps the last line of the `statusText` part (or calls `inbox.publication` itself to compute it); the source for both is the `workspaceId`; (b) `print` returns only the `statusText` part and `approve` calls `inbox.publication` again for the title and body quote; (c) another split and exact source value
- Proposal: a, because it keeps one call to `inbox.publication` per entry and no text depends on the workspace name, which `PublicationView` does not contain.
- Evidence: `InboxDecision.print` returns `{ text: string; commit?: string }`; `PublicationView` has `workspaceId`, `branch`, `title`, `body`, `status` and no name; step 2 says last line of `statusText`, step 3 says `statusText` then title then quote.
- Status: open

## M3-S9 question 35 approve and refuse give no success text and no exact inbox table values

- Task: M3-S9-T12b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T12b steps 2 and 3 and the test `CLI-29: approve publishes and refuse does not`
- Quote: "`inbox` prints a table with `ENTRY`, `KIND`, `WORKSPACE`, `TITLE` and `AGE`" and "`approve` for a publication ... sends `inbox.publish`"
- Problem: The step does not give the exact value of each table column (in particular whether `ENTRY` is the request id, whether `WORKSPACE` is the workspace name or its identifier, and the format of `AGE`), nor what `approve` and `refuse` print on success after `inbox.publish` returns `{ approved, at }`.
- Options: (a) `ENTRY` is `entry.id`, `WORKSPACE` is the workspace name from the state list, `AGE` is seconds or `0s`/`5m` text, and `approve` prints `The request is approved.` / `refuse` prints `The request is refused.`; (b) `ENTRY` is the first 10 characters of the id, `WORKSPACE` is `workspaceId`, `AGE` is milliseconds, and no success line; (c) another exact table and success text
- Proposal: a, because the person selects an entry by its identifier, names a workspace by its name, and needs a confirmation line after a change that has no other output in this card.
- Evidence: no column format or success line appears in T12b steps 2 to 5 or in the tests; `RequestEntry` has both `workspaceId` and `title`; `inbox.publish` returns only `{ approved, at }`.
- Status: open

## M3-S9 question 36 pullToDirectory gives no way to report a failed branch in the everything case

- Task: M3-S9-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T13 step 5 and `Pulled` in `src/shared/api/repository.ts`
- Quote: "A name whose parent is a branch of the directory gives `git_failed` for this name, and the others continue."
- Problem: `pullToDirectory` returns one `Outcome<Pulled, PullRefusal>`, and `Pulled` has only `branches: { name; head }[]`, `leftOut` and `dirtyFiles`. There is no per-branch failure field or list of failed names, so a `git_failed` "for this name" cannot be returned while the other branches continue, and it is not stated whether the whole result is a failure or a success that leaves the name out.
- Options: (a) add a field `failed: { name: string; cause: string }[]` to `Pulled` and continue with the other branches, or fail the whole result only if no branch was copied (b) fail the whole call with `failure("git_failed", ...)` naming the branch and do not continue (c) another exact result field and rule
- Proposal: a, because the step says "the others continue" and a caller like `manamurl pull --all` must show which branch did not come; changing `Pulled` is an addition to the specification.
- Evidence: T13 Gives `type Pulled = { branches: { name: string; head: string }[]; leftOut: boolean | "not_known"; dirtyFiles: number | "not_known" }`; step 5 names `git_failed` per name.
- Status: open

## M3-S9 question 37 the demonstration does not name how it starts or prompts the scripted agent or changes the setting

- Task: M3-S9-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T14 steps 2 to 6 and `Uses`
- Quote: "Step 1: `manamurl new \"$ echo hi > hi.txt && git add hi.txt && git commit -m hi && manamurl publish --title hi\"`" and "Step 3: a second prompt makes a commit and asks again, then a third one makes one more commit." and "Step 4: set `deny` and print the error in the terminal of the agent. Set `allow` and print the commit at the origin."
- Problem: `waitForText` in `Uses` needs a `ScriptedWorkspace`, but `startScriptedWorkspace` and `E2eTarget` are not in `Uses` and the steps do not say how the script gets it. The steps also do not say how it sends the second, third and `hostilePrompt` prompts to the agent terminal (no command or helper is named) or how it changes the project setting to `deny` and `allow` (`manamurl project set` or `controller.projects.set` and its project identifier). Step 6 also does not say how `publish` follows `hostilePrompt`.
- Options: (a) add `startScriptedWorkspace` and `E2eTarget` to `Uses`, use it on the running controller home, send each later prompt with `workspace.type`, change the setting with `controller.projects.set` (`ProjectService` in `Uses`) and append `$ manamurl publish --title hostile` to the hostile prompt; (b) use only `runCli` commands and name the exact commands for the later prompts and the setting changes; (c) another exact set of helpers and calls
- Proposal: a, because the script already has `waitForText` in `Uses` and that helper belongs to `ScriptedWorkspace`; `manamurl project set` needs a project identifier that the script has from the project it added.
- Evidence: T14 `Uses` has `waitForText` but not `startScriptedWorkspace`, `E2eTarget`, `workspace.type` (in the `M3-S3-T03` Gives), `ProjectService.set`, or any prompt-sending command; steps 3, 4 and 6 name no such call.
- Status: open

## M3-S9 question 38 the demonstration has no named way to remove the engine objects it leaves

- Task: M3-S9-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T14 step 7 and `Done when`
- Quote: "At the end, also after a failure, remove all objects of the demonstration" and "The script leaves no container, volume or network of its controller."
- Problem: The card does not name how the script lists and removes the containers, volumes and networks of its workspaces, nor the helper that gives their names. `Uses` does not include `workspaceNames`, `repositoryVolumeName`, `readEngine`, `changeEngine`, `controllerFiles`, `workspaceKind`, `projectKind` or an engine access; the existing demonstrations use these helpers for exactly this cleanup.
- Options: (a) add those helpers to `Uses` and remove each workspace's main/gate/engine container, its network, its code/home/engine/owner volumes and the project's repository volume as the M2-S11 demonstration does; (b) call `controller.stop()` and `manamurl rm --force` for each workspace; (c) another exact cleanup
- Proposal: a, because `controller.stop()` does not remove the objects of a workspace and `manamurl rm --force` waits for a confirmation request, while the existing `scripts/dev/demo-m2-s11.ts` removes them directly through the engine.
- Evidence: `scripts/dev/demo-m2-s11.ts` imports `workspaceNames`, `repositoryVolumeName`, `readEngine`, `changeEngine` and removes those objects in `cleanUp`; T14 `Uses` names none of them and has no `EngineAccess` entry.
- Status: open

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
