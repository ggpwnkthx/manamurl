# M3-S14 questions

## M3-S14 question 1 The Docker volume location changes DockerRootDir and its test is not in Files

- Task: M3-S14-T01
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-14.md M3-S14-T01 step 3 and the first test row; docs/build/m1-hosts/sprint-02.md M1-S2-T02 step 5; `src/controller/hosts/engine-facts.ts` and `src/controller/hosts/engine-facts.test.ts`
- Quote: "The volume location is `DockerRootDir` with `/volumes` after it." (T01 step 3) against "The volume location is `DockerRootDir`." (M1-S2-T02 step 5)
- Problem: The source of `dockerFacts` and the existing test `HST-16: Podman and Docker answers give the same facts` expect `volumeLocation` to equal `DockerRootDir` (`/var/lib/docker`), but T01 requires `DockerRootDir` with `/volumes` and its Files line does not name `src/controller/hosts/engine-facts.test.ts`. Changing the behavior as T01 says would fail that existing test in `bun run check`.
- Options: (a) keep the source behavior, correct T01 step 3 and the test row to `DockerRootDir` (b) append `/volumes` and add `src/controller/hosts/engine-facts.test.ts` to T01 Files, changing its Docker expectation to `/var/lib/docker/volumes`
- Proposal: b, because Docker keeps named volumes below `DockerRootDir/volumes` and T01 deliberately names that value; the existing test must then be allowed to change with it.
- Evidence: `grep -n "volumeLocation" src/controller/hosts/engine-facts.ts src/controller/hosts/engine-facts.test.ts` gives line 170 (`readString(info, ["DockerRootDir"], ...)`) and the expectation `value: "/var/lib/docker"` at line 139.
- Status: open

## M3-S14 question 2 `--pull=never` needs the e2e-target option list, which is not in Files

- Task: M3-S14-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-14.md M3-S14-T03 step 2, test `ISO-16 ISO-17`, and Files; `src/testing/e2e-target.ts` and `src/testing/e2e-target.test.ts`
- Quote: "Give `--pull=never` in `renderCreateArgs`, so that no engine contacts a registry by itself." and "with `engine: "docker"` in `facts` has ... and the word `--pull=never`."
- Problem: `renderCreateArgs` is used by `checkContainerCleanupTargeting` with Podman facts, and `containerName` in `e2e-target.ts` does not know `--pull=never`: it returns `undefined` for any `--pull=...` create command, so the target cleanup misses the containers, and the existing `e2e-target.test.ts` fails when the option is added for both engines. The same pattern was already answered as Q-201 (an option that is not in the list ends the parse). Neither `src/testing/e2e-target.ts` nor its test is in T03 Files.
- Options: (a) add `src/testing/e2e-target.ts` and `src/testing/e2e-target.test.ts` to T03 Files, add `--pull` to the container value-option list in `e2e-target.ts`, and add a case for it in the test (b) add `--pull=never` only for Docker and still add the parser and test because Docker cleanup parses Docker create commands (c) leave `renderCreateArgs` unchanged and make only the Docker container tests pass without it
- Proposal: a, because the card says no engine contacts a registry by itself, so the option belongs to both engines, and Q-201 already settled that the test target parser and its test must learn every product option.
- Evidence: `src/testing/e2e-target.ts` lines 88-115 list `CONTAINER_VALUE_OPTIONS` without `--pull`, and `containerName` returns `undefined` for `--pull=never` (line 179); `src/testing/e2e-target.test.ts` line 211 uses Podman facts with `renderCreateArgs` and expects the parsed names.
- Status: open

## M3-S14 question 3 The demo-m3-s14 nested step needs a nested workspace, which startScriptedWorkspace cannot make

- Task: M3-S14-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-14.md M3-S14-T11 step 4 (Step 4 of the script) and Uses; `src/testing/scripted-workspace.ts` M3-S3-T03 and `src/shared/project-settings.ts`
- Quote: "Step 4 of the script runs a nested container and prints the user identifier of its process on the host." and `startScriptedWorkspace(target, options: { prompt: string; name?: string })`
- Problem: A nested container needs a workspace whose start setting `nested` is `true`, whose project default is `false`, and `startScriptedWorkspace` has no option to request `nested` and only starts a workspace on the default project. The nested setup needs the helpers `makeLinkedWorkspace(..., { nestedEngine: true })`, `ensureEngineImage`, `createEngineContainer`, `createImageBuilder`, `targetBuildSettings`, `readEngineFacts`, `readSystemFacts`, `known`, and `requestRead` (as in M2-S10-T11), which do not fit in the 12-entry `Uses` limit together with the existing entries of this card.
- Options: (a) make T11 use a nested workspace through a small helper or through the existing `makeLinkedWorkspace`/`ensureEngineImage`/`createEngineContainer` path, allowing the necessary `Uses` entries by dropping unused `scripts/e2e/sshd-start.sh` and `parseTestTargets` and adding the nested helpers; (b) give `startScriptedWorkspace` a `nested` option in M3-S3-T03 and let T11 call it; (c) have the demo start the workspace with `manamurl` and `--containers` after setting the project setting.
- Proposal: b, because it keeps the demonstration on the `manamurl` command and `startScriptedWorkspace` remains the test helper that starts a workspace; it is one option more in M3-S3-T03 and requires no nested-engine setup in the demo.
- Evidence: `src/shared/project-settings.ts` sets the default of `nested` to `false`; `src/testing/scripted-workspace.ts` does not exist yet, and its card M3-S3-T03 gives only `{ prompt, name? }`; the nested setup plus the existing entries exceeded the 12-entry Uses limit (`plan.py check`: 14 entries in Uses, the maximum is 12).
- Status: open

## Order

- (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`:
  - M3-S14-T07 needs the nested-workspace test setup (`makeLinkedWorkspace` with `nestedEngine`, `ensureEngineImage`, `createEngineContainer`, `requestRead`) and its facts helpers; these are added to its `Uses` in this preparation.
- (b) `Depends on` without a needed name, file or behavior: none found.
- (c) Shared files changed by several cards of this sprint:
  - `src/controller/engine-results/classify.ts`: T02 adds Docker error patterns and T06 adds Docker absent/no-service patterns; both add separate entries to the pattern lists (they can be built at the same time if each appends separate lines).
  - `src/testing/e2e-target.ts`: T08 and T10 change it; T08 changes stand-in addressing, T10 changes target interference/cleanup; they touch different parts of the file.
  - `tests/e2e/docker-containers.test.ts`: T03 creates it and T04 changes it; T04 adds a test, so separate lines.
  - `tests/e2e/docker-network.test.ts`: T05 creates it and T05b changes it; T05b adds tests, so separate lines.
  - `tests/e2e/docker-removal.test.ts`: T09 creates it; T10 does not change it. No other shared test file.
  - `src/controller/lifecycle/agent-start.ts`: only T08 changes it.
  - `src/testing/scripted-workspace.ts`: T08 changes it; T05/T07/T09/T11 use it but do not change it.
  - `src/controller/containers/host-engine.ts`: T06 changes it; others use it.
  - `src/controller/nested-engine/engine-container.ts` and `subordinate-ids.ts`: T07 changes them; no other card of this sprint changes them.
