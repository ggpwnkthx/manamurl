## M2-S3-T01b: the message of bad_version is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b step 3
- Quote: "A Docker version without two numbers gives `failure(\"bad_version\", ...)`, not a network without the option."
- Problem: The card gives the reason `bad_version` but leaves the message text open. No specification or source file decides it.
- Options: (a) `failure("bad_version", "the Docker version is not readable")` (b) `failure("bad_version", "the Docker version has no two numbers")`
- Proposal: a, because it matches the wording of the engine report message in `src/controller/containers/audit-report.ts`.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T01b step 3

## M2-S3-T01b: the message of no_free_subnet is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b step 5
- Quote: "Without a free one, give `failure(\"no_free_subnet\", ...)`."
- Problem: The card gives the reason `no_free_subnet` but leaves the message text open. No specification or source file decides it.
- Options: (a) `failure("no_free_subnet", "there is no free /28 subnet in 10.213.0.0/16")` (b) `failure("no_free_subnet", "no free /28 subnet in 10.213.0.0/16")`
- Proposal: a, because it is a complete sentence for a person.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T01b step 5

## M2-S3-T01b: the unknown result from a failed network read is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b step 4
- Quote: "A `failure` or `unknown` of one read gives `unknown` and makes no network."
- Problem: When a read returns `failure`, the card does not give the cause, message or external text of the `unknown` result it must return. It also does not say whether an existing `unknown` keeps its cause, message and external text.
- Options: (a) on `failure`, give `unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, result.externalText)`; on `unknown`, give `unknown(result.cause, result.message, result.externalText)`, as `src/controller/engine-results/container-list.ts` does (b) give another exact cause and message
- Proposal: a, because that is the source pattern for a failed read of engine objects.
- Evidence: `src/controller/engine-results/container-list.ts` lines 245-252 convert a `failure` read to `unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, result.externalText)`

## M2-S3-T01b: the real engine network inspect fields are not confirmed by the source

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b table Tests, `EGR-1 EGR-3: an internal network has no direct route out` and `EGR-4: the internal network has no name server`
- Quote: "`network inspect` has the subnet and the label `manamurl.subnet`." and "`network inspect` has `dns_enabled` `false`."
- Problem: The end-to-end tests check fields `subnets`, `labels` and `dns_enabled` of a real rootless Podman `network inspect` report. No earlier source file reads a network inspect report; only the object model that this card adds has those fields, so we cannot tell from the source that the real engine fills them with those names.
- Options: (a) keep the fields and the assertions; rootless Podman reports them in the network inspect JSON (b) read another engine output for these checks
- Proposal: a, because step 8 already names these Podman fields, and the person can confirm them on podman@local.
- Evidence: `grep -rn "dns_enabled\|subnets" src tests scripts` finds no reader of a network inspect report before this card; `src/testing/object-model.ts` has no network inspect before this card


## M2-S3-T02b: what testImages does when the container program does not build is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T02b step 4
- Quote: "In `workspace-target.ts`, let `testImages` call `buildContainerProgram(process.arch)` one time for each test process, and give the result of `containerPrograms(\"dist/manamurl-container\")` as `programs`."
- Problem: `buildContainerProgram` returns an exit code and `containerPrograms` returns an `Outcome` with `failure("not_built", ...)`. The card does not say what `testImages`, which returns a promise of images, does for a nonzero exit code or for the `not_built` failure. It also does not say what happens if a stale `dist/manamurl-container` is present when the build fails.
- Options: (a) if `buildContainerProgram` returns a number that is not 0, throw `new Error("the container program did not build")`; if `containerPrograms` gives `failure`, throw `new Error(result.message)` (b) ignore a nonzero build code and only throw on the `not_built` failure
- Proposal: a, because a stale program file must not become an image input after a failed build, and the existing `testImages` already throws `new Error(result.message)` when an image build is not `success`.
- Evidence: `src/testing/workspace-target.ts` lines 67-91 throw `new Error(result.message)` for a failed `ensureWorkspaceImages`; T02b step 4 names no result handling for the build or the `Outcome`
