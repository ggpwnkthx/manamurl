# M3-S10 preparation

Question <k> of the preparation is Q-<k + 324> of docs/build/questions.md (Q-325 to Q-353).

## Order

### Cards that need a name, file or behavior of another card that is not in `Depends on` or `Uses`

- `M3-S10-T15b` needs the CLI behavior of `M3-S10-T13b` (`manamurl checkpoint` and `manamurl restore`) in step 6, but `M3-S10-T13b` is neither in its `Depends on` nor in its `Uses`.

### `Depends on` entries that no name, file or behavior of the card needs

- `M3-S10-T02` depends on `M3-S10-T01b`, but all its `Uses` from this sprint are from `M3-S10-T01`. `M3-S10-T01b` is only needed on the path to `M3-S10-T01`, and both cards change `src/controller/git-flow/calls.ts` in separate places.
- `M3-S10-T08` depends on `M3-S10-T05b`, but its `Uses` from this sprint are only from `M3-S10-T01`, `M3-S10-T04` and `M3-S10-T05`; it neither imports nor changes a file of `M3-S10-T05b`.
- `M3-S10-T12` depends on `M3-S10-T11`, but its `Uses` from this sprint are only from `M3-S10-T09` and `M3-S10-T09b`; it uses no name or behavior of `M3-S10-T11`, and only shares `src/supervisor/supervisor.ts` by adding separate lines.
- `M3-S10-T13` depends on `M3-S10-T12`, but it uses `M3-S10-T09`, `M3-S10-T09b`, `M3-S10-T10` and `M3-S10-T11`; it uses no name or behavior of `M3-S10-T12` and only shares `src/supervisor/supervisor.ts` and `src/shared/link/catalog.ts` by adding separate rows or handlers.
- `M3-S10-T14` depends on `M3-S10-T13`, but its only `Uses` from this sprint is from `M3-S10-T09`; it uses no checkpoint name or behavior, and only shares `src/supervisor/supervisor.ts` and `src/shared/link/catalog.ts` by adding separate rows or handlers.
- `M3-S10-T15` depends on `M3-S10-T14b`, but its only `Uses` from this sprint is `command.run` from `M3-S10-T14`; it uses no CLI name or behavior of `M3-S10-T14b`, and only shares `src/controller/server-interface/state.ts` and `src/cli/command.ts` by adding separate entries.

### Files that several cards of this sprint change

- `src/cli/command.ts` (`M3-S10-T03b`, `M3-S10-T13b`, `M3-S10-T14b`, `M3-S10-T15`): each adds a separate group of command entries to `COMMANDS`; separate lines.
- `src/cli/commands/status.ts` (`M3-S10-T02`, `M3-S10-T07`): both add output to the same `status` command function; `M3-S10-T02` adds the pull-request lines and `M3-S10-T07` adds the absent lines. They can be separate lines if the insertion points differ, but they edit the same command block.
- `src/controller/git-flow/calls.ts` (`M3-S10-T01b`, `M3-S10-T02`, `M3-S10-T03`, `M3-S10-T03b`): `M3-S10-T01b` changes the existing `workspace.publish` handler, `M3-S10-T02` and `M3-S10-T03` add new handler entries, and `M3-S10-T03b` changes the `workspace.fromIssue` handler entry that `M3-S10-T03` adds. So `M3-S10-T03` and `M3-S10-T03b` change the same lines; the others add separate entries.
- `src/controller/git-flow/lfs-client.ts` (`M3-S10-T05`, `M3-S10-T08`): `M3-S10-T05` creates the file and `M3-S10-T08` adds `uploadLfs`; separate new export/lines.
- `src/controller/git-flow/publish.ts` (`M3-S10-T01b`, `M3-S10-T08`): `M3-S10-T01b` changes the publication result/pull-request path and `M3-S10-T08` changes `publishCommit` to upload LFS data; separate functions/blocks.
- `src/controller/git-flow/send-large-data.ts` (`M3-S10-T05b`, `M3-S10-T06b`, `M3-S10-T07`): `M3-S10-T05b` creates the file; `M3-S10-T06b` and `M3-S10-T07` both change `sendLargeData` and `largeDataStep`. `M3-S10-T06b` adds submodule collection and bundles, and `M3-S10-T07` adds the total time limit and absence reporting; they touch the same two functions.
- `src/controller/server-interface/state.ts` (`M3-S10-T04b`, `M3-S10-T07`, `M3-S10-T13b`, `M3-S10-T14b`, `M3-S10-T15`): `M3-S10-T13b`, `M3-S10-T14b` and `M3-S10-T15` add separate handler maps; `M3-S10-T04b` and `M3-S10-T07` change the state output objects, separate fields but in the state handler output.
- `src/shared/api/repository.ts` (`M3-S10-T01`, `M3-S10-T03`): `M3-S10-T01` adds the repository types and `workspace.pr`, and `M3-S10-T03` adds `project.issues` and `workspace.fromIssue`; separate additions.
- `src/shared/checkpoint.ts` (`M3-S10-T09b`, `M3-S10-T11`, `M3-S10-T13`): each adds separate types, schemas or exports; separate lines.
- `src/shared/link/catalog.ts` (`M3-S10-T06`, `M3-S10-T09b`, `M3-S10-T11`, `M3-S10-T13`, `M3-S10-T14`): each adds separate rows to `LINK_CATALOG`; separate lines.
- `src/shared/records/projects.ts` (`M3-S10-T04`, `M3-S10-T05`): `M3-S10-T04` adds `ExternalAddress` and its project field, and `M3-S10-T05` adds `AbsentItem`, `AbsentCause` and the workspace `absentData` field; different schemas and separate additions.
- `src/supervisor/snapshot/checkpoint.ts` (`M3-S10-T09`, `M3-S10-T09b`, `M3-S10-T10`, `M3-S10-T12`): `M3-S10-T09b` and `M3-S10-T10` change the same `takeCheckpoint` function and its result; `M3-S10-T12` adds a separate `makeUndoPoint` export.
- `src/supervisor/supervisor.ts` (`M3-S10-T06b`, `M3-S10-T09b`, `M3-S10-T11`, `M3-S10-T12`, `M3-S10-T13`, `M3-S10-T14`): the handler rows are separate entries/lines; `M3-S10-T12` also adds the delivery and agent-signal hooks, separate lines.
- `src/testing/git-host-server.ts` (`M3-S10-T01`, `M3-S10-T05`): `M3-S10-T01` creates the server, and `M3-S10-T05` adds the LFS batch routes and the `setLfsMode` and `lfsObjects` members; separate new section and methods.
