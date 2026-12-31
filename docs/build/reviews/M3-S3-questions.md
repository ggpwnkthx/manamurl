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

## M3-S3 question 3 AgentCommands gains a required field files, but Files omits the files that construct it

- Task: M3-S3-T02c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c Files, Gives and step 1
- Quote: "type AgentCommands = { first(taskPrompt: string): string[]; resume(): string[]; promptRoute: \"argument\" | \"terminal\"; env: Record<string, string>; files: Record<string, string>; statusInterface?: string }" and "The tests of M2-S7 give empty files."
- Problem: `files` is required, but `Files` names only `agent-start.ts`, `agent-start.test.ts` and `lost-answer.ts`, while AgentCommands literals also exist in `src/controller/components/start-controller.ts`, the M2 lifecycle tests, `src/testing/lifecycle-bench.ts`, `src/testing/e2e-lifecycle.ts`, the M2 demo scripts and several `tests/e2e` files. `bun run check` fails with missing `files` in files that the card does not permit changing.
- Options: (a) add those files to `Files` and give them `files: {}` (or `makeAgentCommands(...).files` in T04's files); (b) make `files` optional in `AgentCommands`
- Proposal: a, because the Gives signature requires `files` and `openAgentTerminal` in T02d must read it; the listed files are callers of the type.
- Evidence: `grep -rn "AgentCommands = {" src scripts tests` lists `after-takeover.test.ts`, `lost-answer.test.ts`, `interrupted-start.test.ts`, `reconcile.test.ts`, `restart.test.ts`, `nested-engine/start-engine.test.ts`, `testing/e2e-lifecycle.ts`, `testing/lifecycle-bench.ts`, `scripts/demo/m2.ts`, `scripts/dev/demo-controller.ts`, `scripts/dev/demo-m2-s7.ts`..`s11.ts`, `tests/e2e/nested-start.test.ts`, `tests/e2e/ownership.test.ts`, `tests/e2e/reconcile.test.ts`, `tests/e2e/start-image.test.ts`, `tests/e2e/start.test.ts`, `tests/e2e/stop.test.ts`; `start-controller.ts` line 449 has an inline literal.
- Status: open

## M3-S3 question 4 Step 6 changes lookups of terminal agent in files outside Files

- Task: M3-S3-T02c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c Files and step 6
- Quote: "Use it at each place in `src/controller/lifecycle/` that looks for the terminal `agent`."
- Problem: The places are `src/controller/lifecycle/read-before-start.ts` (`AGENT_TERMINAL`), `reconcile.ts` and `after-takeover.ts`, and the tests that assert terminal `agent` (`lost-answer.test.ts`, `interrupted-start.test.ts`, `reconcile.test.ts`, `restart.test.ts`, `after-takeover.test.ts`, `read-before-start.test.ts`, and the e2e lifecycle tests) are not in `Files`. With only the listed files changed, the new identifier is not recognized and several tests in `bun run check` fail.
- Options: (a) add these source and test files to `Files`; (b) narrow step 6 to `agent-start.ts` only (which would not make `readMain` recognize new identifiers)
- Proposal: a, because HRN-5 and the existing `readMain`/`reconcile` checks must recognize every `agent-...` terminal, and the tests must follow the new identifier.
- Evidence: `grep -rn "AGENT_TERMINAL\|\"agent\"" src/controller/lifecycle` lists `read-before-start.ts:127`, `reconcile.ts:60`, `after-takeover.ts:19`, and tests comparing `call.params.terminal === "agent"`.
- Status: open

## M3-S3 question 5 The new agent terminal identifier is not used to read its state or close it

- Task: M3-S3-T02c
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c steps 5 and 6; `readTerminalState` and `closeAgentTerminal` in `src/controller/lifecycle/agent-start.ts`
- Quote: "In `openAgentTerminal`, use a new terminal identifier `agent-<10 digits of the operation identifier>` in place of `agent` for each new agent run." and "Use it at each place in `src/controller/lifecycle/` that looks for the terminal `agent`."
- Problem: After `openAgentTerminal` opens `agent-<10 hex digits>`, `readTerminalState` and `closeAgentTerminal` still send `term.state` and `term.close` for `AGENT_TERMINAL` (`"agent"`). The card does not say how the resume/retry path learns the opened terminal identifier, so it waits on a terminal that does not exist.
- Options: (a) derive the identifier from the stored `lifecycle.agentOp` (`agent-` plus its first 10 digits) in those requests, as T09 step 7 does in `examine`; (b) change `openAgentTerminal` to return the terminal identifier and pass it to the wait and close calls now
- Proposal: a, because T02c leaves the `openAgentTerminal` return type as `Outcome<true>` and the operation identifier is already stored in `lifecycle.agentOp` by `setAgentStartMark`.
- Evidence: `src/controller/lifecycle/agent-start.ts` lines 204 and 313 pass `AGENT_TERMINAL` to `term.state` and `term.close`.
- Status: open

## M3-S3 question 6 writeAgentFiles has no source for the operation identifier of each fs.write

- Task: M3-S3-T02d
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02d Gives and step 2; `requestChange` in `src/controller/transport/workspace-link.ts`
- Quote: "`writeAgentFiles` in `src/controller/lifecycle/agent-start.ts`: `writeAgentFiles(link: WorkspaceLink, files: Record<string, string>): Promise<Outcome<true>>`" and "For each entry of `files`, send `fs.write` with `requestChange`, the contents in Base64 and `saveVersion: \"absent\"`."
- Problem: `requestChange(link, method, params, op)` requires a 32-hex operation identifier (`operationSchema` of `catalog.ts`), and the `op` is recorded by the supervisor to answer a repeat without a second effect. `writeAgentFiles` receives neither an `IdSource`, a `Clock`, nor an operation identifier, so it cannot make a valid operation identifier per file without a guess or a global clock/IdSource.
- Options: (a) give `writeAgentFiles` a parameter that makes operation identifiers (for example `nextOperation: () => string`, or `ids: IdSource; clock: Clock`), or pass the identifiers from `openAgentTerminal`; (b) use a deterministic 32-hex value derived from the path and contents; (c) use `systemClock`/`systemIdSource` inside `writeAgentFiles`
- Proposal: a, because conventions section 5.5 requires a caller to pass the clock and identifier source, and a deterministic value makes different contents on the same path look like a changed request of the same operation.
- Evidence: `src/shared/link/catalog.ts` line 81: `const operationSchema = z.string().regex(/^[0-9a-f]{32}$/);`; `requestChange` line 620 takes `op: string`.
- Status: open
