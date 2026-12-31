---
description: Do one named task card of the build plan in a session that an orchestrator started, then stop
argument-hint: "<task-id>"
---
Do exactly one task of the build plan: `$1`. An orchestrator started this session on a branch of its own. Other sessions do other cards of the same sprint at the same time.

1. Run `git status --short`. If it lists changes that are not yours, stop and report them.
2. Read `AGENTS.md` at the root (`docs/build/AGENTS.md` if the root has none yet), with its section "When an orchestrator gave you the task".
3. Do the working loop of AGENTS.md for `$1`, from step 1 to step 11. Do not run `plan.py next`.

Rules for this session:

- The card is the complete order. Do not do more than the card. Change only the files of its line `Files` and those that AGENTS.md permits.
- Run `python3 docs/build/tools/plan.py verify $1` after the card is shown. For each name of the line `Uses`, the file in the source is the reference.
- Write the tests of the card first, with the names that the card gives.
- Run `python3 docs/build/tools/plan.py answers $1` after `verify`. Where an answer and the text of the card differ, the answer wins, also for the permission to change or to import more files. A text that only names your card as an example changes nothing.
- If something is unclear or two texts disagree, do not guess, and do not write `questions.md`. Commit what you have with the message `$1: work in progress`, do not run `plan.py done`, and end with the lines of a question entry: Kind, Where, Quote, Problem, Options, Proposal, Evidence.
- If your card adds or changes a necessary field of a type and a test file of an earlier card then fails the type check, you can change that test file also when the line `Files` does not name it, but only to give the new fields with values that keep the meaning of the test. Change no assertion and no test name. Name each such file in your last message (Q-44).
- A card with an end-to-end test that builds images cannot pass that test in your workspace (the remote engine refuses a build from standard input: `Error text not known`). Then get `bun run check` to exit with 0, commit with the message `$1: work in progress`, do not run `plan.py done`, and say so. The orchestrator runs the end-to-end test on a machine with a local Podman.
- In an end-to-end test, `change.remove` of `makeTestWorkspace` removes an option that has a value only if the text has the two words, for example `remove: ["--user 59000:59000"]`. The word of the option alone leaves its value in the arguments, and the creation fails (Q-53).
- A function that changes an object on the engine which it did not make itself in the same call (stop, start, rm, rename, network connect, network disconnect) first reads the label `manamurl.workspace` of each such object. If a label is not exactly the identifier of the workspace, also when it is absent, the function gives the `name_in_use` failure of the card and sends no command at all. The check comes before the first command, not only before a removal.
- A test that starts an engine program or a helper program itself (`Bun.spawn`, not through `target.engine`) gives it the real environment: `env: { ...process.env, ...realEnvironment }`, with `realEnvironment` from `src/testing/isolation.ts`. Inside `bun test`, `process.env` has a trap in the place of the engine. A helper program that such a test starts does not import `src/testing/isolation.ts`. When the process ends early, the test puts its standard error into its error.
- For the controller, each text that comes through the link from the supervisor is text from outside (conventions section 5): the supervisor runs in the container beside the agent. Before such a text goes into a message for a person, a log line or a record, clean it as `LinkSession.handleRequest` cleans a method name: `stripControlCharacters(outsideText(text, "service"))` and a cut at a fixed length.
- If the task is complete, end with three lines: the task identifier, the last line of the last Acceptance command, and the commit hash.

Stop after this one task. Do not start a different one.
