# M3-S6 preparation

Question <k> of the preparation is Q-<k + 373> of docs/build/questions.md (Q-374 to Q-426).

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
