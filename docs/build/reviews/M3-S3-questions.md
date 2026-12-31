# M3-S3 preparation questions

## M3-S3 question 1 The refused entry of a missing element or unreadable file has no cause or element

- Task: M3-S3-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T01 steps 5 and 6; `HarnessSet.refused` in `src/controller/harnesses/definitions.ts`
- Quote: "Each entry of `refused` of the file, with its `item` as `id`, and an item with a `missingElement` after the merge, goes into `refused` with its element. A `failure` of `readHarnessFile` gives one entry in `refused` with the identifier `harnesses.json`, and all built-in definitions stay."
- Problem: `refused` is `{ id: string; element: string; cause: string }[]`, but step 5 gives no `element` or `cause` for a `readHarnessFile` failure, and no `cause` for an item refused by `missingElement`. HRN-12 requires each client to show the identifier, element and cause, so these fields are user-visible.
- Options: (a) for a missing element use `cause` `The harness <id> has no element <element>.` (the text of step 6) and for a file failure use `element: ""` and the failure message as `cause`; (b) another exact pair of values for each case
- Proposal: a, because step 6 already gives that sentence for the same missing element, and the message of `readHarnessFile` is the only cause the file gives.
- Evidence: `plan.py check docs/build/m3-agent/sprint-03.md` gives 0 errors; no test in this sprint asserts these fields.
- Status: open

## M3-S3 question 2 seed() has no mirror for project-service knownValues

- Task: M3-S3-T01b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T01b test `PRJ-9: a project can select a harness of the set`; M3-S1-T08b step 6 in docs/build/m3-agent/sprint-01.md
- Quote: "On `startTestController` after `seed()`, `set` of the project service with `{ harness: "shell" }` gives `success`" (M3-S3-T01b) and "`seed` writes in one transaction a project `demo` and a workspace `red` ... Each other mandatory field of the two records has a fixed value that its schema accepts." (M3-S1-T08b step 6)
- Problem: `ProjectService.set` calls `knownValues`, which calls `listBranches` on the project's mirror; M3-S1-T08b step 6 creates store records only and no mirror, so `set` returns the git refusal before it checks the harness.
- Options: (a) the test creates the project mirror branch before `set` (with `makeGitRepository` or a bare repository at `controllerFiles(...).mirror(projectId)`), or M3-S1-T08b's seed makes the mirror; (b) `knownValues` treats an absent mirror as empty branches for this check
- Proposal: a, because `knownValues` must report a failed git read and not hide it, and the mirror is test setup rather than product behavior.
- Evidence: `src/controller/projects/project-service.ts` lines 123-138 call `listBranches` before returning `success`; no mirror is mentioned in M3-S1-T08b step 6.
- Status: open
