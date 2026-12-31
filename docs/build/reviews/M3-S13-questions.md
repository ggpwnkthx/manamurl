# M3-S13 preparation

Question <k> of the preparation is Q-<k + 204> of docs/build/questions.md (Q-205 to Q-222).

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S13-T10b needs `Removal` from M3-S2-T11 in its Gives result (`removed: Removal[]`) but `Removal` is not in its Uses.
- M3-S13-T11 needs the `Removal` fields `mirror` and `saved` from M3-S2-T11 in step 5, not in Uses.
- M3-S13-T12 needs `forEachTarget` from M1-S1-T12 for its e2e test; this entry is added to Uses above.
- M3-S13-T14 needs `manamurl new` (M3-S2-T08b), `manamurl status` (M3-S2-T02), `manamurl rm` (M3-S2-T11), `manamurl removed` (M3-S11-T12c), `serveTarget` (M3-S9-T01b), `planTakeover`/`takeOver` (M2-S9-T07/M2-S9-T06), a mirror read (`fetchWorkspaceHead` M3-S9-T01 or `runGit` M1-S5-T01), and the adopted output of `manamurl ls` (M3-S2-T08b, not before M4-S13 per LFC-52). None are in its Uses.
- M3-S13-T13 needs `listenOnFreePort` (M0-S1-T09) and an `E2eTarget` source or `openE2eTarget` (M1-S1-T12) if it starts its own server as proposed in question 17; neither is in Uses.
- M3-S13-T08 test needs `slotForSession` (M3-S13-T05) for the ControlPath values of links 0 and 8; this entry is added to Uses above.
- M3-S13-T05 test needs `openHostEngine` (M2-S1-T01) to get a HostEngine for the link streams; this entry is added to Uses above.
- M3-S13-T08b tests need `startTestController` (M3-S1-T08b) to seed the server that `serveController` serves; this entry is added to Uses above.
- M3-S13-T09 step 4 needs `src/cli/commands/status.ts` from M3-S2-T02, which is not in Files (question 10).
- M3-S13-T03 and M3-S13-T04 need a new `runHostCommand` failure signature that neither card's Gives nor Uses lists (question 3).

### (b) `Depends on` entries that the card's own names, files or behavior do not need

- M3-S13-T02 `Depends on: M3-S13-T01`: T02 uses no script or test file of T01; its tests use `fake-ssh.ts`, so T02 could start beside T01.
- M3-S13-T08 `Depends on: M3-S13-T07`: T08 uses only T02, T03, T04 and T05 names and creates new files `host-login.ts` and its test; it does not use `runTransfer`, `transfers` or any file changed by T07.
- M3-S13-T10 `Depends on: M3-S13-T09`: T10 uses `forgetWorkspacesOfLostHost` from M3-S12-T08 and files `lost-host.ts`/test only; it does not use `sshHint`, host login or any file changed by T09.
- M3-S13-T14 `Depends on: M3-S13-T13`: T14 uses no name or file of T13 (`remote-host.test.ts` is only a test); it can start after T12 and T11, though its acceptance check of the SSH suite waits for T13.

### (c) Files that several cards change

- `src/controller/transport/host-command.ts` (T02, T03, T04, T05, T06, T07): changes the same declarations `HostRoute`, `routeCommand` and `runHostCommand`; these are not separate lines, so the cards must run in sequence.
- `src/controller/transport/ssh-route.ts` (T02, T05, T06, T07): each card changes the same `SshRoute` declaration and `makeSshRoute`; sequence only.
- `src/controller/transport/ssh-arguments.ts` (T02, T03): T02 creates the file; T03 adds the separate constant/export `SSH_TARGET`/`parseSshTarget` and changes no existing line. Separate lines.
- `src/controller/transport/ssh-route.test.ts` (T02, T03): T03 appends test rows; separate lines (shared import header only).
- `src/controller/transport/host-engine.ts` (T05 only) and `src/controller/lifecycle/open-lifecycle.ts` (T05 only): no overlap.
- `src/controller/hosts/host-service.ts` (T02b, T09): T02b adds `sshAccess` and `productAccess`; T09 changes `sshHint` and its callers in `offlineStatus`, so different declarations, though both touch imports. Separate lines in behavior, only the import block is shared.
- `src/controller/hosts/host-service.test.ts` (T02b, T09): each card adds one separate test row; separate lines.
- `src/cli/commands/host.ts` (T08b, T09, T11): T08b creates the `host login` handler, T09 changes that same handler and adds the hint printer, T11 adds the separate `host lost` handler. T08b/T09 overlap the same lines; T11 adds separate lines.
- `src/cli/commands/host-login.test.ts` (T08b, T09): T09 appends a test; separate lines.
- `tests/e2e/ssh.test.ts` (T02b, T03, T05, T08b, T09): all cards add separate test blocks; only the import block at the top is shared.
- `src/controller/hosts/lost-host.ts` (T10, T12): both change `forgetWorkspacesOfLostHost`, and T12 wraps the store write in locks; same lines.
- `src/controller/hosts/lost-host.test.ts` (T10, T12): T12 appends one test to T10's tests; separate lines.
- `src/controller/git-flow/engine-push.ts` (T02b, T07): T02b changes the address construction and T07 wraps the push in `runTransfer`, both in `enginePush` around the same push call; sequence.
- `src/controller/transport/ssh-route.ts` and `src/controller/transport/host-command.ts` are shared by the T05/T06/T07 transfer/queue work; no other shared file changes in two cards except `scripts/e2e/sshd-start.sh`/`sshd-stop.sh` (T01 creates; T02b, T12, T13, T14 use but do not change) and `scripts/demo/m3.sh` (T12 creates; T14 changes).
