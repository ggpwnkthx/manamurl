# M3-S2 questions

## M3-S2 question 1 The placeholder `function-not-available` message of `status` is not given

- Task: M3-S2-T01
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T01 step 7
- Quote: "Its `run` gives `commandFailure(\"function-not-available\", ...)` until M3-S2-T02."
- Problem: `commandFailure` takes `what` and `cause` as required text, but the card gives neither for the temporary `status` command. The implementer must invent user-visible text that no specification or source gives.
- Options: (a) give the exact `what` and `cause` for this temporary result (b) state that the temporary result may use a fixed pair of texts chosen by the implementer
- Proposal: a, because the result is printed to a person and every other failure in the sprint has fixed text.
- Evidence: none
- Status: open

## M3-S2 question 2 The CLI-created errors of `resultOf` and `messageResult` do not give all fields

- Task: M3-S2-T04
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T04 steps 1, 5 and 6
- Quote: "`failed` gives a failure with `The message did not go to the agent.` and the cause. `maybe` gives not known with `It is not known if the message arrived.` and the next step `Look at the terminal before a new try.`"
- Problem: `CommandResult` for failure and not known holds an `ApiError`, which needs `code`, `what`, `cause`, `next` and `request`. The card gives some sentences and the cause but not which field holds each, not the code, not the cause of `maybe`, and not the `request`; step 1 likewise leaves `what` and `request` of the `resultOf` not-known error open.
- Options: (a) give the exact `code`, `what`, `cause`, `next` and `request` for `resultOf` not known and for `messageResult` failed and maybe (b) name a rule that copies these values from `Delivery` and `NEXT_STEP`
- Proposal: a, because the JSON error is part of the program output and the card fixes every other printed text.
- Evidence: none
- Status: open

## M3-S2 question 3 `readRepository` cannot tell an absent origin from another `unknown` of `runGit`

- Task: M3-S2-T05
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T05 steps 3 and 4
- Quote: "An origin that git does not have leaves the field out." and "Each other refusal, an absent git program and an `unknown` result give `failure(\"git-failed\", ...)`."
- Problem: In the source `runGit` in `src/controller/git-flow/run-git.ts`, `git config --get remote.origin.url` in a repository without that key exits with code 1 and empty standard error, which `classifyExit` turns into `unknown(\"error_text_not_known\", ...)`. Step 3 says to leave the field out for that case while step 4 says every `unknown` gives `git-failed`; the card does not give the rule that separates them.
- Options: (a) treat an `unknown` from `config --get remote.origin.url` with empty `externalText` as an absent origin, and every other `unknown` as `git-failed` (b) call a different git command or read `.git/config` for the origin
- Proposal: a, because it keeps the two commands that the card names and the only error that git gives for an absent key has an empty error text.
- Evidence: `src/controller/git-flow/run-git.ts` `classifyExit` returns `unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, stderr)` for a non-zero exit whose stderr has no refused or connection text.
- Status: open

## M3-S2 question 4 The message texts of `selectProject`, `selectHost` and `readRepository` are not given

- Task: M3-S2-T05
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T05 steps 2 and 4
- Quote: "Export `selectProject` and `selectHost`. Step 1: the identifier or the full name. Step 2: the full name without a difference between capital and small letters." and "Each other refusal, an absent git program and an `unknown` result give `failure(\"git-failed\", ...)`."
- Problem: The failure outcomes of `selectProject` and `selectHost` need a `.message`, and the `git-failed` failure needs its message, but the card gives exact texts only for `selectWorkspace` and `ask-for-project`. The command-line selection section does not give the other texts.
- Options: (a) give the exact absent and ambiguous texts for project and host and the text of `git-failed` (b) give a template for each kind
- Proposal: a, because `selectionFailure` prints the message to the person and the three selectors should agree in form.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-02.md --warnings` prints WARNING [failure-text] at M3-S2-T05 step 4.
- Status: open

## M3-S2 question 5 The mapping and labels of the five `host.probe` checks are not given

- Task: M3-S2-T06
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T06 step 5
- Quote: "`host.probe` calls `examine` and gives five checks in this sequence: `engine`, `seccomp`, `user-namespaces`, `control-groups` and `processor`. A fact that is known and good is `ok`, one that is known and bad is `fail`, and one that is not known is `not known` with its cause."
- Problem: The card gives the identifiers but not the `label` text of each `Check`, not which field of `HostFacts` gives each check, and not which value is good or bad. `HostFacts` in `src/controller/hosts/examination.ts` has no control-groups fact, so `control-groups` cannot be mapped without choosing a rule.
- Options: (a) give for each of the five checks the label, the fact path and the good and bad values (b) give a rule from the table 16 `HostFacts` fields to the five checks, with the label text
- Proposal: a, because the check result is shown to a person and compared by later tests.
- Evidence: `src/controller/hosts/examination.ts` `HostFacts` has `engine` and `system` fields, and `src/controller/hosts/system-facts.ts` has no control-groups field.
- Status: open

## M3-S2 question 6 The `function-not-available` error of `host.probe --deep` has no message text

- Task: M3-S2-T06
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T06 step 6
- Quote: "`deep: true` gives `failure(\"function-not-available\", ...)` until M6-S4."
- Problem: A failure needs its message text, and neither the card nor the host specifications give it for the temporary deep-probe answer.
- Options: (a) give the exact message text (b) state that the temporary failure may use a fixed text chosen by the implementer
- Proposal: a, because the text is printed to a person and the check flags the elided text.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-02.md --warnings` prints WARNING [failure-text] at M3-S2-T06 step 6.
- Status: open

## M3-S2 question 7 The placeholder `function-not-available` results of `doctor --deep` and `host login` have no message text

- Task: M3-S2-T06b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T06b step 7
- Quote: "`doctor --deep` and `host login` are in the help and give `commandFailure(\"function-not-available\", ...)`."
- Problem: `commandFailure` takes `what` and `cause`, but the card gives neither text for these two temporary commands, and no specification gives them.
- Options: (a) give the exact `what` and `cause` for each of the two commands (b) state that the temporary results may use fixed texts chosen by the implementer
- Proposal: a, because both results are shown to a person and help text does not decide the error text.
- Evidence: none
- Status: open

## M3-S2 question 8 The usage text of `host set` without an option is not given

- Task: M3-S2-T06b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T06b step 3
- Quote: "Without an option, it is a usage failure."
- Problem: The `validate` function of `CommandSpec` returns the usage message, and the card does not give its text. The command-line specification gives no text for this case.
- Options: (a) give the exact usage message (b) state that the generic message of `parseCommand` is used
- Proposal: a, because the command line prints this text on standard error for CLI-6.
- Evidence: none
- Status: open

## M3-S2 question 9 No card gives the types `Egress` and `Limits`

- Task: M3-S2-T07
- Kind: cards disagree
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T07 Gives `project.add`, M3-S2-T08 Gives `workspace.create`, M3-S2-T15 Uses `workspace.create`; docs/build/m3-agent/sprint-01.md M3-S1-T10 Gives `Project`
- Quote: "`project.add({ source: string; name?: string; host?: string; harness?: string; egress?: Egress }): Project`" and "`workspace.create({ ...; egress?: Egress; limits?: Limits }): Workspace`"
- Problem: The signatures use the types `Egress` and `Limits` of table 16, but no card lists them in `Gives`; `plan.py verify` reports both as `NOT FOUND`. M3-S1-T10 creates `src/shared/api/state.ts` with the types of table 16, but its Gives name only `Host`, `Project`, `Workspace`, `AgentStatus` and `TerminalInfo`.
- Options: (a) M3-S1-T10 exports the schemas and types `Egress` and `Limits` from `src/shared/api/state.ts` (b) M3-S2-T07 defines and exports `Egress` and M3-S2-T08 defines and exports `Limits` in their new API files
- Proposal: a, because both types belong to table 16 and are nested fields of `Project`, which M3-S1-T10 already owns.
- Evidence: `python3 docs/build/tools/plan.py verify M3-S2` prints `NOT FOUND Egress` and `NOT FOUND Limits`.
- Status: open

## M3-S2 question 10 Table 1 gives `--source` for `project set`, but `PROJECT_SETTINGS` has no source setting

- Task: M3-S2-T07b
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T07b steps 4 to 6 and test `CLI-12: each setting of table 1 has its option`; docs/specs/controller/projects.md table 1; src/shared/project-settings.ts
- Quote: "The test reads the options of table 1 in \"docs/specs/controller/projects.md\". `project set` has exactly these options and `--json`" and "`project set <project> <options>` has the options of `PROJECT_SETTINGS`"
- Problem: Table 1 has twenty settings including `Source address` with option `--source`, while `PROJECT_SETTINGS` and `ProjectSettingKey` in the source have nineteen entries and no source; step 4 builds the options from `PROJECT_SETTINGS` and step 4 sends the patch through `PROJECT_FIELDS`, which has a key only for each entry of `PROJECT_SETTINGS`.
- Options: (a) omit `--source` from the test and state that `project set` has the options of `PROJECT_SETTINGS` (b) add a source option that sends `project.update` with `source` in the patch and define its validation (c) add a separate source-change path to this card
- Proposal: a, because the source already has the separate `setSource` operation and no setting key for source; changing source is not a project setting patch in the present service.
- Evidence: `grep -n 'option: "' src/shared/project-settings.ts` prints 19 options and none is `--source`.
- Status: open

## M3-S2 question 11 The usage texts of `project add` and `project set` are not given

- Task: M3-S2-T07b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T07b steps 2, 5 and 6
- Quote: "Another value is a usage failure." and "a text that is not a number is a usage failure." and "`project set` without an option is a usage failure."
- Problem: The command's `validate` function returns these usage messages, and the card gives none of their texts; the command-line specification gives no exact texts for these cases.
- Options: (a) give the exact message for each case (invalid network mode, non-number, no option) (b) give one template for all three
- Proposal: a, because each is printed on standard error for CLI-6 and names the incorrect part.
- Evidence: none
- Status: open

## M3-S2 question 12 A given `id` cannot be stored through `createWorkspaceRecord`, which `Files` does not name

- Task: M3-S2-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T08 step 3 and Files
- Quote: "A given `id` is the identifier of the workspace; without it, `makeWorkspaceRecord` makes one as before. `makeWorkspaceRecord` stores it as `operationId`, and `clock.now()` as `createdAt`, in the transaction that makes the record. It stays the only function that makes a record."
- Problem: The source `createWorkspaceRecord` in `src/controller/data-model/create.ts` refuses a record that has an `id` and always reserves a new identifier. The card requires `makeWorkspaceRecord` to use a given `id` and to keep the transaction as the only maker of a record, but its Files line does not include `src/controller/data-model/create.ts` and does not say how a given identifier is made unique.
- Options: (a) permit the change of `src/controller/data-model/create.ts` so `createWorkspaceRecord` accepts an optional given `id`, checks that it is unused, and keeps the transaction (b) remove the given `id` from `CreateInput` and create the workspace under a new identifier only
- Proposal: a, because `CreateInput` in `Gives` already has `id` and a later card uses it, while the identifier check belongs in the transaction that already reserves an identifier.
- Evidence: `src/controller/data-model/create.ts` line 36 returns `failure("invalid", "workspace: an identifier must not be given")` when `record` has `id`.
- Status: open

## M3-S2 question 13 The placeholder `function-not-available` result of `model` has no message text

- Task: M3-S2-T08b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T08b step 5
- Quote: "`model` is in the help and gives `commandFailure(\"function-not-available\", ...)` until M5-S7."
- Problem: `commandFailure` needs `what` and `cause`, and the card gives neither for the temporary `model` command.
- Options: (a) give the exact `what` and `cause` (b) state that the temporary result may use fixed texts chosen by the implementer
- Proposal: a, because the result is shown to a person and this matches the other temporary command results.
- Evidence: none
- Status: open

## M3-S2 question 14 The usage text of an empty task in `new` is not given

- Task: M3-S2-T08b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T08b step 2
- Quote: "An empty task is a usage failure."
- Problem: The `validate` function of `CommandSpec` returns the message text, and the card gives no text for an empty task.
- Options: (a) give the exact usage message (b) state that the generic message of `parseCommand` is used
- Proposal: a, because the text is printed on standard error for CLI-6.
- Evidence: none
- Status: open

## M3-S2 question 15 `confirmResult` has no `what` text and no full error for its refused and other failures

- Task: M3-S2-T09b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T09b step 5
- Quote: "`waits` gives a wait (exit code 3) with the message as its text, `refused` a `commandFailure` with `confirmation-necessary`, and each other result goes through `resultOf`."
- Problem: `commandFailure` needs `what` and `cause`, and `resultOf` needs a `what` string, which `confirmResult` does not receive. The card also does not give the `data` of the wait result, and `readEffect` returns an `Outcome` without the server `error`, so a failure passed to `resultOf` has no `ApiError` to keep unless the card gives the fields.
- Options: (a) give the exact `what`, `cause`, `code` and `next` for `refused` and for other failures, and the `data` of `waits` (b) add the `what` and `error` as parameters to `confirmResult`
- Proposal: a, because the CLI prints these texts and the server `ApiError` should stay the source of the code and next step where it exists.
- Evidence: none
- Status: open

## M3-S2 question 16 The link message `others` has no schemas and no card may change the catalog

- Task: M3-S2-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10 step 1 and M3-S2-T10b step 5; src/shared/link/catalog.ts row `others`; src/shared/link/session.ts
- Quote: "It sends the link request `others` and gives its `processes`. An answer without this list is `unknown(\"bad_answer\", ...)`."
- Problem: The catalog entry `others` in `src/shared/link/catalog.ts` is still `makeEntry(\"controller\", 10, \"read\")`, so its params and answer are `notReady`. `LinkSession` refuses a request when `answer === notReady` and refuses a handler when `params === notReady`, and neither T10 nor T10b names `src/shared/link/catalog.ts` or `src/shared/link/schemas.ts` in `Files`. The card also gives no message text for the `bad_answer` unknown.
- Options: (a) let T10 or T10b change `src/shared/link/catalog.ts` and `src/shared/link/schemas.ts`: params `{}` and answer `{ processes: string[]; drafts: string[] }`, and give the exact `bad_answer` message text (b) name another place that defines the link schemas
- Proposal: a, because M2-S5-T05 states that the sprint which makes an operation writes its schemas, and the test `CLI-18: a renew needs the present effect` needs the answer to pass `LinkSession`.
- Evidence: `src/shared/link/session.ts` line 312 refuses when `entry.answer === notReady`, and `src/shared/link/catalog.ts` line 189 has `others: makeEntry("controller", 10, "read")`.
- Status: open

## M3-S2 question 17 `archivedAt` has no stored field, no writer and no named file change

- Task: M3-S2-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10 tests `LFC-57` and `LFC-56`, M3-S2-T08b step 4; src/shared/records/projects.ts; src/controller/lifecycle/marks.ts; docs/specs/interfaces/server-interface.md table 16 row `Workspace`
- Quote: "`workspace.archive` gives a `Workspace` with `archivedAt`" and "`ls` leaves out each workspace with `archivedAt`."
- Problem: The workspace record stores only the boolean `archived`; there is no `archivedAt` field in `WorkspaceRecord`, and `archiveWorkspace` sets only `archived: true`. T10's `Files` line does not include `src/shared/records/projects.ts`, `src/controller/lifecycle/marks.ts` or `src/controller/server-interface/state.ts`, so no card can store or emit the time that table 16 and the tests require.
- Options: (a) T10 adds optional `archivedAt` to the workspace record, sets `clock.now()` in `archiveWorkspace` and removes it in `unarchiveWorkspace`, and `workspaceObject` outputs it (b) derive `archivedAt` from another existing field
- Proposal: a, because table 16 gives the field as `Time` and the archive and unarchive calls are where it starts and ends.
- Evidence: `src/shared/records/projects.ts` line 52 has `archived: z.boolean()` and no `archivedAt`; `src/controller/lifecycle/marks.ts` sets only `archived: true` and `archived: false`.
- Status: open

## M3-S2 question 18 The container items of the `workspace.renew` effect are not defined

- Task: M3-S2-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10 step 6
- Quote: "Register the effect of `workspace.renew` with `controller.effects.register`: one item `container` with `replace` for each container of the workspace, and one item `process` with `stop` for each text of `processesThatEnd` on the link of `linkToWorkspace`."
- Problem: The card does not say where the containers of the workspace are read, which containers count (running only, main, gate, engine), what `id` and `name` each `EffectItem` has, or what the effect is when the container list is not known. `WorkspaceView` has no container list and `HostService.status` gives `Known<ContainerData[]>` only for the whole host.
- Options: (a) use the known container list of `controller.hosts.status(record.hostId)` and take each container whose label `manamurl.workspace` is the workspace identifier, with `id` the container identifier and `name` its name; if the list is not known, the effect is not known (b) derive the names from `workspaceNames` and inspect them
- Proposal: a, because the host container list already carries the labels needed to select one workspace's containers and gives a `Known` value with its cause.
- Evidence: `src/controller/lifecycle/workspace-view.ts` `WorkspaceView` has no container field; `src/controller/engine-results/container-list.ts` `ContainerData` has `id`, `name` and `labels`.
- Status: open

## M3-S2 question 19 The message text when the process directory is not readable is not given

- Task: M3-S2-T10b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10b step 4
- Quote: "If the directory is not readable, give `unknown(\"no_answer\", ...)`, never an empty list."
- Problem: `unknown` needs its message text, and the card gives no text. It also does not say whether a read error other than an absent directory, for example a permission error, gives the same unknown or is left out per process.
- Options: (a) give the exact message text and say which directory errors give `unknown("no_answer", ...)` (b) reuse the text of `CAUSE_TEXT.no_answer`
- Proposal: a, because the message is shown and the difference between an unreadable directory and a process that ends during its read matters for the `never an empty list` rule.
- Evidence: none
- Status: open

## M3-S2 question 20 The "newest agent terminal" and the value of `Terminals.pid` are not defined

- Task: M3-S2-T10b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10b step 6 and Gives `Terminals.pid`
- Quote: "with a function that calls `pid` of `Terminals` for the newest terminal that is `agent` or starts with `agent-`."
- Problem: `Terminals.list()` returns the terminals of the map with `terminal`, `generation`, state and exit code, but the card does not say how the newest terminal is chosen among `agent` and `agent-...` terminals, nor what `pid(terminal)` returns for an absent or ended terminal.
- Options: (a) choose the matching terminal with the highest `generation`, and `pid(terminal)` returns the process identifier of a running terminal or `undefined` for an absent or ended one (b) choose the last matching entry of `list()`
- Proposal: a, because `generation` increases at each open of the same terminal and a dead pid must not be reported.
- Evidence: `src/supervisor/terminals.ts` `TerminalDetails` has `generation` and `state`, and `TerminalRecord` has `process`.
- Status: open

## M3-S2 question 21 `restart` has no success text and no result for failures other than `effect-changed`

- Task: M3-S2-T10c
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10c steps 2 to 4
- Quote: "Without an item of the kind `process`, send `workspace.renew` with the effect at once." and "After the error `effect-changed`, call `readEffect` and `showEffect` again and end with the failure."
- Problem: Step 1 gives the success texts of `stop`, `start`, `archive` and `unarchive`, but the card gives no success text for `restart`. It also does not say what `restart` returns when `readEffect` gives a failure or unknown, or when `workspace.renew` gives a failure or unknown other than `effect-changed`.
- Options: (a) give the success text of `restart` and say that a `readEffect` failure or unknown and each other `workspace.renew` failure or unknown are returned as the failure/not-known result through the usual error form (b) give another exact set of results
- Proposal: a, because the other transitions print a text that names the workspace and all other commands in the sprint return the server error in the usual form.
- Evidence: none
- Status: open

## M3-S2 question 22 The `loss-not-confirmed` failure and the other result paths of `rm` do not give their fields

- Task: M3-S2-T11
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T11 steps 3 to 6
- Quote: "With a loss and without `--force`, call `showEffect` and give a failure with the code `loss-not-confirmed` and the next step `Use --force to confirm this loss.` Send no removal."
- Problem: A failure result holds an `ApiError`, and the card gives the code and next step but not the `what`, `cause` or `request`. It also does not say what `rm` returns when `readEffect` gives a failure or unknown, when `confirmEffect` in step 3 gives a result other than success, or when the `workspace.remove` call fails or is not known.
- Options: (a) give the exact `what`, `cause` and `request` of the `loss-not-confirmed` failure and state that the other failures and unknowns use the usual error form (b) give another exact mapping for each path
- Proposal: a, because the card fixes the next step and the command-line rules say each error prints its cause and next step.
- Evidence: none
- Status: open

## M3-S2 question 23 The message texts of the `readSecretValue` failures are not given

- Task: M3-S2-T12
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T12 steps 1 and 2
- Quote: "`Ctrl-C` gives `failure(\"interrupted\", ...)`." and "An empty value gives `failure(\"empty\", ...)`."
- Problem: Both failures need their message text, and neither the card nor the command-line specification gives the text of `interrupted` or `empty`.
- Options: (a) give the exact message text of both failures (b) state that the text of `parseSecret` is reused for `empty` and give only `interrupted`
- Proposal: a, because the check flags both elided texts and a person can see them on standard error.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-02.md --warnings` prints WARNING [failure-text] at M3-S2-T12 steps 1 and 2.
- Status: open

## M3-S2 question 24 The `unknown` result of `terminal.shell` without an open link has no cause or message

- Task: M3-S2-T13
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T13 step 5
- Quote: "`examine` looks for this terminal in `terminals()` of `statusOf`, and gives `ABSENT` without it. Without an open link, it gives `unknown`."
- Problem: An `unknown` outcome needs its cause and message, and the card gives neither when `statusOf` is absent because no link is open. It also does not say whether the `TerminalInfo` of a found terminal is built only from `TerminalDetails` or from the method result.
- Options: (a) give `unknown("no_answer", <message>)` with the exact message, for example the message of `linkToWorkspace`, and say that a found terminal gives `TerminalInfo` with `id` the terminal, title `Shell`, kind `shell`, its cols and rows, `running` from the state and `exitCode` when it is not null (b) give another exact unknown and mapping
- Proposal: a, because the method's `unanswered` code is `workspace-no-answer` and `statusOf` is absent exactly when `linkToWorkspace` has no open link.
- Evidence: none
- Status: open

## M3-S2 question 25 The close reasons of the terminal socket are not given

- Task: M3-S2-T13b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T13b steps 2 and 3
- Quote: "close the socket with the code 1008 and the cause." and "`onLinkClosed` and an answer other than `success` close with 1011."
- Problem: `ServerSocket.close(code, reason)` needs a reason text, and the card gives none for the 1008 refusal, for the 1011 close, or for the close with 1000 after `ended`. The tests check the codes, so the exact reason text is undecided.
- Options: (a) give the exact reason text for each close (b) state that the reason is the message of the failure or an empty text where there is none
- Proposal: a, because the reason can be shown by the client and the card states "and the cause" as if it were decided.
- Evidence: none
- Status: open

## M3-S2 question 26 `ServeOptions` has no `sockets` field, although T13b must register a socket route with it

- Task: M3-S2-T13b
- Kind: cards disagree
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T13b step 1; docs/build/m3-agent/sprint-01.md M3-S1-T02 Gives `ServeOptions` and M3-S1-T07 Gives `ServerOptions`; src/server/serve.ts (to be created)
- Quote: "Register it in `serveController` with the option `sockets`."
- Problem: M3-S1-T02 gives `ServeOptions = { address?: string; port?: number; encryptedRoute?: boolean }`, and no card adds `sockets` to it; only `ServerOptions` in M3-S1-T07 has `sockets?: SocketRoutes`. T13b may change `src/server/serve.ts`, but its Gives line does not name a changed `ServeOptions`.
- Options: (a) T13b adds `sockets?: SocketRoutes` to `ServeOptions` in `src/server/serve.ts` and passes it to `startServer` (b) `terminalRoute` is registered another way without changing `ServeOptions`
- Proposal: a, because `/ws/terminal` must be served by the server that `serveController` starts and `ServerOptions` already accepts `sockets`.
- Evidence: `docs/build/m3-agent/sprint-01.md` lines 110 and 420 give the two types, and only `ServerOptions` has `sockets`.
- Status: open

## M3-S2 question 27 `auditWorkspace` has no target list to audit

- Task: M3-S2-T14
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T14 step 2 and Gives `auditWorkspace`
- Quote: "move the body of the step `audit` into the exported function `auditWorkspace`."
- Problem: The existing `audit` step gets `context.targets` from the preceding start steps, but `auditWorkspace(deps, workspaceId)` has no `StartContext`, and the card does not say how it obtains the list of containers to audit for a running workspace. `StartContext.targets` is not stored.
- Options: (a) build the targets from the workspace record as the start does: `workspace` for `workspaceNames(workspaceId).main`, `egress` for `gate` when `networkMode` is not `open`, and `engine` for `engine` when `nested` is true (b) read the existing containers from the engine labels and map their roles
- Proposal: a, because `makeWorkspaceRecord` and `createWorkspaceObjects` already determine the containers from `startSettings.networkMode` and `nested`, and the test bench uses `networkMode: "open"`.
- Evidence: `src/controller/lifecycle/start.ts` `StartContext.targets` is set only inside a running start; `src/controller/lifecycle/start-steps.ts` `runAudit` reads it; `auditWorkspace` has no such parameter.
- Status: open

## M3-S2 question 28 The message of the `state-not-permitted` failure of `workspace.audit` is not given

- Task: M3-S2-T14
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T14 step 3
- Quote: "It works only for the stored state `running`; each other state gives `state-not-permitted`."
- Problem: The handler must return a failure with reason `state-not-permitted`, and the card gives no message text for it. It also does not say what happens when the workspace record is absent.
- Options: (a) give the exact message text for a state that is not `running` and state that an absent workspace gives `object-not-known` (b) return `object-not-known` for an absent workspace and give the state refusal message
- Proposal: a, because the test checks only `state-not-permitted` on `stopped` and an absent workspace is not one of the other states.
- Evidence: none
- Status: open

## M3-S2 question 29 `attach` and `audit` leave their success and error fields open

- Task: M3-S2-T14b
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T14b steps 4, 5 and 6
- Quote: "The byte 0x1C (`Ctrl-\\`) ends only the connection: do not send it, and give a success." and "A check with `fail` makes the result a failure with `audit-failed`; else a check with `not known` makes it not known."
- Problem: `attach` success needs its `text`/`data` when `Ctrl-\\` ends the connection, and `ended` has an optional `exitCode` so the text is open when it is absent. The not-known result for a broken connection gives the sentence `The connection ended. The program in the workspace continues.` but not its `what`, `cause`, `code`, `next` or `request`. For `audit`, the failure with `audit-failed` and the not-known result need their `what`, `cause`, `code`, `next`, `request` and success text/data, while the table only fixes the rows.
- Options: (a) give the exact result text/data and all `ApiError` fields for each of these results (b) give a rule that uses `NEXT_STEP` and the printed table text
- Proposal: a, because these are user-visible CLI results and `CommandResult` stores full error fields.
- Evidence: none
- Status: open

## M3-S2 question 30 The demo script's background server and engine cleanup are not specified

- Task: M3-S2-T15
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T15 steps 5 to 7
- Quote: "Step 2 runs `serve --port 0` in the background and `status`." and "remove the containers, volumes and networks with the label `manamurl.workspace=<id of demo>`, stop the server, delete the directory"
- Problem: The card says the script uses `runProgram` for `dist/manamurl`, but `runProgram` waits for the program to end, so the card does not say how the background server is started and stopped. It also does not say which engine command removes the labelled objects (podman or the engine selected for the local host) or how the script learns the identifier of `demo` for the filter label.
- Options: (a) start the server with `Bun.spawn`, stop it with `SIGTERM`, find the identifier from `ls --json`, and use `podman` for the labelled cleanup (b) give another exact mechanism and engine selection
- Proposal: a, because the prerequisites name `podman`, the Done when check uses `podman ps -a --filter label=manamurl.managed=1`, and `ls --json` returns the workspace identifier.
- Evidence: `src/testing/run-program.ts` returns only after the process exits, so it cannot wrap a background server.
- Status: open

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
