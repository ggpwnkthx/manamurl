## M2-S1-T04: The message of profileFor for the engine role is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T04 step 6
- Quote: "The role `engine` gives `failure(\"role_not_ready\", ...)` until M2-S10."
- Problem: The card gives no exact message for `failure("role_not_ready", ...)`, and the tests check only the reason `role_not_ready`.
- Options: (a) same message as M2-S1-T02 `renderCreateArgs`: `the engine container comes with M2-S10` (b) another fixed message for `profileFor`
- Proposal: a, because T02 uses this reason and message for the same role and the same milestone boundary M2-S10.
- Evidence: `grep -n 'role_not_ready' docs/build/m2-workspace/sprint-01.md` gives the exact message in T02 and the elided one in T04; `src/controller/containers/seccomp-profile.ts` does not exist yet.

## M2-S1-T05: The absent message of startContainer is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T05 step 4
- Quote: "an absent one gives `failure(\"absent\", ...)`, a read that gives no answer gives `unknown`"
- Problem: The exact message for `failure("absent", ...)` is not given, and the tests check only the reason or kind.
- Options: (a) `<name>: the engine has no such container` (b) another fixed text
- Proposal: a, because M2-S2-T05 `basicAudit` and M2-S2-T02 `readAuditReport` use this phrase for an absent container.
- Evidence: `grep -rn 'the engine has no such container' docs/build/m2-workspace` shows the phrase in sprint-02, and `src/controller/containers/create-container.ts` does not exist yet.

## M2-S1-T06: The labels_differ message of ensureVolume is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T06 step 3
- Quote: "each label of the argument must have the same value in `Labels`, else `failure(\"labels_differ\", ...)`"
- Problem: The card gives no exact message for `failure("labels_differ", ...)`, and no test of T06 checks that message.
- Options: (a) the text format of `labelDifference` in M2-S1-T11: `<name>: the label <key> is <value> and not <expected>. Examine the object and remove it with the engine if you do not need it.` for the first differing key (b) another fixed message
- Proposal: a, because T11 uses the same reason `labels_differ` and this format for removal, so the two checks agree.
- Evidence: T06 reads containers.md Files and limits and data-model table 13, which give no message; T11 step 1 gives the format; `src/controller/containers/volumes.ts` does not exist yet.

## M2-S1-T06: The refused message of ensureVolume after an unknown create is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T06 step 4
- Quote: "After an `unknown` of the `create`, read one time: a volume that is there is a `success`, an absent one gives `failure(\"refused\", ...)`."
- Problem: The exact message for `failure("refused", ...)` is not given, and no test of T06 checks it.
- Options: (a) `the engine did not make the volume` (b) another fixed text
- Proposal: a, because T05 uses `the engine did not make the container` for the same sequence: an unknown create then an absent read.
- Evidence: `grep -n 'did not make the' docs/build/m2-workspace/sprint-01.md` gives the T05 text and the elided T06 text; `src/controller/containers/volumes.ts` does not exist yet.

## M2-S1-T06: The Files line omits create-container.test.ts, whose ContainerSpec values need the new field volumes

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T06 line Files and Gives
- Quote: "`type ContainerSpec = { name: string; role: ContainerRole; image: string; command: string[]; network: { kind: \"none\" }; volumes: VolumeMount[] }`"
- Problem: T05 creates `src/controller/containers/create-container.test.ts`, which builds `ContainerSpec` values for the roles `workspace` and `egress`. T06 adds the required field `volumes` to `ContainerSpec`, and the line Files of T06 does not permit changing that test file, so `bun run check` fails its type check.
- Options: (a) permit the change of `src/controller/containers/create-container.test.ts`, only to add `volumes: []` to each `ContainerSpec` literal (b) make `volumes` optional in `ContainerSpec`
- Proposal: a, because a required `volumes` field prevents a missing mount for ISO-12 and ISO-13, and the other caller files (`container-spec.test.ts`, `workspace-target.ts`, `main-container.ts`) are already in T06 Files.
- Evidence: `grep -n 'ContainerSpec' docs/build/m2-workspace/sprint-01.md` shows `create-container.test.ts` in T05 tests and no `change` for it in T06 Files; `src/controller/containers/container-spec.ts` does not exist yet.
