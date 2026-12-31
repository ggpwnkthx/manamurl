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
- Proposal: a, because the workspace image is the last image that started a workspace (table 14 of Data model and IMG-36), and keeping the first failure cause gives the note one stable cause.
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
