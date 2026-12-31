# M3-S1 preparation

Question <k> of the preparation is Q-<k + 283> of docs/build/questions.md (Q-284 to Q-292).

## Order

### Cards that need another card not in `Depends on` or `Uses`

- M3-S1-T03, M3-S1-T05, M3-S1-T06 and M3-S1-T07 change `src/server/server.ts` and its server options, created by M3-S1-T01, but do not name M3-S1-T01 in `Depends on` or `Uses`. They still reach T01 through the dependency chain (`T02 -> T01`, `T04 -> ... -> T01`, `T05 -> ... -> T01`, `T06 -> ... -> T01`).
- The other M3-S1 cards that use an M3-S1 name or an M3-S1 file name that card in `Uses` or reach it through the chain of `Depends on`. (M3-S1-T09's uses of T03 and T04 are in `Uses`; its direct `Depends on` is reported below.)

### `Depends on` that no name, file or behavior needs

- M3-S1-T08 depends on M3-S1-T04, but uses only `Controller` (T02), `CallContext`/`CallTarget` (T03), M0 names and new files. It could depend on M3-S1-T03 instead and run at the same time as M3-S1-T04.
- M3-S1-T08b depends on M3-S1-T08, but uses only `Controller` (T02) and M2 names/files. It could run at the same time as M3-S1-T08.
- M3-S1-T08d depends on M3-S1-T08b, but uses only `ProjectSettingKey` and `PROJECT_SETTINGS` of M1. It has no M3 dependency and could run at the same time as M3-S1-T08b.
- M3-S1-T09 depends on M3-S1-T06 and M3-S1-T08, but uses only M0 names, `METHODS`/`CallContext`/`RecordingTarget`/`defineMethod` (T03), and `apiErrorSchema`/`ApiError` (T04). It needs M3-S1-T04 (which brings T03), and both current dependencies could be removed if T04 is put in `Depends on`.

### Files that several cards of this sprint change

- `src/server/server.ts` (T01 creates; T02, T03, T05, T06, T07 change): not only separate additions. T02, T03, T05 and T07 change the one `ServerOptions` declaration line, and T02, T03, T05, T06 and T07 each change the route handling and start of `startServer`.
- `src/shared/api/method.ts` (T03 creates; T04 changes): T04 changes the existing `MethodDefinition` declaration line; not a separate addition.
- `src/server/calls.ts` (T03 creates; T04, T06, T09 change): T06 changes the `CallDeps` declaration and adds the `login.code` branch; T04 changes the error path and request logging in `handleCall`; T09 changes the `CallContext` headers in `handleCall`. These touch the same type and function, not only separate lines.
- `src/server/calls.test.ts` (T03 creates; T04, T09 change): T04 and T09 add or change tests in the same file; the test helpers and imports are shared, though the test rows are separate lines.
- `src/server/serve.ts` (T02 creates; T10b, T10c change): T10b changes the `serveController` body; T10c adds the separate `startAndServe` export and calls `serveController`. T10c's addition is separate, but it depends on T10b's behavior.
- `src/server/serve.test.ts` (T02 creates; T10b, T10c change): T10b and T10c append separate test rows; a client helper and imports are shared.
- `src/controller/components/start-controller.ts` (T02, T08b change): T02 completes the `Controller` type (already present in the source), T08b changes the `startController` options and passes the open function; the declarations are separate, but T08b uses the `Controller` of T02.
- `src/controller/components/workspace-access.ts` (T08b creates; T08c changes): T08c adds the separate `statusOf` export and its imports; otherwise separate lines.
- `src/controller/components/workspace-access.test.ts` (T08b creates; T08c changes): T08c adds separate tests at the end; imports are shared.
- `src/testing/test-controller.ts` (T08b creates; T08c changes): T08c adds the separate `benchController` export and its imports; otherwise separate lines.
