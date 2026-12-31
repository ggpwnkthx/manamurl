# M3-S14 preparation

Question <k> of the preparation is Q-<k + 222> of docs/build/questions.md (Q-223 to Q-225).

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
