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
- Quote: "Change the test records of the earlier tests to the new form." / "Add the record kind `harnessAnswerKind` with the name \"harnessAnswer\" and the key `[harness]`, and put it into `ALL_RECORD_KINDS`."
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
- Quote: "If `packages[\"node_modules/<package name>\"].integrity` differs from the recorded value, or an entry other than `\"\"` has no `integrity`, give `failure(\"integrity_changed\", ...)` with the name of the package."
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
- Quote: "A `failure` of `changeEngine` and an `unknown` with cause `error_text_not_known` give `failure(\"resolve_failed\", ...)` with the last 2000 characters of the error output in `externalText`."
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
- Quote: "An output that is no lock file gives `unknown(\"bad_answer\", ...)`."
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
