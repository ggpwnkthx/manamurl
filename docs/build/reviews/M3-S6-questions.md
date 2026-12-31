# M3-S6 preparation questions

## M3-S6 question 1 The message text of no_integrity in the registry query is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 3
- Quote: "If `versions[<v>].dist.integrity` is absent or does not match `^sha512-[A-Za-z0-9+/]+={0,2}$`, give `failure("no_integrity", ...)` (TST-64)."
- Problem: The card gives the reason `no_integrity` but no message text. TST-64 and `docs/specs/agents/harnesses.md` decide only that such a version must not be used, and no source file has this function yet.
- Options: (a) `failure("no_integrity", "The package registry gave no integrity value for <package name> <version>.")` (b) `failure("no_integrity", "The package registry gave no integrity value.")`
- Proposal: a, because the message names the package and version that the registry refused, as the bad_version message names the fault.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 3 gives a failure without the text of its message: no_integrity
- Status: open

## M3-S6 question 2 The message text of refused for a 4xx status is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 4
- Quote: "A status of 400 to 499 gives `failure("refused", ...)`."
- Problem: The card gives the reason `refused` but no message text for an answer of the registry with a 4xx status. No requirement or source file decides the text.
- Options: (a) `failure("refused", "The package registry refused the request for <package name>.")` (b) `failure("refused", "The package registry answered with status <status>.")`
- Proposal: a, because it names the operation and the package, and the status is not needed to tell a person what failed.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 4 gives a failure without the text of its message: refused
- Status: open

## M3-S6 question 3 The message text of refused for an absent exact version is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 5
- Quote: "A version that `versions` does not have gives `failure("refused", ...)`."
- Problem: The card gives the reason `refused` but no message text when an exact requested version is absent from the registry answer. No requirement or source file decides the text.
- Options: (a) `failure("refused", "The package registry has no version <version> of <package name>.")` (b) `failure("refused", "The package registry gave no such version.")`
- Proposal: a, because the message names the package and the exact version that the registry does not have.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 5 gives a failure without the text of its message: refused
- Status: open

## M3-S6 question 4 The unknown message texts of the registry query are not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 4
- Quote: "No answer at the limit gives `unknown("timeout", ...)`. A closed connection gives `unknown("connection_lost", ...)`. A status of 500 or more, or a body that the schema refuses, gives `unknown("bad_answer", ...)`."
- Problem: The card gives the three unknown causes but no message text for any of them. `CAUSE_TEXT` of `src/shared/outcome.ts` exists, but no requirement or source file says that this function uses it.
- Options: (a) `unknown("timeout", "The package registry did not answer.")`, `unknown("connection_lost", "The package registry closed the connection.")` and `unknown("bad_answer", "The package registry gave an answer that is not readable.")` (b) `CAUSE_TEXT.timeout`, `CAUSE_TEXT.connection_lost` and `CAUSE_TEXT.bad_answer` of `src/shared/outcome.ts`
- Proposal: a, because each text names the package registry as the service that did not answer, unlike the generic labels of `CAUSE_TEXT`.
- Evidence: none
- Status: open

## M3-S6 question 5 The Files line of T04 omits existing tests that the new records break

- Task: M3-S6-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T04 line Files and steps 1 and 2
- Quote: "Change the test records of the earlier tests to the new form." / "Add the record kind `harnessAnswerKind` with the name "harnessAnswer" and the key `[harness]`, and put it into `ALL_RECORD_KINDS`."
- Problem: The new strict schema and the extra record kind break two existing tests that the line Files does not name: `src/controller/data-model/host-records.test.ts` puts a `HarnessVersionRecord` with the old `tests` map, optional `publishedAt` and `integrity`, and `registryAnswerAt`, and `src/controller/data-model/text-records.test.ts` compares the exact list of `ALL_RECORD_KINDS` names without `harnessAnswer`.
- Options: (a) add `src/controller/data-model/host-records.test.ts` and `src/controller/data-model/text-records.test.ts` to Files, update the harness version record to the new form and add `"harnessAnswer"` after `"harnessVersion"` in the expected list (b) do not add the kind or change the record shape
- Proposal: a, because the card itself changes both the schema and the kind list, and the two existing tests must keep passing under `bun run check`.
- Evidence: `src/controller/data-model/host-records.test.ts` lines 56-65 and 97-99; `src/controller/data-model/text-records.test.ts` lines 140-145; `src/shared/records/all-kinds.ts` has `harnessVersionKind` at index 4.
- Status: open

## M3-S6 question 6 The message text of integrity_changed in the package lock is not given

- Task: M3-S6-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05 step 4
- Quote: "If `packages["node_modules/<package name>"].integrity` differs from the recorded value, or an entry other than `""` has no `integrity`, give `failure("integrity_changed", ...)` with the name of the package."
- Problem: The card gives the reason `integrity_changed` and says the message names the package, but gives no exact message text. No requirement or source file decides the text for the lock file check.
- Options: (a) `failure("integrity_changed", "The lock file has a different integrity value for <package name>.")` for a different value and `failure("integrity_changed", "The lock file has no integrity value for <package name>.")` for a missing value (b) one text for both cases, `failure("integrity_changed", "The lock file does not agree with the recorded integrity value of <package name>.")`
- Proposal: b, because both faults have one cause and the card names one failure reason with the name of the package; one text keeps the result mapping simple.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T05 step 4 gives a failure without the text of its message: integrity_changed
- Status: open

## M3-S6 question 7 The message text of resolve_failed is not given

- Task: M3-S6-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05 step 5
- Quote: "A `failure` of `changeEngine` and an `unknown` with cause `error_text_not_known` give `failure("resolve_failed", ...)` with the last 2000 characters of the error output in `externalText`."
- Problem: The card gives the reason `resolve_failed` and its external text, but no message text. Neither the requirement TST-48 nor a source file decides the message.
- Options: (a) `failure("resolve_failed", "The package lock of <package name> <version> could not be resolved.")` (b) `failure("resolve_failed", "The package lock could not be resolved.")`
- Proposal: a, because it names the package and the exact version whose lock file the container could not make.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T05 step 5 gives a failure without the text of its message: resolve_failed
- Status: open

## M3-S6 question 8 The message text of bad_answer for a lock file that is not readable is not given

- Task: M3-S6-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05 step 5
- Quote: "An output that is no lock file gives `unknown("bad_answer", ...)`."
- Problem: The card gives the unknown cause `bad_answer` but no message text for output that is not a lock file. No requirement or source file decides this message.
- Options: (a) `unknown("bad_answer", "The package lock file is not readable.")` (b) `unknown("bad_answer", "The output of the lock file container is not a package lock.")`
- Proposal: a, because `bad_answer` is the cause when the remote answer is not readable, and the text names the object that was not readable.
- Evidence: none
- Status: open

## M3-S6 question 9 The paramsHash of the harness test operation is not given

- Task: M3-S6-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T06 step 2
- Quote: "Else it runs inside `runOperation` with a new identifier for each run, the method `harness.test` and the object `<harness identifier>@<version>`."
- Problem: `runOperation` needs a `paramsHash` text, but the card gives only the identifier, method and object and does not say which value the hash hashes. No requirement or source file decides it for this call.
- Options: (a) the SHA-256 hex of the JSON text `{"harness":<identifier>,"version":<version>}` (b) the constant text `harness.test` because the object already has the harness and version
- Proposal: a, because `runOperation` uses the hash to refuse an identifier that belongs to different parameters, and the card names the harness and version as the parameters of this operation.
- Evidence: `src/controller/store/run-operation.ts` requires `paramsHash`; other callers hash their JSON parameters, for example `src/controller/network-access/resume-replacement.ts`.
- Status: open

## M3-S6 question 10 The non-success results of engineOf and images in testVersion are not given

- Task: M3-S6-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T06 steps 2, 3 and 5
- Quote: "It calls `images` for the version, and for the current version if there is one (`currentImage`). A `failure` of the first is the result `fail` of the test `installation`, with its message as the cause."
- Problem: The card gives no result for a `failure` or `unknown` of `engineOf`, for an `unknown` of `images` for the new version, or for a `failure` or `unknown` of `images` for the current version. It also does not say when `testVersion` gives the reason `absent` that its signature names.
- Options: (a) a non-success of `engineOf` gives `failure("no_host", <its message>)`; an `unknown` of `images` for the new version gives `unknown` with its cause and message after setting `waiting`; a non-success of `images` for the current version leaves `currentImage` absent; a missing version record gives `failure("absent", <the read result>)` (b) another mapping
- Proposal: a, because it keeps the current version on an unknown, omits a current image that cannot be made, and uses the `absent` reason that the signature declares.
- Evidence: `HarnessTestDeps.engineOf` and `images` return `Outcome`; `testVersion` declares `Outcome<HarnessTestResult[], "no_host" | "test_failed" | "absent">`.
- Status: open

## M3-S6 question 11 The cause text of a not_known result is not given

- Task: M3-S6-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T06 step 4
- Quote: "`passed` is `ok`, `not_applicable` stays, `failure` is `fail` with the message as the cause, `unknown` is `not_known`."
- Problem: `HarnessTestResult.cause` is a text, but the card gives no text for an `unknown` result from a step. It could be the unknown cause or its message.
- Options: (a) the message of the unknown result, as for a failure (b) the cause word of the unknown result, for example `timeout`
- Proposal: b, because the cause word is the fixed reason that a person and the harness view compare, and the message stays on the unknown result that `testVersion` returns.
- Evidence: `HarnessTestResult` in M3-S6-T04 has `cause: string`; the test `HRN-22: a test without a result keeps the current version` checks only `not_known`.
- Status: open

## M3-S6 question 12 The message text of test_failed in testVersion is not given

- Task: M3-S6-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T06 step 5
- Quote: "A `fail` sets the state `failed` and gives `failure("test_failed", ...)`."
- Problem: The card gives the reason `test_failed` but no message text. No requirement or source file decides the text of this result.
- Options: (a) `failure("test_failed", "The harness test <test> failed: <cause>")`, the message that M3-S6-T10 uses for a failed run (b) `failure("test_failed", "A harness test failed.")`
- Proposal: a, because it names the test and its cause, and M3-S6-T10 uses the same form for the approval path.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T06 step 5 gives a failure without the text of its message: test_failed
- Status: open

## M3-S6 question 13 The message text of not_seen in waitForState is not given

- Task: M3-S6-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 7
- Quote: "It gives the first status with one of the states, or `failure("not_seen", ...)` with the last state at the limit of the `Clock`."
- Problem: The card gives the reason `not_seen` and says the message has the last state, but gives no exact message text. No requirement or source file decides the text.
- Options: (a) `failure("not_seen", "The harness did not show <state> in <limitMs> ms; the last state is <last>.")` (b) `failure("not_seen", "The state <state> was not seen in <limitMs> ms.")`
- Proposal: a, because it names the expected state, the time limit and the state that was last seen.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T07 step 7 gives a failure without the text of its message: not_seen
- Status: open

## M3-S6 question 14 The ownership record for the --room option is not specified

- Task: M3-S6-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 1
- Quote: "With it, `OwnerGate` gets a function that returns an ownership record with this controller, and reads no file: a test container has no ownership volume."
- Problem: `OwnershipRecord` in `src/shared/ownership.ts` also requires `controllerName`, `revision` (at least 1) and `changedAt`. The card gives none of these values for the record that `--room` returns.
- Options: (a) `controllerName: ""`, `revision: 1`, `changedAt: 0` (b) `controllerName` from the option or a fixed text, `revision: 1`, `changedAt` from `systemClock.now()`
- Proposal: a, because only `controllerId` is compared by `OwnerGate.check`, and fixed values keep the record small and deterministic.
- Evidence: `src/shared/ownership.ts` has `version: 1`, `controllerId`, `controllerName`, `revision`, `changedAt`; `src/supervisor/owner-gate.ts` only checks `controllerId` in `check`.
- Status: open

## M3-S6 question 15 openHarness term.open and term.close lack columns, rows and operation identifiers

- Task: M3-S6-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 6
- Quote: "`openHarness` sends `term.open` with `requestChange`: the terminal `agent`, the directory `/workspace`, `argv` and `env` of `buildStartCommand` with `args` after `bin` and `test.env`, `statusInterface` of the definition, and `statusTested: true`. `closeHarness` sends `term.close` and waits for the state `exited`."
- Problem: `term.open` needs `cols` and `rows` in its parameter schema, and `requestChange` needs an operation identifier for `term.open` and for `term.close`; the card gives none of these. No source file decides the room terminal size or how the two operation identifiers are made.
- Options: (a) `cols: 80`, `rows: 24` as in `src/controller/lifecycle/agent-start.ts`, and one `newOperationId(context.ids, context.clock)` for each request (b) another size and identifier rule
- Proposal: a, because the existing agent terminal uses 80 by 24, and the context already carries `ids` and `clock` for operation identifiers.
- Evidence: `termOpenParamsSchema` in `src/shared/link/schemas.ts` requires `cols` and `rows`; `requestChange` in `src/controller/transport/workspace-link.ts` takes `op`; `src/controller/lifecycle/agent-start.ts` sends `cols: 80, rows: 24`.
- Status: open

## M3-S6 question 16 removeTestContainers has no given engine command or output form

- Task: M3-S6-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 8 and the test `HRN-21: no test container stays`
- Quote: "`removeTestContainers` does this for each container with the label `manamurl.role=room` whose command has `--room` with the given controller, and gives their number."
- Problem: `HostEngine` has no list method, and the card does not give the engine commands, their arguments or the shape of their output with which `removeTestContainers` finds the containers and reads their command. It also does not say what result follows when the engine or a removal fails.
- Options: (a) use `ps -a --no-trunc --filter label=manamurl.role=room --format {{.ID}}`, inspect each container to read its command and labels, and remove matching containers with `change(["rm", "--force", name])`; a failed list gives `unknown`, a failed removal is counted? (b) add a helper that lists containers from `HostEngine` or use `listContainers` with an `EngineAccess`
- Proposal: b, because `listContainers` already exists and reads labels and container data, while `removeTestContainers` takes only `HostEngine`; the card needs one decided way to list and inspect.
- Evidence: `src/controller/containers/host-engine.ts` has only `read`, `change`, `inspect`, `run`, `readHostFile`, `openStream`; `src/controller/engine-results/container-list.ts` has `listContainers(engine: EngineAccess)`.
- Status: open

## M3-S6 question 17 The T07 e2e test has no Uses entry for its target or for the scripted package image

- Task: M3-S6-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 line Files, Uses and the table Tests
- Quote: "Write a random text into the login file and the key file of the target, and add a project." / "`openHarness({ prompt: "hello", resume: false })` for the scripted package..."
- Problem: The new file `tests/e2e/harness-tests.test.ts` needs an e2e target helper and a workspace/harness image that contains the `scripted` program of `SCRIPTED_PACKAGE`, but the line Uses does not name `forEachTarget`, `openE2eLifecycle`, `startRegistryServer`, `publishScriptedHarness`, `ensureVersionImages` or any version-record helper. Its Uses line already has 12 entries, the card limit, so the needed entries cannot all be added without a decision.
- Options: (a) add the needed helper entries to Uses and allow more than 12 entries for this card (b) make the test setup a helper in `src/testing/` named in Uses (c) another card gives a ready workspace with the scripted package
- Proposal: b, because the test file needs a reusable way to make the scripted package image, and one named helper keeps the card's Uses line within the limit.
- Evidence: `docs/build/tools/plan.py` has `MAX_NAMES = 12` for Uses; `tests/e2e/harness-tests.test.ts` is created by this card; `SCRIPTED_PACKAGE` has `bin: scripted` and is not in the base image.
- Status: open

## M3-S6 question 18 KnownHarness gets the test element without a Gives entry

- Task: M3-S6-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 2 and the line Gives
- Quote: "In `definitions.ts`, add the optional field `test` to `BuiltInHarness`, and give it on with `KnownHarness`: the variables that point the harness to the test provider, the arguments that switch permission questions on, and a text that only a continued conversation shows (addition to the specification)."
- Problem: The step adds `test` to `KnownHarness` too, but the line Gives lists only the changed `BuiltInHarness`. Later cards, such as M3-S6-T08b, use `KnownHarness` from M3-S3-T01 whose signature has no `test`, then read `test.env`.
- Options: (a) `KnownHarness` also gains the optional `test` field and later cards use that field (b) only `BuiltInHarness` carries `test` and `KnownHarness` has no such field
- Proposal: a, because `HarnessTestContext.harness` is `KnownHarness` and the steps need `test.env`, `test.permissionArgs` and `test.continued` from it.
- Evidence: `KnownHarness` in M3-S3-T01 has no `test`; M3-S6-T08b step 3 reads `test.env`; M3-S6-T07 Gives has no `KnownHarness` entry.
- Status: open

## M3-S6 question 19 The T07b test still has no Uses entry for its target or version seed

- Task: M3-S6-T07b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07b line Uses and tests
- Quote: "Publish 1.0.0 and 1.1.0. For 1.1.0 with the image of 1.0.0 as `currentImage`, each of the five steps gives `success` with `passed`."
- Problem: The test changes `tests/e2e/harness-tests.test.ts` and needs the e2e target, a store and a version record to make the images, but Uses names none of `forEachTarget`, `openE2eLifecycle`, `openStore`, `ALL_RECORD_KINDS` or `recordFoundVersion`; the same missing setup is question 17 for T07.
- Options: (a) the helper proposed in question 17 gives the test its target, store, version record and images, and it is listed in Uses (b) add each of these names to Uses
- Proposal: a, because one helper for the scripted package image serves both test files of the sprint and keeps the card within the 12-entry limit.
- Evidence: `M3-S6-T07b` Uses has 10 entries; `ensureVersionImages` reads a version record and the test creates none; tests/e2e files use `forEachTarget`.
- Status: open

## M3-S6 question 20 The Files line of T08 omits src/container/main.ts for the word test-provider

- Task: M3-S6-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08 line Files and step 1
- Quote: "In `src/supervisor/main.ts`, the word `test-provider` starts it with `TEST_PROVIDER_PORT` or the value of `--port`."
- Problem: The container program in `src/container/main.ts` sends only the words in `SUPERVISOR_WORDS` to `runSupervisorProgram`; after M3-S3-T06 every other word goes to the agent command. `test-provider` is not in the list and the line Files does not name `src/container/main.ts`, so the word never reaches `runSupervisorProgram`.
- Options: (a) add `src/container/main.ts` to Files and add `test-provider` to `SUPERVISOR_WORDS` (b) another file selects the word
- Proposal: a, because M2-S4-T02, M2-S5-T05b, M2-S5-T10b and M5-S7-T09b each add their supervisor word there, and `runSupervisorProgram` is reached only through that list.
- Evidence: `src/container/main.ts` has `SUPERVISOR_WORDS = ["connect", "gate", "gate-check", "supervisor"]`; M3-S3-T06 step 1 sends each other word to `runAgentProgram`.
- Status: open

## M3-S6 question 21 The wait and result of model_option without a request are not given

- Task: M3-S6-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08b step 3
- Quote: "start with the model `manamurl-test-model` and a prompt. It passes if a request has this `model`. Else the failure is `The request has the model "<model>".`"
- Problem: The provider answers only after the harness sends a request, and the card gives no wait, time limit or repeat, and no result for a harness that never sends a request. It also does not say what `provider.control` gives when the harness has no `test.env`.
- Options: (a) after `openHarness`, repeat `provider.requests()` until the newest request appears or a limit on the `Clock` ends (for example 30000 ms, as for status conditions); no request at the limit gives `unknown("timeout", "The harness sent no request.")`; `provider.control` without `test.env` gives `failure("no_provider", ...)` (b) another wait, result and control answer
- Proposal: a, because a real harness process needs time to send its request, and a specific unknown result lets the caller retry without recording a failed test.
- Evidence: `testVersion` treats `unknown` as `not_known` and keeps the current version; the test with `sh -c curl ...; sleep 60` returns from `openHarness` before the request is necessarily read.
- Status: open

## M3-S6 question 22 The T08b e2e test has no Uses entry for its target, store or version seed

- Task: M3-S6-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08b line Uses and tests
- Quote: "A copy of `SCRIPTED_PACKAGE` with `skills` `.scripted/skills` gives `passed`."
- Problem: The changed test `tests/e2e/harness-tests.test.ts` again needs the e2e target, a store and version records to publish and build the harness image, but Uses names no `forEachTarget`, `openE2eLifecycle`, `openStore`, `ALL_RECORD_KINDS` or `recordFoundVersion`; this is the same setup as questions 17 and 19.
- Options: (a) the helper proposed in question 17 provides the target, store, records and images and is named in Uses (b) add each helper name to Uses
- Proposal: a, because one helper serves the three test files of the sprint and keeps the Uses line within the 12-entry limit.
- Evidence: `M3-S6-T08b` Uses has 11 entries; `publishScriptedHarness` needs a `RegistryServer`; `startTestContainer` needs a `HarnessTestHost` image made from a version record.
- Status: open

## M3-S6 question 23 The prompt or control for each status condition is not fully given

- Task: M3-S6-T08c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08c steps 2 and 3
- Quote: "For `generic`, use prompts of the scripted harness: `$ true` for the turns; `$ sleep 61`, read after 2 seconds, for the long command; `$ sleep 30 &` for the background; `$ !ask q1`, then the key `y` or `n`; ..." / "For `claude`, use `provider.control`: a `tool` named `Bash` ... the same tool with `test.permissionArgs` for the permission prompts, with Enter or Escape as the answer; ..."
- Problem: The card does not map each of the 14 conditions to a prompt or provider control. In particular, for `generic` the condition `answer-yes` requires `working` in table 3, but `$ !ask q1` followed by `y` ends the scripted prompt and its turn immediately, so the state becomes `idle` unless another long command follows it. For `claude`, step 3 does not say which tool or key belongs to `permission`, `question`, `answer-yes`, `answer-no` and `interrupt`.
- Options: (a) give a table with one row for each condition and its prompt/control for `generic` and `claude`, with `$ !ask q1` followed by `$ sleep 60` for `answer-yes` and `answer-no` and the matching provider tool/key for each claude condition (b) let the implementer choose any sequence that shows the state
- Proposal: a, because the condition test and the later fixture recorder of M3-S6-T14b both execute these same `make` functions, and `answer-yes` would fail table 3 as currently described.
- Evidence: `docs/specs/agents/agent-status.md` table 3 gives `answer-yes` the state `working`; `docs/build/m3-agent/sprint-03.md` M3-S3-T02 says the scripted harness sends `turn-end` at the end of each prompt.
- Status: open

## M3-S6 question 24 statusStep has no way to read the found state after waitForState fails

- Task: M3-S6-T08c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08c steps 4 and 5
- Quote: "The first condition that does not come gives `failure` with `<condition>: expected <states with "or">, found <state>.`"
- Problem: `waitForState` returns `Outcome<AgentStatus, "not_seen">`, so a `not_seen` failure carries no `AgentStatus`; the card gives no other way for `statusStep` to read the state that was found, and `HarnessControl` has no status getter.
- Options: (a) read the state from the message of the `not_seen` failure, which T07 step 7 says has the last state (for example after reading `workspaceStatus.agent()` again) (b) add a `lastState(): Found<AgentStatus>` or return the last status with `not_seen` in T07's `HarnessControl` (c) wait with `limitMs` 0 and parse its failure message
- Proposal: b, because a typed last status avoids parsing a message and is also useful to the condition test.
- Evidence: `HarnessControl.waitForState` in M3-S6-T07 returns `Promise<Outcome<AgentStatus, "not_seen">>`; `WorkspaceStatus.agent()` in M3-S3-T08b returns a found status the failure path currently discards.
- Status: open

## M3-S6 question 25 The T08c e2e test has no Uses entry for its target, registry or version seed

- Task: M3-S6-T08c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08c line Uses and tests
- Quote: "Publish the scripted harness as 1.2.0. `statusStep` gives `success` with `passed`."
- Problem: The new test `tests/e2e/harness-status-test.test.ts` needs the e2e target, a registry server, a store and a version record to make the harness image, but Uses names no `forEachTarget`, `openE2eLifecycle`, `startRegistryServer`, `openStore`, `ALL_RECORD_KINDS` or `recordFoundVersion`; this is the same setup as questions 17, 19 and 22.
- Options: (a) the helper proposed in question 17 provides the target, registry, store, version record and images and is named in Uses (b) add each helper name to Uses
- Proposal: a, because one helper serves all three e2e test files of the sprint and keeps the Uses line within the 12-entry limit.
- Evidence: `M3-S6-T08c` Uses has 11 entries after the two added entries; `publishScriptedHarness` needs a `RegistryServer`; `statusStep` needs a `HarnessTestContext` with an image.
- Status: open

## M3-S6 question 26 The failure messages of addException are not given

- Task: M3-S6-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T09 step 5
- Quote: "A version that does not match `EXACT_VERSION` gives `not_exact`, and a version that the store does not have gives `absent`."
- Problem: `addException` returns an `Outcome` failure with a message for `not_exact` and for `absent`, but the card gives no message text for either. The `person_only` message comes from `onlyPerson`, and the handler also needs the message it returns for the mapped error codes.
- Options: (a) `failure("not_exact", "The version "<version>" is not an exact version.")` and `failure("absent", "The store has no version <version> of <harness>.")`, and the handler passes each failure message to its error code (b) another pair of texts
- Proposal: a, because each text names the refused value, and the handler can keep the message of `addException` with the mapped error code.
- Evidence: `addException` signature in Gives returns `Outcome<true, "person_only" | "absent" | "not_exact">`; `onlyPerson` in `src/controller/caller.ts` gives `failure("person_only", "Only a person can harness.except.")`.
- Status: open

## M3-S6 question 27 The what text and schema details of harness.except are not given

- Task: M3-S6-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T09 step 6
- Quote: "In `src/shared/api/harnesses.ts`, define `harness.except` with `defineMethod` and the class `record`."
- Problem: `MethodDefinition` also needs `what` (and a parameter schema), and the card gives neither the exact `what` text nor the schema for the `{ id, version }` parameters. It also does not give the message text the handler returns with the mapped error codes.
- Options: (a) `what` is `"The harness version does not accept an exception."`, params is a strict object with `id` as text and `version` as text, result is `null`, and the handler gives the message of `addException` with the mapped code (b) another `what` text and schema
- Proposal: a, because `MethodDefinition` requires `what`, the method table gives `id: Text` and `version: Text`, and keeping the message of `addException` preserves the reason for a person.
- Evidence: `MethodDefinition` in `src/shared/api/method.ts` has `name`, `class`, `params`, `result` and `what`; `docs/specs/interfaces/server-interface.md` table 25 gives only `id: Text` and `version: Text` with result `null`.
- Status: open

## M3-S6 question 28 T09's Uses line is full and lacks the host list and test helpers

- Task: M3-S6-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T09 line Uses, step 4 and tests
- Quote: "`controller.versionSchedule` with `run` = `testVersion` with `HARNESS_STEPS`, `ensureVersionImages` and the hosts of the controller."
- Problem: `Controller.hosts` has no list method, so step 4 needs the host records (for example `hostKind` with `store.list`) to make `TestHost[]` and `engineOf`; and `version-wait.test.ts` needs `openStore`, `ALL_RECORD_KINDS`, `TestClock` and version records. None of these is in Uses, which already has 12 entries, the card limit.
- Options: (a) add `hostKind` and the test helpers to Uses and allow more than 12 entries for this card (b) put the controller wiring in a helper of `start-controller.ts` and make the test use an exported test helper named in Uses (c) another place gives the host list and store
- Proposal: b, because the card limit is enforced and a named helper keeps the card small while the tests get one way to make a store and version records.
- Evidence: `HostService` in `src/controller/hosts/host-service.ts` has no list method; `HostRecords.list()` is not on `Controller`; T09 Uses has 12 entries; the test table names `TestClock`.
- Status: open

## M3-S6 question 29 The failure message of not_approved is not given

- Task: M3-S6-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T10 step 3
- Quote: "A version in a different state gives `not_approved`."
- Problem: `approveForStart` returns a failure with a message for `not_approved`, but the card gives no message text and does not say what happens when the version record is absent. No requirement or source file decides the text.
- Options: (a) `failure("not_approved", "The harness version <version> is not approved.")` for a different state and the same reason with `The harness has no version <version>.` when the record is absent (b) one text for both cases, `failure("not_approved", "The harness version <version> is not approved.")`
- Proposal: a, because a missing record and a waiting or failed record are different facts, and both messages name the version.
- Evidence: `ApprovalDeps` and `approveForStart` signature in Gives; T10 step 4 says a failure refuses the start with the same message, so a person sees this text.
- Status: open

## M3-S6 question 30 The results of run other than a passed or failed test in approveForStart are not given

- Task: M3-S6-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T10 step 3
- Quote: "With a different hash, call `run` first and give `success` only after a pass (HRN-20). A failed run gives `failure("test_failed", "The harness test <test> failed: <cause>")`."
- Problem: `run` is `testVersion`, whose failure reasons include `no_host` and `absent`, and whose `unknown` results can occur. The card does not say how `approveForStart` maps those results, nor where `<test>` and `<cause>` come from when `run` fails without a last failed result.
- Options: (a) a `failure` of `run` with reason `test_failed` gives `failure("test_failed", "The harness test <test> failed: <cause>")` from the last `fail` result of the record; `no_host` gives `failure("test_failed", "The harness tests did not run: <message>")`; `absent` gives `not_approved`; an `unknown` stays `unknown` (b) every failure of `run` gives `test_failed` with the message of `run`
- Proposal: a, because it keeps the exact failed test and cause from the record, reports no host as a test failure for the start, and keeps unknown unknown.
- Evidence: `testVersion` in M3-S6-T06 returns `Outcome<HarnessTestResult[], "no_host" | "test_failed" | "absent">`; T10 step 4 says a failure refuses the start with the same message and an unknown stays unknown.
- Status: open

## M3-S6 question 31 The T10 test needs store and version helpers that Uses does not name

- Task: M3-S6-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T10 line Uses and tests
- Quote: "1.0.0 is approved." / "After a failed `skills` step for 1.1.0, `readFailedVersions` gives one entry..."
- Problem: `approval.test.ts` needs `openStore`, `ALL_RECORD_KINDS`, `TestClock`, `recordFoundVersion` and `makeCurrent` to make its version records, but none is in Uses, which has 11 entries and a limit of 12. It also needs a `HarnessSet` to make a `VersionSchedule`.
- Options: (a) add these names to Uses and allow more than 12 entries for this card (b) use a named test helper that makes a store with version records (c) another card gives the test helper
- Proposal: b, because the test card limit is enforced and the same store/version setup recurs in the tests of T09, T10 and T11.
- Evidence: `M3-S6-T10` Uses has 11 entries; `approval.test.ts` is created by this card; version records are only made by `recordFoundVersion` and `makeCurrent`.
- Status: open

## M3-S6 question 32 The lastGoodImage and the non-success results for the last good version are not specified

- Task: M3-S6-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T11 steps 1, 2, 3 and 4
- Quote: "`success` adds the version to `versions` of the record of this host and harness, sets `lastGoodVersion` and `lastGoodImage`, and removes `failureCause`." / "If `images` gives `failure`, store its message as `failureCause`. With a `lastGoodVersion`, call `images` for it and return it with `note`"
- Problem: The card does not say which of the three names of `VersionImages` (`workspace`, `helper` or `harness`) is stored in `lastGoodImage`, nor what `selectVersion` gives when the `images` call for `lastGoodVersion` returns `unknown`, nor which failure message is used when both the current and the last good image fail.
- Options: (a) `lastGoodImage` is `images.workspace`; a `failure` of the current call updates the record with `failureCause` and `lastGoodVersion` stays as it was; an `unknown` of the last good call gives `unknown` and keeps the record; when both fail, the message and external text are those of the current call (the cause already stored); (b) another member for `lastGoodImage` and another mapping
- Proposal: a, because the workspace image is the last image that started a workspace (the term `last good image` of Data model and IMG-36 of Images), and keeping the first failure cause gives the note one stable cause.
- Evidence: `VersionImages` in M3-S6-T05b is `{ workspace: string; helper: string; harness: string }`; `HarnessOnHostRecord` in `src/shared/records/hosts.ts` has `lastGoodImage?: string`; T11 step 4 says an unknown of `images` is not a failed installation.
- Status: open

## M3-S6 question 33 T11b's Uses line is full and lacks version reads and test helpers

- Task: M3-S6-T11b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T11b line Uses, steps 4 and 5 and tests
- Quote: "The value is `lifecycle.harnessVersion`..." / "Replace the value of `statusTested`: it is `true` if the last result of the test `status` in the record of the version is `ok`..."
- Problem: Step 5 needs `readVersion` (or `readCurrentVersion`) to read the version record and its last `status` result, but neither is in Uses. The new e2e test also needs a store, version records, `makeCurrent` and a test controller, and Uses already has 12 entries, the card limit.
- Options: (a) add `readVersion` and `readCurrentVersion` and allow the needed test helpers to exceed 12 entries (b) move the status-tested rule into a helper named in Uses and use the shared test helper proposed in question 17 (c) another helper gives both
- Proposal: b, because the rule is part of the start-agent path and the same test helper covers the e2e test while keeping the card limit.
- Evidence: `M3-S6-T11b` Uses has 12 entries; `HarnessVersionRecord.tests` holds the results; its common mistakes note that tests set a version current with `makeCurrent`.
- Status: open

## M3-S6 question 34 T11b changes LifecycleParts but Gives does not include it

- Task: M3-S6-T11b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T11b step 3 and Gives
- Quote: "In `open-lifecycle.ts`, add the optional part `selectForStart` to `LifecycleParts`; with it, the start steps get `selectedImages` around `productImages`."
- Problem: The line Gives does not list the changed `LifecycleParts`. Later cards that use `LifecycleParts` from M2-S11-T01 will not see `selectForStart`, and step 3 changes a declaration shared by other cards.
- Options: (a) the person adds `LifecycleParts` with the optional `selectForStart` to the Gives of this card (b) another card owns that change
- Proposal: a, because the change is in this card's Files and the type is shared with later sprints; without it later cards cannot pass the new part through `openLifecycle`.
- Evidence: `LifecycleParts` from M2-S11-T01 has no `selectForStart`; `src/controller/lifecycle/open-lifecycle.ts` is changed by this card.
- Status: open

## M3-S6 question 35 The T11c e2e test needs helpers that Uses does not name

- Task: M3-S6-T11c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T11c line Uses and tests
- Quote: "Start and remove a workspace with each of 1.0.0, 1.1.0 and 1.2.0. After `pruneImages(engine, keepRulesOf(controller, "local"))`, the engine has harness images..."
- Problem: The changed test `tests/e2e/harness-selection.test.ts` needs the e2e target, lifecycle, registry and version-record setup to start workspaces with three versions and obtain the controller; Uses names no `forEachTarget`, `openE2eLifecycle`, `startRegistryServer`, `openStore`, `ALL_RECORD_KINDS`, `recordFoundVersion` or `makeCurrent`.
- Options: (a) the shared helper proposed in question 17/33 provides the target, controller, registry and version setup and is named in Uses (b) add each helper name to Uses
- Proposal: a, because the same e2e harness-selection test file is shared with M3-S6-T11b and already needs this setup, and one helper keeps the Uses line small.
- Evidence: `M3-S6-T11c` Uses has 8 entries after adding `workspaceKind` and `Controller.harnesses`; the test file is created and changed by M3-S6-T11b and M3-S6-T11c.
- Status: open

## M3-S6 question 36 T12's Uses line is full and lacks store, clock and harness-set helpers

- Task: M3-S6-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T12 line Uses and tests
- Quote: "With `npm` `manamurl-scripted-harness@1.0.0` and the approved versions 1.0.0 and 1.1.0 (current), `selectVersion` gives 1.0.0."
- Problem: `pin.test.ts` needs `openStore`, `ALL_RECORD_KINDS`, `TestClock`, `changeVersion` or `makeCurrent`, `loadHarnesses` and probably registry publishing to create the store, the versions and the harness set. None is in Uses, which already has 12 entries, the card limit.
- Options: (a) add these names to Uses and allow more than 12 entries for this card (b) use named test helpers for the store/versions and harness set, and the shared e2e helper proposed in question 17 (c) another card gives the helpers
- Proposal: b, because the card limit is enforced, and the store/version setup recurs in T09, T10, T11 and T12.
- Evidence: `M3-S6-T12` Uses has 12 entries; `selectVersion` and `HarnessDiscovery` need a `Store` and a `HarnessSet`; the test table uses `TestClock` indirectly through the registry timeout.
- Status: open

## M3-S6 question 37 askNow has no given result mapping for a failed or unknown readExactVersion

- Task: M3-S6-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T12 step 3
- Quote: "In `discovery.ts`, `askNow` also calls `readExactVersion` for the pin if the store does not have this version, and gives the result to `recordFoundVersion`."
- Problem: The card says what happens on a `success`, but not what `askNow` writes or returns when `readExactVersion` gives a `failure` or an `unknown`, nor whether it replaces the `lastFailure` of the newest-version question.
- Options: (a) use the same rule as M3-S6-T04b step 3: write `lastFailure` with the present time and the reason or unknown cause, keep `lastAnswerAt` and the known versions; the newest question continues independently (b) write nothing for the pin and ignore the result
- Proposal: a, because HRN-18 asks for the cause of a later failure and the pin is another question to the package registry.
- Evidence: `readExactVersion` returns `Outcome<PackageVersion, RegistryRefusal>`; M3-S6-T04b step 3 gives the failure rule for the registry answer of a harness.
- Status: open

## M3-S6 question 38 The result of an approved pin whose images fail is not given

- Task: M3-S6-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T12 step 4
- Quote: "A pin takes the place of the current version." / "Use no earlier version of the host for a pin."
- Problem: The card says a failed pin gives `pin_failed`, a waiting or absent pin gives `unknown`, and an approved pin is selected, but it does not say what `selectVersion` gives when `images` fails or is unknown for an approved pin. It forbids the last-good fallback but leaves the failure reason open.
- Options: (a) a failed `images` for an approved pin gives `failure("installation_failed", <message of images>)` with its `externalText`, and an `unknown` stays `unknown`, as for the current version without a last good image (b) every failure of an approved pin gives `pin_failed` with a message
- Proposal: a, because the host could not install the exact pinned version, which is an installation failure, and an unknown is not a failed installation (HRN-27).
- Evidence: `selectVersion` in M3-S6-T11 steps 2-4 maps an `images` failure without a last good version to `installation_failed` and keeps an `unknown`; M3-S6-T12 step 4 says not to use an earlier version for a pin.
- Status: open

## M3-S6 question 39 The refusal of a built-in harness with incomplete fixtures has no element or message

- Task: M3-S6-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T13 step 5 and the test `HRN-19: the definition starts no agent before its fixtures are complete`
- Quote: "in `definitions.ts`, `HarnessSet.get("claude")` gives `harness-not-complete` for a built-in definition with `status` and `incomplete` fixtures"
- Problem: The card gives the failure reason but not the message or the element that `get` reports for this built-in case. M3-S3-T01's `get` message is `The harness <id> has no element <element>.`, which does not describe incomplete fixtures, and no requirement decides the new text.
- Options: (a) `failure("harness-not-complete", "The harness <id> has incomplete status fixtures.")` (b) keep the existing form with the element `fixtures`, `The harness <id> has no element fixtures.`
- Proposal: a, because the cause is incomplete fixtures, not an absent element, and the test checks only the reason.
- Evidence: M3-S3-T01 step 6 gives `The harness <id> has no element <element>.` only for `refused`; M3-S6-T13 step 5 adds a built-in case with `status` and `fixtures: "incomplete"`.
- Status: open

## M3-S6 question 40 The real-harness script has no given way to record and approve the Claude version

- Task: M3-S6-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T13 steps 6 and 7
- Quote: "It starts a controller on a temporary `MANAMURL_HOME`, records the version of `claudeFacts`, makes its images with `ensureVersionImages` and `controller.versionImages`, and runs `HARNESS_STEPS` in the sequence of `HARNESS_TESTS` on `podman@local`, up to the name of `--until`."
- Problem: `ensureVersionImages` reads a version record with an integrity value, but the script has no name or step to query the registry for the integrity value, to call `recordFoundVersion` or to set the state `approved`/`current`. It also has no name for getting the local `HostEngine` from the controller to make the `HarnessTestContext`. Uses names none of `recordFoundVersion`, `readExactVersion`, `ensureVersionImages` dependencies or a host engine access helper.
- Options: (a) the script calls `readExactVersion` for the registry and version of `claudeFacts`, `recordFoundVersion`, `changeVersion` to `approved` (or `makeCurrent`), and `controller.lifecycle.hostOf("local")` for the engine; add those names to Uses (b) the script uses `controller.discovery` and the schedule to record and approve the version, and a helper for the local host engine
- Proposal: b, because the product path already records and approves a version, and the script is a developer program that must follow the same path; a read-only script may call the schedule with an exception instead of writing an approved record itself.
- Evidence: `ensureVersionImages` in M3-S6-T05b reads `readVersion` and refuses `absent`; `HarnessTestContext` needs `engine` and `harness`; M3-S6-T13 Uses does not name `recordFoundVersion`, `readVersion`, `readExactVersion`, `changeVersion`, `makeCurrent` or `hostOf`.
- Status: open

## M3-S6 question 41 The T13 test needs loadHarnesses and harnessDefinitionSchema that Uses does not name

- Task: M3-S6-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T13 line Uses and tests
- Quote: "`loadHarnesses` with `claudeHarness` and `fixtures: "incomplete"`: `get("claude")` gives `failure` `harness-not-complete`." / "`harnessDefinitionSchema` accepts `claudeHarness.definition`."
- Problem: The tests call `loadHarnesses` and `harnessDefinitionSchema`, but neither is in Uses, and Uses already has 11 entries with a limit of 12.
- Options: (a) add both names to Uses and allow 13 entries for this card (b) remove an unused Uses entry such as `buildStartCommand` if step 2 is only a statement, or move a check into the script
- Proposal: a, because both tests directly call these names; `buildStartCommand` is only referred to in step 2 and can be checked if step 2 needs it, so the person should decide which entry to drop or allow the higher count.
- Evidence: `M3-S6-T13` Uses has 11 entries; `loadHarnesses` is from M3-S3-T01 and `harnessDefinitionSchema` from M0-S3-T13.
- Status: open

## M3-S6 question 42 The not-readable causes for malformed JSON and missing fields are not exact

- Task: M3-S6-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T14 step 2
- Quote: "A text that is not JSON, an unknown event name and a missing field give the signal `not-readable` with the cause `<event name>: <field or "not known">`."
- Problem: The card gives no event name when the body is not JSON, does not list the required fields of each of the 11 events, and does not say whether a missing `hook_event_name` uses `not known` for the event name. The exact cause text for these cases is therefore open.
- Options: (a) a non-JSON body gives `not known: not known`; a missing `hook_event_name` gives `not known: hook_event_name`; each event requires the fields its mapping uses (`SessionStart`, `UserPromptSubmit`, `Interrupt`, `SubagentStart`, `SubagentStop` require no field, `Stop` has optional `background_tasks`, `StopFailure` requires `error`, prompt events require `tool_name` and `tool_input`; `tool_use_id` stays optional) with the cause `<event>: <field>` (b) another exact cause rule
- Proposal: a, because it gives one deterministic cause for each unreadable body and lists the required fields from the mapping in steps 3 to 5.
- Evidence: `docs/build/m3-agent/sprint-06.md` T14 step 4 and step 5 use `tool_name`, `tool_input`, `tool_use_id`, `error` and `last_assistant_message`; the test checks only the unknown event `StopNow: not known`.
- Status: open

## M3-S6 question 43 playFixture drops background from its result in T14 but compareFixture expects it

- Task: M3-S6-T14
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T14 Gives `playFixture` against M3-S4-T10 Gives `playFixture` and `compareFixture`
- Quote: "`playFixture` in `src/testing/status-fixtures/player.ts`: `playFixture(fixture: StatusFixture, adapter: "generic" | "claude"): Promise<{ at: number; state: string; source: string }[]>`"
- Problem: M3-S4-T10 gives `playFixture` with `background: number` in each result, and `compareFixture` compares an expected `background` against the played entries (T14b uses `playFixture` with `compareFixture` for the claude fixtures). Removing `background` from the return type would drop that comparison and can fail the existing scripted fixture test for `turn-end-background`.
- Options: (a) keep `background: number` in the T14 `playFixture` return type, as in M3-S4-T10 (b) keep the shorter type and change `compareFixture` to omit background
- Proposal: a, because M3-S4-T10's compareFixture and its scripted fixture tests already depend on background, and the claude Adapter also gives background from `Stop`.
- Evidence: `ExpectedState` in M3-S4-T10 has `background?: number`; T14 test `HRN-53: the events of a turn give the states` checks `turn-end` with `background` 2; M3-S6-T14b test calls `compareFixture(fixture, await playFixture(fixture, "claude"))`.
- Status: open

## M3-S6 question 44 record-status-fixtures has no given way to make the Claude test container and context

- Task: M3-S6-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T14b step 1 and step 2
- Quote: "It calls `requirePublicAccess("registry.npmjs.org", process.env)`, starts `startTestContainer` with the version of `claudeFacts`, and does each condition of `STATUS_CONDITIONS` with its `make` for `claude`."
- Problem: `startTestContainer` needs a `HarnessTestContext` with a `HostEngine`, a known harness, an image and a controller id; the card gives no way for `scripts/dev/record-status-fixtures.ts` to obtain or build these, and Uses does not name `startController`, `Controller`, `ensureVersionImages`, `hostOf`, `recordFoundVersion` or `makeCurrent` (and already has 12 entries).
- Options: (a) the script starts a controller on a temporary home with `claudeHarness`, records/approves the Claude version from `claudeFacts` and the registry, gets the local host engine with `controller.lifecycle.hostOf("local")`, and makes the image with `ensureVersionImages`; add those names to Uses and allow more than 12 entries (b) a named helper in `src/testing/` makes the test context for Claude and is used by the script
- Proposal: b, because the real-harness script of T13 needs the same setup and the card limit is already full; one helper can follow the product path.
- Evidence: `M3-S6-T14b` Uses has 12 entries; `startTestContainer` takes `HarnessTestContext`; `ensureVersionImages` reads a version record with `lock` and integrity.
- Status: open

## M3-S6 question 45 There is no given way to put the hook recording manamurl first in PATH

- Task: M3-S6-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T14b step 2
- Quote: "In the container, a program `manamurl` first in `PATH` writes each hook input with its time to a file, as for the scripted harness."
- Problem: The test container is created with `--read-only` and only `/home/agent`, `/workspace`, `/run`, `/tmp` tmpfs, and `startTestContainer` takes no environment or PATH option; the workspace image's `manamurl` is at `/usr/local/bin/manamurl`. The card does not say how a wrapper first in PATH is installed or how PATH is passed to the Claude hooks.
- Options: (a) write the wrapper below `/home/agent/.manamurl-bin/manamurl`, set `PATH` in the harness definition `test.env` or in the condition `make` before `openHarness`, and restore it after; the wrapper writes the input and times and calls `/usr/local/bin/manamurl` (b) mount or write the wrapper to `/usr/local/bin/manamurl` in the image for this test only (c) add an environment option to `startTestContainer`
- Proposal: a, because the home and workspace are writable, the harness `test` element already gives environment variables to the start command (T07), and the product image stays unchanged.
- Evidence: `startTestContainer` in M3-S6-T07 step 3 has an empty `env`, `--read-only` and tmpfs only; `startTestContainer` options are `{ image?, home? }`.
- Status: open

## M3-S6 question 46 T15's Uses line is full and lacks controller members and test helpers

- Task: M3-S6-T15
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15 line Uses, steps 2 and 4 and tests
- Quote: "`harnessViews`: one entry for each harness of the set." / "It calls `repeatFailed` for the harness, or for each one, starts `askNow` and answers `null` at once."
- Problem: `harnessViews` reads `controller.harnesses` (not in the Controller signature of M3-S1-T02) and the handler uses `controller.versionSchedule` (added by M3-S6-T09); `harness-view.test.ts` needs `openStore`, `ALL_RECORD_KINDS`, `TestClock`, `changeVersion`, `recordFoundVersion`, `makeCurrent` and a host name source. None is in Uses, which already has 12 entries.
- Options: (a) add `Controller.harnesses`, `Controller.versionSchedule` and the test helpers to Uses and allow more than 12 entries (b) move the view/handler construction into named helpers and use the shared store/version test helper proposed in question 31 (c) another card gives the helpers
- Proposal: b, because the card limit is enforced, the same store/version setup recurs in the tests of T09 to T12, and `Controller.harnesses` and `Controller.versionSchedule` are members of declarations changed by earlier cards.
- Evidence: `M3-S6-T15` Uses has 12 entries; M3-S3-T01 adds `Controller.harnesses`; M3-S6-T09 adds `Controller.versionSchedule`; `Controller` from M3-S1-T02 has neither.
- Status: open

## M3-S6 question 47 The view has no rule for the harness name or for an OutsideText cause as text

- Task: M3-S6-T15
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15 step 2
- Quote: "`failed` comes from `readFailedVersions`, `hosts` from `readHostVersions` with the name of the host..."
- Problem: `HarnessDefinition.name` is optional, so the card does not say what `HarnessView.name` is when it is absent. `readFailedVersions` returns `cause: OutsideText`, while `VersionView.failed.cause` is a `string`, and the card does not say whether the text is the raw value or is cleaned; the hosts step also does not name the source of the host name.
- Options: (a) `name` is `definition.name ?? definition.id`; `failed.cause` is `stripControlCharacters(outsideText(cause.raw, cause.source))`; the host name comes from `controller.hosts.view(hostId)` when found, else `hostId` (b) `name` is `definition.name ?? ""`; `failed.cause` is `cause.raw`; the host name comes from a host record
- Proposal: a, because the identifier is always there for a name, cleaned text is what the schema sends to clients, and `HostService.view` already gives the name of a host.
- Evidence: `HarnessDefinition` in `src/shared/harness-definition.ts` has optional `name`; `readFailedVersions` in M3-S6-T10 has `cause: OutsideText`; `HostService.view(hostId)` in `src/controller/hosts/host-service.ts` returns a `HostView` with `name`.
- Status: open

## M3-S6 question 48 The what text and error message of harness.update are not given

- Task: M3-S6-T15
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15 steps 1 and 4
- Quote: "define `harness.update` with `defineMethod`, the class `external` and the result `null`." / "An unknown identifier gives `object-not-known`."
- Problem: `MethodDefinition` needs a `what` text and the handler needs a message for the `object-not-known` failure; the card gives neither exact text, and no requirement or source file decides them.
- Options: (a) `what` is `"The controller did not look for new harness versions."` and the unknown identifier gives `failure("object-not-known", "There is no harness <id>.")` (b) `what` is `"The harness versions could not be asked for."` and the unknown identifier gives `failure("object-not-known", "There is no harness with the identifier <id>.")`
- Proposal: a, because it matches the wording of the `what` texts for other methods and the existing absent-object messages in the controller.
- Evidence: `MethodDefinition` in `src/shared/api/method.ts` requires `what`; `docs/specs/interfaces/server-interface.md` table 25 gives `id?: Text` and result `null` without texts.
- Status: open

## M3-S6 question 49 T15b's Uses line is full and lacks the test server and demo helpers

- Task: M3-S6-T15b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15b line Uses, step 7 and tests
- Quote: "Create `scripts/dev/demo-m3-s6.ts` with `registry-server` and a server on a temporary `MANAMURL_HOME`." / "With 1.0.0 current, publish 1.1.0 and run `harness update` with `runCli`..."
- Problem: The new e2e test and demonstration need a registry server, a live controller/server on a temporary home, and version setup (`startRegistryServer`, `startController` or `startTestServer`, `serveController`, `openStore`, `recordFoundVersion`, `makeCurrent`, `ensureVersionImages`), none of which is in Uses, which already has 12 entries. They also need a way to get the published scripted package image.
- Options: (a) add all these names to Uses and allow more than 12 entries (b) use the shared test helper proposed in question 17 for the server, registry and versions, and name it in Uses (c) another card gives the demonstration server
- Proposal: b, because the CLI test needs the same product server and registry setup as the other e2e harness tests, and the card limit is already reached.
- Evidence: `M3-S6-T15b` Uses has 12 entries; `tests/e2e/cli-harness.test.ts` is created by this card; `scripts/dev/demo-m3-s6.ts` needs a controller server on a temporary `MANAMURL_HOME`.
- Status: open

## M3-S6 question 50 harness update has no given baseline for newer answer times and no result at the limit

- Task: M3-S6-T15b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15b step 5
- Quote: "`manamurl harness update [name]` calls `harness.update`. Then it reads `state` each second, until `lastAnswerAt` or `lastFailure.at` of each asked harness is new, at most 15 seconds."
- Problem: The card does not say how the CLI knows a time is "new": it must read the state before calling `harness.update` to keep the old times, or compare with the time at which the command started. It also does not say what the command prints or exits with when the 15 seconds end without a new time.
- Options: (a) read `state` before `harness.update` and keep each asked harness's old `lastAnswerAt` and `lastFailure.at`; when the poll finds a new time or 15 seconds end, print `harnessText` and the sentence and exit 0 (b) use the time at the start of the command as baseline and exit 2 (not known) at the limit
- Proposal: a, because the old stored times are the only exact reference for a new answer, and the server method answers at once while the questions continue (the card says "the questions and the tests continue"), so the command ends normally at its short limit.
- Evidence: T15 step 4 says `harness.update` answers `null` at once and starts the questions; `lastAnswerAt` and `lastFailure.at` are fields of `harnessAnswerKind`.
- Status: open

## M3-S6 question 51 T04b's Uses line is full and lacks store and clock helpers for its test

- Task: M3-S6-T04b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T04b line Uses and tests
- Quote: "With `SCRIPTED_PACKAGE` and a copy with the identifier `second` and the package `second-package`, `start` gives two requests at the registry, one for each package name."
- Problem: `discovery.test.ts` needs `openStore` and `ALL_RECORD_KINDS` (or the record kinds) to make the store for `HarnessDiscovery` and to read `harnessAnswerKind` and the version records; neither is in Uses, which already has 12 entries, the card limit.
- Options: (a) add `openStore` and `ALL_RECORD_KINDS` to Uses and allow more than 12 entries for this card (b) use the shared store/version test helper proposed in question 31 (c) another helper gives the store
- Proposal: b, because the store and record-kind setup recurs in the tests of T04 to T12 and the card limit is already full.
- Evidence: `M3-S6-T04b` Uses has 12 entries; `HarnessDiscovery` takes a `Store`; the test table names `TestClock` for the 10-second and 24-hour times.
- Status: open

## M3-S6 question 52 The failure messages and result mappings of ensureVersionImages are not given

- Task: M3-S6-T05b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05b steps 5 and 6
- Quote: "Map a build `failure` of type `harness` to `failure("installation_failed", ...)`. Its message is the `what` and `cause` of `buildFailureText`, and `externalText` has the output lines. For the cause `hash_not_correct` the message ends with `Do not continue. Tell the owner of the server.` An `unknown` stays `unknown`."
- Problem: The card does not give the exact separator or ordering of `what`, `cause` and (for `hash_not_correct`) the next step in the message. It also does not map a `failure` or `unknown` of `resolvePackageLock` (`resolve_failed`, `integrity_changed`) or a build failure of type `base`, `helper` or `workspace` to the `VersionImageRefusal` reasons (`installation_failed`, `integrity_changed`, `absent`).
- Options: (a) a build failure of type `harness` gives `failure("installation_failed", "<what>: <cause>" + (report.cause == "hash_not_correct" ? " Do not continue. Tell the owner of the server." : ""), output.join("\n"))`; any other build failure also gives `installation_failed` with the same text form; `resolvePackageLock` `integrity_changed` gives `integrity_changed` with its message and `resolve_failed` gives `installation_failed` with its message and external text; an `unknown` stays `unknown` (b) another exact composition and mapping
- Proposal: a, because the test checks `Do not continue.` in the message, `buildFailureText` supplies those three parts, and the other build types have no separate refusal reason in `VersionImageRefusal`.
- Evidence: `buildFailureText` in `src/shared/build-failure.ts` returns `{ what, cause, nextStep, output }` where `nextStep` of `hash_not_correct` is `Do not continue. Tell the owner of the server.`; `VersionImageRefusal` has only `installation_failed`, `integrity_changed` and `absent`.
- Status: open

## M3-S6 question 53 T05b's Uses line is full and lacks packageParts and test helpers

- Task: M3-S6-T05b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05b line Uses and tests
- Quote: "In `version-image.ts`, export `ensureVersionImages` ... It gets the host with `hostOf` and the build values with `images(host)`..."
- Problem: To build `HarnessPackage.packageName` from `harness.npm` (which may contain `@version`) the card needs `packageParts`, which is not in Uses. The new e2e test also needs a store and version records (`openStore`, `ALL_RECORD_KINDS`, `recordFoundVersion`, `TestClock` or a helper) to seed version 1.0.0 before `ensureVersionImages`; Uses already has 12 entries, the card limit.
- Options: (a) add `packageParts` and the test helpers to Uses and allow more than 12 entries (b) use the shared e2e helper proposed in question 17 and a named version-record helper, and add `packageParts` (c) another card gives the package name and helpers
- Proposal: b, because `packageParts` is needed in product code and the e2e setup recurs in the tests of T07 to T15b; a shared helper keeps the card limit.
- Evidence: `M3-S6-T05b` Uses has 12 entries; `KnownHarness.npm` can be `@scope/name@1.2.3` from table 10; `ensureVersionImages` reads a version record with `readVersion`.
- Status: open

## Order

### (a) Cards that need another card not in `Depends on` or `Uses`

No card of M3-S6 needs a name, file or behavior of another card of M3-S6 that is absent from both its `Depends on` (direct or transitive) and its `Uses`. Every same-sprint entry of `Uses` points to a card that is earlier in its `Depends on` chain, and every file shared by two cards of the sprint is already ordered by that chain. The earlier-sprint names in `Uses` (M0 to M2 and M3-S1 to M3-S5) are complete before M3-S6 starts, because M3-S6 depends on M3-S5.

### (b) `Depends on` entries that no name, file or behavior needs

- `M3-S6-T06` depends on `M3-S6-T05b`: T06 names nothing of T05b and changes no file of T05b; its `images` function is passed in by the caller. If T06 drops T05b, T07b still needs T05b (it uses `ensureVersionImages`).
- `M3-S6-T08` depends on `M3-S6-T07b`: T08 names nothing of T07b and changes no file of T07b. T08 changes `src/supervisor/main.ts`, which T07 changes, so T08 can depend on T07 directly and run at the same time as T07b.
- `M3-S6-T11` depends on `M3-S6-T10`: T11 names nothing of T10 and changes no file of T10; it needs T04 and T05b (and M3-S3-T01). It could run at the same time as T10 if it depends on T05b instead; T11b then still needs T10 added, because it uses `approveForStart`.
- `M3-S6-T12` depends on `M3-S6-T11c`: T12 names nothing of T11c (`keepRulesOf` or `pruneImages`) and changes no file of T11c; it needs T11's `selectVersion`, T10's `readFailedVersions`, T04b, T03 and T04. T12 could run at the same time as T11b and T11c if it depends on T11 instead.
- `M3-S6-T15` depends on `M3-S6-T14b`: T15 names nothing of T14b and changes no file of T14b; it needs T12's `readPinView`, T10's `readFailedVersions`, T11's `readHostVersions` and T04/T09. T15 could run at the same time as T13, T14 and T14b if it depends on T12 instead; T15b still depends on T15.

### (c) Files that several cards change

| File | Cards | Kind of change |
| --- | --- | --- |
| `src/controller/harnesses/claude-facts.json` | T01 create, T14b change | T14b adds two new keys (`recordTurnStart`, `recordTurnEnd`) to `values`; separate additions. |
| `src/controller/harnesses/claude-facts.test.ts` | T01 create, T14b change | T14b adds two names to the existing list of names in the test; changes the same list. |
| `src/testing/scripted-package.ts` | T02 create, T07 change | T07 adds the `test` property to `SCRIPTED_PACKAGE`; separate line inside the object. |
| `src/controller/harnesses/discovery.ts` | T04b create, T12 change | T12 changes the existing `askNow` to call `readExactVersion`; same function lines. |
| `src/controller/components/start-controller.ts` | T04b, T09, T11b | T04b and T09 change the same construction/stop/`onAnswer` area (overlap); T11b adds the `selectForStart` part in the lifecycle parts area, separate from it but in the same file. |
| `src/controller/harnesses/harness-tests.ts` | T06 create, T10 change | T10 changes the end-of-run state/record update to write `approvedFor`; same lines. |
| `src/controller/harnesses/test-container.ts` | T07 create, T08b change | T08b adds the `provider` member and starts `test-provider` in the opened path; mostly new lines beside the return object, touching `startTestContainer`. |
| `src/supervisor/main.ts` | T07, T08 | T07 adds the `--room` handling in the `supervisor` case; T08 adds a new `test-provider` case; separate switch cases. |
| `src/controller/harnesses/definitions.ts` | T07, T12, T13 | T07 changes the type fields (`test`); T12 adds npm-version validation in `loadHarnesses`; T13 changes `get`/refusal and built-in fixture handling. T12 and T13 touch the same load/get/refusal area; T07 is separate. |
| `tests/e2e/harness-tests.test.ts` | T07 create, T07b change, T08b change | T07b and T08b add new test blocks (separate additions), but T08b may also extend shared setup from T07. |
| `src/controller/harnesses/test-steps-run.ts` | T07b create, T08b change | T08b changes `textInHarness` to read the newest provider request; same function lines. |
| `src/controller/harnesses/version-wait.ts` | T09 create, T10 change | T10 adds the public `run` field and `repeatFailed` (new lines) and changes `start` to repeat failed versions on product version; same `start` lines plus new members. |
| `src/shared/api/harnesses.ts` | T09 create, T15 change | T09 adds `harness.except`; T15 adds `HarnessView`, `VersionView` and `harness.update`; separate exports. |
| `src/controller/harnesses/calls.ts` | T09 create, T15 change | T15 adds a new handler entry for `harness.update` to `harnessHandlers`; a separate handler addition in the existing map. |
| `src/controller/server-interface/state.ts` | T09 change, T15 change | T09 adds `harnessHandlers` to `productHandlers`; T15 adds the `harness` list to the state objects; separate regions/additions. |
| `src/controller/harnesses/start-agent.ts` | T10 change, T11b change | T11b changes the `approveForStart` call added by T10 (same lines) and adds the `harnessVersion`/`statusTested` changes after `term.open`. |
| `src/controller/harnesses/version-selection.ts` | T11 create, T12 change | T12 changes `selectVersion` to check the pin first and map pin results; same function lines. |
| `tests/e2e/harness-selection.test.ts` | T11b create, T11c change | T11c adds a new test for pruning; separate new test block. |
| `src/controller/harnesses/claude-definition.ts` | T13 create, T14 change, T14b change | T14 adds `CLAUDE_EVENTS` and the hooks in the settings seed; T14b changes the `fixtures` field to `complete`; separate members/fields. |
