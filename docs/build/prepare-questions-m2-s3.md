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


## M2-S3-T03: the new fields of ContainerSpec break source files that Files does not name

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T03 line Files and step 1
- Quote: "Add `env` and render `--env <k>=<v>`. All earlier callers give `env: {}`."
- Problem: `ContainerSpec` gains the required field `env`, so the earlier source files `src/controller/containers/helper-container.ts` (it builds a `ContainerSpec`) and `src/controller/containers/main-container.ts` (it returns a `ContainerSpec`) no longer typecheck. Neither is in the card's line Files, and Q-44 permits changes only to test files. The test files that also need `env: {}` are covered by Q-44.
- Options: (a) add `src/controller/containers/helper-container.ts` and `src/controller/containers/main-container.ts` to the line Files (b) make `env` optional in `ContainerSpec` with a default of `{}`
- Proposal: a, because step 1 already says all earlier callers give `env: {}`, and making `env` optional would weaken the Gives signature.
- Evidence: `grep -rn "ContainerSpec" src/controller/containers` finds object literals in `helper-container.ts` line 38 and `main-container.ts` line 18; `container-spec.ts` line 15 currently has no `env` member

## M2-S3-T03: the message of bad_network is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T03 step 1
- Quote: "An address that is not an IPv4 address, or a name that is not a container name, gives `failure(\"bad_network\", ...)`."
- Problem: The card gives the reason `bad_network` but leaves the message text open. No specification or source file decides it.
- Options: (a) `failure("bad_network", "<address> is not an IPv4 address")` for the address and `failure("bad_network", "<name> is not a container name")` for the name (b) one text `failure("bad_network", "the network of the container is not valid")`
- Proposal: a, because `container-spec.ts` uses the form `<value> is not a <thing>` for `bad_name` and `bad_label`.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T03 step 1

## M2-S3-T03: the result after name_in_use in ensureOutNetwork is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T03 step 3
- Quote: "After `name_in_use`, read it again: a second controller can make it at the same time, and a network that is there is a `success`."
- Problem: The card does not say what result `ensureOutNetwork` gives when the read after `name_in_use` reports that the network is absent, or when that read is a `failure` or `unknown`.
- Options: (a) a found network gives `success(true)`; `found: false` returns the original `failure("name_in_use", ...)`; a read `failure` or `unknown` goes back unchanged (b) every result that is not a found network returns the original `name_in_use`
- Proposal: a, because a read that failed cannot confirm the network and an absent network did not appear, while a found network is the case the card calls success.
- Evidence: step 3 names only the found case; `src/controller/containers/volumes.ts` returns the after-read `failure` or `unknown` in its unknown path


## M2-S3-T04: the message of bad_rule is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T04 step 1
- Quote: "An empty name, `*` alone, `*` at a different place, a port outside 1 to 65535, a white space and a second colon give `failure(\"bad_rule\", ...)`."
- Problem: The card gives the reason `bad_rule` but leaves the message text open. No specification or source file decides it.
- Options: (a) `failure("bad_rule", "<text> is not a rule")` for any damaged rule text (b) one text `failure("bad_rule", "the rule is not valid")`
- Proposal: a, because T09 uses the form `<source>: <rule> is not a rule` and this message gives the same wording for one rule.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T04 step 1


## M2-S3-T08: the message and handling of listen address_in_use are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T08 Gives `ProxyServer` and step 7
- Quote: "`listen(address: string, port: number): Promise<Outcome<{ port: number }, \"address_in_use\">>`" and "In `gate-main.ts`, use `startProxy` in the place of the fixed `403`."
- Problem: `ProxyServer.listen` returns a `failure` with reason `address_in_use`, but the card gives no exact message for that failure. It also does not say what `runGate` in `gate-main.ts` does when `listen` returns that failure: return 1, keep listening nowhere, or try again when the 200 ms address read runs again.
- Options: (a) `failure("address_in_use", "the gate address <address> is in use")`; `runGate` keeps no listener and tries again on the next 200 ms address read (b) `failure("address_in_use", "port 3128 is in use at <address>")`; `runGate` returns 1
- Proposal: a, because T02 step 4 already re-reads the addresses each 200 ms, and a temporary address conflict must not end the gate process.
- Evidence: T08 step 1 and step 7 name no message for `address_in_use` and no result handling for `listen`; `ProxyServer` in Gives has that failure reason


## M2-S3-T10: the message of name_in_use is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T10 step 2
- Quote: "A different `manamurl.workspace` label gives `failure(\"name_in_use\", ...)` and removes nothing."
- Problem: The card gives the reason `name_in_use` but leaves the message text open, for a gate container and for a network. No specification or source file decides it for this function.
- Options: (a) one text for both: `"<name>: the object belongs to a different workspace"` (b) by kind, following `src/controller/containers/workspace-objects.ts`: `"<name>: a container with this name belongs to a different workspace"` for the gate and `"<name>: a network with this name belongs to a different workspace"` for the network
- Proposal: b, because it keeps the exact wording that `workspace-objects.ts` already uses for a container.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T10 step 2; `workspace-objects.ts` line 73 has `the name: a container with this name belongs to a different workspace`


## M2-S3-T10b: the Gives TestWorkspace omits the volumes member that an earlier test uses

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T10b line Gives and line Files
- Quote: "`TestWorkspace` in `src/testing/workspace-target.ts`: `type TestWorkspace = { engine: HostEngine; id: string; name: string; images: { workspace: string; helper: string }; targets: AuditTarget[]; exec(argv: string[], user?: string): Promise<ProgramResult>; replace(): Promise<void>; cleanup(): Promise<void> }`"
- Problem: The source `TestWorkspace` has `volumes: { code: string; home: string }`, and `tests/e2e/labels.test.ts` uses `workspace.volumes.code` and `workspace.volumes.home`. If T10b changes the type to the Gives signature, it removes `volumes` and breaks that earlier test file, which is not in the line Files. This is not a new necessary field, so Q-44 does not cover it. Keeping `volumes` contradicts the Gives signature.
- Options: (a) keep `volumes: { code: string; home: string }` in `TestWorkspace` and change the line Gives to include it plus `targets` (b) add `tests/e2e/labels.test.ts` to the line Files and change its uses of `workspace.volumes` to the volume names another way
- Proposal: a, because `volumes` is already part of the source type and other tests use it; T10b only adds `targets`.
- Evidence: `src/testing/workspace-target.ts` line 50 has `volumes: { code: string; home: string }`; `tests/e2e/labels.test.ts` line 55 loops over `[workspace.volumes.code, workspace.volumes.home]`
