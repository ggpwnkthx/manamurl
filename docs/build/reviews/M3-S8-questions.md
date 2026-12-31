# M3-S8 preparation

Question <k> of the preparation is Q-<k + 292> of docs/build/questions.md (Q-293 to Q-324).

## Order

### (a) Cards that need a name, file or behavior of another card not in Depends on or Uses

- M3-S8-T09: its test `PRJ-19: a real agent cannot set a secret` runs `manamurl secret set FROM_AGENT`, which is the command behavior of M3-S8-T12. T12 is not in T09's `Depends on` or `Uses`; in fact T12 reaches T09 through T11 -> T10 -> T09b -> T09, so this test cannot wait for T12 without a cycle. (The test can pass only because the command is absent or fails with a nonzero code; it should be moved or rewritten after T12.)
- M3-S8-T15: steps 4 and 5 use `manamurl secret set`, whose behavior is M3-S8-T12, and step 7 uses `manamurl logout`, whose behavior is M3-S8-T13. Neither T12 nor T13 is in T15's `Depends on` or `Uses`; T15 currently reaches them only through T14c -> T14b -> T14 -> T13 -> T12, and T14c is not needed by T15 (see b). If T14c is removed, T15 needs T12 and T13 explicitly.
- M3-S8-T01: step 1 changes `AccountElement` of M3-S7-T04, which is not in its `Uses` or `Depends on` (the sprint depends on M3-S7, so this is cross-sprint; the entry should be added to `Uses` when the sprint is complete).
- M3-S8-T03: step 6 needs a change in `src/controller/logins/login-changes.ts` from M3-S7-T08b; the giving card is named in `Uses` (`Controller.loginChanges`) but the file is not in `Files` (question 8).
- M3-S8-T08: step 2 gives a start failure a separate next step, but `start-agent.ts`/`calls.ts` from M3-S3-T09/M3-S7-T04c are not in `Files` and no entry shows how the next step is carried (question 15).
- M3-S8-T11: step 5 needs `src/shared/api/state.ts` from M3-S1-T10, which is not in `Files` (question 20).

### (b) `Depends on` that no name, file or behavior needs

- M3-S8-T09 Depends on M3-S8-T05: T09 uses no name from T05, neither changes the other's files, and no step of T09 needs renewal selection or `login.renew`. T09 could be built beside T05 (the needed T07/T08 are already its other dependencies).
- M3-S8-T13 Depends on M3-S8-T12: T13 uses no name from T12, the two cards change no common file (`login.ts`/login tests against `secret.ts`/`command.ts`/secret tests), and no step of T13 needs a secret command. T13 only needs T05 and M3-S7 cards.
- M3-S8-T14c Depends on M3-S8-T14b: T14c uses `ProviderDefinitionRecord`/`putProvider` from T14 and no name or file from T14b; the CLI provider commands in `login-provider.ts` are not used by T14c. T14c could be built beside T14b after T14.
- M3-S8-T15 Depends on M3-S8-T14c: none of T15's steps uses a provider key or a provider command; its demonstration covers renewal, secrets, omitted secrets and logout. It needs T10b (as written) and the behavior of T05/T12/T13, not T14c.

### (c) Files changed by several cards of this sprint

| File | Cards | Kind of change |
| --- | --- | --- |
| `src/cli/command.ts` | T12, T14b | Separate imports/registry entries in `COMMANDS`; can merge if each adds its own entry. |
| `src/controller/components/start-controller.ts` | T04, T05, T09b | T04 adds the schedule start/stop; T05 changes the same schedule wiring lines (same lines). T09b adds a separate `extras.secrets` line. |
| `src/controller/lifecycle/calls.ts` | T09, T10 | T09 changes the `terminal.shell` handler; T10 changes the `workspace.create` handler; separate handlers/lines. |
| `src/controller/logins/calls.ts` | T05, T14 | T05 adds the `login.renew` handler; T14 adds `service.put`/`service.delete` and changes `login.update`; separate handler groups, except both add entries to the same handler map (separate lines). |
| `src/controller/logins/credential-store.ts` | T06, T08 | T06 changes `keys.names`/adds `secretKeys`; T08 adds validation to the same `KeyStore` read/write functions (same lines). |
| `src/controller/logins/harness-environment.ts` | T08, T09, T14c | All three change the body of `buildHarnessEnvironment` (T08 damaged-file check, T09 secret merge, T14c provider keys); same function/lines, must be sequential. |
| `src/controller/logins/login-view.ts` | T03, T14 | T03 fills `renewedAt`/`problem`; T14 adds provider entries in `loginViews`; same function, likely adjacent lines in the same view assembly. |
| `src/controller/logins/renew-login.test.ts` | T01, T03 | T03 adds tests to the file T01 creates; mostly separate test rows, but shared helpers may be changed. |
| `src/controller/logins/renew-login.ts` | T01, T03 | T03 changes the result handling around T01's `runRenewal` and adds `renewLogin`; step 4 can change the same `unknown` branch (same lines). |
| `src/controller/projects/secret-calls.ts` | T06, T10, T11 | T06 creates `secret.set`/`secret.delete` handlers; T10 adds `secret.left` (separate handler); T11 changes the answers of the two T06 handlers (same lines as T06). |
| `src/controller/projects/secrets.ts` | T06, T07, T08 | T07 changes `set` to call limits and extends the refusal type; T08 changes `set`/`delete` to read `all` first; all change the same functions/lines. |
| `src/controller/projects/select-secrets.test.ts` | T09, T10 | T10 adds tests/assertions to the file T09 creates; separate test rows, shared fixtures may change. |
| `src/controller/projects/select-secrets.ts` | T09, T10 | T10 changes `selectSecrets` and `workspaceSecrets` signatures/bodies created in T09 (same lines). |
| `src/controller/server-interface/state.ts` | T06, T11 | T06 adds the `secret` list; T11 adds `oldSecrets` to workspace objects; different parts of the state assembly (mostly separate lines). |
| `src/shared/api/logins.ts` | T05, T14 | T05 adds `login.renew`; T14 adds `service.put`/`service.delete` and `ProviderInput`; separate definitions/exports (separate lines). |
| `src/shared/api/secrets.ts` | T06, T10, T11 | T06 adds `secret.set`/`secret.delete`; T10 adds `secret.left` (separate); T11 changes the results of T06's two methods and adds `OldValue` (same lines as T06). |
| `src/shared/records/credentials.ts` | T03, T14 | T03 changes `LoginRecord`; T14 changes `ProviderDefinitionRecord`; separate record schemas/types (separate lines). |
| `tests/e2e/cli-login.test.ts` | T13, T14b | T14b adds tests/commands to the file T13 creates; separate test rows/helpers. |
| `tests/e2e/login-renewal.test.ts` | T01, T03 | T03 adds a test row to the file T01 creates; separate test rows/helpers. |
| `tests/e2e/secrets.test.ts` | T08, T09, T09b, T10, T11 | Each card adds its own test rows to one file; mostly separate lines, but shared setup helpers can be edited by later cards. |
