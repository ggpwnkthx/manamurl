# Open questions from the preparation of M2-S7

## M2-S7-T01b: the unknown result of WorkspaceLinks.connect has no exact message and a down link before open is not handled

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T01b step 2
- Quote: "Without this state in 60000 ms (addition to the specification), or at the state `refused`, it gives `unknown(\"no_answer\", <cause>)` and closes the link."
- Problem: The card gives a placeholder for the message of `no_answer` and does not say what `connect` does when the link goes to `down` before it reaches `open` (for example after the 30 second hello limit of `WorkspaceLink`). Fact 9 requires the exact message text and fact 10 the handling of each result.
- Options: (a) use `unknown("no_answer", "The supervisor did not answer the hello request.")` for the 60000 ms limit, the cause of the link status for `refused` and for `down`, and close the link in each case (b) another exact text and mapping
- Proposal: a, because the same sentence covers both the timeout and a refused link, and the link status already has a cause for a refused or down link.
- Evidence: step 2 has `<cause>`; `src/controller/transport/workspace-link.ts` changes to `down` at its 30 second hello limit before the 60000 ms limit of this card.

## M2-S7-T01b: the cleaning and length limit of a link end cause are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T01b step 3
- Quote: "`onEnd` gets a link that went from `open` to `down`, with the cause cleaned through `stripControlCharacters(outsideText(cause, \"service\"))` and cut at 64 characters."
- Problem: The card now cuts the cause, but the number 64 is taken from the transport helpers and not decided by a requirement or the source for lifecycle callbacks. An answer is needed for one exact limit.
- Options: (a) keep 64 characters, as `workspace-link.ts`, `terminal-attachment.ts`, `terminal-input.ts` and `snapshot-watch.ts` use for service text (b) another exact limit
- Proposal: a, because one service-text limit in the controller avoids different lengths for the same supervisor text.
- Evidence: the four transport files use `SERVICE_TEXT_LIMIT = 64`; no specification gives a limit for this callback.

## M2-S7-T02: the store failures, absent record and messages of changeState and updateWorkspace are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T02 steps 2 and 4, signatures of changeState and updateWorkspace
- Quote: "In one transaction, read the record and write the new state with `more`." / "Export `updateWorkspace` for each other field. It keeps the present state, whatever the function gives."
- Problem: Both signatures have `not_saved`, and updateWorkspace has `absent`, but the card gives neither the exact message for these failures nor what each function does when the store transaction gives an `unknown` result or (for changeState) when the record is absent. Fact 9 and fact 10 require these.
- Options: (a) a missing record gives `failure("absent", "There is no workspace <id>.")`, every `failure` or `unknown` of the store transaction gives `failure("not_saved", <result.message>)`, and changeState maps an absent record to `failure("not_permitted", "<transition> is not permitted from none.")` (b) another exact mapping and messages
- Proposal: a, because it uses the store message like refresh.ts and host-service.ts do and names the absent state as the table does (`none`).
- Evidence: steps 2 and 4 name only the reasons; `src/controller/store/store.ts` can return `unknown` for a timed-out write and `failure` for every StoreRefusal.

## M2-S7-T02: WorkspaceLocks.abort with no running sequence has no given result or wait

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T02 step 5
- Quote: "`abort` ends the signal of this sequence with `cause` as its reason, and resolves when it left the lock."
- Problem: The card does not say what abort does when the workspace has no sequence in the lock or when a different sequence holds the lock, and whether it waits for that sequence. M2-S7-T12 calls abort for each busy workspace, but the signature is usable in other cases.
- Options: (a) when no sequence holds the lock, abort resolves at once and does nothing; when a sequence holds it, abort aborts that signal and resolves when its work has finished and the lock is free (b) another exact behavior
- Proposal: a, because it is the safe idempotent behavior for a stop path that runs after checking busy.
- Evidence: step 5 names only the case with a sequence; WorkspaceLocks.abort returns Promise<void>.

## M2-S7-T02b: the check and result for an explicit base commit are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T02b steps 2 and 6 and the test `GIT-5: a given commit is the base`
- Quote: "With `base` in the input, a commit that the mirror has already, do not call it: `base` is the base commit." / "With 40 zeros as `base`, the result is a `failure`, and the store has no new workspace."
- Problem: The card does not give the command that checks whether the mirror has the commit, nor the failure reason and message when it does not, and step 6 says "give its result" without saying whether that is the result of keepBase or of the delete transaction.
- Options: (a) check with `runGit(deps.clock, { directory: mirror, args: ["cat-file", "-e", `<base>^{commit}`] })` or the same through the mirror; an absent commit gives `failure("no_base_commit", "The base commit <base> is not in the mirror.")` and no record; on a keepBase failure delete the record and give the keepBase result unless the delete itself fails, then give the delete failure (b) another command, reason and message
- Proposal: a, because `no_base_commit` is the reason baseForStart already uses, and keeping the cause of the failed reference write is more useful than the delete result.
- Evidence: step 2 names only "a commit that the mirror has already"; line Gives has no reason for an absent explicit base; step 6 has an ambiguous "its result".

## M2-S7-T03: readMain gives no bad_answer text and does not say how State.FinishedAt becomes MainEnd.endedAt

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T03 step 1 and Gives MainEnd
- Quote: "`State.Running` gives `running` or `stopped`, with `State.ExitCode`, `State.OOMKilled` and `State.FinishedAt` in `end`. A report without `State.Running` gives `unknown(\"bad_answer\", ...)`."
- Problem: The card gives no exact message for bad_answer, does not say how the time text `State.FinishedAt` becomes the number `MainEnd.endedAt`, and does not say what happens when `State.ExitCode` or `State.OOMKilled` has the wrong type or `State.FinishedAt` is absent or unparseable.
- Options: (a) use `unknown("bad_answer", "The inspect report of the main container is not correct.")`, read `State.ExitCode` as an integer or null, `State.OOMKilled` as a boolean and `State.FinishedAt` as an ISO time through `Date.parse` with 0 for an absent or zero time; a bad field gives that unknown (b) another message and parsing rules
- Proposal: a, because the engine returns an ISO string in `State.FinishedAt` and `MainEnd` uses milliseconds of the controller clock, and one fixed report message matches existing inspect texts.
- Evidence: `MainEnd` has `endedAt: number`; step 1 names `State.FinishedAt` and has `...` for bad_answer; no source file reads `State.FinishedAt` yet.

## M2-S7-T03: readBeforeStart gives no cause or message for its unknown results and no handling of an invalid terminals value

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T03 step 2
- Quote: "For `running`, call `links.connect`. The terminal `AGENT_TERMINAL` with the state `running` in its answer gives `agent: \"running\"`. A read or a `connect` without a success gives `unknown`. No part of the answer was checked before: `terminals` that is not a list gives `unknown`, too."
- Problem: The card does not give the cause or message when inspect gives failure or unknown, when connect gives unknown or failure, or when `hello.terminals` is not a list or has a malformed entry; it also does not say whether a terminal that is ended or absent gives `agent: "none"`.
- Options: (a) pass an unknown of readMain and of connect back unchanged; map a failure of inspect or connect to `unknown("no_answer", "The supervisor did not answer.")`; an absent, non-list or malformed `terminals` gives `unknown("bad_answer", "The hello answer of the supervisor has no list of terminals.")`; a list without the terminal `agent` in state `running` gives `agent: "none"` and every other entry is ignored (b) another exact mapping and messages
- Proposal: a, because an engine refusal of a read is no answer, and the list is read with `terminalDetailsSchema` so a malformed entry is a bad answer.
- Evidence: step 2 names only the kind `unknown`; `HelloAnswer.terminals` is `unknown`; `terminalDetailsSchema` exists in `src/shared/link/schemas.ts`.

## M2-S7-T04: stopContainers gives no result on a wrong label and no still_running text

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T04 steps 1 and 2
- Quote: "a container whose label is absent or is not exactly `<id>` gets no command" / "A container that runs gives `failure(\"still_running\", <text of the stop command>)`."
- Problem: The signature of stopContainers has only the reason `still_running`, so the card does not say what it returns when a present container has an absent or different workspace label, and it gives a placeholder for the message when a container still runs after a `stop` that was a success or an unknown. Fact 9 and fact 10 require both.
- Options: (a) a wrong or absent label gives `failure("still_running", "<name>: the label manamurl.workspace is <value> and not <id>. Examine the object and remove it with the engine if you do not need it.")` with the text of labelDifference; a still-running container gives the stop failure message, its external text or the empty text `the container still runs after stop`, and the label check returns before any stop command (b) add a new reason to the signature and another exact text pair
- Proposal: a, because the Gives signature cannot change in preparation and the reason still_running says correctly that not all containers stopped.
- Evidence: line Gives has `Outcome<{ allStopped: true }, "still_running">`; step 2 has `<text of the stop command>`; labelDifference in remove-object.ts returns the longer label message.

## M2-S7-T05: the explanation formats, value cuts, link cause source and catch log entry are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T05 steps 1 to 8
- Quote: "`<n> seconds`" / "`load <x>, free memory <n> MiB, free space <n> MiB`" / "`Link: <cause>` if it is there" / "catch it at this one place, log it with the level `error`"
- Problem: The card does not say how waitedMs becomes seconds (round, floor or ceil), how bytes become MiB and how numbers are shown, what `Container: stopped, exit code <n>` shows when `exitCode` is null or `end` is absent, where `linkCause` comes from and its cut length, which end of a long output or line is kept, whether `pendingExplanation` is cleared on T10, or the event, code and cause fields of the catch log entry. Fact 9 and step e need these exact values.
- Options: (a) seconds `Math.round(waitedMs / 1000)`, MiB rounded down by `Math.floor(bytes / 1048576)`, `exit code none` when `exitCode` is null and `Container: stopped` without end, `linkCause` from `links.get(workspaceId)?.status().cause`, cleaned and cut at 64 characters, the newest 40 lines and for each line its last 300 characters with the last 6000 characters kept, clear `pendingExplanation` with T10, and catch log `level: "error", event: "workspace.explanation_failed", code: "internal-error", cause: errorText` (b) another exact set
- Proposal: a, because the units become integer numbers without inventing an unknown value, the newest data is what explains a failure, and the log entry follows the existing error fields.
- Evidence: steps 4 to 8 leave these values open; `src/shared/log/log-entry.ts` requires `event`; diagnostics table 1 requires `code` and `cause` for an error entry.

## M2-S7-T06b: the warning log entry and an absent project of updateRepositoryVolume are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T06b steps 6 and 7
- Quote: "If this gives no `success`, write its message to `deps.logger` with the level `warn`: the result of the update stays the same." / "with the project of the workspace record"
- Problem: A log entry has required fields `event` and, at level warn, `code` and `cause`, which the card does not give. The card also does not say what the step returns when the workspace project is absent or the project record has no settings.
- Options: (a) log `{ level: "warn", event: "repository.helper_remove_failed", code: "helper-remove-failed", cause: result.message }`; a missing project gives `failure("project_absent", "There is no project <projectId>.")` (b) another exact set
- Proposal: a, because it uses the helper removal text as the cause and names the absent project like create.ts does.
- Evidence: diagnostics table 1 requires `event` and for warn `code` and `cause`; step 7 does not mention an absent project result.

## M2-S7-T07: the card changes earlier tests that Files does not name

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T07 line Files and step 1 and step 8
- Quote: "In `catalog.ts`, `repo.init` has the parameters of `RepositoryInit` with `op`, and the answer `changeAnswerSchema`." / "In the answer of `hello`, `repository` is `complete` for a `.git` without the mark file, else `not_complete`."
- Problem: Making `repo.init` ready breaks `src/shared/link/schemas.test.ts`, which expects 20 ready methods and has no `repo.init` sample. Changing the `repository` field of `hello` from `not_known` to `complete` or `not_complete` breaks `src/supervisor/supervisor.test.ts` (its LNK-2 test expects `repository` to be `not_known`), and Files names neither file. Fact 40 asks for a question.
- Options: (a) allow changing `src/shared/link/schemas.test.ts` to add a `repo.init` sample and change the count to 21, and `src/supervisor/supervisor.test.ts` to expect the new repository value of a supervisor without a repository (`not_complete` or a value the owner chooses); keep the test name and all other assertions (b) another owner decision
- Proposal: a, because the schema test must cover each ready catalog method and the supervisor test must match the new hello field.
- Evidence: `src/shared/link/schemas.test.ts` line 71 has `expect(ready.length).toBe(20)`; `src/supervisor/supervisor.test.ts` line 52 has `repository` in `NOT_KNOWN_FIELDS`.

## M2-S7-T07: the initRepository failure messages, examine result and hello repository source are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T07 steps 1, 3 and 5 to 8
- Quote: "`examine` finds the effect if `initRepository` would change nothing." / "If `cat-file -e <base>^{commit}` fails, give `failure(\"base_absent\", ...)`."
- Problem: The card gives exact messages only for the files-without-repository and absent-base cases. It gives no failure message or result for a failing `git init`, `for-each-ref`, `update-ref`, `checkout`, config or `rev-parse HEAD` command, nor the shape examine returns, nor where the supervisor reads `.git` and the mark file for the `hello` repository field (there is no repository part in `main.ts`'s parts).
- Options: (a) every other failed git command gives `failure("git_failed", "The repository could not be prepared.", <stderr>)`; `examine` calls a read-only check that returns `found({ head, made: false })` only when `.git` exists without the mark, else `ABSENT`; `startSupervisor` reads `/workspace/.git` and `/workspace/.git/manamurl-checkout-open` for the hello field and reports `not_complete` when no git exists (b) another exact mapping and messages
- Proposal: a, because the stderr stays in externalText, examine never runs a write, and the fixed workspace path is the only place the supervisor has.
- Evidence: steps 5 to 7 name git commands without failure texts; `supervisor.ts` has no repository part and `main.ts` lists only terminals, status and kernel; step 8 has no root parameter.

## M2-S7-T07b: the warn log entry for an absent author has no event, code or cause

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T07b step 3
- Quote: "write a log entry with the level `warn` and the message `The git configuration has no name or no address. Commits of the workspace need one.`"
- Problem: The log entry has required fields `event` and, at level warn, `code` and `cause`; the card gives none of them, and no file in Files can define a new logEvents member.
- Options: (a) log `{ level: "warn", event: "workspace.git_author_absent", code: "git-author-absent", cause: "The git configuration has no name or no address.", message: "The git configuration has no name or no address. Commits of the workspace need one." }` (b) another exact set
- Proposal: a, because diagnostics table 1 requires the three fields and the cause repeats the missing fact.
- Evidence: `src/controller/diagnostics/events.ts` has no member for this warning; `src/shared/log/log-entry.ts` requires `event`; diagnostics table 1 requires `code` and `cause` at level warn.

## M2-S7-T08: the handover permission lookup, cross-project case and result reference are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T08 steps 1 to 4
- Quote: "An agent has it if its workspace is `orchestratorId`, the orchestrator of the project of the two workspaces." / "Each other case, also two workspaces of different projects, gives `failure(\"no_relation\", ...)`." / "The result has this reference and the commit."
- Problem: The card does not say where `orchestratorId` comes from or what handOver does when there are zero or two orchestrators or when a workspace record is absent. It first says a person has permission and later says two workspaces of different projects are `no_relation`, which leaves the person across projects unclear. It also leaves whether the returned `reference` includes the leading `+` and `<commit>:` part.
- Options: (a) orchestratorId is the id of the single workspace of the project with role `orchestrator` if there is one and undefined otherwise; different projects always give `no_relation` including a person; an absent workspace gives `no_relation`; the result reference is `refs/remotes/manamurl/<sender name>` and commit is the commit (b) another exact set
- Proposal: a, because git-flow.md defines a handover inside one project and the git reference of table 1 has the bare name.
- Evidence: `WorkspaceRecord` has `role` and no project-level orchestrator field; step 4 shows both `<commit>:refs/...` with `+` and calls it "this reference".

## M2-S7-T09: the missing-main-branch and rev-list unknown results have no exact result or message

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T09 steps 1, 3 and 4
- Quote: "`commit` is the commit of the main branch, which `readRef` reads in the mirror" / "A command that fails, and an output that is not a number, give `unknown`, never the number 0."
- Problem: The card does not say what syncWorkspace returns when `readRef` gives absent, failure or unknown, when the project record is absent or has no `mainBranch`, or what cause and message the `unknown` for a failing git command or a non-number output has. Fact 9 and fact 10 require these.
- Options: (a) an absent project gives `failure("not_found", "There is no project <projectId>.")`; an absent main ref gives `unknown("no_answer", "The main branch is not in the mirror.")`; a failure of readRef gives its failure, an unknown gives its unknown; the rev-list command gives `unknown("bad_answer", "The number of missing commits is not known.")` for a non-number and `unknown("no_answer", "The number of missing commits is not known.")` for a failed command (b) another exact set
- Proposal: a, because it keeps the cause from readRef and never turns a missing count into zero.
- Evidence: step 4 names `unknown` without cause or message; step 3 names readRef but no non-success result; step 1 does not name an absent project.

## M2-S7-T10: the setup mark states, term.state reading and makeError fields are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T10 steps 1 to 4
- Quote: "Read `term.state` each 1000 ms of the `Clock` until it has an exit code." / "Raise the problem `setup:<workspaceId>` with `makeError`: the code `internal-error`, the outcome `failure`, the text `person` as the known cause, and the next step `Correct the setup command of the project.`"
- Problem: The card does not say which `requestRead` tries value or what a failed or unknown `term.state` read does before the 900000 ms limit, what happens when `lifecycle.setup` is `started` and `hello` has no setup terminal, how an ended terminal with `exitCode: null` is handled, and `makeError` also requires the fields `what` and `request`.
- Options: (a) one try per read; failure or unknown of a read waits until the next 1000 ms tick and at the limit stores `still_running` and gives success; a `started` mark without the terminal opens a new terminal and sends `term.open`; an ended terminal with null exit code counts as not ended; `what: "The setup command failed."`, `request: newRequestId(deps.ids)` (b) another exact set
- Proposal: a, because a read problem is not a finished setup command, a lost setup terminal is started again, and the problem text follows the makeError example.
- Evidence: uses requestRead which has a `tries` parameter; `ErrorBody` requires `what` and `request`; step 2 mentions only the terminal present case.

## M2-S7-T11: the change of makeStartSteps needs src/testing/lifecycle-bench.ts which Files does not name

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T11 line Files and Gives makeStartSteps
- Quote: "`makeStartSteps` in `src/controller/lifecycle/start-steps.ts`: `makeStartSteps(images: StartImages, agent: AgentCommands): StartStep[]`"
- Problem: M2-S7-T01c made `src/testing/lifecycle-bench.ts` call `makeStartSteps(images)` when no steps are given. The new mandatory `agent` parameter breaks that call and the tests of this card use the bench child to reach `term.open`; Files does not name lifecycle-bench.ts, so the type check and the tests cannot pass.
- Options: (a) add `src/testing/lifecycle-bench.ts` to Files, only to call `makeStartSteps(images, defaultAgent)` and to keep the stand-in images/agent for tests (b) make `agent` optional in makeStartSteps
- Proposal: a, because the Gives signature requires the parameter and the bench must supply the default commands that startController uses without an agent.
- Evidence: M2-S7-T01c step 8 says the bench uses makeStartSteps if no steps are given; `src/testing/lifecycle-bench.ts` is absent from Files; the test LFC-14 needs the child to reach agent `term.open`.

## M2-S7-T11: setAgentStartMark has no failure messages and the result of a refused started write after term.open is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T11 steps 3 to 5
- Quote: "`asked` after `started` throws a `Bug`." / "After `success`, store `started` (LFC-15)."
- Problem: setAgentStartMark returns `Outcome<true, string>` but the card gives no failure message for a refused store write or for an absent record, and no Bug message for the backwards mark. It also does not say what openAgentTerminal returns when the write of `started` fails after the supervisor answered success to `term.open`.
- Options: (a) `Bug("The agent-start mark cannot go back to asked after started.")`; an absent record gives `failure("absent", "There is no workspace <id>.")`; store refusal or unknown gives `failure("not_saved", <result.message>)`; a failed write of `started` after term.open success returns that failure and ends the step as failed (b) another exact set
- Proposal: a, because fact 4 of conventions says a state is stored only when the write succeeded, and the agent is already running so a failed start is visible to a person.
- Evidence: step 3 names no messages; step 5 says only "store `started`"; `setAgentStartMark` output has reason string.

## M2-S7-T12: continueStart and continueInterruptedStarts leave messages, abort causes and log fields open

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T12 steps 2, 4 and 5
- Quote: "`failure(\"not_permitted\", ...)`" / "The abort reason `controller_end` gives `unknown(\"interrupted\", \"controller_end\")`" / "A throw of one is logged and does not stop the others."
- Problem: The card has a placeholder for the not_permitted message and does not say what continueStart does for an absent record or a stored state other than creating and running. It gives the result only for abort reason controller_end, not for another abort reason, and gives no event, code or cause for the log entry of a throw in continueInterruptedStarts.
- Options: (a) `failure("not_permitted", "The workspace is not in a start that can continue.")`; an absent record gives `failure("not_permitted", "There is no workspace <id>.")`; each abort reason gives `unknown("interrupted", <reason>)` and calls no endFailedStart; the catch logs `{ level: "error", event: "start.continue_failed", code: "internal-error", cause: errorText }` (b) another exact set
- Proposal: a, because every non-creating state is refused with one sentence, and an abort other than controller_end is still an interruption that must not record a failed start.
- Evidence: step 2 has `...`; step 4 names only controller_end; diagnostics requires event and code/cause for an error entry.

## M2-S7-T13: the decision log entry and the term.state, term.close and operation handling are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T13 steps 4 to 7
- Quote: "write it into the log entry of the start" / "Read `term.state` each 500 ms up to this limit." / "Then send `term.close` for the ended terminal, and open it again"
- Problem: The card does not give the event, code or cause of the decision log entry, the `requestRead` tries value and handling of failed or unknown `term.state` reads, whether a failed or unknown `term.close` stops the second start, or which operation identifiers the close and second open use. It also leaves an ended terminal with null exit code open.
- Options: (a) log `{ level: "info", event: "workspace.agent_start_decision", message: "The agent-start decision is <decision>." }`; one try per term.state read, failure/unknown or ended-with-null waits for the next 500 ms tick and at the limit gives success; a failed or unknown term.close goes back and ends the step; close and second open each get a new operation identifier (b) another exact set
- Proposal: a, because the decision is recorded once per step, the poll loop is not held by a read problem, and a close that did not happen cannot be followed by a second terminal of the same identifier.
- Evidence: steps 4 to 6 name these calls without result texts; `requestRead` requires tries; `term.close` and `term.open` are catalog change methods with `op`.

## M2-S7-T14: readWorkspaceViews does not say how a missing link, mainReadAt and an old record join into a view

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T14 step 5
- Quote: "It joins each record of the store, the container list of its host and its link."
- Problem: The card does not say what link state and cause a record without a link (or with a link in state opening, closed or refused) gets, where `mainReadAt` comes from when the container list is known or not known, or what `mainEnd` is for an old record without `lifecycle` (where `lifecycleOf` throws a Bug).
- Options: (a) a missing link or one not in state open gives link `down` with cause null; `mainReadAt` is the `at` time of a known container list and otherwise the host entry's `lastAnswerAt`; `mainEnd` is `record.lifecycle?.mainEnd ?? null` without throwing for an old record (b) another exact mapping
- Proposal: a, because a workspace with a stored running state and no open link must show unreachable, and an old record must not break every view.
- Evidence: step 5 names `left`/join only; `WorkspaceRecord.lifecycle` is optional; `WorkspaceLink.status()` has five states; `WorkspaceView.mainEnd` is `MainEnd | null`.

## M2-S7-T15: archive and route-check leave results, messages and logging open

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T15 steps 1 to 6
- Quote: "In the lock, set the archived mark with `updateWorkspace` first." / "It removes only the mark, sends no engine command and starts nothing" / "Then call `repairGate` one time" / "give its result to `updateNetworkFault`"
- Problem: The card does not give the outer results when updateWorkspace or T7/T9 fail, what unarchiveWorkspace does when the record is absent or not archived, what route-check does when `networkInputOf` fails with bad_rule or `lifecycle.images` is absent, or what it does with failure/unknown of repairGate, updateNetworkFault or a failed `updateNetworkFault` write.
- Options: (a) a failed mark write/T7/T9 gives that failure or unknown as the outer result; unarchive on absent gives `failure("absent", "There is no workspace <id>.")`, on a record already without mark gives `success(true)`; route-check skips a workspace with bad_rule or no images and logs it; repairGate failure or unknown still leads to checkRoute, and updateNetworkFault non-success is logged with `{ level: "warn", event: "workspace.route_fault_not_saved", code: "not-saved", cause: result.message }` (b) another exact set
- Proposal: a, because the mark remains the important effect of archive, and a route check must not crash on one bad workspace.
- Evidence: steps 1 to 6 name these calls without their non-success results; `updateWorkspace` returns absent or not_saved; `networkInputOf` has `bad_rule`; `lifecycle.images` is optional; diagnostics requires code/cause at warn.

## M2-S7: the gap of unbounded terminal output to a slow link is not closed by a card of this sprint

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md all cards; `src/supervisor/terminals.ts` and fact 32(a)
- Quote: "src/supervisor/terminals.ts sends terminal output to the link with no limit and no confirmation (a program that prints without end fills memory when the controller reads slowly)"
- Problem: The card lists of this sprint add setup and agent terminals, but no card changes `src/supervisor/terminals.ts` or `TerminalOutput` to bound queued output or wait for confirmation. The gap left by the earlier sprint remains open after M2-S7.
- Options: (a) add a card or extend M2-S7-T10/M2-S7-T11 to apply the existing `ForwardBudget`-style limit and confirmation to terminal output, with a test for a slow reader (b) leave the gap for a later sprint with an explicit carried row
- Proposal: a, because this sprint starts programs in terminals and the controller can be slow while a setup command prints without end.
- Evidence: `grep -n "TerminalOutput\\|write(channel" src/supervisor/terminals.ts src/supervisor/supervisor.ts` shows no byte limit or confirmation; none of the sprint Files lines includes `src/supervisor/terminals.ts` except not at all.

## M2-S7: the gap of freeing the channel of a terminal attach with an unknown answer is not closed by a card of this sprint

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md all cards; `src/controller/transport/terminal-clients.ts` and fact 32(b)
- Quote: "src/controller/transport/terminal-clients.ts frees the channel of an attach whose answer is unknown while the supervisor can still have the subscription"
- Problem: No card of this sprint changes `TerminalClients.attach` or `TerminalAttachment` to keep the channel and subscription after an unknown attach answer. The gap left by the earlier sprint remains open after M2-S7.
- Options: (a) add a card or extend M2-S7-T01b/M2-S7-T14 to keep the channel reserved and retry or detach it after an unknown answer, with a test where the supervisor has the subscription (b) leave the gap for a later sprint with an explicit carried row
- Proposal: a, because the terminal gap can otherwise duplicate a subscription for the same channel when a later attach reuses it.
- Evidence: `src/controller/transport/terminal-clients.ts` has no handling of the unknown branch for reserved channels; no Files line of this sprint includes that file.
