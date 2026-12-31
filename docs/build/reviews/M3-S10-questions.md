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
