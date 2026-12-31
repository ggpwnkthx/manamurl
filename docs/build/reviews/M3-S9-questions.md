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
