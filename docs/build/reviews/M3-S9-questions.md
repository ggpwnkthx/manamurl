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
