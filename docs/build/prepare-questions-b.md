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

