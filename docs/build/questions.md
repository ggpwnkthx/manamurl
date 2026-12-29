# Questions

The executor writes a question here when it cannot continue a task without a guess, when a sprint check fails,
and in the preparation of a sprint for each behavior that neither the specification nor the source decides.
`python3 docs/build/tools/plan.py question <task or sprint> "<one line>"` adds the entry with its number. The executor then fills in its lines by hand.
A person writes the answer below the question and then runs `python3 docs/build/tools/plan.py unblock <task>`.
A task with more than one open question is unblocked when each one has its answer.
If the answer changes a card, the person changes the sprint file before the unblock.
If the answer shows a fault in a specification, the person corrects `docs/specs/` and its `decisions.md`. The executor never does.

Rules for an entry:

- One question in one entry. The command gives the numbers in sequence: `Q-1`, `Q-2`.
- Quote the exact text that is unclear or that disagrees, with its file and identifier.
- Give the options that you see, and the one that you would take. Do not act on it.
- New entries are at the end of the file. Do not change an old entry.

Entry form:

```markdown
## Q-<n> <one line that names the problem>

- Task: <task-id>
- Date: <YYYY-MM-DD>
- Kind: unclear requirement | texts disagree | card cannot be done as written | check fails for an outside cause | missing tool or access
- Where: <file and requirement identifier or card part>
- Quote: "<the exact text>"
- Problem: <two sentences at most>
- Options: (a) <...> (b) <...>
- Proposal: <a or b, with one line of reason>
- Evidence: <the command and the first error line, if there is one>
- Status: open

Answer: <a person writes here, then sets Status to answered>
```

## Entries

## Q-1 SYSTEM_READ_SCRIPT line names and parseSystemFacts keys are not given (the test names max_user_namespaces, not a field name)

- Task: M1-S2-T03
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-02.md M1-S2-T03 steps 2, 6 and 7, and the test HST-17: an error and an empty text give not known
- Quote: "prints one line <name>=<value> for each fact" (step 2); the test names the empty key max_user_namespaces
- Problem: The card does not give the line name that SYSTEM_READ_SCRIPT prints for each fact or that parseSystemFacts reads, and the test uses max_user_namespaces while the field is maxUserNamespaces. The notKnown cause also contains <name>, so the parser contract and message text cannot be written without choosing names.
- Options: (a) list the exact key for each fact and the cause name in step 2 and step 6 (b) state that keys are the SystemFacts field names and correct the test key max_user_namespaces to match
- Proposal: a, because the script keys are a contract with the test fixture and the cause is shown to a person.
- Evidence: none
- Status: answered

Answer: Use snake_case field names for system script keys and missing-value causes, including max_user_namespaces.

## Q-2 The message text of failure("mark_not_valid", ...) in readOrMakeHostMark is not given

- Task: M1-S2-T06
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-02.md M1-S2-T06 step 4 and readOrMakeHostMark
- Quote: "A volume whose label is absent or does not match `^[0-9a-f]{32}$` gives `failure` with `mark_not_valid`: `isOurs` tests the label, and `not_ours` becomes `mark_not_valid`."
- Problem: failure requires a message, but the card does not give the message for mark_not_valid or say whether the message of not_ours is kept. The test checks the reason only, so implementers must guess the text.
- Options: (a) give the exact message for mark_not_valid and say whether the not_ours message is replaced (b) reuse the message of not_ours from ensureObject while changing the reason
- Proposal: a, because the ensureObject message says the object belongs to a different program, which does not describe an invalid host mark label.
- Evidence: none
- Status: answered

Answer: Replace the generic ownership message with "The host mark is not valid."

## Q-3 The exact failure message texts for the HostRefusal reasons are not given (only a content rule and one example)

- Task: M1-S2-T07
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-02.md M1-S2-T07 steps 2 to 8 and the second Done when row
- Quote: "Each message has the name of the setting and its value, for example `the port 0 is not an integer from 1 to 65535`."
- Problem: Only the port example gives a full sentence; the exact messages for identity_file_not_readable, name_not_valid, name_in_use, target_in_use, target_not_valid, host_in_use and maximum_not_valid are not given. Tests check the reason and that the message contains the other host name, so the remaining text is open.
- Options: (a) give the exact sentence for each of the eight HostRefusal reasons (b) give a template per setting and rule that all refusal messages follow
- Proposal: a, because each refusal message is user-visible and the Done when row requires its content.
- Evidence: none
- Status: answered

Answer: Use short refusal messages naming the setting, rule and conflicting host where applicable.

## Q-4 The line names printed by the load script and used in notKnown("the host did not give <name>") are not given

- Task: M1-S2-T11
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-02.md M1-S2-T11 steps 3 and 5
- Quote: "The script prints the first word of `/proc/loadavg`, the value `MemAvailable` of `/proc/meminfo`, and the available kibibytes of `df -P -k "$1"` (times 1024 in the result), as lines `<name>=<value>`."
- Problem: The card does not give the line names the script prints or the <name> in `notKnown("the host did not give <name>")` for the three load values. The tests only check whether a value is known or not known, so the keys and causes are open.
- Options: (a) name the three script keys and the three cause names explicitly (b) state that the keys and cause names are processorLoad, freeMemoryBytes and freeVolumeBytes
- Proposal: a, because the script keys and notKnown causes are a contract between the script, the parser and the tests.
- Evidence: none
- Status: answered

Answer: Use processor_load, free_memory_bytes and free_volume_bytes for script keys and missing-value causes.

## Q-5 The hostLines labels for state, engine, load values, starts and failed starts, and the format of <time in UTC>, are not given

- Task: M1-S2-T13
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-02.md M1-S2-T13 steps 2 to 4 and 6
- Quote: "It gives one line for the state, one for the engine, one for the containers, and one for each load value." and "An `offline` host has the line `last good check: <time in UTC>`, or `no good check yet`."
- Problem: The card gives the containers line, the age format and the last-good-check line, but not the labels for the state, engine, load values, starts in progress or failed starts lines, nor the format of <time in UTC>. Tests check only fragments such as `(read 12 s ago)` and `containers: not known:`, so the exact lines and time format are open.
- Options: (a) give the exact line label or template for each of these lines and a UTC time format example (b) state that labels use the HostView field names and that the time is `new Date(time).toISOString()`
- Proposal: a, because these lines are shared by the command line and the window and must have one exact form.
- Evidence: none
- Status: answered

Answer: Use lowercase plain-English field labels and ISO 8601 UTC timestamps.

## Q-6 The sentence of the warning when an online host containers are not known is not given

- Task: M1-S2-T13
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-02.md M1-S2-T13 step 5 and the test ENG-28: the containers of an online host can be not known
- Quote: "For an `online` host whose containers are not known, the line is `containers: not known: <cause>`, and `warnings` has the same fact as one sentence."
- Problem: The card does not give the sentence that warnings contains when containers are not known; the test only requires one warning. The warning is user-visible text shared by both clients, so its wording is open.
- Options: (a) give the exact warning sentence with the host name or cause placeholder (b) keep the requirement for one sentence and let the implementation choose its words
- Proposal: a, because ENG-28 requires each client to show the same words and the warning has no deciding text in the specification.
- Evidence: none
- Status: answered

Answer: The containers on <host> are not known: <cause>.

## Q-7 The sentence of the HST-22 warning for an ending process at logout is not given

- Task: M1-S2-T13
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-02.md M1-S2-T13 step 7 and the test HST-22: a host that ends processes at logout has a warning with the repair
- Quote: "It tells that the containers of the host end at the logout, and gives the command `loginctl enable-linger <account>`."
- Problem: The card does not give the exact sentence of the HST-22 warning, only its meaning and the command it must contain. The test checks that the warning contains loginctl enable-linger, so the wording and the account placeholder are open.
- Options: (a) give the exact warning sentence and how <account> is inserted (b) keep the semantic requirement and let the implementation choose the wording
- Proposal: a, because the warning is user-visible text shown by each client and must be the same everywhere.
- Evidence: none
- Status: answered

Answer: Containers on <host> stop at logout. Run loginctl enable-linger <account>.

## Q-8 The Files line omits scripts/dev/controller.test.ts, whose CMP-1 test fails once startController makes the local host

- Task: M1-S2-T15b
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-02.md M1-S2-T15b line Files and step 2
- Quote: "After the store is open, call `ensureLocalHost`."
- Problem: Each start now adds the host `local`, so the CMP-1 test of `scripts/dev/controller.test.ts` finds two host records and `bun run check` fails. The line Files does not permit a change of that test.
- Options: (a) permit the change of the host expectation in that test to `["aaaaaaaaaa", "local"]` (b) do not make the local host in the seeded start
- Proposal: a, because the local host from the first start is the goal of the card and INS-12.
- Evidence: `bun run check`: scripts/dev/controller.test.ts CMP-1 (line 68) expects `["aaaaaaaaaa"]` and gets `["aaaaaaaaaa", "local"]`
- Status: answered

Answer: Option a. The agent of M1-S2-T15b may change only the host expectation of the CMP-1 test in `scripts/dev/controller.test.ts`, with `toEqual` on exactly the two identifiers.

## Q-9 The results of readImageDigest for a request that fails are not given

- Task: M1-S3-T02
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-03.md M1-S3-T02 step 5
- Quote: "The digest is the header `docker-content-digest`."
- Problem: The step gives no result for a token request or a HEAD request that fails, for a status that is not 200, or for an absent header. The type has only the reason `no_digest`.
- Options: (a) each of these cases gives `failure("no_digest", ...)` with one fixed message (b) use `unknown` for a request without an answer
- Proposal: a, because the tool has one caller, which only prints the message and exits.
- Evidence: none
- Status: answered

Answer: Option a. A request that throws, a status that is not 200, an answer without a token and an absent header `docker-content-digest` each give `failure("no_digest", "The registry gave no digest for <repository>:<tag>.")`. The main part writes this message to standard error and exits with 1, and writes no file.

## Q-10 The text that findBuildCause gets from the kept lines and externalText is not given

- Task: M1-S3-T14
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-03.md M1-S3-T14 step 7
- Quote: "the cause of `findBuildCause(<kept lines and externalText>, <cause of an unknown result>)`"
- Problem: The step does not give how the kept lines and `externalText` become one text, nor the second argument for a result that is a `failure`.
- Options: (a) the kept lines joined with a line feed, then a line feed and `externalText` if the result has one that is not empty; the second argument is the `cause` of an `unknown` result and `undefined` for a `failure` (b) only `externalText`
- Proposal: a, because the line `manamurl-cause:` can be in each of the two.
- Evidence: none
- Status: answered

Answer: Option a.

## Q-11 The line Uses has no fake engine, and step 4 does not give all fields of the request

- Task: M1-S3-T15
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-03.md M1-S3-T15 line Uses, step 4, test IMG-15
- Quote: "It calls `ensureWorkspaceImages` with the builder of the module, `productPrograms()` and `hostId` `target.name`."
- Problem: The test IMG-15 needs the fake engine, but `makeFakeEngine` and `FakeEngine` are not in Uses, which has its 12 entries. Step 4 gives no `engine`, `settings` and `onProgress` for the request.
- Options: (a) permit the two names of `src/testing/fake-engine/fake-engine.ts` and `createImageBuilder` as if they were in Uses, and give the fields (b) divide the card
- Proposal: a, because the card is small enough and the names exist in the source.
- Evidence: `plan.py verify M1-S3`: makeFakeEngine and FakeEngine are FOUND in src/testing/fake-engine/fake-engine.ts
- Status: answered

Answer: Option a. The card may read and use `makeFakeEngine` and `FakeEngine` of `src/testing/fake-engine/fake-engine.ts` and `createImageBuilder` of `src/controller/images/image-builder.ts` as if they were in Uses. The builder of the module is the one that M1-S3-T11 made in `src/testing/target-images.ts`. In step 4 the request has `engine: target.engine`, `settings: targetBuildSettings(target)`, `onProgress` that does nothing, and no `pins` and no `signal`.

## Q-12 The Files line omits two test files that call createHostService and need the new field store

- Task: M1-S4-T11
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-04.md M1-S4-T11 line Files and step 1
- Quote: "Add the field `store` to `HostServiceDeps`. Give it in `start-controller.ts` at the call of `createHostService`, and in each test of the file."
- Problem: `src/controller/hosts/check-loop.test.ts` and `src/controller/hosts/offline-notice.test.ts` also call `createHostService`. With the new required field the type check of `bun run check` fails for them, and the line Files does not permit their change.
- Options: (a) permit the change of the two test files, only to give `store` at each call of `createHostService` (b) make the field optional
- Proposal: a, because an optional store would let a removal run without its check of use (HST-49).
- Evidence: `grep -rln "createHostService(" src scripts tests` names the two files
- Status: answered

Answer: Option a. The agent of M1-S4-T11 may change `src/controller/hosts/check-loop.test.ts` and `src/controller/hosts/offline-notice.test.ts`, only to give the field `store` at each call of `createHostService`. No assertion and no other line of these files changes.

## Q-13 How hostRemovalLines puts a cause with line ends on one line is not given

- Task: M1-S4-T11
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-04.md M1-S4-T11 step 6
- Quote: "with the cause through `stripControlCharacters(outsideText(cause, "service"))` and in one line"
- Problem: `stripControlCharacters` keeps the line feed and the tab (`src/shared/outside-text.ts`). The step does not say how a cause with more than one line becomes one line.
- Options: (a) replace each sequence of line feeds, tabs and spaces by one space, and remove the spaces at the two ends (b) keep only the first line
- Proposal: a, because the last line of an engine message often has the cause.
- Evidence: none
- Status: answered

Answer: Option a. After `stripControlCharacters`, replace each match of `/\s+/g` by one space and trim the text.

## Q-14 The refusal for the keys name and mainBranch in the settings of add is not given

- Task: M1-S5-T05b
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T05b step 6
- Quote: "`name` and `mainBranch` are not permitted there."
- Problem: The card gives no reason and no message for the settings of `add` that have the key `name` or `mainBranch`. `checkSettings` accepts the two keys.
- Options: (a) `failure("not_permitted", ...)` with one line `<key>: there is no such setting.` for each of the two keys, with the other lines of `checkSettings` (b) a different fixed message
- Proposal: a, because `checkSettings` has this line for a key that is not permitted.
- Evidence: none
- Status: answered

Answer: Option a. Before `checkSettings`, take the keys `name` and `mainBranch` out of the settings of `add`. Each one that was there gives the line `<key>: there is no such setting.`. The result is `failure("not_permitted", <these lines, then the lines of checkSettings, joined with a line feed>)`, and the copy does not start.

## Q-15 The result of refresh is not given for a records.update that is not success

- Task: M1-S5-T09
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T09 step 1, signature of Refresher.refresh
- Quote: "other writes `message` to `refreshFailure`, keeping `refreshedAt`."
- Problem: `refresh` has the reasons of `GitRefusal` and `not_found`. `records.update` can give a `failure` or an `unknown`, and the card does not say what `refresh` gives then.
- Options: (a) add the reason `not_saved`: `not_found` and an `unknown` go back, each other `failure` gives `failure("not_saved", <its message>)` (b) give `unknown`
- Proposal: a, because `add` and `set` do the same (M1-S5-T04, M1-S5-T05b).
- Evidence: none
- Status: answered

Answer: Option a. The agent of M1-S5-T09 adds `"not_saved"` to the reasons of `Refresher.refresh`. A `not_found` and an `unknown` of `records.update` go back; each other `failure` gives `failure("not_saved", <its message>)`. This holds after a fetch with `success` and after one without.

## Q-16 The result of baseForStart is not given for a listBranches that is not success

- Task: M1-S5-T09
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T09 steps 3 to 5, signature of Refresher.baseForStart
- Quote: "Then it reads the branch commits with `listBranches(deps.clock, controllerFiles(deps.directories).mirror(projectId))`."
- Problem: `listBranches` can give a `failure` of `GitRefusal` or an `unknown`. `baseForStart` has only the reasons `no_base_commit` and `not_found`.
- Options: (a) add `GitRefusal` to the reasons of `baseForStart`, and the result of `listBranches` goes back unchanged (b) give `no_base_commit` for each of them
- Proposal: a, because the cause of the failure stays, and an `unknown` is not made a `failure` (conventions section 5).
- Evidence: none
- Status: answered

Answer: Option a. The agent of M1-S5-T09 adds `GitRefusal` to the reasons of `Refresher.baseForStart`. A result of `listBranches` that is not `success` goes back unchanged.

## Q-17 The message of the unknown result for an absent head reference is not given

- Task: M1-S5-T10
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T10 step 7
- Quote: "An absent reference after a `success` is `unknown` with `bad_answer`."
- Problem: The card does not give the message of this result.
- Options: (a) `CAUSE_TEXT.bad_answer` of `src/shared/outcome.ts` (b) a sentence of its own
- Proposal: a, because the other `bad_answer` results of the controller use it.
- Evidence: none
- Status: answered

Answer: Option a. The result is `unknown("bad_answer", CAUSE_TEXT.bad_answer)`. The agent may import `CAUSE_TEXT` from `src/shared/outcome.ts`.
