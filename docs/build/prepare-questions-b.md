## M2-S1-T07: The bad_limit message leaves the field name open

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T07 step 3
- Quote: "`renderCreateArgs` gives `failure(\"bad_limit\", \"<field> is not a permitted limit\")` for a value that is negative or not finite, and for `processes` that is not an integer of 1 or more."
- Problem: The placeholder `<field>` is not given, and the tests check only the reason `bad_limit`.
- Options: (a) the field names of `ResourceLimits`: `processes`, `memoryMiB` and `processors` (b) the engine option names `pids-limit`, `memory` and `cpus`
- Proposal: a, because the message is for a person and the input type names the fields.
- Evidence: `grep -n 'is not a permitted limit' docs/build/m2-workspace/sprint-01.md` shows only the placeholder; `src/controller/containers/container-spec.ts` does not exist yet.

## M2-S1-T07: The Files line omits create-container.test.ts for the new tmpfs and limits fields

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T07 line Files and Gives
- Quote: "`type ContainerSpec = { name: string; role: ContainerRole; image: string; command: string[]; network: { kind: \"none\" }; volumes: VolumeMount[]; tmpfs: TmpfsMount[]; limits: ResourceLimits }`"
- Problem: T05 creates `src/controller/containers/create-container.test.ts`, which builds `ContainerSpec` values for the roles `workspace` and `egress` (the same omission is recorded for T06 in `prepare-questions-a.md`). T07 adds the required fields `tmpfs` and `limits` to `ContainerSpec`, and its line Files does not permit changing that test file, so `bun run check` fails its type check.
- Options: (a) permit the change of `src/controller/containers/create-container.test.ts`, only to add `tmpfs: []` and `limits: { processes: 1 }` to each `ContainerSpec` literal (b) make `tmpfs` and `limits` optional in `ContainerSpec`
- Proposal: a, because a required limits field prevents a missing limit from becoming "no limit" and the other caller files are in T07 Files.
- Evidence: `grep -n 'ContainerSpec' docs/build/m2-workspace/sprint-01.md` shows `create-container.test.ts` in T05 tests and no `change` for it in T07 Files; `src/controller/containers/container-spec.ts` does not exist yet.

## M2-S1-T08: The bad_label messages are not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T08 steps 4 and 5
- Quote: "A field that `DiscoveryData` does not have, and a `source` that is a URL with a user or a password, give `failure(\"bad_label\", ...)`." and "A key that does not start with `manamurl.` gives `failure(\"bad_label\", ...)`."
- Problem: The exact failure messages are not given, and the tests check only the reason `bad_label`.
- Options: (a) fixed messages: `<field>: unexpected field in discovery data`, `the source address has a credential`, and `<key> is not a name of a Manamurl label` (b) another fixed text for each case
- Proposal: a, because each message names the value that a person must change.
- Evidence: `grep -n 'bad_label' docs/build/m2-workspace/sprint-01.md` shows only the elided messages; `src/controller/data-model/object-labels.ts` and `src/controller/containers/container-spec.ts` do not exist yet.

## M2-S1-T08: The default discovery data of makeTestWorkspace is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T08 step 7
- Quote: "The defaults are a new `id` of `<runId><4 digits>`, `projectId` `<runId>aaaa` and `displayName` `test-workspace`, which is `workspaceName` of the discovery data."
- Problem: `makeTestWorkspace` must give `branch`, `baseCommit`, `harness`, `projectName` and `source` of `DiscoveryData`, but the card gives no default values for them, and `configLabel` checks the object and the URL.
- Options: (a) fixed test defaults: `branch` `main`, `baseCommit` 40 zeros, `harness` `test`, `projectName` `test-project`, `source` `https://example.invalid/repo` (b) other fixed values
- Proposal: a, because the tests check only the presence of the config label and that no secret text is in it.
- Evidence: `grep -n 'DiscoveryData' docs/build/m2-workspace/sprint-01.md` gives the fields and no defaults; `src/testing/workspace-target.ts` does not exist yet.

## M2-S1-T08: The Files line omits two test files that build ContainerSpec or MainContainerInput

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T08 line Files and Gives
- Quote: "`type MainContainerInput = { workspaceId: string; projectId: string; image: string; limits: ResourceLimits; configLabel: Record<string, string> }`"
- Problem: T07 tests in `src/controller/containers/container-spec.test.ts` call `mainContainerSpec` with the old `MainContainerInput` fields `name`, `codeVolume` and `homeVolume` and build `ContainerSpec` values. T05 tests in `src/controller/containers/create-container.test.ts` also build `ContainerSpec` values. T08 changes required fields: `ContainerSpec` gains `labels`, and `MainContainerInput` changes its whole form. T08 Files does not name either test file, so `bun run check` fails its type check.
- Options: (a) permit changes to `src/controller/containers/container-spec.test.ts` and `src/controller/containers/create-container.test.ts`, only to update the `MainContainerInput` values and add `labels: {}` to each `ContainerSpec` literal (b) make `labels` optional in `ContainerSpec`
- Proposal: a, because the tests must exercise the new names and labels form and the other caller files are already in T08 Files.
- Evidence: `grep -n 'ContainerSpec\|MainContainerInput' docs/build/m2-workspace/sprint-01.md` shows the test files in T05 and T07 tests and no `change` for them in T08 Files; `src/controller/containers/container-spec.ts` does not exist yet.

## M2-S1-T10: The name_in_use message is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T10 steps 3 and 4
- Quote: "Else return `failure(\"name_in_use\", ...)`."
- Problem: The exact message for `failure(\"name_in_use\", ...)` is not given, and the tests check only the reason `name_in_use`.
- Options: (a) `<name>: a container with this name belongs to a different workspace` (b) another fixed text
- Proposal: a, because the message names the object and the cause for a person.
- Evidence: `grep -n 'name_in_use' docs/build/m2-workspace/sprint-01.md` shows only the elided message in T10; `src/controller/containers/workspace-objects.ts` does not exist yet.

## M2-S1-T11: The in_use message for a workspace volume is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T11 step 3
- Quote: "The refusal `object_in_use` of the engine gives `failure(\"in_use\", ...)`; each other `failure` goes back unchanged."
- Problem: The exact message for `failure(\"in_use\", ...)` is not given, and the tests check only the reason `in_use`.
- Options: (a) `<name>: the volume is in use by a container` (b) another fixed text
- Proposal: a, because the engine refusal `object_in_use` does not give the container names and the message names the volume and the cause.
- Evidence: `grep -n 'in_use' docs/build/m2-workspace/sprint-01.md` shows the elided message in T11 and the different repository volume message in step 4; `src/controller/containers/remove-object.ts` does not exist yet.

## M2-S1-T11: The unknown result of a failed ps read is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T11 step 4
- Quote: "A read that gives `failure` or `unknown` returns `unknown` and removes nothing."
- Problem: The card does not give the cause and message of that `unknown`, especially when the read itself gives a `failure`.
- Options: (a) an `unknown` read goes back unchanged; a `failure` read gives `unknown(\"bad_answer\", <its message>)` (b) both give `unknown(\"interrupted\", \"the containers that use the volume are not known\")`
- Proposal: a, because a lost answer keeps its cause and a failed read cannot become a fact about who uses the volume.
- Evidence: `grep -n 'returns `unknown` and removes nothing' docs/build/m2-workspace/sprint-01.md` shows the sentence; `src/controller/containers/remove-object.ts` does not exist yet.
