# M3-S2 preparation

Question <k> of the preparation is Q-<k + 450> of docs/build/questions.md (Q-451 to Q-480).

## Order

### (a) Cards that need a card not in their `Depends on` or `Uses`

These pairs come from `Uses` entries whose giving card is not in `Depends on` (and not the same card):

- M3-S2-T03 needs M3-S2-T01.
- M3-S2-T04 needs M3-S2-T01.
- M3-S2-T05 needs M3-S2-T01.
- M3-S2-T06b needs M3-S2-T01, M3-S2-T04, M3-S2-T05.
- M3-S2-T07b needs M3-S2-T01, M3-S2-T05.
- M3-S2-T08b needs M3-S2-T01, M3-S2-T02, M3-S2-T04, M3-S2-T05.
- M3-S2-T09b needs M3-S2-T01, M3-S2-T04.
- M3-S2-T10c needs M3-S2-T05, M3-S2-T08b, M3-S2-T09, M3-S2-T10.
- M3-S2-T11 needs M3-S2-T01, M3-S2-T04, M3-S2-T05, M3-S2-T08b, M3-S2-T09, M3-S2-T09b.
- M3-S2-T12 needs M3-S2-T01.
- M3-S2-T14 needs M3-S2-T06 (it uses `Check`).
- M3-S2-T14b needs M3-S2-T01, M3-S2-T02, M3-S2-T04, M3-S2-T05, M3-S2-T08b, M3-S2-T13.
- M3-S2-T15 needs M3-S2-T03, M3-S2-T04, M3-S2-T08.

A behavior need that is not a `Uses` name: M3-S2-T15's demonstration runs `attach --shell` and `audit`, so it needs M3-S2-T14b in its order; M3-S2-T10c's real restart needs the supervisor `others` handler of M3-S2-T10b (already in its `Depends on`), and M3-S2-T14b's real `attach` needs the `/ws/terminal` route of M3-S2-T13b (already in its `Depends on`). M3-S2-T10 needs the link schema for `others` from question 16.

### (b) `Depends on` that no name, file or behavior of that card needs

These dependencies have no entry in `Uses` from the named card; they can be made at the same time unless a shared file in (c) forces an order:

- M3-S2-T04 depends on M3-S2-T03: no T03 name in `Uses`; both change `src/cli/commands/status.ts` (see c).
- M3-S2-T05 depends on M3-S2-T04: no T04 name in `Uses`.
- M3-S2-T06 depends on M3-S2-T05: no T05 name in `Uses`.
- M3-S2-T07 depends on M3-S2-T06: no T06 name in `Uses`; both change `src/controller/server-interface/state.ts` (see c).
- M3-S2-T07b depends on M3-S2-T06b: no T06b name in `Uses` or behavior in its steps; both add entries to `COMMANDS`.
- M3-S2-T08 depends on M3-S2-T07: no T07 name in `Uses`; both change `src/controller/server-interface/state.ts` (see c).
- M3-S2-T09 depends on M3-S2-T08: no T08 name in `Uses`; both change `src/controller/server-interface/state.ts` (see c).
- M3-S2-T09b depends on M3-S2-T08b: no T08b name in `Uses`.
- M3-S2-T10b depends on M3-S2-T10: no T10 name in `Uses`; only the shared link schema of question 16 connects them.
- M3-S2-T11 depends on M3-S2-T10c: no T10c name in `Uses`; both change `src/cli/commands/workspaces.ts` (see c).
- M3-S2-T13 depends on M3-S2-T08: it needs the file `src/controller/lifecycle/calls.ts` created by T08, but no T08 name or behavior; both change that file (see c).
- M3-S2-T13b depends on M3-S2-T09: no T09 name in `Uses` or behavior in its steps.
- M3-S2-T14 depends on M3-S2-T10 and M3-S2-T13: no T10 or T13 name in `Uses`; it needs their files `calls.ts` and `workspaces.ts` to exist, but both are already created by T08; both T10 and T13 change `calls.ts` (see c).
- M3-S2-T14b depends on M3-S2-T10c: no T10c name in `Uses`; it shares `workspaces.ts` and `tests/e2e/command-line.test.ts` with T10c (see c). It needs M3-S2-T13b behavior (the route) and T14 behavior (`workspace.audit`), which are in `Uses`/`Depends on`.
- M3-S2-T15 depends on M3-S2-T11 and M3-S2-T12: no T11 or T12 name in `Uses`. T15's `rm demo --froce` step only exercises an unknown option, and no T12 function is named in the script. It needs M3-S2-T14b behavior as noted in (a).

### (c) Files changed by several cards of this sprint

Separate lines (each card adds its own entry, test or export; can be merged in parallel):

- `src/cli/commands/serve.test.ts`: T02 creates the tests; T02b adds new test blocks at the end (only the import lines may overlap).
- `src/cli/commands/workspaces.test.ts`: T08b creates; T10c appends new test blocks (imports/helpers may overlap).
- `src/controller/lifecycle/calls.test.ts`: T08 creates; T10, T13 and T14 append separate test blocks (imports/helpers may overlap).
- `src/controller/lifecycle/calls.ts`: T08 creates; T10, T13 and T14 add separate handlers/functions and map entries; only the handler-map block may touch the same lines.
- `src/shared/api/workspaces.ts`: T08 creates; T10, T11 and T14 add separate method definitions, schemas and exports.
- `src/cli/commands/serve.ts`: T02 creates; T02b adds a new command entry and its imports; T03 changes the server start behavior in the same file, so T02b and T03 may touch different lines but T02/T03 do not.
- `src/testing/run-cli.ts`: T01 creates `runCli`; T02 adds `startServe` and its imports as separate lines.

Same lines (these cards change the same declaration or body and need an order):

- `src/cli/command.ts`: T02, T06b, T07b and T08b each add to the same `COMMANDS` list/imports; T04 changes `runCommand` and its error handling (lines T01 created).
- `src/cli/commands/status.ts`: T02, T02b, T03 and T04 change the same status output/connection body (T02b adds a line below the tables, T03 changes connection, T04 replaces output).
- `src/cli/main.ts`: T01 creates the context and `runCommand` call; T03 changes its `connect` to `connectToServer`.
- `src/cli/output.ts`: T04 creates the file; T12 changes `table` and error printing in place.
- `src/cli/server-connection.ts`: T02 creates; T03 changes `connectToServer` body; T15 wraps its returned client with `withRepeats` in the same function.
- `src/cli/commands/workspaces.ts`: T08b creates `WORKSPACE_COMMANDS`; T10c adds commands to it; T11 and T14b both change the `WORKSPACE_COMMANDS` list to include their new lists.
- `src/controller/server-interface/state.ts`: T06, T07, T08 and T09 all edit `productHandlers` to add their handler map and T08 edits `workspaceObject`.
- `tests/e2e/command-line.test.ts`: T08b creates the file and setup; T10c and T14b append tests but may touch the shared setup/import lines.
