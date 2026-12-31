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

## Q-18 The cause text of a bad value is given only for allow

- Task: M1-S5-T11
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T11 step 5
- Quote: "A bad value gives an error with the name (`build.registry` for a value in `build`) and the cause `The value must be <what the rule permits>.`, for `allow` `a list of names`."
- Problem: The text for `<what the rule permits>` is given only for `allow`. The person reads these causes, and M1-S5-T12 and M1-S5-T12c show them.
- Options: (a) one fixed text for each rule (b) the agent selects the texts
- Proposal: a, because the person reads the texts.
- Evidence: `grep -rn "The value must be" src tests scripts` finds nothing
- Status: answered

Answer: Option a. The texts after `The value must be ` are: `baseImage`: `an image name`. `build.network`: `a network name without white space that does not start with -`. `build.caFile`: `an absolute path`. `allow`: `a list of names`. `modelCatalog`: `an http or https address, or off`. `automaticMoves`, `releaseCheck` and `defaultSkillRepos`: `true or false`. `keptTextDays`: `an integer from 0 to 3650`. `usageBias` and `build`: `an object`. Each cause ends with a period. `build.registry` has the message of `parseRegistryAddress`, as the card says.

## Q-19 The sequence of unknownNames is not given

- Task: M1-S5-T11
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T11 step 6 and the test `PRJ-26: an unknown name is told`
- Quote: "An unknown name, also `build.<name>`, is not an error: it is in `unknownNames`, and the other values apply."
- Problem: The test compares `unknownNames` with a list in a sequence, and the card does not give the sequence.
- Options: (a) the sequence of the names in the JSON text, with the names of `build` at the position of `build` (b) the sequence of the alphabet
- Proposal: a, because the person finds the names in the file in this sequence.
- Evidence: none
- Status: answered

Answer: Option a. The names are in the sequence of the keys of the parsed object; the unknown names of `build`, as `build.<name>`, are at the position of the key `build`, in the sequence of its keys.

## Q-20 buildSettingsOf cannot have the signature of Gives, because readCertificateFile gives a Promise

- Task: M1-S5-T11b
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T11b line Gives and step 2
- Quote: "`buildSettingsOf(settings: GlobalSettings, processor: "x86_64" | "arm64"): Outcome<BuildSettings, "file_not_readable" | "no_certificate">`"
- Problem: `readCertificateFile` in `src/controller/images/certificates.ts` is `async`. A function that calls it cannot give an `Outcome` without a `Promise`.
- Options: (a) `buildSettingsOf` gives `Promise<Outcome<BuildSettings, "file_not_readable" | "no_certificate">>`, and its callers and tests use `await` (b) read the file in a second way without a `Promise`
- Proposal: a, because the source is the reference and one way to read a certificate file is sufficient.
- Evidence: `src/controller/images/certificates.ts` line 6: `export async function readCertificateFile(path: string): Promise<Outcome<string[], "file_not_readable" | "no_certificate">>`
- Status: answered

Answer: Option a. The agent of M1-S5-T11b makes `buildSettingsOf` an `async` function that gives `Promise<Outcome<BuildSettings, "file_not_readable" | "no_certificate">>`. Its tests and each later card that calls it use `await`; for a later card the source is the reference.

## Q-21 The message for a new unknown name and for more than one entry is not given

- Task: M1-S5-T12b
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T12b step 2
- Quote: "An error or a new unknown name gives `failure("not_permitted", <setting>: <cause>)`."
- Problem: `parseGlobalSettings` gives an unknown name without a cause. The card does not say which text it gets, and how two entries are joined.
- Options: (a) `<name>: unknown name` for each new unknown name, after the entries of the errors, with one space between two entries (b) a different text
- Proposal: a, because M1-S5-T12c step 3 has the same form.
- Evidence: none
- Status: answered

Answer: Option a. The message has `<setting>: <cause>` for each error, then `<name>: unknown name` for each unknown name that the file did not have before the change, with one space between two entries.

## Q-22 The function, the message and the code of the event settings.not_correct are not given

- Task: M1-S5-T12c
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T12c step 5
- Quote: "In `events.ts`, add the event `settings.not_correct` with the level `warn` and the text of `cause`, in the form of the other functions of this file."
- Problem: The name of the function, its message and its `code` are not given. The other functions for `warn` in the file have a fixed message and a code.
- Options: (a) `settingsNotCorrect(cause: string): LogInput` with `{ level: "warn", event: "settings.not_correct", message: "The global settings file is not correct.", code: "settings-not-valid", cause }` (b) a different message or code
- Proposal: a, because the `ErrorBody` of step 2 has the same code and the same sentence.
- Evidence: `storeWriteFailed` in `src/controller/diagnostics/events.ts`
- Status: answered

Answer: Option a, with the fields in the form that `storeWriteFailed` in `src/controller/diagnostics/events.ts` has: where that function and this answer differ in the name or the type of a field, the function of the file is the reference.

## Q-23 The result of setSource is not given for a records.update that is not success

- Task: M1-S5-T13
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T13 step 6
- Quote: "Else write the new `source` with `records.update`, then call `refresher.refresh`."
- Problem: The card does not say what `setSource` gives if `records.update` is not `success`.
- Options: (a) `not_found` and an `unknown` go back; each other `failure` gives `failure("not_saved", <its message>)` (b) a different mapping
- Proposal: a, because `add`, `set` and `refresh` do the same (M1-S5-T04, M1-S5-T05b, Q-15).
- Evidence: none
- Status: answered

Answer: Option a. `refresher.refresh` is not called then, and the `finally` deletes `<mirror>.check`.

## Q-24 Step 2 calls buildSettingsOf without await, and Q-20 makes it async

- Task: M1-S5-T15c
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T15c step 2 and the entry `buildSettingsOf` of Uses
- Quote: "Gets `settings` from `buildSettingsOf(settings.state().settings, processor)`"
- Problem: The answer to Q-20 makes `buildSettingsOf` give a `Promise`. Step 2 and the entry of `Uses` have the signature without it.
- Options: (a) step 2 uses `await buildSettingsOf(...)` and then the `Outcome` as written (b) `buildSettingsOf` stays without a `Promise`
- Proposal: a, because Q-20 decided it.
- Evidence: `src/controller/images/certificates.ts` line 6
- Status: answered

Answer: Option a. Step 2 uses `await buildSettingsOf(...)`. The source that M1-S5-T11b makes is the reference for the signature.

## Q-25 Step 2 writes hostIds as a value, and M1-S5-T05b made it a function

- Task: M1-S5-T15
- Date: 2026-12-29
- Kind: two texts disagree
- Where: docs/build/m1-hosts/sprint-05.md M1-S5-T15 step 2 and M1-S5-T05b step 1
- Quote: "`hostIds: records.list().map((host) => host.id)`"
- Problem: M1-S5-T05b calls `hostIds()`, a function. A value that is made one time at the start does not have a host that a person adds later.
- Options: (a) `hostIds: () => records.list().map((host) => host.id)` (b) the value of the start
- Proposal: a, because the type of the source is the reference and a new host must be a permitted value.
- Evidence: none
- Status: answered

Answer: Option a. `hostIds` is the function `() => records.list().map((host) => host.id)`, in the type that `ProjectServiceDeps` of the source has.

## Q-26 The message of profileFor for the engine role is not given

- Task: M2-S1-T04
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T04 step 6
- Quote: "The role `engine` gives `failure(\"role_not_ready\", ...)` until M2-S10."
- Problem: The card gives no exact message for `failure("role_not_ready", ...)`, and the tests check only the reason `role_not_ready`.
- Options: (a) same message as M2-S1-T02 `renderCreateArgs`: `the engine container comes with M2-S10` (b) another fixed message for `profileFor`
- Proposal: a, because T02 uses this reason and message for the same role and the same milestone boundary M2-S10.
- Evidence: `grep -n 'role_not_ready' docs/build/m2-workspace/sprint-01.md` gives the exact message in T02 and the elided one in T04; `src/controller/containers/seccomp-profile.ts` does not exist yet.
- Status: answered

Answer: Option a. `profileFor` gives `failure("role_not_ready", "the engine container comes with M2-S10")`, the same text as `renderCreateArgs` of M2-S1-T02.

## Q-27 The absent message of startContainer is not given

- Task: M2-S1-T05
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T05 step 4
- Quote: "an absent one gives `failure(\"absent\", ...)`, a read that gives no answer gives `unknown`"
- Problem: The exact message for `failure("absent", ...)` is not given, and the tests check only the reason or kind.
- Options: (a) `<name>: the engine has no such container` (b) another fixed text
- Proposal: a, because M2-S2-T05 `basicAudit` and M2-S2-T02 `readAuditReport` use this phrase for an absent container.
- Evidence: `grep -rn 'the engine has no such container' docs/build/m2-workspace` shows the phrase in sprint-02, and `src/controller/containers/create-container.ts` does not exist yet.
- Status: answered

Answer: Option a. `startContainer` gives `failure("absent", "<name>: the engine has no such container")`.

## Q-28 The labels_differ message of ensureVolume is not given

- Task: M2-S1-T06
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T06 step 3
- Quote: "each label of the argument must have the same value in `Labels`, else `failure(\"labels_differ\", ...)`"
- Problem: The card gives no exact message for `failure("labels_differ", ...)`, and no test of T06 checks that message.
- Options: (a) the text format of `labelDifference` in M2-S1-T11: `<name>: the label <key> is <value> and not <expected>. Examine the object and remove it with the engine if you do not need it.` for the first differing key (b) another fixed message
- Proposal: a, because T11 uses the same reason `labels_differ` and this format for removal, so the two checks agree.
- Evidence: T06 reads containers.md Files and limits and data-model table 13, which give no message; T11 step 1 gives the format; `src/controller/containers/volumes.ts` does not exist yet.
- Status: answered

Answer: Option a. The message is `<name>: the label <key> is <value> and not <expected>. Examine the object and remove it with the engine if you do not need it.` for the first key of the argument, in its sequence, whose value differs; an absent label has the value `absent`. M2-S1-T11 gives the same format.

## Q-29 The refused message of ensureVolume after an unknown create is not given

- Task: M2-S1-T06
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T06 step 4
- Quote: "After an `unknown` of the `create`, read one time: a volume that is there is a `success`, an absent one gives `failure(\"refused\", ...)`."
- Problem: The exact message for `failure("refused", ...)` is not given, and no test of T06 checks it.
- Options: (a) `the engine did not make the volume` (b) another fixed text
- Proposal: a, because T05 uses `the engine did not make the container` for the same sequence: an unknown create then an absent read.
- Evidence: `grep -n 'did not make the' docs/build/m2-workspace/sprint-01.md` gives the T05 text and the elided T06 text; `src/controller/containers/volumes.ts` does not exist yet.
- Status: answered

Answer: Option a. `ensureVolume` gives `failure("refused", "the engine did not make the volume")`.

## Q-30 The Files line omits create-container.test.ts, whose ContainerSpec values need the new field volumes

- Task: M2-S1-T06
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T06 line Files and Gives
- Quote: "`type ContainerSpec = { name: string; role: ContainerRole; image: string; command: string[]; network: { kind: \"none\" }; volumes: VolumeMount[] }`"
- Problem: T05 creates `src/controller/containers/create-container.test.ts`, which builds `ContainerSpec` values for the roles `workspace` and `egress`. T06 adds the required field `volumes` to `ContainerSpec`, and the line Files of T06 does not permit changing that test file, so `bun run check` fails its type check.
- Options: (a) permit the change of `src/controller/containers/create-container.test.ts`, only to add `volumes: []` to each `ContainerSpec` literal (b) make `volumes` optional in `ContainerSpec`
- Proposal: a, because a required `volumes` field prevents a missing mount for ISO-12 and ISO-13, and the other caller files (`container-spec.test.ts`, `workspace-target.ts`, `main-container.ts`) are already in T06 Files.
- Evidence: `grep -n 'ContainerSpec' docs/build/m2-workspace/sprint-01.md` shows `create-container.test.ts` in T05 tests and no `change` for it in T06 Files; `src/controller/containers/container-spec.ts` does not exist yet.
- Status: answered

Answer: Option a. M2-S1-T06 can change `src/controller/containers/create-container.test.ts`, only to add `volumes: []` to each `ContainerSpec` value. No assertion and no test name changes. `volumes` stays a necessary field.

## Q-31 The bad_limit message leaves the field name open

- Task: M2-S1-T07
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T07 step 3
- Quote: "`renderCreateArgs` gives `failure(\"bad_limit\", \"<field> is not a permitted limit\")` for a value that is negative or not finite, and for `processes` that is not an integer of 1 or more."
- Problem: The placeholder `<field>` is not given, and the tests check only the reason `bad_limit`.
- Options: (a) the field names of `ResourceLimits`: `processes`, `memoryMiB` and `processors` (b) the engine option names `pids-limit`, `memory` and `cpus`
- Proposal: a, because the message is for a person and the input type names the fields.
- Evidence: `grep -n 'is not a permitted limit' docs/build/m2-workspace/sprint-01.md` shows only the placeholder; `src/controller/containers/container-spec.ts` does not exist yet.
- Status: answered

Answer: Option a. `<field>` is the name of the field of `ResourceLimits`: `processes`, `memoryMiB` or `processors`. If more than one value is bad, the message names the first in this sequence.

## Q-32 The Files line omits create-container.test.ts for the new tmpfs and limits fields

- Task: M2-S1-T07
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T07 line Files and Gives
- Quote: "`type ContainerSpec = { name: string; role: ContainerRole; image: string; command: string[]; network: { kind: \"none\" }; volumes: VolumeMount[]; tmpfs: TmpfsMount[]; limits: ResourceLimits }`"
- Problem: T05 creates `src/controller/containers/create-container.test.ts`, which builds `ContainerSpec` values for the roles `workspace` and `egress` (the same omission is recorded for T06 in `prepare-questions-a.md`). T07 adds the required fields `tmpfs` and `limits` to `ContainerSpec`, and its line Files does not permit changing that test file, so `bun run check` fails its type check.
- Options: (a) permit the change of `src/controller/containers/create-container.test.ts`, only to add `tmpfs: []` and `limits: { processes: 1 }` to each `ContainerSpec` literal (b) make `tmpfs` and `limits` optional in `ContainerSpec`
- Proposal: a, because a required limits field prevents a missing limit from becoming "no limit" and the other caller files are in T07 Files.
- Evidence: `grep -n 'ContainerSpec' docs/build/m2-workspace/sprint-01.md` shows `create-container.test.ts` in T05 tests and no `change` for it in T07 Files; `src/controller/containers/container-spec.ts` does not exist yet.
- Status: answered

Answer: Option a. M2-S1-T07 can change `src/controller/containers/create-container.test.ts`, only to add `tmpfs: []` and `limits: { processes: 1 }` to each `ContainerSpec` value. No assertion and no test name changes.

## Q-33 The bad_label messages are not given

- Task: M2-S1-T08
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T08 steps 4 and 5
- Quote: "A field that `DiscoveryData` does not have, and a `source` that is a URL with a user or a password, give `failure(\"bad_label\", ...)`." and "A key that does not start with `manamurl.` gives `failure(\"bad_label\", ...)`."
- Problem: The exact failure messages are not given, and the tests check only the reason `bad_label`.
- Options: (a) fixed messages: `<field>: unexpected field in discovery data`, `the source address has a credential`, and `<key> is not a name of a Manamurl label` (b) another fixed text for each case
- Proposal: a, because each message names the value that a person must change.
- Evidence: `grep -n 'bad_label' docs/build/m2-workspace/sprint-01.md` shows only the elided messages; `src/controller/data-model/object-labels.ts` and `src/controller/containers/container-spec.ts` do not exist yet.
- Status: answered

Answer: Option a. The messages are `<field>: unexpected field in discovery data`, `the source address has a credential` and `<key> is not a name of a Manamurl label`.

## Q-34 The default discovery data of makeTestWorkspace is not given

- Task: M2-S1-T08
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T08 step 7
- Quote: "The defaults are a new `id` of `<runId><4 digits>`, `projectId` `<runId>aaaa` and `displayName` `test-workspace`, which is `workspaceName` of the discovery data."
- Problem: `makeTestWorkspace` must give `branch`, `baseCommit`, `harness`, `projectName` and `source` of `DiscoveryData`, but the card gives no default values for them, and `configLabel` checks the object and the URL.
- Options: (a) fixed test defaults: `branch` `main`, `baseCommit` 40 zeros, `harness` `test`, `projectName` `test-project`, `source` `https://example.invalid/repo` (b) other fixed values
- Proposal: a, because the tests check only the presence of the config label and that no secret text is in it.
- Evidence: `grep -n 'DiscoveryData' docs/build/m2-workspace/sprint-01.md` gives the fields and no defaults; `src/testing/workspace-target.ts` does not exist yet.
- Status: answered

Answer: Option a. The defaults are `branch` `main`, `baseCommit` of 40 zeros, `harness` `test`, `projectName` `test-project` and `source` `https://example.invalid/repo`. No test contacts this address.

## Q-35 The Files line omits two test files that build ContainerSpec or MainContainerInput

- Task: M2-S1-T08
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T08 line Files and Gives
- Quote: "`type MainContainerInput = { workspaceId: string; projectId: string; image: string; limits: ResourceLimits; configLabel: Record<string, string> }`"
- Problem: T07 tests in `src/controller/containers/container-spec.test.ts` call `mainContainerSpec` with the old `MainContainerInput` fields `name`, `codeVolume` and `homeVolume` and build `ContainerSpec` values. T05 tests in `src/controller/containers/create-container.test.ts` also build `ContainerSpec` values. T08 changes required fields: `ContainerSpec` gains `labels`, and `MainContainerInput` changes its whole form. T08 Files does not name either test file, so `bun run check` fails its type check.
- Options: (a) permit changes to `src/controller/containers/container-spec.test.ts` and `src/controller/containers/create-container.test.ts`, only to update the `MainContainerInput` values and add `labels: {}` to each `ContainerSpec` literal (b) make `labels` optional in `ContainerSpec`
- Proposal: a, because the tests must exercise the new names and labels form and the other caller files are already in T08 Files.
- Evidence: `grep -n 'ContainerSpec\|MainContainerInput' docs/build/m2-workspace/sprint-01.md` shows the test files in T05 and T07 tests and no `change` for them in T08 Files; `src/controller/containers/container-spec.ts` does not exist yet.
- Status: answered

Answer: Option a. M2-S1-T08 can change `src/controller/containers/container-spec.test.ts` and `src/controller/containers/create-container.test.ts`, only to give `mainContainerSpec` the new `MainContainerInput` fields and to add `labels: {}` to each `ContainerSpec` value. No assertion that is not about these values and no test name changes.

## Q-36 The name_in_use message is not given

- Task: M2-S1-T10
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T10 steps 3 and 4
- Quote: "Else return `failure(\"name_in_use\", ...)`."
- Problem: The exact message for `failure(\"name_in_use\", ...)` is not given, and the tests check only the reason `name_in_use`.
- Options: (a) `<name>: a container with this name belongs to a different workspace` (b) another fixed text
- Proposal: a, because the message names the object and the cause for a person.
- Evidence: `grep -n 'name_in_use' docs/build/m2-workspace/sprint-01.md` shows only the elided message in T10; `src/controller/containers/workspace-objects.ts` does not exist yet.
- Status: answered

Answer: Option a. The message is `<name>: a container with this name belongs to a different workspace`. The same text is used for a running container with a different image.

## Q-37 The in_use message for a workspace volume is not given

- Task: M2-S1-T11
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T11 step 3
- Quote: "The refusal `object_in_use` of the engine gives `failure(\"in_use\", ...)`; each other `failure` goes back unchanged."
- Problem: The exact message for `failure(\"in_use\", ...)` is not given, and the tests check only the reason `in_use`.
- Options: (a) `<name>: the volume is in use by a container` (b) another fixed text
- Proposal: a, because the engine refusal `object_in_use` does not give the container names and the message names the volume and the cause.
- Evidence: `grep -n 'in_use' docs/build/m2-workspace/sprint-01.md` shows the elided message in T11 and the different repository volume message in step 4; `src/controller/containers/remove-object.ts` does not exist yet.
- Status: answered

Answer: Option a. The message is `<name>: the volume is in use by a container`.

## Q-38 The unknown result of a failed ps read is not given

- Task: M2-S1-T11
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T11 step 4
- Quote: "A read that gives `failure` or `unknown` returns `unknown` and removes nothing."
- Problem: The card does not give the cause and message of that `unknown`, especially when the read itself gives a `failure`.
- Options: (a) an `unknown` read goes back unchanged; a `failure` read gives `unknown(\"bad_answer\", <its message>)` (b) both give `unknown(\"interrupted\", \"the containers that use the volume are not known\")`
- Proposal: a, because a lost answer keeps its cause and a failed read cannot become a fact about who uses the volume.
- Evidence: `grep -n 'returns `unknown` and removes nothing' docs/build/m2-workspace/sprint-01.md` shows the sentence; `src/controller/containers/remove-object.ts` does not exist yet.
- Status: answered

Answer: Option a. An `unknown` of the read goes back unchanged. A `failure` of the read gives `unknown("bad_answer", <the message of the failure>)`. In the two cases nothing is removed.

## Q-39 the no_evidence messages of readAppliedProfile are not given

- Task: M2-S1-T12
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T12 step 4
- Quote: "An absent `OCIConfigPath`, an absent `linux.seccomp`, an absent entry, the text `unconfined`, a text that is not JSON, and a key that the schema does not know (for example `listenerPath`) give `failure(\"no_evidence\", <what is absent or not known>)`."
- Problem: The card gives a placeholder for the message of each `no_evidence` case, and neither ISO-40 nor the audit section of containers.md gives the text. The tests check only the reason `no_evidence`.
- Options: (a) one fixed message for each case: absent OCIConfigPath `the engine report has no OCIConfigPath`; absent linux.seccomp `the seccomp profile has no linux.seccomp`; absent SecurityOpt entry `the engine report has no seccomp security option`; unconfined `the seccomp profile is unconfined`; not JSON `the seccomp profile is not JSON`; unknown key `the seccomp profile has the unknown key <key>` (b) one fixed message for every case: `the container gives no evidence of its seccomp profile`
- Proposal: a, because each message names the value that is absent or not known, as the placeholder asks.
- Evidence: `python3 docs/build/tools/plan.py card M2-S1-T12` shows step 4; ISO-40 and section 4 of docs/specs/isolation/containers.md give no message text.
- Status: answered

Answer: Option a. The messages are: `the engine report has no OCIConfigPath`; `the seccomp profile has no linux.seccomp`; `the engine report has no seccomp security option`; `the seccomp profile is unconfined`; `the seccomp profile is not JSON`; `the seccomp profile has the unknown key <key>`.

## Q-40 the result of checkProfileIdentity for the role engine is not given

- Task: M2-S1-T12
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T12 step 6 and Gives `checkProfileIdentity`
- Quote: "It reads the applied profile and compares it with `profileFor(role, engine.facts.architecture)`. A difference gives `failure(\"different_profile\", \"the container has a different seccomp profile\")`."
- Problem: `profileFor` gives `failure(\"role_not_ready\", ...)` for the role `engine`, but the failure reasons of `checkProfileIdentity` are only `no_evidence` and `different_profile`, and step 6 gives no result for that failure. The tests do not call `checkProfileIdentity` with the role `engine`.
- Options: (a) `failure("no_evidence", <the message of profileFor>)` (b) `failure("different_profile", "the container has a different seccomp profile")`
- Proposal: a, because there is no expected profile to compare and the refusal stays a lack of evidence rather than a difference.
- Evidence: M2-S1-T04 step 6 (Q-26) makes `profileFor("engine", ...)` give `failure("role_not_ready", "the engine container comes with M2-S10")`; step 6 of T12 omits it.
- Status: answered

Answer: Option a. A `failure` of `profileFor` gives `failure("no_evidence", <the message of profileFor>)`. Without an expected profile the check does not pass.

## Q-41 the result of basicAudit for a failed inspect is not given

- Task: M2-S1-T14
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T14 step 4
- Quote: "For each target it calls `engine.inspect(\"container\", name)`. Absent gives `failure(\"audit_failed\", \"<name>: the engine has no such container\")`. `unknown` stays `unknown`."
- Problem: `engine.inspect` can also give a `failure` of `EngineRefusal`, but step 4 gives no result for it, and the failure reason of `Audit` is only `audit_failed`. The tests do not call `basicAudit` with a failed inspect.
- Options: (a) `failure("audit_failed", "<name>: <message>")`, the same form as step 5 (b) another fixed message
- Proposal: a, because step 5 already gives this form for a failed `checkProfileIdentity` and the container name and cause stay visible.
- Evidence: M2-S1-T01 step 5 makes `HostEngine.inspect` give `Outcome<Found<unknown>, EngineRefusal>`; T14 step 4 names only `ABSENT` and `unknown`.
- Status: answered

Answer: Option a. A `failure` of the inspect gives `failure("audit_failed", "<name>: <message>")`.

## Q-42 the order of the inspect and profile checks in basicAudit is not given

- Task: M2-S1-T14
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T14 steps 4 and 5
- Quote: "For each target it calls `engine.inspect(\"container\", name)`... Then `basicAudit` calls `checkProfileIdentity`."
- Problem: The card does not say whether it inspects one target and then checks that profile before the next target, or inspects all targets first and then checks the profiles, nor whether a result other than `success` stops the remaining checks. The tests check only the final result.
- Options: (a) for each target in the sequence: inspect it and then call `checkProfileIdentity`, and stop at the first result other than `success` (b) inspect all targets first, then call `checkProfileIdentity` for each target, and stop at the first result other than `success`
- Proposal: a, because a refused target must stop the audit before more engine calls are sent for other targets.
- Evidence: T14 steps 4 and 5 give no sequence between the two calls; the test `ISO-24: an absent container fails the audit` checks only the reason.
- Status: answered

Answer: Option a. For each target in its sequence: inspect it, then call `checkProfileIdentity`. The first result that is not `success` ends the audit, and no command is sent for the targets after it.

## Q-43 The ISO-5 test of T03 permits only one --security-opt pair

- Task: M2-S1-T05
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T05 step 1 and line Files; src/controller/containers/container-spec.test.ts
- Quote: "--security-opt seccomp=/dev/stdin"
- Problem: The test `ISO-5: the main container and the gate get no-new-privileges` of M2-S1-T03 requires exactly one word `--security-opt` in the arguments. M2-S1-T05 adds a second pair, and its line Files does not permit a change of that test file.
- Options: (a) M2-S1-T05 can change that test: it requires exactly one pair `--security-opt no-new-privileges` and permits other `--security-opt` pairs (b) render the two values after one `--security-opt`
- Proposal: a, because the requirement ISO-5 is about `no-new-privileges` and the engine takes one value for each `--security-opt`.
- Evidence: `bun test src/controller/containers/container-spec.test.ts` after step 1: `expect(positions).toHaveLength(1)` fails
- Status: answered

Answer: Option a. M2-S1-T05 can change the test `ISO-5: the main container and the gate get no-new-privileges` in `src/controller/containers/container-spec.test.ts`: the test requires that exactly one `--security-opt` is followed by `no-new-privileges`, for each of the three roles, and it permits other `--security-opt` pairs. The test name stays. No other test of the file changes.

## Q-44 A card that changes ContainerSpec or MainContainerInput breaks test files of earlier cards that its line Files does not name

- Task: M2-S1-T07
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T07 line Files (and in the same way M2-S1-T08, T09 and T10); tests/e2e/volumes.test.ts
- Quote: "`type MainContainerInput = { name: string; image: string; codeVolume: string; homeVolume: string; limits: ResourceLimits }`"
- Problem: `tests/e2e/volumes.test.ts` of M2-S1-T06 calls `mainContainerSpec` without the new necessary field `limits`, so the type check fails. The line Files of M2-S1-T07 does not name that file. Q-30, Q-32 and Q-35 gave the permission for single files only.
- Options: (a) one rule for the sprint: a card of M2-S1 that adds or changes a necessary field of `ContainerSpec`, `MainContainerInput` or the input of `makeTestWorkspace` can change each test file of an earlier card that builds such a value, only to give the new fields (b) a permission for each file
- Proposal: a, because the same fault comes again with each card that grows these types.
- Evidence: `bun run typecheck` after M2-S1-T07: tests/e2e/volumes.test.ts: Property 'limits' is missing
- Status: answered

Answer: Option a. A card of M2-S1 that adds or changes a necessary field of `ContainerSpec`, `MainContainerInput` or the input of `makeTestWorkspace` can change each test file of an earlier card (below `src/` and `tests/e2e/`) that builds such a value, only to give the new fields with values that keep the meaning of the test. No assertion and no test name changes. The last message of the session names each such file.

## Q-45 User 0 without capabilities cannot write to the repository volume also without :ro

- Task: M2-S1-T09
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T09 table Tests, `DAT-26 DAT-28: the workspace reads the repository volume and cannot change it`
- Quote: "A second workspace whose `:ro` volume the test replaces by the same volume without `:ro` permits it for user 0."
- Problem: The helper writes the volume as user 59000, so its directory belongs to 59000:59000 with the mode 755. The main container drops all capabilities (ISO-2), so user 0 of the container cannot write there: `touch` ends with 1 and `Permission denied`. The control of the test fails on a real engine.
- Options: (a) the control uses user 59000:59000, the owner of the directory: without `:ro` the `touch` ends with 0 (b) the control adds the capability DAC_OVERRIDE to the second workspace
- Proposal: a, because it changes only the one thing that the test is about, the `:ro` of the mount.
- Evidence: on podman 6.2.1 rootless: `podman run --cap-drop ALL --user 0 -v <volume>:/x <workspace image> touch /x/b` after a helper wrote the volume: `touch: cannot touch '/x/b': Permission denied`; the same with `--user 59000:59000` ends with 0
- Status: answered

Answer: Option a. In the second workspace (the same volume without `:ro`), `touch /manamurl/repo/b` runs as user `59000:59000` and must end with 0. The first workspace keeps its two assertions: user 59000 and user 0 get `Read-only file system`. The same holds for a control of this kind in a later test of the sprint: the user of a control is the owner of the directory, because user 0 has no capability.

## Q-46 Podman reports the state `stopped` for a short time after the attached start ended

- Task: M2-S1-T09
- Date: 2026-12-29
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T09 steps 4 and 5
- Quote: "If `State.Status` is `exited`, take `State.ExitCode`"
- Problem: On Podman the read that follows `start --attach` can show `State.Status` `stopped`: the process ended and has its exit code, but the engine did not yet clean the container up. `runHelper` then gives `unknown("interrupted", ...)` for a helper that ended, and leaves the container. The end-to-end test fails in about one run of three.
- Options: (a) `stopped` and `exited` are the two states of an ended container; each one gives `State.ExitCode` (b) read again until the state is `exited`
- Proposal: a, because the exit code is already correct in the state `stopped` and no wait is necessary.
- Evidence: podman 6.2.1 rootless, 24 times `podman create ... sh -c "cat > /tmp/a; exit 7"`, `podman start --attach --interactive`, `podman inspect`: 16 times `exited/7`, 8 times `stopped/7`; `podman rm` without a force option removes the container in the two states
- Status: answered

Answer: Option a. `runHelper` takes `State.ExitCode` if `State.Status` is `exited` or `stopped`. Each other state, and an exit code that is not an integer, give `unknown("interrupted", "it is not known if the helper container ended")` as before. Docker has only `exited`. A later card that reads the end of a container on Podman uses the same rule.

## Q-47 The read before each stop changes the first stop that a test of M2-S1-T10b expects

- Task: M2-S1-T11
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T11 step 6 and line Files; src/controller/containers/workspace-objects.test.ts, test `DAT-27: a removal of the containers keeps the volumes`
- Quote: "In `removeWorkspaceContainers`, read each container before the `stop` ... An absent container goes to the next name."
- Problem: The test of M2-S1-T10b expects the first `stop` for `manamurl-<id>-engine`. The model has no engine container, and with step 6 an absent container gets no `stop`, so the first `stop` is for the main container. The line Files of M2-S1-T11 does not name that test file.
- Options: (a) M2-S1-T11 can change that one expectation: the first `inspect` of the removal is for `manamurl-<id>-engine` (the sequence stays proven) and the first `stop` is for the main container (b) keep a `stop` for absent containers
- Proposal: a, because the test is about the sequence of the removal, and the read now comes first in that sequence.
- Evidence: none (the agent of M2-S1-T11 asked before the change)
- Status: answered

Answer: Option a. M2-S1-T11 can change the test `DAT-27: a removal of the containers keeps the volumes` in `src/controller/containers/workspace-objects.test.ts`, and only its expectation about the first `stop`: the first `inspect` call of the removal is for `manamurl-<id>-engine`, and the first `stop` is `stop --time 10 manamurl-<id>` for the main container. The test name and all other assertions stay.

## Q-48 the exact message for bad_report is not given

- Task: M2-S2-T01
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T01 step 2
- Quote: "An absent `HostConfig` or `Config` gives `failure(\"bad_report\", ...)`."
- Problem: The card gives the reason `bad_report` but leaves the message text open; the failure also covers every other schema failure of `parseReport`.
- Options: (a) every schema failure gives `failure("bad_report", "the engine report is not readable")` (b) separate exact sentences name the absent object or invalid field
- Proposal: a, because the reason already identifies the fault for code and one sentence covers all schema failures.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-02.md --warnings` prints WARNING [failure-text] at M2-S2-T01 step 2
- Status: answered

Answer: Option a. Each schema failure of `parseReport` gives `failure("bad_report", "the engine report is not readable")`.

## Q-49 the exact messages for bad_status are not given

- Task: M2-S2-T06
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T06 step 1
- Quote: "An absent line and a line that is there two times give `failure(\"bad_status\", ...)`."
- Problem: The card gives the reason `bad_status` but not the message for an absent line or for a line that is there two times.
- Options: (a) use `failure("bad_status", "the kernel status has no <field> line")` for an absent line and `failure("bad_status", "the kernel status has more than one <field> line")` for a repeated line, with `<field>` one of `CapEff`, `CapBnd`, `NoNewPrivs` and `Seccomp` (b) use one message for both cases
- Proposal: a, because the field and the fault are then visible to a person without opening the status text.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-02.md --warnings` prints WARNING [failure-text] at M2-S2-T06 step 1
- Status: answered

Answer: Option a. An absent line gives `failure("bad_status", "the kernel status has no <field> line")`, a line that is there two times gives `failure("bad_status", "the kernel status has more than one <field> line")`. `<field>` is the first of `CapEff`, `CapBnd`, `NoNewPrivs`, `Seccomp` with the fault.

## Q-50 the message and external text of no_answer are not given

- Task: M2-S2-T06
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T06 step 2
- Quote: "An exit code that is not 0 gives `unknown(\"no_answer\", <stderr>)`."
- Problem: `unknown` needs a Manamurl message and may carry the program text as `externalText`; the step puts the program's stderr in the message and names neither the exact message nor the external text.
- Options: (a) use `unknown("no_answer", "the kernel status could not be read", stderr)` (b) use `unknown("no_answer", `the kernel status could not be read: ${stderr}`)`
- Proposal: a, because the program's stderr is outside text and belongs in `externalText`.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-02.md --warnings` prints WARNING [failure-text] at M2-S2-T06 step 2
- Status: answered

Answer: Option a. An exit code that is not 0 gives `unknown("no_answer", "the kernel status could not be read", stderr)`: the text of the program is the external text.

## Q-51 the message of audit_failed for an empty list or a list without a workspace target is not given

- Task: M2-S2-T07
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T07 step 5
- Quote: "`passed` is `true` only if the list of targets has the role `workspace`, each container has a check, and each check is `ok`. Else give `failure(\"audit_failed\", \"<container>: <check>\")` with one `<container>: <check>` for each check that is not `ok`, joined with `, `."
- Problem: An empty list, a list without a target of the role `workspace` or a container without a check can fail `passed` while there is no non-ok check from which the message template can be built.
- Options: (a) use `failure("audit_failed", "the list of containers has no main container")` for an empty list or no workspace target and `failure("audit_failed", "<container>: no checks")` for a container without a check (b) use another exact sentence
- Proposal: a, because that sentence already decides the same case in `checkpoint` of `startup-sequence.ts`.
- Evidence: source `src/controller/containers/startup-sequence.ts` line 21; the card test requires an empty list to give `audit_failed`
- Status: answered

Answer: Option a. An empty list and a list without a target of the role `workspace` give `failure("audit_failed", "the list of containers has no main container")`. A container without a check gives the part `<container>: no checks` in the joined message.

## Q-52 auditRecorder on a closed store cannot give a result without a change of store.ts

- Task: M2-S2-T08
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T08 line Files and test ISO-36
- Quote: "On a closed store, `auditRecorder` does not give `success`."
- Problem: `Store.transact` with a write after `store.close()` never answers, because `store.ts` keeps no closed mark and sends the write to the terminated worker; the line Files does not permit changing `src/controller/store/store.ts`.
- Options: (a) permit the card to change `src/controller/store/store.ts` so that `transact` gives `failure("not_writable", ...)` after `close()` (b) remove this assertion from the test
- Proposal: a, because a closed store should refuse a write and other callers get the same protection.
- Evidence: a probe calling `openStore`, `close()`, then `transact` with one `put` on the same store did not answer after 1000 ms; `transactInternal` and `runTransact` have no closed check
- Status: answered

Answer: Option a. M2-S2-T08 can change `src/controller/store/store.ts`: after `close()` started, `transact` gives `failure("not_writable", "the store is closed")` and sends nothing to the writer. No other behavior of the store changes, and each test of `src/controller/store/` must pass unchanged. The card can also add one test `STO-3: a write after the close is refused` to `src/controller/store/write-failure.test.ts`.

## Q-53 remove of the word --user alone leaves its value in the arguments

- Task: M2-S2-T01
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T01 table Tests, `ISO-25 ISO-26: the audit sees a weaker container on the engine` (and each later card of M2-S2 that removes an option with a value)
- Quote: "With `remove: [\"--user\"]`, `user` is `fail`."
- Problem: `change.remove` of `makeTestWorkspace` removes one word, except for `--cap-drop`, `--security-opt` and a text of the form `<option> <value>`. `remove: ["--user"]` leaves the value `59000:59000` as a word of its own, the engine takes it as the image name, and the creation fails (`Error text not known`).
- Options: (a) the test gives the pair: `remove: ["--user 59000:59000"]` (b) change `applyChange` so that each option removes its value
- Proposal: a, because the form `<option> <value>` exists for this and names exactly what goes away.
- Evidence: `bun test tests/e2e/audit.test.ts` on podman 6.2.1 rootless: `error: Error text not known` at the creation of the third workspace; `podman create` with `--privileged` and the other options succeeds
- Status: answered

Answer: Option a. A test that removes an option with a value gives the pair in one text, for example `remove: ["--user 59000:59000"]`. This holds for each card of M2-S2 (for example `--pids-limit 512`, `--memory 1024m`, `--cpus 1.5`, `--network none`). The words `--cap-drop` and `--security-opt` alone keep their special handling.

## Q-54 A container without --user has the user 59000:59000 of the image

- Task: M2-S2-T01
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T01 table Tests, `ISO-25 ISO-26: the audit sees a weaker container on the engine`
- Quote: "With `remove: [\"--user\"]`, `user` is `fail`."
- Problem: The workspace image has `USER 59000:59000`. A container that is made without `--user` has `Config.User` `59000:59000` in the report of the engine, so the check `user` is `ok` and the control of the test fails. The container is not weaker.
- Options: (a) the control gives a different user: `remove: ["--user 59000:59000"]` and `add: ["--user", "0:0"]`; then `user` is `fail` (b) the audit compares with the user of the option and not with the report
- Proposal: a, because the audit must judge what the engine reports, and user 0 is the weaker container that ISO-26 is about.
- Evidence: `podman image inspect <workspace image> --format '{{.Config.User}}'` prints `59000:59000`; `bun test tests/e2e/audit.test.ts` on podman 6.2.1: `Expected: "fail" Received: "ok"` at the last assertion
- Status: answered

Answer: Option a. The control workspace has `remove: ["--user 59000:59000"]` and `add: ["--user", "0:0"]`, and its check `user` must be `fail`. A later card that needs a workspace with a different user does it in the same way.

## Q-55 Rootless Podman does not report a device of --device in HostConfig.Devices

- Task: M2-S2-T03
- Date: 2026-12-29
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T03 table Tests, `ISO-29 ISO-33 ISO-34: the audit sees the three weaker containers on the engine`; docs/specs/isolation/containers.md ISO-34
- Quote: "`add: [\"--device\", \"/dev/null:/dev/test\"]` for `devices`"
- Problem: A rootless Podman gives a device to a container as a bind mount in the OCI configuration (`destination /dev/test`, `type bind`, `source /dev/null`). Its report has `HostConfig.Devices: []` and `Mounts: []` for this container, so the check `devices` of ISO-34 is `ok` and the control of the test fails. The audit as specified does not see such a device on a rootless Podman.
- Options: (a) the end-to-end test of M2-S2-T03 has the two controls that the report shows (no-new-privileges, read-only root); a fix task after M2-S2-T09 adds a check `device-mounts` to the audit that reads the OCI configuration file of a Podman container and refuses a bind mount with a source below `/dev/`, with the control of `--device` in its end-to-end test (b) keep the control and let the test fail on Podman
- Proposal: a, because the device must not pass the audit, and the report alone cannot show it.
- Evidence: podman 6.2.1 rootless: `podman create --device /dev/null:/dev/test ...`, `podman inspect --format '{{json .HostConfig.Devices}} {{json .Mounts}}'` prints `[] []`; the file of `OCIConfigPath` has `{"destination":"/dev/test","type":"bind","source":"/dev/null",...}` in `mounts`
- Status: answered

Answer: Option a. The end-to-end test of M2-S2-T03 keeps its name and checks: without a change the three checks are `ok`; `remove: ["--security-opt no-new-privileges"]` gives `fail` for `no-new-privileges`; `remove: ["--read-only"]` gives `fail` for `read-only-root`. The control with `--device` is not in this test: the fix task `audit-device-mounts` (after M2-S2-T09) adds it together with the check that can see it. The check `devices` of the report stays as the card has it (ISO-34 for Docker and for a Podman that reports the devices). This is an addition to the specification; the person is told in the sprint report.

## Q-56 The owner of /usr/bin is user 0, so the write control must use user 0

- Task: M2-S2-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-02.md M2-S2-T09 table Tests, `TST-12: a workspace process has no capabilities and cannot write to system files`
- Quote: "with `remove: [\"--read-only\"]`, the same write as the owner user `59000:59000` has exit code 0 (Q-45)"
- Problem: `/usr/bin` of the workspace image belongs to `0:0` with the mode 755. User 59000 is not its owner, so the write fails also with a writable root (exit code 2, `Permission denied`), and the control fails. Q-45 is about a volume that belongs to 59000, not about the image.
- Options: (a) the control writes as user `0:0`, the owner of `/usr/bin`: with `remove: ["--read-only"]` the exit code is 0, with the read-only root it is not 0 (b) remove the control
- Proposal: a, because it shows that the read-only root is what stops the write of user 0, which has no capability.
- Evidence: podman 6.2.1 rootless, container with `--cap-drop ALL` and a writable root: `podman exec --user 59000:59000 ... sh -c "echo x >> /usr/bin/x"` exit 2; the same with `--user 0:0` exit 0; `ls -ldn /usr/bin` prints `drwxr-xr-x 1 0 0`
- Status: answered

Answer: Option a. With `remove: ["--read-only"]`, the write to `/usr/bin/x` as user `0:0` has exit code 0. The other assertions of the test stay: in the unchanged workspace each of the four writes as user 59000 fails, and the write to `/usr/bin/x` as user 0 fails.

## Q-57 the message of bad_version is not given

- Task: M2-S3-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b step 3
- Quote: "A Docker version without two numbers gives `failure(\"bad_version\", ...)`, not a network without the option."
- Problem: The card gives the reason `bad_version` but leaves the message text open. No specification or source file decides it.
- Options: (a) `failure("bad_version", "the Docker version is not readable")` (b) `failure("bad_version", "the Docker version has no two numbers")`
- Proposal: a, because it matches the wording of the engine report message in `src/controller/containers/audit-report.ts`.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T01b step 3
- Status: answered

Answer: Option a: `failure("bad_version", "the Docker version is not readable")`.

## Q-58 the message of no_free_subnet is not given

- Task: M2-S3-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b step 5
- Quote: "Without a free one, give `failure(\"no_free_subnet\", ...)`."
- Problem: The card gives the reason `no_free_subnet` but leaves the message text open. No specification or source file decides it.
- Options: (a) `failure("no_free_subnet", "there is no free /28 subnet in 10.213.0.0/16")` (b) `failure("no_free_subnet", "no free /28 subnet in 10.213.0.0/16")`
- Proposal: a, because it is a complete sentence for a person.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T01b step 5
- Status: answered

Answer: Option a: `failure("no_free_subnet", "there is no free /28 subnet in 10.213.0.0/16")`.

## Q-59 the unknown result from a failed network read is not given

- Task: M2-S3-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b step 4
- Quote: "A `failure` or `unknown` of one read gives `unknown` and makes no network."
- Problem: When a read returns `failure`, the card does not give the cause, message or external text of the `unknown` result it must return. It also does not say whether an existing `unknown` keeps its cause, message and external text.
- Options: (a) on `failure`, give `unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, result.externalText)`; on `unknown`, give `unknown(result.cause, result.message, result.externalText)`, as `src/controller/engine-results/container-list.ts` does (b) give another exact cause and message
- Proposal: a, because that is the source pattern for a failed read of engine objects.
- Evidence: `src/controller/engine-results/container-list.ts` lines 245-252 convert a `failure` read to `unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, result.externalText)`
- Status: answered

Answer: Option a. A `failure` of a read gives `unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, result.externalText)`; an `unknown` of a read goes back with its cause, message and external text. No network is made.

## Q-60 the real engine network inspect fields are not confirmed by the source

- Task: M2-S3-T01b
- Date: 2026-12-30
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b table Tests, `EGR-1 EGR-3: an internal network has no direct route out` and `EGR-4: the internal network has no name server`
- Quote: "`network inspect` has the subnet and the label `manamurl.subnet`." and "`network inspect` has `dns_enabled` `false`."
- Problem: The end-to-end tests check fields `subnets`, `labels` and `dns_enabled` of a real rootless Podman `network inspect` report. No earlier source file reads a network inspect report; only the object model that this card adds has those fields, so we cannot tell from the source that the real engine fills them with those names.
- Options: (a) keep the fields and the assertions; rootless Podman reports them in the network inspect JSON (b) read another engine output for these checks
- Proposal: a, because step 8 already names these Podman fields, and the person can confirm them on podman@local.
- Evidence: `grep -rn "dns_enabled\|subnets" src tests scripts` finds no reader of a network inspect report before this card; `src/testing/object-model.ts` has no network inspect before this card
- Status: answered

Answer: Option a, confirmed on the test machine (podman 6.2.1 rootless, netavark). `podman network inspect` of a network made with `--internal --disable-dns --subnet 10.213.255.240/28 --label manamurl.subnet=10.213.255.240/28` gives a list with one object that has `"subnets":[{"subnet":"10.213.255.240/28"}]`, `"internal":true`, `"dns_enabled":false` and `"labels":{"manamurl.subnet":"10.213.255.240/28"}`. The entry of `subnets` has no `gateway` for an internal network: no assertion can need one.

## Q-61 what testImages does when the container program does not build is not given

- Task: M2-S3-T02b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T02b step 4
- Quote: "In `workspace-target.ts`, let `testImages` call `buildContainerProgram(process.arch)` one time for each test process, and give the result of `containerPrograms(\"dist/manamurl-container\")` as `programs`."
- Problem: `buildContainerProgram` returns an exit code and `containerPrograms` returns an `Outcome` with `failure("not_built", ...)`. The card does not say what `testImages`, which returns a promise of images, does for a nonzero exit code or for the `not_built` failure. It also does not say what happens if a stale `dist/manamurl-container` is present when the build fails.
- Options: (a) if `buildContainerProgram` returns a number that is not 0, throw `new Error("the container program did not build")`; if `containerPrograms` gives `failure`, throw `new Error(result.message)` (b) ignore a nonzero build code and only throw on the `not_built` failure
- Proposal: a, because a stale program file must not become an image input after a failed build, and the existing `testImages` already throws `new Error(result.message)` when an image build is not `success`.
- Evidence: `src/testing/workspace-target.ts` lines 67-91 throw `new Error(result.message)` for a failed `ensureWorkspaceImages`; T02b step 4 names no result handling for the build or the `Outcome`
- Status: answered

Answer: Option a. A result of `buildContainerProgram` that is not 0 throws `new Error("the container program did not build")`, before `containerPrograms` is called. A `failure` of `containerPrograms` throws `new Error(result.message)`.

## Q-62 the new fields of ContainerSpec break source files that Files does not name

- Task: M2-S3-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T03 line Files and step 1
- Quote: "Add `env` and render `--env <k>=<v>`. All earlier callers give `env: {}`."
- Problem: `ContainerSpec` gains the required field `env`, so the earlier source files `src/controller/containers/helper-container.ts` (it builds a `ContainerSpec`) and `src/controller/containers/main-container.ts` (it returns a `ContainerSpec`) no longer typecheck. Neither is in the card's line Files, and Q-44 permits changes only to test files. The test files that also need `env: {}` are covered by Q-44.
- Options: (a) add `src/controller/containers/helper-container.ts` and `src/controller/containers/main-container.ts` to the line Files (b) make `env` optional in `ContainerSpec` with a default of `{}`
- Proposal: a, because step 1 already says all earlier callers give `env: {}`, and making `env` optional would weaken the Gives signature.
- Evidence: `grep -rn "ContainerSpec" src/controller/containers` finds object literals in `helper-container.ts` line 38 and `main-container.ts` line 18; `container-spec.ts` line 15 currently has no `env` member
- Status: answered

Answer: Option a. M2-S3-T03 may change `src/controller/containers/helper-container.ts` and `src/controller/containers/main-container.ts`, only to give `env: {}`. Its last message names the two files.

## Q-63 the message of bad_network is not given

- Task: M2-S3-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T03 step 1
- Quote: "An address that is not an IPv4 address, or a name that is not a container name, gives `failure(\"bad_network\", ...)`."
- Problem: The card gives the reason `bad_network` but leaves the message text open. No specification or source file decides it.
- Options: (a) `failure("bad_network", "<address> is not an IPv4 address")` for the address and `failure("bad_network", "<name> is not a container name")` for the name (b) one text `failure("bad_network", "the network of the container is not valid")`
- Proposal: a, because `container-spec.ts` uses the form `<value> is not a <thing>` for `bad_name` and `bad_label`.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T03 step 1
- Status: answered

Answer: Option a: `failure("bad_network", "<address> is not an IPv4 address")` and `failure("bad_network", "<name> is not a container name")`.

## Q-64 the result after name_in_use in ensureOutNetwork is not given

- Task: M2-S3-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T03 step 3
- Quote: "After `name_in_use`, read it again: a second controller can make it at the same time, and a network that is there is a `success`."
- Problem: The card does not say what result `ensureOutNetwork` gives when the read after `name_in_use` reports that the network is absent, or when that read is a `failure` or `unknown`.
- Options: (a) a found network gives `success(true)`; `found: false` returns the original `failure("name_in_use", ...)`; a read `failure` or `unknown` goes back unchanged (b) every result that is not a found network returns the original `name_in_use`
- Proposal: a, because a read that failed cannot confirm the network and an absent network did not appear, while a found network is the case the card calls success.
- Evidence: step 3 names only the found case; `src/controller/containers/volumes.ts` returns the after-read `failure` or `unknown` in its unknown path
- Status: answered

Answer: Option a. After `name_in_use`: a network that is found gives `success(true)`; `found: false` gives the first `failure("name_in_use", ...)` again; a `failure` or `unknown` of the read goes back unchanged.

## Q-65 the message of bad_rule is not given

- Task: M2-S3-T04
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T04 step 1
- Quote: "An empty name, `*` alone, `*` at a different place, a port outside 1 to 65535, a white space and a second colon give `failure(\"bad_rule\", ...)`."
- Problem: The card gives the reason `bad_rule` but leaves the message text open. No specification or source file decides it.
- Options: (a) `failure("bad_rule", "<text> is not a rule")` for any damaged rule text (b) one text `failure("bad_rule", "the rule is not valid")`
- Proposal: a, because T09 uses the form `<source>: <rule> is not a rule` and this message gives the same wording for one rule.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T04 step 1
- Status: answered

Answer: Option a: `failure("bad_rule", "<text> is not a rule")`, with the text of the rule as it was given.

## Q-66 the message and handling of listen address_in_use are not given

- Task: M2-S3-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T08 Gives `ProxyServer` and step 7
- Quote: "`listen(address: string, port: number): Promise<Outcome<{ port: number }, \"address_in_use\">>`" and "In `gate-main.ts`, use `startProxy` in the place of the fixed `403`."
- Problem: `ProxyServer.listen` returns a `failure` with reason `address_in_use`, but the card gives no exact message for that failure. It also does not say what `runGate` in `gate-main.ts` does when `listen` returns that failure: return 1, keep listening nowhere, or try again when the 200 ms address read runs again.
- Options: (a) `failure("address_in_use", "the gate address <address> is in use")`; `runGate` keeps no listener and tries again on the next 200 ms address read (b) `failure("address_in_use", "port 3128 is in use at <address>")`; `runGate` returns 1
- Proposal: a, because T02 step 4 already re-reads the addresses each 200 ms, and a temporary address conflict must not end the gate process.
- Evidence: T08 step 1 and step 7 name no message for `address_in_use` and no result handling for `listen`; `ProxyServer` in Gives has that failure reason
- Status: answered

Answer: Option a: `failure("address_in_use", "the gate address <address> is in use")`. `runGate` keeps no listener for that address, does not end, and tries again at the next address read after 200 ms.

## Q-67 the message of name_in_use is not given

- Task: M2-S3-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T10 step 2
- Quote: "A different `manamurl.workspace` label gives `failure(\"name_in_use\", ...)` and removes nothing."
- Problem: The card gives the reason `name_in_use` but leaves the message text open, for a gate container and for a network. No specification or source file decides it for this function.
- Options: (a) one text for both: `"<name>: the object belongs to a different workspace"` (b) by kind, following `src/controller/containers/workspace-objects.ts`: `"<name>: a container with this name belongs to a different workspace"` for the gate and `"<name>: a network with this name belongs to a different workspace"` for the network
- Proposal: b, because it keeps the exact wording that `workspace-objects.ts` already uses for a container.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-03.md --warnings` prints WARNING [failure-text] at M2-S3-T10 step 2; `workspace-objects.ts` line 73 has `the name: a container with this name belongs to a different workspace`
- Status: answered

Answer: Option b: `"<name>: a container with this name belongs to a different workspace"` for the gate and `"<name>: a network with this name belongs to a different workspace"` for the network.

## Q-68 the Gives TestWorkspace omits the volumes member that an earlier test uses

- Task: M2-S3-T10b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T10b line Gives and line Files
- Quote: "`TestWorkspace` in `src/testing/workspace-target.ts`: `type TestWorkspace = { engine: HostEngine; id: string; name: string; images: { workspace: string; helper: string }; targets: AuditTarget[]; exec(argv: string[], user?: string): Promise<ProgramResult>; replace(): Promise<void>; cleanup(): Promise<void> }`"
- Problem: The source `TestWorkspace` has `volumes: { code: string; home: string }`, and `tests/e2e/labels.test.ts` uses `workspace.volumes.code` and `workspace.volumes.home`. If T10b changes the type to the Gives signature, it removes `volumes` and breaks that earlier test file, which is not in the line Files. This is not a new necessary field, so Q-44 does not cover it. Keeping `volumes` contradicts the Gives signature.
- Options: (a) keep `volumes: { code: string; home: string }` in `TestWorkspace` and change the line Gives to include it plus `targets` (b) add `tests/e2e/labels.test.ts` to the line Files and change its uses of `workspace.volumes` to the volume names another way
- Proposal: a, because `volumes` is already part of the source type and other tests use it; T10b only adds `targets`.
- Evidence: `src/testing/workspace-target.ts` line 50 has `volumes: { code: string; home: string }`; `tests/e2e/labels.test.ts` line 55 loops over `[workspace.volumes.code, workspace.volumes.home]`
- Status: answered

Answer: Option a. `TestWorkspace` keeps `volumes: { code: string; home: string }`; M2-S3-T10b only adds `targets`. The line Gives of the card is read with `volumes` in it; the file is the reference.

## Q-69 A rootless Podman cannot connect a network to a container without --network

- Task: M2-S3-T01
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01 table Tests, `the destination answers on each port and keeps a log`
- Quote: "After `attach` of a container of `makeTestWorkspace` that has `remove: [\"--network none\"]`"
- Problem: A container of a rootless Podman that is made without `--network` has the network mode `pasta`. `network connect` refuses such a container (`Error: "pasta" is not supported: invalid network mode`), so `attach` throws. `network connect` works for a container that is in a bridge network.
- Options: (a) the workspace of the test has `remove: ["--network none"]` and `add: ["--network", "bridge"]` (the default bridge network of the engine), then `attach` connects the network of the destination (b) the workspace is made in the network of the destination and the test does not call `attach`
- Proposal: a, because the test must show that `attach` works, and the later cards attach containers that are in a bridge network.
- Evidence: podman 6.2.1 rootless: `podman run -d <image>` then `podman network connect <net> <container>` prints `Error: "pasta" is not supported: invalid network mode`; with `--network <bridge network>` at the creation, `network connect` of a second network has exit code 0
- Status: answered

Answer: Option a. The workspace of the test has `remove: ["--network none"]` and `add: ["--network", "bridge"]`. `attach` is for a container that is in a bridge network; this holds for each later card of M2-S3 that calls `attach`.

## Q-70 The engine does not route between two bridge networks, so the open control cannot reach the destination

- Task: M2-S3-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T01b table Tests, `EGR-1 EGR-3: an internal network has no direct route out`
- Quote: "With `internal: false`, the first one prints `destination 80`."
- Problem: The destination is in a bridge network of its own. Podman (netavark) drops packets from one bridge network to another one, as Docker does. A container in a network of `createNetwork` with `internal: false` gets no answer from the destination (curl exit code 28), so the control fails although the network is open.
- Options: (a) the control reads the route table: in the open network `/proc/net/route` of the container has a default route (a line whose second field is `00000000`), in the internal network it has none (b) attach the destination to the open workspace
- Proposal: a, because it shows the difference between the two networks without a packet to any other network, and b would give the same answer for an internal network.
- Evidence: podman 6.2.1 rootless: container in bridge network A, `curl --connect-timeout 5 http://<address in bridge network B>/` has exit code 28, from network B itself the answer is 200; `nft list ruleset` has the chains `NETAVARK-ISOLATION-1` to `-3` with each bridge; `cat /proc/net/route` in a container of an `--internal` network has only the line of the subnet, in an open network also `eth0 00000000 <gateway> 0003`
- Status: answered

Answer: Option a. The test keeps the two `curl` assertions with exit code 7 for the internal network and the `network inspect` assertions. The control with `internal: false` is: `cat /proc/net/route` in a container of that network has a line whose second field is `00000000`; the same command in the container of the internal network has no such line. No assertion needs a packet from one bridge network to a different one; a later card reaches the destination only from a container that `attach` connected (Q-69).

## Q-71 The object model of the tests does not know --env and --ip as options with a value

- Task: M2-S3-T10b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T10b line Files
- Quote: "Files: change `src/controller/containers/workspace-objects.ts`; change `src/controller/containers/workspace-objects.test.ts`; change `src/controller/containers/main-container.ts`; change `src/controller/containers/seccomp-support.test.ts`; change `src/testing/workspace-target.ts`"
- Problem: The main container now gets `--env <k>=<v>` and `--ip <address>`. `VALUE_OPTIONS` of `src/testing/object-model.ts` has neither, so the model takes their values for the image, and the unit tests of the card fail. The file is not in the line Files.
- Options: (a) M2-S3-T10b may add `--env` and `--ip` to `VALUE_OPTIONS` of `src/testing/object-model.ts` (b) the tests avoid the model
- Proposal: a, because it is an addition to a test double and changes no assertion.
- Evidence: `src/testing/object-model.ts` line 28: `VALUE_OPTIONS` has `--label`, `--user`, `--network` and others, not `--env` and `--ip`
- Status: answered

Answer: Option a. M2-S3-T10b may change `src/testing/object-model.ts`, only so that it reads `--env` and `--ip` as options with a value. Its last message names the file.

## Q-72 The gate test asks for example.org, which the real proxy of M2-S3-T08 permits

- Task: M2-S3-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T03 table Tests, `EGR-6 EGR-7 EGR-8: a container reaches the proxy and nothing else`; M2-S3-T08 line Files
- Quote: "`curl --proxytunnel --proxy http://<address>:3128 http://example.org/` prints an error with `403`."
- Problem: The gate of M2-S3-T02 refused each request. M2-S3-T08 replaced it with the proxy, which permits `example.org:80` in the mode `public`. The test then gets the page of the public server `example.org` and fails; a test must not contact a public server (conventions section 6.7). M2-S3-T08 does not have `tests/e2e/network.test.ts` in its line Files.
- Options: (a) the test asks for `http://unlisted.test:25/`: the mode `public` refuses port 25 before a name resolution (EGR-21), so the answer is `403` and no packet leaves the gate (b) use rules that permit nothing
- Proposal: a, because it keeps the mode of the test and shows the refusal of the real proxy without a lookup.
- Evidence: `bun test tests/e2e/network.test.ts` on podman 6.2.1 after M2-S3-T08: `Expected to contain: "403"`, `Received: "<!doctype html>...<title>Example Domain</title>"`
- Status: answered

Answer: Option a, done by the orchestrator in `tests/e2e/network.test.ts`: the request is `http://unlisted.test:25/`, the assertion with `403` stays. No end-to-end test and no demonstration names a public host; a destination of a test is the test destination (`listed.test`, `unlisted.test`, its address) or a destination that the gate refuses before a name resolution.

## Q-73 The open workspace reaches the destination only if the destination is attached to it

- Task: M2-S3-T10c
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-03.md M2-S3-T10c table Tests, `EGR-2 EGR-11: the mode open has a direct route and no gate`; step 4
- Quote: "the direct request prints `destination 80`" and "`forEachTarget` closes the target before the file's `afterAll`"
- Problem: (1) The engine drops packets between two bridge networks (Q-70), so the main container of the open workspace cannot reach the destination in its own network. (2) The cleanup of the target ran before the `afterAll` of the file and failed with `object_in_use` for the repository volume of a shared workspace.
- Options: (a) the test calls `attach(<main container of the open workspace>)`, then the direct request prints `destination 80`; it also reads `/proc/net/route` and expects a default route (b) remove the direct request
- Proposal: a, with the control of Q-70 for the route.
- Evidence: Q-70; `bun test tests/e2e/network.test.ts` of M2-S3-T01b with a shared workspace: `cleanup failed: could not remove volume manamurl-repo-...: object_in_use`
- Status: answered

Answer: Option a. In `beforeAll`, the test also calls `attach` with the name of the main container of the open workspace. The test of the mode `open` keeps its assertions and adds: `cat /proc/net/route` in that container has a line whose second field is `00000000`. For (2) the orchestrator changed `forEachTarget` in `src/testing/e2e-target.ts`: the cleanup of the target now runs after the `afterAll` of the test file, so a file can share a workspace among its tests and remove it in its `afterAll`.

## Q-74 The HTTP forwarding of T02 breaks the earlier gate-main test that expects 501

- Task: M2-S4-T02
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T02 line Files and Acceptance; src/supervisor/gate/gate-main.test.ts
- Quote: "Remove the answer `501`." and "`expect(getResponse.split(\"\\r\\n\")[0]).toBe(\"HTTP/1.1 501 Not Implemented\")`"
- Problem: `src/supervisor/gate/gate-main.test.ts`, made by M2-S3-T02, asserts in `the first gate refuses each request` that `GET http://example.org/ HTTP/1.1` gets `HTTP/1.1 501 Not Implemented`. T02 removes that answer and forwards a permitted plain HTTP request, so this earlier test fails. The line Files of T02 does not name `src/supervisor/gate/gate-main.test.ts`, and its Acceptance does not run that file. Fact 1 says a card that breaks an earlier test file must name that file in Files; Files cannot be changed in preparation, and Q-44 covers only new fields of shared types.
- Options: (a) add `src/supervisor/gate/gate-main.test.ts` to Files and to the second Acceptance command of M2-S4-T02, and change the assertion for `GET http://example.org/` to the new forwarding/refusal behaviour of T02; (b) change the gate-main test in T02's Files only to expect a gateway answer that T02 can give without a destination; (c) another file list from the source owner
- Proposal: (a), because the earlier test states the old answer 501 that T02 explicitly removes, and the test needs an engine-free expected answer at T02 (for example `502` when the gate has no resolver/connection to example.org on the test network, or the new assertion chosen by the source owner).
- Evidence: grep finds the only expectation of `501 Not Implemented` in `src/supervisor/gate/gate-main.test.ts:148`; T02 Files lists only `src/supervisor/gate/proxy.ts`, `request-head.ts`, two new gate files and `tests/e2e/network-modes.test.ts`; no tests/e2e or scripts/dev assertion depends on 501 (grep tests/e2e scripts/dev for 501 is empty).
- Status: answered

Answer: Option a, with this assertion. M2-S4-T02 may change `src/supervisor/gate/gate-main.test.ts` and runs it in its Acceptance. The request of that test must not name a public host, because the proxy now forwards a permitted request (Q-72): it becomes `GET http://unlisted.test:25/ HTTP/1.1` in the mode `public`, and the first line of the answer is the refusal of M2-S4-T02 for a port that is not permitted (`HTTP/1.1 403 Forbidden`). The test makes no name resolution and no connection.

## Q-75 The real-engine reuse control relies on Podman network report fields driver and internal

- Task: M2-S4-T04
- Date: 2026-12-30
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T04 steps 1 and 2, table Tests `EGR-41 EGR-42: a prepared network with a direct route is refused`; src/controller/network-access/workspace-network.ts and tests/e2e/network.test.ts
- Quote: "`makeTestWorkspace` with this `id` throws a message with `the property internal is false and not true`"
- Problem: On a real rootless Podman the control expects `checkNetwork` to read the lowercase report fields `driver` and `internal`. The source confirms from a real engine only `labels`, `subnets[].subnet` and `dns_enabled` (tests/e2e/network.test.ts reads these; object-model.ts writes all five lowercase names). Fact 13 asks for a question when a real-engine control relies on an engine report field that the source does not show the engine fills.
- Options: (a) confirm that Podman 6.2.1 rootless `podman network inspect` reports `driver` and `internal` with these names, and keep step 1 as written (b) if one field has another name or is absent, the card needs that field name/source change before it can assert the exact text `the property internal is false and not true`
- Proposal: (a), after checking `podman network inspect` on the test machine; the field names in src/testing/object-model.ts are the expected Podman names.
- Evidence: tests/e2e/network.test.ts:344-358 reads `report.labels`, `report.subnets` and `report.dns_enabled` from a real Podman network inspect, but not `driver` or `internal`; src/testing/object-model.ts:456-467 writes `driver`, `internal`, `dns_enabled`, labels and subnets for its stand-in.
- Status: answered

Answer: Option a, confirmed on the test machine (podman 6.2.1 rootless, netavark): `podman network inspect` gives `"driver":"bridge"` and `"internal":true` (or `false`) with these names, next to `subnets`, `dns_enabled` and `labels` (Q-60).

## Q-76 The three no_answer messages of probeGate are not given

- Task: M2-S4-T05
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T05 step 6
- Quote: "If the gate is absent, does not run or has a different address on the network, give `failure(\"no_answer\", <which one>)`"
- Problem: Step 5 names three conditions but no exact message text for each, and fact 9 requires the exact message text in the card. No requirement text or source file decides these messages; T10 step 1 does give three cause texts for the same conditions (`the gate is absent`, `the gate does not run`, `the gate does not have its address`), but T10 is a later card and its fourth cause differs.
- Options: (a) use the three texts of T10 step 1 in T05 step 5: `the gate is absent`, `the gate does not run`, `the gate does not have its address` (b) another three exact texts from the source owner
- Proposal: (a), because T10 must later distinguish the same three conditions without a second vocabulary, and the three texts are already in the sprint file at T10 step 1.
- Evidence: M2-S4-T05 step 5 has `<which one>`; M2-S4-T10 step 1 names `the gate is absent`, `the gate does not run`, `the gate does not have its address` and `the proxy of the gate does not answer`; src/shared/outcome.ts has no text for these conditions.
- Status: answered

Answer: Option a: `the gate is absent`, `the gate does not run`, `the gate does not have its address`.

## Q-77 readGateState reads Config.Env from a real container report

- Task: M2-S4-T05
- Date: 2026-12-30
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T05 step 4; src/testing/engine-reports.ts and src/controller/engine-results/objects.ts
- Quote: "`rules` is the value of `MANAMURL_GATE_RULES` in `Config.Env`"
- Problem: The card relies on container inspect reports on a real engine having `Config.Env` as an array of `KEY=VALUE` strings (T05 unit tests write it, and later real-engine checks call `readGateState`). The source confirms real-engine fields `State.Running`, `Config.Labels`, `NetworkSettings.Networks[].IPAddress` in tests/e2e and objects.ts, but no source file or earlier end-to-end test shows the engine fills `Config.Env`; fact 13 asks for a question when this cannot be told from the source.
- Options: (a) confirm that Podman 6.2.1 rootless and Docker 28 container inspect report `Config.Env` as an array like `["MANAMURL_GATE_RULES=...","MANAMURL_GATE_SUBNET=..."]`, and keep step 4 (b) if not, the card needs the field/path from which rules are read on a real engine
- Proposal: (a), after checking `podman container inspect` on a gate container of the test machine.
- Evidence: src/testing/engine-reports.ts `goodReport` Config has only `User`; tests/e2e/labels.test.ts and network.test.ts confirm labels/network settings on real Podman, not `Config.Env`; grep for `Config.Env` in src/tests/e2e/scripts is empty before T05.
- Status: answered

Answer: Option a, confirmed on the test machine (podman 6.2.1 rootless): `podman container inspect` gives `Config.Env` as a list of texts `KEY=VALUE`, for example `["PATH=...","container=podman","MANAMURL_GATE_RULES={\"mode\":\"public\"}","MANAMURL_GATE_SUBNET=10.213.0.0/28"]`. The list also has values of the image and of the engine; read only the entry that starts with `MANAMURL_GATE_RULES=`. An absent entry or a value that is not valid JSON for `GateRules` is a `failure` of the read, not empty rules.

## Q-78 The message text of the no_gate failure is not given

- Task: M2-S4-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T08 step 5 (and the same failure in steps 3 and 4)
- Quote: "If the old gate does not answer, keep the two containers and give `failure(\"no_gate\", ...)`."
- Problem: The card uses `...` in place of the exact message text. Fact 9 requires the exact message text in the card and asks for the proposed text in a question when the card has `...`. No requirement text or source file decides this message.
- Options: (a) `failure("no_gate", "the old gate does not answer")` for all `no_gate` results of step 5 (and steps 3 and 4) (b) another exact text from the source owner
- Proposal: (a), because it says which gate and which fact failed without adding a new fact, and the same text can be used by T09 step 5 and T08 steps 3 and 4.
- Evidence: all occurrences of `no_gate` in docs/build before preparation are in this sprint file with the placeholder; grep of src finds no `no_gate` text.
- Status: answered

Answer: Option a: `failure("no_gate", "the old gate does not answer")` in steps 3, 4 and 5.

## Q-79 rollBack removes the new gate but its Gives signature cannot give name_in_use

- Task: M2-S4-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T08 line Gives `rollBack` and step 4; fact 21
- Quote: "`rollBack(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, \"no_gate\">>`"
- Problem: Fact 21 says an object is removed only if its label `manamurl.workspace` is exactly the workspace identifier; an absent or different label gives `name_in_use` and removes nothing, and each card that removes or replaces a container must say so. Step 4 removes the new gate, but the Gives signature of `rollBack` limits failure reasons to `"no_gate"`, so it cannot return `failure("name_in_use", ...)`. The Gives signature and Files cannot be changed in preparation.
- Options: (a) widen the failure reason of `rollBack` in Gives and in the source to `GateReason` (or add `"name_in_use"`) so a foreign `newGate` gives `failure("name_in_use", "<name>: a container with this name belongs to a different workspace")` and is not removed (b) keep the Gives signature and define the foreign-label result as the existing `no_gate` failure with no removal
- Proposal: (a), because fact 21 explicitly names `name_in_use` for an absent or different label, and GateReason already contains `name_in_use` through HostEngineRefusal.
- Evidence: M2-S4-T08 Gives line `rollBack(...): Promise<Outcome<true, "no_gate">>`; M2-S4-T06 step 3 and the existing `ensureWorkspaceAccess` use `failure("name_in_use", "<name>: a container with this name belongs to a different workspace")`; no `name_in_use` is in the `"no_gate"` reason type.
- Status: answered

Answer: Option a. `rollBack` has the result type `Promise<Outcome<true, "no_gate" | "name_in_use">>`. A new gate whose label `manamurl.workspace` is not exactly the identifier of the workspace gives `failure("name_in_use", "<name>: a container with this name belongs to a different workspace")` and is not removed. Each caller of `rollBack` in M2-S4-T08, T09 and T09b gives this failure back unchanged.

## Q-80 Adding gateReplacement to ALL_RECORD_KINDS breaks the earlier exact list test

- Task: M2-S4-T09b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T09b step 1 and line Files; src/controller/data-model/text-records.test.ts
- Quote: "Add the kind to `ALL_RECORD_KINDS`." and "`expect(ALL_RECORD_KINDS.map((kind) => kind.name)).toEqual([...])`"
- Problem: `src/controller/data-model/text-records.test.ts` test `DAT-9: the list has a kind for each record of tables 2 to 6` compares the complete ordered list of `ALL_RECORD_KINDS.map((kind) => kind.name)` with 55 names. T09b adds `gateReplacement` to `ALL_RECORD_KINDS`, so this earlier test fails. The line Files of T09b does not name `src/controller/data-model/text-records.test.ts`, and its Acceptance does not run that file. Fact 1 says a card that breaks an earlier test file must name that file in Files; Files cannot be changed in preparation, and Q-44 does not cover record kinds.
- Options: (a) add `src/controller/data-model/text-records.test.ts` to Files of T09b and add `bun test src/controller/data-model/text-records.test.ts` to Acceptance, and in that test append `"gateReplacement"` to the expected names where the source owner says it belongs (after `workspace`/`removal` or at the end); (b) another allowed list/order
- Proposal: (a), because the existing test asserts the exact list and T09b explicitly changes the list; the exact insertion position must match `src/shared/records/all-kinds.ts` (current list ends with `confirmationRequest`; putting the new kind after `removalKind` near workspace kinds or at the end is a source-owner choice).
- Evidence: src/shared/records/all-kinds.ts:63-119 is the source list; src/controller/data-model/text-records.test.ts:140-197 expects the exact same 55 names; `plan.py verify M2-S4-T09b` reports no earlier test file in Files.
- Status: answered

Answer: Option a. M2-S4-T09b may change `src/controller/data-model/text-records.test.ts` and runs it in its Acceptance. `gateReplacement` is the last entry of `ALL_RECORD_KINDS`, after `confirmationRequest`, and the last name of the expected list of the test; no other name moves.

## Q-81 The CLI and output contract of replacement-child.ts is not given

- Task: M2-S4-T09b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T09b step 7 and table Tests `EGR-56: a controller process that ends is continued by the next one`
- Quote: "write a program that opens the store and the engine of its arguments, calls `startReplacement`, and prints each engine command before it sends it" and "sends `SIGKILL` after the line with the second `network disconnect`"
- Problem: The card does not give the argument list of `src/testing/replacement-child.ts`, how it opens the real engine access (the e2e test has an `E2eTarget` with `EngineAccess`, program, route and clock, while source `openHostEngine` also needs facts from `readEngineFacts`/`readSystemFacts`), how the store directory/workspace/input values are passed, or the exact line format and flushing that the parent waits for before `SIGKILL`. The e2e test cannot be written against an unspecified child contract, and the store lock/temp directories of the child must be cleaned by the test (fact 6).
- Options: (a) define an exact JSON argument, for example `bun src/testing/replacement-child.ts <stateDirectory> <engineProgram> <workspaceId> <projectId> <network> <subnet> <image> <newRulesJson> <oldRulesJson>` where the child builds its engine with `openHostEngine` and prints one line `COMMAND <argv joined by one space>` on stdout with `flush` before each engine method; the parent reads lines until the line contains `network disconnect` for the second time and kills with `SIGKILL`; (b) another exact argument/line contract from the source owner
- Proposal: (a), because it gives the e2e test one stable line and exact arguments, uses only source `openHostEngine`, and lets the parent track the second `network disconnect` line.
- Evidence: current T09b step 7 has no signature or line format; `src/testing/e2e-target.ts` `openE2eTarget` creates its own temporary home and has an `observe` callback, but the card does not say the child uses `openE2eTarget` or passes the target name; `src/controller/containers/host-engine.ts` `openHostEngine` needs `EngineAccess` and `HostEngineFacts`.
- Status: answered

Answer: Option a. The call is `bun src/testing/replacement-child.ts <stateDirectory> <engineProgram> <workspaceId> <projectId> <network> <subnet> <image> <newRulesJson> <oldRulesJson>`. The child makes its engine access for a local route with `<engineProgram>`, reads the facts as `openEngine` of `src/testing/workspace-target.ts` does, and uses `openHostEngine`. Before each engine command it writes one line `COMMAND <argv joined by one space>` to standard output and waits until the line is written. The parent reads lines, sends `SIGKILL` after the second line that contains `network disconnect`, and removes the state directory and each object of the test in a `finally` part.

## Q-82 Result handling of startReplacement and resumeReplacement is only partly given

- Task: M2-S4-T09b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T09b steps 2, 3, 4, 6
- Quote: "After a `rollBack`, call `deps.notify` with `{ workspaceId, cause: \"the controller ended during the replacement\", rulesInEffect: oldRules after success else undefined }`; result/record handling is in the question."
- Problem: Fact 10 asks each step that calls a function of the source to say what happens for each result kind. The card does not say: (1) what `resumeReplacement` returns after `rollBack` gives `success`, `failure("no_gate")` or `unknown`; (2) whether the record is deleted or kept after a failed or unknown `rollBack`; (3) whether the `notify` result changes the return; (4) the exact `rulesInEffect` of that notice when rollBack does not give success.
- Options: (a) after `rollBack` gives `success`, delete the record, call `notify` with `rulesInEffect: record.oldRules` and return `success(true)`; after `rollBack` gives `failure("no_gate")`, call `notify` with `rulesInEffect: undefined`, keep the record and return that failure; after `unknown`, call no notify, keep the record and return `unknown`; `notify`'s result does not change the return (b) another exact table for these results
- Proposal: (a), because it matches T08 step 7 (`rulesInEffect` is `oldRules` only after a successful rollBack, and notify's result does not change the result) and keeps the record when the replacement is still unfinished for the next controller.
- Evidence: T08 step 7 already defines the notice fields for a rollback; M2-S4-T09 step 6 keeps both gates when rollBack's first read is unknown; M2-S4-T09b Gives returns `Outcome<true,string>`.
- Status: answered

Answer: Option a. After `rollBack` gives `success`: delete the record, call `notify` with `rulesInEffect: record.oldRules`, return `success(true)`. After `failure` (`no_gate` or `name_in_use`): call `notify` with `rulesInEffect: undefined`, keep the record, return that failure. After `unknown`: no `notify`, keep the record, return the `unknown`. The result of `notify` does not change the return. If the deletion of the record does not give `success`, return that result and call no `notify`.

## Q-83 The message text of the absent failure is not given

- Task: M2-S4-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T10 step 4
- Quote: "A record that is absent gives `failure(\"absent\", ...)`."
- Problem: The card uses `...` for the message of the absent workspace record. Fact 9 requires the exact message text and asks for a proposed text in a question. No requirement or source file in Uses decides this message; other data-model functions use the pattern `` `there is no workspace ${id}` `` (src/controller/data-model/create.ts and remove.ts), but those files are not in this card's Uses.
- Options: (a) `failure("absent", "there is no workspace <workspaceId>")` (b) another exact text from the source owner
- Proposal: (a), because it matches the existing source texts `` `there is no workspace ${id}` `` in src/controller/data-model/create.ts:178 and src/controller/data-model/remove.ts:124.
- Evidence: M2-S4-T10 step 3 has `failure("absent", ...)`; grep src shows `there is no workspace ${id}` as the existing text for a missing workspace record.
- Status: answered

Answer: Option a: `failure("absent", "there is no workspace <workspaceId>")`.

## Q-84 Failure results of readGateState and the unknown return of updateNetworkFault are not given

- Task: M2-S4-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T10 steps 1, 2 and 4
- Quote: "An `unknown` read or probe gives `unknown`" and "For `unknown` it changes nothing."
- Problem: Fact 10 requires each step that calls a function of the source to say what happens for each result kind the function can give. `readGateState` returns `Outcome<Found<GateState>, string>` and can give `failure`; `checkRoute` must return `Outcome<RouteState, never>`, which has no failure kind; `repairGate` returns `Outcome<true, GateReason>`, whose failure reasons do not include an arbitrary string from the read; and `updateNetworkFault` returns `Outcome<true, string>` but step 2 only says that for `unknown` it changes nothing, not what it returns.
- Options: (a) in `checkRoute`, a `failure` of `readGateState` becomes `unknown("no_answer", result.message)`; in `repairGate`, a `failure` of the read becomes `failure("refused", result.message)` if its reason is not a `GateReason` (or return its reason when it is `refused`/`absent`/`name_in_use`/`object_in_use`); in `updateNetworkFault`, `unknown` returns `success(true)` after changing nothing (b) another exact mapping from the source owner
- Proposal: (a), because it keeps the "not known is not a fault" rule of step 1, avoids inventing new reason strings in `GateReason`, and reports that the store transaction completed without changing the record.
- Evidence: src/shared/outcome.ts defines `Outcome<T,R>` with `success`, `failure`, `unknown`; M2-S4-T05 Gives `readGateState(...): Promise<Outcome<Found<GateState>, string>>`; M2-S4-T10 Gives `checkRoute(...): Promise<Outcome<RouteState, never>>` and `repairGate(...): Promise<Outcome<true, GateReason>>`.
- Status: answered

Answer: Option a. In `checkRoute`, a `failure` of `readGateState` gives `unknown("no_answer", result.message)`. In `repairGate`, a `failure` of the read with one of the reasons `refused`, `absent`, `name_in_use` or `object_in_use` goes back unchanged, each other reason gives `failure("refused", result.message)`. `updateNetworkFault` returns `success(true)` for an `unknown` route state and changes nothing.

## Q-85 The message texts of the frame failures are not given

- Task: M2-S5-T01
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T01 steps 2, 4 and 5; table Tests
- Quote: "A length above the limit gives `too_large`." / "Below 5 or above the limit gives `bad_length`. A kind above 5 gives `bad_kind`." / "If not, give `bad_json`."
- Problem: Each failure result of `encodeFrame` and `FrameReader` has a reason but the card gives no message text for it. Fact 9 requires the exact message text in the card, and no specification or source file decides these four messages.
- Options: (a) `failure("too_large", "the frame is larger than 32 MiB")`, `failure("bad_length", "the frame length is not valid")`, `failure("bad_kind", "the frame kind is not valid")` and `failure("bad_json", "the frame message is not valid JSON")` (b) another exact set of four texts from the source owner
- Proposal: a, because each text names the frame fault and the limit from TRN-38 and TRN-39.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-05.md --warnings` does not flag these because the steps do not write `failure("reason", ...)`, but `src/shared/outcome.ts` requires a message on every failure.
- Status: answered

Answer: a. The four texts of option a, exactly.

## Q-86 The message text of bad_message is not given

- Task: M2-S5-T02
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T02 step 1; table Tests `TRN-59: each message has the fields of table 3`
- Quote: "A field of the form that is absent gives `bad_message`."
- Problem: `parseMessage` returns `Outcome<LinkMessage, "bad_message">` and a failure needs a message text. The card gives the reason but not the exact message, and no requirement or source file decides it.
- Options: (a) one text for each refused form: `failure("bad_message", "the link message does not have the form of table 3")` (b) another exact text from the source owner
- Proposal: a, because the one text covers every absent or wrong field of the four forms and names table 3 of Transport.
- Evidence: `src/shared/outcome.ts` requires `message` on each failure; no link message source exists before M2-S5-T02.
- Status: answered

Answer: a. `failure("bad_message", "the link message does not have the form of table 3")`.

## Q-87 The message texts of LinkSession results are not given

- Task: M2-S5-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T03 steps 1, 2 and 3
- Quote: "`encodeFrame` with `too_large` gives this failure" / "At the limit, give `unknown(\"timeout\", ...)`. `close()` gives `unknown(\"connection_lost\", ...)`" / "give `unknown(\"bad_answer\", ...)`"
- Problem: The card gives the failure reasons and unknown causes but no exact message texts for `too_large`, `timeout`, `connection_lost` and `bad_answer`. Fact 9 requires the exact message text in the card, and no specification or source file decides them for the link session.
- Options: (a) `failure("too_large", "the frame is larger than 32 MiB")`, `unknown("timeout", "the request has no answer before its time limit")`, `unknown("connection_lost", "the link is closed before the answer")` and `unknown("bad_answer", "the answer does not have the fields of its operation")` (b) another exact set of texts from the source owner
- Proposal: a, because each text names the condition and distinguishes no answer from a wrong answer; the `too_large` text agrees with M2-S5-T01.
- Evidence: `src/shared/outcome.ts` has `CAUSE_TEXT` for engine commands, but no link-session text; the card writes `...` in each of the three steps.
- Status: answered

Answer: a. The four texts of option a, exactly; `too_large` has the same text as in M2-S5-T01.

## Q-88 The message texts of cannot_listen and connection_lost are not given

- Task: M2-S5-T05
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T05 steps 1, 5 and 7
- Quote: "A listener that fails gives `cannot_listen`." / "`requestController` sends through it, and gives `unknown(\"connection_lost\", ...)` if there is none." / "`cannot_listen` prints the message to standard error and gives 1."
- Problem: The failure of `startSupervisor` and the unknown result of `requestController` need exact message texts. The card gives neither; no requirement or source file decides them.
- Options: (a) `failure("cannot_listen", "the supervisor cannot listen on its socket")` and `unknown("connection_lost", "the controller is not connected")` (b) another exact pair from the source owner
- Proposal: a, because each text names the side and the condition; the `cannot_listen` text is also the text that `runSupervisorProgram` writes to standard error in step 7.
- Evidence: `src/shared/outcome.ts` requires a message on each failure and unknown; the card writes `...` only for `connection_lost` and omits the message of `cannot_listen`.
- Status: answered

Answer: a. `failure("cannot_listen", "the supervisor cannot listen on its socket")` and `unknown("connection_lost", "the controller is not connected")`.

## Q-89 Done when asks for no sleep infinity in src, but earlier tests contain it and Files does not name them

- Task: M2-S5-T05b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T05b line Files and Done when; src/controller/containers/container-spec.test.ts; src/controller/containers/create-container.test.ts
- Quote: "`grep -rn \"sleep.*infinity\" src` prints nothing."
- Problem: After step 3 changes `SUPERVISOR_COMMAND`, `src/controller/containers/container-spec.test.ts` has seven literal `command: ["tini", "--", "sleep", "infinity"]` values and `src/controller/containers/create-container.test.ts` has `command: ["sleep", "infinity"]`. The command in Done when still matches both files, and the line Files of T05b does not name either test file, so the card cannot make Done when true.
- Options: (a) add `src/controller/containers/container-spec.test.ts` and `src/controller/containers/create-container.test.ts` to Files and replace their literal test command with a neutral command such as `["sleep", "1"]` (the tests do not assert the command) (b) narrow the Done when command to the production file `src/controller/containers/main-container.ts` and `src/testing/workspace-target.ts`
- Proposal: a, because the card replaces the main container command and the Done when condition is about the production source; the two tests only use a command string as test data and their assertions stay.
- Evidence: `grep -rn 'sleep.*infinity' src` lists container-spec.test.ts lines 20, 51, 77, 105, 151, 260, 278; create-container.test.ts line 13; main-container.ts lines 17-18.
- Status: answered

Answer: a. M2-S5-T05b can change `src/controller/containers/container-spec.test.ts` and `src/controller/containers/create-container.test.ts`: it replaces only the literal test command by `["sleep", "1"]` (with `tini`, `--` in front where it is there now). No assertion and no test name changes.

## Q-90 Acceptance omits the isolation end-to-end test whose Done when requires it

- Task: M2-S5-T05b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T05b line Acceptance and Done when; tests/e2e/isolation.test.ts
- Quote: "`bun test tests/e2e/isolation.test.ts` passes with the new command."
- Problem: Fact 27 says each end-to-end file whose assertions depend on the program inside the image must be in the card's Acceptance. T05b changes the main container command from `sleep infinity` to the supervisor program, and `tests/e2e/isolation.test.ts` runs its checks in that main container; its Done when names the file but its Acceptance does not run it. Acceptance cannot be changed in preparation.
- Options: (a) add `bun test tests/e2e/isolation.test.ts` to Acceptance with expected `2 pass`, `0 fail` on `podman@local` (b) state that the file is checked by Done when only
- Proposal: a, because fact 27 asks for the e2e file whose assertions depend on the changed program in Acceptance, and the file is already named in Done when.
- Evidence: T05b Acceptance runs only `guest-socket.test.ts`, `tests/e2e/supervisor.test.ts`, `tests/e2e/containers.test.ts` and `bun run check`; `tests/e2e/isolation.test.ts` has 2 tests and creates the main container through `makeTestWorkspace`.
- Status: answered

Answer: a. The orchestrator runs `bun test tests/e2e/isolation.test.ts` on the test machine before it accepts M2-S5-T05b, with each other end-to-end file that uses the main container command. The agent does not need to run it (fact 26).

## Q-91 The message text of cannot_listen is not given

- Task: M2-S5-T05b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T05b step 2
- Quote: "If one of the two listeners fails, stop the other and give `cannot_listen`."
- Problem: The new guest listener failure path in `startSupervisor` and `startGuestSocket` returns `Outcome<..., "cannot_listen">` with a message. The card gives no message text, and the question on T05 for the same failure is on an earlier card.
- Options: (a) use the same text as T05: `failure("cannot_listen", "the supervisor cannot listen on its socket")` (b) another exact text from the source owner
- Proposal: a, because both listeners belong to the same supervisor start and should give the same failure.
- Evidence: `startGuestSocket` Gives returns `Outcome<{ stop(): Promise<void> }, "cannot_listen">`; `startSupervisor` Gives returns `Outcome<Supervisor, "cannot_listen">`; step 2 names `cannot_listen` twice without a text.
- Status: answered

Answer: a. The same text as M2-S5-T05: `failure("cannot_listen", "the supervisor cannot listen on its socket")`.

## Q-92 Adding openStream to HostEngine breaks the earlier resume-replacement test

- Task: M2-S5-T06b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T06b line Files and Gives; src/controller/network-access/resume-replacement.test.ts
- Quote: "`HostEngine` in `src/controller/containers/host-engine.ts`: `interface HostEngine { ... openStream(args: string[]): ByteProcess }`"
- Problem: `src/controller/network-access/resume-replacement.test.ts` of M2-S4-T09b builds a `HostEngine` object literal in `withThrowAfter` with only `facts`, `read`, `change`, `run`, `inspect` and `readHostFile`. Adding the necessary member `openStream` to the interface makes that earlier test file fail the type check. T06b Files does not name `src/controller/network-access/resume-replacement.test.ts`, and fact 1 says a card that breaks an earlier test file must name it in Files; Q-44 covers only the input types of M2-S1.
- Options: (a) add `src/controller/network-access/resume-replacement.test.ts` to Files of T06b and add `openStream: (args) => next(() => inner.openStream(args))` to `withThrowAfter` (b) make `openStream` optional on `HostEngine` (not permitted by Gives)
- Proposal: a, because the wrapper forwards each engine method and the new method belongs there; no assertion or test name changes.
- Evidence: `grep -rn "readHostFile:" src tests scripts` finds only `src/controller/network-access/resume-replacement.test.ts:122`; `src/testing/recording-engine.ts` is already in T06b Files.
- Status: answered

Answer: a. M2-S5-T06b can change `src/controller/network-access/resume-replacement.test.ts`: it adds `openStream: (args) => next(() => inner.openStream(args))` to `withThrowAfter`, in the form of the other members. The same holds for each other earlier test file whose object of type `HostEngine` fails the type check: add only the member, change no assertion.

## Q-93 The message texts of connection_lost and not_open are not given

- Task: M2-S5-T07
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T07 step 4
- Quote: "If the link goes down before that, and in each other state than `open`, give `unknown(\"connection_lost\", ...)` without a send. `sendData` gives `not_open` in each state other than `open`."
- Problem: The request result and the `sendData` failure need exact message texts. The card gives neither; no requirement or source file decides them.
- Options: (a) `unknown("connection_lost", "the link is not open")` and `failure("not_open", "the link is not open")` (b) another exact pair from the source owner
- Proposal: a, because both paths refuse an operation when the link is not in the `open` state, and the message names the state.
- Evidence: `src/shared/outcome.ts` requires a message on each failure and unknown; step 4 has `...` for `connection_lost` and no text for `not_open`.
- Status: answered

Answer: a. `unknown("connection_lost", "the link is not open")` and `failure("not_open", "the link is not open")`.

## Q-94 The message text of bad_answer of engineWaitAnswer is not given

- Task: M2-S5-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T09 step 4; table Tests `LNK-14: an answer without details is true or false`
- Quote: "Each other value gives `unknown(\"bad_answer\", ...)`."
- Problem: `engineWaitAnswer` returns an unknown result with cause `bad_answer` for each refused answer but the card gives no message text. Fact 9 requires the exact message text; no requirement or source file decides it.
- Options: (a) `unknown("bad_answer", "the answer of engine.wait is not correct")` (b) use `CAUSE_TEXT.bad_answer` (`"Answer not readable"`) from `src/shared/outcome.ts` (c) another exact text from the source owner
- Proposal: a, because it names the operation whose answer is refused and does not reuse the generic engine text for a supervisor answer.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-05.md --warnings` does not flag step 4 because it writes `unknown("bad_answer", ...)` with an ellipsis; `src/shared/outcome.ts` defines `CAUSE_TEXT.bad_answer` for engine answers.
- Status: answered

Answer: a. `unknown("bad_answer", "the answer of engine.wait is not correct")`.

## Q-95 The cause and message of the unknown result of an old request are not given

- Task: M2-S5-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T10 step 6; table Tests `TRN-32 TRN-33` and Done when
- Quote: "All open requests of the old session give `unknown`. Do not send them again on the new link."
- Problem: The card does not give the cause or exact message of that unknown result, and a timeout, a process end and a `close()` are different paths in the session. Fact 9 requires the exact message text and fact 10 requires the result of each path.
- Options: (a) use `unknown("connection_lost", "the link is closed before the answer")` for every open request of the old session, the same text as M2-S5-T03, when the session closes on a process end or a ping failure (b) use another exact cause and text from the source owner
- Proposal: a, because TRN-41 says the request is unanswered when the link closes, and M2-S5-T03 already defines the close result of `LinkSession`.
- Evidence: `src/shared/outcome.ts` requires a cause and message on every unknown; step 6 names `unknown` without either; T10 step 3 closes the session only on the end of the process.
- Status: answered

Answer: a. `unknown("connection_lost", "the link is closed before the answer")` for each open request of the old session, on each path (process end, ping failure, `close()`). A request at its own time limit keeps `timeout` of M2-S5-T03.

## Q-96 The message texts of in_use and not_started are not given

- Task: M2-S5-T12
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T12 steps 3 and 4
- Quote: "An identifier in use gives `failure(\"in_use\", ...)`, and a program that does not start gives `failure(\"not_started\", <text>)`." / "A channel in use on this session gives `failure(\"in_use\", ...)`."
- Problem: Three failure results of `term.open` and `term.attach` need exact message texts. Steps 3 and 4 have `...` for two `in_use` messages and a `<text>` placeholder for `not_started`; no requirement or source file decides them.
- Options: (a) `failure("in_use", "a terminal with this identifier already exists")` for `term.open`, `failure("in_use", "this channel is already in use")` for `term.attach`, and `failure("not_started", "the program did not start: <the error text>")` with its external text (b) another exact set from the source owner
- Proposal: a, because the two `in_use` conditions name different resources and the `not_started` text puts the program error in the message after naming the failure.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-05.md --warnings` prints `failure-text` for steps 3 and 4; `src/shared/outcome.ts` requires a message on every failure.
- Status: answered

Answer: a. The three texts of option a, exactly; the error text of the program is also the external text.

## Q-97 The terminal behavior of Bun and xterm has not been measured by the source

- Task: M2-S5-T12
- Date: 2026-12-30
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T12 steps 3, 4 and 7; table Tests `CMP-6: a client gets the screen before new output` and `CMP-6: output during an attach comes one time`
- Quote: "`term.attach` calls `write(\"\", done)` of the headless terminal. In `done`, take the screen with the serialize add-on and add the subscription, without an `await` between them." / "The input `x` then gives frames of kind 1 with `x` on the two channels."
- Problem: T12 depends on what a real terminal process and the new libraries do: that `Bun.spawn` with the `terminal` option gives a PTY with the given size and data callback; that `write(\"\", done)` runs `done` after prior output is parsed; that the serialize add-on returns text with the SGR code `[31m`; that `stty size` reports a resize; and that `SIGHUP` ends the process before the 1500 ms `SIGKILL`. No source file or earlier end-to-end test measures these, and fact 26 says such a step must state what was measured or ask.
- Options: (a) confirm on the test machine that Bun 1.4.5 and the pinned `@xterm/headless` and `@xterm/addon-serialize` give these exact results, and keep the steps (b) name each behavior that differs and give the replacement check
- Proposal: a, after a small live probe on the test machine (no image build needed for the xterm headless part; a real container terminal probe can be run by the orchestrator).
- Evidence: `bun --version` is 1.4.5; `node_modules/bun-types/bun.d.ts` declares `SpawnOptions.terminal?: TerminalOptions | Terminal` with `cols`, `rows` and `data`; `@xterm/headless` and `@xterm/addon-serialize` are not installed before T12 and no source file uses a terminal.
- Status: answered

Answer: a. Measured by the orchestrator on 2026-12-30 with Bun 1.4.5, `@xterm/headless` 6.0.0 and `@xterm/addon-serialize` 0.14.0. `Bun.spawn` with `terminal: { cols: 100, rows: 30, data(terminal, bytes) }` gives `proc.terminal` with `write`, `resize(cols, rows)` and `close`; `stty size` prints `30 100`, and `40 120` after `resize(120, 40)`. `proc.kill("SIGHUP")` ends an idle bash in 1 ms with exit code 129 and `signalCode` `SIGHUP`. `write("", done)` of the headless terminal calls `done` after the callbacks of each earlier write, not synchronously. The serialize add-on gives `plain \x1b[31mred...` for red text: the text has `\x1b[31m`. The terminal needs `allowProposedApi: true` for the add-on. The steps stay as they are.

## Q-98 The parent process name inside the terminal has not been measured

- Task: M2-S5-T12b
- Date: 2026-12-30
- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T12b table Tests `CMP-5 CMP-6: a terminal works through the link`
- Quote: "`term.open` with `[\"bash\"]` in `/workspace`, `attach`, and `input` with `id; ps -o comm= -p $PPID` and a line end: in at most 10 seconds, the output contains `uid=59000(agent)` and a line `manamurl`."
- Problem: The test expects `ps -o comm= -p $PPID` in the bash started by the supervisor to print `manamurl`. No source file or earlier end-to-end test measures the `comm` of the child parent of a `Bun.spawn` terminal in the compiled container program; fact 26 asks for what was measured or a question. The `uid=59000(agent)` text is already asserted by `tests/e2e/workspace-image.test.ts` and `tests/e2e/custom-image-check.test.ts`.
- Options: (a) confirm on the test machine that the parent `comm` in the main container is `manamurl` and keep the assertion (b) use another command and expected text that the container program shows, such as `ps -o args= -p $PPID` containing `/opt/manamurl/bin/manamurl supervisor` or `connect`
- Proposal: a, after the orchestrator runs a real-container terminal probe.
- Evidence: `tests/e2e/workspace-image.test.ts:169` and `tests/e2e/custom-image-check.test.ts:277` assert `uid=59000(agent)`; no source or e2e test yet starts a terminal through the supervisor or reads the parent `comm`.
- Status: answered

Answer: a. Measured on the test machine: the program `/opt/manamurl/bin/manamurl` in the workspace image has `comm` `manamurl` (`/proc/<pid>/comm` and `ps -o comm= -p <pid>`). The assertion stays.

## Q-99 The message of bad_table and the failure result of readPorts are not given

- Task: M2-S5-T13
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T13 steps 1, 2 and 6; table Tests `CMP-7: the port table gives the listeners`
- Quote: "A text without its head line gives `bad_table`." / "A read without `success` sends nothing and changes nothing." / "`readPorts` reads the two files."
- Problem: `parseListeners` returns `Outcome<number[], "bad_table">` and needs an exact failure message, and `readPorts` returns `Outcome<number[], string>` but the card does not say the reason and message when a file cannot be read or `parseListeners` fails. Fact 9 and fact 10 need both; no requirement or source file decides them.
- Options: (a) `parseListeners` gives `failure("bad_table", "the port table has no head line")`; `readPorts` reads both files, gives `failure("read_failed", "the port table could not be read")` with the file error as external text when a read fails, and passes a `failure` of `parseListeners` back unchanged (b) another exact mapping from the source owner
- Proposal: a, because the reason distinguishes a read fault from a malformed table and the message says which table failed; `SupervisorStatus` treats every failure and unknown as no change.
- Evidence: `src/shared/outcome.ts` requires a message; T13 step 1 has only the reason `bad_table`; step 6 does not say how a failed read of `/proc/net/tcp` or `/proc/net/tcp6` is returned.
- Status: answered

Answer: a. `failure("bad_table", "the port table has no head line")`; `readPorts` gives `failure("read_failed", "the port table could not be read")` with the file error as external text, and gives a failure of `parseListeners` back unchanged.

## Q-100 The failure reasons and message texts of kernelPart are not given

- Task: M2-S5-T14
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T14 step 1
- Quote: "A read that throws and a bad text give a `failure`, not zeros."
- Problem: `kernelPart` returns a `SupervisorPart` handler whose failure is `Outcome<unknown, string>`; the card does not give the failure reason or message for a read that throws, and for `parseKernelStatus` it does not say whether the failure's reason and message go back unchanged. Fact 9 requires exact texts and fact 10 requires the result of each kind.
- Options: (a) a `parseKernelStatus` failure goes back unchanged as `failure("bad_status", <its message>)`; a `read` that throws gives `failure("bad_status", "the kernel status could not be read")` (b) another exact mapping from the source owner
- Proposal: a, because `parseKernelStatus` already gives two exact `bad_status` messages (Q-49) and a read fault can use the same reason with one sentence for a person.
- Evidence: `parseKernelStatus` in `src/shared/kernel-status.ts` returns `failure("bad_status", ...)`; step 1 names only `failure` without a reason or message; `src/shared/outcome.ts` requires both.
- Status: answered

Answer: a. A failure of `parseKernelStatus` goes back unchanged; a read that throws gives `failure("bad_status", "the kernel status could not be read")`.

## Q-101 Acceptance expects 10 passes but the two end-to-end files have 11 tests

- Task: M2-S5-T14
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T14 line Acceptance
- Quote: "Expected: `1 pass`, `0 fail`; `3 pass`, `0 fail`; `3 pass`, `0 fail` on the target `podman@local`; `0`; `10 pass`, `0 fail`; exit code 0."
- Problem: The fifth Acceptance command is `bun test tests/e2e/audit.test.ts tests/e2e/startup-sequence.test.ts`. `tests/e2e/audit.test.ts` has 7 tests (6 in `audit` and 1 in `audit-capabilities`) and `tests/e2e/startup-sequence.test.ts` has 4 tests, so the two files have 11 tests. T14 changes both files to use `linkKernelReport` but adds no test and removes none, so the result cannot be `10 pass`. Acceptance cannot be changed in preparation.
- Options: (a) change Expected to `11 pass`, `0 fail` for that command (b) remove or merge one test in one of the files before T14
- Proposal: a, because all 11 existing tests still test their earlier assertions and T14 adds its new e2e assertion in `tests/e2e/isolation.test.ts`, not in these files.
- Evidence: `grep -c '^\\s*test(' tests/e2e/audit.test.ts tests/e2e/startup-sequence.test.ts` prints 7 and 4; T14 Files changes these files only for `linkKernelReport`.
- Status: answered

Answer: a. Expected is `11 pass`, `0 fail` for that command (audit 7, startup-sequence 4). The orchestrator runs it on the test machine.

## Q-102 The curl command of step 3 does not print curl: ( for a 403 answer

- Task: M2-S5-T15
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T15 step 3; src/supervisor/gate/proxy.ts
- Quote: "Send `id`, `touch /usr/x` and `curl --max-time 3 http://169.254.169.254/`. Print the screen. It must contain `uid=59000`, `Read-only file system` and `curl: (`."
- Problem: The default workspace has the gate in public mode and sets the proxy variables. `curl` sends the request through the gate; `src/supervisor/gate/proxy.ts` checks the metadata address and answers `HTTP/1.1 403 Forbidden` with an empty body and closes. Without `--fail`, curl exits 0 and prints no `curl: (` line, so the screen does not contain the expected text. The card's step also does not say how the expected text should arise; no source or requirement makes curl print an error for a 403 response without an option.
- Options: (a) use `curl --fail --max-time 3 http://169.254.169.254/` so curl exits 22 and prints `curl: (22) The requested URL returned error: 403` (the gate still refuses before a connection; destination is gate-refused metadata, not a public host) (b) replace the check with another command and exact expected text, for example the exit code of the proxied curl or a curl with `--noproxy '*'`
- Proposal: a, because it keeps the gate refusal and the metadata destination, adds only the `--fail` option that turns the 403 into the expected `curl: (` text, and names no public host (Q-72).
- Evidence: `src/supervisor/gate/proxy.ts` sends `FORBIDDEN_RESPONSE` with `Content-Length: 0` for `checkAddress("169.254.169.254")` returning `private`; `src/controller/network-access/workspace-access.ts` sets `HTTP_PROXY` and `http_proxy` to the gate; `tests/e2e/network-modes.test.ts` shows the same proxied request gets `403` and no body.
- Status: answered

Answer: a. Step 3 uses `curl --fail --max-time 3 http://169.254.169.254/`; the screen then has `curl: (22)`. The script names no other host.

## Q-103 the message of bad_parameters in tcpOpenHandler is not given

- Task: M2-S6-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T01b step 1
- Quote: "Other values give `failure(\"bad_parameters\", <message of the schema>)`."
- Problem: The card gives a placeholder in angle brackets instead of an exact message text. Fact 9 requires the exact message of every failure result, and no requirement or source file fixes the text of a schema failure.
- Options: (a) use one fixed message `failure("bad_parameters", "The parameters of tcp.open are not correct.")` for every schema failure (b) use another exact fixed text from the source owner
- Proposal: a, because the parameter validation is the same for every bad parameter and the text does not expose library details.
- Evidence: `src/shared/outcome.ts` requires a message on each failure; step 1 has only `<message of the schema>`.
- Status: answered

Answer: a. `failure("bad_parameters", "The parameters of tcp.open are not correct.")` for each schema failure.

## Q-104 the messages of handleDeviceOpen and the reserve failure of openForward are not given

- Task: M2-S6-T01c
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T01c steps 2 and 4
- Quote: "Call `reserve` and `open` of the table, then send `tcp.open` with `{ channel, port }`." / "A channel below this value or above 4294967295 gives `failure(\"bad_parameters\", \"The channel is not permitted.\")`."
- Problem: Step 2 does not say what `openForward` does when `reserve` gives its `failure` result. Step 4 gives an exact message only for a channel outside the range, not for a missing or non-integer channel or for a bad port or malformed parameters. Fact 10 requires the handling of each result kind, and fact 9 requires exact messages.
- Options: (a) `openForward` throws a `Bug` when the fresh number cannot be reserved; `handleDeviceOpen` gives `failure("bad_parameters", "The channel is not permitted.")` for a channel outside the range and `failure("bad_parameters", "The parameters of device.open are not correct.")` for every other schema failure (b) another exact mapping from the source owner
- Proposal: a, because the controller's own fresh channel cannot be in use, and the two bad-parameter cases are a bad channel range and malformed parameters.
- Evidence: `ForwardTable.reserve` returns `Outcome<true, "in_use">`; step 4 gives only the channel-range text; `src/shared/outcome.ts` requires a message.
- Status: answered

Answer: a. `openForward` throws a `Bug` when `reserve` refuses its own new number. `handleDeviceOpen` gives `failure("bad_parameters", "The channel is not permitted.")` for a whole-number channel outside the range and `failure("bad_parameters", "The parameters of device.open are not correct.")` for each other schema failure.

## Q-105 the definition of a busy connection disagrees with Transport

- Task: M2-S6-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T03 step 2
- Quote: "A connection is busy if it has unconfirmed or queued bytes. Its share is the larger of `MINIMUM_SHARE_BYTES` and `TOTAL_SHARE_BYTES` divided by the number of busy connections, rounded down."
- Problem: `docs/specs/hosts/transport.md` section 3 defines a busy connection as one with more than 16 KiB of unconfirmed data, while the card counts any unconfirmed or queued bytes and has no threshold. The two definitions give different shares and different totals for the 12-connection test.
- Options: (a) keep the card's formula (unconfirmed or queued bytes counts as busy) and treat the term in Transport as imprecise (b) follow the Transport term (more than 16384 bytes of unconfirmed data) and state the share when no connection is busy, at least 32768 bytes
- Proposal: a, because TRN-46's verification needs queued data to count while 12 connections send without a limit and the test table asserts the card's limit.
- Evidence: `docs/specs/hosts/transport.md` terms table row "busy connection"; TRN-46 and the test `TRN-46: the unconfirmed data of 12 connections stays at 1 MiB or less`.
- Status: answered

Answer: b. The specification decides (Transport section 3, terms `busy connection` and `share`): a connection is busy if it has more than 16384 bytes of unconfirmed data. Its share is the larger of `MINIMUM_SHARE_BYTES` (32768) and `TOTAL_SHARE_BYTES` (1048576) divided by the number of busy connections, rounded down; with no busy connection the divisor is 1. Queued bytes are not unconfirmed data: they wait because of the share. Where an assertion of the table Tests was computed with the other definition, compute it again with this one and say so in the last message; the test of TRN-46 (12 connections that send without a limit: all 12 are busy, the total stays at 1 MiB or less) keeps its assertion.

## Q-106 the messages of not_saved and not_readable of the operation record are not given

- Task: M2-S6-T04
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T04 steps 2 and 5
- Quote: "A write that the disk refuses gives `failure(\"not_saved\", <error text>)`, in `begin` and in `end`." / "`openOperationRecord(path: string, clock: Clock): Outcome<OperationRecord, \"not_readable\">`"
- Problem: The card gives a placeholder `<error text>` for `not_saved` and no message text at all for the `not_readable` failure of `openOperationRecord`. Fact 9 requires exact messages.
- Options: (a) `failure("not_saved", "The operation record could not be saved.", <error text>)` and `failure("not_readable", "The operation record could not be read.", <error text>)`, with the disk error as `externalText` (b) another exact pair from the source owner
- Proposal: a, because it follows Q-99 (`the port table could not be read` with the file error as external text) and keeps the disk text in the external-text field.
- Evidence: `src/shared/outcome.ts` has an optional `externalText`; step 5 has `<error text>`; step 2 names only the reason `not_readable`.
- Status: answered

Answer: a. `failure("not_saved", "The operation record could not be saved.", <error text>)` and `failure("not_readable", "The operation record could not be read.", <error text>)`, with the disk error as external text.

## Q-107 the bad_answer text and the end failure of runRecordedChange are not given

- Task: M2-S6-T05
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T05 steps 2 and 5
- Quote: "If `record.end` fails, give `not_known` also." / "an answer that `changeAnswerSchema` refuses gives `unknown(\"bad_answer\", ...)`."
- Problem: The card does not give the message of the `not_known` answer after a failed `record.end`, nor the message of the `bad_answer` unknown. Fact 9 requires exact texts.
- Options: (a) after a failed `record.end`, give `{ state: "not_known", message: <the message of the end failure> }`; for a refused answer give `unknown("bad_answer", "The answer of the change does not have the fields of its operation.")` (b) another exact pair from the source owner
- Proposal: a, because the end failure already has a message and the bad-answer text matches the existing link-session text style.
- Evidence: step 2 has no message for the end failure; step 5 has `...` for bad_answer; `src/shared/outcome.ts` requires a message.
- Status: answered

Answer: a. After a failed `record.end`: `{ state: "not_known", message: <the message of the end failure> }`. A refused answer: `unknown("bad_answer", "The answer of the change does not have the fields of its operation.")`.

## Q-108 startSupervisor cannot return not_readable, earlier tests and an end-to-end file are not named

- Task: M2-S6-T05b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T05b step 2, line Files and line Acceptance
- Quote: "A record that is not readable ends the start with the `failure` `not_readable`." / "Files: change `src/shared/link/catalog.ts`; change `src/supervisor/terminals.ts`; change `src/supervisor/supervisor.ts`; change `src/supervisor/main.ts`; create `src/supervisor/terminal-changes.test.ts`; change `src/testing/link-pair.ts`; change `tests/e2e/link.test.ts`"
- Problem: The existing `startSupervisor` signature is `Outcome<Supervisor, "cannot_listen">` and the card's Gives does not change it, so it cannot return the reason `not_readable`. The mandatory `op` in `term.open` and `term.close` and the ChangeAnswer answer break earlier tests in `src/shared/link/schemas.test.ts` and `src/supervisor/terminals.test.ts` that the Files line does not name. The Acceptance line does not run `tests/e2e/link.test.ts`, although the card changes that file and its Done when says it must pass.
- Options: (a) widen `startSupervisor` to `Outcome<Supervisor, "cannot_listen" | "not_readable">` and give the `openOperationRecord` failure back; put `src/shared/link/schemas.test.ts` and `src/supervisor/terminals.test.ts` in Files only for the new field and answer; add `bun test tests/e2e/link.test.ts` to Acceptance (b) another owner decision
- Proposal: a, because the card must report the record failure, the earlier test files build the changed requests, and fact 27 requires the changed end-to-end file in Acceptance.
- Evidence: `src/supervisor/supervisor.ts` line 99 has `Promise<Outcome<Supervisor, "cannot_listen">`; `src/shared/link/schemas.test.ts` parses `term.open` without `op`; `src/supervisor/terminals.test.ts` calls `term.open` and `term.close` over `LinkSession`.
- Status: answered

Answer: a. `startSupervisor` returns `Outcome<Supervisor, "cannot_listen" | "not_readable">` and gives the failure of `openOperationRecord` back; `runSupervisorProgram` prints its message to standard error and gives 1, as for `cannot_listen`. M2-S6-T05b can change `src/shared/link/schemas.test.ts` and `src/supervisor/terminals.test.ts`, only for the new field `op` and the new answer; no assertion of behavior becomes weaker. The orchestrator runs `bun test tests/e2e/link.test.ts` on the test machine before it accepts the card; the agent does not need to run it (fact 26).

## Q-109 the generation change needs src/supervisor/status.ts and earlier test files that Files does not name

- Task: M2-S6-T06
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T06 step 2, line Files and line Acceptance
- Quote: "In `schemas.ts`, add `generation` to `TerminalDetails`: thus it is in the result of `term.open`, in the answer of `hello` and in the event `terminals`. Add it also as a mandatory parameter to `term.attach`, `term.detach` and `term.resize`."
- Problem: Adding the mandatory field to `TerminalDetails` makes `copyTerminal` in `src/supervisor/status.ts` fail the type check, and adding the parameter to the three session requests breaks `src/supervisor/status.test.ts`, `src/supervisor/terminals.test.ts`, `src/shared/link/schemas.test.ts`, `src/controller/transport/workspace-status.test.ts` and `tests/e2e/link.test.ts`; none of these files is in Files. Acceptance also omits the changed end-to-end file.
- Options: (a) allow changing `src/supervisor/status.ts` to copy `generation` and those earlier test files only for the new field and parameter, and add `bun test tests/e2e/link.test.ts` to Acceptance (b) another owner decision
- Proposal: a, because the shared type and the three session schemas require the field and no other source change can make the earlier tests pass.
- Evidence: `src/supervisor/status.ts` `copyTerminal` builds a `TerminalDetails` object with five fields; `src/shared/link/schemas.test.ts` has `term.attach` and `term.detach` without generation; `tests/e2e/link.test.ts` calls `term.attach` without generation.
- Status: answered

Answer: a. M2-S6-T06 can change `src/supervisor/status.ts` (copy `generation`) and the test files `src/supervisor/status.test.ts`, `src/supervisor/terminals.test.ts`, `src/shared/link/schemas.test.ts`, `src/controller/transport/workspace-status.test.ts` and `tests/e2e/link.test.ts`, only for the new field and parameter. The orchestrator runs `bun test tests/e2e/link.test.ts` on the test machine before it accepts the card; the agent does not need to run it (fact 26).

## Q-110 Acceptance omits the end-to-end link test that the card changes

- Task: M2-S6-T06b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T06b line Files and line Acceptance
- Quote: "Files: change `src/controller/transport/terminal-clients.ts`; change `src/controller/transport/terminal-clients.test.ts`; change `tests/e2e/link.test.ts`; change `scripts/dev/demo-m2-s5.ts`" / "```sh\nbun test src/controller/transport/terminal-clients.test.ts\nbun run check\n```"
- Problem: The card changes `tests/e2e/link.test.ts` and its Done when says that file still passes on the test target, but Acceptance does not run it. Fact 27 requires each end-to-end file whose assertions depend on the changed terminal path in Acceptance.
- Options: (a) add `bun test tests/e2e/link.test.ts` to Acceptance with its expected pass count (b) another owner decision
- Proposal: a, because the file is changed by this card and its link session uses the new generation.
- Evidence: line Files names `tests/e2e/link.test.ts`; line Acceptance has only the unit command and `bun run check`; Done when says "`tests/e2e/link.test.ts` still passes on the test target."
- Status: answered

Answer: a. The orchestrator runs `bun test tests/e2e/link.test.ts` on the test machine before it accepts the card; the agent does not need to run it (fact 26).

## Q-111 adding the term.type schema breaks the earlier schema test not in Files

- Task: M2-S6-T07
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T07 step 1, line Files
- Quote: "In `catalog.ts`, replace `notReady` of `term.type`: the parameters are `{ terminal, generation, text, submit }` with a text of at most 1048576 bytes (addition to the specification: the limit), and the answer is `InputResult`."
- Problem: `src/shared/link/schemas.test.ts` asserts that exactly 15 catalog methods have a ready schema and loops over each with `validParams`; making `term.type` ready breaks that test, and the file is not in Files.
- Options: (a) allow changing `src/shared/link/schemas.test.ts` to add a `term.type` sample and update the count to 16 (b) another owner decision
- Proposal: a, because the schema test must cover each ready method of the catalog and no assertion of behavior is weakened.
- Evidence: `src/shared/link/schemas.test.ts` line 60 expects `ready.length` to be 15 and `validParams` has no `term.type`.
- Status: answered

Answer: a. M2-S6-T07 can change `src/shared/link/schemas.test.ts`: it adds a correct `term.type` value and sets the count to the new number of ready entries (the number that the file has at that time plus 1).

## Q-112 Acceptance omits the end-to-end link test whose event assertions depend on the supervisor change

- Task: M2-S6-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T08 line Files and line Acceptance
- Quote: "Files: create `src/shared/link/state-event.ts`; create `src/supervisor/state-events.ts`; create `src/supervisor/state-events.test.ts`; change `src/supervisor/status.ts`; change `src/supervisor/status.test.ts`; change `src/supervisor/supervisor.ts`; change `src/supervisor/main.ts`"
- Problem: This card changes the program inside the images (`src/supervisor/status.ts`, `supervisor.ts`, `main.ts`) and changes how state events and their revision are produced. `tests/e2e/link.test.ts` has the CMP-7 test whose assertions depend on those events, but Acceptance runs only the unit test and `bun run check`. Fact 27 requires the dependent end-to-end file in Acceptance.
- Options: (a) add `bun test tests/e2e/link.test.ts` to Acceptance with its expected pass count (b) another owner decision
- Proposal: a, because the end-to-end CMP-7 assertions exercise the changed status-event path.
- Evidence: `tests/e2e/link.test.ts` lines 305-374 assert status events for ports and terminals; line Acceptance has no `bun test tests/e2e/link.test.ts`.
- Status: answered

Answer: a. The orchestrator runs `bun test tests/e2e/link.test.ts` on the test machine before it accepts the card; the agent does not need to run it (fact 26).

## Q-113 the WorkspaceStatus.apply change breaks tests/e2e/link.test.ts not in Files or Acceptance

- Task: M2-S6-T08b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T08b step 5, line Files and line Acceptance
- Quote: "In `workspace-status.ts`, change `apply` to the form `{ set, removed }` of the items of M2-S6-T08, with the same checks of each value as before."
- Problem: `tests/e2e/link.test.ts` calls `status.apply(name, data)` from `onEvent` with an unknown data value, which no longer matches the new `StateChanges` parameter, and its assertions use the event path in `WorkspaceStatus`. The card's Files does not name this end-to-end file and Acceptance does not run it.
- Options: (a) allow changing `tests/e2e/link.test.ts` to call the new `apply` form and add it to Acceptance with its expected pass count (b) another owner decision
- Proposal: a, because the test uses the changed method directly and fact 27 requires the end-to-end file in Acceptance.
- Evidence: `tests/e2e/link.test.ts` lines 307-311 call `status.apply(name, data)`; line Files names only `workspace-status.ts` and `workspace-status.test.ts`.
- Status: answered

Answer: a. M2-S6-T08b can change `tests/e2e/link.test.ts` for the new form of `apply`. The orchestrator runs `bun test tests/e2e/link.test.ts` on the test machine before it accepts the card; the agent does not need to run it (fact 26).

## Q-114 the new term.read answer and line limit break earlier tests not in Files

- Task: M2-S6-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T09 step 5, line Files
- Quote: "In `catalog.ts`, change the parameters of `term.read` so that a line count of 2001 is permitted (LNK-27), and the answer is `{ lines: string[]; cut: boolean }`."
- Problem: The answer change from `{ text, cut }` to `{ lines, cut }` breaks `src/supervisor/terminals.test.ts`, `src/controller/transport/workspace-link.test.ts` and `src/shared/link/session.test.ts`, which use the old field. The line limit change also contradicts `src/shared/link/schemas.test.ts`, which asserts that `lines: 2001` is refused. None of these files is in Files.
- Options: (a) allow changing those earlier tests only for the new `lines` field and the new permitted limit (the schema test's `lines: 2001` expectation becomes accepted) (b) another owner decision
- Proposal: a, because LNK-27 requires the 2001-line request to be answered with 2000 lines and a cut mark, and the old answer field is replaced by the card.
- Evidence: `src/shared/link/schemas.test.ts` line 88 asserts `term.read` with 2001 lines is false; `src/shared/link/session.test.ts` uses `{ text, cut }`; `src/controller/transport/workspace-link.test.ts` uses `{ text: \"\", cut: false }`.
- Status: answered

Answer: a. M2-S6-T09 can change `src/supervisor/terminals.test.ts`, `src/controller/transport/workspace-link.test.ts`, `src/shared/link/session.test.ts` and `src/shared/link/schemas.test.ts`, only for the field `lines` in the place of `text` and for the new limit: in the schema test, the refused value becomes `lines: 2002` (2001 is now permitted, LNK-27). It also changes each other file that reads `text` of a `term.read` answer (`tests/e2e/link.test.ts`, `scripts/dev/demo-m2-s5.ts`) if the type check names it. The orchestrator runs `bun test tests/e2e/link.test.ts` on the test machine before it accepts the card; the agent does not need to run it (fact 26).

## Q-115 openInside has no message texts for absent and not_readable, and the schema test is not named

- Task: M2-S6-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T10 steps 2 and 3, line Files
- Quote: "`ENOENT` and `ENOTDIR` give `absent`. Each other error gives `not_readable` with the error text."
- Problem: The card gives no exact message for the `absent` failure and no exact message text for `not_readable` (only "with the error text"). Making `fs.read` and `fs.list` ready also breaks `src/shared/link/schemas.test.ts` (ready count and missing samples), which Files does not name.
- Options: (a) `failure("absent", "The path does not exist.")` and `failure("not_readable", "The path could not be read.", <error text>)`; allow changing `src/shared/link/schemas.test.ts` to add the two samples and update the ready count (b) another exact pair and owner decision
- Proposal: a, because `outside` already has a fixed sentence and the file error belongs in `externalText`, and the schema test must cover each ready method.
- Evidence: step 2 names only the reasons; `src/shared/link/schemas.test.ts` expects 15 ready entries and has no `fs.read` or `fs.list` sample.
- Status: answered

Answer: a. `failure("absent", "The path does not exist.")` and `failure("not_readable", "The path could not be read.", <error text>)`. M2-S6-T10 can change `src/shared/link/schemas.test.ts` for the two new values and the count.

## Q-116 the no_undo_point message is not given, and the fs.write schema breaks earlier tests not in Files

- Task: M2-S6-T11
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T11 step 5, line Files
- Quote: "Its `failure` and its `unknown` give `failure(\"no_undo_point\", <their message>)`, and `change` does not run." / "In `catalog.ts`, `fs.write` has the parameters ... and the answer `changeAnswerSchema`"
- Problem: The card uses a placeholder for the `no_undo_point` message. Making `fs.write` ready also breaks `src/shared/link/schemas.test.ts` (ready count and missing sample) and `src/shared/link/session.test.ts` (its LNK-6 test expects `fs.write` to be not permitted, now it gets bad parameters), and neither file is in Files.
- Options: (a) `failure("no_undo_point", "no undo point could be made: <their message>")`; allow changing those two test files only for the fs.write sample, the ready count and the LNK-6 expected refusal text (b) another exact text and owner decision
- Proposal: a, because a person must see that the missing undo point is the cause, and the tests need the new ready schema.
- Evidence: step 5 has `<their message>`; `src/shared/link/schemas.test.ts` has no `fs.write` sample; `src/shared/link/session.test.ts` line 282 expects `not permitted: fs.write`.
- Status: answered

Answer: a. `failure("no_undo_point", "no undo point could be made: <their message>")`. M2-S6-T11 can change `src/shared/link/schemas.test.ts` (new value, count) and `src/shared/link/session.test.ts`: in the test of LNK-6, take a method that is still `notReady` in the place of `fs.write` (for example `fs.remove` if it is `notReady`; else the first `notReady` method of the catalog with the sender `controller`), so that the assertion `not permitted` stays; do not change the expected text to `bad parameters`.

## Q-117 readStatusEvent has no exact message for the other bad_event failures

- Task: M2-S6-T12
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T12 steps 1, 2 and 3
- Quote: "Each other name gives `failure(\"bad_event\", \"The event has a name that is not known.\")`." / "A deeper value, or a `state` or `kind` that does not match, gives `bad_event`."
- Problem: Only the unknown-name failure has an exact message. A bad `state` or `kind`, a deeper value, a text in a fixed-word place and any other invalid value all give `bad_event` without a message text. Fact 9 requires exact messages.
- Options: (a) use `failure("bad_event", "The event has a value that is not correct.")` for every value or shape failure other than the unknown name (b) another exact message from the source owner
- Proposal: a, because it keeps the existing unknown-name message and gives a fixed sentence for every malformed value.
- Evidence: step 1 gives only the unknown-name text; steps 2 and 3 name `bad_event` without a text; `src/shared/outcome.ts` requires a message.
- Status: answered

Answer: a. `failure("bad_event", "The event has a value that is not correct.")` for each failure of a value or a form other than the unknown name.

## Q-118 the connection_lost message for a closed link is not given

- Task: M2-S6-T13b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T13b step 4
- Quote: "A state `refused` or `closed` ends the watch with `unknown(\"connection_lost\", ...)`."
- Problem: The card uses `...` for the unknown message. Fact 9 requires the exact text.
- Options: (a) use `unknown("connection_lost", "the link is closed before the snapshot ended")` (b) use the existing text `unknown("connection_lost", "the link is closed before the answer")` (c) another exact text from the source owner
- Proposal: a, because the watch is not a request and the message must say what was lost.
- Evidence: step 4 has `...`; `src/shared/outcome.ts` requires a message; existing link texts use `the link is closed before the answer`.
- Status: answered

Answer: a. `unknown("connection_lost", "the link is closed before the snapshot ended")`.

## Q-119 the new TerminalClient field breaks files not in Files and Acceptance omits the link end-to-end test

- Task: M2-S6-T14
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T14 line Gives, line Files and line Acceptance
- Quote: "`type TerminalClient = { onScreen(screen: string, cols: number, rows: number): void; onOutput(bytes: Uint8Array): void; onLinkClosed(): void; onTerminalEnded(): void }`"
- Problem: Adding the required `onTerminalEnded` member to `TerminalClient` breaks `tests/e2e/link.test.ts` and `scripts/dev/demo-m2-s5.ts`, which build client objects with only the old three members. Neither file is in Files. The card also changes the supervisor program, and Acceptance does not run `tests/e2e/link.test.ts` even though that file depends on the link and terminal behavior.
- Options: (a) allow changing `tests/e2e/link.test.ts` and `scripts/dev/demo-m2-s5.ts` to add the new member (only giving the new field), and add `bun test tests/e2e/link.test.ts` to Acceptance (b) another owner decision
- Proposal: a, because the new member is a necessary field of the shared client type and the end-to-end link test relies on the changed supervisor program.
- Evidence: `tests/e2e/link.test.ts` line 277 builds a client with `onScreen`, `onOutput` and `onLinkClosed`; `scripts/dev/demo-m2-s5.ts` line 27 defines a client object; line Acceptance has no `tests/e2e/link.test.ts`.
- Status: answered

Answer: a. M2-S6-T14 can change `tests/e2e/link.test.ts` and `scripts/dev/demo-m2-s5.ts`, only to add the member `onTerminalEnded`. The orchestrator runs `bun test tests/e2e/link.test.ts` on the test machine before it accepts the card; the agent does not need to run it (fact 26).

## Q-120 the demonstration cannot drop a state event through LinkedWorkspace

- Task: M2-S6-T15
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T15 step 5
- Quote: "Step 5 drops one state event in the function that gives the bytes to the link, and prints that a new link opened and that the port list is complete."
- Problem: `makeLinkedWorkspace` returns a `LinkedWorkspace` with only `link`, `exec`, `cleanup`, `engine`, `workspaceId` and `main`; the `WorkspaceLink` inside has no hook to drop one state event. The card's Files can create only the demonstration script, so it cannot add a filter to `LinkedWorkspace` or `WorkspaceLink`.
- Options: (a) build the demonstration's link itself with a filter in the same way `makeLinkPair` does, after creating the workspace, without changing `LinkedWorkspace`'s Gives (b) add a filter option to `LinkedWorkspace` in M2-S6-T02 (a card of that task) and use it here (c) another owner solution
- Proposal: a, because the demonstration can create its workspace through `makeLinkedWorkspace`'s workspace and wrap its byte process, or the owner can choose b if the helper is the intended seam.
- Evidence: `LinkedWorkspace` in M2-S6-T02 has no filter field; `WorkspaceLink` takes `open` in its constructor but `makeLinkedWorkspace` creates it internally; step 5 requires dropping an event to force a revision gap.
- Status: answered

Answer: a. The demonstration makes its workspace with `makeLinkedWorkspace`, and for step 5 it makes a second `WorkspaceLink` itself with `new WorkspaceLink({ open, ... })`, where `open` wraps the `ByteProcess` of `engine.openStream(["exec", "-i", <main>, "/opt/manamurl/bin/manamurl", "connect"])` and its `onBytes` drops one state event frame in the way of `makeLinkPair`. It closes the first link before, and closes this link in its `finally` part. `LinkedWorkspace` does not change.

## Q-121 the test of DAT-8 refuses the database of the operation record

- Task: M2-S6-T04
- Date: 2026-12-30
- Kind: card fault
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T04 step 2 and line Files; src/controller/data-model/one-writer.test.ts
- Quote: "In `operation-record.ts`, export `openOperationRecord`. Use `bun:sqlite` with `journal_mode=WAL` and `synchronous=FULL`"
- Problem: The earlier test `DAT-8: only the controller store opens the database` refuses each import of `bun:sqlite` outside `src/controller/store/`, so `bun run check` fails with the file that the card requires. The card does not name that test file in Files.
- Options: (a) permit the one file `src/supervisor/operation-record.ts` in the test, because the operation record is a database of the supervisor in the workspace and has no record of tables 2 to 6 (b) keep the operation record in a file format without SQLite
- Proposal: a, because DAT-8 is about the records of the controller store, and the supervisor still cannot import the controller store.
- Evidence: bun run check: DAT-8: only the controller store opens the database fails with src/supervisor/operation-record.ts: bun:sqlite
- Status: answered

Answer: a. The orchestrator changed `src/controller/data-model/one-writer.test.ts`: the one path `src/supervisor/operation-record.ts` can import `bun:sqlite`. Three new assertions: another file of the supervisor is still refused, this file is permitted, and this file still cannot import the controller store. No other file gets this permission; a later card that needs a database outside the controller store asks a question.

## Q-122 tcp.open has no schemas in the catalog, so the session refuses it

- Task: M2-S6-T01c
- Date: 2026-12-30
- Kind: card fault
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T01b step 4, M2-S6-T01c line Files; src/shared/link/catalog.ts
- Quote: "Add `\"tcp.open\"` with `tcpOpenHandler(table)` to the handlers of its session"
- Problem: The entry `tcp.open` of `LINK_CATALOG` has `notReady` for its parameters and its answer, so `LinkSession` answers `not permitted: tcp.open` before the handler runs. No card of M2-S6 names `src/shared/link/catalog.ts` for this entry.
- Options: (a) M2-S6-T01c gives the entry its schemas and changes the schema test for the new ready entry (b) a new card before M2-S6-T01c
- Proposal: a, because the change is three lines and M2-S6-T01c is the first card that sends the request through a real session.
- Evidence: bun test src/supervisor/forward.test.ts with a link pair: failure refused 'not permitted: tcp.open'
- Status: answered

Answer: a. M2-S6-T01c can change `src/shared/link/schemas.ts`, `src/shared/link/catalog.ts` and `src/shared/link/schemas.test.ts`. The parameters of `tcp.open` are `z.object({ channel, port })` with `channel` a whole number from 1 to 4294967295 and `port` a whole number from 1 to 65535; the answer is `z.object({ channel })` with the same limits of `channel`. The handler of the supervisor keeps its own narrower check (channel at most 2147483647). In the schema test, add a correct value for `tcp.open` and raise the count of ready entries by 1; no other assertion changes.

## Q-123 the earlier supervisor test expects an empty list of functions

- Task: M2-S6-T03b
- Date: 2026-12-30
- Kind: card fault
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T03b line Files; src/supervisor/supervisor.test.ts line 106
- Quote: "expect(answer.supports).toEqual([]);"
- Problem: M2-S6-T03b adds `tcp.confirm` to `SUPERVISOR_FUNCTIONS`, so the answer to `hello` has this name. The earlier test `LNK-2: the supervisor answers hello and ping` compares the list with an empty list, and the card does not name that file.
- Options: (a) the test expects `["tcp.confirm"]` (b) the test gives its own empty `functions` to `startSupervisor`
- Proposal: a, because the test is about the default answer of the supervisor, and the default now has the function.
- Evidence: bun run check: src/supervisor/supervisor.test.ts:106 expected [] received ["tcp.confirm"]
- Status: answered

Answer: a. The orchestrator changed the one assertion to `["tcp.confirm"]`. A later card that adds a function to `SUPERVISOR_FUNCTIONS` changes this assertion in the same way and names the file in its last message.

## Q-124 openE2eTarget cannot be imported outside the test runner

- Task: M2-S6-T15
- Date: 2026-12-30
- Kind: card fault
- Where: docs/build/m2-workspace/sprint-06.md M2-S6-T15 step 1 and Acceptance; src/testing/e2e-target.ts
- Quote: "with a temporary MANAMURL_HOME and makeLinkedWorkspace on the target of openE2eTarget(\"podman@local\")"
- Problem: `src/testing/e2e-target.ts` imports `src/testing/isolation.ts`, which calls `beforeAll` at module level. `bun scripts/dev/demo-m2-s6.ts` thus ends before its first step. The card can only create the script.
- Options: (a) the script makes its `E2eTarget` value itself, as `scripts/dev/demo-m2-s5.ts` does, and imports only the type from `e2e-target.ts` (b) a card that makes `isolation.ts` importable outside the test runner
- Proposal: a, because each earlier demonstration script does this.
- Evidence: bun scripts/dev/demo-m2-s6.ts: error: Cannot use beforeAll() outside of the test runner (src/testing/isolation.ts:106:1)
- Status: answered

Answer: a. The script makes its `E2eTarget` value in the same way as `scripts/dev/demo-m2-s5.ts` and imports only types from `src/testing/e2e-target.ts`. It imports no file that imports `src/testing/isolation.ts` at run time. For each later demonstration card the same holds; the preparation of a sprint writes this into the card.

## Q-125 the unknown result of WorkspaceLinks.connect has no exact message and a down link before open is not handled

- Task: M2-S7-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T01b step 2
- Quote: "Without this state in 60000 ms (addition to the specification), or at the state `refused`, it gives `unknown(\"no_answer\", <cause>)` and closes the link."
- Problem: The card gives a placeholder for the message of `no_answer` and does not say what `connect` does when the link goes to `down` before it reaches `open` (for example after the 30 second hello limit of `WorkspaceLink`). Fact 9 requires the exact message text and fact 10 the handling of each result.
- Options: (a) use `unknown("no_answer", "The supervisor did not answer the hello request.")` for the 60000 ms limit, the cause of the link status for `refused` and for `down`, and close the link in each case (b) another exact text and mapping
- Proposal: a, because the same sentence covers both the timeout and a refused link, and the link status already has a cause for a refused or down link.
- Evidence: step 2 has `<cause>`; `src/controller/transport/workspace-link.ts` changes to `down` at its 30 second hello limit before the 60000 ms limit of this card.
- Status: answered

Answer: a. The 60000 ms limit gives `unknown("no_answer", "The supervisor did not answer the hello request.")`. The state `refused` and a state `down` before the first `open` give `unknown("no_answer", <cause of the link status, cleaned with stripControlCharacters(outsideText(cause, "service")) and cut at 64 characters>)`. `connect` closes the link in each of these cases.

## Q-126 the cleaning and length limit of a link end cause are not given

- Task: M2-S7-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T01b step 3
- Quote: "`onEnd` gets a link that went from `open` to `down`, with the cause cleaned through `stripControlCharacters(outsideText(cause, \"service\"))` and cut at 64 characters."
- Problem: The card now cuts the cause, but the number 64 is taken from the transport helpers and not decided by a requirement or the source for lifecycle callbacks. An answer is needed for one exact limit.
- Options: (a) keep 64 characters, as `workspace-link.ts`, `terminal-attachment.ts`, `terminal-input.ts` and `snapshot-watch.ts` use for service text (b) another exact limit
- Proposal: a, because one service-text limit in the controller avoids different lengths for the same supervisor text.
- Evidence: the four transport files use `SERVICE_TEXT_LIMIT = 64`; no specification gives a limit for this callback.
- Status: answered

Answer: a. 64 characters, the one limit for a text of the supervisor in the controller.

## Q-127 the store failures, absent record and messages of changeState and updateWorkspace are not given

- Task: M2-S7-T02
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T02 steps 2 and 4, signatures of changeState and updateWorkspace
- Quote: "In one transaction, read the record and write the new state with `more`." / "Export `updateWorkspace` for each other field. It keeps the present state, whatever the function gives."
- Problem: Both signatures have `not_saved`, and updateWorkspace has `absent`, but the card gives neither the exact message for these failures nor what each function does when the store transaction gives an `unknown` result or (for changeState) when the record is absent. Fact 9 and fact 10 require these.
- Options: (a) a missing record gives `failure("absent", "There is no workspace <id>.")`, every `failure` or `unknown` of the store transaction gives `failure("not_saved", <result.message>)`, and changeState maps an absent record to `failure("not_permitted", "<transition> is not permitted from none.")` (b) another exact mapping and messages
- Proposal: a, because it uses the store message like refresh.ts and host-service.ts do and names the absent state as the table does (`none`).
- Evidence: steps 2 and 4 name only the reasons; `src/controller/store/store.ts` can return `unknown` for a timed-out write and `failure` for every StoreRefusal.
- Status: answered

Answer: a. A missing record gives `failure("absent", "There is no workspace <id>.")` in `updateWorkspace`, and `failure("not_permitted", "<transition> is not permitted from none.")` in `changeState`. Each `failure` and each `unknown` of the store transaction gives `failure("not_saved", <result.message>)`.

## Q-128 WorkspaceLocks.abort with no running sequence has no given result or wait

- Task: M2-S7-T02
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T02 step 5
- Quote: "`abort` ends the signal of this sequence with `cause` as its reason, and resolves when it left the lock."
- Problem: The card does not say what abort does when the workspace has no sequence in the lock or when a different sequence holds the lock, and whether it waits for that sequence. M2-S7-T12 calls abort for each busy workspace, but the signature is usable in other cases.
- Options: (a) when no sequence holds the lock, abort resolves at once and does nothing; when a sequence holds it, abort aborts that signal and resolves when its work has finished and the lock is free (b) another exact behavior
- Proposal: a, because it is the safe idempotent behavior for a stop path that runs after checking busy.
- Evidence: step 5 names only the case with a sequence; WorkspaceLocks.abort returns Promise<void>.
- Status: answered

Answer: a. Without a sequence in the lock of this workspace, `abort` resolves at once and does nothing. With one, it ends the signal of that sequence and resolves when its work ended and the lock is free.

## Q-129 the check and result for an explicit base commit are not given

- Task: M2-S7-T02b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T02b steps 2 and 6 and the test `GIT-5: a given commit is the base`
- Quote: "With `base` in the input, a commit that the mirror has already, do not call it: `base` is the base commit." / "With 40 zeros as `base`, the result is a `failure`, and the store has no new workspace."
- Problem: The card does not give the command that checks whether the mirror has the commit, nor the failure reason and message when it does not, and step 6 says "give its result" without saying whether that is the result of keepBase or of the delete transaction.
- Options: (a) check with `runGit(deps.clock, { directory: mirror, args: ["cat-file", "-e", `<base>^{commit}`] })` or the same through the mirror; an absent commit gives `failure("no_base_commit", "The base commit <base> is not in the mirror.")` and no record; on a keepBase failure delete the record and give the keepBase result unless the delete itself fails, then give the delete failure (b) another command, reason and message
- Proposal: a, because `no_base_commit` is the reason baseForStart already uses, and keeping the cause of the failed reference write is more useful than the delete result.
- Evidence: step 2 names only "a commit that the mirror has already"; line Gives has no reason for an absent explicit base; step 6 has an ambiguous "its result".
- Status: answered

Answer: a. The check is `runGit(deps.clock, { directory: mirror, args: ["cat-file", "-e", "<base>^{commit}"] })`. Without a success: `failure("no_base_commit", "The base commit <base> is not in the mirror.")`, and no record. If `keepBase` fails, delete the record and give the result of `keepBase`; if the delete fails too, give the result of the delete.

## Q-130 readMain gives no bad_answer text and does not say how State.FinishedAt becomes MainEnd.endedAt

- Task: M2-S7-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T03 step 1 and Gives MainEnd
- Quote: "`State.Running` gives `running` or `stopped`, with `State.ExitCode`, `State.OOMKilled` and `State.FinishedAt` in `end`. A report without `State.Running` gives `unknown(\"bad_answer\", ...)`."
- Problem: The card gives no exact message for bad_answer, does not say how the time text `State.FinishedAt` becomes the number `MainEnd.endedAt`, and does not say what happens when `State.ExitCode` or `State.OOMKilled` has the wrong type or `State.FinishedAt` is absent or unparseable.
- Options: (a) use `unknown("bad_answer", "The inspect report of the main container is not correct.")`, read `State.ExitCode` as an integer or null, `State.OOMKilled` as a boolean and `State.FinishedAt` as an ISO time through `Date.parse` with 0 for an absent or zero time; a bad field gives that unknown (b) another message and parsing rules
- Proposal: a, because the engine returns an ISO string in `State.FinishedAt` and `MainEnd` uses milliseconds of the controller clock, and one fixed report message matches existing inspect texts.
- Evidence: `MainEnd` has `endedAt: number`; step 1 names `State.FinishedAt` and has `...` for bad_answer; no source file reads `State.FinishedAt` yet.
- Status: answered

Answer: a. `unknown("bad_answer", "The inspect report of the main container is not correct.")` for a report without a Boolean `State.Running`, an `ExitCode` that is not an integer or absent, an `OOMKilled` that is not a Boolean, or a `FinishedAt` that is present and that `Date.parse` cannot read. An absent `ExitCode` is `null`. `endedAt` is `Date.parse(FinishedAt)`, and 0 for an absent text and for a time before 1970.

## Q-131 readBeforeStart gives no cause or message for its unknown results and no handling of an invalid terminals value

- Task: M2-S7-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T03 step 2
- Quote: "For `running`, call `links.connect`. The terminal `AGENT_TERMINAL` with the state `running` in its answer gives `agent: \"running\"`. A read or a `connect` without a success gives `unknown`. No part of the answer was checked before: `terminals` that is not a list gives `unknown`, too."
- Problem: The card does not give the cause or message when inspect gives failure or unknown, when connect gives unknown or failure, or when `hello.terminals` is not a list or has a malformed entry; it also does not say whether a terminal that is ended or absent gives `agent: "none"`.
- Options: (a) pass an unknown of readMain and of connect back unchanged; map a failure of inspect or connect to `unknown("no_answer", "The supervisor did not answer.")`; an absent, non-list or malformed `terminals` gives `unknown("bad_answer", "The hello answer of the supervisor has no list of terminals.")`; a list without the terminal `agent` in state `running` gives `agent: "none"` and every other entry is ignored (b) another exact mapping and messages
- Proposal: a, because an engine refusal of a read is no answer, and the list is read with `terminalDetailsSchema` so a malformed entry is a bad answer.
- Evidence: step 2 names only the kind `unknown`; `HelloAnswer.terminals` is `unknown`; `terminalDetailsSchema` exists in `src/shared/link/schemas.ts`.
- Status: answered

Answer: a. An `unknown` of `readMain` and of `connect` goes back unchanged. A `failure` of the inspect command or of `connect` gives `unknown("no_answer", "The supervisor did not answer.")`. `terminals` that is absent, not a list, or has an entry that `terminalDetailsSchema` refuses gives `unknown("bad_answer", "The hello answer of the supervisor has no list of terminals.")`. A list without the terminal `AGENT_TERMINAL` in the state `running` gives `agent: "none"`.

## Q-132 stopContainers gives no result on a wrong label and no still_running text

- Task: M2-S7-T04
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T04 steps 1 and 2
- Quote: "a container whose label is absent or is not exactly `<id>` gets no command" / "A container that runs gives `failure(\"still_running\", <text of the stop command>)`."
- Problem: The signature of stopContainers has only the reason `still_running`, so the card does not say what it returns when a present container has an absent or different workspace label, and it gives a placeholder for the message when a container still runs after a `stop` that was a success or an unknown. Fact 9 and fact 10 require both.
- Options: (a) a wrong or absent label gives `failure("still_running", "<name>: the label manamurl.workspace is <value> and not <id>. Examine the object and remove it with the engine if you do not need it.")` with the text of labelDifference; a still-running container gives the stop failure message, its external text or the empty text `the container still runs after stop`, and the label check returns before any stop command (b) add a new reason to the signature and another exact text pair
- Proposal: a, because the Gives signature cannot change in preparation and the reason still_running says correctly that not all containers stopped.
- Evidence: line Gives has `Outcome<{ allStopped: true }, "still_running">`; step 2 has `<text of the stop command>`; labelDifference in remove-object.ts returns the longer label message.
- Status: answered

Answer: a. The labels of all containers are read before the first stop command (fact 23). A present container with an absent or different label gives `failure("still_running", <text of labelDifference>)` and no command is sent to any container. A container that still runs after its stop gives `failure("still_running", <message of the stop result>)`, or `The container still runs after stop.` if the stop was a success.

## Q-133 the explanation formats, value cuts, link cause source and catch log entry are not given

- Task: M2-S7-T05
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T05 steps 1 to 8
- Quote: "`<n> seconds`" / "`load <x>, free memory <n> MiB, free space <n> MiB`" / "`Link: <cause>` if it is there" / "catch it at this one place, log it with the level `error`"
- Problem: The card does not say how waitedMs becomes seconds (round, floor or ceil), how bytes become MiB and how numbers are shown, what `Container: stopped, exit code <n>` shows when `exitCode` is null or `end` is absent, where `linkCause` comes from and its cut length, which end of a long output or line is kept, whether `pendingExplanation` is cleared on T10, or the event, code and cause fields of the catch log entry. Fact 9 and step e need these exact values.
- Options: (a) seconds `Math.round(waitedMs / 1000)`, MiB rounded down by `Math.floor(bytes / 1048576)`, `exit code none` when `exitCode` is null and `Container: stopped` without end, `linkCause` from `links.get(workspaceId)?.status().cause`, cleaned and cut at 64 characters, the newest 40 lines and for each line its last 300 characters with the last 6000 characters kept, clear `pendingExplanation` with T10, and catch log `level: "error", event: "workspace.explanation_failed", code: "internal-error", cause: errorText` (b) another exact set
- Proposal: a, because the units become integer numbers without inventing an unknown value, the newest data is what explains a failure, and the log entry follows the existing error fields.
- Evidence: steps 4 to 8 leave these values open; `src/shared/log/log-entry.ts` requires `event`; diagnostics table 1 requires `code` and `cause` for an error entry.
- Status: answered

Answer: a. Seconds are `Math.round(waitedMs / 1000)`. MiB are `Math.floor(bytes / 1048576)`. `exit code none` for a null exit code, and `Container: stopped` without an end. `linkCause` is `links.get(workspaceId)?.status().cause`, cleaned and cut at 64 characters. Of an output keep the newest 40 lines, of each line its last 300 characters, and of the whole the last 6000 characters; each such text is cleaned with `stripControlCharacters(outsideText(text, "service"))` before it is cut. M2-S7-T10 clears `pendingExplanation`. The log entry of the catch is `{ level: "error", event: "workspace.explanation_failed", code: "internal-error", cause: <error text> }`.

## Q-134 the warning log entry and an absent project of updateRepositoryVolume are not given

- Task: M2-S7-T06b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T06b steps 6 and 7
- Quote: "If this gives no `success`, write its message to `deps.logger` with the level `warn`: the result of the update stays the same." / "with the project of the workspace record"
- Problem: A log entry has required fields `event` and, at level warn, `code` and `cause`, which the card does not give. The card also does not say what the step returns when the workspace project is absent or the project record has no settings.
- Options: (a) log `{ level: "warn", event: "repository.helper_remove_failed", code: "helper-remove-failed", cause: result.message }`; a missing project gives `failure("project_absent", "There is no project <projectId>.")` (b) another exact set
- Proposal: a, because it uses the helper removal text as the cause and names the absent project like create.ts does.
- Evidence: diagnostics table 1 requires `event` and for warn `code` and `cause`; step 7 does not mention an absent project result.
- Status: answered

Answer: a. The log entry is `{ level: "warn", event: "repository.helper_remove_failed", code: "helper-remove-failed", cause: <result.message> }`. A project that is absent gives `failure("project_absent", "There is no project <projectId>.")`.

## Q-135 the card changes earlier tests that Files does not name

- Task: M2-S7-T07
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T07 line Files and step 1 and step 8
- Quote: "In `catalog.ts`, `repo.init` has the parameters of `RepositoryInit` with `op`, and the answer `changeAnswerSchema`." / "In the answer of `hello`, `repository` is `complete` for a `.git` without the mark file, else `not_complete`."
- Problem: Making `repo.init` ready breaks `src/shared/link/schemas.test.ts`, which expects 20 ready methods and has no `repo.init` sample. Changing the `repository` field of `hello` from `not_known` to `complete` or `not_complete` breaks `src/supervisor/supervisor.test.ts` (its LNK-2 test expects `repository` to be `not_known`), and Files names neither file. Fact 40 asks for a question.
- Options: (a) allow changing `src/shared/link/schemas.test.ts` to add a `repo.init` sample and change the count to 21, and `src/supervisor/supervisor.test.ts` to expect the new repository value of a supervisor without a repository (`not_complete` or a value the owner chooses); keep the test name and all other assertions (b) another owner decision
- Proposal: a, because the schema test must cover each ready catalog method and the supervisor test must match the new hello field.
- Evidence: `src/shared/link/schemas.test.ts` line 71 has `expect(ready.length).toBe(20)`; `src/supervisor/supervisor.test.ts` line 52 has `repository` in `NOT_KNOWN_FIELDS`.
- Status: answered

Answer: a. The card can change `src/shared/link/schemas.test.ts` (a sample for `repo.init`, the count 21) and `src/supervisor/supervisor.test.ts` (a supervisor without a repository reports `not_complete`). The test names and each other assertion stay.

## Q-136 the initRepository failure messages, examine result and hello repository source are not given

- Task: M2-S7-T07
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T07 steps 1, 3 and 5 to 8
- Quote: "`examine` finds the effect if `initRepository` would change nothing." / "If `cat-file -e <base>^{commit}` fails, give `failure(\"base_absent\", ...)`."
- Problem: The card gives exact messages only for the files-without-repository and absent-base cases. It gives no failure message or result for a failing `git init`, `for-each-ref`, `update-ref`, `checkout`, config or `rev-parse HEAD` command, nor the shape examine returns, nor where the supervisor reads `.git` and the mark file for the `hello` repository field (there is no repository part in `main.ts`'s parts).
- Options: (a) every other failed git command gives `failure("git_failed", "The repository could not be prepared.", <stderr>)`; `examine` calls a read-only check that returns `found({ head, made: false })` only when `.git` exists without the mark, else `ABSENT`; `startSupervisor` reads `/workspace/.git` and `/workspace/.git/manamurl-checkout-open` for the hello field and reports `not_complete` when no git exists (b) another exact mapping and messages
- Proposal: a, because the stderr stays in externalText, examine never runs a write, and the fixed workspace path is the only place the supervisor has.
- Evidence: steps 5 to 7 name git commands without failure texts; `supervisor.ts` has no repository part and `main.ts` lists only terminals, status and kernel; step 8 has no root parameter.
- Status: answered

Answer: a. Each other git command that fails gives `failure("git_failed", "The repository could not be prepared.", <standard error>)`. `examine` only reads: `found({ head, made: false })` if `.git` is there without the mark file, else `ABSENT`. The supervisor reads `/workspace/.git` and `/workspace/.git/manamurl-checkout-open` for the field of `hello`, and reports `not_complete` without a `.git`; the root is a parameter with this default, so that tests use a temporary directory.

## Q-137 the warn log entry for an absent author has no event, code or cause

- Task: M2-S7-T07b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T07b step 3
- Quote: "write a log entry with the level `warn` and the message `The git configuration has no name or no address. Commits of the workspace need one.`"
- Problem: The log entry has required fields `event` and, at level warn, `code` and `cause`; the card gives none of them, and no file in Files can define a new logEvents member.
- Options: (a) log `{ level: "warn", event: "workspace.git_author_absent", code: "git-author-absent", cause: "The git configuration has no name or no address.", message: "The git configuration has no name or no address. Commits of the workspace need one." }` (b) another exact set
- Proposal: a, because diagnostics table 1 requires the three fields and the cause repeats the missing fact.
- Evidence: `src/controller/diagnostics/events.ts` has no member for this warning; `src/shared/log/log-entry.ts` requires `event`; diagnostics table 1 requires `code` and `cause` at level warn.
- Status: answered

Answer: a. `{ level: "warn", event: "workspace.git_author_absent", code: "git-author-absent", cause: "The git configuration has no name or no address.", message: "The git configuration has no name or no address. Commits of the workspace need one." }`.

## Q-138 the handover permission lookup, cross-project case and result reference are not given

- Task: M2-S7-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T08 steps 1 to 4
- Quote: "An agent has it if its workspace is `orchestratorId`, the orchestrator of the project of the two workspaces." / "Each other case, also two workspaces of different projects, gives `failure(\"no_relation\", ...)`." / "The result has this reference and the commit."
- Problem: The card does not say where `orchestratorId` comes from or what handOver does when there are zero or two orchestrators or when a workspace record is absent. It first says a person has permission and later says two workspaces of different projects are `no_relation`, which leaves the person across projects unclear. It also leaves whether the returned `reference` includes the leading `+` and `<commit>:` part.
- Options: (a) orchestratorId is the id of the single workspace of the project with role `orchestrator` if there is one and undefined otherwise; different projects always give `no_relation` including a person; an absent workspace gives `no_relation`; the result reference is `refs/remotes/manamurl/<sender name>` and commit is the commit (b) another exact set
- Proposal: a, because git-flow.md defines a handover inside one project and the git reference of table 1 has the bare name.
- Evidence: `WorkspaceRecord` has `role` and no project-level orchestrator field; step 4 shows both `<commit>:refs/...` with `+` and calls it "this reference".
- Status: answered

Answer: a. `orchestratorId` is the identifier of the one workspace of the project with the role `orchestrator`, and undefined with none or with more than one. Two workspaces of different projects give `no_relation` for each caller, also for a person. An absent workspace record gives `no_relation`. The `reference` of the result is `refs/remotes/manamurl/<sender name>` without `+` and without the commit.

## Q-139 the missing-main-branch and rev-list unknown results have no exact result or message

- Task: M2-S7-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T09 steps 1, 3 and 4
- Quote: "`commit` is the commit of the main branch, which `readRef` reads in the mirror" / "A command that fails, and an output that is not a number, give `unknown`, never the number 0."
- Problem: The card does not say what syncWorkspace returns when `readRef` gives absent, failure or unknown, when the project record is absent or has no `mainBranch`, or what cause and message the `unknown` for a failing git command or a non-number output has. Fact 9 and fact 10 require these.
- Options: (a) an absent project gives `failure("not_found", "There is no project <projectId>.")`; an absent main ref gives `unknown("no_answer", "The main branch is not in the mirror.")`; a failure of readRef gives its failure, an unknown gives its unknown; the rev-list command gives `unknown("bad_answer", "The number of missing commits is not known.")` for a non-number and `unknown("no_answer", "The number of missing commits is not known.")` for a failed command (b) another exact set
- Proposal: a, because it keeps the cause from readRef and never turns a missing count into zero.
- Evidence: step 4 names `unknown` without cause or message; step 3 names readRef but no non-success result; step 1 does not name an absent project.
- Status: answered

Answer: a. An absent project gives `failure("not_found", "There is no project <projectId>.")`. An absent main reference gives `unknown("no_answer", "The main branch is not in the mirror.")`. A `failure` and an `unknown` of `readRef` go back as they are. A failed `rev-list` gives `unknown("no_answer", "The number of missing commits is not known.")`, and an output that is not a number gives `unknown("bad_answer", "The number of missing commits is not known.")`.

## Q-140 the setup mark states, term.state reading and makeError fields are not given

- Task: M2-S7-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T10 steps 1 to 4
- Quote: "Read `term.state` each 1000 ms of the `Clock` until it has an exit code." / "Raise the problem `setup:<workspaceId>` with `makeError`: the code `internal-error`, the outcome `failure`, the text `person` as the known cause, and the next step `Correct the setup command of the project.`"
- Problem: The card does not say which `requestRead` tries value or what a failed or unknown `term.state` read does before the 900000 ms limit, what happens when `lifecycle.setup` is `started` and `hello` has no setup terminal, how an ended terminal with `exitCode: null` is handled, and `makeError` also requires the fields `what` and `request`.
- Options: (a) one try per read; failure or unknown of a read waits until the next 1000 ms tick and at the limit stores `still_running` and gives success; a `started` mark without the terminal opens a new terminal and sends `term.open`; an ended terminal with null exit code counts as not ended; `what: "The setup command failed."`, `request: newRequestId(deps.ids)` (b) another exact set
- Proposal: a, because a read problem is not a finished setup command, a lost setup terminal is started again, and the problem text follows the makeError example.
- Evidence: uses requestRead which has a `tries` parameter; `ErrorBody` requires `what` and `request`; step 2 mentions only the terminal present case.
- Status: answered

Answer: a. One try for each read. A `failure` or an `unknown` of `term.state`, and an ended terminal with the exit code null, wait for the next 1000 ms; at the limit store `still_running` and give `success(true)`. A mark `started` without the terminal `setup` in `hello` sends `term.open` with a new operation identifier. `makeError` gets `what: "The setup command failed."` and `request: newRequestId(deps.ids)`.

## Q-141 the change of makeStartSteps needs src/testing/lifecycle-bench.ts which Files does not name

- Task: M2-S7-T11
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T11 line Files and Gives makeStartSteps
- Quote: "`makeStartSteps` in `src/controller/lifecycle/start-steps.ts`: `makeStartSteps(images: StartImages, agent: AgentCommands): StartStep[]`"
- Problem: M2-S7-T01c made `src/testing/lifecycle-bench.ts` call `makeStartSteps(images)` when no steps are given. The new mandatory `agent` parameter breaks that call and the tests of this card use the bench child to reach `term.open`; Files does not name lifecycle-bench.ts, so the type check and the tests cannot pass.
- Options: (a) add `src/testing/lifecycle-bench.ts` to Files, only to call `makeStartSteps(images, defaultAgent)` and to keep the stand-in images/agent for tests (b) make `agent` optional in makeStartSteps
- Proposal: a, because the Gives signature requires the parameter and the bench must supply the default commands that startController uses without an agent.
- Evidence: M2-S7-T01c step 8 says the bench uses makeStartSteps if no steps are given; `src/testing/lifecycle-bench.ts` is absent from Files; the test LFC-14 needs the child to reach agent `term.open`.
- Status: answered

Answer: a. The card can change `src/testing/lifecycle-bench.ts`, only for the call `makeStartSteps(images, <agent commands of the bench>)`.

## Q-142 setAgentStartMark has no failure messages and the result of a refused started write after term.open is not given

- Task: M2-S7-T11
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T11 steps 3 to 5
- Quote: "`asked` after `started` throws a `Bug`." / "After `success`, store `started` (LFC-15)."
- Problem: setAgentStartMark returns `Outcome<true, string>` but the card gives no failure message for a refused store write or for an absent record, and no Bug message for the backwards mark. It also does not say what openAgentTerminal returns when the write of `started` fails after the supervisor answered success to `term.open`.
- Options: (a) `Bug("The agent-start mark cannot go back to asked after started.")`; an absent record gives `failure("absent", "There is no workspace <id>.")`; store refusal or unknown gives `failure("not_saved", <result.message>)`; a failed write of `started` after term.open success returns that failure and ends the step as failed (b) another exact set
- Proposal: a, because fact 4 of conventions says a state is stored only when the write succeeded, and the agent is already running so a failed start is visible to a person.
- Evidence: step 3 names no messages; step 5 says only "store `started`"; `setAgentStartMark` output has reason string.
- Status: answered

Answer: a. `Bug("The agent-start mark cannot go back to asked after started.")`. An absent record gives `failure("absent", "There is no workspace <id>.")`. A refusal and an `unknown` of the store give `failure("not_saved", <result.message>)`. If the write of `started` fails after a success of `term.open`, `openAgentTerminal` gives that failure and the step fails.

## Q-143 continueStart and continueInterruptedStarts leave messages, abort causes and log fields open

- Task: M2-S7-T12
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T12 steps 2, 4 and 5
- Quote: "`failure(\"not_permitted\", ...)`" / "The abort reason `controller_end` gives `unknown(\"interrupted\", \"controller_end\")`" / "A throw of one is logged and does not stop the others."
- Problem: The card has a placeholder for the not_permitted message and does not say what continueStart does for an absent record or a stored state other than creating and running. It gives the result only for abort reason controller_end, not for another abort reason, and gives no event, code or cause for the log entry of a throw in continueInterruptedStarts.
- Options: (a) `failure("not_permitted", "The workspace is not in a start that can continue.")`; an absent record gives `failure("not_permitted", "There is no workspace <id>.")`; each abort reason gives `unknown("interrupted", <reason>)` and calls no endFailedStart; the catch logs `{ level: "error", event: "start.continue_failed", code: "internal-error", cause: errorText }` (b) another exact set
- Proposal: a, because every non-creating state is refused with one sentence, and an abort other than controller_end is still an interruption that must not record a failed start.
- Evidence: step 2 has `...`; step 4 names only controller_end; diagnostics requires event and code/cause for an error entry.
- Status: answered

Answer: a. `failure("not_permitted", "The workspace is not in a start that can continue.")` for each state that is not a start, and `failure("not_permitted", "There is no workspace <id>.")` for an absent record. Each abort reason gives `unknown("interrupted", <reason>)` and no call of `endFailedStart`. The catch writes `{ level: "error", event: "start.continue_failed", code: "internal-error", cause: <error text> }`.

## Q-144 the decision log entry and the term.state, term.close and operation handling are not given

- Task: M2-S7-T13
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T13 steps 4 to 7
- Quote: "write it into the log entry of the start" / "Read `term.state` each 500 ms up to this limit." / "Then send `term.close` for the ended terminal, and open it again"
- Problem: The card does not give the event, code or cause of the decision log entry, the `requestRead` tries value and handling of failed or unknown `term.state` reads, whether a failed or unknown `term.close` stops the second start, or which operation identifiers the close and second open use. It also leaves an ended terminal with null exit code open.
- Options: (a) log `{ level: "info", event: "workspace.agent_start_decision", message: "The agent-start decision is <decision>." }`; one try per term.state read, failure/unknown or ended-with-null waits for the next 500 ms tick and at the limit gives success; a failed or unknown term.close goes back and ends the step; close and second open each get a new operation identifier (b) another exact set
- Proposal: a, because the decision is recorded once per step, the poll loop is not held by a read problem, and a close that did not happen cannot be followed by a second terminal of the same identifier.
- Evidence: steps 4 to 6 name these calls without result texts; `requestRead` requires tries; `term.close` and `term.open` are catalog change methods with `op`.
- Status: answered

Answer: a. The log entry is `{ level: "info", event: "workspace.agent_start_decision", message: "The agent-start decision is <decision>." }`. One try for each read of `term.state`; a `failure`, an `unknown` and an ended terminal with the exit code null wait for the next 500 ms, and at the limit the result is a success. A `failure` or an `unknown` of `term.close` goes back and ends the step: no second terminal is opened. The close and the second open each get a new operation identifier.

## Q-145 readWorkspaceViews does not say how a missing link, mainReadAt and an old record join into a view

- Task: M2-S7-T14
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T14 step 5
- Quote: "It joins each record of the store, the container list of its host and its link."
- Problem: The card does not say what link state and cause a record without a link (or with a link in state opening, closed or refused) gets, where `mainReadAt` comes from when the container list is known or not known, or what `mainEnd` is for an old record without `lifecycle` (where `lifecycleOf` throws a Bug).
- Options: (a) a missing link or one not in state open gives link `down` with cause null; `mainReadAt` is the `at` time of a known container list and otherwise the host entry's `lastAnswerAt`; `mainEnd` is `record.lifecycle?.mainEnd ?? null` without throwing for an old record (b) another exact mapping
- Proposal: a, because a workspace with a stored running state and no open link must show unreachable, and an old record must not break every view.
- Evidence: step 5 names `left`/join only; `WorkspaceRecord.lifecycle` is optional; `WorkspaceLink.status()` has five states; `WorkspaceView.mainEnd` is `MainEnd | null`.
- Status: answered

Answer: a. A record without a link, or with a link that is not `open`, has the link `down` with the cause null. `mainReadAt` is the time `at` of a known container list, else `lastAnswerAt` of the host entry. `mainEnd` is `record.lifecycle?.mainEnd ?? null`; an old record without `lifecycle` does not throw.

## Q-146 archive and route-check leave results, messages and logging open

- Task: M2-S7-T15
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T15 steps 1 to 6
- Quote: "In the lock, set the archived mark with `updateWorkspace` first." / "It removes only the mark, sends no engine command and starts nothing" / "Then call `repairGate` one time" / "give its result to `updateNetworkFault`"
- Problem: The card does not give the outer results when updateWorkspace or T7/T9 fail, what unarchiveWorkspace does when the record is absent or not archived, what route-check does when `networkInputOf` fails with bad_rule or `lifecycle.images` is absent, or what it does with failure/unknown of repairGate, updateNetworkFault or a failed `updateNetworkFault` write.
- Options: (a) a failed mark write/T7/T9 gives that failure or unknown as the outer result; unarchive on absent gives `failure("absent", "There is no workspace <id>.")`, on a record already without mark gives `success(true)`; route-check skips a workspace with bad_rule or no images and logs it; repairGate failure or unknown still leads to checkRoute, and updateNetworkFault non-success is logged with `{ level: "warn", event: "workspace.route_fault_not_saved", code: "not-saved", cause: result.message }` (b) another exact set
- Proposal: a, because the mark remains the important effect of archive, and a route check must not crash on one bad workspace.
- Evidence: steps 1 to 6 name these calls without their non-success results; `updateWorkspace` returns absent or not_saved; `networkInputOf` has `bad_rule`; `lifecycle.images` is optional; diagnostics requires code/cause at warn.
- Status: answered

Answer: a. A failed write of the mark, and a non-success of T7 or T9, is the result of the archive. `unarchiveWorkspace` gives `failure("absent", "There is no workspace <id>.")` for an absent record and `success(true)` for a record without the mark. The route check omits a workspace with `bad_rule` or without `lifecycle.images` and writes `{ level: "warn", event: "workspace.route_check_skipped", code: "route-check-skipped", cause: <message> }`. After a `failure` or an `unknown` of `repairGate` it still calls `checkRoute`. A non-success of `updateNetworkFault` is logged with `{ level: "warn", event: "workspace.route_fault_not_saved", code: "not-saved", cause: <result.message> }`.

## Q-147 a lost push of one commit is taken for done

- Task: M2-S7-T08
- Date: 2026-12-30
- Kind: fault in a card that is done
- Where: src/controller/git-flow/engine-push.ts (M2-S7-T06), function referencesMatch; docs/build/m2-workspace/sprint-07.md M2-S7-T06 step 5
- Quote: "For each reference `+<left>:<right>` (the `+` can be absent), the names of the mirror that match `<left>` must have the same commit below the name that `<right>` gives."
- Problem: The handover of M2-S7-T08 pushes `+<commit>:refs/remotes/manamurl/<name>`. Its left side is a commit and not a name, so no name of the mirror matches, nothing is compared, and a push that was lost before it ran gives `success`. The files of M2-S7-T06 are not in the line Files of M2-S7-T08.
- Options: (a) M2-S7-T08 corrects `engine-push.ts` and adds tests to `engine-push.test.ts` and `handover.test.ts` (b) a new card
- Proposal: a, because the agent of M2-S7-T08 has the case in its tests.
- Evidence: review of the diff of m2-s7-t08 by the orchestrator: the test `GIT-19: a lost answer is examined` passes only because its second receiver has no repository.
- Status: answered

Answer: a. M2-S7-T08 can change `src/controller/git-flow/engine-push.ts` and `src/controller/git-flow/engine-push.test.ts`. A left side without `*` that is 40 hexadecimal digits is an object name: the other side must have this object name below the right side. A left side without `*` that is no object name and that no name of the mirror equals gives no match. The step 5 of M2-S7-T06 is read with this addition.

## Q-148 the bench has no answer for repo.init

- Task: M2-S7-T07b
- Date: 2026-12-30
- Kind: card fault
- Where: docs/build/m2-workspace/sprint-07.md M2-S7-T07b line Files; src/testing/lifecycle-bench.ts
- Quote: "The default script answers each start request with success" (M2-S7-T01b step 4)
- Problem: The step `checkout` sends `repo.init`. The default script of the bench has no answer for it, so three earlier tests that use the default steps fail with `checkout: not in the script`. The line Files of M2-S7-T07b does not name `src/testing/lifecycle-bench.ts`.
- Options: (a) the card adds an answer for `repo.init` to the default script of the bench (b) the bench replaces the step `checkout` by a step that gives success
- Proposal: a, because the step then runs in the tests, and M2-S7-T01b says that the default script answers each start request.
- Evidence: bun test src/controller/lifecycle/start.test.ts on the branch of the task: `checkout: not in the script`
- Status: answered

Answer: a. M2-S7-T07b can change `src/testing/lifecycle-bench.ts`, only to add an answer for `repo.init` to the default script: a success in the form of `changeAnswerSchema` with `head` and `made: true`. Each later card that adds a request to the start does the same for its request.

## Q-149 stopWorkspace from stopping when continueStopping ends in error

- Task: M2-S8-T01
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01 step 3
- Quote: "From `stopping`, call `continueStopping`: a `failure` or `unknown` goes back unchanged, and a `success` with state `stopped` gives `success({ state: \"stopped\" })`."
- Problem: `continueStopping` returns `Outcome<{ state: "stopped" | "error" }, string>`, while `stopWorkspace` gives `Outcome<{ state: "stopped" }, string>`. When the stored cause is `failed_start`, `continueStopping` can give `success({ state: "error" })`. The card does not say what `stopWorkspace` gives then, and no result of its signature can carry `error`.
- Options: (a) return `failure("not_permitted", "A workspace in the state error cannot be stopped.")` after `continueStopping` stored `error` (b) return `failure("still_running", ...)` or another reason and exact message (c) change the Gives signature of `stopWorkspace` to allow `state: "stopped" | "error"` (not permitted in preparation)
- Proposal: (a), because the stored state after the engine answer is `error` by T10, and the command then refuses a workspace in `error` with the same sentence as step 3.
- Evidence: `continueStopping` in `src/controller/lifecycle/failed-start.ts` returns `{ state: "stopped" | "error" }`; `stopWorkspace` Gives in the card has only `{ state: "stopped" }`.
- Status: answered

Answer: a. After `continueStopping` gives `success({ state: "error" })`, `stopWorkspace` gives `failure("not_permitted", "A workspace in the state error cannot be stopped.")`.

## Q-150 making supervisor.log ready breaks schemas.test.ts, which Files does not name

- Task: M2-S8-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01b line Files and step 1
- Quote: "- Files: change `src/shared/link/catalog.ts`; change `src/supervisor/supervisor.ts`; create `src/supervisor/supervisor-log.ts`; create `src/supervisor/supervisor-log.test.ts`" / "In `catalog.ts`, `supervisor.log` has the parameters `{}` and the answer `{ text: string }` with a text of at most 1048576 bytes."
- Problem: `src/shared/link/catalog.ts` already has `supervisor.log` with `notReady` parameters and answer. Giving it a real `params` makes it a ready method, so `src/shared/link/schemas.test.ts` fails: it expects 21 ready methods and has no `validParams` sample for `supervisor.log`. The card's Files line does not name `src/shared/link/schemas.test.ts`, and fact 1/40 asks for a question unless Q-44 applies (it does not).
- Options: (a) add `src/shared/link/schemas.test.ts` to Files to add a `supervisor.log: {}` sample and change the expected count from 21 to 22, keeping the test name and other assertions (b) leave `supervisor.log` not ready and carry the read in another way (c) another owner decision
- Proposal: (a), because a ready catalog method must have a schema sample, and the schema test already names the ready-method count.
- Evidence: `src/shared/link/catalog.ts` line 139 has `"supervisor.log": makeEntry("controller", 5, "read")` with default `notReady`; `src/shared/link/schemas.test.ts` lines 74-82 filter `entry.params !== notReady`, expect 21, and require `validParams[method]`.
- Status: answered

Answer: a. M2-S8-T01b can change `src/shared/link/schemas.test.ts`, only to add the sample `"supervisor.log": {}` to `validParams` and to change the expected count of ready methods from 21 to 22. No test name and no other assertion changes.

## Q-151 the start, link and failure log entries have no exact event or message

- Task: M2-S8-T01b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01b step 3
- Quote: "Write one entry with the level `info` for the start of the supervisor, and for each new link with its instance. Write one entry with the level `warn` for each handler that gives a failure, with the name of the request and the reason, never with its parameters."
- Problem: `LogInput` requires `event` and `message`, and at level `warn` diagnostics table 1 requires `code` and `cause`. The card gives none of these exact texts or fields, nor how the request name is carried, and none of the named specification sections decides them.
- Options: (a) start `{ level: "info", event: "supervisor.start", message: "The supervisor started." }`; link `{ level: "info", event: "supervisor.link", message: "The supervisor has a new link." , cause: <instance> }`; failed handler `{ level: "warn", event: "supervisor.request_failed", message: "The request <method> failed.", code: "request-failed", cause: <reason> }` (b) another exact set
- Proposal: (a), because each entry has the fields of `LogInput` and diagnostics table 1, the request name and reason are present, and the parameters are absent.
- Evidence: `src/shared/log/log-entry.ts` requires `event` and `message`, and `LogInput` has optional `code` and `cause`; diagnostics section 4.2 table 1 requires code and cause at level warn; DGN-46 to DGN-48 give no event names or sentences.
- Status: answered

Answer: a, by an assumption of the orchestrator (the specification gives no event names). Start: `{ level: "info", event: "supervisor.start", message: "The supervisor started." }`. New link: `{ level: "info", event: "supervisor.link", message: "The supervisor has a new link.", cause: <instance> }`. Failed handler: `{ level: "warn", event: "supervisor.request_failed", message: "The request <method> failed.", code: "request-failed", cause: <reason> }`.

## Q-152 the Done when grep still finds links.close in start-steps.ts and workspace-links.test.ts

- Task: M2-S8-T01c
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01c line Files and Done when
- Quote: "- [ ] `grep -rn 'links.close' src/controller/lifecycle` shows only `close-link.ts` and `marks.ts` or fewer."
- Problem: The card changes only `stop.ts` and `failed-start.ts`; `src/controller/lifecycle/start-steps.ts` line 181 still calls `context.deps.links.close(context.workspaceId)` and `src/controller/lifecycle/workspace-links.test.ts` line 181 calls `links.close(workspaceId)` as the test of `WorkspaceLinks`. Neither file is in Files, so the Done when condition cannot be true after this card as written.
- Options: (a) add `src/controller/lifecycle/start-steps.ts` to Files and call `closeLink` there too (the test of WorkspaceLinks keeps its direct call, so change the grep to exclude `workspace-links.test.ts` or say except tests) (b) leave `start-steps.ts` as it is and change the Done when to allow `start-steps.ts` and `workspace-links.test.ts` (c) another owner decision
- Proposal: (b), because the call in `start-steps.ts` happens before replacing containers during a start, not before a stop of a running workspace, and the unit test of `WorkspaceLinks` must call `links.close` directly.
- Evidence: `src/controller/lifecycle/start-steps.ts:181: context.deps.links.close(context.workspaceId);` and `src/controller/lifecycle/workspace-links.test.ts:181: links.close(workspaceId);`.
- Status: answered

Answer: b. `start-steps.ts` keeps its call of `links.close` (it comes before the containers of a start are replaced, not before a stop), and `workspace-links.test.ts` keeps its direct call. The line of Done when is read as: `grep -rn 'links.close' src/controller/lifecycle` shows only `close-link.ts`, `marks.ts`, `start-steps.ts` and `workspace-links.test.ts`, or fewer.

## Q-153 PRJ-14 reads HostConfig.Memory from a real engine report

- Task: M2-S8-T02b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T02b test `PRJ-14: a restart keeps the values of the workspace`
- Quote: "After `restartWorkspace`, `HostConfig.Memory` is 1073741824."
- Problem: The test runs on a real engine (Podman or Docker) and relies on the container inspect report having `HostConfig.Memory` in bytes. No file below `src/` reads `HostConfig.Memory` or tells that both test engines fill it, and fact 13 says to ask when a card relies on such a field.
- Options: (a) keep `HostConfig.Memory` and note that Podman and Docker report it for `container inspect` (b) read the limit from the cgroup file of the container instead (c) another check of the limit
- Proposal: (a), because both engines report `HostConfig.Memory` as the integer byte limit set by `--memory <MiB>m`, and the engine create arguments in `src/controller/containers/container-spec.ts` use `--memory 1024m`.
- Evidence: `src/controller/containers/container-spec.ts` line 112 passes `--memory <memoryMiB>m`; no source file reads `HostConfig.Memory`; `src/testing/engine-reports.ts` has a `HostConfig` object without `Memory`.
- Status: answered

Answer: a. Podman and Docker both report `HostConfig.Memory` of `container inspect` as the limit in bytes that `--memory <n>m` set. The assertion stays. The orchestrator runs the test on the test machine before it accepts the card (fact 26).

## Q-154 the old setup and agent steps keep waiting and using the link after an abort

- Task: M2-S8-T03
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T03 line Files and steps 1 to 4
- Quote: "After the abort, each new `read`, `change`, `run`, `inspect` or `readHostFile` gives `unknown(\"interrupted\", reason)` and is not sent." / "waits for `settled()`, leave the lock"
- Problem: Fact 46 says a stop during a start must say how the old running step is ended before the first engine command of the stop. `abortableEngine` wraps only `HostEngine`, and `settled()` tracks only its commands. `runSetupCommand` in `setup-command.ts` loops `requestRead(link, "term.state")` and waits 1 second up to 15 minutes without reading `context.signal`, and `runAgentStep` in `agent-start.ts` loops `term.state` up to 10 seconds and opens/closes terminals without reading `context.signal`. `runStepWithSignal` resolves on abort but does not wait for the step promise, so after the abort those steps continue sending link requests and can store `setup` marks after the stop or removal. `Files` names neither `setup-command.ts` nor `agent-start.ts`.
- Options: (a) add `src/controller/lifecycle/setup-command.ts` and `src/controller/lifecycle/agent-start.ts` to Files so each wait and each link request reads `context.signal` and ends the step when it is aborted (b) make the abort wait for the step promise to end (but setup can wait 15 minutes) (c) another owner decision
- Proposal: (a), because both steps already receive `StartContext` with `signal`, and this is the first example in fact 46; it lets `runSteps` keep its bounded `settled()` wait.
- Evidence: `src/controller/lifecycle/setup-command.ts` lines 155-204 loop without `context.signal`; `src/controller/lifecycle/agent-start.ts` `waitForAgentEnd` loops without `context.signal`; `runStepWithSignal` in `src/controller/lifecycle/start.ts` resolves on abort without awaiting the step; `abortableEngine` only wraps `HostEngine`.
- Status: answered

Answer: a. M2-S8-T03 can change `src/controller/lifecycle/setup-command.ts` and `src/controller/lifecycle/agent-start.ts`: each wait and each link request of the two steps reads `context.signal` first and ends the step with `unknown("interrupted", reason)` when it is aborted (the reason as step 1 of the card obtains it). No mark and no record is written after the abort. Their test files can change only if a signature there changes, without a changed assertion.

## Q-155 step 4 clears mainEnd on T4 and T9, but transitions.ts is not in Files

- Task: M2-S8-T04
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T04 line Files and step 4
- Quote: "Let T4 and T9 remove `mainEnd` from `lifecycle`. Thus a `stopped` workspace has `mainEnd` only if its container ended by itself."
- Problem: `changeState` in `src/controller/lifecycle/transitions.ts` merges `more.lifecycle` into the old lifecycle and does not remove `mainEnd` for T4 or T9. T04's Files line names neither `transitions.ts` nor a caller that can pass `mainEnd: undefined` because `Partial<LifecycleData>` treats `undefined` as absent in the merge. No other card before T04 changes this.
- Options: (a) add `src/controller/lifecycle/transitions.ts` to T04 Files so T4 and T9 delete `mainEnd` from the stored lifecycle (b) do it in a later card and remove step 4 from T04 (c) another owner decision
- Proposal: (a), because T8 stores `mainEnd` in T04 and step 4 says when it goes away, and no existing function clears an optional lifecycle field.
- Evidence: `src/controller/lifecycle/transitions.ts` lines 116-121 merge `{ ...lifecycleOf(existingLifecycle), ...more.lifecycle }`; `mainEnd` is optional in `LifecycleData`; `transitions.ts` is absent from T04 Files.
- Status: answered

Answer: a. M2-S8-T04 can change `src/controller/lifecycle/transitions.ts`: T4 and T9 store the lifecycle without the field `mainEnd`. It can add one test for this to `src/controller/lifecycle/reconcile.test.ts`; no existing test of `transitions.test.ts` changes.

## Q-156 SeenWorkspace.end has no values for an absent or stopped main container from the list

- Task: M2-S8-T04
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T04 step 1, step 2 and Gives SeenWorkspace
- Quote: "`type SeenWorkspace = { main: \"running\" | \"stopped\" | \"absent\"; end: MainEnd; othersRun: boolean; hello: HelloAnswer | null }`" / "an absent one has `exitCode: null`."
- Problem: `MainEnd` requires `exitCode`, `outOfMemory` and `endedAt`, and `SeenWorkspace.end` is always a `MainEnd`. The card gives only `exitCode: null` for an absent main container, and step 2 makes `SeenWorkspace` from the `ContainerData` list, whose `ContainerData` has no `end` field (only `raw`, `state`, `running`). It does not say how to obtain `outOfMemory` and `endedAt` for an absent main, or how to read a stopped main's `end` from `raw.State`, or what to do when those fields are absent or malformed. `readMain` has this parsing for a single inspect (Q-130), but step 2 works from the list.
- Options: (a) absent has `{ exitCode: null, outOfMemory: false, endedAt: 0 }`, and a stopped main reads `raw.State.ExitCode`, `raw.State.OOMKilled` and `raw.State.FinishedAt` with the same rules as `readMain` (Q-130); a malformed `raw.State` gives the same end as absent or makes the workspace not compared (b) call `readMain` for each workspace in step 2 instead of reading `raw` (c) another mapping
- Proposal: (a), because it keeps step 2 free of extra engine commands and matches the `MainEnd` values `readMain` gives for a missing container.
- Evidence: `src/shared/records/lifecycle-data.ts` `MainEnd` has three required fields; `ContainerData` in `src/controller/engine-results/container-list.ts` has `raw`, `state` and `running` but no `end`; `readMain` in `src/controller/lifecycle/read-before-start.ts` returns `{ state: "absent" }` without an `end` and parses `State.ExitCode`, `OOMKilled`, `FinishedAt` (Q-130).
- Status: answered

Answer: a. An absent main container has the end `{ exitCode: null, outOfMemory: false, endedAt: 0 }`. A stopped one reads `raw.State.ExitCode`, `raw.State.OOMKilled` and `raw.State.FinishedAt` with the rules of Q-130 (an absent `ExitCode` is `null`; `endedAt` is `Date.parse(FinishedAt)`, 0 for an absent text and for a time before 1970). A `raw.State` that Q-130 calls not correct makes this workspace not compared in this host check: no action for it. The second read inside the lock is `readMain` as step 4 says.

## Q-157 connectLifecycle does not say what stop() does or how onEnd reconciles one workspace from readMain

- Task: M2-S8-T04
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T04 steps 5 and 6 and Gives connectLifecycle
- Quote: "`connectLifecycle(deps: LifecycleDeps): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }`" / "With `links.onEnd`, read the main container with `readMain` at once and reconcile this one workspace, without a wait for the next host check (LFC-29)."
- Problem: The card gives `stop()` in the returned type but no behavior for it. It also says `onEnd` reads the main container with `readMain` and reconciles one workspace, while `reconcileHost` takes a `ContainerData[]` list, and `readMain` gives only `{ state, end? }`. It does not say how the single workspace is passed to `planReconciliation`/`reconcileHost`, what happens when `hostOf` or `readMain` gives failure or unknown, or whether link end actions are included in `settled()` and stopped by `stop()`.
- Options: (a) `stop()` removes the `links.onEnd` listener and marks the object stopped; `settled()` waits for the promises started by `reconcile` and by `onEnd`; the `onEnd` action gets the engine with `deps.hostOf(record.hostId)` and on success uses `readMain` result to build a `SeenWorkspace` for that workspace and runs the same locked action as `reconcileHost`; a failure or unknown of `hostOf` or `readMain` does nothing (b) another exact behavior
- Proposal: (a), because it uses LFC-29's read of the main container and keeps `reconcileHost`'s one action path, and a stopped event source must not start new work.
- Evidence: `WorkspaceLinks.onEnd` exists in `src/controller/lifecycle/workspace-links.ts`; `reconcileHost` signature in the card takes `containers: readonly ContainerData[]`; `readMain` returns `Outcome<{ state: "running" | "stopped" | "absent"; end?: MainEnd }>`; the card says nothing for `stop()`.
- Status: answered

Answer: a. `stop()` removes the listener of `links.onEnd` and marks the object stopped: a later `reconcile` and a later link end start nothing. `settled()` waits for the work that `reconcile` and `onEnd` started. The action of `onEnd` gets the host with `deps.hostOf(record.hostId)`, reads `readMain`, makes a `SeenWorkspace` from its result (`othersRun: false`, `hello: null`; an absent main container has the end of the answer before this one) and does the same locked action as `reconcileHost`. A `failure` or an `unknown` of `hostOf` or `readMain`, and an absent record, do nothing.

## Q-158 stop_archived has no action for other states and no priority against continue_stopping

- Task: M2-S8-T05
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T05 steps 1, 2 and 4
- Quote: "The state `stopping` gives `continue_stopping`, with and without a container that runs." / "The archived mark with a container that runs gives `stop_archived`; this rule comes before all rules for a container that runs (LFC-33). For state `running`, do T7 ... For state `stopped`, call `stopContainers` without a transition."
- Problem: A record can be `stopping` with the archived mark and a container that runs, or `error`/`creating`/`removing` with the archived mark and a running container. Step 1 says `stopping` always gives `continue_stopping` with or without a container, step 4 says `stop_archived` applies to a running container in `running`/`stopped` and comes before all rules for a container that runs. The card does not say which rule wins for `stopping` + archived + container runs, nor what action `stop_archived` does in `error`, `creating` or `removing`.
- Options: (a) `stop_archived` applies only in states `running` and `stopped` (the two states whose action is given) and comes before the LFC-47 to LFC-49 rules of T06; a `stopping` record always gives `continue_stopping`, an `error` record gives `stop_after_error`, and `creating`/`removing` keep their own rules (b) `stop_archived` applies in `error` too with T13, `stopContainers`, T10/T9 (c) another priority and action table
- Proposal: (a), because LFC-33 says only that it has priority over LFC-47 to LFC-49, and the card gives actions only for `running` and `stopped`.
- Evidence: LFC-33 text in `docs/specs/workspaces/lifecycle.md` says "LFC-33 has priority over LFC-47 to LFC-49"; T05 steps 1 and 4 as quoted; table 3 T7 is from `running` only and T9 from `stopping` to `stopped`.
- Status: answered

Answer: a. `stop_archived` is only for the states `running` and `stopped`, and it comes before the rules of LFC-47 to LFC-49. A record in `stopping` always gives `continue_stopping`, one in `error` gives `stop_after_error`, and `creating` and `removing` keep their own rules, with and without the archived mark.

## Q-159 onHostOnline has no exact warn log fields or lock sequence name

- Task: M2-S8-T06b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T06b step 3
- Quote: "For each record of `store.list(gateReplacement)` whose workspace is on this host, call `resumeReplacement` in the lock of the workspace, all at the same time. Log a throw and a result other than `success` with the level `warn`."
- Problem: `LogInput` requires `event` and `message`, and diagnostics table 1 requires `code` and `cause` at level `warn`; the card gives none of these exact texts. The lock has a sequence name in every other card (`start`, `stop`, `archive`, `reconcile`, `route`), but this step says only "in the lock". It also does not say whether a workspace record that is absent or has another `hostId` is skipped, nor what happens when `hostOf` gives failure or unknown.
- Options: (a) lock sequence `"host_online"`; skip a record whose workspace record is absent or has another hostId; if `hostOf` gives failure or unknown, return and send no engine command; on throw log `{ level: "warn", event: "host.gate_replacement_failed", message: "The gate replacement of a workspace could not continue.", workspace: <workspaceId>, code: "gate-replacement-failed", cause: <error text> }`, and on a non-success result log the same with `cause: <result.message>` (b) another exact set
- Proposal: (a), because each entry then has all required fields, carries the workspace and cause, and a host that does not answer sends nothing.
- Evidence: `src/shared/log/log-entry.ts` requires `event` and `message`; diagnostics table 1 requires `code` and `cause` at warn; `WorkspaceLocks.run` takes a `sequence: string`; `src/controller/hosts/offline-notice.ts` uses the same `host.` event style.
- Status: answered

Answer: a, by an assumption of the orchestrator for the texts. The sequence name of the lock is `host_online`. A record of `gateReplacement` whose workspace record is absent or has another `hostId` is omitted. If `hostOf` gives a `failure` or an `unknown`, return and send no engine command. A throw and a result other than `success` write `{ level: "warn", event: "host.gate_replacement_failed", message: "The gate replacement of a workspace could not continue.", workspace: <workspaceId>, code: "gate-replacement-failed", cause: <text of the error, or result.message> }`.

## Q-160 the gate replacement problem has no exact what and request fields

- Task: M2-S8-T06b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T06b step 4
- Quote: "a `notify` that raises the problem `gate-replacement:<workspaceId>` with `makeError`, the code `internal-error`, the cause of the notice and the next step `Start the workspace again.`"
- Problem: `makeError` requires `outcome`, `what` and `request` besides the fields the card names. The card gives no exact `what` sentence, no `request` source, and does not say whether the notice cause is always known (it is a string in `GateNotice`) or what `outcome` is.
- Options: (a) `outcome: "failure"`, `what: \`The gate replacement of workspace ${notice.workspaceId} could not finish.\``, `cause: { known: true, text: notice.cause }`, `next: "Start the workspace again."`, `request: newRequestId(deps.ids)` (b) another exact set
- Proposal: (a), because `internal-error` with a sentence naming the workspace fits the other error bodies and `newRequestId(deps.ids)` is how other controller problems get a request identifier.
- Evidence: `ErrorBody` in `src/shared/errors/error-message.ts` requires `code`, `outcome`, `what`, `cause`, `next`, `request`; `GateNotice` in `src/controller/network-access/gate-replacement.ts` has `workspaceId`, `cause`, `rulesInEffect`; `LifecycleDeps` has `ids`.
- Status: answered

Answer: a, by an assumption of the orchestrator for the sentence. `makeError` gets `code: "internal-error"`, `outcome: "failure"`, ``what: `The gate replacement of workspace ${notice.workspaceId} could not finish.` ``, `cause: { known: true, text: notice.cause }`, `next: "Start the workspace again."`, `request: newRequestId(deps.ids)`.

## Q-161 readLabelData has no exact failure messages, check message format or optional field rule

- Task: M2-S8-T07
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T07 steps 4 and 5
- Quote: "gives `failure(\"not_readable\", <cause>)`" / "A bad optional field is dropped too." / "The message has the name of the check and at most 80 characters of the value, without control characters."
- Problem: Fact 9 asks for exact message text, but the card gives a placeholder `<cause>` for each not-readable case and no exact format for the messages of the nine faults. It also does not say what "a bad optional field" means for `role`, `supervisorInstance` and `values`: whether each top-level optional field is dropped, whether one bad member of `values` drops all of `values` or only that member, or whether `supervisorInstance` has a maximum length or form.
- Options: (a) `not_readable` messages are `The label manamurl.config is absent.`, `The label manamurl.config is longer than 65536 characters.`, `The label manamurl.config is not valid JSON.` and `The label manamurl.config has no <field>.`; each fault message is `<LabelFault>: <cleaned value cut at 80 characters>`; each top-level optional field is parsed with its schema and omitted when wrong, and `values` is omitted when its object is wrong (a bad member omits `values`) (b) another exact set and optional-field rule
- Proposal: (a), because every message names the label or the check and contains the value without control characters, and dropping a whole bad optional field keeps `DiscoveryData` type-safe.
- Evidence: `LabelFault` in the card has nine values; `ProjectLabelValues` has seven fields; components section 4 lists only the eight required data checks and no message text; `readLabelData` takes `labels: Readonly<Record<string, string>>` and `harnesses`.
- Status: answered

Answer: a, by an assumption of the orchestrator for the texts. The `not_readable` messages are `The label manamurl.config is absent.`, `The label manamurl.config is longer than 65536 characters.`, `The label manamurl.config is not valid JSON.` and `The label manamurl.config has no <field>.` (the first required field that is absent or has the wrong type). The message of each other fault is `<LabelFault>: <value>`, the value without control characters and cut at 80 characters. Each optional field (`role`, `supervisorInstance`, `values`) is read with its schema and omitted when it is wrong; one wrong member of `values` omits all of `values`. `supervisorInstance` is a text of 1 to 128 characters. For Q-167, `label-data.ts` also exports the check of the name: `isWorkspaceName(name: string): boolean`, the same function that the check `workspace_name` uses.

## Q-162 discoveryDataOf has no value for a missing mainBranch and no rule for an invalid stored setting

- Task: M2-S8-T07
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T07 step 2
- Quote: "A setting without a stored value has its `defaultValue` of `PROJECT_SETTINGS`; `publication` is the value of the project setting `publish` (default `ask`)."
- Problem: `ProjectLabelValues.mainBranch` is required `string`, but the `PROJECT_SETTINGS` entry for `mainBranch` has `defaultValue: undefined`; a project record with no `mainBranch` has no string to put into the label. The card also does not say whether a stored setting of the wrong type is copied into the label or replaced by the default, nor what `keys` `ProjectLabelValues` takes from a project whose stored `publish`, `networkMode`, `allow`, `ports`, `pids` or `nested` has an invalid value.
- Options: (a) use the stored value only when it has the type of its `ProjectLabelValues` field (for `publication`, the setting key is `publish`), else use the setting's `defaultValue`; for `mainBranch` with no stored string use `""` so `readLabelData` later refuses the branch; for other fields use `PROJECT_SETTINGS` defaults (`publication` `ask`, `networkMode` `public`, `allow` `[]`, `ports` `[]`, `pids` `4096`, `nested` `false`) (b) throw a `Bug` when a required default or stored value has the wrong type (c) another exact mapping
- Proposal: (a), because `discoveryDataOf` always returns `DiscoveryData` and a label with a bad value is refused by the discovery checks instead of crashing the start.
- Evidence: `src/shared/project-settings.ts` `mainBranch` has `defaultValue: undefined`; `publish` default `"ask"`, `networkMode` `"public"`, `allow` `[]`, `ports` `[]`, `pids` `4096`, `nested` `false`; card Gives says `discoveryDataOf` returns `DiscoveryData` (not an Outcome).
- Status: answered

Answer: a. A stored value is used only when it has the type of its field of `ProjectLabelValues` (the setting `publish` for `publication`); else the `defaultValue` of `PROJECT_SETTINGS` is used: `publication` `ask`, `networkMode` `public`, `allow` `[]`, `ports` `[]`, `pids` 4096, `nested` `false`. `mainBranch` without a stored text is `""`. `discoveryDataOf` throws nothing.

## Q-163 the adoption warning log entry has no fields and no place for the once-per-container marker

- Task: M2-S8-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T08 steps 2 and 7
- Quote: "A fault makes no record. Log it with the level `warn` one time for each container identifier." / "If the role is `orchestrator` and the project has a workspace with this role, use `independent` and log it (CMP-34)."
- Problem: `LogInput` requires `event` and `message`, and diagnostics table 1 requires `code` and `cause` at level `warn`; the card gives none of these exact fields for either warning. It also does not say where the once-per-container memory lives, because `adoptWorkspaces` is a plain function and the test `CMP-32` calls `reconcile` three times and expects one line; a module-level set would live for the whole test process and a set in one call would log three times.
- Options: (a) add an in-memory set keyed by container identifier inside the `connectLifecycle` instance and pass it to `adoptWorkspaces` (or keep the set in `adoption.ts` and clear it on `stop()`), with fault entry `{ level: "warn", event: "workspace.adoption_refused", message: "The labels of a workspace container are not usable.", code: "adoption-refused", cause: <fault>: <clean value> }`, and orchestrator entry `{ level: "info", event: "workspace.adoption_role", message: "The workspace adopts the role independent.", workspace: <workspaceId> }` (b) another exact fields and place
- Proposal: (a), because the once-per-container state belongs to one controller lifecycle, and the exact fields satisfy `LogInput` and the diagnostic table.
- Evidence: `LogInput` in `src/shared/log/log-entry.ts`; diagnostics table 1; `connectLifecycle` in `src/controller/lifecycle/host-events.ts` is the lifetime of one controller's reconciliation; T08 test `CMP-32` expects one line after three `reconcile` calls.
- Status: answered

Answer: a, with the place decided: `adoption.ts` keeps the container identifiers that it logged in a module-level `WeakMap<LifecycleDeps, Set<string>>` with `deps` as the key, so the memory lives as long as one controller and the signature of `adoptWorkspaces` stays. Fault: `{ level: "warn", event: "workspace.adoption_refused", message: "The labels of a workspace container are not usable.", code: "adoption-refused", cause: <the message of the failure of readLabelData> }`. Role: `{ level: "info", event: "workspace.adoption_role", message: "The workspace adopts the role independent.", workspace: <workspaceId> }`. The texts are an assumption of the orchestrator.

## Q-164 limitedProject has no exact mainBranch and pids values

- Task: M2-S8-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T08 step 3
- Quote: "`settings` has `mainBranch`, `host`, `publish` (`ask`, or `deny` for `deny`), `ports` `[]`, `nested` `false` and `pids` (at most 4096). Each value has a line in one table with `// LFC-36`."
- Problem: The card does not say where `mainBranch` comes from (label `values.mainBranch`, the workspace `branch`, or the `PROJECT_SETTINGS` default, which is `undefined`), nor how `pids` becomes "at most 4096" when the label gives a value below 256 or above 4096. `data.values` is optional, so both cases occur when a label has no `values`.
- Options: (a) `mainBranch` is `data.values?.mainBranch ?? data.branch`; `pids` is `Math.min(4096, Math.max(256, data.values?.pids ?? 4096))`; `host` is `hostId`; `publish` is `data.values?.publication === "deny" ? "deny" : "ask"`; `ports` `[]`; `nested` `false` (b) another exact mapping
- Proposal: (a), because the workspace branch is a valid branch when the label has no project value, and clamping `pids` keeps a permitted project value at or below the default 4096.
- Evidence: `ProjectLabelValues` has optional `values` with `mainBranch`, `pids`; `PROJECT_SETTINGS` `mainBranch` default is `undefined`, `pids` default 4096 and permitted minimum 256; LFC-36 requires no value that permits more than the default.
- Status: answered

Answer: a. `mainBranch` is `data.values?.mainBranch ?? data.branch` (an empty text counts as absent). `pids` is `Math.min(4096, Math.max(256, data.values?.pids ?? 4096))`. `host` is `hostId`. `publish` is `"deny"` only when `data.values?.publication === "deny"`, else `"ask"`. `ports` is `[]` and `nested` is `false`.

## Q-165 the adopted record has no startSettings, role default or source for the helper image name

- Task: M2-S8-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T08 steps 5 and 6
- Quote: "Make the workspace record: ..." / "`startSettings.nested` is `true` if the host shows its engine container. The two names of `lifecycle.images` are `Config.Image` of `raw` of the container."
- Problem: `WorkspaceRecord` requires `role` and `startSettings`; the card does not say what `role` is when the label has no `role`, nor what `startSettings` contains for an adopted workspace. `lifecycle.images` has two names, `workspace` and `helper`, but a workspace group can have a main container (workspace image) and a gate container (helper image), or no gate in an open network, or an engine container; the card says only "the container" and does not say which container gives each name or what `helper` is without a gate.
- Options: (a) `role` is `data.role ?? "independent"`; `startSettings` is `valuesForWorkspace`-like values from the limited project and defaults in `data.values` (host `hostId`, harness `data.harness`, network mode limited to `public`/`allowlist`, allow list only for `allowlist`, nested from the engine container, pids at most 4096); `workspace` is the main container's `Config.Image`, `helper` is the gate container's `Config.Image` when a gate container exists, else the main container's `Config.Image` (b) another exact record shape and image source
- Proposal: (a), because the record must satisfy `workspaceSchema`, an adopted workspace cannot take permissions above defaults, and the gate container is the container that runs the helper image.
- Evidence: `workspaceSchema` requires `role` and `startSettings`; `LifecycleData.images` has `{ workspace: string; helper: string }`; `src/controller/containers/workspace-objects.ts` uses `images.workspace` for the main container and `images.helper` for the gate.
- Status: answered

Answer: a. `role` is `data.role ?? "independent"` (then step 7 of the card). `startSettings` has the values of the limited project of step 3 with the defaults of `PROJECT_SETTINGS` for each other field: host `hostId`, harness `data.harness`, network mode `allowlist` only when the label says `allowlist` and else `public`, the allow list only for `allowlist`, `nested` as step 6 says, `pids` at most 4096. `lifecycle.images.workspace` is `Config.Image` of the main container; `lifecycle.images.helper` is `Config.Image` of the gate container, and that of the main container when the group has no gate container.

## Q-166 stop.ts and marks.ts must refuse an adopted workspace, but Files does not name them

- Task: M2-S8-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T09 line Files and step 3
- Quote: "- Files: create `src/controller/lifecycle/after-takeover.ts`; create `src/controller/lifecycle/after-takeover.test.ts`; change `src/controller/lifecycle/transitions.ts`; change `src/controller/lifecycle/transitions.test.ts`; change `src/controller/lifecycle/reconcile.ts`; change `src/controller/lifecycle/start.ts`" / "A start, a stop, a restart and an archive of an adopted workspace give this failure before each engine command that changes an object. Read `adopted` in the lock before the first command; the archive reads it before it sets the mark."
- Problem: `stopWorkspace` from `stopped` returns `success({ state: "stopped" })` without calling `changeState`, so an adopted stopped workspace would not give `failure("adopted", ...)` without a change in `stop.ts`. `archiveWorkspace` sets the archived mark with `updateWorkspace` before its T7 call, so it sets the mark before `changeState` can refuse an adopted workspace; `marks.ts` is not in Files. `restartWorkspace` from stopped/error calls `startWorkspace` (changed in T09) and from running calls T6 before any changing command, so it can be covered through T06/T11/T17 checks.
- Options: (a) add `src/controller/lifecycle/stop.ts` and `src/controller/lifecycle/marks.ts` to Files, so stop checks `adopted` in the lock at the start and archive checks `adopted` in the lock before `updateWorkspace` and gives the same `failure("adopted", ...)` (b) another card changes them (c) another owner decision
- Proposal: (a), because step 3 names both behaviors and both files hold the first write or early return that bypasses `changeState`.
- Evidence: `src/controller/lifecycle/stop.ts` T01 step 3 returns `success` from `stopped` without `changeState`; `src/controller/lifecycle/marks.ts` calls `updateWorkspace` with `archived: true` before T7; neither path is in T09 Files.
- Status: answered

Answer: a. M2-S8-T09 can change `src/controller/lifecycle/stop.ts` and `src/controller/lifecycle/marks.ts`: `stopWorkspace` reads `adopted` in the lock before its first return or command, and `archiveWorkspace` reads it in the lock before `updateWorkspace`. Both give the same `failure("adopted", ...)` as `changeState`. An old record without `lifecycle` is not adopted.

## Q-167 firstContact leaves its store result kinds, messages and name check open

- Task: M2-S8-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T09 steps 4, 5 and 6
- Quote: "export `firstContact`. The takeover of M2-S9 calls it in the lock, after it changed the owner. It sets `adopted: false`. With the terminal `agent` in the state `running`, it stores the instance of `hello` and the mark `started`." / "If `name` obeys the form of `readLabelData` and no other workspace has it, store it (CMP-35). Else keep the name."
- Problem: `firstContact` returns `Outcome<{ agent: "running" | "none" }, string>`, but the card gives no result and no exact failure message for an absent workspace, a failed or unknown store write, a failed or unknown `setAgentStartMark`, or a name update that fails, and it does not say whether the write of `adopted: false` and the mark/instance/name happen in one store transaction. It also does not say which workspace-name check from `readLabelData` to call (that check is not exported in T07's Gives).
- Options: (a) absent gives `failure("absent", "There is no workspace <id>.")`; do the record update in one `updateWorkspace` transaction (`lifecycle.adopted: false`, stored `supervisorInstance: hello.instance` and `agentStartMark: "started"` only when an agent terminal runs, and a valid unused `name`); a store `failure` gives `failure("not_saved", <message>)`, an `unknown` gives `unknown(result.cause, result.message, result.externalText)`; validate the name with the same workspace-name check as `readLabelData` (export or share a helper in `after-takeover.ts` / `label-data.ts`) and return `{ agent: "running" }` or `{ agent: "none" }` on success (b) another exact set
- Proposal: (a), because one transaction prevents a half-updated adopted record and uses the existing `updateWorkspace` result kinds; sharing the name check keeps CMP-35 and CMP-32 identical.
- Evidence: `updateWorkspace` returns `Outcome<true, "absent" | "not_saved">`; `setAgentStartMark` returns `Outcome<true, string>`; T07 `LabelFault` includes `workspace_name` but Gives does not export the check function.
- Status: answered

Answer: a. An absent record gives `failure("absent", "There is no workspace <id>.")`. One `updateWorkspace` writes all of it: `lifecycle.adopted: false`; the instance of `hello` and the mark `started` only when the terminal `agent` runs; the name only when `isWorkspaceName(name)` of `src/controller/data-model/label-data.ts` (Q-161) is true and no other workspace has it. A `failure` of the store gives `failure("not_saved", <its message>)`; an `unknown` goes back with its cause, message and external text. The success is `{ agent: "running" }` or `{ agent: "none" }`.

## Q-168 the new kind main_runs is missing from the Gives of ReconcileAction and its result handling is not given

- Task: M2-S8-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T09 Gives and step 2
- Quote: "In `planReconciliation`, ... the new kind `main_runs` for T17 from `stopped`." / "In `reconcileHost`, `main_runs` does T17, and no adopted workspace gets a link."
- Problem: `ReconcileAction` is given by M2-S8-T06 as a closed union without `main_runs`, and T09's Gives line has no `ReconcileAction` entry (Gives is not allowed to change in preparation). The card also does not say what `reconcileHost` does when T17 for `main_runs` gives `failure` or `unknown`, and step 2 says `main_ended` for T8 while step 3/Done when says T09 only follows its container; it does not say whether the adopted rule comes before `stop_archived` and `snapshotRun` of T05/T06.
- Options: (a) add `main_runs` to `ReconcileAction` in `reconcile.ts` (and to a Gives entry of T09) and make the adopted rule come before all other rules including `stop_archived` and `snapshotRun`; reconcileHost ignores a failure or unknown result of T17 because it returns void (b) another owner decision
- Proposal: (a), because LFC-53 and `STO-41` restrict an adopted workspace to T8/T17/T18, and a void `reconcileHost` lets the next host check try again.
- Evidence: T06 Gives `ReconcileAction = { kind: "none" | "continue_stopping" | "stop_after_error" | "stop_archived" | "continue_removal" | "connect" | "continue_agent" | "stop_again" | "new_instance" } | { kind: "main_ended"; end: MainEnd }`; T09 Gives has only `firstContact` and `changeState`; T05/T06 give `stop_archived` priority over container-running rules.
- Status: answered

Answer: a. M2-S8-T09 adds the kind `main_runs` to `ReconcileAction` in `reconcile.ts`. The rule for an adopted workspace comes before each other rule, also before `stop_archived` and the snapshot rules. `reconcileHost` ignores a `failure` and an `unknown` of T17: the next host check tries again.

## Q-169 isControlled has no cause or message for its unknown result

- Task: M2-S8-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T10 step 1
- Quote: "In `control.ts`, export `isControlled`. For now it gives `success(!adopted)`, and `unknown` for an absent record."
- Problem: `Outcome<boolean>` requires a cause, a message and optionally an external text for an `unknown`; the card gives none. It also does not say whether an adopted check is `record.lifecycle?.adopted === true` for an old record without `lifecycle`.
- Options: (a) an absent record gives `unknown("bad_answer", "There is no workspace <id>.")` (or another cause) and an absent `lifecycle` counts as not adopted (`adopted !== true`), so `success(true)` (b) another cause and message
- Proposal: (a), because step 3 says a failure or unknown means no link, and an old record without `lifecycle` is not an adopted record (`LFC-51` sets `adopted: true` in lifecycle).
- Evidence: `unknown(cause, message)` in `src/shared/outcome.ts`; `WorkspaceRecord.lifecycle` is optional in `src/shared/records/projects.ts`; `LifecycleData.adopted` is required in `src/shared/records/lifecycle-data.ts`.
- Status: answered

Answer: a. An absent record gives `unknown("bad_answer", "There is no workspace <id>.")`. A record without `lifecycle` is not adopted: `success(true)`.

## Q-170 the reconcile sequence and settled() do not say whether reconcile waits for links and adopt

- Task: M2-S8-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T10 steps 3 and 4
- Quote: "The sequence of `reconcile` for one list is: `reconcileHost`, `adoptWorkspaces`, then `links.connect` for each workspace of `shouldConnect` without a link." / "Open at most 8 links at the same time for one host (addition to the specification). A link that does not open does not hold the others."
- Problem: T04 step 5 says `connectLifecycle.reconcile` returns without waiting for the actions because a host check must not wait for a start, and `settled()` resolves when all actions end. T10 gives a new sequence that includes `adoptWorkspaces` and `links.connect`, whose results are asynchronous and can take 60 seconds; it does not say whether `reconcile` awaits this sequence (which would make the host check wait) or starts a tracked background task, nor whether `settled()` waits for the connect attempts and for `adoptWorkspaces`. The T10 tests say "After `reconcile`, `received()` has one `hello`" without naming `settled()`. It also does not say how `mainRuns` in `shouldConnect` is obtained from the given container list (main container name and `running`).
- Options: (a) `reconcile` starts a tracked task that awaits `reconcileHost`, then `adoptWorkspaces`, then launches at most 8 `links.connect` attempts at once without waiting for their answers, and `reconcile` returns at once; `settled()` waits for that task and for all connect attempts; `mainRuns` is true when the container list has a container with the main container name of the workspace and `running: true` (b) `reconcile` awaits the sequence including connects (contrary to T04 step 5) (c) another ordering and wait rule
- Proposal: (a), because T04's host check must not wait for a start and the 60-second connect limit of one silent supervisor must not hold the other links or the host check.
- Evidence: T04 step 5 and its test assert `reconcile` returns without waiting; `WorkspaceLinks.connect` waits up to 60000 ms on a silent supervisor (`CONNECT_LIMIT_MS` in `src/controller/lifecycle/workspace-links.ts`); T10 tests quote `received()` after `reconcile`.
- Status: answered

Answer: a. `reconcile` returns at once. It starts one tracked task that waits for `reconcileHost`, then for `adoptWorkspaces`, then starts `links.connect` for each workspace of `shouldConnect` without a link, at most 8 at the same time for one host, and does not wait for one before it starts the next. `settled()` waits for the task and for each connect. `mainRuns` is true when the list has a container with the name of the main container of the workspace and `running: true`. The tests wait for `settled()` before they read `received()`.

## Q-171 the demonstration needs a local git repository and the host has no git program

- Task: M2-S8-T11
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T11 step 1
- Quote: "Create `demo-m2-s8.ts` with a temporary `MANAMURL_HOME` and a local git project"
- Problem: Fact 44 says the test machine has no git program on the host of the engine, and a card that needs a git program there must ask. The demonstration needs a local repository as the project source, as `demo-m2-s7.ts` did with `git` child processes on the host. `makeGitRepository` in `src/testing/git-repository.ts` also runs the host `git` program.
- Options: (a) the demonstration uses the host `git` program as `demo-m2-s7.ts` and `makeGitRepository` do, on the test machine where those already run (b) the demonstration makes the repository through a container or another suite helper that provides git, on a path the controller can read (c) another owner decision
- Proposal: (a), because the earlier M2-S7 demonstration and the bench already use the host git program on the test machine, so this card needs no new mechanism.
- Evidence: `scripts/dev/demo-m2-s7.ts` `makeRepository` runs `git` child processes; `src/testing/git-repository.ts` runs `git`; fact 44 says to ask.
- Status: answered

Answer: a. `demo-m2-s8.ts` uses the `git` program of the host as `demo-m2-s7.ts` and `makeGitRepository` do; both ran on the test machine in M2-S7.

## Q-172 Step 5 expects the stop to show state stopping long enough to kill the child

- Task: M2-S8-T11
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T11 steps 4 and 5
- Quote: "run these words, end the child with `SIGKILL` at `state stopping`, open a new controller, and print `stopped`."
- Problem: Fact 26 says a card that depends on a real engine or process must say what was measured or ask. The card does not give a measurement that `demo-controller.ts` sees and prints `state stopping` before `stopWorkspace` reaches `stopped`, nor what happens if the stop of all containers finishes between two reads; the kill must come after `state stopping` is printed and before the stop ends. `demo-controller.ts` prints state changes with a `setImmediate` poll while a start runs; the card does not say the same loop works for a stop on the real engine.
- Options: (a) `demo-controller.ts` prints each stored state with a `setImmediate` poll during `stopWorkspace`; the parent reads its standard output and sends `SIGKILL` at the line `state stopping` with a time limit of 30000 ms; if the child exits before that line the step fails (b) measure on the test machine that a real stop always leaves enough time, and record the measurement in the card (c) another controlled way to end the process in state stopping
- Proposal: (a), because it uses the same event loop and time limit pattern as `demo-m2-s7.ts` and does not sleep; the measurement of the real stop belongs to the answer of the owner.
- Evidence: `scripts/dev/demo-controller.ts` currently polls with `setImmediate` for `startWorkspace`; `scripts/dev/demo-m2-s7.ts` waits for `state creating` the same way; no file gives a measured duration for `stopWorkspace`.
- Status: answered

Answer: a, by an assumption of the orchestrator. `demo-controller.ts` prints each stored state with its `setImmediate` loop also during `stopWorkspace`. The parent reads its standard output and sends `SIGKILL` at the line `state stopping`, with a limit of 30000 ms; if the child ends before that line, the step fails. No sleep. The orchestrator runs the demonstration on the test machine before it accepts the card.

## Q-173 closeLink adds a supervisor.log link request to stop sequences, but Files does not name the bench and child script

- Task: M2-S8-T01c
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01c line Files and steps 1 and 4
- Quote: "- Files: create `src/controller/lifecycle/close-link.ts`; create `src/controller/lifecycle/close-link.test.ts`; change `src/controller/lifecycle/stop.ts`; change `src/controller/lifecycle/failed-start.ts`; change `tests/e2e/stop.test.ts`" / "a fetch that sends `supervisor.log` with `requestRead` and one try."
- Problem: Fact 50 says a card that adds a link request to a sequence adds a default answer for it to the default supervisor script of the lifecycle bench AND to `src/testing/fixtures/lifecycle/controller-child.ts`, and needs both files in its Files line else ask. `closeLink` adds `requestRead(link, "supervisor.log", ...)` to the stop and failed-start sequences, and later cards call it in reconciliation stop actions (T05, T06, T03 abort). The default script in `src/testing/lifecycle-bench.ts` and the default answers override in `controller-child.ts` have no `supervisor.log` answer, so a bench test with an open link and a fake clock waits 5 seconds of TestClock (or hangs without advancing it) before `stopContainers` runs. Neither file is in T01c's Files line.
- Options: (a) add `src/testing/lifecycle-bench.ts` and `src/testing/fixtures/lifecycle/controller-child.ts` to T01c Files and add `"supervisor.log": [{ ok: { text: "" } }]` to their default answers, keeping the other default answers (b) another answer and wait rule for a missing bench answer (c) another owner decision
- Proposal: (a), because it is exactly fact 50's rule, and one default answer lets T03, T05 and T06 bench tests use closeLink without a clock advance.
- Evidence: `src/testing/lifecycle-bench.ts` default script answers only `repo.init` and `term.open`; `src/testing/fixtures/lifecycle/controller-child.ts` `defaultAnswers` answers only `repo.init` and `term.open`; `closeLink` calls `requestRead(link, "supervisor.log", {}, 1)` with the 5 second `supervisor.log` catalog limit; T01c Files names neither file.
- Status: answered

Answer: a. M2-S8-T01c can change `src/testing/lifecycle-bench.ts` and `src/testing/fixtures/lifecycle/controller-child.ts`, only to add `"supervisor.log": [{ ok: { text: "" } }]` (in the answer form that each file uses) to their default answers. Each later card that adds a link request to a sequence does the same (Q-148).

## Q-174 the first host check reconciles before the host is online for the lifecycle

- Task: M2-S8-T04
- Date: 2026-12-30
- Kind: fault in a card that is done
- Where: src/controller/hosts/host-check.ts (`checkHost`), src/controller/hosts/host-service.ts, src/controller/lifecycle/open-lifecycle.ts (`hostOf`); docs/build/m2-workspace/sprint-08.md M2-S8-T04 step 6 and M2-S8-T05 step 6
- Quote: "A new controller needs no other code: its first host check calls `reconcile` with the first list, and this continues a stop that the last controller did not end." (M2-S8-T05 step 6)
- Problem: `checkHost` calls `reconcile` before the host service stores the status `online` of that check, and `hostOf` of the lifecycle gives a failure while the stored status is not `online`. So each action of the first host check of a controller, and of the first check after `offline`, does nothing, and the stop continues only 45 seconds later (`CHECK_INTERVAL_MS`).
- Options: (a) the host service calls the `reconcile` of its dependencies after it stored the status of the check; `checkHost` keeps its interface (b) `hostOf` reads the status of the running check
- Proposal: a, because the lifecycle then sees the same status as each other reader, and the tests of `checkHost` stay.
- Evidence: `bun scripts/dev/demo-m2-s8.ts` on the test machine, step 5: `the workspace stopped after the killed stop did not happen in 30000 ms`. The end-to-end tests do their host check by hand on a host that is online and do not show it.
- Status: answered

Answer: a. A new task (m2-s8-fix-first-check) changes `src/controller/hosts/host-service.ts` and its test: the function `reconcile` that the host service gives to `checkHost` only keeps the list; after the status of this check is stored with `setStatus`, the host service calls the `reconcile` of its dependencies with this list and waits for it as before. A check without a known list calls nothing. The test `HST-45: the first check of a controller reconciles with the host online` shows that `status(hostId).state` is `online` at the moment of the call.

## Q-175 after a gate replacement the workspace cannot reach the new gate on an older Podman

- Task: M2-S4-T07
- Date: 2026-12-30
- Kind: fault in a card that is done
- Where: src/controller/network-access/gate-replacement.ts (`switchGates`), src/controller/containers/container-spec.ts (`renderCreateArgs`); tests/e2e/gate-replacement.test.ts
- Quote: "EGR-51 EGR-52: the new rules apply at the same address" (name of the test)
- Problem: `switchGates` connects the new gate at the address of the old gate. The new container has another hardware address, and the workspace keeps the old one in its neighbour table until that entry ends. netavark 1.10 and newer set `arp_notify` for the interfaces of a container, so the new gate announces its address; netavark 1.4.0 (Podman 4.9.3 of Ubuntu 24.04, the machine of the workflow `e2e`) does not. There the request of the workspace after the switch gets no answer in 20 s.
- Options: (a) each gate container is created with `--sysctl net.ipv4.conf.all.arp_notify=1`, so the announcement does not depend on the network backend (b) require a newer Podman and change the machine of the workflow
- Proposal: a, because a host with an older Podman is permitted and the workspace must not lose its network access after a replacement.
- Evidence: workflow `e2e`, run 52807776797 (before): `(fail) gate replacement on podman@local > EGR-51 EGR-52`, `Expected to contain: "destination 80"`, `Received: ""`; the same on main, run 52754880921. Run 52819549807 (after): `e2e shards: 45 of 45 files passed in 977 s with 1 workers` with `podman version 4.9.3`.
- Status: answered

Answer: a. The task gate-announce changed `renderCreateArgs`: the role `egress` gets `--sysctl net.ipv4.conf.all.arp_notify=1`, no other role gets a kernel setting. The first gate and the gate of a replacement both use this function. The audit does not read kernel settings and did not change. No text of `docs/specs/` names this setting: it is an assumption of the orchestrator from EGR-51 and EGR-52, and the person asked for the fix on 2026-12-30.

## Q-176 the bench store has no controller identity for ownIdentity

- Task: M2-S9-T02c
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T02c step 4 and tests
- Quote: "`addWorkspace` writes the own identity there, except for the mark `none`."
- Problem: `ownIdentity(store)` reads `controllerIdentityKind` from the store and throws a `Bug` when the record is absent, but `makeLifecycleBench` opens a store with only host, project and workspace records and the card does not say that the bench writes a controller identity record. Therefore `addWorkspace` and `giveOwner` in the bench cannot get the own identity, and the card does not give the identifier or its persistence across `restartController`.
- Options: (a) after `openBenchStore`, write one `controllerIdentityKind` record when absent, with a fixed 32-hex `controllerId` and `schemaVersion: CONTROLLER_SCHEMA_VERSION`, so `ownIdentity` returns it and a reopened store keeps it (b) add an own-identity field to `LifecycleBench` and use it in the bench helpers
- Proposal: (a), because `giveOwner` and `ownIdentity` use the real store record and the bench store persists across `restartController`, so one seeded record keeps the bench close to the real controller.
- Evidence: `src/testing/lifecycle-bench.ts` `makeLifecycleBench` puts `hostKind` and `projectKind` only; T02 step 5 says an absent identity in the store is a `Bug`.
- Status: answered

Answer: a. After `openBenchStore`, `makeLifecycleBench` writes one `controllerIdentityKind` record when it is absent, with a fixed `controllerId` of 32 hexadecimal characters and `schemaVersion: CONTROLLER_SCHEMA_VERSION`. `ownIdentity` then gives it, and a store that `restartController` opens again keeps it. The source decides the form of the record (T02); that the bench writes it is an assumption of the orchestrator.

## Q-177 the owner gate needs session.ts and the T04 tests depend on T04b

- Task: M2-S9-T04
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T04 Files, steps 1 to 4 and the tests; M2-S9-T04b step 1
- Quote: "Put `check` into the one function that gives a request to its handler, before the search for the handler." / "`connectAs` opens one more link with this identifier." / "a link of `connectAs(\"b\")` gets an error that starts with `not_owner: `"
- Problem: The check must refuse methods whose catalog row is still a stand-in (`rename` has `params: notReady`) or that have no handler, but `LinkSession.handleRequest` rejects those with `not permitted: <method>` before any handler, so the check needs a change of `src/shared/link/session.ts`, which is not in Files. The tests also need `WorkspaceLink` to send `controllerId` and handle `HelloRefused`, but both are in T04b (later card); and after T04b a link in the `refused` state cannot send the requests that T04's first test expects.
- Options: (a) add `src/shared/link/session.ts` and `src/controller/transport/workspace-link.ts` to T04 Files, move the `controllerId` in `hello` and `HelloRefused`/`refused` handling into T04, and let T04's request test use a link accepted before the ownership record changes to another controller (with the separate `hello` test using a new link of `b` that gets `HelloRefused`) (b) another split and order of T04 and T04b
- Proposal: (a), because a gate before the handler search must be in `LinkSession`, and a refused link cannot carry requests; request refusal can be shown on an open link whose controller is no longer the owner.
- Evidence: `src/shared/link/session.ts` lines 286-301 reject an undefined entry, a `notReady` schema or an absent handler; `src/controller/transport/workspace-link.ts` parses `helloAnswerSchema` as `HelloAnswer` only and has no `refused` field in `LinkStatus`; T04b `Depends on: M2-S9-T04`.
- Status: answered

Answer: a. T04 can also change `src/shared/link/session.ts` and `src/controller/transport/workspace-link.ts`. T04 puts the `controllerId` into `hello` and handles `HelloRefused` with the state `refused` of the link; T04b then finds this done and does only what is left of its step 1. The request test of T04 uses a link that was accepted before the ownership record changes to another controller; the `hello` test uses a new link of `b`, which gets `HelloRefused`. The check runs in `LinkSession` before the search for the catalog row and the handler, so a method with a stand-in row is refused with `not_owner: ` too.

## Q-178 makeLinkedWorkspace cannot write the owner before the main container starts

- Task: M2-S9-T04b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T04b Files and step 5
- Quote: "Let `makeLinkedWorkspace` write an ownership record for its own identifier before the main container starts, and use this identifier on its link."
- Problem: `makeLinkedWorkspace` calls `startTestWorkspace`, whose `makeTestWorkspace` creates the workspace and calls `startContainer` for the main container before `afterCreate` or the link exists, so `src/testing/linked-workspace.ts` alone cannot write the ownership record before the main container starts. It also needs the engine and helper image that `workspace-target.ts` opens, and that file is not in Files.
- Options: (a) add `src/testing/workspace-target.ts` to T04b Files and give `startTestWorkspace`/`makeTestWorkspace` a before-start step (or let them write the ownership record with the chosen controller identifier and helper image before `startContainer`), then pass the same controller identifier to the link (b) relax step 5 to write the record after the main container starts
- Proposal: (a), because STO-31 and STO-32 require the record on the host before the agent's container exists, and the engine/helper image of the real workspace are private to `workspace-target.ts`.
- Evidence: `src/testing/workspace-target.ts` `makeTestWorkspace` calls `startContainer(engine, name)` inside `create`, before `startTestWorkspace` calls `afterCreate`; `openEngine` is not exported; T04b Files names only `src/testing/linked-workspace.ts` among test helpers.
- Status: answered

Answer: a. T04b can also change `src/testing/workspace-target.ts`: `startTestWorkspace` and `makeTestWorkspace` get an optional step that runs before `startContainer` of the main container, and `makeLinkedWorkspace` writes the ownership record for its identifier there and uses the same identifier on its link. STO-31 and STO-32 decide that the record is there before the container of the agent.

## Q-179 the owner for ownershipLost is missing on the checkControl result

- Task: M2-S9-T08b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T08b steps 1, 2 and 4
- Quote: "In `runControlled` and `isControlled`, call it for the result `not_owner` of `checkControl`."
- Problem: `checkControl` returns only `failure("not_owner", message)` and no owner object, but `ownershipLost` takes `owner: { controllerId; controllerName } | null` and does nothing when the owner is `null`. Therefore `runControlled` and `isControlled` cannot call `ownershipLost` with the owner that `checkControl` saw, without a second ownership read or a change of the result.
- Options: (a) `checkControl` calls `ownershipLost` with `{ controllerId, controllerName }` from the record it just read before it returns `failure("not_owner", ...)`, and `runControlled` and `isControlled` only propagate the result (b) `runControlled` and `isControlled` call `readOwnership` again on `not_owner` and pass that owner to `ownershipLost` (c) give the failure of `checkControl` an owner field
- Proposal: (a), because `checkControl` already has the owner record in hand and needs no second engine command; the step text changes to call `ownershipLost` there.
- Evidence: T05 gives `checkControl(deps, workspaceId): Promise<Outcome<true, "adopted" | "not_owner" | "no_record">>`; T08b gives `ownershipLost(deps, workspaceId, owner: {...} | null): Promise<void>` and step 2 says a `null` owner does nothing.
- Status: answered

Answer: a. `checkControl` calls `ownershipLost` with `{ controllerId, controllerName }` of the record that it read, before it returns `failure("not_owner", ...)`. `runControlled` and `isControlled` only pass the result on. T08b can change the file of `checkControl` for this.

## Q-180 the rename catalog row is a stand-in and catalog.ts is not in Files

- Task: M2-S9-T08c
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T08c Files and step 4
- Quote: "The row `rename` of `LINK_CATALOG` is there already. If its parameters are still a stand-in, write them in this form there."
- Problem: The `rename` row in `src/shared/link/catalog.ts` is `makeEntry("controller", 60, "change")`, so its `params` and `answer` are both `notReady`, and a `WorkspaceLink.request("rename", ...)` would be refused by `LinkSession` before the new handler runs. Step 4 says to write the parameters in `catalog.ts`, but T08c Files does not include `src/shared/link/catalog.ts`.
- Options: (a) add `src/shared/link/catalog.ts` to T08c Files and give `rename` `params: z.object({ op: operationSchema, name: WorkspaceName })` and `answer: changeAnswerSchema`, as `repo.init` and `term.open` do (b) let another card change the catalog row
- Proposal: (a), because step 1 gives the request `{ op, name }` and handler answer `ChangeAnswer` from `runRecordedChange`, and only the catalog row makes them valid on the link.
- Evidence: `src/shared/link/catalog.ts` line 137 has `rename: makeEntry("controller", 60, "change")`; `src/shared/link/session.ts` rejects a catalog row whose `params` or `answer` is `notReady` with `not permitted: rename`; T08c Files lists only workspace-name.ts, workspace-name.test.ts and supervisor.ts.
- Status: answered

Answer: a. T08c can also change `src/shared/link/catalog.ts`: the row `rename` gets `params: z.object({ op: operationSchema, name: WorkspaceName })` and `answer: changeAnswerSchema`, in the way of the rows `repo.init` and `term.open`. If a test of the catalog counts the rows that are ready, correct its count.

## Q-181 the project problem of recovery has no what, next or request text

- Task: M2-S9-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T09 step 4
- Quote: "If the origin gives no answer, keep the ownership and the records, and raise the problem `project:<projectId>` with `makeError`, the code `origin-no-answer` and the cause."
- Problem: `makeError` requires `what`, `cause`, `next` and `request` (none may be empty), but the card gives only the code `origin-no-answer` and does not say which text `what` and `next` have, whether `cause` is `{ known: true, text }` or `{ known: false }`, or how `request` is made. `recoverRecords` returns `failure("origin_not_available", message)` and that message is also not given.
- Options: (a) `what` is `The origin of project <projectId> did not give an answer.`, cause is `{ known: true, text: <message of makeMirror, refresher.refresh or keepBase> }` (or `{ known: false }` for an unknown result), `next` is `The next refresh tries again.`, `request` is `newRequestId(deps.ids)`, and `recoverRecords` gives `failure("origin_not_available", what)` (b) another set of exact texts
- Proposal: (a), because a person reads the problem and the next host refresh is the stated repair, and the existing `host-events.ts` problems use `newRequestId(deps.ids)`.
- Evidence: `src/shared/errors/error-message.ts` `makeError` throws a `Bug` for empty `what`, `cause` or `next`; `src/controller/git-flow/run-git.ts` gives `GitRefusal` failures with a message; no source file raises `origin-no-answer`.
- Status: answered

Answer: a. `what`: `The origin of project <projectId> did not give an answer.` `cause`: `{ known: true, text: <the message of the failure of makeMirror, refresher.refresh or keepBase> }`, or `{ known: false }` for an unknown result. `next`: `The next refresh tries again.` `request`: `newRequestId(deps.ids)`. `recoverRecords` gives `failure("origin_not_available", <the text of what>)`. No specification text has these sentences: they are an assumption of the orchestrator.

## Q-182 the owner-mount problem has no what, cause or request and no place for the mount check

- Task: M2-S9-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T10 step 5
- Quote: "If the main container has no mount at `/manamurl/owner`, it keeps running, and its supervisor refuses each request. Raise the problem `owner-mount:<workspaceId>` with an error value in the form of `ownershipLost`: the code `not-owner`, the outcome `failure` and the next step `Start the workspace again.`"
- Problem: The card does not say which function checks the mount or from which data (the main container's `Mounts` through `inspect`, or `ContainerData.mounts` of the host check), and it gives only the code, outcome and next step of the problem. The other `makeError` fields (`what`, `cause`, `request`) and whether the claim still writes the ownership record when the mount is absent are not given.
- Options: (a) in `connectLifecycle.reconcile`, for each workspace of the host with `made: true` whose main container appears in the host list and has no mount with target `/manamurl/owner`, raise `owner-mount:<workspaceId>` with code `not-owner`, outcome `failure`, what `The supervisor of workspace <workspace name> cannot see its ownership record.`, cause `The main container has no mount at /manamurl/owner.`, next `Start the workspace again.` and request `newRequestId(deps.ids)`; `claimLegacyWorkspace` still writes the ownership record and no container is changed (b) check through `inspect` inside `claimLegacyWorkspace` with another condition and texts
- Proposal: (a), because `reconcile` already has the host container list with its `mounts` and `ContainerData` has the field; a claim is still the host record and does not restart the container.
- Evidence: `src/controller/engine-results/container-list.ts` gives `ContainerData.mounts: { volume?: string; target: string }[]`; `src/controller/lifecycle/host-events.ts` `reconcile` receives `containers`; `src/shared/errors/error-message.ts` `makeError` requires `what`, `cause`, `next` and `request`.
- Status: answered

Answer: a. `connectLifecycle.reconcile` does the check: for each workspace of the host with `made: true` whose main container is in the list of the host and has no mount with the target `/manamurl/owner`, raise `owner-mount:<workspaceId>` with the code `not-owner`, the outcome `failure`, `what`: `The supervisor of workspace <workspace name> cannot see its ownership record.`, `cause`: `{ known: true, text: "The main container has no mount at /manamurl/owner." }`, `next`: `Start the workspace again.`, `request`: `newRequestId(deps.ids)`. `claimLegacyWorkspace` still writes the ownership record, and no container is changed. T10 can change `src/controller/lifecycle/host-events.ts` for this. The sentences of `what` and `cause` are an assumption of the orchestrator.

## Q-183 readWorkspaceViews gets a required third argument but its callers are not in Files

- Task: M2-S9-T11
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T11 Files, Gives and step 2
- Quote: "A caller of `readWorkspaceViews` gets the third argument from this function."
- Problem: T11 changes `readWorkspaceViews` to require a third argument `owners: OwnerReadings`, but existing callers `scripts/dev/demo-m2-s8.ts` and `tests/e2e/reconcile.test.ts` call it with two arguments, and neither file is in T11 Files. The typecheck of `bun run check` fails and those callers do not pass owner readings.
- Options: (a) add `scripts/dev/demo-m2-s8.ts` and `tests/e2e/reconcile.test.ts` to T11 Files and pass `ownerReadingsOf(deps)` as the third argument at each call (b) make the `owners` parameter optional in `workspace-view.ts` and default it to `ownerReadingsOf(deps)` inside `readWorkspaceViews`
- Proposal: (a), because the Gives signature has a required `owners` argument and step 2 says each caller gets it from `ownerReadingsOf`; only two calls change.
- Evidence: `grep -rn "readWorkspaceViews(" src scripts tests` shows calls at `scripts/dev/demo-m2-s8.ts:605` and `tests/e2e/reconcile.test.ts:311` with two arguments; `src/controller/lifecycle/workspace-view.ts` has the two-argument function now.
- Status: answered

Answer: a. T11 can also change `scripts/dev/demo-m2-s8.ts` and `tests/e2e/reconcile.test.ts`: each call of `readWorkspaceViews` there gets `ownerReadingsOf(deps)` as its third argument. Nothing else changes in these two files.

## Q-184 checkControl cannot read the ownership record before the first start chose its images

- Task: M2-S9-T05
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T05 steps 1 and 3; src/controller/lifecycle/control.ts (`checkControl`)
- Quote: "For a record in `creating` with the mark `none`, `no_record` permits the work, because the step `containers` writes the record later."
- Problem: `readOwnership` needs a helper container, and its image is `record.lifecycle.images.helper`, which the step `images` of the first start writes. Before that step a real engine cannot make the helper, so the read is `unknown` and not `no_record`, and `runControlled` ends each first start. The bench answers every helper command and does not show it.
- Options: (a) for a record without `lifecycle.images`, `checkControl` gives `failure("no_record", ...)` without an engine command (b) read the record with a different image
- Proposal: a, because a record without images had no start of this controller that could write an ownership record, and `giveOwner` in the step `containers` writes with expected `absent` and refuses the record of a different controller.
- Evidence: `bun run test:e2e tests/e2e/start.test.ts` on the test machine with the branch of the card: `error: no_answer: the engine did not make the container` at `tests/e2e/start.test.ts:174`; the same in stop, reconcile, start-image and ownership.
- Status: answered

Answer: a. Sent back to the agent of the card: no `OwnerPlace` with an empty helper image, no success without a read for the mark `none` outside `creating`, and one more unit test. An assumption of the orchestrator: no specification text decides it.

## Q-185 renderCreateArgs has no text for the bad_name failure of a container network on another role

- Task: M2-S10-T04
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T04 step 1
- Quote: "for each other role, `renderCreateArgs` gives `failure(\"bad_name\", ...)`."
- Problem: The step gives the reason but no text for the message, and the test checks only the reason. Neither NST-2 nor `container-spec.ts` gives a sentence for a container network on another role.
- Options: (a) `the network container belongs only to the engine container` (b) another fixed text
- Proposal: (a), because it names the refused network kind and the only role that may use it.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-10.md --warnings` prints `WARNING [failure-text] step 1 gives a failure without the text of its message: bad_name`; `src/controller/containers/container-spec.ts` has only the name text for `bad_name`.
- Status: answered

Answer: a, by an assumption of the orchestrator for the sentence (no specification text gives it). The message is `the network container belongs only to the engine container`.


## Q-186 Files does not name create-container.ts and workspace-target.ts, which the new renderCreateArgs signature changes

- Task: M2-S10-T05
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T05 Files and Gives
- Quote: "- Files: change `src/controller/containers/container-spec.ts`; change `src/controller/containers/container-spec.test.ts`"
- Problem: T05 adds a required `facts: HostEngineFacts` parameter and the failure reason `fact_not_known` to `renderCreateArgs`. `src/controller/containers/create-container.ts` calls `renderCreateArgs(spec)` and its `CreateReason` lacks `fact_not_known`, and `src/testing/workspace-target.ts` calls `renderCreateArgs(spec)` with one argument; neither file is in Files, so the type check of `bun run check` fails.
- Options: (a) add `src/controller/containers/create-container.ts` and `src/testing/workspace-target.ts` to Files; `createContainer` passes `engine.facts` and adds `fact_not_known` to `CreateReason`, and `workspace-target.ts` passes `engine.facts` (b) another change
- Proposal: (a), because both call the changed function and the source is the reference.
- Evidence: `grep -rn 'renderCreateArgs(' src` prints `src/controller/containers/create-container.ts:25: const args = renderCreateArgs(spec);` and `src/testing/workspace-target.ts:369: const rendered = renderCreateArgs(spec);`; `create-container.ts` defines `CreateReason = SpecReason | HostEngineRefusal`.
- Status: answered

Answer: a. T05 can also change `src/controller/containers/create-container.ts` and `src/testing/workspace-target.ts`: `createContainer` passes `engine.facts` and `CreateReason` gets `fact_not_known`; `workspace-target.ts` passes `engine.facts`. Nothing else changes in these two files. If another file calls `renderCreateArgs` by then, it gets the same one change.


## Q-187 Files does not name supervisor.test.ts, whose expectation of the supports list becomes false

- Task: M2-S10-T08
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T08 Files and step 4
- Quote: "Add `\"engine.details\"` to `supports` of `SUPERVISOR_FUNCTIONS`."
- Problem: The existing test `src/supervisor/supervisor.test.ts` asserts that `answer.supports` is equal to `["tcp.confirm", "file.version"]`. After step 4 the list also has `engine.details`, and the test file is not in Files, so the unit suite of `bun run check` fails.
- Options: (a) add `src/supervisor/supervisor.test.ts` to Files and change the expectation to `["tcp.confirm", "file.version", "engine.details"]` (b) another change
- Proposal: (a), because the required supports list changes and the test must follow it.
- Evidence: `src/supervisor/supervisor.test.ts:105` has `expect(answer.supports).toEqual(["tcp.confirm", "file.version"]);`; `src/supervisor/supervisor.ts:60` currently gives that list.
- Status: answered

Answer: a. T08 can also change `src/supervisor/supervisor.test.ts`, only the expectation of `answer.supports`, to `["tcp.confirm", "file.version", "engine.details"]`.


## Q-188 Files does not name workspace-target.ts and the two WorkspaceObjectsInput test files

- Task: M2-S10-T08b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T08b Files and steps 1 and 3
- Quote: "- Files: change `src/controller/containers/main-container.ts`; change `src/controller/containers/workspace-objects.ts`; change `src/controller/lifecycle/start-steps.ts`; change `src/testing/linked-workspace.ts`; change `tests/e2e/nested-engine.test.ts`"
- Problem: Adding a required `nestedEngine` to `WorkspaceObjectsInput` breaks `src/testing/workspace-target.ts`, which calls `createWorkspaceObjects` without it, and the earlier test input constants in `src/controller/containers/workspace-objects.test.ts` and `src/controller/containers/seccomp-support.test.ts`. `makeLinkedWorkspace` also cannot pass its option to `startTestWorkspace` without changing `workspace-target.ts`; none of these files is in Files, so the type check fails and the option cannot take effect.
- Options: (a) add `src/testing/workspace-target.ts`, `src/controller/containers/workspace-objects.test.ts` and `src/controller/containers/seccomp-support.test.ts` to Files; workspace-target takes the option and passes `nestedEngine` to `createWorkspaceObjects`, and each test input gives `false` (b) another change
- Proposal: (a), because step 1 says each other caller gives `false` and step 3 requires workspace-target to forward the option.
- Evidence: `grep -rn 'WorkspaceObjectsInput' src/controller/containers` shows the test constants; `src/testing/workspace-target.ts:318` calls `createWorkspaceObjects` without the new field, and `src/testing/linked-workspace.ts:18` calls `startTestWorkspace(target)` with no options.
- Status: answered

Answer: a. T08b can also change `src/testing/workspace-target.ts`, `src/controller/containers/workspace-objects.test.ts` and `src/controller/containers/seccomp-support.test.ts`: `workspace-target.ts` takes the option and passes `nestedEngine` to `createWorkspaceObjects`, and each test input gives `false`. No assertion of the two test files changes.


## Q-189 MainContainerInput has no field that tells mainContainerSpec to add the engine address

- Task: M2-S10-T08b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T08b Gives and step 2
- Quote: "In `main-container.ts`, with a nested engine, add `DOCKER_HOST` and `CONTAINER_HOST` to `env`, the two with `tcp://` and `NESTED_ENGINE_ADDRESS`. Without one, the two are absent."
- Problem: `mainContainerSpec` takes `MainContainerInput`, which has no nested-engine field, and T08b Gives changes only `WorkspaceObjectsInput` and `makeLinkedWorkspace`. The card does not say whether `MainContainerInput` gets a required or optional field or another parameter, nor which earlier callers change.
- Options: (a) add `nestedEngine?: boolean` to `MainContainerInput` with default `false` and pass `input.nestedEngine` from `workspace-objects.ts` and `workspace-target.ts` (b) add a required `nestedEngine: boolean` and give it in `workspace-objects.ts`, `workspace-target.ts`, `container-spec.test.ts` and `tests/e2e/volumes.test.ts` (c) pass a second parameter to `mainContainerSpec`
- Proposal: (a), because existing callers of `mainContainerSpec` keep their meaning without a field and the new required flag stays on `WorkspaceObjectsInput`.
- Evidence: `MainContainerInput` in `src/controller/containers/main-container.ts` has no flag; its calls are at `src/controller/containers/workspace-objects.ts:164`, `src/testing/workspace-target.ts:354`, `src/controller/containers/container-spec.test.ts:182` and `tests/e2e/volumes.test.ts:77`.
- Status: answered

Answer: a. `MainContainerInput` gets `nestedEngine?: boolean`; an absent value is `false`. `workspace-objects.ts` and `workspace-target.ts` pass it. `container-spec.test.ts` and `tests/e2e/volumes.test.ts` do not change.


## Q-190 start-images gives no exact unknown result when the status has no facts

- Task: M2-S10-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T09 step 1
- Quote: "with the facts of `context.host.status()` (absent facts give `unknown`)"
- Problem: The step gives neither the `UnknownCause` nor the message of that `unknown`, and neither NST-6 nor the source decides them.
- Options: (a) `unknown("no_answer", "The host facts are not known.")` (b) `unknown("no_answer", "The host was not examined.")` as T10 uses for absent facts (c) another cause and text
- Proposal: (b), because T10 gives `The host was not examined.` for absent host facts and `no_answer` is the cause for missing answers.
- Evidence: step 1 of T09; `src/shared/outcome.ts` lists the eight `UnknownCause` values; `src/controller/lifecycle/start-images.ts` currently has no facts read.
- Status: answered

Answer: b. Absent facts give `unknown("no_answer", "The host was not examined.")`, the text that T10 uses for the same case.


## Q-191 startNestedEngine has no exact results for a failed main-container read and for a failed or unanswered engine.wait

- Task: M2-S10-T09
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T09 steps 2 and 4
- Quote: "A read without an answer gives `unknown`." / "No answer, and an `unknown` of `engineWaitAnswer`, give `unknown`."
- Problem: The step does not give the cause and message for a failed main-container inspect or an unanswered engine.wait, nor the result for a `failure` of `requestRead` or of `engineWaitAnswer`. The test only checks that the start does not succeed and sends no `term.open`.
- Options: (a) an `unknown` of the inspect or of `requestRead` goes back unchanged, an inspect `failure` gives `unknown("no_answer", "The main container did not answer.")`, a `failure` of `requestRead` goes back as that failure, and an `unknown` of `engineWaitAnswer` goes back unchanged with its cause and message (b) every such result becomes `unknown("bad_answer", "the answer of engine.wait is not correct")` (c) another exact set
- Proposal: (a), because `read-before-start.ts` maps an inspect failure to `unknown("no_answer", ...)`, `engineWaitAnswer` already gives `unknown("bad_answer", "the answer of engine.wait is not correct")`, and a refusal of the supervisor is a `failure`.
- Evidence: `src/controller/lifecycle/read-before-start.ts` has `const NO_ANSWER_TEXT = "The supervisor did not answer."` and maps inspect failure to `unknown("no_answer", NO_ANSWER_TEXT)`; `src/shared/link/functions.ts` returns `unknown("bad_answer", BAD_ANSWER_TEXT)`.
- Status: answered

Answer: a. An `unknown` of the inspect or of `requestRead` goes back unchanged. A `failure` of the inspect gives `unknown("no_answer", "The main container did not answer.")`. A `failure` of `requestRead` goes back as that failure. An `unknown` of `engineWaitAnswer` goes back with its cause and message. The one new sentence is an assumption of the orchestrator, in the form of `read-before-start.ts`.


## Q-192 The failure message with the repair texts of nested_engine_not_possible is not given

- Task: M2-S10-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T10 step 5
- Quote: "`not_possible` gives `failure(\"nested_engine_not_possible\", <the repair texts>)`"
- Problem: The card gives no message format: how the repair texts of one or more failed conditions are joined and whether the condition names are included. HST-25 and table 2 give no message text.
- Options: (a) join the `repair` texts of `failed` in condition order with `\n`, without condition names (b) join them with `; ` (c) another exact format
- Proposal: (a), because table 2 gives one sentence for each repair and the HST-25 test only checks that the message contains `Load the kernel module`.
- Evidence: `docs/specs/hosts/hosts.md` table 2 gives only the repair sentences; the HST-25 test asserts `a failure whose message contains Load the kernel module`.
- Status: answered

Answer: a, by an assumption of the orchestrator for the form. The message is the `repair` texts of `failed`, in the sequence of the conditions, joined with a line feed, without the names of the conditions.


## Q-193 The warn log entry for a not_known nested-engine answer has no fields

- Task: M2-S10-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T10 step 5
- Quote: "With `not_known`, continue, and log the cause with the level `warn`."
- Problem: `LogInput` requires `event` and `message`, and the diagnostics table requires `code` and `cause` at level `warn`; the card gives none of these texts or fields, and the two call sites have different available identifiers.
- Options: (a) `{ level: "warn", event: "workspace.nested_engine_not_known", message: "The host can run a nested engine not known.", code: "nested-engine-not-known", cause: <the cause>, workspace: <workspaceId when known> }` (b) another exact set
- Proposal: (a), because it names the event and cause and follows the fields of other warning entries (Q-163).
- Evidence: `src/shared/log/log-entry.ts` requires `level`, `event` and `message`; `src/controller/lifecycle/adoption.ts` uses an `event` and `code` for a lifecycle warning.
- Status: answered

Answer: a, by an assumption of the orchestrator for the texts, with a corrected sentence: `{ level: "warn", event: "workspace.nested_engine_not_known", message: "It is not known if the host can run a nested engine.", code: "nested-engine-not-known", cause: <the cause>, workspace: <workspaceId when it is known> }`.


## Q-194 The cause of not_known when remoteClient is not known is not given

- Task: M2-S10-T10
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T10 step 4
- Quote: "If this value is not known, the answer is `not_known` too."
- Problem: The card gives the cause for `remoteClient` known `true` (`Only a deep examination can tell this.`) but none for `remoteClient` not known.
- Options: (a) the cause of `facts.engine.remoteClient` (`facts.engine.remoteClient.cause`) (b) `The engine remote client is not known.` (c) another fixed text
- Proposal: (a), because `Known<T>` carries the cause of a value that is not known and step 3 uses the fact's cause for the other conditions.
- Evidence: `src/shared/known.ts` defines `{ known: false; cause: string }`; step 4 of T10 gives no cause for that case.
- Status: answered

Answer: a. The cause is that of the value: `facts.engine.remoteClient.cause`.


## Q-195 Files does not name demo-controller.ts, which cannot end at the step checkout as the card asks

- Task: M2-S10-T12
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T12 Files and step 4
- Quote: "- Files: create `scripts/demo/m2.ts`" / "Step 5 starts a second workspace in `demo-controller.ts`, ends this process with `SIGKILL` in the step `checkout`, opens a new controller, and prints `running` and the number of failed starts, `0`."
- Problem: `scripts/dev/demo-controller.ts` has only the commands `start` and `stop` and prints only `state <state>`; it has no indication of the step or a hook to end the process in the step `checkout`. T12 Files names only `scripts/demo/m2.ts`, so the script cannot know or cause the kill at that step.
- Options: (a) add `scripts/dev/demo-controller.ts` to Files and let its `start` print the step or end itself in `checkout` (b) change step 4 to end the child when it prints `state creating`, as the M2-S7 demonstration does, and not require the step `checkout`
- Proposal: (a), because the card and the roadmap ask that the process end during the second workspace start in the step `checkout` and demo-controller is the process that runs the start.
- Evidence: `scripts/dev/demo-controller.ts` prints only `state ${state}` and has only `start` and `stop`; the M2-S7 demonstration kills at `state creating` in `scripts/dev/demo-m2-s7.ts`.
- Status: answered

Answer: a. T12 can also change `scripts/dev/demo-controller.ts`: its command `start` prints one line `step <name>` when a step of the start begins, in addition to the lines `state <state>`. `scripts/demo/m2.ts` reads the standard output of the child and sends `SIGKILL` at the line `step checkout`, with a limit of 30000 ms and no sleep; if the child ends before that line, the step of the demonstration fails. No command and no existing line of `demo-controller.ts` changes, so the demonstrations of M2-S7 to M2-S9 keep working. How the child learns the step (an existing hook of the start, or the stored record) is decided by the source; if the source has no way without a change of a product file, the agent stops with a question.

## Q-196 The end-to-end test of the engine image cannot pass on a rootless host before T02 and T03

- Task: M2-S10-T01
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T01 Acceptance and step 8; also M2-S10-T02 Acceptance
- Quote: "Ask `/_ping` each 500 ms until it gives `OK`, at most 30000 ms."
- Problem: On a host whose engine is rootless, the service of the image of T01 ends at once: `newuidmap` still has its setuid bit and cannot open `uid_map` without `DAC_OVERRIDE`, and `/etc/subuid` names `165536`, which the outer user namespace does not have. Only the file capabilities of T02 and the ranges of T03 let the service start, so `bun test tests/e2e/nested-engine-image.test.ts` cannot pass for T01 and T02.
- Options: (a) T01 and T02 are done when each other Acceptance command passes; the end-to-end file must pass with T03, with the tests of all three cards (b) one session does T01 to T03 together
- Proposal: a, because the three cards stay as they are and nothing later starts before T03.
- Evidence: On Podman 6.2.1 rootless, the container of the image of T01 with `TRIAL_OPTIONS` logs `newuidmap: open of uid_map failed: Permission denied`. The same image with `setcap cap_setuid+ep` and `cap_setgid+ep`, without the two bits, and with `engine:1:58999` and `engine:59001:6535` in `/etc/subuid` and `/etc/subgid` answers `/_ping` with `OK`. A second fault came first and is corrected in T01: `--tmpfs /run` copies the mode 0755 of `/run`, so the image makes `/run/engine` with the owner 59000.
- Status: answered

Answer: a. The orchestrator measured it on the test machine (see Evidence). T01 and T02 are accepted without a passing run of `tests/e2e/nested-engine-image.test.ts`; the orchestrator runs this file with T03 and accepts T03 only when the tests of T01, T02 and T03 in it pass. T04 and T05 do not depend on it.

## Q-197 A rootless Podman reports no devices in HostConfig.Devices

- Task: M2-S10-T06b
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T06b table Tests, `NST-23: the engine report has the two devices`
- Quote: "The set of `PathOnHost` in `HostConfig.Devices` is `/dev/net/tun` and `/dev/fuse`."
- Problem: A rootless Podman gives a device to a container as a mount and reports `HostConfig.Devices: []`; the two paths are only in `Config.CreateCommand`. The assertion of the card cannot hold on the test target, although the container has the two devices.
- Options: (a) the test accepts the empty list only for a rootless Podman and then proves the two devices in the container and in `Config.CreateCommand` (b) the test runs only on a rootful engine
- Proposal: a, because the tests of this project run on a rootless Podman.
- Evidence: On Podman 6.2.1 rootless: `podman create --device /dev/fuse --device /dev/net/tun ...` then `podman inspect --format "{{json .HostConfig.Devices}}"` prints `[]`. The other four tests of `tests/e2e/nested-engine.test.ts` pass there.
- Status: answered

Answer: a. The test reads `HostConfig.Devices`. If the list is not empty, the set of `PathOnHost` is exactly the two paths. If it is empty, the facts of the target must say that the engine is a rootless Podman, and then the test asserts: the words after each `--device` in `Config.CreateCommand` are exactly the two paths, and `test -c /dev/fuse && test -c /dev/net/tun` exits with 0 in the engine container. Consequence that stays open: on a rootless Podman the check `devices` of the audit sees an empty list, so it cannot refuse a third device there (NST-24); the controller itself gives only the two (`ENGINE_DEVICES`). The orchestrator tells the person.

## Q-198 The nested engine cannot run a container: the image has no nft program and crun makes a keyring

- Task: M2-S10-T11
- Date: 2026-12-30
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-10.md M2-S10-T01 steps 1 and 3 (the image), found by M2-S10-T11 step 4
- Quote: "Install `podman fuse-overlayfs uidmap netavark aardvark-dns passt crun tini libcap2-bin ca-certificates` with one call of `install-packages.sh`"
- Problem: With the image of T01, `docker run` in the main container fails twice: netavark cannot execute `nft` for the bridge network of the nested container, and then crun cannot make a session keyring, because the profile of NST-32 refuses `keyctl`. The files of T11 do not include the `Containerfile`, and the specification names no package list.
- Options: (a) add the package `nftables` to the image and `keyring = false` to `[containers]` of `/etc/containers/containers.conf`; T11 can change `images/engine/Containerfile` for it (b) permit `keyctl` in the engine profile
- Proposal: a, because NST-32 requires that `keyctl` is refused, and a nested container needs no keyring.
- Evidence: On Podman 6.2.1 rootless: `docker: Error response from daemon: netavark: nftables error: unable to execute "nft": No such file or directory`; with `nftables`: `crun: create keyring ...: Operation not permitted: OCI permission denied`; with the two changes `tests/e2e/nested-container.test.ts` passes 3 of 3.
- Status: answered

Answer: a. The orchestrator measured the two changes on the test machine (see Evidence). T11 can change `images/engine/Containerfile`: the word `nftables` at the end of the package list of the one call of `install-packages.sh`, and the line `keyring = false` after `events_logger = "file"` in `[containers]` of `/etc/containers/containers.conf`. No limit of an earlier card gets weaker: the profile still refuses `keyctl`.

## Q-199 productBuild cannot have the signature of Gives, because buildSettingsOf and readCertificateFile give a Promise

- Task: M2-S11-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-11.md M2-S11-T01 Gives productBuild and step 1; also T02, T02b, T03, T04 and T08
- Quote: "`productBuild(settings: GlobalSettings, programs: ManamurlFiles, processor: BuildSettings["processor"]): Outcome<ProductBuild, "file_not_readable" | "no_certificate">`"
- Problem: Gives and every later Use give a synchronous Outcome, but the source functions readCertificateFile and buildSettingsOf are async and give a Promise; productBuild cannot read the certificate file synchronously. Step 1 now uses buildSettingsOf, which is async.
- Options: (a) productBuild gives `Promise<Outcome<ProductBuild, ...>>`, `productImages` values and `LifecycleParts.images` give `Promise<Outcome<ProductBuild, string>>` and their callers await (b) T01 adds a synchronous certificate read and does not use readCertificateFile or buildSettingsOf
- Proposal: (a), because Q-20 already made buildSettingsOf async and the source is the reference; the one way from GlobalSettings to BuildSettings stays buildSettingsOf.
- Evidence: `src/controller/images/build-settings.ts` line 9 has `export async function buildSettingsOf(...): Promise<Outcome<BuildSettings, "file_not_readable" | "no_certificate">>`; `src/controller/images/certificates.ts` line 6 has `export async function readCertificateFile(...): Promise<Outcome<string[], ...>>`.
- Status: answered

Answer: a. `productBuild` gives `Promise<Outcome<ProductBuild, "file_not_readable" | "no_certificate">>`. `values` of `productImages` and `images` of `LifecycleParts` give `Promise<Outcome<ProductBuild, string>>`, and their callers wait for it. This is the signature for each later card that uses one of the three (T02, T02b, T03, T04, T08). The step `images` reads the values one time for each start.


## Q-200 Step 1 requests a workspace before any project exists; step 2 makes the project

- Task: M2-S11-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-11.md M2-S11-T11 steps 1 and 2
- Quote: "It requests a workspace and prints the failure, which has the path. ... Step 2 makes a project from `startGitServer`, stops this server, starts a workspace"
- Problem: `createWorkspace` needs a project identifier and `makeWorkspaceRecord` gives failure `not_found` when the project is absent, but the only project is made in step 2 after step 1. Thus step 1 cannot show the certificate failure with the path.
- Options: (a) step 1 makes the project from `startGitServer` before requesting the workspace, and step 2 stops that server and starts a workspace of the same project (b) step 1 makes a local project of its own and step 2 makes a second project from `startGitServer`
- Proposal: (a), because the demonstration needs one project for the stopped-origin step and the output step, and no specification fixes the order of the project setup.
- Evidence: `src/controller/lifecycle/create-workspace.ts` line 57 returns `failure("not_found", ...)` when `deps.projects.get(input.projectId)` is not found; T11 step 2 is the only step that makes a project.
- Status: answered

Answer: a. Step 1 makes the project from `startGitServer` before it requests the workspace. Step 2 stops this server and starts a workspace of the same project.

## Q-201 The cleanup of the test target does not know the options with which the product makes a container

- Task: M2-S11-T02b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-11.md M2-S11-T02b Files and step 3; src/testing/e2e-target.ts
- Quote: "Thus `target.cleanup()` removes the objects."
- Problem: `containerName` and `volumeOrNetworkName` in `e2e-target.ts` stop at an option that is not in their lists, and the product uses `--ip`, `--memory`, `--cpus`, `--pids-limit`, `--restart`, `--sysctl`, `--device` and `--disable-dns`. Thus the cleanup does not know the containers and the network of a started workspace, and the file is not in `Files`.
- Options: (a) T02b adds these options to the lists of `e2e-target.ts` and a case to its test (b) each test removes its objects itself
- Proposal: (a), because six cards of this sprint use this cleanup.
- Evidence: `bun run test:e2e --jobs 1 tests/e2e/e2e-lifecycle.test.ts` on the test machine: `could not remove volume manamurl-<id>-home: object_in_use`; the two containers stayed.
- Status: answered

Answer: a. M2-S11-T02b may change `src/testing/e2e-target.ts` (only the option lists) and `src/testing/e2e-target.test.ts` (one more case). An option that is not in a list still ends the parse.

## Q-202 A workspace whose first start ends before its ownership record can never be stopped or started

- Task: M2-S9-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-09.md M2-S9-T05 step 3; `runControlled` in src/controller/lifecycle/control.ts; found by M2-S11-T04 (IMG-24)
- Quote: "For a record in `creating` with the mark `none`, `no_record` permits the work, because the step `containers` writes the record later."
- Problem: A stop or a failure in the step `images` of the first start changes the state to `stopping` or `error`, while the mark stays `none` and no ownership record exists. Then `no_record` refuses each later stop and each later start, and the workspace stays in this state.
- Options: (a) `no_record` permits the work for the mark `none` in each state (b) the first start writes the ownership record before the step `images`
- Proposal: (a), because (b) needs the helper image, which the step `images` makes. With the mark `none`, the step `containers` did not complete, and it writes the record only if there is none, thus a different owner is still refused (STO-31, STO-33).
- Evidence: `bun run test:e2e --jobs 1 tests/e2e/shared-build.test.ts`: `the stop of the first workspace failed with no_record: The workspace 89f6e254ec has no ownership record.`
- Status: answered

Answer: a. An assumption of the orchestrator: no specification text names the case. A record of a different owner stays `not_owner`, and a read without an answer stays `unknown`. The task `first-start-control` corrects it.

## Q-203 The helper container of the repository volume ignores the stop signal, so each start waits 10 seconds

- Task: M2-S7-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: src/controller/git-flow/repository-volume.ts, the command of the helper container; src/testing/e2e-lifecycle.ts of M2-S11-T02b
- Quote: "command: [\"sleep\", \"infinity\"]"
- Problem: `sleep` as the first process of a container ignores SIGTERM, so `rm --force` waits the 10 seconds of the engine at each start and each refresh. `openE2eLifecycle` opens a second lifecycle with locks of its own, thus the host check of the controller continues a start of the test that takes longer than 45 seconds.
- Options: (a) the helper runs a command that ends at SIGTERM, and the lifecycle of a test uses the locks of the controller (b) no change
- Proposal: (a), because no behavior of the specification depends on the wait, and one controller has one set of locks.
- Evidence: A trace of `tests/e2e/custom-start.test.ts` on the test machine: `rm --force manamurl-helper-...` took 10.1 of the 15 seconds of a start; with a build of 41 seconds, two starts of one workspace ran at the same time.
- Status: answered

Answer: a. An assumption of the orchestrator: no specification text names the case. The task `start-wait` corrects it.

## Q-204 The program of the containers has the loader path of the bun that built it, so no container starts with a bun of some package managers

- Task: M2-S10-T12
- Date: 2026-12-31
- Kind: check fails for an outside cause
- Where: scripts/build.ts, `buildContainerProgram`; found by the exit demonstration of M2 on the machine of the person
- Quote: "`--target=bun-linux-`"
- Problem: For the target of the machine itself, the compiler copies the installed bun, with the path of its loader. If this path is only on that machine, `tini` in the container cannot start `/opt/manamurl/bin/manamurl`.
- Options: (a) `buildContainerProgram` writes the loader path of the images into the program after the compilation (b) the build downloads the pinned bun and compiles with it
- Proposal: (a), because it needs no network and no new dependency.
- Evidence: On the machine of the person, the main container ends with code 127 and `[FATAL tini (2)] exec /opt/manamurl/bin/manamurl failed: No such file or directory`. In the workspace of the orchestrator, a bun with a changed loader path gives a program with that path, and it ends with 127 when the loader is absent. With the standard path it runs.
- Status: answered

Answer: at first a, which was not sufficient: a bun of a package manager can also need libraries that the images do not have (`libicui18n.so.79` on the machine of the person). Now b in a different form: `package.json` has the bun of `.bun-version` as the optional dependencies `@oven/bun-linux-x64` and `@oven/bun-linux-aarch64`, with the integrity values in `bun.lock`, and `buildContainerProgram` compiles with this bun and never with the installed one. If the package is absent, the build ends with `run bun install`. An assumption of the orchestrator: no specification text names the case. `dist/manamurl` keeps the bun of the machine that built it, because it runs there; the release (M6-S9) must not use such a bun. A change of `.bun-version` changes the two packages too; a test compares them.

## Q-205 e2e-target makeSshRoute has no control-socket directory

- Task: M3-S13-T02b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T02b step 4 and step 5; src/testing/e2e-target.ts
- Quote: "For a target with `ssh://`, `engine.route` comes from `makeSshRoute` with the user, the host and the port of the entry."
- Problem: `makeSshRoute` requires `options.directory` for the control sockets, but the card gives no value for it in `e2e-target.ts`; `startController` in T02b step 2 uses `controlSockets` of `resolveDirectories`, while `openE2eTarget` creates the temporary home after reading the target. The test target must also choose the same directory or an explicit temporary directory.
- Options: (a) `openE2eTarget` creates `home` first and uses `resolveDirectories({ ...process.env, MANAMURL_HOME: home }, homedir(), tmpdir(), process.getuid()).controlSockets` for `makeSshRoute`; (b) it uses a directory below its temporary `home`.
- Proposal: a, because the route of `target.engine` then shares the control sockets with the controller that `serveTarget` starts with `MANAMURL_HOME=home`.
- Evidence: `makeSshRoute(ssh, { directory, clock, env? })` in T02; `resolveDirectories` returns `controlSockets`; existing `openE2eTarget` creates `home` after reading the engine version.
- Status: answered

Answer: a.

## Q-206 Acceptance count of T02b is 17, but the source has 16 and T02b adds 2 tests

- Task: M3-S13-T02b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T02b Acceptance and Tests
- Quote: "Expected: `17 pass`, `0 fail`; `1 pass`, `0 fail`; exit code 0."
- Problem: `bun test src/controller/hosts/host-service.test.ts src/testing/e2e-target.test.ts` currently prints 16 pass (11 in host-service.test.ts and 5 in e2e-target.test.ts), and T02b adds one test to each file, which gives 18, not 17. Acceptance cannot be changed by preparation.
- Options: (a) change the expected count to 18; (b) name the existing test that T02b removes or merges.
- Proposal: a, because tests must not be deleted and the two new test rows add two tests.
- Evidence: current `bun test src/controller/hosts/host-service.test.ts src/testing/e2e-target.test.ts` prints `16 pass, 0 fail`; T02b Tests has two new rows, one in each file.
- Status: answered

Answer: a: 18. In general, a count of `Expected` that is lower than the real count because earlier cards gave a file more tests is not a failure: `0 fail` and each test of the card decide.

## Q-207 runHostCommand cannot return the failures required by T03 and T04

- Task: M3-S13-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T03 step 3, M3-S13-T04 step 5 and test TRN-55, Uses entries for runHostCommand
- Quote: "`runHostCommand` then gives this `failure` and starts no process." and "`runHostCommand` gives `failure` with the reason `symbolic_link`".
- Problem: `runHostCommand` is declared in M1-S1-T01 and still in the Uses lines as `Promise<Outcome<CommandOutput, never>>`, but T03 and T04 require a `failure` with reason `bad_target` or a control-directory reason. Neither T03 nor T04 gives the new return type, and the Files list alone cannot change a Gives declaration.
- Options: (a) change the `runHostCommand` signature in the cards that change it to `Promise<Outcome<CommandOutput, string>>` (or the union of route refusal reasons); (b) return `unknown` instead of `failure`.
- Proposal: a, because both tests assert `failure` and all callers already switch over `failure`/`unknown`; a failure reason from routing is a local refusal, not an unknown answer from a host.
- Evidence: `src/controller/transport/host-command.ts` line 232 has `Promise<Outcome<CommandOutput, never>>`; T03 test checks `bad_target` in `routeCommand` and T04 test checks `symbolic_link` from `runHostCommand`.
- Status: answered

Answer: a. The result of `runHostCommand` has the union of the refusal reasons of the route, not `string`. Each `switch` of a caller handles `failure` already or gets that case.

## Q-208 The failure message texts of parseSshTarget and routeCommand bad_target are not given

- Task: M3-S13-T03
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T03 steps 1 to 3 and check warning failure-text
- Quote: "A bad target of a stored record gives `failure(\"bad_target\", ...)`."
- Problem: The step gives an ellipsis instead of the message, and `parseSshTarget` also gives `bad_target` without a message text. `checkNewHost` must keep the existing HST-2 test, which requires the message to contain `the target "<target>"`, `nonempty` and `hyphen`.
- Options: (a) give one exact sentence for `parseSshTarget` and use it for `checkNewHost` `target_not_valid`, keeping those words; (b) give different sentences for `bad_target` and `target_not_valid`.
- Proposal: a with `the target "<target>" is not valid: it must be nonempty, must not start with a hyphen and must match the SSH target pattern`, because one text serves both callers and keeps the existing test's words.
- Evidence: `check-warnings` reports `failure-text` on T03 step 3; `src/controller/hosts/host-values.test.ts` HST-2 expects `the target`, `nonempty` and `hyphen`.
- Status: answered

Answer: a, with the sentence of the proposal.

## Q-209 openControlDirectory failure message texts are not given

- Task: M3-S13-T04
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T04 step 5 and Gives openControlDirectory
- Quote: "The message has the path and the cause."
- Problem: The card gives a content rule but not the exact sentence for each of `symbolic_link`, `wrong_owner`, `wrong_mode`, `not_a_directory` and `no_permission`. The result reaches a person as the reason that `ssh` did not start.
- Options: (a) give one exact sentence per reason, for example `<path> is a symbolic link.`, `<path> has a different owner.`, `<path> has permissions that are too open.`, `<path> is not a directory.`, `No permission to examine <path>.`; (b) reuse the messages of `directories.ts` where they exist and add the missing two.
- Proposal: a, because all five reasons are separate and each message names the path and the cause in the same form.
- Evidence: `src/controller/installation/directories.ts` has `No permission to make <path>.` and `<path> is not a directory.`; no source gives messages for the three new reasons.
- Status: answered

Answer: a, with the five sentences of the proposal.

## Q-210 The path_too_long message of controlPath is not given

- Task: M3-S13-T05
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T05 step 2 and Gives controlPath
- Quote: "A path above 90 bytes gives `path_too_long`: `ssh` adds up to 17 characters while it makes the socket, and the system permits 108 bytes."
- Problem: The failure reason is fixed but no message text is given, and the message is shown when a host cannot use its control socket.
- Options: (a) give the sentence `<directory> is too long for a control socket; the control path must be at most 90 bytes.`; (b) give the length and the limit in another fixed sentence.
- Proposal: a, because it states the path, the 90-byte rule and the reason of the limit from TRN-16/step 2.
- Evidence: T05 step 2 gives the limit and reason but no message; no specification text gives an error sentence.
- Status: answered

Answer: a, with the sentence of the proposal.

## Q-211 WaitQueue interrupted message and the <limit> placeholder are not fixed

- Task: M3-S13-T06
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T06 steps 2 and 3
- Quote: "After `waitLimitMs`, end the wait with `unknown(\"timeout\", \"<limit> commands run on the host. This command was not sent.\")`." and "If the signal aborts during the wait, end the wait immediately with `unknown(\"interrupted\", ...)`."
- Problem: Step 2 has the placeholder `<limit>` rather than saying whether it is the constructor's numeric limit, and step 3 has no message text at all. Tests check only the cause, so implementations can choose incompatible person-facing texts.
- Options: (a) state that `<limit>` is the number `limit` of the `WaitQueue` and give the interrupted message as `The wait ended. This command was not sent.`; (b) use `CAUSE_TEXT.interrupted` (`Cancelled command`) for the interrupted message.
- Proposal: a, because both wait failures tell the person the same fact that TRN-53 guarantees, and the timeout message already says it.
- Evidence: step 2 and 3; `src/shared/outcome.ts` defines `CAUSE_TEXT.interrupted = "Cancelled command"` but the card does not require it.
- Status: answered

Answer: a, with the two texts of the proposal. `<limit>` is the number `limit` of the queue.

## Q-212 openSlots has no result for parseSshTarget or controlPath failure and no user id

- Task: M3-S13-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T08 step 2 and Gives openSlots
- Quote: "It first calls `parseSshTarget` and `openControlDirectory`. A `failure` of the second one gives `directory_not_safe`."
- Problem: `openSlots` returns only `"login_failed" | "directory_not_safe"`, but `parseSshTarget` can fail with `bad_target` and `controlPath` can fail with `path_too_long`. The step does not map those failures and does not give the `userId` argument of `openControlDirectory` or the message of `directory_not_safe`.
- Options: (a) add `"bad_target"` and `"path_too_long"` to the result reasons of `openSlots` and return their messages unchanged; (b) map both to `login_failed` with their messages; also state `openControlDirectory(directory, process.getuid())` as in T04 step 5.
- Proposal: a, because the caller needs to distinguish an unsafe directory from an invalid target or an overlength path; also pass `process.getuid()` and use the message of `openControlDirectory` for `directory_not_safe`.
- Evidence: Gives `openSlots(...): Promise<Outcome<number, "login_failed" | "directory_not_safe">>`; T03 gives `parseSshTarget: Outcome<string,"bad_target">`, T05 gives `controlPath: Outcome<string,"path_too_long">`, T04 step 5 uses `process.getuid()`.
- Status: answered

Answer: a. The reasons of `openSlots` are `login_failed`, `directory_not_safe`, `bad_target` and `path_too_long`, each with the message of its source. It calls `openControlDirectory` with `process.getuid()`.

## Q-213 The usage failure text for an invalid --workspaces value is not given

- Task: M3-S13-T08b
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T08b step 2
- Quote: "`--workspaces` takes an integer from 1 to 100, the limit of the workspace maximum. The default is 8. Another value is a usage failure."
- Problem: `CommandSpec.validate` returns a string that the CLI prints as the usage failure, but the card does not give that string. A person who types `--workspaces 0` sees it.
- Options: (a) give the exact sentence `--workspaces must be an integer from 1 to 100.`; (b) reuse the maximum sentence of `HostRefusal`: `the maximum <n> is not an integer from 1 to 100`.
- Proposal: a, because it names the option the person typed rather than a host setting.
- Evidence: M3-S2-T01 step 2 passes the text of `validate` as the usage failure; `src/controller/hosts/host-values.ts` has the maximum sentence for `host set`.
- Status: answered

Answer: a.

## Q-214 T09 step 4 changes manamurl status, but status.ts is not in Files

- Task: M3-S13-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T09 step 4 and Files
- Quote: "In the CLI, `manamurl status` and `manamurl host add` print `Run: <hint>` on standard error for a host with a hint, one time for each host. Put this into the function of `host.ts` that prints a host."
- Problem: `manamurl status` is implemented in `src/cli/commands/status.ts` (M3-S2-T02), which is not in T09 Files, and no function of `host.ts` is named by M3-S2-T02 or M3-S2-T06b as the shared host printer. Without changing `status.ts` the test `manamurl status prints Run: ...` cannot pass.
- Options: (a) add `src/cli/commands/status.ts` to T09 Files and have it call an exported host-printing function of `host.ts` that prints `Run: <hint>`; (b) let `status.ts` print the hint itself from the HostView and keep host.ts for host add.
- Proposal: a, because step 4 asks for one printing function and `status.ts` owns the status table rows.
- Evidence: M3-S2-T02 creates `status.ts`; M3-S2-T06b creates `host.ts` without changing `status.ts`; T09 Files lists `host.ts` but not `status.ts`.
- Status: answered

Answer: a. T09 can change `src/cli/commands/status.ts` also. `host.ts` exports the function that prints the hint, and `status.ts` calls it.

## Q-215 Acceptance count of T09 is 16, but after T02b and T09 the files have 17 tests

- Task: M3-S13-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T09 Acceptance and Tests
- Quote: "Expected: `16 pass`, `0 fail`; `6 pass`, `0 fail`; exit code 0."
- Problem: `host-service.test.ts` has 11 tests now, T02b adds one and T09 adds one (13); `src/cli/commands/host-login.test.ts` has 3 tests from T08b and T09 adds one (4). The sum is 17, not 16, and tests must not be deleted.
- Options: (a) change the expected count to 17; (b) name the test that is merged or removed.
- Proposal: a, because the two new rows are required and no row says a test is removed.
- Evidence: current `bun test src/controller/hosts/host-service.test.ts` prints 11 pass; T02b adds 1 and T09 adds 1; T08b creates 3 tests in cli host-login.test.ts and T09 adds 1.
- Status: answered

Answer: a: 17. See the answer to question 2 of this preparation: `0 fail` and each test of the card decide.

## Q-216 The output texts of a successful host login probe and a failed check are not given

- Task: M3-S13-T09
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T09 steps 5 and 6
- Quote: "Print `<host> is online` and the engine with its version." and "If a check of the probe fails, print its cause and end with the exit code 1."
- Problem: The card gives no line format for the engine and its version, no wording for the probe check result, and no prefix for the cause. The HST-38 test checks only exit code and status, so different implementations would print different text.
- Options: (a) one line `<host> is online with <engine> <version>.` and for a failed check the line `Cause: <cause>`; (b) two lines `<host> is online` and `Engine: <engine> <version>`, with `Cause: <cause>` for a failed check.
- Proposal: b, because the host view in `host-service.ts` already shows the engine as `<kind> <version>` and the card already uses two facts; a failed check uses the CLI cause form `Cause: <cause>`.
- Evidence: `src/controller/hosts/host-service.ts` `viewOf` builds the engine text as `${facts.engine.kind} ${facts.engine.version.value}`; M3-S2-T04 prints `Cause: <cause>` for a failure.
- Status: answered

Answer: b.

## Q-217 The synthetic SavedWork and SnapshotReport of a head-only lost workspace are not complete

- Task: M3-S13-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T10 step 6
- Quote: "The `savedWork` for `makeRemovalRecord` then has a report with `result: \"incomplete\"`, this commit as `head` and `snapshot`, `index: null`, and the one reference."
- Problem: `SavedWork` also requires `mirror`, `prefix` and `at`, and `SnapshotReport` requires `branch`, `omitted`, `ignored`, `nested`, `lfs` and the `name` of its one reference; the card gives none of these values. The schema cannot be built without choosing them.
- Options: (a) give the values: `mirror` from `controllerFiles(deps.dirs).mirror(project)`, `prefix` = `refs/manamurl/<id>/`, `at` = `deps.clock.now()`, report `{ result: "incomplete", branch: null, head: commit, snapshot: commit, index: null, refs: [{ name: "snapshot", commit }], omitted: [], ignored: { paths: [], more: 0, bytes: 0 }, nested: [], lfs: [] }`; (b) another fixed set of values.
- Proposal: a, because these are the empty/default values of the schema and only `refs: [{ name: "snapshot", commit }]` describes the new snapshot reference.
- Evidence: M3-S11-T01 SnapshotReport fields and M3-S11-T02c SavedWork fields; T10 step 6 names only result, head, snapshot, index and the reference.
- Status: answered

Answer: a.

## Q-218 T12 step 2 cannot abort a stop or removal in progress from lost-host.ts

- Task: M3-S13-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T12 step 2 and Files
- Quote: "A stop, a start or a removal in progress ends first: its engine command gets the abort signal of `WorkspaceLocks` and gives `unknown`."
- Problem: `WorkspaceLocks.abort` only aborts the signal of the lock's `work` callback. The M3-S12 removal and M2 stop sequences are not specified to pass that signal to an `abortableEngine`, and T12 Files changes only `src/controller/hosts/lost-host.ts` and its test. The test `HST-66: a removal that was in progress does not continue` holds `volume rm`, so without changing the removal/stop code the hold never ends and the lock cannot be taken.
- Options: (a) add the removal/stop files (for example `src/controller/lifecycle/removal/remove-workspace.ts`, `delete-objects.ts`, `stop.ts`) to T12 Files and make their engine commands use `abortableEngine` with the lock signal; (b) change the test and step so that an in-progress operation is waited for instead of aborted.
- Proposal: a, because the test holds `volume rm` and requires the workspace to become adopted with no new `rm`, which needs the held command to end from the lock signal before the record write.
- Evidence: `src/controller/lifecycle/stop.ts` passes no signal to `stopContainers`; M3-S12-T01b step 2 only says "Do all other work in runControlled with the sequence removal"; no M3-S12 step mentions `abortableEngine`.
- Status: answered

Answer: a, and `lost-host.ts` takes the lock only after the held command ended. T12 can change the files of the removal and of the stop that start an engine command, only to use `abortableEngine` with the signal of the lock. An aborted command gives `unknown`, thus the record keeps what is not known.

## Q-219 `manamurl ls` cannot show the word adopted before M4-S13

- Task: M3-S13-T12
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T12 test HST-66 and M3-S13-T14 steps 4 and 5; docs/specs/workspaces/lifecycle.md LFC-52 and LFC-59; docs/build/m2-workspace/sprint-07.md Carried
- Quote: "`manamurl ls` prints the two workspaces with the word `adopted`."
- Problem: LFC-52 (the word "adopted" in the two clients) is carried in M2-S7 to M4-S13, M3-S2-T08b `ls` prints STATE from `shown.state` without `adopted`, and the `Workspace` API type has no adopted field; T12 and T14 Files do not include the CLI ls or state code. HST-66 and LFC-59 say the word adopted, so the card and the carried plan disagree.
- Options: (a) add the CLI/state files (`src/cli/commands/workspaces.ts`, `src/controller/server-interface/state.ts`, `src/shared/api/state.ts`) to T12 and print adopted now, and drop LFC-52 from the M4-S13 carrier; (b) keep LFC-52 at M4-S13 and change T12's test to assert `lifecycle.adopted: true` in the store and unchanged engine objects, and change T14 step 5 to check the adopted field rather than the word.
- Proposal: b, because the M2-S7 Carried table explicitly puts the CLI/window word at M4-S13 while M3-S13 still verifies HST-66 through the adopted records and unchanged objects.
- Evidence: M2-S7 Carried row says `LFC-52 ... M4-S13`; M3-S2-T08b says `STATE` is field `shown`; M3-S1-T10 step 5 sets `shown` from `shown.state`; `src/shared/shown-state.ts` has `adopted` only as a boolean in ShownState.
- Status: answered

Answer: b. The test HST-66 asserts `lifecycle.adopted: true` in the store, and unchanged objects on the engine. M4-S13 gives the word to the two clients. T14 step 5 prints the workspaces and examines the same field.

## Q-220 Adding an SSH host for a same-machine test server conflicts with HST-52 same_engine

- Task: M3-S13-T12
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T12 step 4, M3-S13-T13 step 1, M3-S13-T08b test TRN-20 and M3-S13-T09 test HST-38; docs/specs/hosts/hosts.md section 4.2 and HST-52; src/controller/hosts/examination.ts
- Quote: "call `serveTarget`, start a test server with its own directory and port, add it as a host and make two workspaces on it."
- Problem: The test SSH server is on the same machine and uses the same rootless Podman storage as the controller's `local` host. `serveTarget` waits until the local host is online, which makes `examineHost` write the host mark, and a second host record that reads the same mark gets `failure("same_engine", ...)`. The tests in T08b, T09, T12 and T13 therefore cannot add the SSH host on the same engine.
- Options: (a) give the test SSH server its own engine storage (for example a different `HOME`/`XDG_DATA_HOME` in the ssh session) so the host mark differs; (b) for an SSH target, use the target controller's `local` host record (its route is the SSH target) and do not add a second host; for local runs start the server with a different storage; (c) change the test to add the host before the local host is examined.
- Proposal: a, because it keeps the host-add, host-login and lost-host steps of the cards and HST-52's same-engine rule without depending on a race.
- Evidence: `src/controller/hosts/examination.ts` refuses `same_engine` for any other record with the same mark; `serveTarget` waits for `hosts.status("local").state === "online"`; `scripts/e2e/sshd-start.sh` runs as the same user and has no separate engine storage.
- Status: answered

Answer: a. An assumption of the orchestrator: HST-52 stays as it is, so the test server needs an engine of its own. Its session gets its own `XDG_DATA_HOME` and `XDG_RUNTIME_DIR` below the directory of `sshd-start.sh`, thus the rootless engine has its own storage and its own host mark. T01 makes this environment. `sshd-stop.sh` removes this storage with the engine, before it removes the directory.

## Q-221 remote-host.test.ts does not say where its SSH target and server come from

- Task: M3-S13-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T13 steps 1, 3 and 4 and Acceptance
- Quote: "In `remote-host.test.ts`, call `serveTarget`, add the host with `manamurl host add <user>@127.0.0.1 --port <port> --logins off`" and "`bun test tests/e2e/remote-host.test.ts`" expects `1 pass`.
- Problem: With no `MANAMURL_E2E_HOSTS`, the target is `podman@local`, which has no `<user>@127.0.0.1` or `<port>`. The card uses `forEachTarget` and the sshd scripts but does not say whether the test always starts its own sshd on a free port, how it chooses the target on `podman@local` and on the SSH target, or how it gets `<port>`. It also does not list `listenOnFreePort` or `openE2eTarget` in Uses.
- Options: (a) the test always starts its own sshd with `MANAMURL_E2E_SSHD_DIR` and a free port from `listenOnFreePort`, uses the printed `<user>@127.0.0.1:<port>` for host add, and uses the `forEachTarget` target only as the engine of the test controller; (b) for an SSH target it adds that target's entry and for a local target it starts its own server.
- Proposal: a, because the test then has one behavior for the standalone command and for both `MANAMURL_E2E_HOSTS` runs, and add `listenOnFreePort` to Uses.
- Evidence: T13 Uses has `forEachTarget` and both sshd scripts but no `listenOnFreePort`; conventions 6.4 says the default target is `podman@local`; T01 and M3-S16 use `listenOnFreePort` with `MANAMURL_E2E_SSHD_PORT`.
- Status: answered

Answer: a. `listenOnFreePort` is one more name of the line `Uses`.

## Q-222 T14 steps need workspace, status, takeover and removal names that Uses does not list

- Task: M3-S13-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-13.md M3-S13-T14 steps 3 to 6 and Uses
- Quote: "Step 3 starts a workspace on the host and prints its commit in the mirror. Step 4 ends the server, waits for `offline`, and runs `manamurl host lost` with the answer `y`. Step 5 starts the server again and prints `manamurl ls` with the word `adopted`. Step 6 does a takeover, removes the workspace and prints the empty engine lists."
- Problem: The demo script needs `manamurl new`, `manamurl status`, `manamurl rm` and `manamurl removed`, a way to read the mirror commit, a controller or helper for the takeover (the CLI `takeover` is M5-S3), and an engine list; none of these names are in Uses. `manamurl host lost` and `host login` are present, but they are not enough for the steps.
- Options: (a) add the needed names to Uses: `manamurl new`, `manamurl status`, `manamurl rm`, `manamurl removed`, `serveTarget`, `planTakeover`, `takeOver`, `fetchWorkspaceHead` (or `runGit`) and `manamurl takeover` if it exists; (b) rewrite steps 3 and 6 to use only already listed names and give the exact function names.
- Proposal: a, because these are the existing commands and functions of M3-S2, M3-S9, M3-S11 and M2-S9 and the script must use real product calls; also state the helper that executes each step.
- Evidence: T14 Uses lists only `m3.sh`, sshd scripts, `manamurl host login`, `manamurl host lost`, `manamurl ls`, `runWithAnswer` and `manamurl host add`; M2-S9 says `manamurl takeover` is M5-S3; M3-S12-T13 Uses lists `manamurl new`, `manamurl status`, `manamurl rm`, `manamurl removed`.
- Status: answered

Answer: a. The script uses the product commands `manamurl new`, `status`, `rm` and `removed`, and `planTakeover` and `takeOver` for the takeover, because `manamurl takeover` comes in M5-S3. It invents no command.

## Q-223 The Docker volume location changes DockerRootDir and its test is not in Files

- Task: M3-S14-T01
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-14.md M3-S14-T01 step 3 and the first test row; docs/build/m1-hosts/sprint-02.md M1-S2-T02 step 5; `src/controller/hosts/engine-facts.ts` and `src/controller/hosts/engine-facts.test.ts`
- Quote: "The volume location is `DockerRootDir` with `/volumes` after it." (T01 step 3) against "The volume location is `DockerRootDir`." (M1-S2-T02 step 5)
- Problem: The source of `dockerFacts` and the existing test `HST-16: Podman and Docker answers give the same facts` expect `volumeLocation` to equal `DockerRootDir` (`/var/lib/docker`), but T01 requires `DockerRootDir` with `/volumes` and its Files line does not name `src/controller/hosts/engine-facts.test.ts`. Changing the behavior as T01 says would fail that existing test in `bun run check`.
- Options: (a) keep the source behavior, correct T01 step 3 and the test row to `DockerRootDir` (b) append `/volumes` and add `src/controller/hosts/engine-facts.test.ts` to T01 Files, changing its Docker expectation to `/var/lib/docker/volumes`
- Proposal: b, because Docker keeps named volumes below `DockerRootDir/volumes` and T01 deliberately names that value; the existing test must then be allowed to change with it.
- Evidence: `grep -n "volumeLocation" src/controller/hosts/engine-facts.ts src/controller/hosts/engine-facts.test.ts` gives line 170 (`readString(info, ["DockerRootDir"], ...)`) and the expectation `value: "/var/lib/docker"` at line 139.
- Status: answered

Answer: a. The value has one use, the read of the free space (docs/specs/hosts/hosts.md). A rootful Docker makes its directory with the mode 0710 of root, so a user of the group `docker` can read the free space of `DockerRootDir` and not of a directory below it. The two are on one file system, unless a person mounts a different one on `volumes`. The step 3 and the test row of M3-S14-T01 have this value now. An assumption of the orchestrator, from the usual mode of this directory: T01 examines the read with the real Docker.

## Q-224 `--pull=never` needs the e2e-target option list, which is not in Files

- Task: M3-S14-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-14.md M3-S14-T03 step 2, test `ISO-16 ISO-17`, and Files; `src/testing/e2e-target.ts` and `src/testing/e2e-target.test.ts`
- Quote: "Give `--pull=never` in `renderCreateArgs`, so that no engine contacts a registry by itself." and "with `engine: "docker"` in `facts` has ... and the word `--pull=never`."
- Problem: `renderCreateArgs` is used by `checkContainerCleanupTargeting` with Podman facts, and `containerName` in `e2e-target.ts` does not know `--pull=never`: it returns `undefined` for any `--pull=...` create command, so the target cleanup misses the containers, and the existing `e2e-target.test.ts` fails when the option is added for both engines. The same pattern was already answered as Q-201 (an option that is not in the list ends the parse). Neither `src/testing/e2e-target.ts` nor its test is in T03 Files.
- Options: (a) add `src/testing/e2e-target.ts` and `src/testing/e2e-target.test.ts` to T03 Files, add `--pull` to the container value-option list in `e2e-target.ts`, and add a case for it in the test (b) add `--pull=never` only for Docker and still add the parser and test because Docker cleanup parses Docker create commands (c) leave `renderCreateArgs` unchanged and make only the Docker container tests pass without it
- Proposal: a, because the card says no engine contacts a registry by itself, so the option belongs to both engines, and Q-201 already settled that the test target parser and its test must learn every product option.
- Evidence: `src/testing/e2e-target.ts` lines 88-115 list `CONTAINER_VALUE_OPTIONS` without `--pull`, and `containerName` returns `undefined` for `--pull=never` (line 179); `src/testing/e2e-target.test.ts` line 211 uses Podman facts with `renderCreateArgs` and expects the parsed names.
- Status: answered

Answer: a, as in Q-201. T03 can change `src/testing/e2e-target.ts` (only the option list) and `src/testing/e2e-target.test.ts` (one more case).

## Q-225 The demo-m3-s14 nested step needs a nested workspace, which startScriptedWorkspace cannot make

- Task: M3-S14-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-14.md M3-S14-T11 step 4 (Step 4 of the script) and Uses; `src/testing/scripted-workspace.ts` M3-S3-T03 and `src/shared/project-settings.ts`
- Quote: "Step 4 of the script runs a nested container and prints the user identifier of its process on the host." and `startScriptedWorkspace(target, options: { prompt: string; name?: string })`
- Problem: A nested container needs a workspace whose start setting `nested` is `true`, whose project default is `false`, and `startScriptedWorkspace` has no option to request `nested` and only starts a workspace on the default project. The nested setup needs the helpers `makeLinkedWorkspace(..., { nestedEngine: true })`, `ensureEngineImage`, `createEngineContainer`, `createImageBuilder`, `targetBuildSettings`, `readEngineFacts`, `readSystemFacts`, `known`, and `requestRead` (as in M2-S10-T11), which do not fit in the 12-entry `Uses` limit together with the existing entries of this card.
- Options: (a) make T11 use a nested workspace through a small helper or through the existing `makeLinkedWorkspace`/`ensureEngineImage`/`createEngineContainer` path, allowing the necessary `Uses` entries by dropping unused `scripts/e2e/sshd-start.sh` and `parseTestTargets` and adding the nested helpers; (b) give `startScriptedWorkspace` a `nested` option in M3-S3-T03 and let T11 call it; (c) have the demo start the workspace with `manamurl` and `--containers` after setting the project setting.
- Proposal: b, because it keeps the demonstration on the `manamurl` command and `startScriptedWorkspace` remains the test helper that starts a workspace; it is one option more in M3-S3-T03 and requires no nested-engine setup in the demo.
- Evidence: `src/shared/project-settings.ts` sets the default of `nested` to `false`; `src/testing/scripted-workspace.ts` does not exist yet, and its card M3-S3-T03 gives only `{ prompt, name? }`; the nested setup plus the existing entries exceeded the 12-entry Uses limit (`plan.py check`: 14 entries in Uses, the maximum is 12).
- Status: answered

Answer: b. `startScriptedWorkspace` of M3-S3-T03 gets the option `nested?: boolean`, which goes into the start values of the workspace. Its default is the setting of the project. M3-S14-T11 gives `nested: true`.

## Q-226 M3-S7-T02: extending LoginRecord breaks earlier tests that Files does not name

- Task: M3-S7-T02
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T02 line Files and step 1; src/controller/data-model/credential-records.test.ts and src/controller/data-model/remove-others.test.ts
- Quote: "In `credentials.ts` of the records, extend the schema of `loginKind` to `LoginRecord`. The new fields `group`, `account`, `without`, `gitOnly`, `git` and `at` have no private value."
- Problem: The source `loginSchema` is strict and the two existing test files construct login records without the new required fields, so both fail after the schema changes. Both files are outside the card's Files line.
- Options: (a) allow M3-S7-T02 to change `src/controller/data-model/credential-records.test.ts` and `src/controller/data-model/remove-others.test.ts` only to give the new required fields of their login fixtures (b) make the new fields optional in the schema (c) another owner decision
- Proposal: a, because the card's Gives makes the fields required in `LoginRecord` and the fixtures must match it; no assertion changes.
- Evidence: `src/shared/records/credentials.ts` line 13 uses `z.strictObject`; the fixtures are at `credential-records.test.ts:54-63` and `remove-others.test.ts:356-364`.
- Status: answered

Answer: a.

## Q-227 M3-S7-T02: save and removeLogin have no exact failure messages or rule for a partial change

- Task: M3-S7-T02
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T02 steps 4 and 5 and the Gives of `CredentialStore`
- Quote: "`save` writes the values first and then the record." / "`removeLogin` removes the record first and then the values."
- Problem: `CredentialRefusal` includes `not_readable`, `not_writable` and `store_refused`, but the card gives no message text for the failures of `save` and `removeLogin` and does not say what result follows when the first write succeeds and the second fails.
- Options: (a) propagate the message of the underlying `PrivateValues` or `Store` failure; if the record write fails after the values write, try to delete the written login value and give `failure("store_refused", <store message>)`; if the value delete fails after the record delete, give `failure("not_writable", <value message>)` (b) propagate the messages and leave the successful first half as it is (c) another owner decision
- Proposal: a, because it gives the exact message from the source that failed and does not leave an unused private value behind a failed save.
- Evidence: `src/controller/components/private-values.ts` and `src/controller/store/store.ts` carry their own messages; the card leaves the mapping to `CredentialRefusal` open.
- Status: answered

Answer: a. If the deletion of the values fails also, the result stays the first failure, and the log has the second one without a value.

## Q-228 M3-S7-T03: loginViews has no field mapping and no answer for an unreadable key file

- Task: M3-S7-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T03 step 3 and the Gives of `loginViews`
- Quote: "Export `loginViews`: one entry for each stored login, and one for each stored key with the provider as `id`, `group` `models`, `use` `key` and `signedIn` `true`."
- Problem: `Login` has `use`, `signedIn`, `harnesses`, `projects`, `at`, `expiresAt`, `account`, `problem` and `copies`, but the card does not say which values a stored login entry gets for `use`, `signedIn` and the absent optional fields, nor what list `loginViews` returns when `keys.names()` gives `failure("not_readable")` and number and identifiers of keys are unknown.
- Options: (a) for a stored login set `use: "login"`, `signedIn: true`, copy `name`, `group`, `account`, `at`, `expiresAt`, `harnesses`, `projects`, and compute `copies`; when `keys.names()` fails return the login entries plus one key entry with id `keys` and `problem` `The key file is not readable.` (b) when `keys.names()` fails return only the login entries with no key entry and set `problem` on the login entries (c) another owner decision
- Proposal: a, because the view must show the `problem` `The key file is not readable.` and `Login` requires a non-empty id for an entry.
- Evidence: `Login` in table 16 of docs/specs/interfaces/server-interface.md; `keys.names()` in the Gives of T02 returns only names or `not_readable`.
- Status: answered

Answer: a.

## Q-229 M3-S7-T03: login.token has no exact method what or failure messages

- Task: M3-S7-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T03 steps 1 and 4
- Quote: "define `login.token` with `defineMethod`, the class `record` and the result `Login`." / "An empty token or a token with a line feed gives `parameter-not-valid`. An unknown provider gives `object-not-known`."
- Problem: `defineMethod` requires `what` and the handler failures need message texts, but the card gives none and no requirement or source file decides them for `login.token`.
- Options: (a) `what`: `The key was not stored.`; messages: `The token is empty or has a line feed.`, `The provider is not known.`, `The key file is not readable.`, `The key file is not writable.` (b) another exact set
- Proposal: a, because these sentences name the input or file that refused and match the message forms of the other server methods.
- Evidence: `MethodDefinition` in the Gives of M3-S1-T03 and M3-S1-T04 has required `what`; T03 step 4 names the reasons only.
- Status: answered

Answer: a.

## Q-230 M3-S7-T04: typed account and signIn elements break an earlier definition fixture

- Task: M3-S7-T04
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04 line Files and step 1; src/controller/data-model/harness-file.test.ts
- Quote: "In `harness-definition.ts`, give the elements a form ...: `accounts` is a map from a provider identifier to an `AccountElement`, and \"signIn\" is a map from a provider identifier to a `SignInElement`."
- Problem: The existing test `DAT-36: a definition with each name of table 10 is accepted` uses `accounts: { alpha: { token: "one" } }` and `signIn: { url: "https://login.example.test" }`, which the new schemas refuse because they lack `needsRefresh` and `command`. That test file is not in the card's Files line.
- Options: (a) allow M3-S7-T04 to change `src/controller/data-model/harness-file.test.ts` only to replace the two fixture objects with valid `AccountElement` and `SignInElement` values (b) make the new fields optional (c) another owner decision
- Proposal: a, because the card gives both new element types with required fields and T04's own test requires `needsRefresh` to be required.
- Evidence: `src/controller/data-model/harness-file.test.ts:33` and `:37`; `src/shared/harness-definition.ts:29` and `:33` currently use `z.record(z.string(), z.unknown())`.
- Status: answered

Answer: a.

## Q-231 M3-S7-T04: the sign-in script has no exit code after `sign-in refused`

- Task: M3-S7-T04
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04 step 6; M3-S7-T13 step 2
- Quote: "It prints `signed in` or `sign-in refused`." / "`manamurl login <provider>` ... sends `login.save` ... after the program of the room ended with 0. Else it sends `login.close` and exits with 1."
- Problem: Step 6 gives the two printed words but not the exit code of the script on a refused sign-in; T13 decides between saving and closing from that exit code, so the script cannot be written without a choice.
- Options: (a) the script exits with 0 after `signed in` and with 1 after `sign-in refused` (b) the script exits with 0 in both cases and the CLI uses the printed text (c) another owner decision
- Proposal: a, because the shell's `curl -s -f` failure naturally sets a nonzero status and T13 already keys the next step on exit code 0.
- Evidence: T04 step 6 names only the two printed texts; T13 step 2 uses the exit code of the room program.
- Status: answered

Answer: a.

## Q-232 M3-S7-T04b: RoomRefusal reasons and close failures have no mapping or message texts

- Task: M3-S7-T04b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04b Gives `RoomRefusal`, steps 1 to 7 and Done when
- Quote: "`type RoomRefusal = \"host_not_online\" | \"no_image\" | \"not_started\"`" / "`close` ends the link and removes the container, the gate and the network."
- Problem: The card gives the three refusal reasons but does not say which failure of the host, images or container maps to each one, and gives no message text for them or for a `failure`/`unknown` of `close` and `removeOld`.
- Options: (a) a host lookup failure or unknown gives `host_not_online` with `The host is not online.`; a `harnessImages` failure gives `no_image` with its message; a failed container start gives `not_started` with its message; `close`/`removeOld` propagate the engine failure or unknown and add the path or object name to `cause` (b) another exact set
- Proposal: a, because the first two messages already exist in the source lifecycle (`hostNotOnline` in `src/controller/lifecycle/open-lifecycle.ts`) and `harnessImages` already carries its message.
- Evidence: `harnessImages` Gives in T03c returns `failure("no_image", <its message>)`; the RoomRefusal type is in T04b without a step that maps it.
- Status: answered

Answer: a.

## Q-233 M3-S7-T04c: the five login methods have no exact what, messages or error-code map

- Task: M3-S7-T04c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04c steps 1, 2, 3, 4 and 6
- Quote: "define the five methods with `defineMethod`." / "An absent access token, or a value that is not a text, gives `bad_file`."
- Problem: `defineMethod` requires `what`; the card gives neither `what` texts nor failure messages for the five methods, the message of `readAccountFile`'s `bad_file`, or the maps for `person_only` and `CredentialRefusal` in `login.save`.
- Options: (a) `what` texts `The room was not opened.`, `The text was not sent.`, `The files were not read.`, `The login was not saved.`, `The room was not closed.`; `readAccountFile` message `The account file is not complete.`; map `not_readable` to `file-not-readable`, `not_writable` to `file-not-writable`, `store_refused` to `store-not-writable`, `person_only` to `state-not-permitted` (b) another exact set
- Proposal: a, because it follows the existing code map of M2-S6 and the code names in T04c step 6.
- Evidence: `MethodDefinition` requires `what`; T04c step 6 maps only `bad_file`, an absent file, `no_sign_in` and `no_link`.
- Status: answered

Answer: a, with one change: `person_only` gives `internal-error`, as in the other cards of M3: a call of the server always comes from the person.

## Q-234 M3-S7-T04c: login.save ignores its files list and saveAccount leaves record defaults open

- Task: M3-S7-T04c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04c steps 3, 5 and 6
- Quote: "`login.save({ room: string; name: string; files: string[]; projects: string[] | \"all\" }): Login`" / "`saveAccount` ... calls `save` of `CredentialStore` with the provider identifier as the login identifier ... `group` `models`, `projects` `all` and the harnesses whose `accounts` has the provider."
- Problem: Step 6 reads only the one account file and never says what the `files` parameter does, what `login.found` uses for file sizes, or which `name`, `without` and `gitOnly` values `saveAccount` stores when `name` is absent and the record requires all three.
- Options: (a) `files` is only the list of file paths from `login.found` that must be in the room before save (the account path must be one); `name` defaults to the provider identifier; `without` is `[]` and `gitOnly` `false`; `login.found` reads sizes with `exec` `stat -c %s` (b) another exact behavior
- Proposal: a, because it uses the server-interface parameter and produces every required field of `NewLogin` without a second value.
- Evidence: `NewLogin` in T02 requires `name`, `without` and `gitOnly`; T04c step 3 mentions only paths and sizes; T04c step 6 does not mention `files`.
- Status: answered

Answer: a. A path in `files` that is not in the room gives `parameter-not-valid`, and an empty `files` is permitted (see question 31 of this preparation).

## Q-235 M3-S7-T05: buildHarnessEnvironment has no result for an absent key or an unreadable login value

- Task: M3-S7-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T05 step 6 and the Gives of `buildHarnessEnvironment`
- Quote: "In `buildHarnessEnvironment`, use the function with the names of `keys.names()` in the place of the selection by name. `hasAccountToken` is `true` if one entry comes from a login."
- Problem: The card does not say what `buildHarnessEnvironment` returns when a selected key name is absent from `keys.get`, when `values(loginId)` gives `failure("not_readable")`, or when a selected login has no `accessToken`; it also does not say whether `hasAccountToken` requires a token value or only a login entry.
- Options: (a) an absent key is omitted; `failure("not_readable")` of `values` goes back as `failure("not_readable", <its message>)`; a login entry with no `accessToken` is omitted; `hasAccountToken` is `true` only when an environment variable was filled from a login (b) another exact behavior
- Proposal: a, because T03b already says an absent key is an absent variable and a not-readable file must not become an empty environment.
- Evidence: `KeyStore.get` returns `Found<Secret>`; `CredentialStore.values` returns `Outcome<Found<LoginValues>, "not_readable">`; step 6 stops at the empty-credential refusal.
- Status: answered

Answer: a.

## Q-236 M3-S7-T06: makeWorkspaceCopy has no message text for bad_file

- Task: M3-S7-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T06 step 1
- Quote: "Without `file` in the element, or without an access token in the values, it gives `[]` or `failure(\"bad_file\", ...)`."
- Problem: The failure reason `bad_file` needs a message and no requirement or source file decides it; the sentence also does not say which of the two conditions gives the empty list and which gives the failure.
- Options: (a) without `file` gives `success([])`; without an access token gives `failure("bad_file", "The login has no access token.")` (b) another exact pair
- Proposal: a, because the order of the two conditions matches the two results and the message names the missing value for a person.
- Evidence: `Outcome<LoginCopy[], "bad_file">` in Gives; `failure` requires a message; T04c's `readAccountFile` uses the same reason for an incomplete file.
- Status: answered

Answer: a.

## Q-237 M3-S7-T06: the expiry field has no unit for a workspace copy

- Task: M3-S7-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T06 step 2, M3-S7-T04 `AccountElement`, and M3-S7-T01 step 5
- Quote: "`content` is a new JSON object with only the fields that `file.fields` names: ... the expiration time and the account if they are known."
- Problem: T01 finds `expiresUnit` (`ms` or `s`) and T04c reads an expiry below 10^11 as seconds, but `AccountElement.file` has no `expiresUnit` field and `LoginRecord.expiresAt` has no stated unit, so `makeWorkspaceCopy` cannot know whether to write milliseconds or seconds for a harness that expects seconds.
- Options: (a) add `expiresUnit?: "ms" | "s"` to `AccountElement.file` (Gives of T04), set it in the Claude definition from `credentialFields.expiresUnit`, store `LoginRecord.expiresAt` in milliseconds, and convert in `makeWorkspaceCopy` to the field's unit (b) declare that every workspace copy writes milliseconds and remove the `expiresUnit` conversion (c) another owner decision
- Proposal: a, because T01 already records the unit as a fact and T04c already normalizes the stored time to milliseconds by threshold.
- Evidence: `credentialFields` in T01 has `expiresUnit`; `AccountElement` in T04 has only `fields: { access, refresh?, expires?, account? }`.
- Status: answered

Answer: a. `expiresUnit` is an optional field of `file` in `AccountElement` (M3-S7-T04). `LoginRecord.expiresAt` is in milliseconds.

## Q-238 M3-S7-T07: not_permitted and bad_target have no exact message texts

- Task: M3-S7-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T07 steps 3 and 5 and Done when
- Quote: "An empty `controller`, an empty `revision` or a different controller than `owner` gives `failure(\"not_permitted\", ...)`." / "If the file is not a JSON object, change nothing and give `failure(\"bad_target\", <path>)`."
- Problem: The card gives no message text for any `not_permitted` failure, no exact form of the `bad_target` message, and no reason or message when an existing entry file cannot be read (its Done when only says it is a failure).
- Options: (a) `failure("not_permitted", "The login request is not for this workspace.")`; `failure("bad_target", `${path} is not a JSON object.`)`; a file that `openInside` refuses gives `failure("not_permitted", <openInside message>)` and an unreadable existing JSON file gives `failure("bad_target", <the message of openInside>)` (b) another exact set
- Proposal: a, because LNK-30 only requires refusal and the message names the path or the scope check, in the form of the source `openInside` messages.
- Evidence: T07 step 3 uses `...`; step 5 writes a placeholder `<path>`; `installLogins` reasons are `not_permitted | bad_target | not_writable`.
- Status: answered

Answer: a.

## Q-239 M3-S7-T07: installLogins has no rule for a failed git setting, a failed removal or an absent owner

- Task: M3-S7-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T07 steps 7 and 8
- Quote: "With `gitStore`, run `git config --global credential.helper store`. If it is `false` and the record has `true`, unset it." / "`owner` is the `controllerId` that `owner()` of the `OwnerGate` gives."
- Problem: The card gives no result or message when the git command fails, when `removeCopy` of an omitted copy fails during `installLogins`, or when `owner()` gives `failure`, `unknown` or an absent record.
- Options: (a) a failed git command gives `failure("not_writable", <git error text>)`; a failed removal gives `failure` with the `removeCopy` reason and message and keeps the rest of the list written; an absent owner record or a non-success of `owner()` gives `failure("not_permitted", "The workspace has no ownership record.")` or the failure/unknown of `owner()` unchanged (b) another exact set
- Proposal: a, because a change that cannot complete must fail closed and the removal reason already exists in `removeCopy`.
- Evidence: `OwnerGate.owner()` returns `Promise<Outcome<Found<OwnershipRecord>>>`; `removeCopy` returns `Outcome<true, "bad_target" | "not_writable">`; T07 steps 7 and 8 leave the results open.
- Status: answered

Answer: a. Only an ownership record that was read and that names this controller permits the change. Each other result of `owner()` changes no file.

## Q-240 M3-S7-T08: no_link has no message and the login-copies problem has no fields

- Task: M3-S7-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T08 steps 4 and 5
- Quote: "Without a link it gives `failure(\"no_link\", ...)`." / "It raises the problem `login-copies:<workspace id>` with the cause, and the next step `Start the agent again with: manamurl launch <workspace>`."
- Problem: The card gives no message for `no_link`, and `Problems.raise` needs an `ErrorBody` whose `what`, `code`, `outcome` and `request` are not given; `<workspace>` in the next step is also not decided (identifier or name).
- Options: (a) `failure("no_link", "The workspace has no link.")`; problem uses `code: "login-copies-not-sent"`, `outcome: "failure"`, `what: "The login copies of workspace ${workspaceId} were not sent."`, `cause: { known: true, text: <message of the failure or unknown> }`, `next: "Start the agent again with: manamurl launch ${workspaceName}."`, `request: newRequestId(controller.ids)` (b) another exact set
- Proposal: a, because the message matches the `workspace-no-answer` text of M3-S1-T08b and the CLI selects a workspace by its name.
- Evidence: T08 step 4 has `...`; `Problems.raise(key, error: ErrorBody)` in M0-S4-T08 requires all fields; T08 step 5 writes a placeholder.
- Status: answered

Answer: a.

## Q-241 M3-S7-T08: the copies assertion conflicts with sendLogins and copy records cannot be linked to logins

- Task: M3-S7-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T08 step 4, Gives and test `LGN-13: an empty list of projects gives no copy`
- Quote: "`sendLogins(...): Promise<Outcome<{ copies: number }, ...>>`" / "With `projects` `[]`, `copies` is `[]`. With `all`, it has one entry for each of the two projects."
- Problem: `copies` in the Gives is a number, while the test treats it as a list of two entries for two projects; moreover `LoginPutParams.copies` carries only path, entry, content and revision, so step 4 cannot tell which login identifier each copy belongs to when it writes `credentialCopyKind` records.
- Options: (a) the test means the `copies` array of the `login.put` request for each of two workspaces (empty for `projects: []`, one entry per workspace for `all`), and `sendLogins` keeps its `{ copies: number }` count; for the copy records, `loginListOf` also returns the login identifiers and record revisions for the selected copies (b) change the Gives and test to another shape (c) another owner decision
- Proposal: a, because it keeps the published Gives of `sendLogins` and makes the credential copy records possible; the person can correct the test wording to name the request's `copies`.
- Evidence: `credentialCopyKind` requires `credential` and numeric `revision`; `LoginPutParams.copies[].revision` is a text and has no login identifier.
- Status: answered

Answer: a. The test LGN-13 examines the field `copies` of the `login.put` request of each workspace. `loginListOf` gives also the identifier and the revision of the login of each copy, and `sendLogins` writes the copy records only after a success.

## Q-242 M3-S7-T08b: login.put, login.update and login.out have no exact what, messages or error codes

- Task: M3-S7-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T08b steps 3, 4, 5 and 6
- Quote: "define the three methods with `defineMethod` and the class `record`." / "`use` gives `function-not-available` in this sprint."
- Problem: The card gives no `what` texts or failure messages for the three methods and no error code or result when `login.put` has an unknown `id`, when paths are invalid, when `login.update` or `login.out` has an unknown id, or when `use` is given.
- Options: (a) `what` texts `The login was not stored.`, `The login was not changed.`, `The login was not deleted.`; unknown or invalid `id` gives `object-not-known` with `The login is not known.`; bad path or size gives `parameter-not-valid` with `A file path or size is not permitted.`; `use` gives `function-not-available` with `The use of a login cannot be changed yet.` (b) another exact set
- Proposal: a, because the code names follow the existing server error codes and the sentences say which operation refused.
- Evidence: `MethodDefinition` requires `what`; step 4 names `parameter-not-valid` only; step 5 names only `function-not-available`.
- Status: answered

Answer: a. The person sees the same sentence for an unknown and for a bad identifier.

## Q-243 M3-S7-T08b: sendToAll does not say which sendLogins failures go to waits or how an initial start resends

- Task: M3-S7-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T08b steps 1 and 2
- Quote: "A workspace without a link, or with an `unknown`, goes into `waits` and into a set of the class." / "`onLinkOpen` sends the list again to a workspace of this set, and to each workspace after a start of the controller."
- Problem: `sendLogins` can return `failure("no_link")`, `failure("not_readable")`, `failure("refused")` or `unknown`; the card mentions only "without a link" and `unknown`, leaving the other three results unclear. It also does not say how the controller sends to each workspace after a start, because `onLinkOpen` only fires when a link opens.
- Options: (a) `no_link` and `unknown` go into `waits`; `not_readable` and `refused` go into `waits` too because the next link open may succeed; `onLinkOpen` is registered at start and each workspace that already has an open link gets `sendLogins` once, and a workspace in the set is sent again only when its link opens (b) only `no_link` and `unknown` go into `waits`, and the other failures are only logged (c) another exact decision
- Proposal: a, because LGN-21 says the controller must try on each link presentation and a refusal of one link does not make the next list old.
- Evidence: `sendLogins` Gives has four result reasons; `onLinkOpen` in `src/controller/lifecycle/control.ts` only calls its listener on a status change to `open`.
- Status: answered

Answer: a. `refused` and `not_readable` are also written to the log, one time for each workspace and cause.

## Q-244 M3-S7-T09: removeInstalledCopies leaves the record form, stderr text and time limit open

- Task: M3-S7-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T09 steps 2, 3 and 4
- Quote: "If `left` is empty, delete the record." / "Write each item of `left` as one line to standard error." / "It has a limit of 5000 ms."
- Problem: The card does not say whether deleting the record removes the `.manamurl/login-copies.json` file or writes an empty copy list, what the one stderr line contains, or what result and message follow when the 5000 ms limit is reached.
- Options: (a) delete the record file by unlinking it; stderr line is `<path>: <cause>`; at 5000 ms the stop sequence continues without waiting and writes `The login copies could not all be removed in time.` to stderr; `removeInstalledCopies` returns the `removed` and `left` collected so far (b) another exact set
- Proposal: a, because the record file is absent after an empty list and the line names the copy and cause without a secret; the stop must continue inside its container limit.
- Evidence: `writeCopyRecord` and `removeCopy` have no delete function; T09 Done when requires the removal to end in 5 seconds.
- Status: answered

Answer: a. The stop sequence logs the message also when the container ends.

## Q-245 M3-S7-T10: the two functions of login-look.ts have no names and the log entry has no fields

- Task: M3-S7-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10 step 2 and step 4
- Quote: "In `login-look.ts`, export the two functions." / "In `supervisor.ts`, add the two handlers. Log the paths and never the contents."
- Problem: The Gives line names only the catalog methods `login.look (link)` and `login.changed (link)`, not the two exported functions in `login-look.ts` that `supervisor.ts` must import, and step 4 gives no event, message or code for its log entries.
- Options: (a) export `loginLook(params: unknown, home: string): Promise<Outcome<unknown>>` and `loginChanged(params: unknown, home: string): Promise<Outcome<unknown>>`; log entries `{ level: "debug", event: "supervisor.login_look", message: "The supervisor read login copies.", cause: <paths joined by comma> }` and `{ level: "debug", event: "supervisor.login_changed", message: "The supervisor checked login copies.", cause: <paths> }` (b) another exact set
- Proposal: a, because the names follow the method names and the log entry carries only paths, as step 4 requires.
- Evidence: Gives lists only the two catalog rows; `supervisor.ts` handlers in the source use methods of `LinkHandlers`; T10 step 4 names no event or message.
- Status: answered

Answer: a.

## Q-246 M3-S7-T10: making login.look and login.changed ready breaks schemas.test.ts, which Files does not name

- Task: M3-S7-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10 line Files and step 1; src/shared/link/schemas.test.ts
- Quote: "In `LINK_CATALOG`, fill the rows `login.look` and `login.changed` with the class `read` and the limit of 60000 ms."
- Problem: The source test `LNK-12: an unknown optional field has no effect` expects exactly 24 ready rows and a valid sample in `validParams` for each ready row; two more ready rows fail both checks, and the test file is not in the card's Files line (the same holds for T07's `login.put`).
- Options: (a) allow M3-S7-T07 to change `src/shared/link/schemas.test.ts` for `login.put` and M3-S7-T10 for `login.look` and `login.changed`: add valid parameter samples and raise the expected ready count to 25 and 27 (b) make the rows ready but keep the count wrong (c) another owner decision
- Proposal: a, because the catalog test must accept the new ready methods; only the samples and count change, no assertion of behavior weakens.
- Evidence: `src/shared/link/schemas.test.ts:80` `expect(ready.length).toBe(24)` and the loop requires `validParams[method]`; `LINK_CATALOG` currently has the three rows with `notReady`.
- Status: answered

Answer: a. Each card raises the count by the number of rows that it makes ready, from the count that the file has when the card starts: a card of an earlier sprint can change it also.

## Q-247 M3-S7-T10: login.look and login.changed leave their failure and over-limit results open

- Task: M3-S7-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10 steps 2 and 3
- Quote: "`login.look` opens each path with `openInside` for the home directory, at most 16 paths." / "A record that is not readable gives `failure`."
- Problem: The card does not say what happens for more than 16 paths, whether the request is refused or the list is cut, and gives no reason or message for `login.changed` when the copy record is not readable or absent.
- Options: (a) more than 16 paths is refused by the catalog parameter schema and the handler gives `failure("bad_request", "At most 16 paths are permitted.")`; an absent record gives `{ paths: [] }`; an unreadable record returns `failure("not_readable", <readCopyRecord message>)` (b) another exact behavior
- Proposal: a, because a cut list would hide files and the source `openInside` already has the `not_readable` message to pass on.
- Evidence: T10 step 2 fixes only the number 16; step 3 says only "gives `failure`".
- Status: answered

Answer: a.

## Q-248 M3-S7-T10b: login.adopt has no exact what, messages or error-code map

- Task: M3-S7-T10b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10b step 6 and the Gives of `importLogin`
- Quote: "Define `login.adopt` with the class `external`, and add its handler: `no_sign_in` and `bad_file` give `login-absent`, `no_link` gives `workspace-no-answer`."
- Problem: The card gives no `what` for `login.adopt`, no failure messages for its reasons, and no error-code map for `person_only` or the three `CredentialRefusal` reasons that `importLogin` can also return.
- Options: (a) `what: "The sign-in of the workspace was not imported."`; messages: `The workspace has no sign-in.`, `The sign-in file is not complete.`, `The workspace has no link.`; map `person_only` to `state-not-permitted`, `not_readable` to `file-not-readable`, `not_writable` to `file-not-writable`, `store_refused` to `store-not-writable` (b) another exact set
- Proposal: a, because it completes the partial map in step 6 with the existing code names from T04c and uses one sentence per refusal.
- Evidence: `importLogin` Gives lists `"person_only" | "no_sign_in" | "bad_file" | "no_link" | CredentialRefusal`; step 6 maps only two pairs.
- Status: answered

Answer: a, with one change: `person_only` gives `internal-error`, as in the other cards of M3: a call of the server always comes from the person.

## Q-249 M3-S7-T10b: loginListOf gains an `also` parameter that its Gives lacks and the next lists have no way to keep the copy

- Task: M3-S7-T10b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10b step 3
- Quote: "in `send-logins.ts`, give `loginListOf` the optional parameter `also: string[]` with provider identifiers whose `makeWorkspaceCopy` goes into the list, also if the harness gets the account in a variable. The next lists of this workspace keep it."
- Problem: Changing `loginListOf`'s signature is not in the Gives line of T10b (or any card), and no stored marker or record is named that makes later `loginListOf` calls without `also` keep the copy; without that, the next start of the workspace drops the imported file again.
- Options: (a) T10b Gives also changes `loginListOf(controller, workspaceId, also?: string[])`; `sendLogins` calls it with `also` containing the imported providers, and a persisted record (the `credentialCopyKind` record for the login in this workspace) makes later `loginListOf` calls include those providers until the login leaves the workspace (b) another owner decision
- Proposal: a, because LGN-46 requires the replaced file to remain in that workspace and the existing credential copy record already ties a login to one workspace.
- Evidence: T08 Gives `loginListOf(controller: Controller, workspaceId: string): Promise<...>`; T12 Uses that signature later; T10b Gives has no entry for `loginListOf` or `sendLogins`.
- Status: answered

Answer: a. A copy record exists only for a login that was sent as a file, so it is the mark that keeps the copy. With `needsRefresh: true` no record is made (LGN-46).

## Q-250 M3-S7-T10b: the import log entry has no event, message or actor text

- Task: M3-S7-T10b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10b step 2
- Quote: "Log the actor, the workspace and the provider, and no value."
- Problem: `Logger.log` needs an `event` and `message`, and the card gives neither the event name nor how the `ActionCaller` is written as the actor.
- Options: (a) `{ level: "info", event: "login.adopted", message: "The sign-in of the workspace was imported.", workspace: <workspaceId>, cause: `${caller.kind === "person" ? "person" : `agent ${caller.workspaceId}`}:${providerId}` }` (b) another exact entry
- Proposal: a, because the log fields in `LogInput` already include `workspace` and `cause` and an agent caller has a workspace; keep the actor out of the value fields.
- Evidence: `LogInput` in M0-S4-T03 requires `event` and `message`; T10b step 2 names only the content.
- Status: answered

Answer: a.

## Q-251 M3-S7-T11: the pseudo-terminal test has no helper in Uses

- Task: M3-S7-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T11 test `HST-55: host add asks, and no answer means off`
- Quote: "In a pseudo terminal, standard error has the question."
- Problem: The card's Uses has `runCli`, whose options have only `stdin` as a string, and no pseudo-terminal helper; the source test helpers `makeCliBench` with `terminal: true` or a pty helper are not in Uses or Files.
- Options: (a) add `makeCliBench` and `CliBench` from M3-S2-T04 to Uses and run the CLI test through `makeCliBench(new RecordingTarget())` with `terminal: true` (b) add a pseudo-terminal process helper from the source (c) another owner decision
- Proposal: a, because M3-S2-T06b already uses that same bench option for the interactive prompt and it exposes `stdin` and `stderr`.
- Evidence: `runCli` Gives in M3-S2-T01 has `stdin?: string`; `makeCliBench` in M3-S2-T04 has `terminal?: boolean`.
- Status: answered

Answer: a.

## Q-252 M3-S7-T11: the condition for the LOGINS value `not known` is not given

- Task: M3-S7-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T11 step 5
- Quote: "In `status.ts`, the table of the hosts has the column `LOGINS` with `on`, `off` or `not known`."
- Problem: `HostRecord` always stores a boolean `logins`, so the card does not say which state of a host shows `not known` in the table.
- Options: (a) show `on` for `true`, `off` for `false`, and `not known` when the host entry in the state has no boolean `logins` field (b) show only `on` and `off` and never `not known` (c) another owner decision
- Proposal: a, because the state is text from outside and can lose a field; the table then does not guess.
- Evidence: `src/shared/records/hosts.ts` has `logins: z.boolean()`; `Host` in M3-S1-T10 is a view; T11 step 5 gives three values without a condition.
- Status: answered

Answer: a.

## Q-253 M3-S7-T12b: the login-policy problem has no exact what, code, request or next text

- Task: M3-S7-T12b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T12b step 3
- Quote: "After each stop, raise the problem `login-policy:<workspace id>` with the cause `The login policy of the host is off.` and the next step `manamurl launch <workspace>`."
- Problem: `Problems.raise` needs an `ErrorBody` with `what`, `code`, `outcome` and `request`, and the card gives none of them or whether `<workspace>` is the workspace name or identifier.
- Options: (a) `code: "login-policy-off"`, `outcome: "failure"`, `what: "The agent of workspace ${workspaceId} was stopped because the login policy is off."`, `cause: { known: true, text: "The login policy of the host is off." }`, `next: "manamurl launch ${workspaceName}."`, `request: newRequestId(controller.ids)` (b) another exact set
- Proposal: a, because it names the stopped workspace and the CLI launch takes the workspace name.
- Evidence: `Problems.raise` in M0-S4-T08 needs all `ErrorBody` fields; DLV/CLI `launch` selects by workspace name; T12b step 3 writes a placeholder.
- Status: answered

Answer: a.

## Q-254 M3-S7-T12b: term.close results and the restart comparison have no exact rule

- Task: M3-S7-T12b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T12b steps 2, 4 and 5
- Quote: "A workspace without a link, or an `unknown` of `term.close`, goes into `waits` and into a set." / "After a restart of the controller, `onLinkOpen` compares the policy with the newest agent run, so that a lost set has no effect."
- Problem: The card does not say whether a `failure` of `term.close` goes to `waits` or into `stopped`, does not say how a workspace whose newest run is already ended or has a different policy is handled after a restart, and says "before other requests of this class" without ordering between LoginChanges and PolicyChange listeners.
- Options: (a) a `no_link` or `unknown` of `term.close` goes to `waits`; any other `failure` is also kept in `waits` so a later link can retry; after a restart `onLinkOpen` stops the workspace only if `hostPermitsLogins` is false and the newest `AgentRunRecord` has `endedAt` absent and (`hasAccountToken` true or absent); `PolicyChange` registers its listener after `LoginChanges` so `term.close` is sent first (b) another exact behavior
- Proposal: a, because LGN-40 requires stopping active harnesses with tokens and retrying when the link was not open, and the list of `login.put` should not race the stop.
- Evidence: `sendLogins` in T08 returns `no_link | not_readable | refused | unknown`; T12b steps 4 and 5 leave the failure and restart branches open.
- Status: answered

Answer: a, with two changes. A failure of `term.close` which says that the terminal is absent or ended counts as stopped, because nothing runs. And `term.close` goes before `login.put` through the same link: `PolicyChange` registers its listener before that of `LoginChanges`. LGN-40: a run whose `hasAccountToken` is absent is stopped.

## Q-255 M3-S7-T13: login list cells and import message placeholders have no exact texts

- Task: M3-S7-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T13 steps 1, 4 and 5
- Quote: "prints `table` with `NAME`, `PROVIDER`, `ACCOUNT`, `EXPIRES`, `PROJECTS` and `COPIES`" / "`The login <name> now has the sign-in of <workspace>.`"
- Problem: The card gives no rendering for an absent optional field, no time format for `EXPIRES`, no list format for `PROJECTS` and `COPIES`, and does not say what fills `<harness>`, `<provider>`, `<name>` and `<workspace>` in the sentences of steps 4 and 5.
- Options: (a) an absent field is the empty text; `EXPIRES` is the ISO time `new Date(expiresAt).toISOString()`; `PROJECTS` is `all` or comma-joined identifiers; `COPIES` is the number of copies; `<harness>` and `<provider>` are the identifiers, `<name>` is the login name returned by `login.adopt`, `<workspace>` is the workspace name (b) another exact set
- Proposal: a, because `table` takes only text cells and `M3-S8-T11` uses ISO time and `no known end` for the same column; the identifiers are what the state lists.
- Evidence: T13 steps 1, 4 and 5; `table(columns: string[], rows: string[][])`; no source file has a login table yet.
- Status: answered

Answer: a. The name of a project is better than its identifier if the state has it. An absent `expiresAt` is `no known end`, as in M3-S8-T11.

## Q-256 M3-S7-T13: the login room command has no login.save parameters or failure path details

- Task: M3-S7-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T13 step 2 and the Gives of `attachTerminal`
- Quote: "`manamurl login <provider>` sends `login.open`, attaches the terminal of the room, and sends `login.save` with the name of the provider after the program of the room ended with 0. Else it sends `login.close` and exits with 1."
- Problem: The card does not give the `files` and `projects` parameters of `login.save`, what target identifier and terminal `attachTerminal` gets for a room, or whether a `no_terminal` failure or a missing room id closes the room.
- Options: (a) `login.save` gets `{ room: room.id, name: provider, files: [], projects: "all" }`; `attachTerminal` gets `{ workspace: room.id, terminal: room.terminal ?? "sign-in" }`; `no_terminal` still sends `login.close` and exits 1 (b) another exact behavior
- Proposal: a, because T04c's `login.save` already has the room and account file and T04b made the terminal `sign-in` and room links reachable by room id.
- Evidence: `login.save` requires `files: string[]` and `projects: string[] | "all"`; `attachTerminal` target requires `workspace` and `terminal`; T13 step 2 names neither.
- Status: answered

Answer: a.

## Q-257 M3-S7-T14: makeStartSteps cannot make `extras` the third parameter without losing `givenAudit`

- Task: M3-S7-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T14 Gives and step 3; src/controller/lifecycle/start-steps.ts; M3-S3-T03 Gives
- Quote: "`makeStartSteps(images: StartImages, agent: AgentCommands | AgentStep, extras?: StartExtras): StartStep[]`" / "In `start-steps.ts`, export `StartExtras`, the third parameter of `makeStartSteps`."
- Problem: Today `makeStartSteps` has the third parameter `givenAudit?: Audit`, used by `src/controller/nested-engine/start-engine.test.ts` and `src/testing/lifecycle-bench.ts`; M3-S3-T03 Gives only two parameters and T14 puts `extras` in the third place, so the change drops a used parameter and breaks callers not in T14's Files.
- Options: (a) M3-S3-T03 and T14 keep `givenAudit?: Audit` as the third parameter and add `extras?: StartExtras` as the fourth, and update the Gives of T14 and each caller if needed (b) another owner decision
- Proposal: a, because it preserves today's behavior and callers and only adds the optional new part; the plan's rule is that the file wins for a declaration that exists today.
- Evidence: `src/controller/lifecycle/start-steps.ts:367-371`; `src/controller/nested-engine/start-engine.test.ts:178`; `src/testing/lifecycle-bench.ts:1163`.
- Status: answered

Answer: a. `givenAudit` stays the third parameter and `extras` is the fourth one, also in each later card that uses `makeStartSteps`.

## Q-258 M3-S7-T14: the four rule sources live in start.ts and route-check.ts, which Files does not name

- Task: M3-S7-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T14 line Files, step 3 and Done when; src/controller/lifecycle/start.ts and route-check.ts
- Quote: "The step `containers` gives the result of `ruleSources` to `gateRules` in the place of its present sources; without the function, these stay." / "One function collects the four sources of a workspace."
- Problem: The present `gateRules` call and its four hard-coded sources are in `networkInputOf` in `src/controller/lifecycle/start.ts`, and `route-check.ts` calls the same function; neither file is in T14's Files, so changing only `start-steps.ts` leaves two collectors and does not replace the present sources.
- Options: (a) add `src/controller/lifecycle/start.ts` and `src/controller/lifecycle/route-check.ts` to T14's Files (or let `networkInputOf` take optional `RuleSources`) and make both callers use `workspaceRuleSources` (b) another owner decision
- Proposal: a, because Done when requires one function to collect the four sources and the route check must agree with the gate at start.
- Evidence: `src/controller/lifecycle/start.ts:83-101`; `src/controller/lifecycle/route-check.ts:85`; `src/controller/lifecycle/start-steps.ts:179`.
- Status: answered

Answer: a. T14 can change `src/controller/lifecycle/start.ts` and `src/controller/lifecycle/route-check.ts`. The start and the route check use the same function.

## Q-259 M3-S7-T14: workspaceRuleSources has a not_readable failure with no source and no rule for missing Git hosts

- Task: M3-S7-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T14 Gives `workspaceRuleSources` and step 2
- Quote: "`workspaceRuleSources(controller: Controller, workspaceId: string): Promise<Outcome<RuleSources, \"not_readable\">>`" / "`logins` has the host of `git` of each login that `selectCredentials` gives in `projectLogins`, with the policy of the host."
- Problem: The card does not say which call can give `not_readable` (all reads named by it are synchronous or boolean), nor the message text, and does not say what happens for a project login without a `git` host or when the workspace host has the policy off.
- Options: (a) `not_readable` is for a workspace record that is absent or that has no readable `startSettings`; message `The workspace settings are not readable.`; a login without `git.host` adds no host; `hostPermitsLogins(controller.store, workspace.hostId)` false makes `logins` empty (b) another exact decision
- Proposal: a, because the store read is the only fallible read in the function and LGN-18 says a host with the policy off gets no project login.
- Evidence: `selectCredentials` is pure and `hostPermitsLogins` returns a boolean; `startSettings` is `Record<string, unknown>` in `src/shared/records/projects.ts`.
- Status: answered

Answer: a. A failure stops the start: the gate never gets rules from a source that was not read.

## Q-260 The cause texts and field checks of a not-readable record line are not given

- Task: M3-S4-T01
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T01 steps 1 and 4
- Quote: "A line that is not JSON, or has a different `type`, gives `not-readable`." / "A line of more than 1048576 bytes gives `not-readable`, and the reader continues at the next line."
- Problem: A `not-readable` signal carries a `cause` that a person sees, and neither the card nor the specification gives that text for a record line that is not JSON, has another type, has an absent or wrong `at`, or is longer than the limit. The card also does not say that a wrong or absent `at` is not-readable.
- Options: (a) use the form of M3-S3-T07 with the word record: `The record is not JSON.` for a line that is not JSON, `The record <type> is not known.` for a different type, `The record is not complete.` for an absent or wrong `at`, and `The record line is longer than 1048576 bytes.` for the limit, counting a line over the limit as not-readable and continuing at the next line (b) another set of exact causes and field checks
- Proposal: (a), because M3-S3-T07 already gives `The event is not JSON.`, `The event <word> is not known.` and `The event <word> is not complete.` for the same adapter, and the record line is the second form of that data.
- Evidence: M3-S3-T07 step 3 in docs/build/m3-agent/sprint-03.md gives the event causes; `SignalData` has `{ type: "not-readable"; cause: string }` and `docs/specs/agents/agent-status.md` AST-35 gives no cause text.
- Status: answered

Answer: a.

## Q-261 The age and the kept fields of a state made unknown by a weak source are not given

- Task: M3-S4-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T02 step 4 and M3-S4-T03 steps 1 to 3
- Quote: "For `prompt-shown` in a state other than `waiting`, `exited` and `unknown`, it gives `unknown` with the source `screen` and the cause `The terminal shows a question that the harness did not report.` It does not change `event`, `record`, `prompts` and `background`." / "`applyWeak` gives `unknown` with the source `activity` and the cause `The terminal shows output although the turn ended.`"
- Problem: Neither step says what `since` becomes when a weak source turns the state into `unknown`, nor whether `message` and `activeSince` remain; `status()` computes `ageMs` from `since`, so a card that chooses another value changes the age that a client sees. T02 keeps `event`, `record`, `prompts` and `background` for `prompt-shown` but gives no rule for `since` or `message`.
- Options: (a) set `since` to the `at` of the weak signal that makes the state `unknown`, replace `cause` with its cause, remove `message`, and keep `event`, `record`, `prompts`, `background`, `activeSince` and `lastOutput` (b) keep the old `since` and every field other than `state`, `source` and `cause`
- Proposal: (a), because section 4.6 says the age is the time after the last signal that agrees with the state, and a weak signal that gives `unknown` is the last signal that agrees with `unknown`, while the structured signal fields must remain for `settle` to give the state from the newest one (AST-15).
- Evidence: `docs/specs/agents/agent-status.md` section 4.6 and AST-2; M3-S4-T03 step 3 needs `lastOutput`, `event`, `record`, `prompts` and `background` after the state became `unknown`.
- Status: answered

Answer: a.

## Q-262 dropSource has a now parameter but no rule for since and the other fields

- Task: M3-S4-T04
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T04 step 5 and Gives dropSource
- Quote: "`dropSource(state: MachineState, source: \"event\" | \"record\", cause: string, now: number): MachineState`" / "It removes the newest signal of this source and all `prompts`. The state then comes from the newest signal of the other source. Without one, it is `unknown` with the source `none` and the cause of the source that stopped (AST-26)."
- Problem: The signature has a `now` value that the step never uses, and the step does not give `since`, the `message` or the weak-source fields after the source is dropped. Without a rule, a dropped source can keep an old age or cause, and with the other source the age must come from that signal's `at` or from `now`.
- Options: (a) with the other source, rebuild the state from its newest signal with `since` equal to that signal's `at`, remove `cause` and `message`, and clear `prompts`, `activeSince` and `lastOutput`; without one, give `unknown` with source `none`, `since: now`, the given `cause`, and the same cleared fields other than `event`/`record` (b) keep all fields except the dropped signal and set `since` to `now` in both cases
- Proposal: (a), because AST-26 says the state comes from the other source and section 4.6 says the age is the time after the last signal that agrees with the state; `now` is then the start of `unknown` when no structured source is left.
- Evidence: `MachineState` has `since`, `message?`, `activeSince?` and `lastOutput?`; M3-S4-T04 step 5 names only the removed signal and prompts.
- Status: answered

Answer: a.

## Q-263 The warn log entry of a stopped status source has no event, message or code

- Task: M3-S4-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T05 step 3
- Quote: "Write each new notice one time to the log with the level `warn`, the workspace and the cause."
- Problem: Diagnostics table 1 requires `event`, `message` and `code` in addition to `level`, `workspace` and `cause` at level `warn`; the card gives none of these three texts. Two implementations can log the same notice with different searchable names.
- Options: (a) `{ level: "warn", event: "agent.source_stopped", message: "The status of the agent is less certain.", workspace: <workspaceId>, code: "agent-status-source-stopped", cause: <the notice cause> }` (b) another set of exact event, message and code
- Proposal: (a), because one event name covers both stopped sources and the message matches the sentence of the notice; the code is a fixed lowercase name as table 1 of Diagnostics asks.
- Evidence: `docs/specs/quality/diagnostics.md` section 4.2 table 1 rows `event`, `message` and `code`; `LogInput` in `src/shared/log/log-entry.ts` requires `event` and `message`.
- Status: answered

Answer: a.

## Q-264 Making statusTested required in AgentCommands changes files that Files does not name

- Task: M3-S4-T05b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T05b Files and step 2
- Quote: "- Files: change `src/shared/link/catalog.ts`; change `src/controller/lifecycle/agent-start.ts`; change `src/controller/lifecycle/agent-start.test.ts`; change `src/controller/harnesses/start-command.ts`; change `src/controller/harnesses/start-command.test.ts`" / "In `agent-start.ts`, add `statusTested: boolean` to `AgentCommands`, and send it in each `term.open` of an agent."
- Problem: `AgentCommands` is a required-field type constructed as object literals in many source files that Files does not name, so making `statusTested` required makes `bun run check` fail in those files. Examples are `src/controller/lifecycle/after-takeover.test.ts`, `interrupted-start.test.ts`, `lost-answer.test.ts`, `reconcile.test.ts`, `restart.test.ts`, `src/controller/nested-engine/start-engine.test.ts`, `src/testing/e2e-lifecycle.ts`, `src/testing/lifecycle-bench.ts`, the `tests/e2e/*.test.ts` files of M2 and the `scripts/demo/m2.ts` and `scripts/dev/demo-*.ts` files.
- Options: (a) permit this card to change each file that constructs an `AgentCommands` literal only to add `statusTested` (false for the M2 agent commands, true where the commands come from a harness with complete fixtures or the generic interface), and list those files in Files (b) make `statusTested` optional with an absent value counting as false (but Gives and step 2 ask for a required boolean)
- Proposal: (a), because Gives and step 2 require the boolean on the type, and adding the field to the old literals changes no test assertion; the same files also need the `files` field that M3-S3-T02c adds.
- Evidence: `grep -rn 'AgentCommands' src tests scripts` lists the literals; the current type in `src/controller/lifecycle/agent-start.ts` has four required members and those files give exactly those four.
- Status: answered

Answer: a. M3-S4-T05b can change each file that makes an `AgentCommands` value, only to add `statusTested`: `false` in the tests, demonstrations and test helpers of M2, which have no harness with fixtures. In product code the value comes from the harness definition and is never a fixed `true`.

## Q-265 Making statusTested required in AgentRunOptions changes the T04 test file that Files does not name

- Task: M3-S4-T05c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T05c Files and Gives AgentRunOptions
- Quote: "- Files: change `src/supervisor/agent-status/machine.ts`; change `src/supervisor/agent-status/machine.test.ts`; change `src/supervisor/agent-status/agent-run.ts`; change `src/supervisor/agent-status/agent-run.test.ts`" / "`type AgentRunOptions = { runId: string; terminal: string; clock: Clock; statusInterface?: string; statusTested: boolean; onChange(status: AgentStatus): void; screen(): string[]; lastInputAt(): number | undefined }`"
- Problem: M3-S4-T04, which comes before this card, creates `AgentRun` objects in `src/supervisor/agent-status/source-watch.test.ts` with the `AgentRunOptions` of M3-S4-T02b, which has no `statusTested` member. After this card makes `statusTested` required, that test file no longer type-checks and it is not in Files.
- Options: (a) permit this card to change `src/supervisor/agent-status/source-watch.test.ts` only to add `statusTested: true` to each `AgentRun` construction, and list it in Files (b) make `statusTested` optional in `AgentRunOptions` with absent counting as false
- Proposal: (a), because Gives writes `statusTested: boolean` and step 3 depends on an explicit value; the two T04 tests exercise structured event and record signals, so `statusTested: true` keeps their assertions.
- Evidence: M3-S4-T04 test `AST-26: after a stop only the other source counts` and `AST-26: without a structured source left the state is unknown` construct an `AgentRun`; `AgentRunOptions` from M3-S4-T02b has `{ runId, terminal, clock, statusInterface?, onChange, screen, lastInputAt }`.
- Status: answered

Answer: a. In general, a card that adds a necessary field to a type can change the files that make a value of this type, only to add the field (Q-44).

## Q-266 M3-S4-T06 changes MachineState but its Gives line does not list the new field

- Task: M3-S4-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T06 Gives and step 2
- Quote: "let `prompts` keep its sequence, and keep the texts in a new optional field `promptTexts: Record<string, string>` of `MachineState`."
- Problem: The card changes the exported type `MachineState` in `src/supervisor/agent-status/machine.ts`, but its Gives line lists only `DETAIL_LIMIT` and `limitDetail`. The plan's registry of names and the types that later cards see therefore keep the old `MachineState` without `promptTexts`, and the card rules say a card cannot change its Gives line.
- Options: (a) add the new `MachineState` signature with `promptTexts?: Record<string, string>` to the Gives line of M3-S4-T06 (b) keep the prompt texts in a private side table in `machine.ts` so `MachineState` does not change
- Proposal: (a), because `step` is a pure function over `MachineState` and must keep the prompt identifier and its text together; a side table would have no entry in the pure state and could leak between tests.
- Evidence: M3-S3-T07 gives `MachineState` without `promptTexts`; M3-S4-T01 and M3-S4-T03 list each changed `MachineState` signature in Gives.
- Status: answered

Answer: a. The signature of `Gives` in a sprint file does not change in a preparation. The source is the reference for the later cards: `MachineState` has `promptTexts?: Record<string, string>`.

## Q-267 T07 changes noteAgentEnd in agent-start.ts, which Files does not name

- Task: M3-S4-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T07 Files and step 5
- Quote: "- Files: create `src/controller/agent-status/receive.ts`; ... change `src/controller/components/start-controller.ts`; change `src/supervisor/agent-status/agent-run.ts`; change `tests/e2e/agent.test.ts`" / "The state of the controller, `noteAgentEnd` and the notices then use `lastAgentStatus` in place of `agent()`."
- Problem: `noteAgentEnd` is in `src/controller/lifecycle/agent-start.ts`, which is not in the Files line of M3-S4-T07, and it currently calls `agent()` of `statusOf` from M3-S3-T08b. The card asks that it use `lastAgentStatus` instead, which cannot be changed in a file outside Files.
- Options: (a) add `src/controller/lifecycle/agent-start.ts` to the Files of M3-S4-T07 and change `noteAgentEnd` only from `statusOf(...).agent()` to `lastAgentStatus(workspaceId)` (b) leave `noteAgentEnd` on `statusOf(...).agent()` and only change the state and notices
- Proposal: (a), because AST-34 and step 5 want one place, `receiveStatus`, to accept status data, and `noteAgentEnd` must see the checked status with its `receivedAt` from the same source as the state.
- Evidence: `grep -n 'noteAgentEnd' src/controller/lifecycle/agent-start.ts` shows the definition in that file; M3-S3-T08b Files names `src/controller/lifecycle/agent-start.ts`.
- Status: answered

Answer: a.

## Q-268 subscribe and receiveStatus have no logger for an exception of a listener

- Task: M3-S4-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T07 step 4 and Gives subscribe
- Quote: "Export `lastAgentStatus`, which gives `ABSENT` before the first status, and `subscribe`, whose result removes the listener. An exception in one listener goes to the log, and the others are called."
- Problem: `receive.ts` has no logger parameter or `Logger` in its Given signatures or Uses, and controller code may not use `console` (rule R8). Thus the required log entry has no logger and no event, message, code or request fields.
- Options: (a) add an exported setup function `setStatusLogger(logger: Logger): void` to `receive.ts` that `startController` calls with its logger, and log `{ level: "error", event: "agent.status_listener_failed", message: "A status listener failed.", code: "internal-error", cause: <text of the error> }` for each throw (b) change `subscribe(listener, onError?)` or `receiveStatus` to take a logger parameter (c) another way to log
- Proposal: (a), because `subscribe` is used by M4-S1 without a logger and `receiveStatus` has a fixed Gives signature; one controller has one logger and its start sets it, as other controller parts get theirs at start.
- Evidence: `LogInput` requires `event` and `message`; diagnostics table 1 requires `code` and `cause` at level `error`; `scripts/check-rules.ts` R8 refuses `console.` outside cli, agentcmd, scripts and tests.
- Status: answered

Answer: a. The cause goes through `stripControlCharacters` and has no text of the status. Without a logger that was set, the exception is dropped after the other listeners were called.

## Q-269 receiveStatus gives no rule for most fields of AgentStatus and for the source after a bad state or age

- Task: M3-S4-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T07 step 2
- Quote: "A state that is not in `AGENT_STATES` gives `unknown`. `ageMs` must be a number from 0 to 31536000000; else use 0 and the state `unknown`. `background` must be an integer from 0 to 10000, else leave it out. `message` and `cause` go through `limitDetail`."
- Problem: The card says `receiveStatus` checks each value and is the only place that accepts an AgentStatus, but it gives no check or result for `source`, `stopped`, `exitCode` and `signal`, no result for a non-string `message` or `cause`, and no `source` value when the state or `ageMs` is invalid. A status with `state: "bad"` could keep `source: "event"` or become `source: "none"`; both are possible under the text.
- Options: (a) check `source` is one of the `StatusSource` values (else `none`), `stopped` is an array of only `"event"` and `"record"` (else leave out), `exitCode` is an integer from 0 to 255 (else leave out), `signal` is a nonempty string (else leave out), a non-string `message` or `cause` is left out, and a bad `state` or `ageMs` keeps a valid `source` if there is one and otherwise uses `none` (b) another set of checks and fallbacks
- Proposal: (a), because those are the fields and types of M3-S3-T05 `AgentStatus`, a bad value of one field must not remove a good source, and `unknown` with a known source still tells a reader which source disagreed; `none` states that no source is known.
- Evidence: `AgentStatus` in M3-S3-T05 has `source`, `stopped`, `exitCode` and `signal`; `StatusSource` is `"process" | "event" | "record" | "activity" | "screen" | "none"`; M3-S3-T08b uses `agentStatusSchema` before T07, and T07 does not say which schema checks remain.
- Status: answered

Answer: a.

## Q-270 agentView for an unreachable workspace does not say which other status fields stay

- Task: M3-S4-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T08 step 3
- Quote: "If `shown` of the workspace in `viewsOf` is `unreachable`, give `state: \"unknown\"`, the source `none`, the cause `The workspace does not answer.`, `lastKnown` with the last state, and its age (AST-40)."
- Problem: An `AgentView` is an `AgentStatus`, so it also has `message`, `background`, `exitCode`, `signal` and `stopped`. The step replaces the state, source and cause and adds `lastKnown`, but does not say whether the old message, background count, exit code, signal and stopped sources stay on an unreachable view. A person can see those fields and a reader can use them.
- Options: (a) keep `receivedAt` and the computed `ageMs`, set `lastKnown` to the last state, and leave out `message`, `background`, `exitCode`, `signal` and `stopped` (b) keep every field of the last status and change only `state`, `source`, `cause` and `lastKnown`
- Proposal: (a), because table 4 of Agent status gives a client for `unknown` only the cause, the last known state and its age, and an old message or exit code of an unreachable workspace would show stale data as present.
- Evidence: `docs/specs/agents/agent-status.md` table 4 row `unknown`; `AgentStatus` in M3-S3-T05 has the five optional fields; M3-S4-T08 Gives `AgentView = Omit<AgentStatus, "runId"> & { runId: string; lastKnown?: AgentState }`.
- Status: answered

Answer: a.

## Q-271 The exact agentText form without a source or an age is not given

- Task: M3-S4-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T08b step 1
- Quote: "In `agent-column.ts`, let `agentText` give `unknown (last: <lastKnown>, <age>)` for a view with `lastKnown`. A view without a source or an age gives `not known` in its place, and never `0 s`."
- Problem: "in its place" does not give the exact complete string for the cases, for example `unknown (not known, 3 h)`, `unknown (event, not known)` or `unknown (last: working, not known)`. The existing `agentText` of M3-S3-T08c always writes `<state> (<source>, <age>)`, and a test or a person needs one exact text.
- Options: (a) write the word `not known` in the place of each missing part inside the parentheses, as `unknown (not known, not known)`, `idle (event, not known)` and `unknown (last: working, not known)`, and keep the rest of M3-S3-T08c unchanged (b) another exact form
- Proposal: (a), because it keeps the existing form of M3-S3-T08c, puts the fixed word `not known` of the glossary in the missing slot, and never prints `0 s`.
- Evidence: M3-S3-T08c step 1 gives `<state> (<source>, <age>)`; `AgentStatus` has required `source` and `ageMs`, so missing values can only come from old or damaged state data.
- Status: answered

Answer: a.

## Q-272 AgentNotices has no Given member that takes a view, a parent workspace or an OrchestratorNews

- Task: M3-S4-T08c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T08c Gives and steps 1 to 3
- Quote: "`OrchestratorNews` ... Its stand-in in this sprint is a list in memory in `AgentNotices`." / "If `agentView` of a workspace gives `unknown` ... make one notice ... If the workspace object has the field `parentId`, whose agent is an orchestrator, give the notice to `OrchestratorNews.add` and not to `list()`."
- Problem: The card changes `notices.ts` and `notices.test.ts` but its Gives line gives no new method on `AgentNotices` and no way to give it a workspace view, a test `OrchestratorNews` or a parent workspace. `AgentNotices` from M3-S4-T05 has only `onStatus(workspaceId, status)` and `list()`, and its constructor has only `{ logger, clock }`; the test cannot inject the `OrchestratorNews` object that it counts.
- Options: (a) add to `AgentNotices` a constructor option `news?: OrchestratorNews`, a method `onView(workspaceId: string, view: AgentView, parentIsOrchestrator: boolean): void`, and a method `add(workspaceId, notice)` that implements `OrchestratorNews` for the in-memory stand-in; `onView` tracks the first time of `unknown` for the run and makes the notice (b) put the check in a separate exported function that takes `AgentNotices`, `OrchestratorNews`, the view and the parent flag
- Proposal: (a), because the card says the stand-in is a list in memory in `AgentNotices`, and `onView` lets the test pass 240000 ms unknown, one idle and 240000 ms unknown without a controller; the parent flag is decided by the caller that has the workspace records.
- Evidence: M3-S4-T05 Gives `class AgentNotices { constructor(deps: { logger: Logger; clock: Clock }); onStatus(workspaceId: string, status: AgentStatus): void; list(): AgentNotice[] }`; M3-S4-T08c Gives lists only `UNKNOWN_LIMIT_MS` and `OrchestratorNews`.
- Status: answered

Answer: a.

## Q-273 The 10000 ms examination loop has no owner, start, stop or task name

- Task: M3-S4-T08c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T08c step 4 and Uses runBackgroundTask
- Quote: "The next notice for the same run can come only after a known state. Examine each workspace each 10000 ms on the `Clock`, in `runBackgroundTask` of the controller."
- Problem: The card does not say which function starts the loop, who stops it when the controller stops, which name `runBackgroundTask` gets, or what the task returns so that a failure raises or ends a problem. `start-controller.ts` is in Files but has no Given function for this loop, and `Controller` has no reference to `AgentNotices` with the unknown-time state (M3-S4-T05 adds only the field).
- Options: (a) `startController` starts one `runBackgroundTask` named `"agent-status-unknown"` when it makes `AgentNotices`; its task sets one `clock.after(10000, tick)` timer, on each tick calls `onView` for each workspace of the store and returns `success(true)`, and the task timer is cancelled in `controller.stop()` (b) another start, name, stop and return
- Proposal: (a), because `runBackgroundTask` already logs a throw or failure as the problem `task:<name>` and keeps the controller alive, one timer cancels cleanly at stop, and every tick returns `success(true)` so no problem stays for the normal case.
- Evidence: `runBackgroundTask` in `src/controller/diagnostics/background.ts` takes `name` and a task that returns `Promise<Outcome<true>>`; its key is `task:${name}`; `startController` in `src/controller/components/start-controller.ts` makes and stops the controller fields.
- Status: answered

Answer: a. The tick examines only workspaces with an agent run.

## Q-274 M3-S4-T09b adds onTurn to AgentRunOptions but does not give its type or list it in Gives

- Task: M3-S4-T09b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T09b Gives and step 1
- Quote: "In `agent-run.ts`, add the optional option `onTurn` to `AgentRun`. Call it one time for each `turn-end` that sets the state, with the `runId`, `at` and the `text` of the signal, or an empty text."
- Problem: The card changes `AgentRunOptions` and `AgentRun` in `agent-run.ts` but Gives lists only `recordTurn`; it also does not give the callback type or the order of its parameters. A later card (M3-S4-T10 uses `AgentRunOptions` from T05c) and a test that constructs `AgentRun` need the member name and signature.
- Options: (a) add the updated `AgentRunOptions` with `onTurn?: (turn: { runId: string; at: number; text: string }) => void` to Gives and name the object parameter in step 1 (b) pass the three values as three callback parameters in the order `runId, at, text`
- Proposal: (a), because Options objects in this sprint are named-field objects (`AgentRunOptions`, `AgentOpenParams`), and one `turn` object cannot be mixed up in order; the text is cut to its last 20000 characters before the call.
- Evidence: M3-S4-T05c Gives `AgentRunOptions` and `AgentRun`; M3-S4-T09b Files changes `src/supervisor/agent-status/agent-run.ts` but Gives only `recordTurn`.
- Status: answered

Answer: a. The source is the reference for the later cards (see question 7 of this preparation).

## Q-275 recordTurn gives no result for a refused or unanswered transact and no result for empty text

- Task: M3-S4-T09b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T09b step 3 and Gives recordTurn
- Quote: "It writes one record of `keptTextKind` in `Store.transact`: ... An empty text writes nothing."
- Problem: `recordTurn` returns `Promise<Outcome<true>>`, but the step gives no result when `Store.transact` gives `failure` with a `StoreRefusal` or `unknown`, and it does not say what an empty text returns. The listener in `start-controller.ts` also has no rule for what to do with a failure or unknown of `recordTurn`.
- Options: (a) an empty text returns `success(true)` without a transact; a `failure` of the transact gives `failure(reason, message, externalText)`; an `unknown` gives `unknown(cause, message, externalText)`; step 4 logs a non-success of `recordTurn` once with `{ level: "warn", event: "agent.turn_not_stored", message: "The final text of a turn was not stored.", workspace: <workspaceId>, code: "store-not-writable", cause: <result.message> }` and changes nothing else (b) another result mapping and listener action
- Proposal: (a), because conventions 5.1 requires `failure` and `unknown` to travel back unchanged, and `Store.transact` already gives both; `runBackgroundTask` cannot be used inside the `onStateEvent` listener, so a warn entry is the smallest report that keeps the text out of the log.
- Evidence: `Store.transact` signature from M0-S2-T04 in the Uses of T09b; `Outcome` in conventions 5.1; `LogInput` requires `event` and `message` and a `warn` entry needs `code` and `cause`.
- Status: answered

Answer: a.

## Q-276 The 20000-character cut of a turn text does not say whether it counts code points

- Task: M3-S4-T09b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T09b step 1
- Quote: "Cut the text to its last 20000 characters. This limit is an addition to the specification."
- Problem: A JavaScript `slice` counts UTF-16 code units and can cut an astral character into a lone surrogate, while counting code points keeps each character. The card does not say which, and the analogous limit `limitDetail` in M3-S4-T06 explicitly counts code points so that no pair is cut.
- Options: (a) count code points (for example `Array.from(text).slice(-20000).join("")`) so that no character is cut (b) count UTF-16 code units and allow a cut pair
- Proposal: (a), because AST-32 already requires a cut not to damage a character and a lone surrogate is not well-formed text; the limit stays 20000 characters.
- Evidence: `docs/build/spec-gaps.md` row "Length of the turn text that the supervisor sends | the last 20000 characters | M3-S4-T09b"; M3-S4-T06 step 1 says "Count code points, so that no pair is cut."
- Status: answered

Answer: a.

## Q-277 M3-S4-T10 adds recordPath to AgentRunOptions but its Gives line does not list the changed type

- Task: M3-S4-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T10 Gives and step 5
- Quote: "The path of the record is a new optional field `recordPath` of `AgentRunOptions`, which only the player sets."
- Problem: The card changes `AgentRunOptions` in `src/supervisor/agent-status/agent-run.ts`, but its Gives line lists only the fixture types and functions. Its Uses entry for `AgentRunOptions` is the M3-S4-T05c signature without `recordPath`, so the registry and later cards cannot see the new field.
- Options: (a) add the new `AgentRunOptions` signature with `recordPath?: string` to the Gives line of M3-S4-T10 (b) pass the record path another way without changing `AgentRunOptions`
- Proposal: (a), because step 5 names the field and `AgentRun` needs it to make its `RecordReader` read the player's temporary file; M3-S4-T09b also changes `AgentRunOptions` and needs the same Gives rule.
- Evidence: M3-S4-T05c Gives `AgentRunOptions = { runId: string; terminal: string; clock: Clock; statusInterface?: string; statusTested: boolean; onChange(status: AgentStatus): void; screen(): string[]; lastInputAt(): number | undefined }`; M3-S4-T10 Files changes `agent-run.ts` but Gives has no `AgentRunOptions`.
- Status: answered

Answer: a. The source is the reference for the later cards (see question 7 of this preparation).

## Q-278 playFixture does not say which AgentRun options and adapter it builds

- Task: M3-S4-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T10 step 4 and Gives playFixture
- Quote: "It makes a real `AgentRun` with a `TestClock` from 0, a temporary file as its record and a headless terminal as its screen. For each signal, it advances the clock to `at`: `event` calls `hook`, `record` appends the line, `output` writes to the terminal and calls `output`, and `exit` calls `ended`."
- Problem: The step does not give the `adapter` parameter's effect on the `AgentRun` options. `AgentRunOptions` requires `statusTested` and `statusInterface` decides whether events and the record are read at all; with `statusTested: false` every `idle` becomes `unknown` (M3-S4-T05c), and without `statusInterface: "generic"` every event and record line is ignored. It also does not say what `lastInputAt()` returns or that the record reader's asynchronous read is awaited after a record line.
- Options: (a) for `adapter: "generic"` use `statusInterface: "generic"`, `statusTested: true`, `terminal: "agent-fixture"`, `runId: "fixture"`, `recordPath` as the temporary file, `screen` from the headless terminal, `lastInputAt: () => undefined`, `onChange: () => {}`; after appending a record line advance to a multiple of 200 ms and wait for the reader timer so the line is processed before noting status; for another adapter value a later card adds its mapping (b) another set of fixed options and read step
- Proposal: (a), because `playFixture` must produce the states that the fixtures expect in `idle` (so trust is true) and read both structured sources (so the generic interface is selected), and the record reader reads only on its clock timer.
- Evidence: M3-S4-T05c step 3 masks `idle` when `statusTested` is false; M3-S3-T08 step 2 sets `unknown` when `statusInterface` is not `generic`; M3-S4-T01 step 3 reads the record each 200 ms on the `Clock`.
- Status: answered

Answer: a.

## Q-279 changeLetters does not give the escape sequences it leaves unchanged

- Task: M3-S4-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T10 step 7
- Quote: "Export `changeLetters`: a copy in which each letter of `output` data becomes the next one of the alphabet, and `z` becomes `a`. Escape sequences, events and record lines stay the same."
- Problem: The card does not name the escape sequence grammar (CSI, OSC, other ESC forms), it does not say whether only lowercase `a` to `z` changes or capital letters too, and does not say what happens to bytes that are not letters or escape sequences. Two players can render different screens for the same fixture.
- Options: (a) change only ASCII lowercase `a` to `z` to the next letter; leave every other character, and copy each ANSI escape sequence as ESC followed by `[` and parameters and final byte, or ESC followed by `]` up to BEL or ST, or ESC followed by one byte, unchanged (b) another exact rule
- Proposal: (a), because the scripted harness and headless terminal emit lowercase command output and ANSI CSI/OSC escapes; shifting only lowercase letters keeps the escape sequences that position the cursor and style text, and any other byte stays as it is.
- Evidence: `docs/specs/agents/agent-status.md` AST-49 says "all letters of the screen text changed"; M3-S3-T02 scripted harness prints ANSI input field sequences `ESC ] 133 ; B BEL` and `ESC [ ? 2004 h`.
- Status: answered

Answer: a, with one change: also the capital letters change, `A` to `B` and `Z` to `A`, because AST-49 says all letters. The escape sequences stay as option a gives them.

## Q-280 The scripted harness --version text disagrees with conventions section 7 and does not name the file hashed

- Task: M3-S4-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T11 step 1 against docs/build/conventions.md section 7
- Quote: "`--version` prints `scripted-` and the first 12 digits of the SHA-256 of the text of its program file, and ends." vs the table row "`--version` | prints the version of its package | M3-S4-T11"
- Problem: Conventions section 7 gives one meaning for `--version`, and the card gives a hash text that has no package. The card also does not say whether "its program file" is the source `src/testing/scripted-harness/main.ts` or the built single file in `seed`; the recorder starts the built file, so the two versions differ.
- Options: (a) keep the card's form `scripted-<first 12 hex digits of SHA-256>` and correct the conventions row with the person plus a row in `docs/build/spec-gaps.md`, defining the file as the built program text from `buildScripted` (b) keep the conventions row and print the product package version
- Proposal: (a), because AST-47 requires the version in a fixture to name the harness version that made it, and a hash of the built program distinguishes two builds while a fixed package version does not; the hash must be over the built program so the recorder and `samples.test.ts` compute the same value.
- Evidence: `docs/build/conventions.md` section 7 table row `--version`; M3-S4-T11 step 2 builds the program with `buildScripted` and starts it, and step 5 writes the text that `--version` printed into `version`.
- Status: answered

Answer: a. The row of `docs/build/conventions.md` section 7 has this text now. The file is the built program that runs, thus the program reads its own file.

## Q-281 The recorder has no input script for the fourteen conditions

- Task: M3-S4-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T11 step 3 and step 4
- Quote: "Do each entry of `CONDITIONS` in a new run of the program. Save the events, the new record lines, the output and the exit code with their times after the start." / "`long-tool` uses `$ sleep 1`."
- Problem: Only `long-tool` gets a prompt or a directive. For the other thirteen conditions the card gives no prompt, key, or directive, and the scripted harness can make several conditions in more than one way (for example `permission` and `question` can only use `$ !ask`, `two-prompts` needs two `prompt-open` events, `interrupt` needs an interrupt, and `turn-end-background` needs a background process). Different recipes make different signals and expected states.
- Options: (a) list one exact prompt, key and directive for each condition in the card, using the scripted harness language of conventions section 7 and the hook command where a condition needs an event that has no directive (for example `ready`: start with `$ true` and wait for its end; `turn-end`: `$ echo hi`; `turn-end-background`: `$ sleep 2 &`; `permission` and `question`: `$ !ask go` with and without an answer; `answer-yes`: `$ !ask go`, key `y`; `answer-no`: `$ !ask go`, key `n`; `two-prompts`: a line that emits two `prompt-open` hooks then one `prompt-answer`; `interrupt`: `$ sleep 10` then 0x03; `signed-out`, `limited`, `failed`: `$ !fail signed-out x`, `$ !fail limited x`, `$ !fail failed x`; `exited`: `$ !exit 0`) (b) let the recorder choose the recipe in its own file without a card list
- Proposal: (a), because the fixture data must be reproducible from the card and different recipes make different `at` values and different `expected` states; a person should choose the exact recipe before the recorder is written.
- Evidence: `CONDITIONS` has 14 ids in M3-S4-T10 step 1; M3-S3-T02 gives the only directives `$ !ask` and `$ !exit`; conventions section 7 adds `$ !fail` and `$ !helper`.
- Status: answered

Answer: a, with these recipes. `two-prompts` runs two lines before `$ sleep 1`: each one gives `manamurl hook` a `prompt-open` with its own `prompt` identifier, and a third line gives the `prompt-answer` of the first one. The commands of the harness run with `sh -c`, and the recorder has its own `manamurl` first in `PATH`, thus no new directive is necessary. `question` is `$ !ask go` and `permission` is `$ !ask permit`, each without an answer; the recorder ends the run after the event. `interrupt` sends 0x03 after 500 ms. If a recipe does not give a state that `CONDITIONS` permits, the card stops with a question: the list of permitted states does not change.

## Q-282 The expected list of a fixture has no rule for its times, sources and background values

- Task: M3-S4-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T11 step 5 against M3-S4-T10 ExpectedState
- Quote: "Write `expected` from `states` of `CONDITIONS` and never from the player."
- Problem: `ExpectedState` is `{ at: number; state: string; source: string; background?: number }`. The step gives the state values from `CONDITIONS` but not the `at` of each entry, the `source` (`event`, `record`, `activity`, `process` or `none`) or the `background` number. A fixture can have one entry or several, and `compareFixture` compares source and optional background.
- Options: (a) write one expected entry for each signal at whose time the state's permitted state is reached, with `at` equal to that signal's time, `state` the permitted state from `CONDITIONS`, `source` the source that the fixture's signal gives (`event` for an event signal, `record` for a record line, `process` for exit, `activity`/`screen` for output), and `background` equal to the `background` field of the `turn-end` event only when `CONDITIONS` has `background: true` (b) write one expected entry at the last signal time with the state and source of that last signal
- Proposal: (a), because each expected state then has the time of the signal that must produce it and the same source that a real run shows; the last-only form would miss a state that must hold between signals, and AST-48 needs the source compared too.
- Evidence: M3-S4-T10 Gives `ExpectedState = { at: number; state: string; source: string; background?: number }` and step 6 compares source and expected background; M3-S4-T11 step 5 gives only the state source.
- Status: answered

Answer: a. If an event and a record line of one moment give the same state, the source is `event`.

## Q-283 The quiet harness definition and its full PATH are not given

- Task: M3-S4-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-04.md M3-S4-T12 step 3 and M3-S4-T04 step 8
- Quote: "The harness of this project is a copy of the scripted definition with the identifier `quiet` and with `/home/agent/bin` first in `env.PATH`." / "add a second item `quiet` to the file `harnessDefinitions` of the target: a copy of the scripted definition with `/home/agent/bin` first in `env.PATH`."
- Problem: Neither card gives the complete value of `env.PATH`, and the scripted definition has no `PATH` member to put `/home/agent/bin` before; the container `PATH` comes from `images/workspace/Containerfile`. T12 also has no helper to write a second definition: `writeScriptedDefinition` is the only definition helper in its Uses and writes only the `scripted` item. Without a base `PATH`, the quiet harness cannot find `sh`, `bun` or `manamurl`.
- Options: (a) define the quiet item from the written `scripted` item with `id: "quiet"` and `env.PATH` equal to `/home/agent/bin:/home/agent/.local/bin:/opt/manamurl/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`, write both items to `harnessDefinitions` before `startServe` in T04 and before `serve` in T12, and select the harness with `project add ... --harness quiet` in T12 (b) another exact `PATH` value and writer
- Proposal: (a), because `images/workspace/Containerfile` sets `PATH=/home/agent/.local/bin:/opt/manamurl/bin:${PATH}` on Ubuntu's default `/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`, and this value keeps every program that the scripted harness needs while making `/home/agent/bin/manamurl` win.
- Evidence: `images/workspace/Containerfile` line 8; `images/pins.json` `osImage` is `docker.io/library/ubuntu`; M3-S3-T02b step 3 writes only one item in `writeScriptedDefinition`.
- Status: answered

Answer: a. The card examines the value one time in the test: `PATH` of the started harness is `/home/agent/bin:` and the `PATH` of the image.

## Q-284 The message texts of the server contact failures are not given

- Task: M3-S1-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T02 steps 2 and 7
- Quote: "Each other read error gives `failure(\"not_readable\", ...)`. A text that is not JSON, an absent field, and a token that `parseSecret` refuses give `failure(\"not_correct\", ...)`." / "If the write fails, stop the server and return `failure(\"file-not-writable\", ...)`."
- Problem: The specification tables 9 and 27 do not give the message texts of these three failures, and no existing source file reads or writes the server contact file. `plan.py check --warnings` reports a failure-text warning for both steps.
- Options: (a) `not_readable` keeps the message of `readPrivateFile` (the disk error text), `not_correct` is `failure("not_correct", "The server contact file is not correct.")`, and `file-not-writable` keeps the message of `writeServerContact` (the disk error text); (b) another exact set of texts
- Proposal: (a), because `src/controller/data-model/private-file.ts` already returns the disk error text for the two file errors and one fixed sentence for invalid contents keeps the token out of every message.
- Evidence: `src/controller/data-model/private-file.ts` `readPrivateFile` and `writePrivateFile`; `plan.py check docs/build/m3-agent/sprint-01.md --warnings` lines for M3-S1-T02 steps 2 and 7.
- Status: answered

Answer: a.

## Q-285 The exact next-step sentences of NEXT_STEP are not given

- Task: M3-S1-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T04 step 1; src/shared/api/errors.ts `NEXT_STEP`
- Quote: "export `ApiError`, `apiErrorSchema` with the fields of table 27, and `NEXT_STEP` with one sentence for each `ErrorCode`, for example `Correct the value and try again.` for `parameter-not-valid`."
- Problem: The specification gives table 28's condition for each code but no next-step sentence, and only one example is in the card. The `NEXT_STEP` value is shown in every error answer under DGN-24.
- Options: (a) add one exact sentence for every code of `ERROR_CODES` to step 1 of the card; (b) keep one fixed sentence for all codes; the tests of API-12 DGN-16 check only that the keys equal `ERROR_CODES` and that no sentence is empty
- Proposal: (a), because DGN-16 requires a next step that gives the person one action, and table 28 gives the condition of each code but not the action.
- Evidence: `src/shared/errors/error-codes.ts` and table 28 of `docs/specs/interfaces/server-interface.md`; the test `API-12 DGN-16` asserts only the keys and non-empty values.
- Status: answered

Answer: a, with these sentences. An addition of the orchestrator to the specification.

| Code | Sentence |
| --- | --- |
| `parameter-not-valid` | Correct the value and try again. |
| `json-not-valid` | Send one JSON object with the content type application/json. |
| `operation-id-absent` | Send the change again with an operation identifier. |
| `operation-id-expired` | Examine the clock of this machine and try again. |
| `template-field-empty` | Give each field of the template a value and try again. |
| `token-not-valid` | Run "manamurl" to open the window with a new sign-in code. |
| `code-not-valid` | Run "manamurl" to get a new sign-in code. |
| `origin-not-permitted` | Run "manamurl" to open the window with its correct address. |
| `method-not-known` | Examine that the client and the server have the same version. |
| `verb-not-correct` | Send the call with POST. |
| `version-not-supported` | Install the same version of the client and the server. |
| `operation-id-reused` | Send the change again with a new operation identifier. |
| `revision-old` | Read the object again and repeat the change. |
| `effect-changed` | Read the new effect and confirm it again. |
| `loss-not-confirmed` | Read what is lost and confirm the loss, or save the work first. |
| `confirmation-necessary` | Read the effect and confirm the operation. |
| `name-in-use` | Use a different name. |
| `object-in-use` | Remove the objects that use it and try again. |
| `state-not-permitted` | Read the state of the object and use an operation that this state permits. |
| `not-owner` | Take over the workspace and try again. |
| `file-conflict` | Compare the two versions of the file and save again. |
| `harness-prompt-open` | Answer the question of the agent, or permit the input. |
| `port-in-use` | Use a different port, or end the program that uses it. |
| `branch-protected` | Use a different branch. |
| `commit-changed` | Read the newer commit and decide again. |
| `request-ended` | Read the present state. No answer is necessary. |
| `body-too-large` | Send less data in one call. |
| `rate-limit` | Wait for one minute and try again. |
| `object-not-known` | Read the list of the objects and use a name that it has. |
| `host-no-answer` | Examine the connection to the host and try again. |
| `host-refused` | Examine the login of the host with ssh and try again. |
| `engine-no-answer` | Start the engine service of the host and try again. |
| `engine-refused` | Read the text of the engine and correct the cause. |
| `seccomp-absent` | Use a host whose engine applies seccomp profiles. |
| `audit-failed` | Read the failed check and correct the settings of the engine. |
| `resource-limit` | Remove an object that you do not need, or raise the limit. |
| `image-failed` | Read the output of the build and try again. |
| `workspace-no-answer` | Wait for the link, or start the workspace again. |
| `supervisor-too-old` | Start the workspace again. |
| `function-not-available` | Start the workspace again to get the present supervisor. |
| `network-route-absent` | Start the workspace again. |
| `snapshot-failed` | Read the cause and try again. Do not remove the workspace before it. |
| `checkpoint-failed` | Read the cause and try again. |
| `file-not-readable` | Examine that the file exists and that you can read it. |
| `path-not-permitted` | Use a path in the permitted directory. |
| `git-failed` | Read the text of git and correct the cause. |
| `origin-no-answer` | Examine the network and the address of the origin, and try again. |
| `origin-refused` | Examine your access to the origin and try again. |
| `provider-no-answer` | Examine the network and try again. |
| `provider-refused` | Examine the login or the key of the provider and try again. |
| `login-absent` | Sign in to the provider with "manamurl login" and try again. |
| `harness-not-available` | Examine the harness definition and its version. |
| `device-not-available` | Connect the device, or end the program that uses it. |
| `store-not-writable` | Examine the free space and the permissions of the Manamurl directory. |
| `file-not-writable` | Examine the free space and the permissions of the file. |
| `settings-not-valid` | Correct the settings file and try again. |
| `result-not-known` | Read the present state before you try again. |
| `not-available-in-demo` | Use Manamurl without the demo mode for this operation. |
| `internal-error` | Read the log for the cause. |

## Q-286 The Host form of an IPv6 address in windowAddresses is not given

- Task: M3-S1-T05
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T05 step 1 and step 2; M3-S1-T01 step 2
- Quote: "The result is `127.0.0.1:<port>`, `localhost:<port>` and `<address>:<port>` without a double entry." / "the header `Host` in small letters must be in the list."
- Problem: For the permitted loopback address `::1`, `<address>:<port>` gives `::1:4310`, but an HTTP `Host` header and T01's URL use `[::1]:4310`. The card does not state whether `windowAddresses` adds the square brackets for IPv6.
- Options: (a) `windowAddresses` writes `[<address>]:<port>` when the address contains `:`, as T01's `url` does; (b) keep `<address>:<port>` and refuse all IPv6 Host headers
- Proposal: (a), because T01 permits `::1` and gives its URL with square brackets, and a browser sends the bracketed form in the `Host` and `Origin` headers.
- Evidence: `docs/build/m3-agent/sprint-01.md` M3-S1-T01 step 2: "`url` is `http://<address>:<port>`, with square brackets around an IPv6 address."
- Status: answered

Answer: a.

## Q-287 Handler.examine has two return types in the card

- Task: M3-S1-T08
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T08 Gives `Handler` and step 1, step 7, table Tests row `API-16: a repeat after an interruption examines the effect`
- Quote: Gives: "`examine?(params: unknown, context: CallContext): Promise<Outcome<unknown, ErrorCode>>`"; step 1: "Its `success` has a value of the type `Found<unknown>`: found with the result of the method, or absent."; test: "`examine` with `success(found(5))` gives 5 ... `success(ABSENT)` gives 1 run"
- Problem: The Gives signature says the success value of `examine` is `unknown`, while step 1, step 7 and the tests require `success` with a `Found<unknown>` value. The signature cannot be changed in this preparation session (Gives is fixed).
- Options: (a) change the Gives signature of `Handler.examine` to `Promise<Outcome<Found<unknown>, ErrorCode>>`; (b) change step 1, step 7 and the tests to use an `Outcome<unknown>` value
- Proposal: (a), because the tests pass `success(found(5))` and `success(ABSENT)`, and the later cards (M3-S2-T08 `lifecycleHandlers`, M3-S2-T13 `terminal.shell`) expect `examine` to answer a `Found` value or `ABSENT`.
- Evidence: M3-S1-T08 Gives `Handler`; step 1 and step 7; test row `API-16: a repeat after an interruption examines the effect`; `docs/build/m3-agent/sprint-02.md` M3-S2-T08 step 6 says `examine` gives its `workspaceObject` or `ABSENT`.
- Status: answered

Answer: a.

## Q-288 The failure messages of operation-id-absent and operation-id-reused are not given

- Task: M3-S1-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T08 steps 4 and 5
- Quote: "Without `context.operation`, give `failure(\"operation-id-absent\", ...)`." / "A different method or hash gives `failure(\"operation-id-reused\", ...)` and runs nothing (API-17)."
- Problem: The card gives neither message text, and no specification decides them. `plan.py check --warnings` reports failure-text warnings for steps 4 and 5.
- Options: (a) `failure("operation-id-absent", "The change has no operation identifier.")` and `failure("operation-id-reused", "the operation identifier belongs to a different operation")`; (b) another exact pair
- Proposal: (a), because the second text is the existing message of `src/controller/store/run-operation.ts` for the same condition, and the first states the table 28 condition of `operation-id-absent`.
- Evidence: `src/controller/store/run-operation.ts` `reusedIdentifier`; table 28 of `docs/specs/interfaces/server-interface.md`; `plan.py check docs/build/m3-agent/sprint-01.md --warnings` lines for M3-S1-T08 steps 4 and 5.
- Status: answered

Answer: a, with the second text as a sentence: `The operation identifier belongs to a different operation.`

## Q-289 The message texts of the client results that are not known are not given

- Task: M3-S1-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T09 steps 4 and 5
- Quote: step 4: "`outcome: \"not known\"` gives `unknown(\"no_answer\", <cause>)`."; step 5: "Without a connection, give `unknown(\"no_answer\", ...)`; at the time limit `unknown(\"timeout\", ...)`; for a connection that ends in the answer `unknown(\"connection_lost\", ...)`; for each other body `unknown(\"bad_answer\", ...)`."
- Problem: The specification gives the result kinds and the client is told to record not known, but no message text is given for these five cases. The card has placeholders in both steps.
- Options: (a) use `error.cause` for the server's `outcome: "not known"`; `"The server did not answer."` for no connection; `"the request has no answer before its time limit"` for timeout; `"the link is closed before the answer"` for connection lost; and `"the answer does not have the fields of its operation"` for bad answer; (b) another exact set of texts
- Proposal: (a), because the timeout and bad-answer texts already exist in `src/shared/link/session.ts`, the server error already gives its `cause`, and the no-connection text matches the supervisor no-answer wording.
- Evidence: `src/shared/link/session.ts` lines 27 and 29 (`TIMEOUT_TEXT`, `BAD_ANSWER_TEXT`); `src/controller/transport/workspace-link.ts` `CONNECTION_LOST_TEXT`; `docs/build/m3-agent/sprint-01.md` M3-S1-T09 steps 4 and 5.
- Status: answered

Answer: `error.cause` for `outcome: "not known"`. The others: `The server did not answer.` without a connection, `The server did not answer before the time limit.` at the time limit, `The connection ended before the answer.` for a lost connection, and `The answer of the server is not correct.` for a bad answer.

## Q-290 The sources of several fields of Workspace in workspaceObject are not given

- Task: M3-S1-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T10 step 5; table 16 row `Workspace` of `docs/specs/interfaces/server-interface.md`
- Quote: "Export `workspaceObject`. It reads the record with `workspaceKind`; `state` is the stored state, and `shown.state` of the view gives `shown`. `terminals` has one entry for each of `terminals()` of `statusOf`, and is empty without an open link."
- Problem: Table 16 requires `harness`, `branch`, `base`, `stateAt`, `controlled`, and `route` (and optional `model`, `role`, `parentId`, `cause`, `archivedAt`, `pinnedAt`). The card gives sources only for `state`, `shown` and `terminals`; no source is given for `stateAt`, `controlled`, `route`, `cause`, or the mapping of `harness`/`model` from the workspace record or project.
- Options: (a) `harness` and `model` from the record's `startSettings` (or project defaults), `branch`/`base` from the record, `controlled` from `view.own`, `cause` from `view.shown.cause`, `route` `"fail"` if the record has `networkFault` else `"ok"`, `stateAt` from the controller clock, `role`/`parentId` from the record, and omit `archivedAt`, `pinnedAt`, `agent` and `progress` until M3-S2/M3-S3 add them; (b) another exact mapping
- Proposal: (a), because each named field has that source in the existing record or view, and the later cards M3-S2-T08 and M3-S3-T08b add `pinnedAt` and `agent` in separate steps.
- Evidence: `src/shared/records/projects.ts` `workspaceSchema`; `src/controller/lifecycle/workspace-view.ts` `WorkspaceView`; `src/controller/lifecycle/create-workspace.ts` `startSettings`; `docs/build/spec-gaps.md` row "Fields of a workspace record for clients" (M3-S2-T08).
- Status: answered

Answer: a, with two changes. `stateAt` is the time of the last change of the state and never the present time, because `sortWorkspaces` (M3-S2-T08b) and each client use it: `LifecycleData` gets the optional field `stateAt`, and `changeState` and each function that makes a workspace record write `clock.now()` into it in the same transaction as the state. A record without the field gives 0. For this, M3-S1-T10 can change `src/shared/records/lifecycle-data.ts`, `src/controller/lifecycle/transitions.ts`, the files that make a workspace record, and their tests, only for this field. `route` is `fail` with `networkFault`, `not known` if `shown.state` is `unreachable` or the workspace is not controlled, and `ok` in the other cases.

## Q-291 The source of Host.facts and lastCheck in hostObject is not given

- Task: M3-S1-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T10 step 4; table 16 rows `Host` and `HostFacts`
- Quote: "The host state comes from `controller.hosts.status`. `containersKnown` is `true` only for an `online` host with a container list."
- Problem: Table 16 gives the `Host` object optional `facts` and `lastCheck`, but the card gives no source or conversion for them. Existing `HostFacts` has `engine`/`system`/`mark` with `Known` values and uses the processor name `x86_64`, while table 16 uses flat names such as `arch` with `"x64"`, and `cgroup`/`nesting` have no direct existing fact.
- Options: (a) fill `facts` only from known members of `status.facts` with the table 16 names and map `x86_64` to `x64`, leave unknown and unsupported facts out, and use `status.lastGoodCheck` for `lastCheck` or omit it when absent; (b) another exact mapping
- Proposal: (a), because table 16 says an absent fact field means that the fact is not known, and the existing `Known` values already say which facts are known.
- Evidence: `src/controller/hosts/examination.ts` `HostFacts`; `src/controller/hosts/engine-facts.ts` `EngineFacts`; `src/controller/hosts/system-facts.ts` `SystemFacts`; `src/controller/hosts/host-state.ts` `HostStatus`.
- Status: answered

Answer: a.

## Q-292 The result of agent.seen when Store.put fails is not given

- Task: M3-S1-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T10 step 8; M3-S1-T10c test row `STO-3: a change that the store refuses gives its cause`
- Quote: "`agent.seen` writes a `seenMarkKind` record with `Store.put`: the workspace, the turn and `clock.now()`." / test: "`agent.seen` gives `failure` with the reason `store-not-writable`. `error.cause` contains `disk refused the write`, and `state` has no seen mark."
- Problem: `Store.put` returns `Outcome<number, StoreRefusal>`, whose reasons are `not_writable`, `invalid`, `write_timeout` and `bad_record`, not an `ErrorCode`. The card does not say whether `agent.seen` maps that failure to `store-not-writable` or how it keeps the store message; `Handler.run` requires `Outcome<unknown, ErrorCode>`.
- Options: (a) a `failure` of `Store.put` gives `failure("store-not-writable", result.message)` and an `unknown` gives `unknown(result.cause, result.message)`; (b) another exact mapping
- Proposal: (a), because it keeps the store's message (which contains the disk refusal) and T10c expects `store-not-writable`; `withCode` in M3-S1-T08 already makes the same mapping for store refusals.
- Evidence: `src/controller/store/store.ts` `StoreRefusal` and `Store.put`; `src/controller/server-interface/call-target.ts` planned `Handler`; `docs/build/m3-agent/sprint-01.md` M3-S1-T10c test row STO-3.
- Status: answered

Answer: a.

## Q-293 The message text of failure("refused", ...) in runRenewal is not given

- Task: M3-S8-T01
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T01 step 5
- Quote: "An exit code other than 0 gives `failure(\"refused\", ...)` with the last 20 lines of the terminal in `externalText`, after `redact` of the registry of secret values."
- Problem: `failure` requires a message for a person, but the card gives only the reason and the `externalText`. Neither the requirement text LGN-32 to LGN-36 nor section 4 "Renewal" of docs/specs/agents/logins.md gives the message sentence.
- Options: (a) message `The renewal command ended with exit code <exit code>.` with the last 20 lines in `externalText` (b) reuse the sentence of another card for a program that ended with a nonzero code
- Proposal: a, because it names the actual outcome without a token and keeps the command output in `externalText` as ENG-7 requires.
- Evidence: `plan.py check docs/build/m3-agent/sprint-08.md --warnings` prints `WARNING [failure-text] step 5 gives a failure without the text of its message: refused`.
- Status: answered

Answer: a.

## Q-294 The message text of unknown("timeout", ...) in Rooms.waitForEnd is not given

- Task: M3-S8-T01
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T01 step 2
- Quote: "At the limit it gives `unknown(\"timeout\", ...)`."
- Problem: The `unknown` result needs a message for a person, and the card gives none. Neither the requirement text LGN-32 to LGN-36 nor section 4 "Renewal" of docs/specs/agents/logins.md or the room card M3-S7-T04b gives that text.
- Options: (a) message `The room did not end within <limitMs> ms.` (b) another fixed sentence that names the room terminal and the limit
- Proposal: a, because it states the limit that was reached and contains no text from the terminal.
- Evidence: `src/controller/logins/room.ts` does not exist before M3-S7-T04b, and no source file has `waitForEnd`.
- Status: answered

Answer: a, with the time in seconds: `The room did not end in <seconds> seconds.`

## Q-295 runRenewal has no stated source for the provider AccountElement or the scopes

- Task: M3-S8-T01
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T01 steps 3 and 4 and Uses
- Quote: "A login without a refresh token, or a provider without `renew`, gives `no_refresh_token` and opens no room." / "With `variables`, give the refresh token and the scopes in `env` under these names."
- Problem: `runRenewal` receives a `StoredLogin` with `providerId`, but the card does not say how it finds the `AccountElement` with `renew` when several harnesses may carry the provider, and its Uses has no `Controller.harnesses`. It also does not say where `scopes` comes from: `readAccountFile` returns only `values`, `account` and `expiresAt`, and `LoginValues` has no scopes field.
- Options: (a) `runRenewal` takes the first harness of `controller.harnesses.list()` whose `accounts` has `login.providerId` and that has `renew`, as M3-S7-T04c does for `signIn`, and reads scopes from the account file text in `values.files` with `element.file.fields.scopes` (b) add `scopes` to `LoginValues` in M3-S7-T02 and return it from `readAccountFile` in M3-S7-T04c
- Proposal: a, because it stays inside M3-S8-T01's Files and uses the same first-matching-harness rule as the sign-in card.
- Evidence: `readAccountFile` in M3-S7-T04c returns `{ values: LoginValues; account?: string; expiresAt?: number }`; `LoginValues` in M3-S7-T02 is `{ files, accessToken?, refreshToken? }`; `Controller` gains `harnesses` in M3-S3-T01.
- Status: answered

Answer: a.

## Q-296 The test of checkRenewal says startAccountServer gives an Outcome with other_account

- Task: M3-S8-T02
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T02 test `LGN-37: files of a different account are refused`; M3-S7-T04 Gives `startAccountServer`
- Quote: "The answer of `startAccountServer` in the mode `other-account` gives `failure` with `other_account` and a text that starts with `The renewal gave the account `, ends with `, expected person@example.test.` and contains no token."
- Problem: `startAccountServer(options?)` returns `Promise<AccountServer>`, not an `Outcome`; only the pure function `checkRenewal` returns `failure("other_account", ...)`. The card does not say how the test gets the other-account `RenewedAccount` values from the server or why `runRenewal` is in `Uses` when the test file is `check-renewal.test.ts`.
- Options: (a) the test builds the `RenewedAccount` for `other@example.test` directly and calls `checkRenewal`, and `startAccountServer` and `runRenewal` leave `Uses` (b) the test starts `startAccountServer` in mode `other-account`, reads its token answer with `fetch`, maps it to `RenewedAccount`, and calls `checkRenewal`
- Proposal: a, because `checkRenewal` is a pure function and the other tests of the file give it constructed values; this also removes two unused `Uses` entries.
- Evidence: M3-S7-T04 Gives `startAccountServer(options?: { port?: number; mode?: AccountMode }): Promise<AccountServer>`; M3-S8-T02 Gives `checkRenewal(current, next, refreshReusable): Outcome<RenewedAccount, "other_account" | "earlier_expiry" | "bad_file">`.
- Status: answered

Answer: a.

## Q-297 renewLogin gives no paramsHash for runOperation

- Task: M3-S8-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T03 step 2
- Quote: "It runs through `runOperation` with a new identifier, the method `login.renew` and the login as the object."
- Problem: `runOperation` requires a `paramsHash` string in its request, and the card gives no value for it. It also says two calls for one login at the same time get the same promise, but a new identifier for each call makes `runOperation` treat them as two operations; the card does not say to keep an in-flight promise for the login.
- Options: (a) `paramsHash` is the SHA-256 hex of `JSON.stringify({ id: login.id })`, and `renewLogin` keeps an in-memory promise for each login identifier until it ends (b) `paramsHash` is the SHA-256 hex of the empty text and the duplicate call is expected to pass the same operation identifier
- Proposal: a, because `runOperation` identifies an operation by its identifier and hash, while "two calls ... at the same time get the same promise" needs one in-flight promise for the login.
- Evidence: `src/controller/store/run-operation.ts` lines 103-108 and 128-147 deduplicate by `request.id` only and require `paramsHash`.
- Status: answered

Answer: a. The promise of a login is removed when it ends, also after an exception.

## Q-298 Step 4 gives no way to read the room account file after an unknown result

- Task: M3-S8-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T03 step 4 and Uses
- Quote: "If the result of the command is `unknown` and the room still answers, read its account file one time. A correct new file counts as the result."
- Problem: The card does not say which function reads the account file, how the harness `AccountElement` for the provider is found, or what "the room still answers" means. Its Uses list is already at the limit of 12 and has neither `readAccountFile` nor `Controller.harnesses`; `runRenewal` in M3-S8-T01 does not return the account element or the raw files after an unknown result.
- Options: (a) step 4 adds `readAccountFile` and `Controller.harnesses` to Uses (removing an unused entry such as `loginViews`) and checks that `rooms.get(room)` is found and `controller.rooms.link(room)` is found, then calls `exec` `cat` and `readAccountFile` with the same harness element that `runRenewal` used (b) M3-S8-T01 returns the account element or a reader in its result and T03 reuses it
- Proposal: a, because it makes no change to M3-S8-T01's Gives and uses the existing room and sign-in functions.
- Evidence: M3-S8-T01 Gives `runRenewal(...): Promise<{ room?: string; result: Outcome<RenewedAccount, ...> }>`; M3-S7-T04b `Rooms` has `get(id)` and `link(id)` but its `exec` is on `Rooms`; M3-S7-T04c Gives `readAccountFile`.
- Status: answered

Answer: a. The room still answers if `rooms.get` finds it and its link is open. A read that fails keeps the `unknown`, and the present login stays as it is.

## Q-299 The login-renewal problem has no makeError fields

- Task: M3-S8-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T03 step 5
- Quote: "Raise the problem `login-renewal:<login id>:<cause>` with the name, the cause, the time at which the access ends and the next step `manamurl login <provider>`. The same key gives no second message."
- Problem: `Problems.raise` takes an `ErrorBody` built with `makeError`, which requires `code`, `outcome`, `what`, `cause`, `next` and `request`; the card gives no `code`, `outcome`, exact `what` sentence, cause text format or request identifier source. LGN-38 and LGN-39 do not decide them either. The failure message of step 5 for the renewal itself is independent of this problem text.
- Options: (a) `code: "login-renewal"`, `outcome: "failure"`, `what: \`The login <name> could not be renewed.\``, `cause: { known: true, text: \`<cause>. The access ends at <ISO time>.\` }`, `next: \`manamurl login <provider>\``, `request: newRequestId(controller.ids)` (b) another exact set
- Proposal: a, because it names the login, the cause and the expiration time without a token, and matches the next step the card gives.
- Evidence: `src/shared/errors/error-message.ts` `makeError` requires the six fields; `src/controller/diagnostics/problems.ts` `Problems.raise(key, error: ErrorBody)` takes the result.
- Status: answered

Answer: a.

## Q-300 Files does not name login-changes.ts, which must clear toSend at a controller start

- Task: M3-S8-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T03 step 6 and Files
- Quote: "At a start of the controller, `LoginChanges` sends the present list to each workspace; set `toSend` to `false` after it."
- Problem: `LoginChanges` lives in `src/controller/logins/login-changes.ts`, which M3-S7-T08b creates and this card's Files does not name. The existing `sendToAll` and `onLinkOpen` know nothing of the new `toSend` field, so the card cannot make the controller start clear it without editing that file (or start-controller.ts).
- Options: (a) add `src/controller/logins/login-changes.ts` to Files and change `sendToAll`/`onLinkOpen` to clear `toSend` for each login after a successful send (b) drop step 6 from this card and let a later card handle `toSend`
- Proposal: a, because LGN-38 needs the stored renewed login to be sent at the next controller start and only `LoginChanges` does that send.
- Evidence: M3-S7-T08b Gives `LoginChanges` in `src/controller/logins/login-changes.ts`; M3-S8-T03 Files lists `renew-login.ts`, `credentials.ts`, `login-view.ts` and the two test files only.
- Status: answered

Answer: a. T03 can change `src/controller/logins/login-changes.ts`. `toSend` becomes `false` only when each running workspace got the list or is in the set of the workspaces that wait.

## Q-301 The no_eligible_host message format for several hosts is open

- Task: M3-S8-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T05 step 2
- Quote: "Without an eligible host, give `failure(\"no_eligible_host\", \"No host can renew the login: <name> is <state>, account logins <on or off>; ...\")` with each host."
- Problem: The template shows one host followed by `; ...`, but does not give the separator or punctuation for several hosts. The test fixes the single-host text only (`No host can renew the login: local is not_known, account logins on`), so the multi-host text cannot be written without a guess.
- Options: (a) repeat `<name> is <state>, account logins <on or off>` for each host joined by `; ` after `No host can renew the login: ` and with no final punctuation (b) join with `, ` or put each host on its own sentence ending in `.`
- Proposal: a, because it matches the single-host test text exactly and names every host in list order.
- Evidence: M3-S8-T05 test `LGN-34: a host with an unknown state is not selected` expects exactly `No host can renew the login: local is not_known, account logins on`; no requirement text in LGN-33 or LGN-34 gives a multi-host sentence.
- Status: answered

Answer: a.

## Q-302 secretHandlers has no codes for person_only and store_refused

- Task: M3-S8-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T06 step 7 and Gives `SecretRefusal`
- Quote: "Map `bad_name`, `reserved_name` and `empty` to `parameter-not-valid`, `no_project` and `absent` to `object-not-known`, `not_readable` to `file-not-readable` and `not_writable` to `file-not-writable`."
- Problem: `SecretRefusal` also contains `person_only` and `store_refused` (through `CredentialRefusal`), and the card maps neither to an `ErrorCode`. The handler must give one code for each reason of the union. LGN/PRJ requirements and table 28 of server-interface do not give this reason-to-code mapping.
- Options: (a) `person_only` to `internal-error`, and `store_refused` to `store-not-writable` (b) `person_only` to `state-not-permitted` and `store_refused` to `internal-error`
- Proposal: a, because a handler is always called by a person, so `person_only` is an internal fault, and the other cards of M3 (M3-S12-T03 and M3-S13-T10) map `person_only` to `internal-error` and store refusals to `store-not-writable`.
- Evidence: M3-S8-T06 Gives `SecretRefusal = "person_only" | "bad_name" | "reserved_name" | "empty" | "no_project" | "absent" | CredentialRefusal`; M3-S7-T02 Gives `CredentialRefusal = "not_readable" | "not_writable" | "store_refused"`.
- Status: answered

Answer: a.

## Q-303 The failure message texts of checkSecretName and openSecrets are not given

- Task: M3-S8-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T06 steps 1, 2, 5 and 7
- Quote: "The message has the name and never the value."
- Problem: The card gives the refusal reasons `bad_name`, `reserved_name`, `empty`, `no_project` and `absent`, and a content rule for their messages, but no exact sentence for any of them. PRJ-31, PRJ-32 and table 4 do not give the messages either, so the cause that the server shows cannot be written without a guess.
- Options: (a) `The secret name <name> is not valid.` for `bad_name`; `The secret name <name> is reserved.` for `reserved_name`; `The secret <name> is empty.` for `empty`; `There is no project <scope>.` for `no_project`; `There is no secret <name> in that range.` for `absent` (b) another exact sentence for each reason
- Proposal: a, because each sentence names the secret or project and never `value`, as step 7 requires, and keeps the reason words from step 1.
- Evidence: `docs/specs/controller/projects.md` section 4.6 and requirements PRJ-31, PRJ-32, PRJ-33 contain no message text; `src/controller/caller.ts` `onlyPerson` uses its own message.
- Status: answered

Answer: a.

## Q-304 Files does not name secret-calls.ts, which must map the three new secret limits

- Task: M3-S8-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T07 Files and step 6
- Quote: "A refusal gives `failure` with its reason, and the server maps the three reasons to `parameter-not-valid`."
- Problem: The server mapping of `SecretRefusal` reasons is in `src/controller/projects/secret-calls.ts`, which M3-S8-T06 creates and M3-S8-T07's Files does not name. Without editing that file, the three new reasons `too_many`, `too_large` and `total_too_large` have no code in the handler.
- Options: (a) add `src/controller/projects/secret-calls.ts` to Files and map the three reasons to `parameter-not-valid` there (b) move the reason-to-code map into `secrets.ts`
- Proposal: a, because the handler map belongs with the other secret handler mappings in `secret-calls.ts`.
- Evidence: M3-S8-T06 step 7 maps the reasons in `secret-calls.ts`; M3-S8-T07 Files lists only `secret-limits.ts`, `secrets.ts` and `secret-limits.test.ts`.
- Status: answered

Answer: a. T07 can change `src/controller/projects/secret-calls.ts`.

## Q-305 The <project> placeholder in the too_many message is not defined

- Task: M3-S8-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T07 step 3
- Quote: "Above 100 secrets of the project, the message is `A project can have at most 100 secrets. <project> has 100.`"
- Problem: The card does not say whether `<project>` is the project name or the project identifier. The total message test uses `<project name>`, but the too_many test does not assert the message, and PRJ-65 only requires the message to name the limit.
- Options: (a) `<project>` is the project name everywhere (b) `<project>` is the project identifier in too_many and the name in total
- Proposal: a, because the `projects` argument of `checkSecretLimits` carries `name` and `id` and the total message already uses the project name for a person.
- Evidence: M3-S8-T07 step 4 and the test `PRJ-65 PRJ-66: the total of 1 MiB is examined for each project and harness` write `<project name>`.
- Status: answered

Answer: a.

## Q-306 The `<cause>` text of the damaged key file message is not given

- Task: M3-S8-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T08 step 1
- Quote: "The message is `The key file <path> is not readable: <cause>.` and has no part of its contents."
- Problem: The card gives the message frame and forbids contents in it, but does not give the `<cause>` sentence for each damage case: text that is not JSON, a `secret ` key with a bad name, a `secret ` key with an empty value, and a directory at the path. PRJ-39 and PRJ-40 require the cause to be shown but give no text.
- Options: (a) fixed causes `the text is not JSON`, `the secret key <scope> <name> is not valid`, `the secret key <scope> <name> is empty`, and `the path is a directory`, never the value or file contents (b) reuse the raw error text of the file or JSON parse
- Proposal: a, because b can quote file contents in the message, which step 1 forbids.
- Evidence: M3-S7-T02 step 3 only says a `not_readable` or `damaged` file gives `failure("not_readable", ...)`; no message is fixed there; PRJ-39/PRJ-40 give no sentence.
- Status: answered

Answer: a, with a change: no cause has a scope, a name or another part of the file, because step 1 forbids it and a damaged key can have a secret value in the wrong place. The causes are `the text is not JSON`, `a secret has a name that is not valid`, `a secret has no value` and `the path is a directory`.

## Q-307 Step 2 gives a start failure a next step that Outcome cannot carry

- Task: M3-S8-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T08 step 2 and Files
- Quote: "A `failure` refuses the start (PRJ-39) with the message of `all` and the next step `Correct the file or put back a backup, then start the agent again.`"
- Problem: `buildHarnessEnvironment` returns an `Outcome` failure, which has only `message` and `externalText`; the API error `next` is added later in `answerFor`. The card's Files changes neither `start-agent.ts` nor `calls.ts`, so no place in the card can set a separate next step. M3-S7-T03b put its next step sentence in the failure message.
- Options: (a) the failure message is the message of `all` followed by a space and `Correct the file or put back a backup, then start the agent again.` (b) T08 also changes `start-agent.ts`/`calls.ts` to build the error with that `next`
- Proposal: a, because it follows M3-S7-T03b's existing `start-refused` message shape and stays within T08's Files.
- Evidence: M3-S7-T03b step 3 has message `The key file is not readable. Correct or remove it, then start the agent again.`; `buildHarnessEnvironment` Gives `Promise<Outcome<..., "not_readable" | "no_credential">>`; M3-S3-T09 `startAgent` takes only that failure's message.
- Status: answered

Answer: a. The next step of the server for this code stays also (Q-285).

## Q-308 workspaceSecrets does not say how an earlier secretsGiven entry for the same terminal is replaced

- Task: M3-S8-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T09 step 2 and Gives `WorkspaceRecord.secretsGiven`
- Quote: "It then writes `secretsGiven` for this terminal into the workspace record: the names, the scopes and the change times, never a value or a hash of a value."
- Problem: The card does not say whether an entry already present for the same terminal, scope and name is replaced, whether all entries of that terminal are replaced, or whether entries of other terminals stay. This matters for the `agent` terminal, whose name is reused by a new agent run and for T11's old-value comparison.
- Options: (a) remove all earlier entries with the same `terminal`, then add the new entries for this terminal, keeping entries of other terminals (b) replace only entries with the same `terminal`, `scope` and `name`, keeping other entries of this terminal (c) append without removal
- Proposal: a, because the terminal `agent` represents the current agent process and T11 compares each entry with the current secret; keeping an old entry for the same terminal would still show an old value after a restart.
- Evidence: M3-S8-T09 Gives `secretsGiven?: { terminal; name; scope; changedAt }[]`; M3-S8-T11 step 1 compares every entry of `secretsGiven` with the current `changedAt`; a restart starts the terminal `agent` again.
- Status: answered

Answer: a.

## Q-309 secretsNotSent and secret.left have no result for an unknown project or harness

- Task: M3-S8-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T10 steps 2 and 5 and Gives `secretsNotSent`
- Quote: "Export `secretsNotSent`: `leftOut` for a project, a harness and a host." / "Without `harness` or `hostId`, use the defaults of the project. `host` is the name of the host."
- Problem: The card does not say what `secretsNotSent` or `secret.left` do when the project identifier is unknown, when the harness identifier is unknown or incomplete, or when a given host identifier has no record. `secretsNotSent` can fail only with `not_readable`, and `secret.left` is not an `Outcome`, so the handlers cannot report these cases as `object-not-known` without a rule.
- Options: (a) add `project-not-known` and `harness-not-known` to `secretsNotSent`'s failure union and map them to `object-not-known`; `secret.left` fails the same way; an absent host record counts as logins off and returns the host identifier if no name exists (b) treat an unknown project or harness as having no secrets or no used names and always succeed
- Proposal: a, because the handler's type `Host` and `SecretScope` can name unknown objects and other handlers map `object-not-known`; b would silently report no omitted secrets.
- Evidence: M3-S8-T10 Gives `secretsNotSent(controller, projectId, harnessId, hostId): Promise<Outcome<string[], "not_readable">>` and `secret.left(...): { host: string; names: string[] }`; M3-S7-T12 `hostPermitsLogins` is false for an absent host record.
- Status: answered

Answer: a.

## Q-310 workspace.create does not say which harness and host defaults it uses for secretsNotSent

- Task: M3-S8-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T10 steps 3 and 4
- Quote: "Give the result of `workspace.create` the field `secretsNotSent` (PRJ-62, addition to the specification). It is absent if the list is empty." / "If the secrets are not readable, `workspace.create` gives `file-not-readable` and makes no record."
- Problem: `workspace.create` has optional `harness` and `hostId`, and the card does not say whether `secretsNotSent` uses those values alone or the project defaults (as `secret.left` does in step 5). It also does not say whether the failure happens before `makeWorkspaceRecord`, though step 4 requires no record.
- Options: (a) resolve `host` and `harness` with `valuesForWorkspace(input, project)` as the existing handler does for `makeWorkspaceRecord`, call `secretsNotSent(controller, projectId, values.harness, values.host)` before `makeWorkspaceRecord`, and return `failure("file-not-readable", message)` on its failure (b) pass only the fields that the request contains and let empty strings stand for defaults
- Proposal: a, because the started workspace's own defaults decide its host and harness, and `secret.left` uses the same defaults.
- Evidence: M3-S2-T08 step 4 already uses `valuesForWorkspace` for the host and other values of `workspace.create`; M3-S8-T10 step 5 says `secret.left` uses the defaults of the project.
- Status: answered

Answer: a.

## Q-311 printOmittedSecrets drops the error fields that step 3 says to print

- Task: M3-S8-T10b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T10b Gives `printOmittedSecrets` and step 3
- Quote: "`printOmittedSecrets(...): Promise<Outcome<true, ErrorCode>>`" / "If the call gives a `failure` or an `unknown`, print its error, send no change, and exit with 1, or with 2 for `unknown`."
- Problem: `ApiClient.call` returns `Outcome<unknown, ErrorCode> & { error?: ApiError }`, whose `error` has `what`, `cause`, `next` and `request`. `printOmittedSecrets` returns a plain `Outcome<true, ErrorCode>`, so it cannot pass that `ApiError` to `new`/`start`/`restart`/`launch`, and the command cannot print the server error in the `finish` form; it also has no `ErrorCode` for a local `unknown` cause. The card does not say whether `printOmittedSecrets` prints the error itself or returns it.
- Options: (a) `printOmittedSecrets` returns `Promise<Outcome<true, ErrorCode> & { error?: ApiError }>` and keeps the `error` from `ApiClient.call`; the commands turn it into a `CommandResult` with `resultOf` or `finish` (b) `printOmittedSecrets` itself prints the error with `finish` and returns a failure reason that tells the caller the exit code
- Proposal: a, because the commands already return `CommandResult` and M3-S2-T04 makes `finish` the only printer of errors; an `ApiError` must stay in the outcome to print its `what`, `cause` and `next`.
- Evidence: M3-S1-T09 Gives `ApiClient.call` as `Promise<Outcome<unknown, ErrorCode> & { error?: ApiError }>`; M3-S2-T04 Gives `resultOf` and `finish`; M3-S8-T10b Gives `printOmittedSecrets` as `Promise<Outcome<true, ErrorCode>>`.
- Status: answered

Answer: a.

## Q-312 Files does not name shared/api/state.ts for the new workspace field oldSecrets

- Task: M3-S8-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T11 step 5 and Files
- Quote: "In `state.ts`, give each workspace the field `oldSecrets` with the names of its old values. It is absent if there is none."
- Problem: `Workspace` and its schema live in `src/shared/api/state.ts` (M3-S1-T10), not in `src/controller/server-interface/state.ts`; the card's Files changes only the controller state file. Adding `oldSecrets` to the object without the schema/type change either does not type-check or sends a field that the schema drops.
- Options: (a) add `src/shared/api/state.ts` to Files and add optional `oldSecrets: string[]` to the `Workspace` schema and type, then fill it in `stateHandlers`/`workspaceObject` (b) make `oldSecrets` an unvalidated extra field in the controller's object
- Proposal: a, because `Workspace` is a valided API object of table 16 and spec-gaps.md records `oldSecrets` as an addition to disk/state; the plan keeps new API fields in the shared schema.
- Evidence: M3-S1-T10 Gives `state` in `src/shared/api/state.ts` and `Workspace` type there; M3-S8-T11 Files lists `src/controller/server-interface/state.ts` only.
- Status: answered

Answer: a. T11 can change `src/shared/api/state.ts`.

## Q-313 The range text in secret rm messages is not defined

- Task: M3-S8-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T12 steps 2 and 5
- Quote: "With it, it prints `Range: project <name>`." / "`secret rm` for a range that has no such secret exits with 1, prints `<name> is not a secret of <range>. It is a secret of: <ranges>`"
- Problem: Step 2 defines `all projects` for the all-projects range but not the `--project` text (`project <name>` leaves open whether `<name>` is what the person typed or the selected project name). Step 5 uses `<range>` in the first sentence and `<ranges>` for several ranges without giving their text or separator; the test asserts only the ending `It is a secret of: all projects`.
- Options: (a) use `all projects` or `project <selected project name>` for a range, both in `Range:` and in the `secret rm` messages, and join several range texts with `, ` (b) use the project identifier in one place and the name in another
- Proposal: a, because step 2 already uses the words `project <name>` and `all projects`, and a person sees project names, not identifiers.
- Evidence: M3-S8-T12 step 2 and the test `CLI-35: a range without the secret changes nothing`; PRJ-38/CLI-35 give no message text.
- Status: answered

Answer: a.

## Q-314 Interactive logout gives no answer handling or refusal result

- Task: M3-S8-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T13 step 4
- Quote: "`manamurl logout <name>` asks `End the access of <name>? [y/N]` on standard error; the option `--yes` omits the question."
- Problem: The card does not say which answers confirm (for example `y` and `yes` only, as M3-S2-T09b), what a different answer or the end of the input prints, which exit code it gives, or whether it sends `login.out`. It also does not say what happens without a terminal and without `--yes`.
- Options: (a) only `y` and `yes` on a terminal confirm; each other answer and the end of input give `failure("refused", "The person did not confirm.")` and the command maps `refused` to `confirmation-necessary`; without a terminal and without `--yes`, it gives the same refusal (b) without a terminal it continues without asking, as `--yes`
- Proposal: a, because it follows the confirmation rule of M3-S2-T09b and never deletes a login without the person's answer or `--yes`.
- Evidence: M3-S2-T09b step 2 uses `y`/`yes`, `failure("refused", "The person did not confirm.")` and `confirmation-necessary`; CLI-33 does not decide the interactive answer.
- Status: answered

Answer: a. This is the rule for each question of the CLI that has `[y/N]`.

## Q-315 The cell texts of the login table are not defined

- Task: M3-S8-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T13 step 1
- Quote: "`manamurl login` prints for each login: `NAME`, `GROUP`, `ACCOUNT`, `EXPIRES`, `RENEWED`, `PROJECTS`, `HARNESSES` and `COPIES`. An absent expiration time is `no known end`."
- Problem: The card gives the columns and one absent text but not the cell text of an absent account or renewed time, the time format of `EXPIRES`/`RENEWED`, or how lists of projects, harnesses and copies are written (`all`, commas, workspace names?). CLI-33 only says the login is listed without its value.
- Options: (a) ISO time for present times, `no known end` for an absent `expiresAt`, `no known renewal` for an absent `renewedAt`, `all` for projects `all`, and comma+space names for projects, harnesses and copy workspace identifiers (b) another exact set
- Proposal: a, because step 6 uses ISO time and `all projects` elsewhere, and comma+space matches the omitted-secrets list of T10b.
- Evidence: M3-S8-T13 step 1 and 6; M3-S7-T13 step 1 also lists login columns without cell formats.
- Status: answered

Answer: a. The columns that M3-S7-T13 made keep their texts (Q-255). A project and a workspace have their names if the state has them, else their identifiers.

## Q-316 login renew does not say what it prints when the new login has no expiration time

- Task: M3-S8-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T13 step 6
- Quote: "`manamurl login renew <name>` sends `login.renew`, reads the state again and prints `The login <name> ends at <ISO time>.` or the cause."
- Problem: A login can have no `expiresAt` (T02 accepts that when the current login also has none, and the list says `no known end`), but step 6 gives only the ISO-time sentence. It also does not say which `name` is used: the word the person typed or the login's name from state.
- Options: (a) use the name from state; when `expiresAt` is absent print `The login <name> has no known end.` (b) use the typed name and print `no known end` in place of the ISO time
- Proposal: a, because `findLogin` already selects the login by identifier or name and the state has the canonical name and expiration.
- Evidence: M3-S8-T02 step 3 allows an absent `expiresAt`; M3-S8-T13 step 1 says `no known end`; step 6 names only the ISO sentence.
- Status: answered

Answer: a.

## Q-317 The failure message texts of putProvider and deleteProvider are not given

- Task: M3-S8-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14 steps 2 and 3 and Gives `ProviderInput`
- Quote: "The identifier ... must match `^[a-z0-9-]{1,31}$`; else give `bad_name`. The address must be `https` without a user name and a password. `http` is accepted only for `127.0.0.1`, `::1` and `localhost`. Else give `bad_address`." / "`deleteProvider` removes the record and the key, and gives the running workspaces of its projects."
- Problem: `putProvider` and `deleteProvider` return failure reasons but the card gives no message sentence for `bad_name`, `bad_address`, `absent` or a `CredentialRefusal` (`not_readable`, `not_writable`, `store_refused`). CLI-34 and table 25 do not give messages, so the cause of the API error cannot be written without a guess.
- Options: (a) `The provider identifier <id> is not valid.`, `The provider address <url> is not valid.`, `There is no provider <id>.`, and for credentials use the message of the key operation (b) another exact sentence for each reason
- Proposal: a, because each sentence names the refused value or object; the key messages come from the existing KeyStore results and contain no key.
- Evidence: M3-S8-T14 step 2 and 3; docs/specs/interfaces/data-model.md table 5 only defines the record fields.
- Status: answered

Answer: a, with a change: `The provider address is not valid. Use https, without a user name and a password.` The message and the log never have the address, because a refused address can have a password in it. The value of `<id>` goes through `stripControlCharacters` and a cut at 64 characters.

## Q-318 service.put and service.delete have no mapping from refusal reasons to ErrorCodes

- Task: M3-S8-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14 step 5
- Quote: "Define the two methods with the class `record` and add their handlers."
- Problem: `putProvider` can fail with `bad_address`, `bad_name` or `CredentialRefusal`, and `deleteProvider` with `absent` or `CredentialRefusal`. The card gives no `ErrorCode` for any of these reasons; table 25 of server-interface lists no mapping, and the existing login handler does not cover them.
- Options: (a) `bad_address` and `bad_name` -> `parameter-not-valid`; `absent` -> `object-not-known`; `not_readable` -> `file-not-readable`; `not_writable` -> `file-not-writable`; `store_refused` -> `store-not-writable` (b) another set of codes
- Proposal: a, because it follows the secret handler mapping of M3-S8-T06 and the file codes of M3-S7-T03.
- Evidence: M3-S8-T14 Gives both failure unions; M3-S7-T02 defines `CredentialRefusal`; M3-S7-T03 step 4 maps `not_readable` to `file-not-readable` and `not_writable` to `file-not-writable`.
- Status: answered

Answer: a.

## Q-319 The loginViews entry of a provider definition leaves its Login fields open

- Task: M3-S8-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14 step 5
- Quote: "`loginViews` has one entry for each provider with the group `models` and `use` `key`."
- Problem: The `Login` type needs `id`, `name`, `group`, `signedIn`, `use`, `harnesses`, `copies` and optional `account`, `at`, `expiresAt`, `renewedAt`, `problem`, `projects`. The card gives only group and use; it does not say the name (`record.name` or `id`), the `signedIn` value, which `copies` a provider has, or how `harnesses: string[]` represents a provider with `harnesses: "all"`.
- Options: (a) `id` is the record id, `name` is `record.name`, `signedIn` is `true`, `projects` is `record.projects`, `harnesses` is all harness identifiers from `controller.harnesses.list()` when it is `all`, `copies` is `[]`, and no account/time fields (b) another exact set
- Proposal: a, because a provider with a stored key is a key credential and M3-S7-T03 already sets `use: "key"` and `signedIn: true`; `all` can only be shown as the list of known harnesses.
- Evidence: M3-S7-T03 Gives `Login` and step 3 makes key entries with `signedIn: true`; M3-S8-T14 Gives `ProviderDefinitionRecord` with `harnesses: string[] | "all"`; `Login.harnesses` is `string[]`.
- Status: answered

Answer: a.

## Q-320 login.update on a provider does not define how without changes harnesses

- Task: M3-S8-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14 step 5
- Quote: "`login.update` with its identifier changes `projects` and `harnesses` by `projects` and `without`."
- Problem: `ProviderDefinitionRecord` has `harnesses: string[] | "all"` and no `without` field. The card does not say whether `without` removes those harnesses from the current list, replaces `harnesses` with the complement of `without` in `controller.harnesses.list()`, or is stored elsewhere; it also does not say what `projects` does when it is absent or `"all"`.
- Options: (a) when `projects` is present, set `projects` to that value; when `without` is present, set `harnesses` to the identifiers of `controller.harnesses.list()` that are not in `without` (if `without` is empty, `"all"`); absent fields stay as they are (b) when `without` is present, remove its entries from the current `harnesses` list only
- Proposal: a, because M3-S8-T14b step 4 says `--for <harnesses>` gives `without` with each other harness, so `without` is the complement of the selected harnesses among all known harnesses.
- Evidence: M3-S8-T14b step 4; M3-S8-T14 Gives `ProviderDefinitionRecord` has `harnesses: string[] | "all"` and no `without`; M3-S7-T08b `login.update` accepts `projects?: string[] | "all"` and `without?: string[]`.
- Status: answered

Answer: a.

## Q-321 login share --models on has no stated effect

- Task: M3-S8-T14b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14b step 4
- Quote: "`login share <name> [--project <project>] [--for <harnesses with commas>] [--models on|off] [--off]` sends `login.update`." / "`--models off` gives `gitOnly: true`."
- Problem: The syntax offers `--models on|off`, but the step gives only the effect of `--models off`. It does not say whether `--models on` sends `gitOnly: false` or omits `gitOnly`, nor what happens when neither is given.
- Options: (a) `--models off` sends `gitOnly: true`, `--models on` sends `gitOnly: false`, and no `--models` option omits `gitOnly` (b) `--models on` prints `Each agent ...` without sending `gitOnly`
- Proposal: a, because `login.update` already has optional `gitOnly?: boolean` and `gitOnly` is the record field that M3-S7-T05 tests for model exclusion.
- Evidence: M3-S8-T14b syntax and step 4; M3-S7-T08b Gives `login.update({..., gitOnly?: boolean})`.
- Status: answered

Answer: a.

## Q-322 The usage error text for a bad --speaks value is not given

- Task: M3-S8-T14b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14b step 2 and test `CLI-34: a bad protocol sends nothing`
- Quote: "A different value of `--speaks` is a usage error with the three permitted words."
- Problem: The test checks only that the output has `chat, responses, anthropic`, but the usage error sentence itself is not given. CLI-34 and Command line table 6 do not give it.
- Options: (a) `The value of --speaks is not one of: chat, responses, anthropic.` (b) another exact sentence that lists the three words in order
- Proposal: a, because it names the option and lists the three permitted words exactly as the test expects.
- Evidence: M3-S8-T14b test `CLI-34: a bad protocol sends nothing`; M3-S2-T01 step 2 gives usage failure texts for other option errors but none for a wrong enum value.
- Status: answered

Answer: a.

## Q-323 Interactive login remove gives no answer handling or refusal result

- Task: M3-S8-T14b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14b step 3
- Quote: "`login remove <name>` asks `Delete the provider <name> and its key? [y/N]`, or takes `--yes`, and sends `service.delete`."
- Problem: As with logout in question 22, the card does not say which answers confirm, what a different answer or the end of input prints, which exit code it gives, or what happens without a terminal and without `--yes`. It also does not say whether `<name>` is the provider name or identifier for the question.
- Options: (a) only `y` and `yes` on a terminal confirm; each other answer and the end of input give `failure("refused", "The person did not confirm.")` mapped to `confirmation-necessary`; without a terminal and without `--yes` the same refusal; `<name>` is the selected provider's name (b) without a terminal it continues without asking
- Proposal: a, because it matches the confirmation rule of M3-S2-T09b and question 22 for logout and never deletes a provider without `--yes` or a confirming answer.
- Evidence: M3-S2-T09b step 2; M3-S8-T14b step 3; CLI-34 does not decide the interactive answer.
- Status: answered

Answer: a, as in question 22 of this preparation.

## Q-324 The demonstration has no stated way to find each new gate for startAccountDestination.attach

- Task: M3-S8-T15
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T15 step 1
- Quote: "Make a temporary `MANAMURL_HOME`, a controller with the scripted harness, its server, and `startAccountDestination`. Attach each new gate to it."
- Problem: `startAccountDestination(target)` returns `attach(gate: string)`, which needs the gate container name, but the card does not say how the script obtains the name of each new room or workspace gate. `login.open` returns a `RoomView` with an `id` but no gate, and the workspace state of table 16 has no gate field; the room and workspace naming helpers are not in `Uses`.
- Options: (a) the script lists the containers of `target.engine` with the label `manamurl.role=egress` before and after each start and calls `attach` with the new container name (b) add a state/API field or helper that returns the gate identifier
- Proposal: a, because the labels are already fixed by M3-S7-T04b (`manamurl.role=egress`) and M2 object names, and it needs no new API.
- Evidence: M3-S7-T04 Gives `startAccountDestination(...): Promise<{ attach(gate: string): Promise<void>; ... }>`; M3-S7-T04b step 4 labels a gate `manamurl.role=egress`; M3-S1-T10 Workspace has no `gate` field.
- Status: answered

Answer: a.

## Q-325 openPullRequest uses settings.mainBranch or the default branch, but neither the source of the default branch nor the result of its absence is given

- Task: M3-S10-T01
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T01 step 7
- Quote: "`base` (`settings.mainBranch` of the project, or the default branch)"
- Problem: The card names no function that reads the default branch; the only source function is `readOrigin` in `src/controller/git-flow/mirror.ts`, which is not in `Uses`, and it can give failure, unknown or `found: false`. The result of `openPullRequest` for these cases is not given, and its failure union has no reason for an absent main branch.
- Options: (a) add `readOrigin` to `Uses`; use `settings.mainBranch` when it is a string, else use `defaultBranch.item` of `readOrigin(controller.clock, project.source)`, map a failure or unknown of `readOrigin` to the same result, and an absent default branch to `failure("not_supported", "The project has no main branch.")` (b) use only `settings.mainBranch`, because `src/controller/projects/project-service.ts` always stores a main branch on add and set (a project record without one refuses before an addition)
- Proposal: b, because the stored project record always has `settings.mainBranch` from `project-service.ts` lines 198-213 and 318-392, and the Gives failure union has no reason for an absent main branch.
- Evidence: none
- Status: answered

Answer: b. `base` is `settings.mainBranch`, which `project-service.ts` writes at each addition and change. A record without a text there gives `failure("not_supported", "The project has no main branch.")` before the search. `openPullRequest` does not call `readOrigin`: ignore that entry of `Uses` and the words of step 7 about it.

## Q-326 pullRequestLines gives no exact line for failed checks

- Task: M3-S10-T02
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T02 step 6
- Quote: "`checks: <n> failed` with their names"
- Problem: The step leaves open how the failed check names are joined to the line (separator, punctuation and whether their URLs are shown), and neither the specification nor the source gives this text. A client shows this line for every pull request with failed checks.
- Options: (a) `checks: <n> failed: <name1>, <name2>` with the names joined by `, ` through `inlineOutside` when needed (b) one line `checks: <n> failed` followed by one line per failed check with its name and URL
- Proposal: a, because the card pattern `checks: <n> failed` stays the prefix and every other line in `pullRequestLines` is one line.
- Evidence: none
- Status: answered

Answer: a.

## Q-327 the PullRequest comment bodies cannot be marked as OutsideText with source service as the card requires

- Task: M3-S10-T02
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T02 step 5 and Done when; M3-S10-T01 Gives `PullRequest` and step 3
- Quote: "The bodies of the comments go to a client as text from outside with the source `service`." and "`comments: { author: string; body: string; path?: string; line?: number }[]`"
- Problem: API-18 requires an `outside` entry on the method definition for each field that holds an `OutsideText`, but `workspace.pr` is defined in M3-S10-T01 without one and `src/shared/api/repository.ts` is not in the Files of M3-S10-T02. The `PullRequest` type also gives `body` as `string`, while `OutsideText` is a class instance.
- Options: (a) change M3-S10-T01 step 3 to define `workspace.pr` with `outside: { "comments.body": "service" }` and let M3-S10-T02 wrap each body with `outsideText(body, "service")` before returning it (the `PullRequest` field type stays `string` as table 16 says) (b) change the `PullRequest` type to `OutsideText` and add `src/shared/api/repository.ts` to the Files of M3-S10-T02
- Proposal: a, because table 16 gives the wire field as Text and API-18 says an OutsideText in a named field becomes its raw text in the answer.
- Evidence: none
- Status: answered

Answer: a, with one addition: each method whose answer has a `PullRequest` needs its own path. `workspace.pr` has `comments.body`, and `workspace.publish` has `pr.comments.body` (question 29 of this preparation).

## Q-328 readPullRequest has no head commit for the check-runs request when the state request fails

- Task: M3-S10-T02
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T02 step 1
- Quote: "`/pulls/<n>` (`open`, `closed`, or `merged` if `merged_at` is there), `/commits/<head>/check-runs`"
- Problem: The step does not say where `<head>` comes from, and the stored `PullRequestRecord` has only the branch, not a commit. If `/pulls/<n>` does not answer or gives no head, the client cannot make the check-runs request.
- Options: (a) take the head commit from the successful `/pulls/<n>` answer and, without one, put `checks` and `state` into `unknown` without sending the checks request (b) use the stored workspace branch as the commit reference of the check-runs request
- Proposal: a, because the check-runs request is for the head commit that the pull request state names, and `b` would ask the host about a branch name when the state is not known.
- Evidence: none
- Status: answered

Answer: a.

## Q-329 workspace.fromIssue gives no ErrorCode for the failures of readIssue

- Task: M3-S10-T03b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T03b step 3
- Quote: "If the issue is not `success`, it makes no workspace."
- Problem: `readIssue` can fail with `refused`, `auth`, `not_supported` or `incomplete`, and the handler returns an `ErrorCode`; the step does not say which code each reason gives. The project.issues handler of M3-S10-T03 maps `refused`, `auth` and `not_supported` but has no mapping for `incomplete` either.
- Options: (a) use the mapping of project.issues: `refused` -> `provider-refused`, `auth` -> `login-absent`, `not_supported` -> `function-not-available`, and map `incomplete` to `result-not-known` or `provider-refused` (b) another exact mapping
- Proposal: a with `incomplete` -> `provider-refused`, because the git host refused to give the full list of comments and the operation did not start.
- Evidence: none
- Status: answered

Answer: a, with a change: `incomplete` gives `resource-limit`, because its one cause is an issue with more than 100 comments, and the git host refused nothing.

## Q-330 the state project cannot get externalAddresses without changing src/shared/api/state.ts

- Task: M3-S10-T04b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T04b step 1 and Files
- Quote: "Give the project in the state its `externalAddresses`."
- Problem: The `Project` type and the schema of the `state` method are in `src/shared/api/state.ts` (M3-S1-T10 step 1), and the Files of this card name only `src/controller/server-interface/state.ts`. A field added in the controller state handler is refused or absent from the state schema.
- Options: (a) add `change src/shared/api/state.ts` and an optional `externalAddresses: ExternalAddress[]` field to the `Project` schema (an addition to the specification) (b) do not put `externalAddresses` on the state project and let clients read it from another method
- Proposal: a, because the card requires the state to give `externalAddresses` and M3-S15-T08 changes `src/shared/api/state.ts` in the same way for its optional `notes` field.
- Evidence: `src/shared/api/state.ts` does not exist yet; M3-S1-T10 gives `state` and `Project` there and its step 1 says the schema has exactly the fields of table 16.
- Status: answered

Answer: a. T04b can change `src/shared/api/state.ts`.

## Q-331 T05 adds methods to GitHostServer without a Gives entry for the changed type

- Task: M3-S10-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T05 step 8 and Gives
- Quote: "Add the batch interface with upload, download and `verify` to `git-host-server.ts` below `/<o>/<r>.git/info/lfs`, with `setLfsMode(\"ok\" | \"403\" | \"hang\" | \"bad-data\")` and `lfsObjects(): string[]`."
- Problem: `GitHostServer` is given by M3-S10-T01 without these two members, and T05 has no Gives entry for its changed signature. T05's own tests and the tests of T05b, T06, T07, T08 and T15b call `setLfsMode` and `lfsObjects` on values returned by `startGitHostServer`, so they have no declared members.
- Options: (a) add a Gives entry for the changed `GitHostServer` in T05 with `setLfsMode(mode: "ok" | "403" | "hang" | "bad-data"): void; lfsObjects(): string[]` (b) add a separate helper type or function for the LFS stand-in
- Proposal: a, because `GitHostServer` is the type that `startGitHostServer` returns and the later cards call these members on it.
- Evidence: none
- Status: answered

Answer: a.

## Q-332 askLfsServer has no mapping for HTTP statuses other than 401, 403 and 404

- Task: M3-S10-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T05 step 6
- Quote: "Status 401 and 403 give `auth`, and 404 gives `absent`."
- Problem: `LfsRefusal` has the value `refused`, but the step gives no status that produces it; a status such as 500 or 422 has no result. The specification does not give this mapping.
- Options: (a) each status from 300 that is not 401, 403 or 404 gives `refused`, with the answer text in `externalText` (b) only 5xx gives `refused` and another mapping for 3xx/4xx
- Proposal: a, because `refused` is the remaining refusal of `LfsRefusal`, as in `askGitHost` (M3-S10-T01 step 6) where each other status from 300 gives `refused`.
- Evidence: none
- Status: answered

Answer: a.

## Q-333 adding the step name large_data to StartStep has no Gives entry

- Task: M3-S10-T05b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T05b step 6 and Gives
- Quote: "In `start.ts`, add the step name `large_data` to `StartStep`."
- Problem: `StartStep` is given by M2-S7-T01 with the old union of names, and T05b has no Gives entry for the changed type. `largeDataStep` returns `StartStep`, so the new name is not part of its declared return type, and later cards that use `StartStep` see the old union.
- Options: (a) add a Gives entry for the changed `StartStep` in T05b with the name union including `large_data` (b) keep the old type and use a separate type for the new step
- Proposal: a, because the card changes the exported type in `src/controller/lifecycle/start.ts` and all start steps share it.
- Evidence: none
- Status: answered

Answer: a.

## Q-334 planLargeData cannot know the kind of an AbsentItem

- Task: M3-S10-T05b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T05b Gives and step 1; M3-S10-T06b step 1
- Quote: "`planLargeData<T extends { path: string; size: number }>(items: readonly T[], limit: number): { send: T[]; absent: AbsentItem[] }`" and "Each other item is absent with the cause `limit`"
- Problem: `AbsentItem` requires `kind: "lfs" | "submodule"`, but the input type of `planLargeData` has only `path` and `size`, and its callers in T06b pass both LFS pointers and submodules. The function cannot choose `kind` for an item that does not fit the limit.
- Options: (a) add a `kind: "lfs" | "submodule"` field to the input constraint of `planLargeData` (the two callers add it) (b) pass the kind as a second parameter to `planLargeData`
- Proposal: a, because the return type already requires `kind`, and both callers know whether their item is an LFS file or a submodule.
- Evidence: none
- Status: answered

Answer: a.

## Q-335 ABSENT_CAUSES has no exact cause and next step for eight of its nine causes

- Task: M3-S10-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T07 step 1 and Done when
- Quote: "one cause and one next step for each word, for example `waits_for_approval` with `An approval of the address is absent.` and `Run: manamurl inbox`."
- Problem: Only `waits_for_approval` has an exact text; the other eight words of `AbsentCause` (`refused`, `address_type`, `auth`, `no_answer`, `bad_hash`, `no_commit`, `limit`, `depth`) have no cause sentence or next step, and the Done when row requires both the person and the agent to use `ABSENT_CAUSES`.
- Options: (a) give one exact `{ cause, next }` pair for each of the nine words, for example: `refused` -> `The address is refused.` / `Run: manamurl inbox`; `address_type` -> `The address type is not permitted.` / `Use an https or ssh address.`; `auth` -> `The login was refused.` / `Run: manamurl login <address>`; `no_answer` -> `There was no answer.` / `Try again.`; `bad_hash` -> `The data had the wrong hash.` / `Try again.`; `no_commit` -> `The commit is not at the address.` / `Check the submodule commit.`; `limit` -> `The data is larger than the limit.` / `Reduce the large data.`; `depth` -> `The submodule is too deep.` / `Remove a level of submodules.` (b) use the cause word itself in the cause sentence and an empty next step for causes without a repair
- Proposal: a, because the person and the agent see these sentences, and the card already gives a sentence and a `Run:` next step for one word.
- Evidence: none
- Status: answered

Answer: a, with these texts. `refused`: `A person refused the address.` / `Run: manamurl inbox`. `address_type`: `Manamurl does not permit this type of address.` / `Use an https or ssh address in the repository.` `auth`: `The server refused the login.` / `Run: manamurl login <address>`. `no_answer`: `The server gave no answer.` / `Examine the network and start the workspace again.` `bad_hash`: `The data is not the data that the commit names.` / `Examine the file at the origin.` `no_commit`: `The server does not have the commit of the submodule.` / `Push the commit of the submodule.` `limit`: `The data is above the limit of 10 GB for a workspace.` / `Get the file in the workspace yourself.` `depth`: `The submodule is too deep in other submodules.` / `Get the submodule in the workspace yourself.` `<address>` stays as these characters, because the table is constant.

## Q-336 absentText uses <cause> without saying whether it is the cause word or the ABSENT_CAUSES sentence

- Task: M3-S10-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T07 step 2 and Done when
- Quote: "one line `<path> (<cause>)` for each item" and "The causes for the person and for the agent come from `ABSENT_CAUSES`."
- Problem: An `AbsentItem.cause` is one of the nine words, while `ABSENT_CAUSES` maps each word to a cause sentence and a next step. The card does not say whether `<cause>` in the agent text is the word or the sentence, and the Done when row says the agent's causes also come from `ABSENT_CAUSES`.
- Options: (a) put `ABSENT_CAUSES[item.cause].cause` in the parenthesis, for example `big.bin (There was no answer.)` (b) put the cause word `item.cause` in the parenthesis
- Proposal: a, because the Done when row says the causes for the agent come from `ABSENT_CAUSES`, and a sentence tells an agent more than the word `no_answer`.
- Evidence: none
- Status: answered

Answer: a.

## Q-337 the state workspace cannot get absentData and its per-item cause and next step without changing src/shared/api/state.ts

- Task: M3-S10-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T07 step 6 and Files
- Quote: "In `state.ts`, give the workspace `absentData` and the cause and the next step of each item."
- Problem: The `Workspace` type and the schema of the `state` method are in `src/shared/api/state.ts` (M3-S1-T10 step 1), and the Files of this card name only `src/controller/server-interface/state.ts`. The item shape in the state is also not given: `AbsentItem` has only the cause word, not the cause sentence and next step.
- Options: (a) add `change src/shared/api/state.ts` and an optional `absentData: AbsentItem[] | "not_known"` and the `ABSENT_CAUSES` text in the workspace state object (for example each item gets `cause` and `next` strings, an addition to the specification) (b) add only `absentData: AbsentItem[] | "not_known"` to the workspace state and let the client get the cause text from `ABSENT_CAUSES`
- Proposal: a, because step 6 requires the state to give the cause text and next step of each item, and the workspace record has only the cause word.
- Evidence: none
- Status: answered

Answer: a. T07 can change `src/shared/api/state.ts`. The record keeps only the word; the state adds the two texts from `ABSENT_CAUSES`.

## Q-338 publishCommit has no result mapping for a failure or unknown of the LFS upload

- Task: M3-S10-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T08 step 3
- Quote: "A `failure` or an `unknown` ends the publication before the push starts (GIT-65). Its message is `The Git LFS data of <paths with a comma> is not at the origin: <message of the failure>. Nothing was pushed.`"
- Problem: `publishCommit` returns `Outcome<Published, PublishRefusal>` where `PublishRefusal` has only `rejected`, `refused_by_origin`, `auth` and `git_failed`, while the LFS operations return `LfsRefusal` (`auth`, `refused`, `bad_hash`, `absent`), `absent_object`, `bad_hash`, `git_failed` or an unknown cause. The step gives the message but not the failure reason or the unknown cause.
- Options: (a) `auth` gives `failure("auth", ...)`, each other failure gives `failure("git_failed", ...)`, and an `unknown` goes back unchanged (b) every LFS failure gives `failure("git_failed", ...)` and an unknown gives `unknown("...", ...)`
- Proposal: a, because `PublishRefusal` already has `auth` and `git_failed`, and an unknown result of upload must stay unknown under GIT-65.
- Evidence: none
- Status: answered

Answer: a.

## Q-339 publishCommit has no failure reason and exact message for an unapproved lfs.url

- Task: M3-S10-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T08 step 4
- Quote: "A different `lfs.url` in the commit needs `approved` of `addressDecision`; else the publication gives a `failure` with the address and the next step `manamurl inbox`."
- Problem: The step gives neither the `PublishRefusal` reason nor the `what`/message text for this failure; `PublishRefusal` has no `not_approved` or `waiting` reason.
- Options: (a) give `failure("git_failed", "The Git LFS address <address> is not approved. Run: manamurl inbox")` (b) add a new refusal reason to `PublishRefusal` and give its exact message
- Proposal: a, because the existing reasons cover a refused operation with `git_failed` and the card already names the next step `manamurl inbox`.
- Evidence: none
- Status: answered

Answer: a. The address in the message has no user name and no password: remove them first, because a commit of an agent or a person can have a token in `lfs.url`.

## Q-340 handOver has no result for a failure of collectLfsData or sendLfsObjects

- Task: M3-S10-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T08 step 5
- Quote: "In `handOver`, call `collectLfsData` for the sender, and after the push `sendLfsObjects` with `controller.lifecycle` for the receiver only (GIT-63)."
- Problem: `handOver` returns `Outcome<{ reference: string; commit: string }, "no_relation" | "no_commits" | GitRefusal>`, while `collectLfsData` can fail with `absent_object` or `bad_hash` and `sendLfsObjects` returns `Outcome<true>` with an unknown possible. The step does not say what `handOver` returns in these cases, or whether the push still happens.
- Options: (a) call `collectLfsData` before the push and map `absent_object` and `bad_hash` to `failure("git_refused", ...)` with their message, and if `sendLfsObjects` is not `success` map a failure to `git_refused` and an unknown to unknown with the same cause (b) add `absent_object` and `bad_hash` to the `handOver` failure type and keep its result
- Proposal: a, because the existing failure union has only `GitRefusal` for git content failures and GIT-63 says the receiver gets the full contents, so a missing object must be a failure before the push.
- Evidence: none
- Status: answered

Answer: a for `collectLfsData`, before the push. After the push the receiver has the commits, thus a failure of `sendLfsObjects` gives `failure("git_refused", ...)` with the message `The workspace has the commits, but not the Git LFS data: <message>`. An `unknown` keeps its cause and gets the same first sentence. The message must never say that nothing changed.

## Q-341 the Checkpoint field id is not given a value anywhere

- Task: M3-S10-T09b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T09b Gives `Checkpoint`, step 3 and step 5
- Quote: "`type Checkpoint = { n: number; why: CheckpointCause; at: number; id: string; head: string; branch: string; prompt?: string; label?: string }`"
- Problem: Table 16 of Server interface requires `id: Text`, but the JSON line of the checkpoint commit names only `n`, `why`, `at`, `head`, `branch`, `prompt`, `label`, `conflict` and `omitted`, and no step says what `id` contains or how `listCheckpoints` and `readCheckpoint` fill it. Every client of `checkpoint.list` and `checkpoint.take` sees this field.
- Options: (a) `id` is the full commit identifier of the checkpoint commit (the second commit made by `takeCheckpoint`) (b) `id` is the git reference text `refs/manamurl/checkpoints/<n>` (c) another value
- Proposal: a, because the checkpoint is a commit and `head` already holds the branch commit that is its first parent, so the two identifiers are different and `id` names the checkpoint itself.
- Evidence: none
- Status: answered

Answer: a.

## Q-342 the Checkpoint branch is not given when buildTrees returns a null branch

- Task: M3-S10-T09b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T09b step 2; M3-S10-T09 Gives `Trees`
- Quote: "Without a commit in the repository, `head` is an empty text."
- Problem: `Trees.branch` is `string | null` (M3-S10-T09 Gives), but `Checkpoint.branch` is a required `string` and step 2 only decides `head` for a repository without a commit or on a detached HEAD.
- Options: (a) `branch` is an empty text when `Trees.branch` is null (as for `head`) (b) `branch` is the name that `git symbolic-ref --short HEAD` gives when there is one, and an empty text otherwise
- Proposal: a, because it is consistent with the empty `head` text and the card gives no command for the branch.
- Evidence: none
- Status: answered

Answer: a.

## Q-343 the failed checkpoint of takeCheckpoint has no exact cause text

- Task: M3-S10-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T10 step 7
- Quote: "For `failed`, the checkpoint stays, and `omitted` has one item `other` with the path `.` and the cause."
- Problem: The step ends at "and the cause" without giving the text, and no requirement or source gives it. The cause is shown to the person and the agent as an omitted item.
- Options: (a) use the message of the failed step, for example `Git did not save this file.` or the `git_failed` message (b) use a fixed text `The checkpoint could not be compared with the repository.`
- Proposal: b, because a fixed text tells the person that the whole tree was not checked and does not depend on which of the three steps failed.
- Evidence: none
- Status: answered

Answer: a.

## Q-344 compareTree has two cause texts but no rule which difference gives which

- Task: M3-S10-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T10 step 5
- Quote: "A difference that no omitted item explains gives an item `other` with the cause `The file changed while Manamurl saved it.` or `Git did not save this file.`"
- Problem: The step gives two causes for the same result and no condition that selects between them. SNP-8 only requires a path and a cause.
- Options: (a) use `The file changed while Manamurl saved it.` when the second hash of the file differs from the first, and `Git did not save this file.` when the file is absent from the tree or its saved hash is not the disk hash (b) always use one of the two texts, for example `Git did not save this file.`
- Proposal: a, because step 4 says to compare a different file one more time, which tells whether the disk changed during the save.
- Evidence: none
- Status: answered

Answer: a.

## Q-345 T12 adds beforeInput to DeliveryDeps without a Gives entry for the changed type

- Task: M3-S10-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T12 step 3 and Gives
- Quote: "In `deliver.ts`, `Deliveries` gets the dependency `beforeInput?: (text: string) => Promise<void>`"
- Problem: `DeliveryDeps` is given by M3-S5-T06b without `beforeInput`, and T12 has no Gives entry for the changed type. The constructor of `Deliveries` and its callers in `supervisor.ts` and in the M3-S5 tests use `DeliveryDeps`.
- Options: (a) add a Gives entry for the changed `DeliveryDeps` in T12 with `beforeInput?: (text: string) => Promise<void>` (b) pass `beforeInput` as a separate parameter of the `Deliveries` constructor
- Proposal: a, because the card already changes `DeliveryDeps` in `deliver.ts` and all callers get it from the same type.
- Evidence: none
- Status: answered

Answer: a.

## Q-346 TurnCheckpoints.tell has no exact cause text for a slow or failed checkpoint

- Task: M3-S10-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T12 step 4
- Quote: "`tell` gets each different cause one time, and the supervisor writes it as one line on standard error, which goes into its log."
- Problem: The step does not give the cause text for the two conditions, a checkpoint that reaches the 30 second limit and a checkpoint that fails. The line goes into the log and is shown to a person.
- Options: (a) `The checkpoint before the delivery took 30 seconds.` and `The checkpoint before the delivery failed: <message>` (b) use the message of the timeout or failure without another sentence
- Proposal: a, because the first sentence names the 30 second condition and the second keeps the message of a failed checkpoint.
- Evidence: none
- Status: answered

Answer: a.

## Q-347 checkpoint.plan has no result for an origin that refuses or has no branch

- Task: M3-S10-T13b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T13b step 2
- Quote: "If the commit of the branch there is in `commits`, `ok` is `false` with `The origin has a commit after this checkpoint.` An origin without an answer gives `ok` `false` with `It is not known if the origin has a later commit.`"
- Problem: `runOrigin` can also fail with `auth`, `insecure`, `redirect`, `git_refused` or `git_absent`, and the origin can have no branch of the workspace. The step gives `move` only for a later commit and for an unknown result.
- Options: (a) a failure of `runOrigin` gives `ok: false` with `It is not known if the origin has a later commit.`, and an absent branch gives `ok: true` (b) a failure gives the failure result of `checkpoint.plan` instead of a plan
- Proposal: a, because the person cannot be told that no later commit exists when the origin refused or has no branch, and `ok: true` is safe only when the branch is absent because no commit is there.
- Evidence: none
- Status: answered

Answer: a, with one addition for REV-31. The commit at the origin can be one that the workspace does not know, for example the push of a different person, and then it is not in `commits`. Thus `ok` is `true` only if the origin has no such branch, if its commit is `head` of the checkpoint, or if `git merge-base --is-ancestor <commit> <head of the checkpoint>` in `/workspace` gives 0 (with `readEngine` and `exec --user 59000`). For exit code 1, and for a commit that the workspace does not have, `ok` is `false` with `The origin has a commit after this checkpoint.` For each other result, `ok` is `false` with `It is not known if the origin has a later commit.` The commit from `ls-remote` must be a full hexadecimal identifier before it goes into the command. T13b adds the test `CLI-28: a commit that the workspace does not know stops the move` to `src/controller/snapshot/checkpoint-calls.test.ts`, thus its count is one higher.

## Q-348 the restore notice has no source for controller.news.add

- Task: M3-S10-T13b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T13b step 4
- Quote: "After a restore, and unless `tell` is `false`, call `controller.news.add` with `A person restored the files of checkpoint <n>. Read a file again before you change it.`"
- Problem: `NewsQueue.add(workspaceId, news)` takes `news: { text: string; source: string }`, and the step does not give the source. M3-S5-T12 uses `manamurl` for an automatic message and an agent name for an agent message.
- Options: (a) source `manamurl` (b) source `person`
- Proposal: a, because the message is written by the controller after the restore and M3-S5-T12 gives `manamurl` the actor `{ kind: "automatic" }` and the text source `service`.
- Evidence: none
- Status: answered

Answer: a.

## Q-349 checkpoint.restore has no exact cause text for state-not-permitted

- Task: M3-S10-T13b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T13b step 3
- Quote: "With `branch` and `move.ok` `false`, or with an agent state other than `idle` or `exited` and without `anyway`, it gives `state-not-permitted` with the cause."
- Problem: The step does not give the cause text. For a moved origin the `move.why` text exists, but for an agent state in a turn or an unknown state no sentence is given; one test uses both `working` and an unknown state.
- Options: (a) for a refused branch move use `move.why`; for an agent state use `The agent is in state <state>. Use --force to restore anyway.` and for an unknown state `The agent state is not known. Use --force to restore anyway.` (b) use one fixed sentence `The agent is not idle. Use --force to restore anyway.` for both agent cases
- Proposal: a, because the person must see which state blocks the restore, and an unknown state is not the same as a working one.
- Evidence: none
- Status: answered

Answer: a, with a change: the cause does not name an option, because the window shows it also. The texts are `The agent is in the state <state>.` and `The state of the agent is not known.` The command `restore` of the CLI prints below it `Restore in spite of this with: --force`.

## Q-350 workingDiff does not say what its path parameter does

- Task: M3-S10-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T14 Gives `workingDiff` and step 4
- Quote: "`workingDiff(repository: string, base: string, path?: string): Promise<Outcome<{ base: string; version: string; files: ChangedFile[]; text: string; cut: boolean }, \"git_failed\">>`"
- Problem: `workingDiff` has an optional `path`, and table 22 of Server interface says `repo.diff` reads the list of changed files or the diff of one file, but step 4 never says how `path` changes `files` and `text`. It can filter both, filter only `text`, or do nothing.
- Options: (a) when `path` is given, `files` has only the entry of that path and the diff command adds `-- <path>` so `text` is the diff of that one file (b) when `path` is given, `files` still has all changed files and only `text` is limited to that path
- Proposal: a, because table 22 names the result as the list or the diff of one file, and a client that asks for one file does not need the other files.
- Evidence: none
- Status: answered

Answer: a.

## Q-351 the Hit fields snippet, passage and source are not given a shape

- Task: M3-S10-T14b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T14b step 3
- Quote: "`snippet` and `passage` have the line, with `hit` for each word of the query."
- Problem: `Hit` has both `snippet` and `passage` as arrays of `{ text: string; hit?: boolean }` and an optional `source`, but the step gives neither the difference between the two arrays, nor how a line is split into their items, nor the value of `source`. The window and the CLI both show these fields.
- Options: (a) `snippet` and `passage` have the same single item: the matching line split into whitespace-separated words, each with `hit: true` when it matches a query word, and `source` is the record path (b) `snippet` has the matching words with `hit`, and `passage` has the neighbouring lines without `hit`; `source` is absent
- Proposal: a, because the step says both have the line with `hit` for each word, and the record path is the only source the supervisor has.
- Evidence: none
- Status: answered

Answer: a, with two changes. The texts of the items one after the other give exactly the line, thus the spaces are in items without `hit`. `source` is absent, because no text gives its meaning.

## Q-352 the state cannot get a savedCommand list without changing src/shared/api/state.ts

- Task: M3-S10-T15
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T15 step 1 and Files
- Quote: "In `state.ts`, add the list `savedCommand` with `id`, `name`, `projects`, `text` and `atStart`."
- Problem: The `state` method and the schemas of its `objects` lists are in `src/shared/api/state.ts` (M3-S1-T10 step 1), and the Files of this card name only `src/controller/server-interface/state.ts`. The state result schema would not contain the new list.
- Options: (a) add `change src/shared/api/state.ts` and the `savedCommand` list schema with the five fields named in step 1 (an addition to the specification) (b) do not put `savedCommand` in the state and let the CLI list it from the saved-command methods
- Proposal: a, because step 1 requires the state list and M3-S15-T08 changes `src/shared/api/state.ts` in the same way for its optional fields.
- Evidence: none
- Status: answered

Answer: a. T15 can change `src/shared/api/state.ts`.

## Q-353 the workspace.publish answer gets pr without a changed Published type or repository.ts in Files

- Task: M3-S10-T01b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-10.md M3-S10-T01b step 4 and Files; M3-S9-T02b Gives `Published` and `workspace.publish`
- Quote: "In `calls.ts`, the answer of `workspace.publish` has `pr` or `prError`, never the two."
- Problem: `Published` and the result schema of `workspace.publish` are in `src/shared/api/repository.ts`, and M3-S9-T02b gives `Published = { branch; head; note?; prError? }` without `pr`. M3-S10-T01b has no Gives entry for the changed type and does not list `src/shared/api/repository.ts` in `Files`, so the `pr` field of table 24 cannot be added to the method result type or schema.
- Options: (a) add a Gives entry for `Published` with `pr?: PullRequest` in M3-S10-T01b and `change src/shared/api/repository.ts` in its Files (b) return `pr` in `calls.ts` without changing the declared type and schema
- Proposal: a, because table 24 of Server interface gives `pr?: PullRequest` in the `workspace.publish` result and the CLI step 5 prints its address.
- Evidence: none
- Status: answered

Answer: a. T01b can change `src/shared/api/repository.ts`.

## Q-354 The refused entry of a missing element or unreadable file has no cause or element

- Task: M3-S3-T01
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T01 steps 5 and 6; `HarnessSet.refused` in `src/controller/harnesses/definitions.ts`
- Quote: "Each entry of `refused` of the file, with its `item` as `id`, and an item with a `missingElement` after the merge, goes into `refused` with its element. A `failure` of `readHarnessFile` gives one entry in `refused` with the identifier `harnesses.json`, and all built-in definitions stay."
- Problem: `refused` is `{ id: string; element: string; cause: string }[]`, but step 5 gives no `element` or `cause` for a `readHarnessFile` failure, and no `cause` for an item refused by `missingElement`. HRN-12 requires each client to show the identifier, element and cause, so these fields are user-visible.
- Options: (a) for a missing element use `cause` `The harness <id> has no element <element>.` (the text of step 6) and for a file failure use `element: ""` and the failure message as `cause`; (b) another exact pair of values for each case
- Proposal: a, because step 6 already gives that sentence for the same missing element, and the message of `readHarnessFile` is the only cause the file gives.
- Evidence: `plan.py check docs/build/m3-agent/sprint-03.md` gives 0 errors; no test in this sprint asserts these fields.
- Status: answered

Answer: a.

## Q-355 seed() has no mirror for project-service knownValues

- Task: M3-S3-T01b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T01b test `PRJ-9: a project can select a harness of the set`; M3-S1-T08b step 6 in docs/build/m3-agent/sprint-01.md
- Quote: "On `startTestController` after `seed()`, `set` of the project service with `{ harness: "shell" }` gives `success`" (M3-S3-T01b) and "`seed` writes in one transaction a project `demo` and a workspace `red` ... Each other mandatory field of the two records has a fixed value that its schema accepts." (M3-S1-T08b step 6)
- Problem: `ProjectService.set` calls `knownValues`, which calls `listBranches` on the project's mirror; M3-S1-T08b step 6 creates store records only and no mirror, so `set` returns the git refusal before it checks the harness.
- Options: (a) the test creates the project mirror branch before `set` (with `makeGitRepository` or a bare repository at `controllerFiles(...).mirror(projectId)`), or M3-S1-T08b's seed makes the mirror; (b) `knownValues` treats an absent mirror as empty branches for this check
- Proposal: a, because `knownValues` must report a failed git read and not hide it, and the mirror is test setup rather than product behavior.
- Evidence: `src/controller/projects/project-service.ts` lines 123-138 call `listBranches` before returning `success`; no mirror is mentioned in M3-S1-T08b step 6.
- Status: answered

Answer: a, in the test: it makes a bare repository with the main branch of the seed at `controllerFiles(...).mirror(<project>)`. `seed` stays as it is.

## Q-356 AgentCommands gains a required field files, but Files omits the files that construct it

- Task: M3-S3-T02c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c Files, Gives and step 1
- Quote: "type AgentCommands = { first(taskPrompt: string): string[]; resume(): string[]; promptRoute: \"argument\" | \"terminal\"; env: Record<string, string>; files: Record<string, string>; statusInterface?: string }" and "The tests of M2-S7 give empty files."
- Problem: `files` is required, but `Files` names only `agent-start.ts`, `agent-start.test.ts` and `lost-answer.ts`, while AgentCommands literals also exist in `src/controller/components/start-controller.ts`, the M2 lifecycle tests, `src/testing/lifecycle-bench.ts`, `src/testing/e2e-lifecycle.ts`, the M2 demo scripts and several `tests/e2e` files. `bun run check` fails with missing `files` in files that the card does not permit changing.
- Options: (a) add those files to `Files` and give them `files: {}` (or `makeAgentCommands(...).files` in T04's files); (b) make `files` optional in `AgentCommands`
- Proposal: a, because the Gives signature requires `files` and `openAgentTerminal` in T02d must read it; the listed files are callers of the type.
- Evidence: `grep -rn "AgentCommands = {" src scripts tests` lists `after-takeover.test.ts`, `lost-answer.test.ts`, `interrupted-start.test.ts`, `reconcile.test.ts`, `restart.test.ts`, `nested-engine/start-engine.test.ts`, `testing/e2e-lifecycle.ts`, `testing/lifecycle-bench.ts`, `scripts/demo/m2.ts`, `scripts/dev/demo-controller.ts`, `scripts/dev/demo-m2-s7.ts`..`s11.ts`, `tests/e2e/nested-start.test.ts`, `tests/e2e/ownership.test.ts`, `tests/e2e/reconcile.test.ts`, `tests/e2e/start-image.test.ts`, `tests/e2e/start.test.ts`, `tests/e2e/stop.test.ts`; `start-controller.ts` line 449 has an inline literal.
- Status: answered

Answer: a. This is the rule of Q-44: T02c can change each file that makes an `AgentCommands`, only to add `files: {}`.

## Q-357 Step 6 changes lookups of terminal agent in files outside Files

- Task: M3-S3-T02c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c Files and step 6
- Quote: "Use it at each place in `src/controller/lifecycle/` that looks for the terminal `agent`."
- Problem: The places are `src/controller/lifecycle/read-before-start.ts` (`AGENT_TERMINAL`), `reconcile.ts` and `after-takeover.ts`, and the tests that assert terminal `agent` (`lost-answer.test.ts`, `interrupted-start.test.ts`, `reconcile.test.ts`, `restart.test.ts`, `after-takeover.test.ts`, `read-before-start.test.ts`, and the e2e lifecycle tests) are not in `Files`. With only the listed files changed, the new identifier is not recognized and several tests in `bun run check` fail.
- Options: (a) add these source and test files to `Files`; (b) narrow step 6 to `agent-start.ts` only (which would not make `readMain` recognize new identifiers)
- Proposal: a, because HRN-5 and the existing `readMain`/`reconcile` checks must recognize every `agent-...` terminal, and the tests must follow the new identifier.
- Evidence: `grep -rn "AGENT_TERMINAL\|\"agent\"" src/controller/lifecycle` lists `read-before-start.ts:127`, `reconcile.ts:60`, `after-takeover.ts:19`, and tests comparing `call.params.terminal === "agent"`.
- Status: answered

Answer: a. The change in these files is only the identifier of the agent terminal. No assertion becomes weaker: a test that compared with `agent` compares with the full new identifier, or with `isAgentTerminal` if it does not know the operation.

## Q-358 The new agent terminal identifier is not used to read its state or close it

- Task: M3-S3-T02c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02c steps 5 and 6; `readTerminalState` and `closeAgentTerminal` in `src/controller/lifecycle/agent-start.ts`
- Quote: "In `openAgentTerminal`, use a new terminal identifier `agent-<10 digits of the operation identifier>` in place of `agent` for each new agent run." and "Use it at each place in `src/controller/lifecycle/` that looks for the terminal `agent`."
- Problem: After `openAgentTerminal` opens `agent-<10 hex digits>`, `readTerminalState` and `closeAgentTerminal` still send `term.state` and `term.close` for `AGENT_TERMINAL` (`"agent"`). The card does not say how the resume/retry path learns the opened terminal identifier, so it waits on a terminal that does not exist.
- Options: (a) derive the identifier from the stored `lifecycle.agentOp` (`agent-` plus its first 10 digits) in those requests, as T09 step 7 does in `examine`; (b) change `openAgentTerminal` to return the terminal identifier and pass it to the wait and close calls now
- Proposal: a, because T02c leaves the `openAgentTerminal` return type as `Outcome<true>` and the operation identifier is already stored in `lifecycle.agentOp` by `setAgentStartMark`.
- Evidence: `src/controller/lifecycle/agent-start.ts` lines 204 and 313 pass `AGENT_TERMINAL` to `term.state` and `term.close`.
- Status: answered

Answer: a.

## Q-359 writeAgentFiles has no source for the operation identifier of each fs.write

- Task: M3-S3-T02d
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T02d Gives and step 2; `requestChange` in `src/controller/transport/workspace-link.ts`
- Quote: "`writeAgentFiles` in `src/controller/lifecycle/agent-start.ts`: `writeAgentFiles(link: WorkspaceLink, files: Record<string, string>): Promise<Outcome<true>>`" and "For each entry of `files`, send `fs.write` with `requestChange`, the contents in Base64 and `saveVersion: \"absent\"`."
- Problem: `requestChange(link, method, params, op)` requires a 32-hex operation identifier (`operationSchema` of `catalog.ts`), and the `op` is recorded by the supervisor to answer a repeat without a second effect. `writeAgentFiles` receives neither an `IdSource`, a `Clock`, nor an operation identifier, so it cannot make a valid operation identifier per file without a guess or a global clock/IdSource.
- Options: (a) give `writeAgentFiles` a parameter that makes operation identifiers (for example `nextOperation: () => string`, or `ids: IdSource; clock: Clock`), or pass the identifiers from `openAgentTerminal`; (b) use a deterministic 32-hex value derived from the path and contents; (c) use `systemClock`/`systemIdSource` inside `writeAgentFiles`
- Proposal: a, because conventions section 5.5 requires a caller to pass the clock and identifier source, and a deterministic value makes different contents on the same path look like a changed request of the same operation.
- Evidence: `src/shared/link/catalog.ts` line 81: `const operationSchema = z.string().regex(/^[0-9a-f]{32}$/);`; `requestChange` line 620 takes `op: string`.
- Status: answered

Answer: a: `writeAgentFiles(link, files, nextOperation: () => string)`. `openAgentTerminal` gives a function that makes a new operation identifier from the clock and the identifier source of its context, as for its other requests.

## Q-360 The Gives signature of makeStartSteps drops the existing givenAudit parameter

- Task: M3-S3-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T03 Gives and step 1; `src/controller/lifecycle/start-steps.ts` lines 367-371
- Quote: "`makeStartSteps` in `src/controller/lifecycle/start-steps.ts`: `makeStartSteps(images: StartImages, agent: AgentCommands | AgentStep): StartStep[]`"
- Problem: The existing function has a third parameter `givenAudit?: Audit` and callers pass it (`makeLifecycleBench` calls `makeStartSteps(DEFAULT_IMAGES, DEFAULT_AGENT, audit)`). The Gives line cannot be changed during preparation and, if followed literally, breaks those callers; the card's Files do not include `lifecycle-bench.ts`.
- Options: (a) change Gives to `makeStartSteps(images: StartImages, agent: AgentCommands | AgentStep, givenAudit?: Audit): StartStep[]`; (b) remove the parameter and change all callers
- Proposal: a, because the source signature already has the optional parameter and keeping it preserves all callers.
- Evidence: `plan.py verify M3-S3-T03` prints `DIFFERENT makeStartSteps ... parameters in the card: (images, agent); in the file: (images, agent, givenAudit)`.
- Status: answered

Answer: a. With Q-257, the sequence of the parameters is `images`, `agent`, `givenAudit`, and `extras` from M3-S7-T14.

## Q-361 T03 needs helpers that Uses does not list, and Uses is already at the 12-entry maximum

- Task: M3-S3-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T03 Uses; step 2, step 3 and step 5
- Quote: "`agentStepOf` ... gets the harness of the start settings of the workspace"; "makes a client from `readConnection`"; "`exec` runs the engine command `exec` for the main container"
- Problem: Step 2 needs `workspaceKind` (`src/shared/records/projects.ts`, M0-S3-T02b) to read the workspace record; step 5 needs `workspaceNames` (`src/controller/data-model/object-names.ts`, M2-S1-T08) for the main container name; step 3 needs a way from `target.home` to `ManamurlDirectories` (`resolveDirectories`, `src/controller/installation/directories.ts`, M0-S1-T12). None is in Uses, and Uses already has 12 entries, which `plan.py check` limits to 12.
- Options: (a) raise the Uses limit for this card or let it exceed 12, and add `workspaceKind`, `workspaceNames` and `resolveDirectories`; (b) keep 12 and replace lower-priority entries (which ones?) with these three; (c) permit constructing container names and directories in the test helper without the product helpers
- Proposal: a, because each helper is a product name with one definition and hard-coding `manamurl-<id>` or directory layout in a test helper would duplicate it; the alternative is to replace the old `makeStartSteps` entry (its new signature is in Gives) and still exceed 12 by two.
- Evidence: `src/controller/data-model/object-names.ts` defines `workspaceNames`; `src/shared/records/projects.ts` defines `workspaceKind`; `src/controller/installation/directories.ts` defines `resolveDirectories`; `plan.py check` rejects a 13th entry.
- Status: answered

Answer: The builder can use `workspaceKind`, `workspaceNames` and `resolveDirectories` from the files that the question names. The list `Uses` of the card stays at 12 entries, and this answer is the permission for the other three. With Q-225, `startScriptedWorkspace` also has the option `nested?: boolean`.

## Q-362 The TST-11 file rule catches nine e2e files that Files does not name

- Task: M3-S3-T04
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T04 Files, step 5 and test `TST-11: each lifecycle test uses the scripted harness`
- Quote: "A file that contains `createWorkspace(`, `workspace.create`, `startScriptedWorkspace` or `\"new\"` must contain `forEachTarget(`, and one of `startScriptedWorkspace`, `buildScripted` and `\"scripted\"`." and the test expects "The list of the files that break the rule is `[]`."
- Problem: In the present source, twelve files below `tests/e2e/` contain `createWorkspace(`; Files changes only `start`, `stop` and `reconcile`. The other nine (`custom-start`, `e2e-lifecycle`, `nested-start`, `ownership`, `refresh`, `repository-volume`, `start-image`, `started-workspace`, `workspace-output`) contain no `startScriptedWorkspace`, `buildScripted` or `"scripted"`, so the new rule reports them and its test fails.
- Options: (a) add those nine files to `Files` and change them to the scripted harness (or split them into a follow-up card and raise the card's Files limit); (b) limit the rule to a named list of lifecycle files (the ones this card changes, `command-line.test.ts` and `agent.test.ts`), or to files that pass `AgentCommands` to a start
- Proposal: a, because TST-11 says the lifecycle tests use the scripted harness, and the alternative leaves a rule that names files it cannot change.
- Evidence: `for f in tests/e2e/*.test.ts; do grep -l 'createWorkspace(' "$f"; done` lists the twelve files; `grep -L -E 'startScriptedWorkspace|buildScripted|"scripted"'` on the other nine returns all nine.
- Status: answered

Answer: a, with less work. Six of the nine files get their agent from `openE2eLifecycle` in `src/testing/e2e-lifecycle.ts`. T04 changes this helper: its agent is `makeAgentCommands` of the harness `scripted`, as in step 3. The rule of step 5 accepts `openE2eLifecycle(` as a fourth word, and the test makes sure that the helper contains `buildScripted`. `nested-start` and `start-image` change as `start` in steps 3 and 4. In `ownership`, the agent of the takeover test becomes the scripted harness, with a prompt that writes the process identifier of the agent itself; the test must still prove that the same process runs after the takeover. T04 can change these four files. The end-to-end tests need an engine that builds images: run each changed file before `done`.

## Q-363 The term.open answer has no decided place for runId, and requestChange returns only result

- Task: M3-S3-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T05 step 1 and step 6; `term.open` in `src/shared/link/catalog.ts`; `requestChange` in `src/controller/transport/workspace-link.ts`
- Quote: "In `catalog.ts`, add the optional field `statusInterface` (text) to the parameters of `term.open`, and the optional field `runId` to its answer." and "adds its `env` to the process and `runId` to the answer"
- Problem: The existing answer of `term.open` is `changeAnswerSchema` (`{ state: "done", result: ... }`), and `requestChange` returns only `result`. If `runId` is put on the answer envelope, the controller loses it and `workspace-link.ts` (not in Files) must change; if it is put in `result`, the answer schema statement in step 1 and T09 step 2 ("the `runId` of the answer of `term.open`") must say so.
- Options: (a) `runId` is an optional field of the `result` object (with `TerminalDetails`), and the `term.open` catalog answer schema is narrowed to accept `result: { ...terminalDetails, runId?: string }`; (b) `runId` is an optional field of the change answer envelope, and T05/T09 also change `change-answer.ts`/`workspace-link.ts` to keep it
- Proposal: a, because `requestChange` and all controller callers already use the `result` object, and T05's Files do not include `workspace-link.ts` or `change-answer.ts`; the T09 controller can then read `runId` from the result.
- Evidence: `src/shared/link/catalog.ts` lines 190-193 use `answer: changeAnswerSchema`; `src/controller/transport/workspace-link.ts` lines 629-643 return `parsed.data.result` and drop other envelope fields.
- Status: answered

Answer: a.

## Q-364 The cause text written when a hook is ignored is not given

- Task: M3-S3-T06b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T06b steps 1 and 3; `handleHook` and `AgentRuns.onGuestLine`
- Quote: "A different or an absent `runId` calls `onIgnored` one time with a cause that does not contain the body." and "`onIgnored` writes the cause to standard error."
- Problem: The card fixes only that the cause does not contain the body; the exact sentence written to standard error is user-visible and no specification text gives it. A test in this sprint does not assert it, but later work and the Done when row ("No body of an event is in a log") depend on the text.
- Options: (a) `The hook has run identifier <runId>, not the present run <runId>.` for a different run and `The hook has no run identifier.` for an absent one; (b) another exact pair of sentences
- Proposal: a, because each names the problem to a person and contains no body of the event.
- Evidence: no text for ignored hooks exists in `docs/specs/agents/agent-status.md` section 4.3 or in `src/`; the card only requires the cause not to contain the body.
- Status: answered

Answer: With other sentences, because the identifier in the event comes from the workspace and must not go into the log: `An event of a different agent run was ignored.` and `An event without a run identifier was ignored.`

## Q-365 readGenericEvent gives no validation rule for a missing or non-string event field

- Task: M3-S3-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T07 steps 2 and 3; `readGenericEvent` in `src/supervisor/agent-status/generic.ts`
- Quote: "An unknown word, or a field with a wrong type, gives `not-readable` with the cause `The event <word> is not known.` or `The event <word> is not complete.` An absent `background` counts as 0."
- Problem: For a text that is JSON but not an object, or an object whose `event` field is absent or not a string (the test gives `{"event":5}`), `<word>` does not exist. The card also does not say which other fields are required for each event name or whether unknown extra fields are refused.
- Options: (a) a non-object or an `event` field that is not a string gives `not-readable` with `The event <word> is not complete.` where `<word>` is `String(value)` for a present value and `missing` when absent; the required fields are those of `SignalData`, with `background` and `text` optional; extra fields are ignored; or (b) another exact rule
- Proposal: a, because it keeps the card's two cause templates, fixes a value for every input, and follows the fields that `SignalData` already declares.
- Evidence: `{"event":5}` is required by the test `AST-18: the generic adapter reads each event name` to give `not-readable`, and step 3 gives only the two templates with `<word>`.
- Status: answered

Answer: a, with a change. For JSON that is not an object, and for an `event` that is absent or not a text, the cause is `The event has no name.` An unknown word goes into the cause after `stripControlCharacters` and a cut at 64 characters, because the text comes from the workspace. A field of the signal with a wrong type or an absent field gives `The event <word> is not complete.`, except `background` and `text`, which are optional. Other fields are ignored.

## Q-366 The 32-hex run identifier of T05 does not fit the agentRunKind schema's 10-hex ShortId

- Task: M3-S3-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T08b step 5 and test `AST-7: state has the exit code`; M3-S3-T05 step 5; `src/shared/records/runs.ts` lines 6-12
- Quote: T05 step 5: "`open` makes a new `AgentRun` whose identifier has 32 hexadecimal digits of the `IdSource`"; T08b step 5: "write a record of `agentRunKind` with the workspace, the `runId` ..."; source `agentRunSchema`: `runId: ShortId` (10 of `0-9a-f`)
- Problem: `Store.put` validates the record with `agentRunSchema` and refuses a 32-hex `runId` as `invalid`, so the record write and AST-7's `endedAt` check fail. Neither T05's nor T08b's Files include `src/shared/records/runs.ts` to widen the schema.
- Options: (a) change `AgentRunRecord.runId` in `src/shared/records/runs.ts` from `ShortId` to `LongId` (32 hex) and add that file to T08b's Files, because the supervisor makes the run identifier without a controller request as data-model section 4 says for long identifiers; (b) keep the schema and make T05 use a 10-hex `newShortId`
- Proposal: a, because T05 specifies 32 hexadecimal digits and the supervisor makes the value independently, while the current source schema allowed only a controller short identifier.
- Evidence: `src/shared/records/runs.ts`: `runId: ShortId`; `src/shared/records/identifiers.ts`: `ShortId` is `^[0-9a-f]{10}$` and `LongId` is `^[0-9a-f]{32}$`.
- Status: answered

Answer: a. T08b can change `src/shared/records/runs.ts` and its test.

## Q-367 WorkspaceStatus has no way to get the Clock of the link

- Task: M3-S3-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T08b Files and step 2; `WorkspaceStatus` constructor in `src/controller/transport/workspace-status.ts`
- Quote: "Add `agent()`: this object after `agentStatusSchema`, with `receivedAt` from the `Clock` of the link" and Files do not include `src/controller/transport/workspace-link.ts`
- Problem: `WorkspaceStatus` currently takes only `{ onBadEvent? }`, and the existing link creates it without a clock (or does not create it at all in the present source). T08b's Files cannot change `workspace-link.ts` so the link cannot pass its `Clock`, yet AST-2 requires `receivedAt` of the `TestClock`.
- Options: (a) add an optional `clock?: Clock` to the `WorkspaceStatus` constructor (default `systemClock`) and add `workspace-link.ts` to `Files` so the link passes its `deps.clock`; (b) keep the constructor and add a `clock` parameter to `agent(receivedAt)`? (but the Gives signature has no parameter); (c) use `systemClock` always
- Proposal: a, because the link already has a `Clock` in `LinkDeps` and tests can pass `TestClock` to the same constructor while production and link tests use the link's clock.
- Evidence: `src/controller/transport/workspace-status.ts` lines 78-80: `constructor(options?: { onBadEvent?: (name: string) => void })`; `src/controller/transport/workspace-link.ts` line 115 has `private readonly stateEvents = new StateEventReader()` and no `WorkspaceStatus`.
- Status: answered

Answer: a, but the constructor needs the clock: `new WorkspaceStatus({ clock, onBadEvent? })`, without a default (conventions section 5.5). T08b can change `src/controller/transport/workspace-link.ts`, which gives `deps.clock`, and each test that makes a `WorkspaceStatus`.

## Q-368 The startedAt and endedAt values of the agentRun record are not given

- Task: M3-S3-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T08b steps 5 and 6
- Quote: "After its answer, write a record of `agentRunKind` with the workspace, the `runId`, the `harness` and the `model` of its start settings, `harnessVersion: \"not known\"` and `startedAt`." and "`noteAgentEnd` ... writes `endedAt` into this record if `agent()` has the state `exited`."
- Problem: `AgentRunRecord.startedAt` is a required Timestamp, but the `term.open` answer gives only a `runId` (T05 step 1); the card does not say whether `startedAt` is the controller's time of the answer or a supervisor time, nor which clock gives `endedAt`. A controller clock and a host clock can differ (agent-status section 4.6).
- Options: (a) both values are `controller.clock.now()` at the moment the answer arrives and at the moment `noteAgentEnd` observes `exited`; (b) `startedAt` comes from the supervisor (add it to the `term.open` answer) and `endedAt` is the controller's time; (c) another exact source
- Proposal: a, because the controller writes this record, `Clock` is the controller's only clock in hand, and the card's test only requires `endedAt` to be present and time limits are not exact.
- Evidence: `src/shared/records/runs.ts` requires `startedAt: Timestamp`; T05 step 1 lists only `runId` as added to the `term.open` answer.
- Status: answered

Answer: a. `endedAt` is thus the time at which the controller saw the end.

## Q-369 AgentContext drops the signal that runAgentStep and openAgentTerminal use

- Task: M3-S3-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T09 Gives (`AgentContext`, `startAgent`, `launchAgent`) and step 2; `src/controller/lifecycle/agent-start.ts`
- Quote: "`AgentContext = Pick<StartContext, \"workspaceId\" | \"deps\" | \"hello\">`" and "let `runAgentStep` and `openAgentTerminal` take an `AgentContext`"
- Problem: Both functions use `context.signal` for `interrupted()`, the 500/1000 ms wait ticks and `waitForAgentEnd`. `AgentContext` has no `signal`, and `startAgent(controller, workspace, options?)` has no signal parameter, so `agentStepOf` cannot pass the start's `StartContext.signal` and `launchAgent` cannot pass the signal from `WorkspaceLocks.run`. Removing those checks changes cancellation behavior, but the card does not say to remove them.
- Options: (a) add `signal: AbortSignal` to `AgentContext`, give `startAgent` a signal (or read it from `options`/an added parameter) from `agentStepOf`'s `StartContext` and from `launchAgent`'s lock, and pass it to `runAgentStep`/`openAgentTerminal`; (b) keep `AgentContext` without `signal` and use a never-aborted signal (`new AbortController().signal`) in both functions
- Proposal: a, because a start must still stop at an interruption and `WorkspaceLocks.run` and `StartContext` both supply a signal.
- Evidence: `src/controller/lifecycle/agent-start.ts` uses `context.signal` at lines 40, 49, 114, 129, 147, 177, 190, 198, 210, 254, 285, 300, 331, 348, 363, 377, 391, 414, 419, 442.
- Status: answered

Answer: a. `AgentContext` is `Pick<StartContext, "workspaceId" | "deps" | "hello" | "signal">`. The `options` of `startAgent` get `signal?: AbortSignal`; `agentStepOf` gives the one of its context, and `launchAgent` the one of its lock. With only `signal` in `options`, `startAgent` still calls `runAgentStep`: the resume, prompt, model and operation decide between the two ways.

## Q-370 launchAgent cannot see a running agent terminal before a link is open

- Task: M3-S3-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T09 steps 3 and 5; `statusOf` in `src/controller/components/workspace-access.ts`
- Quote: "An agent terminal whose process runs gives `agent_runs`. Then it calls `startAgent` with its options."
- Problem: `statusOf` gives `ABSENT` without an open link (M3-S1-T08c), and `startAgent` is the function that calls `links.connect`. If a controller restarts while an agent runs, the link is closed; `launchAgent` would not see the running agent from `statusOf` and could call `startAgent`, which opens a link and starts a second agent, violating LFC-15.
- Options: (a) `launchAgent` calls `links.connect` first (inside the lock) and checks the `hello.terminals` list for a running agent terminal, then passes that `hello`/link to `startAgent`; (b) keep `statusOf` and treat `ABSENT` as `workspace-no-answer` or `agent_runs` instead of allowing a start
- Proposal: a, because the supervisor keeps each running terminal in its `hello` list (lifecycle section 4.7) and `links.connect` is the only source of that list before a link is open.
- Evidence: `src/controller/components/workspace-access.ts` returns `ABSENT` when `openLink` finds no open link; `src/controller/lifecycle/workspace-links.ts` `connect` sends `hello` and returns `terminals` in `HelloAnswer`.
- Status: answered

Answer: a, with a change: `launchAgent` calls `links.connect` in the lock and then looks in `statusOf`. The list of `hello` is old if the link was open before, and `statusOf` has the events after it. If the connection fails or `statusOf` is absent after it, no agent starts, and the result is `unknown("no_answer", ...)`. Add the test `LFC-15: launch finds an agent that runs after a restart of the controller` to `src/controller/harnesses/start-agent.test.ts`: without an open link and with a running agent terminal at the supervisor, the result is `agent_runs` and no `term.open` goes out. The expected number of that file is one higher.

## Q-371 HarnessObject has no decided values for an entry of refused

- Task: M3-S3-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T10 step 5 and Gives `HarnessObject`
- Quote: "`type HarnessObject = { id: string; name?: string; structuredSource: boolean; terms: boolean; refused?: { element: string; cause: string } }`" and "one entry for each harness of `list()` and for each entry of `refused`. `structuredSource` and `terms` come from `checkForPerson`."
- Problem: A `refused` entry has no `KnownHarness` and no `status`, so `checkForPerson` cannot be called for it; the card does not say what `structuredSource`, `terms` and `name` are for such an entry.
- Options: (a) for a refused entry use `id` of the refused item, no `name`, `structuredSource: false`, `terms: false`, and `refused: { element, cause }`; (b) another fixed set of values
- Proposal: a, because a refused definition has no usable definition to pass to `checkForPerson`, and the client needs the refused element and cause without claiming a structured source or terms.
- Evidence: `HarnessSet.refused` is `{ id: string; element: string; cause: string }[]`; `checkForPerson` takes `KnownHarness`, and `HarnessObject` has no optional `structuredSource` or `terms`.
- Status: answered

Answer: a.

## Q-372 The cause text inside the orchestrator refusal message is not given

- Task: M3-S3-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T10 step 2
- Quote: "The message is `The harness <id> cannot be used by an orchestrator: <cause>.`"
- Problem: The card names three cause words in the return type (`no-structured-source`, `no-status-fixtures`, `not-built-in`) but does not say whether `<cause>` is that word or a sentence. This message goes to a person through `harness-not-available`.
- Options: (a) `<cause>` is the reason word, for example `The harness shell cannot be used by an orchestrator: no-structured-source.`; (b) `<cause>` is a sentence per reason (give the three sentences)
- Proposal: a, because the card already gives the three exact words as the reasons and names no other sentences.
- Evidence: `checkForOrchestrator` Gives has reasons `"no-structured-source" | "no-status-fixtures" | "not-built-in"`; the test only asserts the substring `cannot be used by an orchestrator`.
- Status: answered

Answer: b. `no-structured-source`: `it has no structured status source`. `not-built-in`: `it is not a built-in harness`. `no-status-fixtures`: `its status tests are not complete`. The reason of the `Outcome` stays the word.

## Q-373 The demonstration cleanup names objects of this controller by a label that does not exist

- Task: M3-S3-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-03.md M3-S3-T11 step 5; docs/specs/interfaces/data-model.md table 11
- Quote: "remove the containers, volumes and networks with the label `manamurl.managed=1` of this controller"
- Problem: Table 11 has no label that identifies the controller; `manamurl.managed=1` marks every Manamurl object on the host, and `manamurl.workspace` and `manamurl.project` identify the demo's workspace and project. A script that removes only by `manamurl.managed=1` can delete another controller's objects, while no rule chooses the filter for the repository volume.
- Options: (a) track the workspace identifiers and project identifier from `ls --json` and the `project add` answer, and remove objects with `manamurl.managed=1` plus `manamurl.workspace` of those workspaces (containers, workspace volumes and networks) and `manamurl.project` of the demo (repository volume); (b) filter only `manamurl.managed=1` and rely on a host with no other controller
- Proposal: a, because it removes exactly the objects that the script made and also covers the repository volume by its project label.
- Evidence: `docs/specs/interfaces/data-model.md` table 11 lists `manamurl.managed`, `manamurl.workspace` and `manamurl.project`, and no controller label.
- Status: answered

Answer: a. The script never removes an object that it did not make.

## Q-374 The message text of no_integrity in the registry query is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 3
- Quote: "If `versions[<v>].dist.integrity` is absent or does not match `^sha512-[A-Za-z0-9+/]+={0,2}$`, give `failure("no_integrity", ...)` (TST-64)."
- Problem: The card gives the reason `no_integrity` but no message text. TST-64 and `docs/specs/agents/harnesses.md` decide only that such a version must not be used, and no source file has this function yet.
- Options: (a) `failure("no_integrity", "The package registry gave no integrity value for <package name> <version>.")` (b) `failure("no_integrity", "The package registry gave no integrity value.")`
- Proposal: a, because the message names the package and version that the registry refused, as the bad_version message names the fault.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 3 gives a failure without the text of its message: no_integrity
- Status: answered

Answer: a.

## Q-375 The message text of refused for a 4xx status is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 4
- Quote: "A status of 400 to 499 gives `failure("refused", ...)`."
- Problem: The card gives the reason `refused` but no message text for an answer of the registry with a 4xx status. No requirement or source file decides the text.
- Options: (a) `failure("refused", "The package registry refused the request for <package name>.")` (b) `failure("refused", "The package registry answered with status <status>.")`
- Proposal: a, because it names the operation and the package, and the status is not needed to tell a person what failed.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 4 gives a failure without the text of its message: refused
- Status: answered

Answer: `failure("refused", "The package registry answered with the status <status> for <package name>.")`. The status tells if the package is absent or the access is refused.

## Q-376 The message text of refused for an absent exact version is not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 5
- Quote: "A version that `versions` does not have gives `failure("refused", ...)`."
- Problem: The card gives the reason `refused` but no message text when an exact requested version is absent from the registry answer. No requirement or source file decides the text.
- Options: (a) `failure("refused", "The package registry has no version <version> of <package name>.")` (b) `failure("refused", "The package registry gave no such version.")`
- Proposal: a, because the message names the package and the exact version that the registry does not have.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T03 step 5 gives a failure without the text of its message: refused
- Status: answered

Answer: a.

## Q-377 The unknown message texts of the registry query are not given

- Task: M3-S6-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T03 step 4
- Quote: "No answer at the limit gives `unknown("timeout", ...)`. A closed connection gives `unknown("connection_lost", ...)`. A status of 500 or more, or a body that the schema refuses, gives `unknown("bad_answer", ...)`."
- Problem: The card gives the three unknown causes but no message text for any of them. `CAUSE_TEXT` of `src/shared/outcome.ts` exists, but no requirement or source file says that this function uses it.
- Options: (a) `unknown("timeout", "The package registry did not answer.")`, `unknown("connection_lost", "The package registry closed the connection.")` and `unknown("bad_answer", "The package registry gave an answer that is not readable.")` (b) `CAUSE_TEXT.timeout`, `CAUSE_TEXT.connection_lost` and `CAUSE_TEXT.bad_answer` of `src/shared/outcome.ts`
- Proposal: a, because each text names the package registry as the service that did not answer, unlike the generic labels of `CAUSE_TEXT`.
- Evidence: none
- Status: answered

Answer: a.

## Q-378 The Files line of T04 omits existing tests that the new records break

- Task: M3-S6-T04
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T04 line Files and steps 1 and 2
- Quote: "Change the test records of the earlier tests to the new form." / "Add the record kind `harnessAnswerKind` with the name "harnessAnswer" and the key `[harness]`, and put it into `ALL_RECORD_KINDS`."
- Problem: The new strict schema and the extra record kind break two existing tests that the line Files does not name: `src/controller/data-model/host-records.test.ts` puts a `HarnessVersionRecord` with the old `tests` map, optional `publishedAt` and `integrity`, and `registryAnswerAt`, and `src/controller/data-model/text-records.test.ts` compares the exact list of `ALL_RECORD_KINDS` names without `harnessAnswer`.
- Options: (a) add `src/controller/data-model/host-records.test.ts` and `src/controller/data-model/text-records.test.ts` to Files, update the harness version record to the new form and add `"harnessAnswer"` after `"harnessVersion"` in the expected list (b) do not add the kind or change the record shape
- Proposal: a, because the card itself changes both the schema and the kind list, and the two existing tests must keep passing under `bun run check`.
- Evidence: `src/controller/data-model/host-records.test.ts` lines 56-65 and 97-99; `src/controller/data-model/text-records.test.ts` lines 140-145; `src/shared/records/all-kinds.ts` has `harnessVersionKind` at index 4.
- Status: answered

Answer: a. T04 can change the two files.

## Q-379 The message text of integrity_changed in the package lock is not given

- Task: M3-S6-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05 step 4
- Quote: "If `packages["node_modules/<package name>"].integrity` differs from the recorded value, or an entry other than `""` has no `integrity`, give `failure("integrity_changed", ...)` with the name of the package."
- Problem: The card gives the reason `integrity_changed` and says the message names the package, but gives no exact message text. No requirement or source file decides the text for the lock file check.
- Options: (a) `failure("integrity_changed", "The lock file has a different integrity value for <package name>.")` for a different value and `failure("integrity_changed", "The lock file has no integrity value for <package name>.")` for a missing value (b) one text for both cases, `failure("integrity_changed", "The lock file does not agree with the recorded integrity value of <package name>.")`
- Proposal: b, because both faults have one cause and the card names one failure reason with the name of the package; one text keeps the result mapping simple.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T05 step 4 gives a failure without the text of its message: integrity_changed
- Status: answered

Answer: b.

## Q-380 The message text of resolve_failed is not given

- Task: M3-S6-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05 step 5
- Quote: "A `failure` of `changeEngine` and an `unknown` with cause `error_text_not_known` give `failure("resolve_failed", ...)` with the last 2000 characters of the error output in `externalText`."
- Problem: The card gives the reason `resolve_failed` and its external text, but no message text. Neither the requirement TST-48 nor a source file decides the message.
- Options: (a) `failure("resolve_failed", "The package lock of <package name> <version> could not be resolved.")` (b) `failure("resolve_failed", "The package lock could not be resolved.")`
- Proposal: a, because it names the package and the exact version whose lock file the container could not make.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T05 step 5 gives a failure without the text of its message: resolve_failed
- Status: answered

Answer: a.

## Q-381 The message text of bad_answer for a lock file that is not readable is not given

- Task: M3-S6-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05 step 5
- Quote: "An output that is no lock file gives `unknown("bad_answer", ...)`."
- Problem: The card gives the unknown cause `bad_answer` but no message text for output that is not a lock file. No requirement or source file decides this message.
- Options: (a) `unknown("bad_answer", "The package lock file is not readable.")` (b) `unknown("bad_answer", "The output of the lock file container is not a package lock.")`
- Proposal: a, because `bad_answer` is the cause when the remote answer is not readable, and the text names the object that was not readable.
- Evidence: none
- Status: answered

Answer: a.

## Q-382 The paramsHash of the harness test operation is not given

- Task: M3-S6-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T06 step 2
- Quote: "Else it runs inside `runOperation` with a new identifier for each run, the method `harness.test` and the object `<harness identifier>@<version>`."
- Problem: `runOperation` needs a `paramsHash` text, but the card gives only the identifier, method and object and does not say which value the hash hashes. No requirement or source file decides it for this call.
- Options: (a) the SHA-256 hex of the JSON text `{"harness":<identifier>,"version":<version>}` (b) the constant text `harness.test` because the object already has the harness and version
- Proposal: a, because `runOperation` uses the hash to refuse an identifier that belongs to different parameters, and the card names the harness and version as the parameters of this operation.
- Evidence: `src/controller/store/run-operation.ts` requires `paramsHash`; other callers hash their JSON parameters, for example `src/controller/network-access/resume-replacement.ts`.
- Status: answered

Answer: a.

## Q-383 The non-success results of engineOf and images in testVersion are not given

- Task: M3-S6-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T06 steps 2, 3 and 5
- Quote: "It calls `images` for the version, and for the current version if there is one (`currentImage`). A `failure` of the first is the result `fail` of the test `installation`, with its message as the cause."
- Problem: The card gives no result for a `failure` or `unknown` of `engineOf`, for an `unknown` of `images` for the new version, or for a `failure` or `unknown` of `images` for the current version. It also does not say when `testVersion` gives the reason `absent` that its signature names.
- Options: (a) a non-success of `engineOf` gives `failure("no_host", <its message>)`; an `unknown` of `images` for the new version gives `unknown` with its cause and message after setting `waiting`; a non-success of `images` for the current version leaves `currentImage` absent; a missing version record gives `failure("absent", <the read result>)` (b) another mapping
- Proposal: a, because it keeps the current version on an unknown, omits a current image that cannot be made, and uses the `absent` reason that the signature declares.
- Evidence: `HarnessTestDeps.engineOf` and `images` return `Outcome`; `testVersion` declares `Outcome<HarnessTestResult[], "no_host" | "test_failed" | "absent">`.
- Status: answered

Answer: a, with one change: an `unknown` of `engineOf` stays `unknown` with its cause, sets `waiting`, and is not `no_host`. The message of `absent` is `The store has no version <version> of <harness>.`

## Q-384 The cause text of a not_known result is not given

- Task: M3-S6-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T06 step 4
- Quote: "`passed` is `ok`, `not_applicable` stays, `failure` is `fail` with the message as the cause, `unknown` is `not_known`."
- Problem: `HarnessTestResult.cause` is a text, but the card gives no text for an `unknown` result from a step. It could be the unknown cause or its message.
- Options: (a) the message of the unknown result, as for a failure (b) the cause word of the unknown result, for example `timeout`
- Proposal: b, because the cause word is the fixed reason that a person and the harness view compare, and the message stays on the unknown result that `testVersion` returns.
- Evidence: `HarnessTestResult` in M3-S6-T04 has `cause: string`; the test `HRN-22: a test without a result keeps the current version` checks only `not_known`.
- Status: answered

Answer: a: the message of the `unknown`, as for a failure, because `manamurl harness` shows this text to a person. `result` already tells that it is `not_known`.

## Q-385 The message text of test_failed in testVersion is not given

- Task: M3-S6-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T06 step 5
- Quote: "A `fail` sets the state `failed` and gives `failure("test_failed", ...)`."
- Problem: The card gives the reason `test_failed` but no message text. No requirement or source file decides the text of this result.
- Options: (a) `failure("test_failed", "The harness test <test> failed: <cause>")`, the message that M3-S6-T10 uses for a failed run (b) `failure("test_failed", "A harness test failed.")`
- Proposal: a, because it names the test and its cause, and M3-S6-T10 uses the same form for the approval path.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T06 step 5 gives a failure without the text of its message: test_failed
- Status: answered

Answer: a.

## Q-386 The message text of not_seen in waitForState is not given

- Task: M3-S6-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 7
- Quote: "It gives the first status with one of the states, or `failure("not_seen", ...)` with the last state at the limit of the `Clock`."
- Problem: The card gives the reason `not_seen` and says the message has the last state, but gives no exact message text. No requirement or source file decides the text.
- Options: (a) `failure("not_seen", "The harness did not show <state> in <limitMs> ms; the last state is <last>.")` (b) `failure("not_seen", "The state <state> was not seen in <limitMs> ms.")`
- Proposal: a, because it names the expected state, the time limit and the state that was last seen.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-06.md --warnings`: WARNING [failure-text] M3-S6-T07 step 7 gives a failure without the text of its message: not_seen
- Status: answered

Answer: a.

## Q-387 The ownership record for the --room option is not specified

- Task: M3-S6-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 1
- Quote: "With it, `OwnerGate` gets a function that returns an ownership record with this controller, and reads no file: a test container has no ownership volume."
- Problem: `OwnershipRecord` in `src/shared/ownership.ts` also requires `controllerName`, `revision` (at least 1) and `changedAt`. The card gives none of these values for the record that `--room` returns.
- Options: (a) `controllerName: ""`, `revision: 1`, `changedAt: 0` (b) `controllerName` from the option or a fixed text, `revision: 1`, `changedAt` from `systemClock.now()`
- Proposal: a, because only `controllerId` is compared by `OwnerGate.check`, and fixed values keep the record small and deterministic.
- Evidence: `src/shared/ownership.ts` has `version: 1`, `controllerId`, `controllerName`, `revision`, `changedAt`; `src/supervisor/owner-gate.ts` only checks `controllerId` in `check`.
- Status: answered

Answer: a, with `version: 1` and the given `controllerId`.

## Q-388 openHarness term.open and term.close lack columns, rows and operation identifiers

- Task: M3-S6-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 6
- Quote: "`openHarness` sends `term.open` with `requestChange`: the terminal `agent`, the directory `/workspace`, `argv` and `env` of `buildStartCommand` with `args` after `bin` and `test.env`, `statusInterface` of the definition, and `statusTested: true`. `closeHarness` sends `term.close` and waits for the state `exited`."
- Problem: `term.open` needs `cols` and `rows` in its parameter schema, and `requestChange` needs an operation identifier for `term.open` and for `term.close`; the card gives none of these. No source file decides the room terminal size or how the two operation identifiers are made.
- Options: (a) `cols: 80`, `rows: 24` as in `src/controller/lifecycle/agent-start.ts`, and one `newOperationId(context.ids, context.clock)` for each request (b) another size and identifier rule
- Proposal: a, because the existing agent terminal uses 80 by 24, and the context already carries `ids` and `clock` for operation identifiers.
- Evidence: `termOpenParamsSchema` in `src/shared/link/schemas.ts` requires `cols` and `rows`; `requestChange` in `src/controller/transport/workspace-link.ts` takes `op`; `src/controller/lifecycle/agent-start.ts` sends `cols: 80, rows: 24`.
- Status: answered

Answer: a.

## Q-389 removeTestContainers has no given engine command or output form

- Task: M3-S6-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 8 and the test `HRN-21: no test container stays`
- Quote: "`removeTestContainers` does this for each container with the label `manamurl.role=room` whose command has `--room` with the given controller, and gives their number."
- Problem: `HostEngine` has no list method, and the card does not give the engine commands, their arguments or the shape of their output with which `removeTestContainers` finds the containers and reads their command. It also does not say what result follows when the engine or a removal fails.
- Options: (a) use `ps -a --no-trunc --filter label=manamurl.role=room --format {{.ID}}`, inspect each container to read its command and labels, and remove matching containers with `change(["rm", "--force", name])`; a failed list gives `unknown`, a failed removal is counted? (b) add a helper that lists containers from `HostEngine` or use `listContainers` with an `EngineAccess`
- Proposal: b, because `listContainers` already exists and reads labels and container data, while `removeTestContainers` takes only `HostEngine`; the card needs one decided way to list and inspect.
- Evidence: `src/controller/containers/host-engine.ts` has only `read`, `change`, `inspect`, `run`, `readHostFile`, `openStream`; `src/controller/engine-results/container-list.ts` has `listContainers(engine: EngineAccess)`.
- Status: answered

Answer: With the `HostEngine` alone: `read` of `ps --all --no-trunc --filter label=manamurl.role=room --format {{.ID}}`, then `inspect("container", <id>)` for the labels and the command, then `change(["rm", "--force", <id>])`. An addition is necessary, because the rooms of the logins (M3-S7-T04b) have the same role and the same `--room` with the same controller, and a removal during a renewal can lose a login. Each test container also gets the label `manamurl.harness=<harness identifier>`, which no room of a login has. `removeTestContainers` removes only a container with the role `room`, this label, and `--room` with this controller. A list, an `inspect` or a removal without a success gives `unknown` with its cause, after the attempt for the others; a container that is already absent is no fault. T07 adds the test `HRN-21: a room of a login stays` to `tests/e2e/harness-tests.test.ts`: a container with the role `room` and this controller but without the label is still there after `removeTestContainers`. The expected number of that file is one higher.

## Q-390 The T07 e2e test has no Uses entry for its target or for the scripted package image

- Task: M3-S6-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 line Files, Uses and the table Tests
- Quote: "Write a random text into the login file and the key file of the target, and add a project." / "`openHarness({ prompt: "hello", resume: false })` for the scripted package..."
- Problem: The new file `tests/e2e/harness-tests.test.ts` needs an e2e target helper and a workspace/harness image that contains the `scripted` program of `SCRIPTED_PACKAGE`, but the line Uses does not name `forEachTarget`, `openE2eLifecycle`, `startRegistryServer`, `publishScriptedHarness`, `ensureVersionImages` or any version-record helper. Its Uses line already has 12 entries, the card limit, so the needed entries cannot all be added without a decision.
- Options: (a) add the needed helper entries to Uses and allow more than 12 entries for this card (b) make the test setup a helper in `src/testing/` named in Uses (c) another card gives a ready workspace with the scripted package
- Proposal: b, because the test file needs a reusable way to make the scripted package image, and one named helper keeps the card's Uses line within the limit.
- Evidence: `docs/build/tools/plan.py` has `MAX_NAMES = 12` for Uses; `tests/e2e/harness-tests.test.ts` is created by this card; `SCRIPTED_PACKAGE` has `bin: scripted` and is not in the base image.
- Status: answered

Answer: b. The helper is `src/testing/harness-e2e.ts`. M3-S6-T05b makes it, because it has the first end-to-end test of this sprint. For an `E2eTarget` it gives the registry server, the published scripted package, the store or the controller with the version records, the images, and one function that removes all of it. The cards T07, T07b, T08b, T08c, T11b, T11c and T15b use it and can add to it, without a change of what an earlier test uses. The file is the reference for its names. T07 can thus use names that its list `Uses` does not have.

## Q-391 KnownHarness gets the test element without a Gives entry

- Task: M3-S6-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07 step 2 and the line Gives
- Quote: "In `definitions.ts`, add the optional field `test` to `BuiltInHarness`, and give it on with `KnownHarness`: the variables that point the harness to the test provider, the arguments that switch permission questions on, and a text that only a continued conversation shows (addition to the specification)."
- Problem: The step adds `test` to `KnownHarness` too, but the line Gives lists only the changed `BuiltInHarness`. Later cards, such as M3-S6-T08b, use `KnownHarness` from M3-S3-T01 whose signature has no `test`, then read `test.env`.
- Options: (a) `KnownHarness` also gains the optional `test` field and later cards use that field (b) only `BuiltInHarness` carries `test` and `KnownHarness` has no such field
- Proposal: a, because `HarnessTestContext.harness` is `KnownHarness` and the steps need `test.env`, `test.permissionArgs` and `test.continued` from it.
- Evidence: `KnownHarness` in M3-S3-T01 has no `test`; M3-S6-T08b step 3 reads `test.env`; M3-S6-T07 Gives has no `KnownHarness` entry.
- Status: answered

Answer: a. `KnownHarness` gets `test?` with the same type.

## Q-392 The T07b test still has no Uses entry for its target or version seed

- Task: M3-S6-T07b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T07b line Uses and tests
- Quote: "Publish 1.0.0 and 1.1.0. For 1.1.0 with the image of 1.0.0 as `currentImage`, each of the five steps gives `success` with `passed`."
- Problem: The test changes `tests/e2e/harness-tests.test.ts` and needs the e2e target, a store and a version record to make the images, but Uses names none of `forEachTarget`, `openE2eLifecycle`, `openStore`, `ALL_RECORD_KINDS` or `recordFoundVersion`; the same missing setup is question 17 for T07.
- Options: (a) the helper proposed in question 17 gives the test its target, store, version record and images, and it is listed in Uses (b) add each of these names to Uses
- Proposal: a, because one helper for the scripted package image serves both test files of the sprint and keeps the card within the 12-entry limit.
- Evidence: `M3-S6-T07b` Uses has 10 entries; `ensureVersionImages` reads a version record and the test creates none; tests/e2e files use `forEachTarget`.
- Status: answered

Answer: The target, the registry, the store, the version records and the images come from `src/testing/harness-e2e.ts` (question 17 of this preparation).

## Q-393 The Files line of T08 omits src/container/main.ts for the word test-provider

- Task: M3-S6-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08 line Files and step 1
- Quote: "In `src/supervisor/main.ts`, the word `test-provider` starts it with `TEST_PROVIDER_PORT` or the value of `--port`."
- Problem: The container program in `src/container/main.ts` sends only the words in `SUPERVISOR_WORDS` to `runSupervisorProgram`; after M3-S3-T06 every other word goes to the agent command. `test-provider` is not in the list and the line Files does not name `src/container/main.ts`, so the word never reaches `runSupervisorProgram`.
- Options: (a) add `src/container/main.ts` to Files and add `test-provider` to `SUPERVISOR_WORDS` (b) another file selects the word
- Proposal: a, because M2-S4-T02, M2-S5-T05b, M2-S5-T10b and M5-S7-T09b each add their supervisor word there, and `runSupervisorProgram` is reached only through that list.
- Evidence: `src/container/main.ts` has `SUPERVISOR_WORDS = ["connect", "gate", "gate-check", "supervisor"]`; M3-S3-T06 step 1 sends each other word to `runAgentProgram`.
- Status: answered

Answer: a. T08 can change `src/container/main.ts` and its test.

## Q-394 The wait and result of model_option without a request are not given

- Task: M3-S6-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08b step 3
- Quote: "start with the model `manamurl-test-model` and a prompt. It passes if a request has this `model`. Else the failure is `The request has the model "<model>".`"
- Problem: The provider answers only after the harness sends a request, and the card gives no wait, time limit or repeat, and no result for a harness that never sends a request. It also does not say what `provider.control` gives when the harness has no `test.env`.
- Options: (a) after `openHarness`, repeat `provider.requests()` until the newest request appears or a limit on the `Clock` ends (for example 30000 ms, as for status conditions); no request at the limit gives `unknown("timeout", "The harness sent no request.")`; `provider.control` without `test.env` gives `failure("no_provider", ...)` (b) another wait, result and control answer
- Proposal: a, because a real harness process needs time to send its request, and a specific unknown result lets the caller retry without recording a failed test.
- Evidence: `testVersion` treats `unknown` as `not_known` and keeps the current version; the test with `sh -c curl ...; sleep 60` returns from `openHarness` before the request is necessarily read.
- Status: answered

Answer: a. The step counts the requests before `openHarness` and takes the first request after them. The message of `no_provider` is `The harness has no address for the test provider.`

## Q-395 The T08b e2e test has no Uses entry for its target, store or version seed

- Task: M3-S6-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08b line Uses and tests
- Quote: "A copy of `SCRIPTED_PACKAGE` with `skills` `.scripted/skills` gives `passed`."
- Problem: The changed test `tests/e2e/harness-tests.test.ts` again needs the e2e target, a store and version records to publish and build the harness image, but Uses names no `forEachTarget`, `openE2eLifecycle`, `openStore`, `ALL_RECORD_KINDS` or `recordFoundVersion`; this is the same setup as questions 17 and 19.
- Options: (a) the helper proposed in question 17 provides the target, store, records and images and is named in Uses (b) add each helper name to Uses
- Proposal: a, because one helper serves the three test files of the sprint and keeps the Uses line within the 12-entry limit.
- Evidence: `M3-S6-T08b` Uses has 11 entries; `publishScriptedHarness` needs a `RegistryServer`; `startTestContainer` needs a `HarnessTestHost` image made from a version record.
- Status: answered

Answer: The target, the registry, the store, the version records and the images come from `src/testing/harness-e2e.ts` (question 17 of this preparation).

## Q-396 The prompt or control for each status condition is not fully given

- Task: M3-S6-T08c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08c steps 2 and 3
- Quote: "For `generic`, use prompts of the scripted harness: `$ true` for the turns; `$ sleep 61`, read after 2 seconds, for the long command; `$ sleep 30 &` for the background; `$ !ask q1`, then the key `y` or `n`; ..." / "For `claude`, use `provider.control`: a `tool` named `Bash` ... the same tool with `test.permissionArgs` for the permission prompts, with Enter or Escape as the answer; ..."
- Problem: The card does not map each of the 14 conditions to a prompt or provider control. In particular, for `generic` the condition `answer-yes` requires `working` in table 3, but `$ !ask q1` followed by `y` ends the scripted prompt and its turn immediately, so the state becomes `idle` unless another long command follows it. For `claude`, step 3 does not say which tool or key belongs to `permission`, `question`, `answer-yes`, `answer-no` and `interrupt`.
- Options: (a) give a table with one row for each condition and its prompt/control for `generic` and `claude`, with `$ !ask q1` followed by `$ sleep 60` for `answer-yes` and `answer-no` and the matching provider tool/key for each claude condition (b) let the implementer choose any sequence that shows the state
- Proposal: a, because the condition test and the later fixture recorder of M3-S6-T14b both execute these same `make` functions, and `answer-yes` would fail table 3 as currently described.
- Evidence: `docs/specs/agents/agent-status.md` table 3 gives `answer-yes` the state `working`; `docs/build/m3-agent/sprint-03.md` M3-S3-T02 says the scripted harness sends `turn-end` at the end of each prompt.
- Status: answered

Answer: a, with these rows. `ready`: a start without a prompt, for the two. Each prompt of `generic` is one text with line feeds.

| Condition | `generic` | `claude` |
| --- | --- | --- |
| `long-tool` | `$ sleep 61`, read after 2 seconds | tool `Bash`, `sleep 61`, read after 2 seconds |
| `turn-end` | `$ true` | a text answer |
| `turn-end-background` | `$ sleep 30 &` | tool `Bash`, `sleep 30`, `run_in_background` |
| `permission` | `$ !ask q1` | tool `Bash` with `permissionArgs` |
| `question` | `$ !ask q1` | tool `AskUserQuestion` |
| `answer-yes` | `$ !ask q1`, `$ sleep 60`, then the key `y` | tool `Bash`, `sleep 61`, with `permissionArgs`, then Enter |
| `answer-no` | `$ !ask q1`, `$ sleep 60`, then the key `n` | tool `Bash` with `permissionArgs`, then Escape |
| `two-prompts` | no `make` | no `make` |
| `interrupt` | 0x03 during `$ sleep 60` | Escape during `hang` |
| `signed-out`, `limited`, `failed` | `$ !fail <condition> x` | 401, 429, 500 |
| `exited` | `$ !exit 0` | `closeHarness` |

`answer-yes` and `answer-no` wait for `waiting` before the key, and the state must come after the key: a state from before it does not count. If the real harness needs a different key or does not show a condition, M3-S6-T14b corrects the row from what it sees, or removes `make` with the reason.

## Q-397 statusStep has no way to read the found state after waitForState fails

- Task: M3-S6-T08c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08c steps 4 and 5
- Quote: "The first condition that does not come gives `failure` with `<condition>: expected <states with "or">, found <state>.`"
- Problem: `waitForState` returns `Outcome<AgentStatus, "not_seen">`, so a `not_seen` failure carries no `AgentStatus`; the card gives no other way for `statusStep` to read the state that was found, and `HarnessControl` has no status getter.
- Options: (a) read the state from the message of the `not_seen` failure, which T07 step 7 says has the last state (for example after reading `workspaceStatus.agent()` again) (b) add a `lastState(): Found<AgentStatus>` or return the last status with `not_seen` in T07's `HarnessControl` (c) wait with `limitMs` 0 and parse its failure message
- Proposal: b, because a typed last status avoids parsing a message and is also useful to the condition test.
- Evidence: `HarnessControl.waitForState` in M3-S6-T07 returns `Promise<Outcome<AgentStatus, "not_seen">>`; `WorkspaceStatus.agent()` in M3-S3-T08b returns a found status the failure path currently discards.
- Status: answered

Answer: b. `HarnessControl` gets `lastStatus(): Found<AgentStatus>` in M3-S6-T07. Without a status, `<state>` is `not known`.

## Q-398 The T08c e2e test has no Uses entry for its target, registry or version seed

- Task: M3-S6-T08c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T08c line Uses and tests
- Quote: "Publish the scripted harness as 1.2.0. `statusStep` gives `success` with `passed`."
- Problem: The new test `tests/e2e/harness-status-test.test.ts` needs the e2e target, a registry server, a store and a version record to make the harness image, but Uses names no `forEachTarget`, `openE2eLifecycle`, `startRegistryServer`, `openStore`, `ALL_RECORD_KINDS` or `recordFoundVersion`; this is the same setup as questions 17, 19 and 22.
- Options: (a) the helper proposed in question 17 provides the target, registry, store, version record and images and is named in Uses (b) add each helper name to Uses
- Proposal: a, because one helper serves all three e2e test files of the sprint and keeps the Uses line within the 12-entry limit.
- Evidence: `M3-S6-T08c` Uses has 11 entries after the two added entries; `publishScriptedHarness` needs a `RegistryServer`; `statusStep` needs a `HarnessTestContext` with an image.
- Status: answered

Answer: The target, the registry, the store, the version records and the images come from `src/testing/harness-e2e.ts` (question 17 of this preparation).

## Q-399 The failure messages of addException are not given

- Task: M3-S6-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T09 step 5
- Quote: "A version that does not match `EXACT_VERSION` gives `not_exact`, and a version that the store does not have gives `absent`."
- Problem: `addException` returns an `Outcome` failure with a message for `not_exact` and for `absent`, but the card gives no message text for either. The `person_only` message comes from `onlyPerson`, and the handler also needs the message it returns for the mapped error codes.
- Options: (a) `failure("not_exact", "The version "<version>" is not an exact version.")` and `failure("absent", "The store has no version <version> of <harness>.")`, and the handler passes each failure message to its error code (b) another pair of texts
- Proposal: a, because each text names the refused value, and the handler can keep the message of `addException` with the mapped error code.
- Evidence: `addException` signature in Gives returns `Outcome<true, "person_only" | "absent" | "not_exact">`; `onlyPerson` in `src/controller/caller.ts` gives `failure("person_only", "Only a person can harness.except.")`.
- Status: answered

Answer: a.

## Q-400 The what text and schema details of harness.except are not given

- Task: M3-S6-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T09 step 6
- Quote: "In `src/shared/api/harnesses.ts`, define `harness.except` with `defineMethod` and the class `record`."
- Problem: `MethodDefinition` also needs `what` (and a parameter schema), and the card gives neither the exact `what` text nor the schema for the `{ id, version }` parameters. It also does not give the message text the handler returns with the mapped error codes.
- Options: (a) `what` is `"The harness version does not accept an exception."`, params is a strict object with `id` as text and `version` as text, result is `null`, and the handler gives the message of `addException` with the mapped code (b) another `what` text and schema
- Proposal: a, because `MethodDefinition` requires `what`, the method table gives `id: Text` and `version: Text`, and keeping the message of `addException` preserves the reason for a person.
- Evidence: `MethodDefinition` in `src/shared/api/method.ts` has `name`, `class`, `params`, `result` and `what`; `docs/specs/interfaces/server-interface.md` table 25 gives only `id: Text` and `version: Text` with result `null`.
- Status: answered

Answer: a.

## Q-401 T09's Uses line is full and lacks the host list and test helpers

- Task: M3-S6-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T09 line Uses, step 4 and tests
- Quote: "`controller.versionSchedule` with `run` = `testVersion` with `HARNESS_STEPS`, `ensureVersionImages` and the hosts of the controller."
- Problem: `Controller.hosts` has no list method, so step 4 needs the host records (for example `hostKind` with `store.list`) to make `TestHost[]` and `engineOf`; and `version-wait.test.ts` needs `openStore`, `ALL_RECORD_KINDS`, `TestClock` and version records. None of these is in Uses, which already has 12 entries, the card limit.
- Options: (a) add `hostKind` and the test helpers to Uses and allow more than 12 entries for this card (b) put the controller wiring in a helper of `start-controller.ts` and make the test use an exported test helper named in Uses (c) another place gives the host list and store
- Proposal: b, because the card limit is enforced and a named helper keeps the card small while the tests get one way to make a store and version records.
- Evidence: `HostService` in `src/controller/hosts/host-service.ts` has no list method; `HostRecords.list()` is not on `Controller`; T09 Uses has 12 entries; the test table names `TestClock`.
- Status: answered

Answer: The wiring stays in `start-controller.ts`: `hosts` reads `store.list(hostKind)` with the state of `controller.hosts`, and `engineOf` uses the engine of the lifecycle. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission. The store with the versions comes from `src/testing/version-bench.ts` (question 51 of this preparation).

## Q-402 The failure message of not_approved is not given

- Task: M3-S6-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T10 step 3
- Quote: "A version in a different state gives `not_approved`."
- Problem: `approveForStart` returns a failure with a message for `not_approved`, but the card gives no message text and does not say what happens when the version record is absent. No requirement or source file decides the text.
- Options: (a) `failure("not_approved", "The harness version <version> is not approved.")` for a different state and the same reason with `The harness has no version <version>.` when the record is absent (b) one text for both cases, `failure("not_approved", "The harness version <version> is not approved.")`
- Proposal: a, because a missing record and a waiting or failed record are different facts, and both messages name the version.
- Evidence: `ApprovalDeps` and `approveForStart` signature in Gives; T10 step 4 says a failure refuses the start with the same message, so a person sees this text.
- Status: answered

Answer: a.

## Q-403 The results of run other than a passed or failed test in approveForStart are not given

- Task: M3-S6-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T10 step 3
- Quote: "With a different hash, call `run` first and give `success` only after a pass (HRN-20). A failed run gives `failure("test_failed", "The harness test <test> failed: <cause>")`."
- Problem: `run` is `testVersion`, whose failure reasons include `no_host` and `absent`, and whose `unknown` results can occur. The card does not say how `approveForStart` maps those results, nor where `<test>` and `<cause>` come from when `run` fails without a last failed result.
- Options: (a) a `failure` of `run` with reason `test_failed` gives `failure("test_failed", "The harness test <test> failed: <cause>")` from the last `fail` result of the record; `no_host` gives `failure("test_failed", "The harness tests did not run: <message>")`; `absent` gives `not_approved`; an `unknown` stays `unknown` (b) every failure of `run` gives `test_failed` with the message of `run`
- Proposal: a, because it keeps the exact failed test and cause from the record, reports no host as a test failure for the start, and keeps unknown unknown.
- Evidence: `testVersion` in M3-S6-T06 returns `Outcome<HarnessTestResult[], "no_host" | "test_failed" | "absent">`; T10 step 4 says a failure refuses the start with the same message and an unknown stays unknown.
- Status: answered

Answer: a.

## Q-404 The T10 test needs store and version helpers that Uses does not name

- Task: M3-S6-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T10 line Uses and tests
- Quote: "1.0.0 is approved." / "After a failed `skills` step for 1.1.0, `readFailedVersions` gives one entry..."
- Problem: `approval.test.ts` needs `openStore`, `ALL_RECORD_KINDS`, `TestClock`, `recordFoundVersion` and `makeCurrent` to make its version records, but none is in Uses, which has 11 entries and a limit of 12. It also needs a `HarnessSet` to make a `VersionSchedule`.
- Options: (a) add these names to Uses and allow more than 12 entries for this card (b) use a named test helper that makes a store with version records (c) another card gives the test helper
- Proposal: b, because the test card limit is enforced and the same store/version setup recurs in the tests of T09, T10 and T11.
- Evidence: `M3-S6-T10` Uses has 11 entries; `approval.test.ts` is created by this card; version records are only made by `recordFoundVersion` and `makeCurrent`.
- Status: answered

Answer: The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission. The store with the versions comes from `src/testing/version-bench.ts` (question 51 of this preparation).

## Q-405 The lastGoodImage and the non-success results for the last good version are not specified

- Task: M3-S6-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T11 steps 1, 2, 3 and 4
- Quote: "`success` adds the version to `versions` of the record of this host and harness, sets `lastGoodVersion` and `lastGoodImage`, and removes `failureCause`." / "If `images` gives `failure`, store its message as `failureCause`. With a `lastGoodVersion`, call `images` for it and return it with `note`"
- Problem: The card does not say which of the three names of `VersionImages` (`workspace`, `helper` or `harness`) is stored in `lastGoodImage`, nor what `selectVersion` gives when the `images` call for `lastGoodVersion` returns `unknown`, nor which failure message is used when both the current and the last good image fail.
- Options: (a) `lastGoodImage` is `images.workspace`; a `failure` of the current call updates the record with `failureCause` and `lastGoodVersion` stays as it was; an `unknown` of the last good call gives `unknown` and keeps the record; when both fail, the message and external text are those of the current call (the cause already stored); (b) another member for `lastGoodImage` and another mapping
- Proposal: a, because the workspace image is the last image that started a workspace (the term `last good image` of Data model and IMG-36 of Images), and keeping the first failure cause gives the note one stable cause.
- Evidence: `VersionImages` in M3-S6-T05b is `{ workspace: string; helper: string; harness: string }`; `HarnessOnHostRecord` in `src/shared/records/hosts.ts` has `lastGoodImage?: string`; T11 step 4 says an unknown of `images` is not a failed installation.
- Status: answered

Answer: a.

## Q-406 T11b's Uses line is full and lacks version reads and test helpers

- Task: M3-S6-T11b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T11b line Uses, steps 4 and 5 and tests
- Quote: "The value is `lifecycle.harnessVersion`..." / "Replace the value of `statusTested`: it is `true` if the last result of the test `status` in the record of the version is `ok`..."
- Problem: Step 5 needs `readVersion` (or `readCurrentVersion`) to read the version record and its last `status` result, but neither is in Uses. The new e2e test also needs a store, version records, `makeCurrent` and a test controller, and Uses already has 12 entries, the card limit.
- Options: (a) add `readVersion` and `readCurrentVersion` and allow the needed test helpers to exceed 12 entries (b) move the status-tested rule into a helper named in Uses and use the shared test helper proposed in question 17 (c) another helper gives both
- Proposal: b, because the rule is part of the start-agent path and the same test helper covers the e2e test while keeping the card limit.
- Evidence: `M3-S6-T11b` Uses has 12 entries; `HarnessVersionRecord.tests` holds the results; its common mistakes note that tests set a version current with `makeCurrent`.
- Status: answered

Answer: The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission. The target, the registry, the store, the version records and the images come from `src/testing/harness-e2e.ts` (question 17 of this preparation). The rule of step 5 stays in `start-agent.ts`, as the card says, with `readVersion`.

## Q-407 T11b changes LifecycleParts but Gives does not include it

- Task: M3-S6-T11b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T11b step 3 and Gives
- Quote: "In `open-lifecycle.ts`, add the optional part `selectForStart` to `LifecycleParts`; with it, the start steps get `selectedImages` around `productImages`."
- Problem: The line Gives does not list the changed `LifecycleParts`. Later cards that use `LifecycleParts` from M2-S11-T01 will not see `selectForStart`, and step 3 changes a declaration shared by other cards.
- Options: (a) the person adds `LifecycleParts` with the optional `selectForStart` to the Gives of this card (b) another card owns that change
- Proposal: a, because the change is in this card's Files and the type is shared with later sprints; without it later cards cannot pass the new part through `openLifecycle`.
- Evidence: `LifecycleParts` from M2-S11-T01 has no `selectForStart`; `src/controller/lifecycle/open-lifecycle.ts` is changed by this card.
- Status: answered

Answer: a.

## Q-408 The T11c e2e test needs helpers that Uses does not name

- Task: M3-S6-T11c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T11c line Uses and tests
- Quote: "Start and remove a workspace with each of 1.0.0, 1.1.0 and 1.2.0. After `pruneImages(engine, keepRulesOf(controller, "local"))`, the engine has harness images..."
- Problem: The changed test `tests/e2e/harness-selection.test.ts` needs the e2e target, lifecycle, registry and version-record setup to start workspaces with three versions and obtain the controller; Uses names no `forEachTarget`, `openE2eLifecycle`, `startRegistryServer`, `openStore`, `ALL_RECORD_KINDS`, `recordFoundVersion` or `makeCurrent`.
- Options: (a) the shared helper proposed in question 17/33 provides the target, controller, registry and version setup and is named in Uses (b) add each helper name to Uses
- Proposal: a, because the same e2e harness-selection test file is shared with M3-S6-T11b and already needs this setup, and one helper keeps the Uses line small.
- Evidence: `M3-S6-T11c` Uses has 8 entries after adding `workspaceKind` and `Controller.harnesses`; the test file is created and changed by M3-S6-T11b and M3-S6-T11c.
- Status: answered

Answer: The target, the registry, the store, the version records and the images come from `src/testing/harness-e2e.ts` (question 17 of this preparation).

## Q-409 T12's Uses line is full and lacks store, clock and harness-set helpers

- Task: M3-S6-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T12 line Uses and tests
- Quote: "With `npm` `manamurl-scripted-harness@1.0.0` and the approved versions 1.0.0 and 1.1.0 (current), `selectVersion` gives 1.0.0."
- Problem: `pin.test.ts` needs `openStore`, `ALL_RECORD_KINDS`, `TestClock`, `changeVersion` or `makeCurrent`, `loadHarnesses` and probably registry publishing to create the store, the versions and the harness set. None is in Uses, which already has 12 entries, the card limit.
- Options: (a) add these names to Uses and allow more than 12 entries for this card (b) use named test helpers for the store/versions and harness set, and the shared e2e helper proposed in question 17 (c) another card gives the helpers
- Proposal: b, because the card limit is enforced, and the store/version setup recurs in T09, T10, T11 and T12.
- Evidence: `M3-S6-T12` Uses has 12 entries; `selectVersion` and `HarnessDiscovery` need a `Store` and a `HarnessSet`; the test table uses `TestClock` indirectly through the registry timeout.
- Status: answered

Answer: The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission. The store with the versions comes from `src/testing/version-bench.ts` (question 51 of this preparation).

## Q-410 askNow has no given result mapping for a failed or unknown readExactVersion

- Task: M3-S6-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T12 step 3
- Quote: "In `discovery.ts`, `askNow` also calls `readExactVersion` for the pin if the store does not have this version, and gives the result to `recordFoundVersion`."
- Problem: The card says what happens on a `success`, but not what `askNow` writes or returns when `readExactVersion` gives a `failure` or an `unknown`, nor whether it replaces the `lastFailure` of the newest-version question.
- Options: (a) use the same rule as M3-S6-T04b step 3: write `lastFailure` with the present time and the reason or unknown cause, keep `lastAnswerAt` and the known versions; the newest question continues independently (b) write nothing for the pin and ignore the result
- Proposal: a, because HRN-18 asks for the cause of a later failure and the pin is another question to the package registry.
- Evidence: `readExactVersion` returns `Outcome<PackageVersion, RegistryRefusal>`; M3-S6-T04b step 3 gives the failure rule for the registry answer of a harness.
- Status: answered

Answer: a, with one addition: a success for the pin does not remove a `lastFailure` that the question for the newest version wrote in the same call.

## Q-411 The result of an approved pin whose images fail is not given

- Task: M3-S6-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T12 step 4
- Quote: "A pin takes the place of the current version." / "Use no earlier version of the host for a pin."
- Problem: The card says a failed pin gives `pin_failed`, a waiting or absent pin gives `unknown`, and an approved pin is selected, but it does not say what `selectVersion` gives when `images` fails or is unknown for an approved pin. It forbids the last-good fallback but leaves the failure reason open.
- Options: (a) a failed `images` for an approved pin gives `failure("installation_failed", <message of images>)` with its `externalText`, and an `unknown` stays `unknown`, as for the current version without a last good image (b) every failure of an approved pin gives `pin_failed` with a message
- Proposal: a, because the host could not install the exact pinned version, which is an installation failure, and an unknown is not a failed installation (HRN-27).
- Evidence: `selectVersion` in M3-S6-T11 steps 2-4 maps an `images` failure without a last good version to `installation_failed` and keeps an `unknown`; M3-S6-T12 step 4 says not to use an earlier version for a pin.
- Status: answered

Answer: a.

## Q-412 The refusal of a built-in harness with incomplete fixtures has no element or message

- Task: M3-S6-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T13 step 5 and the test `HRN-19: the definition starts no agent before its fixtures are complete`
- Quote: "in `definitions.ts`, `HarnessSet.get("claude")` gives `harness-not-complete` for a built-in definition with `status` and `incomplete` fixtures"
- Problem: The card gives the failure reason but not the message or the element that `get` reports for this built-in case. M3-S3-T01's `get` message is `The harness <id> has no element <element>.`, which does not describe incomplete fixtures, and no requirement decides the new text.
- Options: (a) `failure("harness-not-complete", "The harness <id> has incomplete status fixtures.")` (b) keep the existing form with the element `fixtures`, `The harness <id> has no element fixtures.`
- Proposal: a, because the cause is incomplete fixtures, not an absent element, and the test checks only the reason.
- Evidence: M3-S3-T01 step 6 gives `The harness <id> has no element <element>.` only for `refused`; M3-S6-T13 step 5 adds a built-in case with `status` and `fixtures: "incomplete"`.
- Status: answered

Answer: a. The card M3-S3-T01 gives `The harness <id> has no element <element>.` for the other cases, and that stays.

## Q-413 The real-harness script has no given way to record and approve the Claude version

- Task: M3-S6-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T13 steps 6 and 7
- Quote: "It starts a controller on a temporary `MANAMURL_HOME`, records the version of `claudeFacts`, makes its images with `ensureVersionImages` and `controller.versionImages`, and runs `HARNESS_STEPS` in the sequence of `HARNESS_TESTS` on `podman@local`, up to the name of `--until`."
- Problem: `ensureVersionImages` reads a version record with an integrity value, but the script has no name or step to query the registry for the integrity value, to call `recordFoundVersion` or to set the state `approved`/`current`. It also has no name for getting the local `HostEngine` from the controller to make the `HarnessTestContext`. Uses names none of `recordFoundVersion`, `readExactVersion`, `ensureVersionImages` dependencies or a host engine access helper.
- Options: (a) the script calls `readExactVersion` for the registry and version of `claudeFacts`, `recordFoundVersion`, `changeVersion` to `approved` (or `makeCurrent`), and `controller.lifecycle.hostOf("local")` for the engine; add those names to Uses (b) the script uses `controller.discovery` and the schedule to record and approve the version, and a helper for the local host engine
- Proposal: b, because the product path already records and approves a version, and the script is a developer program that must follow the same path; a read-only script may call the schedule with an exception instead of writing an approved record itself.
- Evidence: `ensureVersionImages` in M3-S6-T05b reads `readVersion` and refuses `absent`; `HarnessTestContext` needs `engine` and `harness`; M3-S6-T13 Uses does not name `recordFoundVersion`, `readVersion`, `readExactVersion`, `changeVersion`, `makeCurrent` or `hostOf`.
- Status: answered

Answer: The script calls `readExactVersion` for the version of `claudeFacts`, then `recordFoundVersion`, then `ensureVersionImages`, which needs only the record and its integrity value. It writes no state `approved` and no exception by hand, and it does not use the discovery, which would take the newest version in the place of the one of the facts. The engine comes from `controller.lifecycle.hostOf("local")`. The harness is `claudeHarness` with `builtIn: true`, not `HarnessSet.get`, which refuses it until M3-S6-T14b. This setup is one exported function in `src/testing/real-harness.ts`, which T13 makes and T14b uses.

## Q-414 The T13 test needs loadHarnesses and harnessDefinitionSchema that Uses does not name

- Task: M3-S6-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T13 line Uses and tests
- Quote: "`loadHarnesses` with `claudeHarness` and `fixtures: "incomplete"`: `get("claude")` gives `failure` `harness-not-complete`." / "`harnessDefinitionSchema` accepts `claudeHarness.definition`."
- Problem: The tests call `loadHarnesses` and `harnessDefinitionSchema`, but neither is in Uses, and Uses already has 11 entries with a limit of 12.
- Options: (a) add both names to Uses and allow 13 entries for this card (b) remove an unused Uses entry such as `buildStartCommand` if step 2 is only a statement, or move a check into the script
- Proposal: a, because both tests directly call these names; `buildStartCommand` is only referred to in step 2 and can be checked if step 2 needs it, so the person should decide which entry to drop or allow the higher count.
- Evidence: `M3-S6-T13` Uses has 11 entries; `loadHarnesses` is from M3-S3-T01 and `harnessDefinitionSchema` from M0-S3-T13.
- Status: answered

Answer: a. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-415 The not-readable causes for malformed JSON and missing fields are not exact

- Task: M3-S6-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T14 step 2
- Quote: "A text that is not JSON, an unknown event name and a missing field give the signal `not-readable` with the cause `<event name>: <field or "not known">`."
- Problem: The card gives no event name when the body is not JSON, does not list the required fields of each of the 11 events, and does not say whether a missing `hook_event_name` uses `not known` for the event name. The exact cause text for these cases is therefore open.
- Options: (a) a non-JSON body gives `not known: not known`; a missing `hook_event_name` gives `not known: hook_event_name`; each event requires the fields its mapping uses (`SessionStart`, `UserPromptSubmit`, `Interrupt`, `SubagentStart`, `SubagentStop` require no field, `Stop` has optional `background_tasks`, `StopFailure` requires `error`, prompt events require `tool_name` and `tool_input`; `tool_use_id` stays optional) with the cause `<event>: <field>` (b) another exact cause rule
- Proposal: a, because it gives one deterministic cause for each unreadable body and lists the required fields from the mapping in steps 3 to 5.
- Evidence: `docs/build/m3-agent/sprint-06.md` T14 step 4 and step 5 use `tool_name`, `tool_input`, `tool_use_id`, `error` and `last_assistant_message`; the test checks only the unknown event `StopNow: not known`.
- Status: answered

Answer: a, with clearer texts. A body that is not JSON gives `event: not JSON`, and an absent `hook_event_name` gives `event: hook_event_name`. The name of an event comes from the workspace: it goes through `stripControlCharacters` and a cut at 64 characters.

## Q-416 playFixture drops background from its result in T14 but compareFixture expects it

- Task: M3-S6-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T14 Gives `playFixture` against M3-S4-T10 Gives `playFixture` and `compareFixture`
- Quote: "`playFixture` in `src/testing/status-fixtures/player.ts`: `playFixture(fixture: StatusFixture, adapter: "generic" | "claude"): Promise<{ at: number; state: string; source: string }[]>`"
- Problem: M3-S4-T10 gives `playFixture` with `background: number` in each result, and `compareFixture` compares an expected `background` against the played entries (T14b uses `playFixture` with `compareFixture` for the claude fixtures). Removing `background` from the return type would drop that comparison and can fail the existing scripted fixture test for `turn-end-background`.
- Options: (a) keep `background: number` in the T14 `playFixture` return type, as in M3-S4-T10 (b) keep the shorter type and change `compareFixture` to omit background
- Proposal: a, because M3-S4-T10's compareFixture and its scripted fixture tests already depend on background, and the claude Adapter also gives background from `Stop`.
- Evidence: `ExpectedState` in M3-S4-T10 has `background?: number`; T14 test `HRN-53: the events of a turn give the states` checks `turn-end` with `background` 2; M3-S6-T14b test calls `compareFixture(fixture, await playFixture(fixture, "claude"))`.
- Status: answered

Answer: a.

## Q-417 record-status-fixtures has no given way to make the Claude test container and context

- Task: M3-S6-T14b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T14b step 1 and step 2
- Quote: "It calls `requirePublicAccess("registry.npmjs.org", process.env)`, starts `startTestContainer` with the version of `claudeFacts`, and does each condition of `STATUS_CONDITIONS` with its `make` for `claude`."
- Problem: `startTestContainer` needs a `HarnessTestContext` with a `HostEngine`, a known harness, an image and a controller id; the card gives no way for `scripts/dev/record-status-fixtures.ts` to obtain or build these, and Uses does not name `startController`, `Controller`, `ensureVersionImages`, `hostOf`, `recordFoundVersion` or `makeCurrent` (and already has 12 entries).
- Options: (a) the script starts a controller on a temporary home with `claudeHarness`, records/approves the Claude version from `claudeFacts` and the registry, gets the local host engine with `controller.lifecycle.hostOf("local")`, and makes the image with `ensureVersionImages`; add those names to Uses and allow more than 12 entries (b) a named helper in `src/testing/` makes the test context for Claude and is used by the script
- Proposal: b, because the real-harness script of T13 needs the same setup and the card limit is already full; one helper can follow the product path.
- Evidence: `M3-S6-T14b` Uses has 12 entries; `startTestContainer` takes `HarnessTestContext`; `ensureVersionImages` reads a version record with `lock` and integrity.
- Status: answered

Answer: b. The helper is `src/testing/real-harness.ts` of M3-S6-T13 (question 40 of this preparation).

## Q-418 There is no given way to put the hook recording manamurl first in PATH

- Task: M3-S6-T14b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T14b step 2
- Quote: "In the container, a program `manamurl` first in `PATH` writes each hook input with its time to a file, as for the scripted harness."
- Problem: The test container is created with `--read-only` and only `/home/agent`, `/workspace`, `/run`, `/tmp` tmpfs, and `startTestContainer` takes no environment or PATH option; the workspace image's `manamurl` is at `/usr/local/bin/manamurl`. The card does not say how a wrapper first in PATH is installed or how PATH is passed to the Claude hooks.
- Options: (a) write the wrapper below `/home/agent/.manamurl-bin/manamurl`, set `PATH` in the harness definition `test.env` or in the condition `make` before `openHarness`, and restore it after; the wrapper writes the input and times and calls `/usr/local/bin/manamurl` (b) mount or write the wrapper to `/usr/local/bin/manamurl` in the image for this test only (c) add an environment option to `startTestContainer`
- Proposal: a, because the home and workspace are writable, the harness `test` element already gives environment variables to the start command (T07), and the product image stays unchanged.
- Evidence: `startTestContainer` in M3-S6-T07 step 3 has an empty `env`, `--read-only` and tmpfs only; `startTestContainer` options are `{ image?, home? }`.
- Status: answered

Answer: a. The change of `PATH` is only in the script, in a copy of the definition, and never in `claudeHarness`. The wrapper gives the input on to `/usr/local/bin/manamurl` without a change.

## Q-419 T15's Uses line is full and lacks controller members and test helpers

- Task: M3-S6-T15
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15 line Uses, steps 2 and 4 and tests
- Quote: "`harnessViews`: one entry for each harness of the set." / "It calls `repeatFailed` for the harness, or for each one, starts `askNow` and answers `null` at once."
- Problem: `harnessViews` reads `controller.harnesses` (not in the Controller signature of M3-S1-T02) and the handler uses `controller.versionSchedule` (added by M3-S6-T09); `harness-view.test.ts` needs `openStore`, `ALL_RECORD_KINDS`, `TestClock`, `changeVersion`, `recordFoundVersion`, `makeCurrent` and a host name source. None is in Uses, which already has 12 entries.
- Options: (a) add `Controller.harnesses`, `Controller.versionSchedule` and the test helpers to Uses and allow more than 12 entries (b) move the view/handler construction into named helpers and use the shared store/version test helper proposed in question 31 (c) another card gives the helpers
- Proposal: b, because the card limit is enforced, the same store/version setup recurs in the tests of T09 to T12, and `Controller.harnesses` and `Controller.versionSchedule` are members of declarations changed by earlier cards.
- Evidence: `M3-S6-T15` Uses has 12 entries; M3-S3-T01 adds `Controller.harnesses`; M3-S6-T09 adds `Controller.versionSchedule`; `Controller` from M3-S1-T02 has neither.
- Status: answered

Answer: The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission. The store with the versions comes from `src/testing/version-bench.ts` (question 51 of this preparation).

## Q-420 The view has no rule for the harness name or for an OutsideText cause as text

- Task: M3-S6-T15
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15 step 2
- Quote: "`failed` comes from `readFailedVersions`, `hosts` from `readHostVersions` with the name of the host..."
- Problem: `HarnessDefinition.name` is optional, so the card does not say what `HarnessView.name` is when it is absent. `readFailedVersions` returns `cause: OutsideText`, while `VersionView.failed.cause` is a `string`, and the card does not say whether the text is the raw value or is cleaned; the hosts step also does not name the source of the host name.
- Options: (a) `name` is `definition.name ?? definition.id`; `failed.cause` is `stripControlCharacters(outsideText(cause.raw, cause.source))`; the host name comes from `controller.hosts.view(hostId)` when found, else `hostId` (b) `name` is `definition.name ?? ""`; `failed.cause` is `cause.raw`; the host name comes from a host record
- Proposal: a, because the identifier is always there for a name, cleaned text is what the schema sends to clients, and `HostService.view` already gives the name of a host.
- Evidence: `HarnessDefinition` in `src/shared/harness-definition.ts` has optional `name`; `readFailedVersions` in M3-S6-T10 has `cause: OutsideText`; `HostService.view(hostId)` in `src/controller/hosts/host-service.ts` returns a `HostView` with `name`.
- Status: answered

Answer: a.

## Q-421 The what text and error message of harness.update are not given

- Task: M3-S6-T15
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15 steps 1 and 4
- Quote: "define `harness.update` with `defineMethod`, the class `external` and the result `null`." / "An unknown identifier gives `object-not-known`."
- Problem: `MethodDefinition` needs a `what` text and the handler needs a message for the `object-not-known` failure; the card gives neither exact text, and no requirement or source file decides them.
- Options: (a) `what` is `"The controller did not look for new harness versions."` and the unknown identifier gives `failure("object-not-known", "There is no harness <id>.")` (b) `what` is `"The harness versions could not be asked for."` and the unknown identifier gives `failure("object-not-known", "There is no harness with the identifier <id>.")`
- Proposal: a, because it matches the wording of the `what` texts for other methods and the existing absent-object messages in the controller.
- Evidence: `MethodDefinition` in `src/shared/api/method.ts` requires `what`; `docs/specs/interfaces/server-interface.md` table 25 gives `id?: Text` and result `null` without texts.
- Status: answered

Answer: a.

## Q-422 T15b's Uses line is full and lacks the test server and demo helpers

- Task: M3-S6-T15b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15b line Uses, step 7 and tests
- Quote: "Create `scripts/dev/demo-m3-s6.ts` with `registry-server` and a server on a temporary `MANAMURL_HOME`." / "With 1.0.0 current, publish 1.1.0 and run `harness update` with `runCli`..."
- Problem: The new e2e test and demonstration need a registry server, a live controller/server on a temporary home, and version setup (`startRegistryServer`, `startController` or `startTestServer`, `serveController`, `openStore`, `recordFoundVersion`, `makeCurrent`, `ensureVersionImages`), none of which is in Uses, which already has 12 entries. They also need a way to get the published scripted package image.
- Options: (a) add all these names to Uses and allow more than 12 entries (b) use the shared test helper proposed in question 17 for the server, registry and versions, and name it in Uses (c) another card gives the demonstration server
- Proposal: b, because the CLI test needs the same product server and registry setup as the other e2e harness tests, and the card limit is already reached.
- Evidence: `M3-S6-T15b` Uses has 12 entries; `tests/e2e/cli-harness.test.ts` is created by this card; `scripts/dev/demo-m3-s6.ts` needs a controller server on a temporary `MANAMURL_HOME`.
- Status: answered

Answer: The target, the registry, the store, the version records and the images come from `src/testing/harness-e2e.ts` (question 17 of this preparation). The demonstration uses the same helper.

## Q-423 harness update has no given baseline for newer answer times and no result at the limit

- Task: M3-S6-T15b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T15b step 5
- Quote: "`manamurl harness update [name]` calls `harness.update`. Then it reads `state` each second, until `lastAnswerAt` or `lastFailure.at` of each asked harness is new, at most 15 seconds."
- Problem: The card does not say how the CLI knows a time is "new": it must read the state before calling `harness.update` to keep the old times, or compare with the time at which the command started. It also does not say what the command prints or exits with when the 15 seconds end without a new time.
- Options: (a) read `state` before `harness.update` and keep each asked harness's old `lastAnswerAt` and `lastFailure.at`; when the poll finds a new time or 15 seconds end, print `harnessText` and the sentence and exit 0 (b) use the time at the start of the command as baseline and exit 2 (not known) at the limit
- Proposal: a, because the old stored times are the only exact reference for a new answer, and the server method answers at once while the questions continue (the card says "the questions and the tests continue"), so the command ends normally at its short limit.
- Evidence: T15 step 4 says `harness.update` answers `null` at once and starts the questions; `lastAnswerAt` and `lastFailure.at` are fields of `harnessAnswerKind`.
- Status: answered

Answer: a for the old times. At the limit, the command prints the table, then `No answer yet for: <harnesses with a comma and a space>.` on standard error, and exits with 2, because 2 means that the result is not known. With a new time for each asked harness it exits with 0, also for a new `lastFailure`, which the table shows.

## Q-424 T04b's Uses line is full and lacks store and clock helpers for its test

- Task: M3-S6-T04b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T04b line Uses and tests
- Quote: "With `SCRIPTED_PACKAGE` and a copy with the identifier `second` and the package `second-package`, `start` gives two requests at the registry, one for each package name."
- Problem: `discovery.test.ts` needs `openStore` and `ALL_RECORD_KINDS` (or the record kinds) to make the store for `HarnessDiscovery` and to read `harnessAnswerKind` and the version records; neither is in Uses, which already has 12 entries, the card limit.
- Options: (a) add `openStore` and `ALL_RECORD_KINDS` to Uses and allow more than 12 entries for this card (b) use the shared store/version test helper proposed in question 31 (c) another helper gives the store
- Proposal: b, because the store and record-kind setup recurs in the tests of T04 to T12 and the card limit is already full.
- Evidence: `M3-S6-T04b` Uses has 12 entries; `HarnessDiscovery` takes a `Store`; the test table names `TestClock` for the 10-second and 24-hour times.
- Status: answered

Answer: b. The helper is `src/testing/version-bench.ts`. M3-S6-T04 makes it: a store on a temporary directory with `ALL_RECORD_KINDS`, a `TestClock`, an `IdSource`, a function that writes a version with a given state, and a function that opens the same store again. The cards T04b, T06, T09, T10, T11, T12 and T15 use it and can add to it. The file is the reference for its names.

## Q-425 The failure messages and result mappings of ensureVersionImages are not given

- Task: M3-S6-T05b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05b steps 5 and 6
- Quote: "Map a build `failure` of type `harness` to `failure("installation_failed", ...)`. Its message is the `what` and `cause` of `buildFailureText`, and `externalText` has the output lines. For the cause `hash_not_correct` the message ends with `Do not continue. Tell the owner of the server.` An `unknown` stays `unknown`."
- Problem: The card does not give the exact separator or ordering of `what`, `cause` and (for `hash_not_correct`) the next step in the message. It also does not map a `failure` or `unknown` of `resolvePackageLock` (`resolve_failed`, `integrity_changed`) or a build failure of type `base`, `helper` or `workspace` to the `VersionImageRefusal` reasons (`installation_failed`, `integrity_changed`, `absent`).
- Options: (a) a build failure of type `harness` gives `failure("installation_failed", "<what>: <cause>" + (report.cause == "hash_not_correct" ? " Do not continue. Tell the owner of the server." : ""), output.join("\n"))`; any other build failure also gives `installation_failed` with the same text form; `resolvePackageLock` `integrity_changed` gives `integrity_changed` with its message and `resolve_failed` gives `installation_failed` with its message and external text; an `unknown` stays `unknown` (b) another exact composition and mapping
- Proposal: a, because the test checks `Do not continue.` in the message, `buildFailureText` supplies those three parts, and the other build types have no separate refusal reason in `VersionImageRefusal`.
- Evidence: `buildFailureText` in `src/shared/build-failure.ts` returns `{ what, cause, nextStep, output }` where `nextStep` of `hash_not_correct` is `Do not continue. Tell the owner of the server.`; `VersionImageRefusal` has only `installation_failed`, `integrity_changed` and `absent`.
- Status: answered

Answer: a.

## Q-426 T05b's Uses line is full and lacks packageParts and test helpers

- Task: M3-S6-T05b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-06.md M3-S6-T05b line Uses and tests
- Quote: "In `version-image.ts`, export `ensureVersionImages` ... It gets the host with `hostOf` and the build values with `images(host)`..."
- Problem: To build `HarnessPackage.packageName` from `harness.npm` (which may contain `@version`) the card needs `packageParts`, which is not in Uses. The new e2e test also needs a store and version records (`openStore`, `ALL_RECORD_KINDS`, `recordFoundVersion`, `TestClock` or a helper) to seed version 1.0.0 before `ensureVersionImages`; Uses already has 12 entries, the card limit.
- Options: (a) add `packageParts` and the test helpers to Uses and allow more than 12 entries (b) use the shared e2e helper proposed in question 17 and a named version-record helper, and add `packageParts` (c) another card gives the package name and helpers
- Proposal: b, because `packageParts` is needed in product code and the e2e setup recurs in the tests of T07 to T15b; a shared helper keeps the card limit.
- Evidence: `M3-S6-T05b` Uses has 12 entries; `KnownHarness.npm` can be `@scope/name@1.2.3` from table 10; `ensureVersionImages` reads a version record with `readVersion`.
- Status: answered

Answer: The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission. The target, the registry, the store, the version records and the images come from `src/testing/harness-e2e.ts` (question 17 of this preparation).

## Q-427 The result of say is not given when linkToWorkspace gives a failure

- Task: M3-S5-T01b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T01b step 3
- Quote: "Else make a delivery identifier with 32 hexadecimal digits, and send one `agent.tell` with `request` of the link of `linkToWorkspace` ..."
- Problem: `linkToWorkspace` returns `Outcome<WorkspaceLink, "workspace-no-answer">`, and M3-S1-T08b step 2 gives its failure as `failure("workspace-no-answer", "The workspace has no link.")`. The card gives no result for `say` when that call fails, although `say` returns `Outcome<Delivery, ErrorCode>`.
- Options: (a) return the same `failure("workspace-no-answer", "The workspace has no link.")`; (b) return `success({ status: "failed", cause: "The workspace has no link." })`; (c) return `success({ status: "maybe" })`
- Proposal: a, because `workspace-no-answer` is an `ErrorCode` of table 28 and conventions.md section 5.1 propagates a failure of a remote call.
- Evidence: M3-S1-T08b step 2 gives `failure("workspace-no-answer", "The workspace has no link.")`; M3-S5-T01b gives `say(...): Promise<Outcome<Delivery, ErrorCode>>`.
- Status: answered

Answer: a.

## Q-428 The cause text of say for a refused reason other-terminal is not given

- Task: M3-S5-T01b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T01b step 4
- Quote: "`refused` gives `{ status: "failed", cause }`, with the cause `The agent is not idle.` for `not-idle`, and `The agent terminal closed.` for `terminal-closed`."
- Problem: M3-S5-T01 step 3 answers `refused` with reason `other-terminal` when the supervisor's terminal differs from the request. T01b gives the cause text for two reasons but not for `other-terminal`; T04b later changes that answer to an error, but T01b must answer before T04b exists.
- Options: (a) cause `The input authorization is for a different terminal.` (the message of M3-S5-T04 step 2); (b) cause `The input authorization is for a terminal that is not the present agent terminal.` (the refusal text of M3-S5-T04b step 2); (c) cause `other-terminal`
- Proposal: a, because T04 step 2 already gives this message for the `other-terminal` refusal at the same time as the reasons T01b maps; T04b later replaces the result with `refusalError`.
- Evidence: M3-S5-T01 step 3 names `other-terminal`; M3-S5-T04 step 2 gives the message for it; M3-S5-T01b step 4 lists only `not-idle` and `terminal-closed`.
- Status: answered

Answer: a.

## Q-429 DeliveryRecord.prune is void but must save the pruned file

- Task: M3-S5-T03
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T03 Gives row `DeliveryRecord` and step 5, and test `DLV-8: the record keeps asked and new identifiers`
- Quote: "`class DeliveryRecord { constructor(path: string, clock: Clock); lost: boolean; load(): Promise<Outcome<true, \"not-readable\">>; get(id: string): Found<DeliveryEntry>; attempt(id: string): Saved; submitted(id: string): Saved; restore(id: string): void; prune(keep: ReadonlySet<string>): void }`"
- Problem: Step 5 says `prune` keeps the identifiers in the file, and the test reads the file after 600 calls of `submitted` and `prune` and expects 501 entries. Every save is an atomic write with mode 0600, fsync and rename that M3-S5-T02 gives the type `Saved` (`Promise<Outcome<true, "not-saved">>`), but `prune` is declared `void`, so the caller cannot await its save or learn that it failed.
- Options: (a) change the Gives signature of `prune` to `prune(keep: ReadonlySet<string>): Saved`, and update the Uses rows of M3-S5-T05 and M3-S5-T06 to that signature; (b) keep `void` and make `prune` write the file synchronously, with no result to report a failure
- Proposal: a, because M3-S5-T02 step 2 makes every save report `not-saved` and be complete before the next step, and the test cannot wait for a void promise.
- Evidence: M3-S5-T02 Gives `Saved = Promise<Outcome<true, "not-saved">>` and step 2; M3-S5-T03 Gives `prune(...): void`; M3-S5-T03 test `DLV-8` reads the file after `prune`.
- Status: answered

Answer: a.

## Q-430 Deliveries.tell has no rule for a terminal that disappeared before the second check

- Task: M3-S5-T04
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T04 step 5
- Quote: "Call `checkInput` with new values of `deps.state()` and `deps.terminalId()` again after `attempt` and immediately before the write of `Enter` (DLV-19)."
- Problem: `deps.terminalId()` returns `string | undefined` and step 4 now answers `not-idle` when it is `undefined` before the paste. The card does not say what the second check does when the terminal disappears between the paste and `Enter`: `checkInput` needs a `string` terminal identifier, and the card gives neither that result nor the reason for the answer.
- Options: (a) treat `undefined` like a failure `not-idle`: do not write `Enter`, call `restore`, and answer `{ status: "refused", written: "part", reason: "not-idle" }`; (b) use the reason `terminal-closed` as for a refused `Enter` in M3-S5-T01 step 5; (c) still write `Enter` because the paste was accepted
- Proposal: a, because step 4 already gives the reason `not-idle` for an absent terminal, and writing `Enter` without a terminal cannot reach the agent.
- Evidence: M3-S5-T01 Gives `DeliveryDeps.terminalId(): string | undefined`; M3-S5-T04 step 4 gives `not-idle` without a terminal; M3-S5-T04 step 5 gives only the result at a `failure` of `checkInput`.
- Status: answered

Answer: a.

## Q-431 The Done-when row says send reads state only with --force, but it reads state to select the workspace without it

- Task: M3-S5-T04c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T04c Done when row 2, step 5, and M3-S5-T01c step 1
- Quote: "- [ ] The command reads `state` only with `--force`." and "Without `--force`, call `agent.say` without `force`, as before."
- Problem: Both `send` and `say` must read the state to get `objects.workspace` for `selectWorkspace` (T01c step 1 and T04c step 1). Thus `send` without `--force` also reads `state`, and the Done-when row cannot be true.
- Options: (a) reword the Done-when row to "The command reads the agent terminal from `state` only with `--force`."; (b) remove the state read for workspace selection without `--force`
- Proposal: a, because the workspace identifier must come from the state (M3-S1-T10 gives no other list of workspaces), and the extra read that T04c adds is only the terminal entry for `--force`.
- Evidence: M3-S5-T01c step 1 uses `selectWorkspace` on `objects.workspace`; M3-S5-T04c step 5 says the call without `--force` is "as before".
- Status: answered

Answer: a. The Done-when line means the terminal entry for `--force`.

## Q-432 The cause text of FieldContent with kind not-known is not given

- Task: M3-S5-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T05 Gives row `FieldContent`, steps 3 and 4
- Quote: "`type FieldContent = { kind: \"text\"; text: string } | { kind: \"not-known\"; cause: string }`"
- Problem: The card says `lost`, a text `[Pasted <n> characters]`, and each harness that is not `generic` give `not-known`, but it gives no `cause` text for any of these three cases. `FieldContent` requires a `cause` string and no specification or source decides it.
- Options: (a) one cause for all three, for example `The previous text is not known.`; (b) one cause for each case: `The input field is not known.` for `lost`, `The input field is too long to read.` for the paste placeholder, and `The harness has no input field reader.` for another adapter; (c) cause is the empty text
- Proposal: b, because the three cases have different facts behind them, and the cause is the only data that tells them apart when diagnosis is needed.
- Evidence: M3-S5-T05 Gives requires `cause: string`; steps 3 and 4 name the cases without a text; docs/specs/agents/delivery.md DLV-22 names only the result "not known".
- Status: answered

Answer: a.

## Q-433 The typed prompt of a resumed or lost conversation has no delivery identifier rule

- Task: M3-S5-T06c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: unclear requirement
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T06c step 1, and `src/controller/lifecycle/agent-start.ts` `runResumeAgentStep`
- Quote: "`runAgentStep` gives it for `promptRoute: \"terminal\"` and the command `first`, with the prompt after `withSetupNotice`. The `deliveryId` is the first 32 hexadecimal digits of the SHA-256 of `task-<workspace identifier>`. A repeat thus has the same identifier."
- Problem: `runResumeAgentStep` calls `openAgentTerminal(context, commands, commands.first(text))` in two places: once with the task prompt for `resume_then_first` and once with `LOST_CONVERSATION_TEXT` for `resume_then_lost_text`. The card gives only the task-prompt identifier derived from `task-<workspace identifier>`; if the lost-conversation text uses that identifier after the task prompt was recorded as submitted, the supervisor answers `submitted` without typing the new text.
- Options: (a) give the task prompt the identifier of `task-<workspace identifier>` and give `LOST_CONVERSATION_TEXT` the first 32 hexadecimal digits of the SHA-256 of `lost-<workspace identifier>`; (b) derive the identifier from the text as well as the workspace, for example the SHA-256 of `task-<workspace identifier>-<text>`; (c) do not send `typed` in `runResumeAgentStep`, so route `terminal` does not type the prompt after a resume
- Proposal: a, because a repeat of the same start keeps the same identifier (the task prompt and the lost-conversation text each repeat unchanged), and LFC-23 says the lost conversation text is a different text that must be typed once.
- Evidence: `src/controller/lifecycle/agent-start.ts` lines 378 and 441 call `commands.first`; M3-S5-T06c step 1 gives one identifier; docs/specs/workspaces/lifecycle.md LFC-22 and LFC-23 require the lost-conversation text instead of the task prompt.
- Status: answered

Answer: a for the task prompt. For `LOST_CONVERSATION_TEXT` the identifier is the first 32 hexadecimal digits of the SHA-256 of `lost-<operation identifier of the term.open>`. With only the workspace in it, the second lost conversation of a workspace would find its identifier as submitted, and the agent would get no text. A repeat of the same start has the same operation and thus the same identifier. T06c adds the test `LFC-23: a second lost conversation gets its text again` to `src/controller/lifecycle/agent-start.test.ts`; the expected number is one higher.

## Q-434 The effect of workspace.renew is not defined when the second others read for drafts is not success

- Task: M3-S5-T06c
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T06c step 4
- Quote: "`processesThatEnd` keeps its result; read `drafts` with `requestRead` of the same method."
- Problem: The card tells `calls.ts` to add draft items to the effect from a second `others` request, but it does not say what the effect of `workspace.renew` is when that `requestRead` gives `failure` or `unknown`. M3-S2-T10 step 6 makes the effect not known when processes are not known, and an omitted draft would let a restart delete it without showing it to the person.
- Options: (a) if the second `others` read is `failure` or `unknown`, the effect is not known, as when processes are not known; (b) add no draft items and keep the effect from the processes
- Proposal: a, because the person must see every draft that the restart deletes, and M3-S2-T10 step 6 already treats unknown process data as an unknown effect.
- Evidence: M3-S2-T10 step 6 "If the processes are not known, the effect is not known."; M3-S5-T06c step 4 gives no result for a failed draft read.
- Status: answered

Answer: a.

## Q-435 The new queue record types break tests and helpers of M0-S3 that the card does not list in Files

- Task: M3-S5-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T07 Gives rows `QueueEntryRecord` and `queueStatusKind`, step 1 and line Files
- Quote: "`type QueueEntryRecord = { ... deliveryStatus: \"waits\" | \"maybe\"; cause?: string }`" and "`const queueStatusKind: RecordKind<{ workspaceId: string; paused: boolean; revision: number; lastSubmitAt?: number; active?: { entryId?: string; group?: string; deliveryId: string } }>`"
- Problem: The source types of M0-S3-T06b accept any text in `deliveryStatus` and a queue status with only `workspaceId` and `paused`. Existing source files `src/controller/data-model/message-records.test.ts`, `remove.test.ts`, `remove-others.test.ts` and `revisions.test.ts` use values `delivered`, `queued`, `waiting`, `sent` and queue status objects without `revision`. Narrowing `deliveryStatus` to a union and making `revision` required fails their type check and schema use, and T07 Files does not name those files.
- Options: (a) add those test files to M3-S5-T07 Files so that their fixture values become `waits` or `maybe` and their queue status fixtures get `revision: 0`, without changing what the tests assert; (b) make `deliveryStatus` remain `string` in the record schema and accept a missing `revision` as 0; (c) let the failing tests be changed by a later card
- Proposal: a, because the card wants the narrower record type and the additions are only valid fixture data; the plan forbids weakening tests but not correcting fixture values to a new schema.
- Evidence: `src/controller/data-model/message-records.test.ts` line 84 `deliveryStatus: "delivered"` and line 86 queueStatus without `revision`; `remove.test.ts` line 100 `deliveryStatus: "waiting"` and lines 103-106 queueStatus without `revision`; `remove-others.test.ts` line 304 `deliveryStatus: "waiting"`; `revisions.test.ts` lines 111 and 121 `deliveryStatus: "queued"`.
- Status: answered

Answer: a. The rule of Q-44: only the values of the test records change, and no assertion.

## Q-436 The messages and the unknown-identifier results of MessageQueue changes are not given

- Task: M3-S5-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T07 steps 3, 5, 6 and 7
- Quote: "`parameter-not-valid`", "`revision-old`", "`state-not-permitted`" and "`object-not-known`" in `QueueRefusal`
- Problem: `Q<T>` is `Promise<Outcome<T, QueueRefusal>>` and `Outcome` failure needs a `message` for a person. Steps 4 gives the two `resource-limit` messages, but the card gives no message for an empty text, an old revision, a state-not-permitted change or an absent entry, and it does not say which methods give `object-not-known` for an unknown entry identifier or an out-of-range `to` for `move`.
- Options: (a) give each sentence in the card: `The message is empty.`, `The queue changed. Read it again.`, `The message is being delivered or changed.`, `The queue has no such entry.`, and for `move` with `to` below 1 or above the number of entries `parameter-not-valid` with `The position is not in the queue.`; (b) use the same messages as the CLI in M3-S5-T14b for position errors and rely on `revision-old` and `state-not-permitted` from the server-interface error table
- Proposal: a, because every `QueueRefusal` must carry one exact message before T07b maps it to an error code, and the CLI messages of T14b are about a person's position, not the queue internal bounds.
- Evidence: `Outcome.failure(reason, message)` requires a message (docs/build/conventions.md section 5.1); M3-S5-T07 step 4 gives messages only for `resource-limit`; T07b step 3 maps each `QueueRefusal` reason to an error code without a message.
- Status: answered

Answer: a.

## Q-437 The card does not say how or for which entries the cause of an isEligible wait is stored

- Task: M3-S5-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T08 steps 2, 5, 6, Done when row 1, and M3-S5-T11 test `DLV-46: a harness without a structured source gets no automatic message`
- Quote: "`refused` removes `active` and keeps the entry with the cause of its wait." and "- [ ] Each entry that waits has a cause in words in the state."
- Problem: `isEligible` returns a `cause` for pause, active, limited, not-idle, just-idle, no-new-turn and structured false, but the card never says that the scheduler writes this cause into queue entries or which entries get it. Step 6 only speaks of a refused `agent.tell`, whose `TellAnswer.reason` is a code such as `draft` or `task-prompt`, and gives no sentence for it. The Done-when row and the T11 test require both queued entries to show the DLV-46 sentence while the scheduler examines them.
- Options: (a) after each `examine`, store `result.cause` in every non-held entry of the workspace that is not `maybe` and not after a `maybe` entry, and for a refused `agent.tell` map `not-idle` to `The agent is not idle.`, `draft` to `A person is typing in the terminal.`, `task-prompt` to `The task prompt is being typed.`, and another reason to its `reason`; clear `cause` when the entry becomes active; (b) update only the head entry, and change the T11 test; (c) add a method to `MessageQueue` that stores one workspace cause instead of one per entry
- Proposal: a, because T11 expects every entry in `queue.list` to have the cause, and a person sees the cause of each entry in the queue table (M3-S5-T14b).
- Evidence: M3-S5-T08 step 2 gives causes; step 5 sends only the head entry; step 6 speaks only of a refused answer; M3-S5-T11 test says "Each entry of `queue.list` has the cause of DLV-46 for 5000 ms".
- Status: answered

Answer: a, with two additions. A new `cause` is written only if it is different from the stored one. It does not increase `revision`: `revision` is for the changes of a person or of the sequence, and else a person who edits the queue would get `revision-old` each time the state of the agent changes. The listeners get the change, so that the state shows it. An unknown reason gets the cause `The agent did not accept the message.`

## Q-438 The meaning of DeliveryFacts.idleSince and of an absent idleSince is not given

- Task: M3-S5-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T08 Gives row `DeliveryFacts`, steps 3 and 4
- Quote: "`idleSince?: number`" and "With `turnSinceSubmit`, or without a `lastSubmitAt`: less than `IDLE_WAIT_MS` after `idleSince` gives `The agent just became idle.` and `again` (DLV-32)."
- Problem: The card does not say how the scheduler computes `idleSince`, although `ReceivedStatus` has `ageMs` and `receivedAt` and no absolute start time (`AgentStatus` of M3-S3-T05 has no `since`). It also does not say what `isEligible` does when the state is `idle` and `idleSince` is absent.
- Options: (a) the scheduler sets `idleSince` to `status.receivedAt - status.ageMs` for a status whose state is `idle` and leaves it absent otherwise; in `isEligible`, when the 3-second rule applies and `idleSince` is absent, give `The agent just became idle.` with `again: now + IDLE_WAIT_MS`; (b) the scheduler sets `idleSince` to the time it first sees an `idle` status and an absent `idleSince` gives `ok`; (c) make `idleSince` required for every status delivery
- Proposal: a, because `ageMs` is the age of the status from its start, so `receivedAt - ageMs` is the time the agent became idle, and an absent time must not skip DLV-32.
- Evidence: M3-S3-T05 Gives `AgentStatus = { runId; state; source; ageMs; ... }` without an absolute start time; M3-S4-T07 Gives `ReceivedStatus = AgentStatus & { receivedAt: number }`; M3-S5-T08 step 3 uses `idleSince` without defining it.
- Status: answered

Answer: a.

## Q-439 The card does not name how say adds a maybe entry with the same deliveryId

- Task: M3-S5-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T09 step 6 and M3-S5-T07 Gives rows `MessageQueue` and `QueueChanges`
- Quote: "For a `maybe` of `say`, make a queue entry with the same `deliveryId` and the mark `maybe`, so that the person sees it. The `Delivery` has its `queueId`."
- Problem: `MessageQueue.add(workspaceId, text)` makes a new `deliveryId` by M3-S5-T07 step 3, and the only method that sets `maybe` named in the card is `markMaybe(id, cause)`, which needs an existing entry and does not change its `deliveryId`. No method is given to add an entry with a given `deliveryId` and the mark `maybe`.
- Options: (a) add a method to `MessageQueue`, for example `addMaybe(workspaceId: string, text: string, deliveryId: string, cause: string): Promise<Outcome<StoredEntry, QueueRefusal>>`, used by `say`; (b) add an optional `deliveryId` parameter to `add` and let T09 pass it; (c) add a `setDeliveryId` method
- Proposal: a, because the entry is created with the mark `maybe` and the original delivery identifier in one transaction, and `add` keeps its M3-S5-T07 signature.
- Evidence: M3-S5-T07 step 3 "a new `deliveryId` with 32 hexadecimal digits"; M3-S5-T09 step 5 gives only `markMaybe(id, cause)`; M3-S5-T09 step 6 requires the same delivery identifier and the mark `maybe`.
- Status: answered

Answer: a. The entry goes after all others. If the queue has its limit of 100 entries, no entry is made: the `Delivery` is `maybe` without `queueId`.

## Q-440 The scheduler cannot read the stored active delivery through the given MessageQueue signature

- Task: M3-S5-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T09 step 7 and M3-S5-T07 Gives row `MessageQueue`
- Quote: "After a start of the controller, the scheduler continues each stored `active` with `retry: true` and its stored `deliveryId`, before it examines an entry."
- Problem: M3-S5-T07 Gives `MessageQueue.status(workspaceId)` as `{ paused: boolean; revision: number }` and only `list` returns entries; neither exposes the stored `active` (`{ entryId?, group?, deliveryId }`) of `queueStatusKind`, and there is no method to list the workspaces that have an active delivery. M3-S5-T09 changes `queue.ts` but names no reader for `active`.
- Options: (a) add `active(workspaceId: string): Found<{ entryId?: string; group?: string; deliveryId: string }>` and `workspacesWithActive(): { workspaceId: string; entryId?: string; group?: string; deliveryId: string }[]` to `MessageQueue`; (b) let `status(workspaceId)` include `active?`; (c) read `queueStatusKind` directly in the scheduler through `controller.store`
- Proposal: a, because the queue owns its record kinds (M3-S5-T07 step 2) and the scheduler gets all workspaces that need continuation after a restart.
- Evidence: M3-S5-T07 Gives `queueStatusKind` contains `active?: { entryId?: string; group?: string; deliveryId: string }`; its `MessageQueue.status` return type has no `active`; M3-S5-T09 step 7 expects the scheduler to find every stored `active`.
- Status: answered

Answer: a.

## Q-441 The result of deliverWithRetry is not given for every sequence up to the third request

- Task: M3-S5-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T09 steps 2, 3 and 4
- Quote: "If an answer is `refused` with `record-not-saved`, send the same `deliveryId` with `retry: true` and `recordCheck: false`. If this one is `unknown`, the result is `maybe` (DLV-11). There are at most three requests."
- Problem: The card does not give the result when the second or third request is refused with `record-not-saved` again, or when a first `unknown` followed by `retry: true` gets `refused` with `record-not-saved` and the third request is `unknown` or refused again. It also does not say which request fields the third request keeps.
- Options: (a) a loop of at most three requests: `unknown` -> `retry: true, recordCheck: true` after `waitForLink`; `record-not-saved` -> `retry: true, recordCheck: false`; when the third request ends with `unknown` or `record-not-saved`, the result is `maybe`; (b) at most two requests on each path, and a second `record-not-saved` gives `failed` for `automatic: false` and `waits` for `automatic: true`
- Proposal: a, because DLV-10 and DLV-11 both protect against duplicate text, so a further unanswered write must end as `maybe`, and the "at most three requests" limit then covers the chain `unknown` -> `retry true` -> `record-not-saved` -> `retry false`.
- Evidence: M3-S5-T09 steps 2 and 3 name only the first follow-up of each kind and the limit of three requests without a result for the third refusal.
- Status: answered

Answer: a, with one rule in addition: the result is `maybe` only if one of the requests ended with `unknown` or `not-known`. If each request was refused with `written` `none`, nothing went to the agent, and step 4 applies: `waits` for `automatic: true`, else `failed`.

## Q-442 The card does not say when the stored active delivery ends after a maybe or a final answer

- Task: M3-S5-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T09 steps 5, 6 and 7, and M3-S5-T08 step 6
- Quote: "An answer that is lost keeps `active` for M3-S5-T09." and "After a start of the controller, the scheduler continues each stored `active` with `retry: true` and its stored `deliveryId`, before it examines an entry."
- Problem: M3-S5-T08 step 6 says an answer that is lost keeps `active` for T09, but T09 never says when the stored `active` is removed after the retries end. It speaks only of `markMaybe(id, cause)` and then step 7 expects a later controller start to continue the same `active`. If `active` remains after a `maybe`, DLV-27 blocks every later automatic delivery and T10 step 3 waits forever.
- Options: (a) keep `active` only while `deliverWithRetry` has an unanswered request; when it returns `maybe`, `waits`, `failed` or `sent`, remove `active` in the same transaction as the entry change; (b) keep `active` on `maybe` until a person uses Send now; (c) keep `active` on `maybe` until the entry is deleted
- Proposal: a, because after the final `maybe` result no request is active any more, and DLV-27 allows only one active automatic request at a time.
- Evidence: M3-S5-T08 step 6 "An answer that is lost keeps `active` for M3-S5-T09."; M3-S5-T09 steps 5 and 6 have no removal of `active`; M3-S5-T10 step 3 waits for the end of `active`.
- Status: answered

Answer: a.

## Q-443 The card does not define a failed Send now for reasons other than the prompt reasons

- Task: M3-S5-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T10 steps 4, 5 and Done when row 2
- Quote: "The reasons `prompt-open`, `state-unknown` and `other-terminal`: a call with `text` removes its entry and gives `refusalError`. A call with `id` keeps the entry with `sendNow` and gives `waits`." and "- [ ] No answer `failed` leaves an entry in the queue."
- Problem: `deliverWithRetry` for `automatic: false` gives `failed` for every refused reason not named in step 4 (`not-idle`, `draft`, `task-prompt`), for example `terminal-closed` (M3-S5-T01) or `record-not-saved` if the retry also fails. The card does not say what Send now does with the entry, its `sendNow` mark, the `Delivery.cause` text or the `Delivery` status for these reasons.
- Options: (a) for a `failed` result remove the entry for a call with `text` or `id`, and return `{ status: "failed", cause }` with the cause texts of M3-S5-T01b and M3-S5-T04b (`The agent terminal closed.` for `terminal-closed`, and the message of `checkInput` or `refusalError` otherwise); (b) keep the entry for a call with `id` and return `waits` with the cause, and remove only a text entry; (c) return `waits` for every refused reason and never `failed`
- Proposal: a, because Done when row 2 forbids a `failed` answer that leaves an entry, and the cause texts already exist in M3-S5-T01b and M3-S5-T04b for the reasons that can arrive.
- Evidence: M3-S5-T01b step 4 gives `The agent terminal closed.` for `terminal-closed`; M3-S5-T04b steps 2 and 4 give `refusalError` for prompt reasons; M3-S5-T10 step 5 names only the prompt reasons and Done when row 2 forbids `failed` with an entry.
- Status: answered

Answer: a for a call with `text`: the person still has it, and gets `failed` with the cause. For a call with `id`, b: the entry stays in the queue with `sendNow` and its cause, and the answer is `waits`. A message that a person stored must not go away because the agent terminal closed. This agrees with the Done-when line, because the answer is not `failed`. The cause texts are those of M3-S5-T01b and T04b.

## Q-444 The failure messages of authorize and Authorization.useFor are not given

- Task: M3-S5-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T11 steps 1 and 2, Gives rows `Authorization` and `authorize`
- Quote: "`force` from an actor other than `person` gives `not-permitted` (DLV-48)." and "A different `deliveryId` gives `used` (DLV-47)."
- Problem: `authorize` returns `Outcome<Authorization | undefined, "not-permitted">` and `useFor` returns `Outcome<string, "used">`; both are `failure` results of the shared `Outcome` type, which requires a message for a person. The card gives neither message, and no specification or source decides them.
- Options: (a) `failure("not-permitted", "Only a person can permit input to a terminal.")` for `authorize`, and `failure("used", "The input authorization was already used for another message.")` for `useFor`; (b) use `failure("not-permitted", "The input authorization does not come from a person.")` and `failure("used", "This authorization is for one message only.")`
- Proposal: a, because each sentence names the refused actor or the reason in the terms of DLV-47 and DLV-48.
- Evidence: docs/build/conventions.md section 5.1 `failure<R extends string>(reason: R, message: string, ...)`; M3-S5-T11 steps 1 and 2 name only the reasons.
- Status: answered

Answer: a.

## Q-445 The exact log entry for each authorization is not given

- Task: M3-S5-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T11 step 4 and Done when row 2
- Quote: "Write one log entry for each authorization, with the workspace and the terminal and without the text of the message." and "- [ ] The log has each authorization with the workspace and without the text."
- Problem: `Logger.log` needs a `level`, an `event` name and a `message` (M0-S4-T04), and the card gives none of them, nor whether the entry is written for a successful authorization, a refusal, or each use of an `Authorization`. It also does not say which call site writes it, because `authorize` has no logger or workspace, while the person call sites in `queue-calls.ts`, `sendAsPerson` and `say` have the controller and workspace.
- Options: (a) the callers write one entry at level `info` with event `delivery.authorization`, message `The person authorized input to terminal <terminal>.`, `workspace: <workspaceId>`, without text, once for each successful `authorize` with a force (and an entry with level `warn` only if a refusal is logged); (b) put the logger and workspace in `Authorize` context and log inside `authorize` for every success and refusal; (c) log one entry each time `useFor` is called with a delivery identifier
- Proposal: a, because the existing log entries use short event names and workspace fields (M0-S4-T04/T07), the authorization is granted by `authorize`, and a refusal has no terminal authorization to log. The call sites have the workspace and controller logger.
- Evidence: M3-S5-T11 step 4 names only the required fields; `authorize(actor, force)` has no `Logger` or workspace parameter; docs/build/conventions.md section 5.5 and `src/shared/log/log-entry.ts` require level, event and message.
- Status: answered

Answer: a.

## Q-446 The order of news messages with equal time and the value of a group identifier are not given

- Task: M3-S5-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T12 steps 3 and 4, and test `DLV-29: all waiting news go in one delivery`
- Quote: "Else it puts all messages without a group into a new group in one transaction, with one new `deliveryId` (DLV-29)." and "`text` is `[Manamurl]`, a line feed, and the messages by their time with one empty line between them."
- Problem: The card does not give the value of the new `group` field (`string`), and it orders messages only "by their time". `AgentMessageRecord` has only `at` and a random `id` from `newLongId`, so two messages added at the same `TestClock` time have no defined order; the test expects `a`, `b`, `c` in the order of the three `add` calls.
- Options: (a) `group` and `deliveryId` are both `newLongId(ids)` values (two new identifiers), and messages with equal `at` keep the order in which `Store.list(agentMessageKind)` returns them, with the store key `[receiverId, id]` deciding that order; (b) `group` is the new `deliveryId`, and a new field or the insertion order in the store decides the order of equal times; (c) the test advances the `TestClock` between `add` calls and production leaves equal-time order undefined
- Proposal: b, because the text must be the same at each call for the same group, and an order that a person wrote should follow the order of writing; equal `at` can be resolved by the `LongId` order only if the ids are time-ordered, which `newLongId` is not.
- Evidence: `newLongId(ids)` is `hexOf(ids.randomBytes(16))` (`src/shared/records/identifiers.ts`), not time-ordered; M0-S3-T06b `agentMessageKind` key is `[receiverId, id]`; M3-S5-T12 test DLV-29 expects `[Manamurl]\na\n\nb\n\nc`.
- Status: answered

Answer: b, with a field: `AgentMessageRecord` gets the optional field `sequence`, which `add` sets in its transaction to 1 more than the highest one of the receiver. The messages of a group go by `at`, then by `sequence`. `group` is the new `deliveryId`.

## Q-447 The error body of the news-not-known problem and the failure results of NewsQueue are not given

- Task: M3-S5-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T12 step 6 and Gives row `NewsQueue`
- Quote: "After `maybe`, call `markMaybe`: the scheduler does not send the group again, and one problem `news-not-known` tells the person." and "`class NewsQueue { add(...): Promise<Outcome<string, \"store-not-writable\">>; nextBatch(...): Promise<Outcome<Found<NewsBatch>>>; sent(batch): Promise<Outcome<true>>; markMaybe(batch): Promise<Outcome<true>> }`"
- Problem: `Problems.raise(key, error: ErrorBody)` requires `what`, `cause`, `next`, `code`, `outcome` and `request` (M0-S4-T06/T08), but the card gives only the key `news-not-known`. It also gives no failure reason or message for `nextBatch`, `sent` and `markMaybe` when a store transaction is refused.
- Options: (a) for the problem use code `result-not-known`, outcome `"not known"`, what `The Manamurl news did not reach the agent.`, cause `The answer of the agent to the news is not known.`, next `Look at the agent terminal before you send the news again.`; for a store refusal all three methods give `failure("store-not-writable", <the store message>)`; (b) another exact body and another exact failure reason
- Proposal: a, because `result-not-known` is the table-28 code for an effect that is not known, the words name the effect and the next action, and the store message is already a sentence from M0-S2.
- Evidence: M3-S4-T08 problem example in M3-S1-T08c/M3-S4 cards uses `makeError` with all six fields; `Problems.raise` signature in M0-S4-T08; M3-S5-T12 step 6 gives only the key.
- Status: answered

Answer: a.

## Q-448 The result of say --queue is not given when queue.add fails

- Task: M3-S5-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T14 step 1
- Quote: "In `messages.ts`, `say --queue` calls `queue.add` and gives a wait with `The message is in the message queue at position <n>.`"
- Problem: `queue.add` returns a failure with `resource-limit` or another `QueueRefusal` (for example a text above 100000 characters or a full queue). The card does not say what `say --queue` returns then: the `what`, `cause` and exit code of this failure are not given.
- Options: (a) use `resultOf` on the call outcome with what `The text did not go into the message queue.` and text `The message is in the message queue at position <position>.`, so the server cause and next step are printed and the exit code is 1; (b) a `commandFailure` with the returned error code and the server message as cause
- Proposal: a, because `queue.add` returns the server error with its cause and next step, and `output.ts` already formats `resultOf` failures (M3-S2-T04).
- Evidence: M3-S5-T07 step 4 returns `resource-limit` failures with messages; M3-S5-T14 step 1 names only the successful wait text; M3-S2-T04 `resultOf` takes a `what` and a `toText`.
- Status: answered

Answer: a.

## Q-449 The output of queue without a workspace is not given

- Task: M3-S5-T14b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T14b step 1
- Quote: "Without a workspace, it does this for each workspace whose queue has an entry."
- Problem: The table has only the columns `POSITION`, `TEXT`, `STATUS` and `CAUSE`, so with several workspaces a person cannot tell which queue a row belongs to, and the card does not say whether it prints one table for each workspace with a heading, or one combined table with the workspace name.
- Options: (a) one table for each workspace, preceeded by a line `<workspace name>:` on standard output, in the order of `objects.workspace`; (b) one table with an added `WORKSPACE` column; (c) one table with no workspace name
- Proposal: a, because the columns of step 1 keep their given names and each queue is shown separately, as `queue [workspace]` shows it.
- Evidence: M3-S5-T14b step 1 names only the four columns and says "for each workspace whose queue has an entry"; `QueueEntry` has `workspaceId` but no workspace name.
- Status: answered

Answer: a.

## Q-450 The failure messages and CLI result of askYesNo without a terminal are not given

- Task: M3-S5-T14b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-05.md M3-S5-T14b Gives row `askYesNo` and step 5
- Quote: "`askYesNo(question: string, context: CliContext): Promise<Outcome<true, \"refused\" | \"no-terminal\">>`" and "Without a terminal, it fails and changes nothing."
- Problem: `Outcome` failures need a message. `confirmEffect` of M3-S2-T09b gives `The person did not confirm.` for the answer `n`, but the card gives no message for `no-terminal`, and for `queue clear` it gives neither the exit code nor the `what`/`cause`/`next` of the failure or the text when the answer is `n` or there is no terminal.
- Options: (a) `askYesNo` gives `failure("refused", "The person did not confirm.")` and `failure("no-terminal", "The question needs a terminal.")`; `queue clear` maps both to `commandFailure("confirmation-necessary", "The message queue was not cleared.", <message>)`, exit code 1; (b) `no-terminal` gives another message and `queue clear` returns `waits`
- Proposal: a, because `confirmResult` of M3-S2-T09b maps `refused` to `commandFailure("confirmation-necessary", ...)`, and the card says clear changes nothing without a terminal, not that it waits.
- Evidence: M3-S2-T09b step 2 gives the refusal message `The person did not confirm.`; M3-S2-T09b step 5 maps `refused` to `confirmation-necessary`; M3-S5-T14b step 5 names no message or result.
- Status: answered

Answer: a. This is the rule of Q-314 for each question of the CLI.

## Q-451 The placeholder `function-not-available` message of `status` is not given

- Task: M3-S2-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T01 step 7
- Quote: "Its `run` gives `commandFailure(\"function-not-available\", ...)` until M3-S2-T02."
- Problem: `commandFailure` takes `what` and `cause` as required text, but the card gives neither for the temporary `status` command. The implementer must invent user-visible text that no specification or source gives.
- Options: (a) give the exact `what` and `cause` for this temporary result (b) state that the temporary result may use a fixed pair of texts chosen by the implementer
- Proposal: a, because the result is printed to a person and every other failure in the sprint has fixed text.
- Evidence: none
- Status: answered

Answer: `what`: `The status is not available.` `cause`: `This version of the program does not have this command.` The cause is the same in each other temporary result of this sprint (questions 6, 7 and 13 of this preparation).

## Q-452 The CLI-created errors of `resultOf` and `messageResult` do not give all fields

- Task: M3-S2-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T04 steps 1, 5 and 6
- Quote: "`failed` gives a failure with `The message did not go to the agent.` and the cause. `maybe` gives not known with `It is not known if the message arrived.` and the next step `Look at the terminal before a new try.`"
- Problem: `CommandResult` for failure and not known holds an `ApiError`, which needs `code`, `what`, `cause`, `next` and `request`. The card gives some sentences and the cause but not which field holds each, not the code, not the cause of `maybe`, and not the `request`; step 1 likewise leaves `what` and `request` of the `resultOf` not-known error open.
- Options: (a) give the exact `code`, `what`, `cause`, `next` and `request` for `resultOf` not known and for `messageResult` failed and maybe (b) name a rule that copies these values from `Delivery` and `NEXT_STEP`
- Proposal: a, because the JSON error is part of the program output and the card fixes every other printed text.
- Evidence: none
- Status: answered

Answer: `request` is empty for each error that the CLI makes itself, and `next` comes from `NEXT_STEP` (Q-285) if this answer names no other text. An error of the server keeps all its fields. `resultOf`: `what` is its parameter and the code is `result-not-known`. `messageResult`, `failed`: `what` is `The message did not go to the agent.`, `cause` is the cause of the `Delivery`, and the code is `state-not-permitted`. `maybe`: `what` is `It is not known if the message arrived.`, `cause` is the cause of the `Delivery` or `The agent did not confirm the message.`, `next` is the text of the card, and the code is `result-not-known`.

## Q-453 `readRepository` cannot tell an absent origin from another `unknown` of `runGit`

- Task: M3-S2-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T05 steps 3 and 4
- Quote: "An origin that git does not have leaves the field out." and "Each other refusal, an absent git program and an `unknown` result give `failure(\"git-failed\", ...)`."
- Problem: In the source `runGit` in `src/controller/git-flow/run-git.ts`, `git config --get remote.origin.url` in a repository without that key exits with code 1 and empty standard error, which `classifyExit` turns into `unknown(\"error_text_not_known\", ...)`. Step 3 says to leave the field out for that case while step 4 says every `unknown` gives `git-failed`; the card does not give the rule that separates them.
- Options: (a) treat an `unknown` from `config --get remote.origin.url` with empty `externalText` as an absent origin, and every other `unknown` as `git-failed` (b) call a different git command or read `.git/config` for the origin
- Proposal: a, because it keeps the two commands that the card names and the only error that git gives for an absent key has an empty error text.
- Evidence: `src/controller/git-flow/run-git.ts` `classifyExit` returns `unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, stderr)` for a non-zero exit whose stderr has no refused or connection text.
- Status: answered

Answer: a.

## Q-454 The message texts of `selectProject`, `selectHost` and `readRepository` are not given

- Task: M3-S2-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T05 steps 2 and 4
- Quote: "Export `selectProject` and `selectHost`. Step 1: the identifier or the full name. Step 2: the full name without a difference between capital and small letters." and "Each other refusal, an absent git program and an `unknown` result give `failure(\"git-failed\", ...)`."
- Problem: The failure outcomes of `selectProject` and `selectHost` need a `.message`, and the `git-failed` failure needs its message, but the card gives exact texts only for `selectWorkspace` and `ask-for-project`. The command-line selection section does not give the other texts.
- Options: (a) give the exact absent and ambiguous texts for project and host and the text of `git-failed` (b) give a template for each kind
- Proposal: a, because `selectionFailure` prints the message to the person and the three selectors should agree in form.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-02.md --warnings` prints WARNING [failure-text] at M3-S2-T05 step 4.
- Status: answered

Answer: For `project` and `host` in the place of `workspace`, the texts have the form of `selectWorkspace`, with only the kind of the object changed. `git-failed`: `Git cannot read this directory.`, with the text of git in `externalText`. An absent git program: `The program git is not on this machine.`

## Q-455 The mapping and labels of the five `host.probe` checks are not given

- Task: M3-S2-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T06 step 5
- Quote: "`host.probe` calls `examine` and gives five checks in this sequence: `engine`, `seccomp`, `user-namespaces`, `control-groups` and `processor`. A fact that is known and good is `ok`, one that is known and bad is `fail`, and one that is not known is `not known` with its cause."
- Problem: The card gives the identifiers but not the `label` text of each `Check`, not which field of `HostFacts` gives each check, and not which value is good or bad. `HostFacts` in `src/controller/hosts/examination.ts` has no control-groups fact, so `control-groups` cannot be mapped without choosing a rule.
- Options: (a) give for each of the five checks the label, the fact path and the good and bad values (b) give a rule from the table 16 `HostFacts` fields to the five checks, with the label text
- Proposal: a, because the check result is shown to a person and compared by later tests.
- Evidence: `src/controller/hosts/examination.ts` `HostFacts` has `engine` and `system` fields, and `src/controller/hosts/system-facts.ts` has no control-groups field.
- Status: answered

Answer: | Check | Label | `ok` | `fail` |
| --- | --- | --- | --- |
| `engine` | `Engine` | `engine.version` is known | the engine refused the request |
| `seccomp` | `Seccomp profiles` | `engine.seccomp` is `true` | it is `false` |
| `user-namespaces` | `User namespaces` | `engine.rootless` or `engine.userNamespace` is `true` | the two are `false` |
| `control-groups` | `Control groups` | never in this sprint | never in this sprint |
| `processor` | `Processor` | `system.processor` is known | never |

Each other case is `not known` with the cause of the fact. For `control-groups` this is always so, with the cause `The host examination does not read this value.`, because `HostFacts` has no such fact: a check must not say `ok` without a value. The exit code of `doctor` stays 0, as step 6 of M3-S2-T06b says: M6-S4 adds the exit code of HST-32 with its test.

## Q-456 The `function-not-available` error of `host.probe --deep` has no message text

- Task: M3-S2-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T06 step 6
- Quote: "`deep: true` gives `failure(\"function-not-available\", ...)` until M6-S4."
- Problem: A failure needs its message text, and neither the card nor the host specifications give it for the temporary deep-probe answer.
- Options: (a) give the exact message text (b) state that the temporary failure may use a fixed text chosen by the implementer
- Proposal: a, because the text is printed to a person and the check flags the elided text.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-02.md --warnings` prints WARNING [failure-text] at M3-S2-T06 step 6.
- Status: answered

Answer: `This version does not have the deep examination.`

## Q-457 The placeholder `function-not-available` results of `doctor --deep` and `host login` have no message text

- Task: M3-S2-T06b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T06b step 7
- Quote: "`doctor --deep` and `host login` are in the help and give `commandFailure(\"function-not-available\", ...)`."
- Problem: `commandFailure` takes `what` and `cause`, but the card gives neither text for these two temporary commands, and no specification gives them.
- Options: (a) give the exact `what` and `cause` for each of the two commands (b) state that the temporary results may use fixed texts chosen by the implementer
- Proposal: a, because both results are shown to a person and help text does not decide the error text.
- Evidence: none
- Status: answered

Answer: `doctor --deep`: `The deep examination is not available.` `host login`: `The login to a host is not available.` The cause is that of question 1 of this preparation.

## Q-458 The usage text of `host set` without an option is not given

- Task: M3-S2-T06b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T06b step 3
- Quote: "Without an option, it is a usage failure."
- Problem: The `validate` function of `CommandSpec` returns the usage message, and the card does not give its text. The command-line specification gives no text for this case.
- Options: (a) give the exact usage message (b) state that the generic message of `parseCommand` is used
- Proposal: a, because the command line prints this text on standard error for CLI-6.
- Evidence: none
- Status: answered

Answer: `Give one option or more. Syntax: <syntax>`

## Q-459 No card gives the types `Egress` and `Limits`

- Task: M3-S2-T07
- Date: 2026-12-31
- Kind: cards disagree
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T07 Gives `project.add`, M3-S2-T08 Gives `workspace.create`, M3-S2-T15 Uses `workspace.create`; docs/build/m3-agent/sprint-01.md M3-S1-T10 Gives `Project`
- Quote: "`project.add({ source: string; name?: string; host?: string; harness?: string; egress?: Egress }): Project`" and "`workspace.create({ ...; egress?: Egress; limits?: Limits }): Workspace`"
- Problem: The signatures use the types `Egress` and `Limits` of table 16, but no card lists them in `Gives`; `plan.py verify` reports both as `NOT FOUND`. M3-S1-T10 creates `src/shared/api/state.ts` with the types of table 16, but its Gives name only `Host`, `Project`, `Workspace`, `AgentStatus` and `TerminalInfo`.
- Options: (a) M3-S1-T10 exports the schemas and types `Egress` and `Limits` from `src/shared/api/state.ts` (b) M3-S2-T07 defines and exports `Egress` and M3-S2-T08 defines and exports `Limits` in their new API files
- Proposal: a, because both types belong to table 16 and are nested fields of `Project`, which M3-S1-T10 already owns.
- Evidence: `python3 docs/build/tools/plan.py verify M3-S2` prints `NOT FOUND Egress` and `NOT FOUND Limits`.
- Status: answered

Answer: a. The builder of M3-S1-T10 exports the schemas and types `Egress` and `Limits` from `src/shared/api/state.ts`.

## Q-460 Table 1 gives `--source` for `project set`, but `PROJECT_SETTINGS` has no source setting

- Task: M3-S2-T07b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T07b steps 4 to 6 and test `CLI-12: each setting of table 1 has its option`; docs/specs/controller/projects.md table 1; src/shared/project-settings.ts
- Quote: "The test reads the options of table 1 in \"docs/specs/controller/projects.md\". `project set` has exactly these options and `--json`" and "`project set <project> <options>` has the options of `PROJECT_SETTINGS`"
- Problem: Table 1 has twenty settings including `Source address` with option `--source`, while `PROJECT_SETTINGS` and `ProjectSettingKey` in the source have nineteen entries and no source; step 4 builds the options from `PROJECT_SETTINGS` and step 4 sends the patch through `PROJECT_FIELDS`, which has a key only for each entry of `PROJECT_SETTINGS`.
- Options: (a) omit `--source` from the test and state that `project set` has the options of `PROJECT_SETTINGS` (b) add a source option that sends `project.update` with `source` in the patch and define its validation (c) add a separate source-change path to this card
- Proposal: a, because the source already has the separate `setSource` operation and no setting key for source; changing source is not a project setting patch in the present service.
- Evidence: `grep -n 'option: "' src/shared/project-settings.ts` prints 19 options and none is `--source`.
- Status: answered

Answer: b, because table 1 of Projects has the option, and the service has `setSource` for it. `--source` sends `project.update` with only `source` in the patch, which is a text and not empty. It goes alone: with another option, `validate` gives `The option --source must be alone.`, because the two changes cannot be one transaction. In M3-S2-T07, a patch with `source` alone calls `setSource` of `controller.projects`, and a patch with `source` and another value gives `parameter-not-valid`. `base_commit_absent` gives `state-not-permitted`. A path of an existing directory becomes absolute, as in `project add`.

## Q-461 The usage texts of `project add` and `project set` are not given

- Task: M3-S2-T07b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T07b steps 2, 5 and 6
- Quote: "Another value is a usage failure." and "a text that is not a number is a usage failure." and "`project set` without an option is a usage failure."
- Problem: The command's `validate` function returns these usage messages, and the card gives none of their texts; the command-line specification gives no exact texts for these cases.
- Options: (a) give the exact message for each case (invalid network mode, non-number, no option) (b) give one template for all three
- Proposal: a, because each is printed on standard error for CLI-6 and names the incorrect part.
- Evidence: none
- Status: answered

Answer: Network mode: `The network mode <value> is not known. Use public, allowlist or open.` No number: `The option <option> needs a number.` A value that is not `on` or `off`: `The option <option> needs on or off.` No option: `Give one option or more. Syntax: <syntax>`

## Q-462 A given `id` cannot be stored through `createWorkspaceRecord`, which `Files` does not name

- Task: M3-S2-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T08 step 3 and Files
- Quote: "A given `id` is the identifier of the workspace; without it, `makeWorkspaceRecord` makes one as before. `makeWorkspaceRecord` stores it as `operationId`, and `clock.now()` as `createdAt`, in the transaction that makes the record. It stays the only function that makes a record."
- Problem: The source `createWorkspaceRecord` in `src/controller/data-model/create.ts` refuses a record that has an `id` and always reserves a new identifier. The card requires `makeWorkspaceRecord` to use a given `id` and to keep the transaction as the only maker of a record, but its Files line does not include `src/controller/data-model/create.ts` and does not say how a given identifier is made unique.
- Options: (a) permit the change of `src/controller/data-model/create.ts` so `createWorkspaceRecord` accepts an optional given `id`, checks that it is unused, and keeps the transaction (b) remove the given `id` from `CreateInput` and create the workspace under a new identifier only
- Proposal: a, because `CreateInput` in `Gives` already has `id` and a later card uses it, while the identifier check belongs in the transaction that already reserves an identifier.
- Evidence: `src/controller/data-model/create.ts` line 36 returns `failure("invalid", "workspace: an identifier must not be given")` when `record` has `id`.
- Status: answered

Answer: a. T08 can change `src/controller/data-model/create.ts` and its test. The given identifier is an optional parameter of the function; a record that has an `id` stays refused. If a record or a removal record has the identifier already, the result is `no_free_identifier`.

## Q-463 The placeholder `function-not-available` result of `model` has no message text

- Task: M3-S2-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T08b step 5
- Quote: "`model` is in the help and gives `commandFailure(\"function-not-available\", ...)` until M5-S7."
- Problem: `commandFailure` needs `what` and `cause`, and the card gives neither for the temporary `model` command.
- Options: (a) give the exact `what` and `cause` (b) state that the temporary result may use fixed texts chosen by the implementer
- Proposal: a, because the result is shown to a person and this matches the other temporary command results.
- Evidence: none
- Status: answered

Answer: `what`: `The change of the model is not available.` The cause is that of question 1 of this preparation.

## Q-464 The usage text of an empty task in `new` is not given

- Task: M3-S2-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T08b step 2
- Quote: "An empty task is a usage failure."
- Problem: The `validate` function of `CommandSpec` returns the message text, and the card gives no text for an empty task.
- Options: (a) give the exact usage message (b) state that the generic message of `parseCommand` is used
- Proposal: a, because the text is printed on standard error for CLI-6.
- Evidence: none
- Status: answered

Answer: `The task is empty.`

## Q-465 `confirmResult` has no `what` text and no full error for its refused and other failures

- Task: M3-S2-T09b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T09b step 5
- Quote: "`waits` gives a wait (exit code 3) with the message as its text, `refused` a `commandFailure` with `confirmation-necessary`, and each other result goes through `resultOf`."
- Problem: `commandFailure` needs `what` and `cause`, and `resultOf` needs a `what` string, which `confirmResult` does not receive. The card also does not give the `data` of the wait result, and `readEffect` returns an `Outcome` without the server `error`, so a failure passed to `resultOf` has no `ApiError` to keep unless the card gives the fields.
- Options: (a) give the exact `what`, `cause`, `code` and `next` for `refused` and for other failures, and the `data` of `waits` (b) add the `what` and `error` as parameters to `confirmResult`
- Proposal: a, because the CLI prints these texts and the server `ApiError` should stay the source of the code and next step where it exists.
- Evidence: none
- Status: answered

Answer: `request` is empty for each error that the CLI makes itself, and `next` comes from `NEXT_STEP` (Q-285) if this answer names no other text. An error of the server keeps all its fields. `refused`: the code is `confirmation-necessary`, `what` is `The operation did not start.`, and `cause` is the message of the outcome. Each other failure and each `unknown` goes through `resultOf` with the same `what`; the outcome of `readEffect` keeps the field `error` of the client, as the parameter of `resultOf` permits. The `data` of `waits` is `{ waits: true, message: <message> }`.

## Q-466 The link message `others` has no schemas and no card may change the catalog

- Task: M3-S2-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10 step 1 and M3-S2-T10b step 5; src/shared/link/catalog.ts row `others`; src/shared/link/session.ts
- Quote: "It sends the link request `others` and gives its `processes`. An answer without this list is `unknown(\"bad_answer\", ...)`."
- Problem: The catalog entry `others` in `src/shared/link/catalog.ts` is still `makeEntry(\"controller\", 10, \"read\")`, so its params and answer are `notReady`. `LinkSession` refuses a request when `answer === notReady` and refuses a handler when `params === notReady`, and neither T10 nor T10b names `src/shared/link/catalog.ts` or `src/shared/link/schemas.ts` in `Files`. The card also gives no message text for the `bad_answer` unknown.
- Options: (a) let T10 or T10b change `src/shared/link/catalog.ts` and `src/shared/link/schemas.ts`: params `{}` and answer `{ processes: string[]; drafts: string[] }`, and give the exact `bad_answer` message text (b) name another place that defines the link schemas
- Proposal: a, because M2-S5-T05 states that the sprint which makes an operation writes its schemas, and the test `CLI-18: a renew needs the present effect` needs the answer to pass `LinkSession`.
- Evidence: `src/shared/link/session.ts` line 312 refuses when `entry.answer === notReady`, and `src/shared/link/catalog.ts` line 189 has `others: makeEntry("controller", 10, "read")`.
- Status: answered

Answer: a, in T10. The answer is `{ processes: string[]; drafts: string[] }` with at most 10000 texts of 1000 characters in each list. The message of `bad_answer` is `The supervisor gave no list of the processes.`

## Q-467 `archivedAt` has no stored field, no writer and no named file change

- Task: M3-S2-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10 tests `LFC-57` and `LFC-56`, M3-S2-T08b step 4; src/shared/records/projects.ts; src/controller/lifecycle/marks.ts; docs/specs/interfaces/server-interface.md table 16 row `Workspace`
- Quote: "`workspace.archive` gives a `Workspace` with `archivedAt`" and "`ls` leaves out each workspace with `archivedAt`."
- Problem: The workspace record stores only the boolean `archived`; there is no `archivedAt` field in `WorkspaceRecord`, and `archiveWorkspace` sets only `archived: true`. T10's `Files` line does not include `src/shared/records/projects.ts`, `src/controller/lifecycle/marks.ts` or `src/controller/server-interface/state.ts`, so no card can store or emit the time that table 16 and the tests require.
- Options: (a) T10 adds optional `archivedAt` to the workspace record, sets `clock.now()` in `archiveWorkspace` and removes it in `unarchiveWorkspace`, and `workspaceObject` outputs it (b) derive `archivedAt` from another existing field
- Proposal: a, because table 16 gives the field as `Time` and the archive and unarchive calls are where it starts and ends.
- Evidence: `src/shared/records/projects.ts` line 52 has `archived: z.boolean()` and no `archivedAt`; `src/controller/lifecycle/marks.ts` sets only `archived: true` and `archived: false`.
- Status: answered

Answer: a. T10 can change `src/shared/records/projects.ts`, `src/controller/lifecycle/marks.ts`, `src/controller/server-interface/state.ts` and their tests. A record with `archived: true` and without the time gives `archivedAt` 0.

## Q-468 The container items of the `workspace.renew` effect are not defined

- Task: M3-S2-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10 step 6
- Quote: "Register the effect of `workspace.renew` with `controller.effects.register`: one item `container` with `replace` for each container of the workspace, and one item `process` with `stop` for each text of `processesThatEnd` on the link of `linkToWorkspace`."
- Problem: The card does not say where the containers of the workspace are read, which containers count (running only, main, gate, engine), what `id` and `name` each `EffectItem` has, or what the effect is when the container list is not known. `WorkspaceView` has no container list and `HostService.status` gives `Known<ContainerData[]>` only for the whole host.
- Options: (a) use the known container list of `controller.hosts.status(record.hostId)` and take each container whose label `manamurl.workspace` is the workspace identifier, with `id` the container identifier and `name` its name; if the list is not known, the effect is not known (b) derive the names from `workspaceNames` and inspect them
- Proposal: a, because the host container list already carries the labels needed to select one workspace's containers and gives a `Known` value with its cause.
- Evidence: `src/controller/lifecycle/workspace-view.ts` `WorkspaceView` has no container field; `src/controller/engine-results/container-list.ts` `ContainerData` has `id`, `name` and `labels`.
- Status: answered

Answer: b, with one rule for the two questions 18 and 27: the containers of a workspace are those that its start makes: the main container, the gate if the network mode is not `open`, and the engine container if `nested` is `true`. `id` and `name` are the name of `workspaceNames`. The list of the host can be old, and then the effect would change without a cause.

## Q-469 The message text when the process directory is not readable is not given

- Task: M3-S2-T10b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10b step 4
- Quote: "If the directory is not readable, give `unknown(\"no_answer\", ...)`, never an empty list."
- Problem: `unknown` needs its message text, and the card gives no text. It also does not say whether a read error other than an absent directory, for example a permission error, gives the same unknown or is left out per process.
- Options: (a) give the exact message text and say which directory errors give `unknown("no_answer", ...)` (b) reuse the text of `CAUSE_TEXT.no_answer`
- Proposal: a, because the message is shown and the difference between an unreadable directory and a process that ends during its read matters for the `never an empty list` rule.
- Evidence: none
- Status: answered

Answer: The message is `The supervisor cannot read the list of the processes.` It applies to each fault of the directory itself. A process that is absent when its file is read (`ENOENT`, `ESRCH`) is left out. Each other fault of a process, for example no permission, also gives the `unknown`: the list must not be silent about a process that a restart ends.

## Q-470 The "newest agent terminal" and the value of `Terminals.pid` are not defined

- Task: M3-S2-T10b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10b step 6 and Gives `Terminals.pid`
- Quote: "with a function that calls `pid` of `Terminals` for the newest terminal that is `agent` or starts with `agent-`."
- Problem: `Terminals.list()` returns the terminals of the map with `terminal`, `generation`, state and exit code, but the card does not say how the newest terminal is chosen among `agent` and `agent-...` terminals, nor what `pid(terminal)` returns for an absent or ended terminal.
- Options: (a) choose the matching terminal with the highest `generation`, and `pid(terminal)` returns the process identifier of a running terminal or `undefined` for an absent or ended one (b) choose the last matching entry of `list()`
- Proposal: a, because `generation` increases at each open of the same terminal and a dead pid must not be reported.
- Evidence: `src/supervisor/terminals.ts` `TerminalDetails` has `generation` and `state`, and `TerminalRecord` has `process`.
- Status: answered

Answer: The newest one is the last entry of `list()` with the state `running` that `isAgentTerminal` accepts. `generation` counts the openings of one terminal identifier and cannot compare two terminals. `pid(terminal)` gives the process of a terminal that runs, else `undefined`.

## Q-471 `restart` has no success text and no result for failures other than `effect-changed`

- Task: M3-S2-T10c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T10c steps 2 to 4
- Quote: "Without an item of the kind `process`, send `workspace.renew` with the effect at once." and "After the error `effect-changed`, call `readEffect` and `showEffect` again and end with the failure."
- Problem: Step 1 gives the success texts of `stop`, `start`, `archive` and `unarchive`, but the card gives no success text for `restart`. It also does not say what `restart` returns when `readEffect` gives a failure or unknown, or when `workspace.renew` gives a failure or unknown other than `effect-changed`.
- Options: (a) give the success text of `restart` and say that a `readEffect` failure or unknown and each other `workspace.renew` failure or unknown are returned as the failure/not-known result through the usual error form (b) give another exact set of results
- Proposal: a, because the other transitions print a text that names the workspace and all other commands in the sprint return the server error in the usual form.
- Evidence: none
- Status: answered

Answer: The text is `The restart of <name> continues. Use "manamurl ls" to see its state.` Each `failure` and each `unknown` of `readEffect` and of `workspace.renew` goes through `resultOf` with `what` `The workspace <name> did not start again.`

## Q-472 The `loss-not-confirmed` failure and the other result paths of `rm` do not give their fields

- Task: M3-S2-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T11 steps 3 to 6
- Quote: "With a loss and without `--force`, call `showEffect` and give a failure with the code `loss-not-confirmed` and the next step `Use --force to confirm this loss.` Send no removal."
- Problem: A failure result holds an `ApiError`, and the card gives the code and next step but not the `what`, `cause` or `request`. It also does not say what `rm` returns when `readEffect` gives a failure or unknown, when `confirmEffect` in step 3 gives a result other than success, or when the `workspace.remove` call fails or is not known.
- Options: (a) give the exact `what`, `cause` and `request` of the `loss-not-confirmed` failure and state that the other failures and unknowns use the usual error form (b) give another exact mapping for each path
- Proposal: a, because the card fixes the next step and the command-line rules say each error prints its cause and next step.
- Evidence: none
- Status: answered

Answer: `request` is empty for each error that the CLI makes itself, and `next` comes from `NEXT_STEP` (Q-285) if this answer names no other text. An error of the server keeps all its fields. `what`: `The workspace <name> stays.` `cause`: `The removal would lose work.` The other results of `readEffect`, `confirmEffect` and the call go through `confirmResult` or `resultOf`. For an `unknown` of `workspace.remove`, `what` is `It is not known if the workspace <name> is removed.`, because `stays` would be wrong.

## Q-473 The message texts of the `readSecretValue` failures are not given

- Task: M3-S2-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T12 steps 1 and 2
- Quote: "`Ctrl-C` gives `failure(\"interrupted\", ...)`." and "An empty value gives `failure(\"empty\", ...)`."
- Problem: Both failures need their message text, and neither the card nor the command-line specification gives the text of `interrupted` or `empty`.
- Options: (a) give the exact message text of both failures (b) state that the text of `parseSecret` is reused for `empty` and give only `interrupted`
- Proposal: a, because the check flags both elided texts and a person can see them on standard error.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-02.md --warnings` prints WARNING [failure-text] at M3-S2-T12 steps 1 and 2.
- Status: answered

Answer: `interrupted`: `The input was ended.` `empty`: `The value is empty.`

## Q-474 The `unknown` result of `terminal.shell` without an open link has no cause or message

- Task: M3-S2-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T13 step 5
- Quote: "`examine` looks for this terminal in `terminals()` of `statusOf`, and gives `ABSENT` without it. Without an open link, it gives `unknown`."
- Problem: An `unknown` outcome needs its cause and message, and the card gives neither when `statusOf` is absent because no link is open. It also does not say whether the `TerminalInfo` of a found terminal is built only from `TerminalDetails` or from the method result.
- Options: (a) give `unknown("no_answer", <message>)` with the exact message, for example the message of `linkToWorkspace`, and say that a found terminal gives `TerminalInfo` with `id` the terminal, title `Shell`, kind `shell`, its cols and rows, `running` from the state and `exitCode` when it is not null (b) give another exact unknown and mapping
- Proposal: a, because the method's `unanswered` code is `workspace-no-answer` and `statusOf` is absent exactly when `linkToWorkspace` has no open link.
- Evidence: none
- Status: answered

Answer: a, with `unknown("no_answer", "The workspace has no link.")`.

## Q-475 The close reasons of the terminal socket are not given

- Task: M3-S2-T13b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T13b steps 2 and 3
- Quote: "close the socket with the code 1008 and the cause." and "`onLinkClosed` and an answer other than `success` close with 1011."
- Problem: `ServerSocket.close(code, reason)` needs a reason text, and the card gives none for the 1008 refusal, for the 1011 close, or for the close with 1000 after `ended`. The tests check the codes, so the exact reason text is undecided.
- Options: (a) give the exact reason text for each close (b) state that the reason is the message of the failure or an empty text where there is none
- Proposal: a, because the reason can be shown by the client and the card states "and the cause" as if it were decided.
- Evidence: none
- Status: answered

Answer: 1008: the message of the refusal. 1011: `The connection to the workspace ended.` 1000 after `ended`: `The program ended.` A reason has at most 123 bytes in UTF-8: cut it at the end of a character.

## Q-476 `ServeOptions` has no `sockets` field, although T13b must register a socket route with it

- Task: M3-S2-T13b
- Date: 2026-12-31
- Kind: cards disagree
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T13b step 1; docs/build/m3-agent/sprint-01.md M3-S1-T02 Gives `ServeOptions` and M3-S1-T07 Gives `ServerOptions`; src/server/serve.ts (to be created)
- Quote: "Register it in `serveController` with the option `sockets`."
- Problem: M3-S1-T02 gives `ServeOptions = { address?: string; port?: number; encryptedRoute?: boolean }`, and no card adds `sockets` to it; only `ServerOptions` in M3-S1-T07 has `sockets?: SocketRoutes`. T13b may change `src/server/serve.ts`, but its Gives line does not name a changed `ServeOptions`.
- Options: (a) T13b adds `sockets?: SocketRoutes` to `ServeOptions` in `src/server/serve.ts` and passes it to `startServer` (b) `terminalRoute` is registered another way without changing `ServeOptions`
- Proposal: a, because `/ws/terminal` must be served by the server that `serveController` starts and `ServerOptions` already accepts `sockets`.
- Evidence: `docs/build/m3-agent/sprint-01.md` lines 110 and 420 give the two types, and only `ServerOptions` has `sockets`.
- Status: answered

Answer: a.

## Q-477 `auditWorkspace` has no target list to audit

- Task: M3-S2-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T14 step 2 and Gives `auditWorkspace`
- Quote: "move the body of the step `audit` into the exported function `auditWorkspace`."
- Problem: The existing `audit` step gets `context.targets` from the preceding start steps, but `auditWorkspace(deps, workspaceId)` has no `StartContext`, and the card does not say how it obtains the list of containers to audit for a running workspace. `StartContext.targets` is not stored.
- Options: (a) build the targets from the workspace record as the start does: `workspace` for `workspaceNames(workspaceId).main`, `egress` for `gate` when `networkMode` is not `open`, and `engine` for `engine` when `nested` is true (b) read the existing containers from the engine labels and map their roles
- Proposal: a, because `makeWorkspaceRecord` and `createWorkspaceObjects` already determine the containers from `startSettings.networkMode` and `nested`, and the test bench uses `networkMode: "open"`.
- Evidence: `src/controller/lifecycle/start.ts` `StartContext.targets` is set only inside a running start; `src/controller/lifecycle/start-steps.ts` `runAudit` reads it; `auditWorkspace` has no such parameter.
- Status: answered

Answer: a, with the rule of question 18 of this preparation. The start step gives the same list, thus the two audits examine the same containers. A container that is absent is a failed or unknown check, and never left out.

## Q-478 The message of the `state-not-permitted` failure of `workspace.audit` is not given

- Task: M3-S2-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T14 step 3
- Quote: "It works only for the stored state `running`; each other state gives `state-not-permitted`."
- Problem: The handler must return a failure with reason `state-not-permitted`, and the card gives no message text for it. It also does not say what happens when the workspace record is absent.
- Options: (a) give the exact message text for a state that is not `running` and state that an absent workspace gives `object-not-known` (b) return `object-not-known` for an absent workspace and give the state refusal message
- Proposal: a, because the test checks only `state-not-permitted` on `stopped` and an absent workspace is not one of the other states.
- Evidence: none
- Status: answered

Answer: a. `The workspace does not run.` and `There is no workspace <id>.`

## Q-479 `attach` and `audit` leave their success and error fields open

- Task: M3-S2-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T14b steps 4, 5 and 6
- Quote: "The byte 0x1C (`Ctrl-\\`) ends only the connection: do not send it, and give a success." and "A check with `fail` makes the result a failure with `audit-failed`; else a check with `not known` makes it not known."
- Problem: `attach` success needs its `text`/`data` when `Ctrl-\\` ends the connection, and `ended` has an optional `exitCode` so the text is open when it is absent. The not-known result for a broken connection gives the sentence `The connection ended. The program in the workspace continues.` but not its `what`, `cause`, `code`, `next` or `request`. For `audit`, the failure with `audit-failed` and the not-known result need their `what`, `cause`, `code`, `next`, `request` and success text/data, while the table only fixes the rows.
- Options: (a) give the exact result text/data and all `ApiError` fields for each of these results (b) give a rule that uses `NEXT_STEP` and the printed table text
- Proposal: a, because these are user-visible CLI results and `CommandResult` stores full error fields.
- Evidence: none
- Status: answered

Answer: `request` is empty for each error that the CLI makes itself, and `next` comes from `NEXT_STEP` (Q-285) if this answer names no other text. An error of the server keeps all its fields. `attach`, after 0x1C: `text` is `The connection ended. The program in the workspace continues.` and `data` is `{ ended: false }`. After `ended`: the text of the card, or `The program ended.` without an exit code, and `data` is `{ ended: true, exitCode? }`. After a broken connection: not known, `workspace-no-answer`, `what` `The connection ended.`, `cause` `The program in the workspace continues.`, which gives together the sentence of the card. `audit`, with a `fail`: `audit-failed`, `what` `The workspace <name> did not pass the audit.`, `cause` `<container>: <label>: <cause>` of the first failed check. With a `not known`: `result-not-known`, `what` `It is not known if the workspace <name> passes the audit.`, and the `cause` in the same form. In the two cases the table goes to standard output before it, and with `--json` the checks are in `details`.

## Q-480 The demo script's background server and engine cleanup are not specified

- Task: M3-S2-T15
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T15 steps 5 to 7
- Quote: "Step 2 runs `serve --port 0` in the background and `status`." and "remove the containers, volumes and networks with the label `manamurl.workspace=<id of demo>`, stop the server, delete the directory"
- Problem: The card says the script uses `runProgram` for `dist/manamurl`, but `runProgram` waits for the program to end, so the card does not say how the background server is started and stopped. It also does not say which engine command removes the labelled objects (podman or the engine selected for the local host) or how the script learns the identifier of `demo` for the filter label.
- Options: (a) start the server with `Bun.spawn`, stop it with `SIGTERM`, find the identifier from `ls --json`, and use `podman` for the labelled cleanup (b) give another exact mechanism and engine selection
- Proposal: a, because the prerequisites name `podman`, the Done when check uses `podman ps -a --filter label=manamurl.managed=1`, and `ls --json` returns the workspace identifier.
- Evidence: `src/testing/run-program.ts` returns only after the process exits, so it cannot wrap a background server.
- Status: answered

Answer: a. The demonstration removes only the objects with the identifier of its own workspace, and those with `manamurl.project` of its own project.

## Q-481 Exact failure and unknown texts of fetchFromWorkspace are not given

- Task: M3-S11-T02b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T02b step 4
- Quote: "An absent reference gives `failure(\"no_ref\", ...)`, a refused object `failure(\"bad_object\", ...)`, each other error of git `failure(\"git_failed\", ...)`. A broken connection, and a failure of `deps.hostOf`, give `unknown(\"connection_lost\", ...)`."
- Problem: The card gives the four reasons but no message text for any of them, and `failure` and `unknown` require a message. The specification SNP-25 and git-flow give no text for these four cases.
- Options: (a) `no_ref`: "The workspace has no such reference."; `bad_object`: "The workspace sent an object that the mirror refused."; `git_failed`: "The commits of the workspace could not be copied."; `unknown("connection_lost")`: `CAUSE_TEXT.connection_lost` of `src/shared/outcome.ts` (b) another fixed set of texts, with the stderr in `externalText`.
- Proposal: a, because the sentences say what was copied and why, and `CAUSE_TEXT.connection_lost` is already the text that `src/controller/git-flow/run-git.ts` uses for a lost connection.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 4 of M3-S11-T02b for `bad_object`, `git_failed` and `no_ref`; `CAUSE_TEXT.connection_lost` is "No connection to the host" in `src/shared/outcome.ts`.
- Status: answered

Answer: a.

## Q-482 saveRunningWork without a link has no cause and text, and the result of requestChange is not mapped

- Task: M3-S11-T02c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T02c step 3
- Quote: "`saveRunningWork` takes the link of `deps.links.get`; without one, give `unknown`. Send `repo.snapshot` with `requestChange` and the operation identifier as `op`, and wait with `watchSnapshot(clock, link, operationId)`, which starts before the request. A `failure` gives `failure(\"snapshot_failed\", <its message>)`, an `unknown` stays."
- Problem: "give `unknown`" gives no cause or message, and the card says only what a failure or unknown of the watch does, not what a failure or unknown of `requestChange` does.
- Options: (a) without a link give `unknown("connection_lost", "The workspace has no link.")`; a `failure` of `requestChange` gives `failure("snapshot_failed", <its message>)` and an `unknown` of `requestChange` stays; the watch is awaited after the request returns `success` (b) without a link give `unknown("no_answer", CAUSE_TEXT.no_answer)`; map the request the same way and stop the watch when the request fails.
- Proposal: a, because `WorkspaceLinks.get` has no link only when the link is closed, and a refused request is a failed snapshot like a failed watch.
- Evidence: `src/shared/outcome.ts` requires a message and a cause; `requestChange` in `src/controller/transport/workspace-link.ts` returns `Outcome<unknown>` with failure or unknown results; step 3 names only the watch result.
- Status: answered

Answer: a.

## Q-483 The message text of failure("copy_failed", ...) is not given

- Task: M3-S11-T02c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T02c steps 5 and 6
- Quote: "An `unknown` goes back unchanged, a `failure` becomes `copy_failed`." / "If one is absent or differs from the report, return `failure(\"copy_failed\", ...)`."
- Problem: The card gives the reason `copy_failed` twice but no message for either case, and `failure` requires one.
- Options: (a) a failure of `fetchRefs` gives `failure("copy_failed", <its message>)`; an absent or different commit gives `failure("copy_failed", "The mirror does not have the commit of the snapshot.")`; (b) one fixed message "The snapshot could not be copied to the mirror." in both cases.
- Proposal: a, because the message of `fetchRefs` says which copy failed, and the commit comparison needs its own sentence that a commit in the report was not in the mirror.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 6 of M3-S11-T02c; `src/shared/outcome.ts` requires `message`.
- Status: answered

Answer: a.

## Q-484 findNested has a not_readable result but no condition or message

- Task: M3-S11-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T07 step 1 and step 7
- Quote: "`findNested(repo: string): Promise<Outcome<string[], \"not_readable\">>`" / "If `findNested` gives `failure`, return the failed report of T01 step 7."
- Problem: The card does not say when `findNested` gives `not_readable` nor the failure message, and T01 step 7 names only the message of `runSafeGit` as the text of a failed report.
- Options: (a) a read of a directory or a `.git` entry that fails with an error other than `ENOENT` gives `failure("not_readable", "The working tree could not be read.", <error text>)`, and the failed report takes this failure message as `failure`; (b) `findNested` never gives a failure and skips a directory that cannot be read.
- Proposal: a, because the signature has the reason `not_readable`, and Q-115 sets the same sentence form "The path could not be read." for a filesystem read failure.
- Evidence: `src/shared/outcome.ts` requires a message for `failure`; T07 step 1 names only the reason; T01 step 7 names only `runSafeGit`.
- Status: answered

Answer: a.

## Q-485 The large_file item of listLfsData has no cause text, and a pointer that is both large and absent has no item rule

- Task: M3-S11-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T08 steps 3 to 5
- Quote: "If the size is above `limitBytes`, add an omitted item with the path, the type `large_file` and the size." / "If the file `.git/lfs/objects/<first 2 digits>/<next 2 digits>/<oid>` is absent, add an omitted item with the type `other` and the cause `the Git LFS data is not in the workspace`."
- Problem: `OmittedItem` requires a `cause`, and step 3 gives none for `large_file`; step 4 gives a cause but not the path. Steps 3 and 4 are two independent conditions, so a pointer with a large size and no data has no rule whether it gives one item or two.
- Options: (a) the `large_file` cause is "The Git LFS file is larger than the large-file limit."; the `other` item has the pointer path; each condition adds its item, so a pointer can give both items; (b) the missing-data item wins when both hold, and only it is added.
- Proposal: a, because `OmittedItem` needs a path and a cause for each item, and the two conditions describe two different losses (the size limit and the absent data), as SNP-46 and SNP-47 do.
- Evidence: `OmittedItem` in `src/shared/effect.ts` is `{ path: string; type: string; size?: number; cause: string }`; step 3 names no cause and step 4 names no path.
- Status: answered

Answer: a.

## Q-486 copyLfsObjects gives no condition or messages for absent_object and bad_hash

- Task: M3-S11-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T08b steps 1 and 2
- Quote: "`copyLfsObjects(deps: LifecycleDeps, workspaceId: string, directory: string, objects: LfsData[]): Promise<Outcome<true, \"absent_object\" | \"bad_hash\">>`" / "An `oid` that does not match `^[0-9a-f]{64}$` gives `failure(\"bad_hash\", ...)` before it becomes a part of a path. A broken stream gives `unknown(\"connection_lost\", ...)`."
- Problem: The card gives no condition or message for `absent_object`, no message for `bad_hash`, and no message for `connection_lost`; the moved code of `collectLfsData` in M3-S10-T08 names `absent_object` "with the path" but no exact sentence.
- Options: (a) an absent object gives `failure("absent_object", "The Git LFS data of <path> is not in the workspace.")`; a wrong hash gives `failure("bad_hash", "The Git LFS data of <path> does not have the expected hash.")`; a broken stream gives `unknown("connection_lost", CAUSE_TEXT.connection_lost)`; (b) another exact set of messages, using the object identifier in place of the path.
- Proposal: a, because the pointer has the path that the person knows, and `CAUSE_TEXT.connection_lost` is the text that `src/controller/git-flow/run-git.ts` uses for a lost connection.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for `bad_hash` in step 2; `src/shared/outcome.ts` requires a message; `Gives` has `absent_object` with no step that states when it happens.
- Status: answered

Answer: a.

## Q-487 The message of failure("copy_failed", ...) in saveRunningWork for copyLfs is not given

- Task: M3-S11-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T08b step 5
- Quote: "A `failure` gives `failure(\"copy_failed\", ...)`, an `unknown` goes back unchanged. In the two cases, the old saved work stays."
- Problem: The card gives the reason `copy_failed` but no message, and `failure` requires one.
- Options: (a) `failure("copy_failed", <its message>)`, keeping the message of `copyLfs`; (b) one fixed message "The Git LFS data could not be copied beside the mirror.".
- Proposal: a, because the failure of `copyLfs` says whether the object was absent or had a wrong hash (see question 6), and the same rule as for the failure of `fetchRefs` in M3-S11-T02c keeps that cause.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 5 of M3-S11-T08b; `src/shared/outcome.ts` requires `message`.
- Status: answered

Answer: a.

## Q-488 The failure message texts of runForSnapshot are not given

- Task: M3-S11-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09 steps 4 and 6
- Quote: "If this write fails, return `failure(\"container_failed\", ...)` and send no engine command." / "A `failure` of `startMainContainer` or of the link gives `container_failed`. An `unknown` stays `unknown`. A result of `auditMain` that is not `success` gives `snapshot_failed`."
- Problem: The card gives no message for a failed write of the mark, no message for a failure of `startMainContainer` or of the link, and no message for a non-success of `auditMain`.
- Options: (a) a failed write gives `failure("container_failed", "The snapshot run could not be marked in the store.")`; a failure of `startMainContainer` or of the link gives `failure("container_failed", <its message>)`; a non-success of `auditMain` gives `failure("snapshot_failed", "The audit of the snapshot run failed: <message of the audit>")`; (b) another exact set of texts.
- Proposal: a, because the store failure is not an engine failure, the messages of the start and the link keep their cause, and the audit text is the one that M3-S11-T10 step 1 gives for the same audit result.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 4 of M3-S11-T09; `src/shared/outcome.ts` requires `message`; step 6 names only the reasons.
- Status: answered

Answer: a.

## Q-489 runForSnapshot has no paramsHash for its runOperation request

- Task: M3-S11-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09 step 3
- Quote: "It runs in `runOperation` with the method `snapshot.run`, the workspace identifier as the object and the given operation identifier."
- Problem: The request of `runOperation` also needs `paramsHash`, and the card does not give its value. A repeat of the same operation identifier is refused with `operation_id_reused` when `paramsHash` differs.
- Options: (a) `paramsHash` is the SHA-256 hex of `JSON.stringify({ workspaceId })`; (b) its SHA-256 hex of the workspace identifier alone; (c) the empty text.
- Proposal: a, because it hashes the JSON input that names the workspace, as M2-S4-T08 does for `startReplacement` with `JSON.stringify(input)`.
- Evidence: `src/controller/store/run-operation.ts` `OperationRequest` has `paramsHash: string`; `src/controller/network-access/resume-replacement.ts` lines 207-215 build `paramsHash` with `createHash("sha256").update(JSON.stringify(input)).digest("hex")`.
- Status: answered

Answer: a.

## Q-490 The result of deps.hostOf during the cleanup of a snapshot run is not given

- Task: M3-S11-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09 step 7
- Quote: "In each case, call `deps.links.close` and `stopContainers` with the `engine` of `deps.hostOf` (SNP-41)."
- Problem: `deps.hostOf(hostId)` returns an `Outcome` and can give `failure` or `unknown`; the card does not say what `runForSnapshot` returns then, nor whether `snapshotRun` stays true.
- Options: (a) a `failure` or `unknown` of `hostOf` keeps `snapshotRun: true` and returns `unknown("no_answer", "The main container of the snapshot run possibly still runs.")`; (b) it returns the failure of `hostOf` and keeps `snapshotRun: true`.
- Proposal: a, because the card cannot know that the main container stopped when it cannot get the host, and the same sentence describes a stop whose answer is absent.
- Evidence: `LifecycleDeps.hostOf` in `src/controller/lifecycle/start.ts` returns `Outcome<LifecycleHost, string>`; step 7 gives this sentence only for a failure or unknown of `stopContainers`.
- Status: answered

Answer: a.

## Q-491 The message of failure("copy_failed", ...) for the savedWork write is not given

- Task: M3-S11-T09b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09b step 3
- Quote: "After a `success`, store `savedWork` with `valid: true`. If this write fails, return `failure(\"copy_failed\", ...)`."
- Problem: The card gives the reason `copy_failed` but no message, and `failure` requires one.
- Options: (a) `failure("copy_failed", <its message>)`, keeping the message of the store write; (b) one fixed message "The saved work could not be recorded in the store.".
- Proposal: a, because the store failure already has a message that names why the record was not saved, as other cards keep the message of a failed store transaction.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 3 of M3-S11-T09b; `src/shared/outcome.ts` requires `message`.
- Status: answered

Answer: a.

## Q-492 The message of failure("container_failed", ...) in endInterruptedRuns is not given

- Task: M3-S11-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T10 step 3
- Quote: "A `failure` of `stopContainers` gives `failure(\"container_failed\", ...)`, and `unknown` stays `unknown`. In the two cases, `snapshotRun` stays `true`."
- Problem: The card gives the reason `container_failed` but no message, and `failure` requires one.
- Options: (a) `failure("container_failed", <its message>)`, keeping the message of `stopContainers`; (b) one fixed message "The main container of the snapshot run could not be stopped.".
- Proposal: a, because `stopContainers` has the failure reason `still_running` and a message that names the container state.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 3 of M3-S11-T10; `src/shared/outcome.ts` requires `message`.
- Status: answered

Answer: a.

## Q-493 The lock sequence name of endInterruptedRuns is not given

- Task: M3-S11-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T10 step 2
- Quote: "it calls `stopContainers` in the lock of the workspace."
- Problem: `WorkspaceLocks.run` needs a sequence name, and `busy` returns that name; the card gives no name.
- Options: (a) `"snapshot_run"`; (b) `"snapshot"`; (c) `"reconcile"`.
- Proposal: a, because it names the snapshot run that the lock protects, and the other cards use the same style of name (`host_online`, `route`, `takeover`).
- Evidence: `src/controller/lifecycle/workspace-lock.ts` `run(workspaceId, sequence, work)`; Q-159 chose `host_online` for the same kind of missing lock name in onHostOnline.
- Status: answered

Answer: a.

## Q-494 The result of deps.hostOf in endInterruptedRuns is not given

- Task: M3-S11-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T10 steps 2 and 3
- Quote: "For each workspace record of the host with `snapshotRun: true` and no snapshot run in this process, it calls `stopContainers` in the lock of the workspace."
- Problem: `stopContainers` needs the engine of `deps.hostOf(record.hostId)`, which returns an `Outcome` and can give `failure` or `unknown`; the card gives no result for that case nor whether earlier workspaces keep their `snapshotRun` false.
- Options: (a) a `failure` of `hostOf` gives `failure("container_failed", <its message>)`, an `unknown` goes back unchanged, and `snapshotRun` stays `true`; (b) both give `unknown("no_answer", "The main container of the snapshot run possibly still runs.")` and `snapshotRun` stays `true`.
- Proposal: a, because it keeps the failure reason `container_failed` of the Gives signature and the cause of the host result, and stops the sequence before claiming that the container stopped.
- Evidence: `LifecycleDeps.hostOf` returns `Outcome<LifecycleHost, string>`; `endInterruptedRuns` returns `Outcome<string[], "container_failed">`.
- Status: answered

Answer: a, with one addition for steps 2 and 3: a workspace whose container does not stop does not hold up the others of the host. `endInterruptedRuns` does all of them and then gives the first `unknown` or `failure`.

## Q-495 The handling of a non-success result of endInterruptedRuns in host-events is not given

- Task: M3-S11-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T10 step 4
- Quote: "In `host-events.ts`, call `endInterruptedRuns` in `onHostOnline` and at each host check, before `reconcileHost`. A host that did not answer thus gets a new try at its next host check."
- Problem: Both callers return `Promise<void>`, and the card does not say whether a `failure` or `unknown` of `endInterruptedRuns` is logged, stops the host check, or is ignored before `reconcileHost`.
- Options: (a) await it and ignore a non-success result; continue with `reconcileHost`, with no log entry; (b) log a warn entry and continue; (c) stop the host check on a non-success.
- Proposal: a, because the card gives no log fields, and the mark stays true so the next host check tries again; the next card can add a log entry if needed.
- Evidence: `onHostOnline` and `ReconcileHost` return `Promise<void>` in `src/controller/lifecycle/host-events.ts`; step 4 names no log fields and no result handling.
- Status: answered

Answer: b. `host-events.ts` writes one `warn` entry with the workspace or the host and the message, in the same way as `logReplacementFailure`, and then continues with `reconcileHost`. A container that still runs after a snapshot must not stay without a trace. The next host check tries again.

## Q-496 Files does not name the earlier test files that must update a RemovalRecord

- Task: M3-S11-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T11 Files and step 1
- Quote: "Files: change `src/shared/records/runs.ts`; change `src/controller/caller.ts`; create `src/controller/snapshot/removal-record.ts`; create `src/controller/snapshot/removal-record.test.ts`" / "In the earlier tests that make such a record, correct only the values of these fields."
- Problem: Changing `RemovalRecord` to require `mirror` and to hold `OmittedItem[]` in `omitted` breaks five earlier test files that construct this record with `omitted: []` or strings and without `mirror`: `src/controller/data-model/missing-references.test.ts`, `src/controller/data-model/remove-others.test.ts`, `src/controller/data-model/remove.test.ts`, `src/controller/data-model/workspace-records.test.ts` and `src/controller/diagnostics/failed-starts.test.ts`. None of them is in Files.
- Options: (a) add these five files to Files, only to add `mirror` and change the type of `omitted` (and the sample values in `workspace-records.test.ts`) in the records that they construct; (b) another owner decision.
- Proposal: a, because TypeScript checks these test fixtures, and the card already asks for only the values of these fields to change.
- Evidence: `grep -rn "omitted: \\[\\]" src` finds those five test files; `src/shared/records/runs.ts` has `mirror` and `omitted: z.array(z.string())` now.
- Status: answered

Answer: a. The rule of Q-44: only the values of the test records change.

## Q-497 The action text that deleteRemoval gives to onlyPerson is not given

- Task: M3-S11-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12 step 3
- Quote: "It calls `onlyPerson` first, thus an agent, an orchestrator and an automatic operation get `failure(\"person_only\", ...)` before a read of the mirror (SNP-63)."
- Problem: `onlyPerson` builds the message `Only a person can ${action}.` and the card does not give the `action` text.
- Options: (a) `action` is `"delete saved work"`, giving `Only a person can delete saved work.`; (b) `action` is `"delete a removal record"`.
- Proposal: a, because SNP-63 and the reason of this check are about the deletion of saved work.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for step 3 of M3-S11-T12; `src/controller/caller.ts` line 11 has `failure("person_only", \`Only a person can ${action}.\`)`.
- Status: answered

Answer: a.

## Q-498 The mapping of the results of deleteRemovalRecord to the reasons of deleteRemoval is not given

- Task: M3-S11-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12 step 4
- Quote: "It calls `deleteRemovalRecord` with `work`, and `loss` as `lossConfirmed`. Its function `deleteSavedWork` deletes all references below `refs/manamurl/<id>/` in one `git update-ref --stdin` transaction with `runGit`. The record goes away only after this `success`."
- Problem: `deleteRemovalRecord` gives `failure("absent", ...)` for a missing record and gives a store failure as its own reason; `runGit` can give `failure` `git_refused` or `git_absent`, or `unknown`. The card's Gives has `not_found`, `not_saved` and `git_refused` with no rule or messages for these results.
- Options: (a) `absent` gives `failure("not_found", "There is no removal <workspaceId>.")`; `loss_not_confirmed` keeps its failure and message; a failure of `deleteSavedWork` or a store failure gives `failure("git_refused", "The saved work could not be deleted.", <its message>)` for the git reasons and `failure("not_saved", <its message>)` for a store failure; an `unknown` goes back unchanged; (b) another exact mapping and messages.
- Proposal: a, because the Gives reasons match those three cases, and the git failure text stays in `externalText` while the message names the saved work.
- Evidence: `src/controller/data-model/remove-others.ts` lines 148-176 return `failure("absent", ...)`, `failure("loss_not_confirmed", ...)`, the result of `deleteSavedWork`, or the result of `store.transact`; `src/controller/git-flow/run-git.ts` has `GitRefusal = "git_refused" | "git_absent"` and unknown causes.
- Status: answered

Answer: a.

## Q-499 runWithAnswer has no message texts for not_found and timeout

- Task: M3-S11-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12 step 5
- Quote: "An absent program gives `not_found`, `timeoutMs` (default 30000) gives `unknown(\"timeout\")`."
- Problem: Both results need a message, and the card gives neither.
- Options: (a) `failure("not_found", "The program <name> does not exist.")` and `unknown("timeout", "<name> did not end in <timeoutMs> ms.")`, as `runProgram` of `src/testing/run-program.ts` gives; (b) another exact pair.
- Proposal: a, because `runWithAnswer` is a test helper next to `runProgram` and the two tests can assert the same sentences; the program name is `argv[0]`.
- Evidence: `src/shared/outcome.ts` requires a message; `src/testing/run-program.ts` lines 27 and 51 give exactly those two messages.
- Status: answered

Answer: a.

## Q-500 The `what` sentences of removal.list, removal.delete and workspace.fromRemoval are not given

- Task: M3-S11-T12b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12b step 1
- Quote: "In `src/shared/api/removals.ts`, define the three methods of `Gives` with `defineMethod`. The classes are `read` for `removal.list`, `record` for `removal.delete` and `host` for `workspace.fromRemoval`."
- Problem: `MethodDefinition` requires `what: string`, one sentence for a failure, and the card gives no `what` for any of the three methods.
- Options: (a) `removal.list`: "The removal records could not be listed."; `removal.delete`: "The removal record could not be deleted."; `workspace.fromRemoval`: "The workspace could not be made from the saved work."; (b) another set of sentences.
- Proposal: a, because each sentence names the action of the method that failed, as the example `The workspace did not stop.` in M3-S1-T03 does.
- Evidence: `src/shared/api/method.ts` (M3-S1-T03) has `MethodDefinition = { name; class; params; result; what }`; step 1 names only the classes.
- Status: answered

Answer: a.

## Q-501 The effect of removal.delete has no rule for its reference names, its ref source or an absent record

- Task: M3-S11-T12b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12b step 3
- Quote: "The effect has one item `{ kind: \"removal\", id, name, action: \"delete\" }`. With `work: true`, it also has one item `{ kind: \"reference\", id: <reference>, name: <reference>, action: \"delete\" }` for each git reference below the prefix."
- Problem: The card does not give the text of `<reference>` (the full `refs/manamurl/<id>/<name>` or the short `<name>`), does not name the helper that lists the references in the mirror (`runGit` and `controllerFiles` are not in Uses), and does not say the result of the effect read when the removal record or its project is absent.
- Options: (a) `<reference>` is the full reference name `refs/manamurl/<id>/<name>`; the read uses `runGit` and `controllerFiles` in the mirror of the record project; an absent removal record gives `failure("object-not-known", "There is no removal record <id>.")`; (b) `<reference>` is the short name below the prefix and an absent record gives an empty effect.
- Proposal: a, because the full reference is what the person or a later command deletes, and `showEffect` prints `<action>: <kind> <name>` where the full reference is unambiguous.
- Evidence: `src/shared/effect.ts` `EffectItem` has `id` and `name` as text; `T12b` Uses has no `runGit` or `controllerFiles`; step 4 only says the handler maps `not_found` of `deleteRemoval`.
- Status: answered

Answer: a.

## Q-502 The failure result of `removed rm` for an absent or ambiguous name is not given

- Task: M3-S11-T12c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12c step 4
- Quote: "`manamurl removed rm <workspace> [--work]` finds the removal record with `selectWorkspace` on the names of `removal.list`. If more than one record has the name, it prints each one with its time and its identifier and ends with a failure."
- Problem: The card gives no output or failure text for an absent name, no failure text for the ambiguous case after the list of records, and no output format for the lines with time and identifier.
- Options: (a) an absent name returns `selectionFailure("workspace", outcome)` of `selectWorkspace` (message `No workspace has the name <name>.`); for an ambiguous name print one line `<at in ISO UTC> <id> <name>` for each matching record, then return `selectionFailure("workspace", outcome)` (message `More than one agrees: <names with commas>.`); (b) another exact pair of outputs and texts.
- Proposal: a, because it uses the selection helper of M3-S2-T05 and its existing messages, and the extra lines tell the person which identifier to type.
- Evidence: `selectWorkspace` in M3-S2-T05 gives `absent` with `No workspace has the name <name>.` and `ambiguous` with `More than one agrees: <names with commas>.`; `selectionFailure` makes a `commandFailure` with `object-not-known`.
- Status: answered

Answer: a.

## Q-503 The summary and option help texts of `removed` and `removed rm` are not given

- Task: M3-S11-T12c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12c step 1
- Quote: "In `removed.ts`, export `REMOVED_COMMANDS` with `removed` and `removed rm`, and add the list to `COMMANDS` in `src/cli/command.ts`."
- Problem: `CommandSpec` requires a `summary` and each `OptionSpec` a `help` text, and the card gives neither for the two commands.
- Options: (a) summary of `removed`: "Lists the removal records with the location and the size of the saved work."; summary of `removed rm`: "Deletes a removal record. With `--work`, also deletes its saved work."; help of `--work`: "Also delete the saved work."; (b) another set of texts.
- Proposal: a, because the two summaries are the descriptions of the two rows of section 4 of `docs/specs/interfaces/command-line.md`, and the help repeats the condition of `--work`.
- Evidence: `docs/specs/interfaces/command-line.md` lines 314-316; `CommandSpec` and `OptionSpec` in M3-S2-T01 have `summary` and `help` as required strings.
- Status: answered

Answer: a.

## Q-504 The failure messages of not_empty and bad_report in recoverWork are not given

- Task: M3-S11-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T13 steps 1 and 6
- Quote: "Refuse a repository that has files other than `.git` with `failure(\"not_empty\", ...)`." / "an absolute path, a part `..` or `.git`, or a parent that is a symbolic link gives `failure(\"bad_report\", ...)`."
- Problem: The card gives the two reasons but no message for either, and `failure` requires one; Q-48 gives a bad_report sentence for an engine report, not for a snapshot report.
- Options: (a) `failure("not_empty", "The repository is not empty.")` and `failure("bad_report", "The report of the snapshot is not valid.")`; (b) another exact pair.
- Proposal: a, because each sentence names the refused condition, and the snapshot report is not an engine report.
- Evidence: `plan.py check --warnings` reports WARNING [failure-text] for steps 1 and 6 of M3-S11-T13; `src/shared/outcome.ts` requires `message`.
- Status: answered

Answer: a.

## Q-505 The refspec for a nested recovery and the rule for an empty nested path are not given

- Task: M3-S11-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T13 steps 1 and 6
- Quote: "Each commit of `report.refs` is already in the repository below `RECOVERY_REFS<name>`, and each one of a nested report below `RECOVERY_REFS` + `nested/<number>/<name>`." / "fetch `RECOVERY_REFS` + `nested/<number>/*` from `repo`, and call `recoverWork` there with its report"
- Problem: `recoverWork` of a nested repository looks for its references below `RECOVERY_REFS<name>`, but the parent has them below `RECOVERY_REFS nested/<number>/<name>`; the card gives no destination for the fetch. It also does not say whether an empty nested path is refused with `bad_report` as in M3-S11-T07b.
- Options: (a) fetch into the nested repository with `+refs/manamurl/recovery/nested/<number>/*:refs/manamurl/recovery/*`; an empty nested path gives `failure("bad_report", "The report of the snapshot is not valid.")`; (b) another refspec and rule.
- Proposal: a, because `recoverWork` then finds its own references at the one location that step 1 gives, and M3-S11-T07b already refuses an empty path from the agent.
- Evidence: step 1 names `RECOVERY_REFS<name>` for `report.refs`; step 6 gives no `:refs/...` destination; T07b step 1 refuses an empty path.
- Status: answered

Answer: a.

## Q-506 The supervisor handler drops prepare and recovery, and supervisor.ts is not in Files

- Task: M3-S11-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14 Files and step 1
- Quote: "Files: change `src/shared/link/catalog.ts`; change `src/supervisor/repository-init.ts`; change `src/supervisor/repository-init.test.ts`" / "add the optional fields `prepare` and `recovery` to `RepositoryInit`, thus to the parameters of the row `repo.init`."
- Problem: The `repo.init` handler in `src/supervisor/supervisor.ts` builds a new `RepositoryInit` with only `branch`, `base`, `mainBranch`, `authorName` and `authorEmail`; without a change there, the new `prepare` and `recovery` values are dropped before `initRepository` receives them. `supervisor.ts` is not in Files.
- Options: (a) add `src/supervisor/supervisor.ts` to Files and copy `prepare` and `recovery` when present into the `input` of `repo.init`; (b) another owner decision.
- Proposal: a, because the link request cannot reach `initRepository` otherwise, and the card's tests do not cover the link path.
- Evidence: `src/supervisor/supervisor.ts` lines 529-540 build `input` from `params` without `prepare` or `recovery`.
- Status: answered

Answer: a.

## Q-507 The Acceptance count of T14 is 9, but the file has 7 tests and the card adds 3

- Task: M3-S11-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14 Acceptance
- Quote: "Expected: `9 pass`, `0 fail`; exit code 0."
- Problem: `src/supervisor/repository-init.test.ts` has 7 tests, and the table of T14 adds 3 tests to that file; the Done when line requires the 7 earlier tests to stay, so the count is 10.
- Options: (a) change the expected count to `10 pass`; (b) another owner decision about a test to remove.
- Proposal: a, because all 7 existing tests stay and the card adds 3 rows.
- Evidence: `grep -n '^test(' src/supervisor/repository-init.test.ts` prints 7 tests; the Tests table of M3-S11-T14 has 3 rows in that file.
- Status: answered

Answer: a. The rule of Q-206: `0 fail` and each test of the card decide.

## Q-508 The failure messages and the mapping of createFromRemoval are not given

- Task: M3-S11-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14b steps 2 and 3
- Quote: "An absent removal record gives `not_found`, one without `saved` or `report` gives `no_saved_work`, and an absent project gives `project_absent`. No record is made in these cases."
- Problem: The card gives the reasons but no messages for them and no result for a failure or unknown of `createWorkspace`.
- Options: (a) `not_found`: `failure("not_found", "There is no removal record <removedId>.")`; `no_saved_work`: `failure("no_saved_work", "The removed workspace <name> has no saved work.")`; `project_absent`: `failure("project_absent", "There is no project <projectId>.")`; a failure of `createWorkspace` gives `failure("start_failed", <its message>)` and an unknown stays an unknown; (b) another exact set and mapping.
- Proposal: a, because `no_saved_work` is the same sentence that M3-S11-T14c step 2 uses, `project_absent` is the sentence of `start-steps.ts` and `create-workspace.ts`, and the start failure keeps its cause.
- Evidence: `src/supervisor` and `src/controller/lifecycle/start-steps.ts` use `There is no project <projectId>.`; `src/shared/outcome.ts` requires `message`.
- Status: answered

Answer: a.

## Q-509 The default host of createFromRemoval when the host of the removal record is not online is not given

- Task: M3-S11-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14b step 3
- Quote: "The default host is the host of the removal record, if it is there and `online`."
- Problem: `createWorkspace` needs a `hostId`, and the input `hostId` is optional; the card does not say what happens when the removed workspace host is not online or cannot be read.
- Options: (a) when the input has no `hostId`, read `deps.hostOf(record.hostId)`; only a success with state `online` uses that host, and any other result gives `failure("start_failed", "The host of the removed workspace is not online.")`; (b) use the host `local` in that case.
- Proposal: a, because a recovery of a workspace of an offline host cannot start there, and the card gives no rule to move it to another host.
- Evidence: `CreateInput` has required `hostId: string` in `src/controller/lifecycle/create-workspace.ts`; `LifecycleDeps.hostOf` returns `Outcome<LifecycleHost, string>`; the step says only "if it is there and online".
- Status: answered

Answer: a, only for an absent `hostId`. The message is `The host of the removed workspace is not online. Select a different host.` A `hostId` of the person is always used.

## Q-510 The failure messages of sendRecovery are not given

- Task: M3-S11-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14b steps 5 and 7
- Quote: "A `failure` of a send gives `send_failed`, one of the request gives `recovery_failed`, and `unknown` stays `unknown`."
- Problem: The card gives no message for `send_failed` or `recovery_failed`, and it does not say whether an empty `report.lfs` list is still passed to `sendLfsObjects` or how a failure of `sendLfsObjects` is mapped.
- Options: (a) a failure of `enginePush` or `sendLfsObjects` gives `failure("send_failed", <its message>)`; a failure of either `repo.init` request gives `failure("recovery_failed", <its message>)`; an unknown stays unchanged; `sendLfsObjects` is called with an empty list and returns success; (b) another exact mapping and messages.
- Proposal: a, because the messages of the inner calls already say what failed, and the reason of the Gives entry names whether the copy or the repository request failed.
- Evidence: `sendRecovery` in Gives has the reasons `send_failed` and `recovery_failed`; `src/shared/outcome.ts` requires `message`; step 7 names no message.
- Status: answered

Answer: a.

## Q-511 workspace.fromRemoval has fewer parameters than table 20 of Server interface

- Task: M3-S11-T12b
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T12b Gives and docs/specs/interfaces/server-interface.md table 20 row `workspace.fromRemoval`
- Quote: Gives: "`workspace.fromRemoval({ removedId: string; prompt?: string; name?: string; hostId?: string; harness?: string; model?: string }): Workspace`"; table 20: "The parameters of `workspace.create` without `projectId` and `base`, and `removedId: Id`."
- Problem: `workspace.create` also has `template?`, `nested?`, `egress?`, `limits?` and `skills?`; the Gives of T12b lists only six parameters, and the input of `createFromRemoval` in T14b has only five of them.
- Options: (a) add the missing optional fields to `workspace.fromRemoval`, `createFromRemoval` and the handler; (b) accept only the six fields of Gives as an addition to the specification and record that in the spec gap.
- Proposal: a, because table 20 explicitly gives all parameters of `workspace.create` without `projectId` and `base`; a test with `--template` or `--skills` must not have its field dropped silently.
- Evidence: `docs/specs/interfaces/server-interface.md` lines 721-723; `M3-S11-T12b` Gives; `M3-S11-T14b` Gives `createFromRemoval`.
- Status: answered

Answer: a, for the fields that `workspace.create` has at that time (M3-S2-T08: `nested`, `egress` and `limits`). `template` and `skills` come to the two methods with the cards that add them to `workspace.create`.

## Q-512 The workspace.fromRemoval handler needs workspaceObject and viewsOf, but Uses is full

- Task: M3-S11-T14c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14c step 1 and Uses
- Quote: "It calls `createFromRemoval` with the prompt as `taskPrompt` and answers with the workspace when its record is in the store."
- Problem: The answer type is `Workspace` of table 16, which M3-S1-T10 builds with `workspaceObject(controller, view)` from a view of `viewsOf(controller)`. Neither `workspaceObject` nor `viewsOf` is in Uses, and Uses already has 12 entries, the maximum.
- Options: (a) add `workspaceObject` (M3-S1-T10) and `viewsOf` (M3-S1-T08b) to Uses and allow the card to list 14 names, or let `createFromRemoval` return the view; (b) another owner decision.
- Proposal: a with an owner change to the limit, because the handler cannot make a valid `Workspace` without the shared builder, and dropping other Uses entries would hide names that the test and the handler need.
- Evidence: `M3-S11-T14c` Uses has 12 entries; `docs/build/tools/plan.py` MAX_NAMES = 12; M3-S1-T10 Gives `workspaceObject(controller, view)`.
- Status: answered

Answer: The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission. This applies to `workspaceObject` and `viewsOf`.

## Q-513 The value of taskPrompt when workspace.fromRemoval has no prompt is not given

- Task: M3-S11-T14c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14c step 1
- Quote: "It calls `createFromRemoval` with the prompt as `taskPrompt` and answers with the workspace when its record is in the store."
- Problem: `workspace.fromRemoval` has `prompt?: string`, but `createFromRemoval` needs `taskPrompt: string`; the card gives no value for an absent prompt.
- Options: (a) `params.prompt ?? ""`; (b) an absent prompt gives `failure("parameter-not-valid", "The method workspace.fromRemoval needs a task prompt.")`.
- Proposal: b, because table 20 says the method takes a task prompt, and an empty task would start an agent with no task.
- Evidence: `docs/specs/interfaces/server-interface.md` table 20 row `workspace.fromRemoval`; Gives of T12b has `prompt?: string`; Gives of T14b has `taskPrompt: string`.
- Status: answered

Answer: b.

## Q-514 The failure result of `new --from-removed` for an absent or ambiguous name is not given

- Task: M3-S11-T14c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T14c step 4
- Quote: "Find the removal record in the answer of `removal.list` by its identifier or its full name. If more than one record has the name, print each one with its time and its identifier, end with a failure and start nothing."
- Problem: The card gives no output or failure text for an absent record, no failure text for the ambiguous case, and no format for the lines with time and identifier.
- Options: (a) same rule as question 22: absent gives `selectionFailure("workspace", outcome)` with `No workspace has the name <name>.`; ambiguous prints one line `<at in ISO UTC> <id> <name>` for each matching record and then `selectionFailure("workspace", outcome)` with `More than one agrees: <names with commas>.`; (b) another exact rule.
- Proposal: a, because `new --from-removed` selects by the same name and uses the same `selectWorkspace` helper as `removed rm`, and the lines tell the person which identifier to use.
- Evidence: `selectWorkspace` and `selectionFailure` in M3-S2-T05; T14c Uses includes `runCli` but not `selectWorkspace`, so the CLI can also reuse it by adding it to Uses.
- Status: answered

Answer: a.

## Q-515 The demonstration calls controller functions after the command line exists

- Task: M3-S11-T15
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T15 step 1 and Done when, and docs/build/conventions.md section 8
- Quote: conventions 8: "Before the command line exists (M3-S2), a demonstration calls the controller functions. From M3-S2 on, a demonstration uses the `manamurl` command."; T15 Done when: "The script calls a controller function only for `saveWork`, `makeRemovalRecord` and `removeWorkspaceRecords`. M3-S12 gives the command for them."
- Problem: T15 is after M3-S2 and calls three controller functions because no command exists for them before M3-S12, while section 8 forbids controller calls after M3-S2.
- Options: (a) keep these three controller calls as the card says and treat them as an exception in the card until M3-S12 adds the commands; (b) do not write a controller call and leave these steps out until M3-S12.
- Proposal: a, because the demonstration must show the snapshot, its removal record and its recovery in this sprint, and the three functions have no command until M3-S12.
- Evidence: `docs/build/conventions.md` line 396-397; T15 Done when line; `M3-S12` adds the commands.
- Status: answered

Answer: a.

## Q-516 The demonstration has no helper or rule for its cleanup label and for git commands in the new workspace

- Task: M3-S11-T15
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T15 steps 3, 6 and 7
- Quote: "Print `result: incomplete`, the omitted item `locked`, and the lines of `git for-each-ref refs/manamurl/<id>/`." / "wait for `running`, and print `git status --porcelain` and `git stash list` of the new workspace." / "Remove all engine objects with the controller label of the demonstration, also after a failure."
- Problem: The card names git commands in the mirror and in the new workspace and a "controller label of the demonstration" but no helper to run them or to select the objects; Uses has no `runProgram`, `workspaceNames` or label predicate, and data model table 1 has no controller label, only `manamurl.managed`, `manamurl.workspace` and `manamurl.project`.
- Options: (a) add `runProgram` and `workspaceNames` to Uses (or use `Bun.spawn` with the engine program), run the git commands with `runProgram`, and remove the objects with the labels `manamurl.managed=1` plus the project and workspace identifiers of the demonstration; (b) another owner decision.
- Proposal: a, because those are the existing labels of table 1 of Data model and the helpers of the tools; the cleanup removes only the objects of this demonstration.
- Evidence: `docs/specs/interfaces/data-model.md` lines 437-439; T15 Uses has 11 entries and no `runProgram` or `workspaceNames`; step 7 says "controller label".
- Status: answered

Answer: a. The script removes only the objects with the identifiers of its own workspaces and its own project. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-517 T09b changes runForSnapshot but snapshot-run.ts is not in Files

- Task: M3-S11-T09b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-11.md M3-S11-T09b Files and step 6
- Quote: "Files: change `src/shared/records/projects.ts`; change `src/controller/snapshot/save-work.ts`; change `src/controller/lifecycle/start.ts`; change `src/controller/snapshot/snapshot-run.test.ts`; create `tests/e2e/snapshot-run.test.ts`" / "`runForSnapshot` sets `savedWork.valid` to `false` in the write that sets `snapshotRun`."
- Problem: `runForSnapshot` is in `src/controller/snapshot/snapshot-run.ts`, which T09 creates and T10 changes, and that file is not in the Files of T09b. The write that sets `snapshotRun` must be changed there.
- Options: (a) add `src/controller/snapshot/snapshot-run.ts` to Files of T09b; (b) another owner decision.
- Proposal: a, because the step names a change of `runForSnapshot`, and no other file holds that function.
- Evidence: T09 Gives `runForSnapshot` in `src/controller/snapshot/snapshot-run.ts`; T10 Files changes the same file; T09b Files omits it.
- Status: answered

Answer: a.

## Q-518 The different-label removal message and next step conflict with the removal helper and Outcome

- Task: M3-S16-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T02 step 3 and test `DAT-23: a volume with a different label gives one message`; src/controller/containers/remove-object.ts; src/shared/outcome.ts
- Quote: "In `delete-objects.ts`, the failure for a different label has the message `<object> has a different label: <label>. Manamurl did not remove it.` and the next step `Examine the object with the engine. Then remove the workspace again.` Return it one time, also if two objects have a different label: name each of them."
- Problem: M2-S1-T11 and Q-28 already fix the labels-differ message as `<name>: the label <key> is <value> and not <expected>. Examine the object and remove it with the engine if you do not need it.`, and an `Outcome` failure has no field for a next step. The test also asks for a non-empty next step and for `present()` problems, but no problem key, error body, or exact text for two objects is given, and the `deleteWorkspaceObjects` Gives result has only the reason `objects_stay`.
- Options: (a) keep the message of `labelDifference` from Q-28 and M2-S1-T11, return it once for the first object, and get the next step from the server error code `engine-refused` (M3-S1-T04 `NEXT_STEP`); the test checks the server error, not a problem (b) change `delete-objects.ts` to inspect every object first, compose one message naming all objects in a fixed separator, and raise one problem with a named key and the new next text
- Proposal: a, because the source and the earlier answer already decide the message, and T02 Files cannot change `remove-object.ts`, the API type or the problem records; if the test really needs separate error-body fields, (b) needs a named problem key and a separator added to the card.
- Evidence: src/controller/containers/remove-object.ts `labelDifference`; docs/build/questions.md Q-28; docs/build/m3-agent/sprint-12.md M3-S12-T01 step 6; `Outcome` in src/shared/outcome.ts has only `reason`, `message`, `externalText`.
- Status: answered

Answer: a. If more than one object has a different label, the failure has the message of each one, with a space between them, and comes one time. T02 does not change `remove-object.ts`. The test `DAT-23` compares with these messages, and with the next step of the server for the code of the failure.

## Q-519 `Nothing was saved: <failure>` has no source field in Removal

- Task: M3-S16-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T03 step 4 and test `CLI-54 CLI-19: the confirmed loss is in the record and in the output`; docs/specs/interfaces/server-interface.md table 16 row `Removal`
- Quote: "For a removal without saved work it prints `Nothing was saved: <failure>` in their place."
- Problem: The API `Removal` type of table 16 has no `failure`, `confirmedLoss` or `report` field: it has only `saved?`, `omitted`, `lossConfirmed` and the other row fields. The removal record keeps `confirmedLoss` and `report`, but M3-S11-T11 does not change `src/shared/api/workspaces.ts` and T03 Files changes only `remove.ts` and its tests, so `remove.ts` has no value to print after `Nothing was saved: `.
- Options: (a) make `removalAnswer` include `confirmedLoss?: Text` in `Removal` (update the type/schema of M3-S2-T11 and table 16, and M3-S11-T11), and T03 prints `confirmedLoss` as `<failure>`; an absent value prints the empty text (b) move the text into the removal record's `why` field and print `why`
- Proposal: a, because M3-S12-T01b step 7 and M3-S11-T11 step 4 put the failure text in `confirmedLoss` (the spec-gap row for M3-S11-T11 adds it to the removal record), and `why` is the separate removal reason.
- Evidence: docs/specs/interfaces/server-interface.md line 654 (fields of `Removal`); docs/build/m3-agent/sprint-11.md M3-S11-T11 step 4; docs/build/spec-gaps.md row "Mirror and report in a removal record".
- Status: answered

Answer: a. T03 can change `src/shared/api/workspaces.ts` and `src/controller/snapshot/removal-record.ts` with its test: `Removal` gets the optional field `confirmedLoss` (addition to the specification). Without a text, the line is `Nothing was saved.`

## Q-520 The Git LFS reader parameter has no function or file in the card

- Task: M3-S16-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T04 step 2, Files and tests LNK-41; M3-S11-T01 `SnapshotOptions`; M3-S11-T08 `listLfsData`
- Quote: "Give the function that reads the data of a Git LFS file as a parameter with the product function as its default, so that a test can make it slow. It gives its bytes in pieces of at most 8388608 bytes, and each piece counts as progress."
- Problem: The card does not name the function or the file that owns it, and Files lists only `src/supervisor/snapshot/snapshot-request.ts`. The given snapshot code has only `takeSnapshot` with `onProgress` and a `take` parameter in `makeSnapshotHandler`; `listLfsData` only reads pointers, and the controller's `copyLfsObjects` is not in supervisor snapshot. The slow-snapshot test expects a real snapshot of 40 LFS files to take 20 minutes of the clock, so it is not clear which product function reads those bytes.
- Options: (a) name a new optional reader parameter on `takeSnapshot`/`SnapshotOptions` (default reads each `.git/lfs/objects` file in pieces of at most 8388608 bytes and reports progress), and add `src/supervisor/snapshot/snapshot.ts` to Files (b) keep Files and use the existing `take` parameter of `makeSnapshotHandler` with a test function that reads the 40 files and advances the clock, so no product reader is added
- Proposal: a, because step 2 asks for a product function as the default and LNK-41 is about the real snapshot, but the card must name the function and include its file; if only the progress handler is the subject, b is smaller.
- Evidence: docs/build/m3-agent/sprint-11.md M3-S11-T01 `SnapshotOptions` and M3-S11-T02 `makeSnapshotHandler`; M3-S11-T08 step 1; docs/build/m3-agent/sprint-16.md T04 Files.
- Status: answered

Answer: b. The supervisor does not read the data of the Git LFS files in a snapshot: the controller copies it afterwards (M3-S11-T08b). A product function that only reads the data to make progress would be work without a use. The test gives `makeSnapshotHandler` a `take` that reads 40 files in pieces of at most 8388608 bytes, calls `onProgress` for each piece and advances the clock. The product still counts each piece that it reads as progress.

## Q-521 T08 step 1 lacks the controller, settings, approval and image-build names

- Task: M3-S16-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T08 step 1, Files and Uses; M3-S6-T09 `addException`; M3-S6-T11 `selectVersion`; M3-S6-T02 `SCRIPTED_PACKAGE`; M3-S6-T05b `ensureVersionImages`
- Quote: "In the end-to-end test, start `startRegistryServer`, publish the version `1.0.0` with `publishScriptedHarness`, and set `build.registry` to its address and `build.network` to `host`. Approve the version with an exception of a person, and build the image through `selectVersion`."
- Problem: The test has no controller, no way to set the global settings, no way to register the `scripted-package` harness definition, no person call to approve an exception, and no image function for the `SelectionDeps` of `selectVersion`. None of those helpers is in Uses or named in a step, and Files adds only tests.
- Options: (a) add to Uses `serveTarget`, `SCRIPTED_PACKAGE`, `Controller.settings`, `addException`, `ensureVersionImages` and `Controller.versionImages`, write the `SCRIPTED_PACKAGE` definition to the target's `harnesses.json` before `serveTarget`, set the two settings, call `addException` for 1.0.0 and wait for its approval before `selectVersion` (b) use `openE2eLifecycle` with changed `parts.images` and give the test its own controller/exception path
- Proposal: a, because those are the existing names of M3-S6, M3-S7 and M3-S9 and the test stays on the real target; it uses all 12 Uses slots of the card.
- Evidence: M3-S6-T11 `SelectionDeps`; M3-S6-T05b `ensureVersionImages`; M3-S6-T09 `addException`; M3-S6-T02 `SCRIPTED_PACKAGE`; M3-S9-T01b `serveTarget`; current T08 Uses has 6 entries.
- Status: answered

Answer: a. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-522 The build has no host-entry option for the IMG-16 block

- Task: M3-S16-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T08 step 3; src/controller/images/build.ts `ImageDefinition` and `buildImage`; M1-S3-T01
- Quote: "For IMG-16, add the names `registry.npmjs.org` and `registry.yarnpkg.com` with the address 127.0.0.1 to the build with the option for a host entry of the engine. A download from the public registry thus fails."
- Problem: `ImageDefinition` and `buildImage` have no field or option for a host entry, and no step names one; the engine build arguments are assembled in `src/controller/images/build.ts`, which is not in T08 Files. The card changes only test files, so the product cannot receive `--add-host` for those two names.
- Options: (a) add `hosts?: Readonly<Record<string, string>>` to `ImageDefinition`, emit `--add-host` in `buildImage` for both engines, and add `src/controller/images/build.ts` (and `build.test.ts` if needed) to T08 Files (b) leave product code unchanged and make the test use a wrapper engine program that adds the host entries to build calls
- Proposal: a, because IMG-16's verification requires blocking the public registry for the product build, and `buildImage` is the one place that composes the engine build command.
- Evidence: src/controller/images/build.ts lines 16-20 and 58-76 have no host-entry field or argument.
- Status: answered

Answer: b. The product gets no option that only a test uses. The test puts a small program in the place of the engine program of the target: for `build` it adds the two `--add-host` options, and it gives all other arguments on without a change. The test makes sure that the block works: with it, a download of `registry.npmjs.org` in a build fails.

## Q-523 No product function checks a stored lock file for a missing integrity value before a build

- Task: M3-S16-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T08 test `TST-51: a lock file without an integrity value builds no image`; M3-S6-T05 `resolvePackageLock`; M3-S6-T05b `harnessImageDefinition`; M3-S6-T05b `ensureVersionImages`
- Quote: "A package of the version record whose lock text has one package without `integrity` gives a `failure`, and the test engine got no `build`."
- Problem: `harnessImageDefinition` is a pure function returning an `ImageDefinition`; `resolvePackageLock` returns an existing `lock` text without reading it; `ensureVersionImages` passes the lock to the builder and would send a `build` command. No function named by the card or any giving card parses the stored lock and refuses a package without `integrity` before `build`, and T08 Files contains only test files.
- Options: (a) add a lock check in `ensureVersionImages` (or in `resolvePackageLock` when `lock` is already stored) that parses `packages` and returns a failure naming the package before `builder.ensure`; add `src/controller/images/image-set.ts` or `src/controller/harnesses/package-lock.ts` to T08 Files (b) move this test to the card that owns lock integrity validation and check the parser there
- Proposal: a, because TST-51 requires each image definition to check its downloads, and the test asserts the engine got no `build` command; the validation must run before `builder.ensure`.
- Evidence: M3-S6-T05 step 1 returns an existing `lock`; M3-S6-T05b step 5 calls `ensureWorkspaceImages` without validating `lock`; T08 Files lists no product file.
- Status: answered

Answer: a. The check is one function in `src/controller/harnesses/package-lock.ts`, which `resolvePackageLock` (M3-S6-T05 step 4) and `ensureVersionImages` use, the second one before each build with a stored lock file. The result is `integrity_changed`. T08 can change `package-lock.ts` and `version-image.ts` and their tests.

## Q-524 T08b tests need container and controller helpers not in Uses

- Task: M3-S16-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T08b steps 3 and 4, tests AST-28 and HRN-6; M3-S6-T07 `startTestContainer`; M3-S6-T05b `buildStartCommand`; M3-S1-T08b `startTestController`
- Quote: "Start this harness in a test container with the arguments and the environment of `buildStartCommand`, and with the test server as its package registry."
- Problem: The card's Uses has no `startTestContainer`, no controller with `harnesses`/`versionSchedule`, no `HostEngine` builder or host facts for the test container, and no way to see the recorded `term.open` requests for AST-28. It also has only 3 free Uses slots, which are not enough for the existing helper names.
- Options: (a) add `startTestContainer`, `openHostEngine`, `readEngineFacts`, `startTestController` and `startTestSupervisor` to Uses (or replace existing test-only entries) and state the exact HarnessTestContext values for the target (b) use `serveTarget`/`startScriptedWorkspace` and a real workspace for HRN-6, and a bench for AST-28, adding those helpers instead
- Proposal: a, because the test needs the real test container for HRN-6 and the link requests for AST-28; the exact context fields should be named in step 4.
- Evidence: current T08b Uses has 9 entries; M3-S6-T07 step 3 `startTestContainer`; M3-S1-T08b `startTestController`; M3-S6-T11b `term.open` `statusTested` field.
- Status: answered

Answer: a. The context has the values of `src/testing/harness-e2e.ts` (Q-390). The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-525 `setLastGood` has no behavior when the host version record is absent

- Task: M3-S16-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T09 step 1, step 3 and test `IMG-36: only a start that reaches running sets the image`; src/shared/records/hosts.ts `HarnessOnHostRecord`
- Quote: "In `keep-rules.ts`, export `setLastGood`. It writes the image name into the host version record of the harness (table 2 of Data model, row \"Harness version on a host\") of `harnessOnHostKind` as `lastGoodImage`."
- Problem: The card does not say what `setLastGood` does when `harnessOnHostKind` has no record for the host and harness. A bench start with the default harness may have no such record because no version was selected, yet the test says a start to `running` with image `a` sets `lastGood` to `a`. The required `versions` field of the record would also have to be chosen.
- Options: (a) on an absent record, put a new record `{ hostId, harness, versions: [], lastGoodImage: imageName }` and return `success` (b) on an absent record return `failure("store_failed", ...)` and seed the host version record in the bench test before the start
- Proposal: a, because IMG-36 says the image that started a workspace is the last good image, and a harness without a package version has no harness-version record yet; `versions: []` states that no version is known there.
- Evidence: `harnessOnHostSchema` in src/shared/records/hosts.ts requires `hostId`, `harness`, `versions`; M3-S6-T11 only writes that record when `selectVersion` has a current version; T09 test uses `makeLifecycleBench` and `startWorkspace`.
- Status: answered

Answer: a.

## Q-526 T09 end-to-end test lacks the controller, approval and failing-1.3.0 setup

- Task: M3-S16-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T09 step 5 and test `IMG-34 IMG-36: a real host keeps two versions and the last good image`; M3-S6-T06/T09; M3-S6-T11b; M3-S6-T02
- Quote: "In the end-to-end test, approve the versions 1.0.0, 1.1.0 and 1.2.0 one after the other, start one workspace with each of them, and remove the workspaces. Then publish 1.3.0 with a program that exits with 1."
- Problem: The card names no helper to start the controller/server/project, to approve versions (M3-S6 tests and exceptions), to build or start workspaces on the target, to remove them, or to read the engine image list after `pruneHostImages`. It also does not say how `publishScriptedHarness` makes the 1.3.0 program exit with 1 (`replace` needs an exact `from` and `to`, which are not given).
- Options: (a) add the needed names to Uses (`serveTarget`, `makeGitRepository`, `Controller.settings`, `Controller.versionImages`, `ensureVersionImages`, `addException`, `runCli` or `startScriptedWorkspace`) and state the exact replacement that makes 1.3.0 exit with 1 (b) move this end-to-end test into the existing `tests/e2e/harness-selection.test.ts` and reuse its helpers
- Proposal: a, because the test is new in T09 and needs a real host image list; the missing names and the exact 1.3.0 program text must be in the card. Uses is already at 12 entries, so the card needs a choice of entries to replace.
- Evidence: current T09 Uses has 12 entries and no `serveTarget`/`addException`/`Controller.versionImages`; M3-S6-T02 `publishScriptedHarness` only replaces existing text; M3-S6-T11b test file is `tests/e2e/harness-selection.test.ts`.
- Status: answered

Answer: a. The setup comes from `src/testing/harness-e2e.ts` (Q-390). For 1.3.0, `replace` takes a text that occurs exactly one time in the scripted program and is reached at each start, and puts `process.exit(1);` before it. The builder reads it from the file `main.ts` of the scripted harness; `publishScriptedHarness` must fail if the text is absent. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-527 T11b end-to-end test lacks the scripted-typed definition and workspace setup

- Task: M3-S16-T11b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T11b step 3 and test `LFC-23: a harness without a prompt argument gets its task`; M3-S3-T02b; M3-S3-T03; M3-S9-T01b
- Quote: "In the end-to-end test, use a copy of the scripted definition with the prompt route `type` and the identifier `scripted-typed`. The conversation record of the harness shows each prompt that it got."
- Problem: The card does not name how the copy is made or registered, how the controller/server and project are started for the scripted-typed harness, or how the test reads `/home/agent/.scripted/record.jsonl` after `manamurl restart --force`. Uses has no `buildScripted`/`SCRIPTED`, `controllerFiles`, `serveTarget`, `startScriptedWorkspace` or `workspaceNames`, and is already at 12 entries.
- Options: (a) add the missing names to Uses (replace `runProgram` if `ScriptedWorkspace.exec` is enough), state that the test writes a modified copy of `buildScripted()`/`SCRIPTED` into `harnesses.json` before `serveTarget`, adds a project with harness `scripted-typed`, starts it with `manamurl new --harness scripted-typed`, and reads the record with `workspace.exec` or `runProgram` (b) use `openE2eLifecycle` with a changed `builtInHarnesses` part and give the test its own controller/workspace reader
- Proposal: a, because `writeScriptedDefinition` and `buildScripted` already define the file format and the scripted program, and the test must use a real controller and container.
- Evidence: current T11b Uses has 12 entries; M3-S3-T02b `writeScriptedDefinition`; M3-S3-T03 `startScriptedWorkspace` fixes the harness `scripted`; M3-S3-T03 step 5 `exec`; M3-S2-T08b `new` has `--harness`.
- Status: answered

Answer: a. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-528 T12c needs credentials, project setup and engine inspection names beyond the 12 Uses slots

- Task: M3-S16-T12c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T12c steps 1, 2, 3 and 5; M3-S7-T02 `Controller.credentials`; M3-S8-T05 `selectRenewalHost`; M3-S8-T01 `runRenewal`
- Quote: "Save an account with a refresh token of `startAccountServer`. Call `selectRenewalHost` with the hosts of the controller and `runRenewal` with its result."
- Problem: The card needs a project before `manamurl new` and `manamurl publish`, a way to save the account login with a refresh token (`Controller.credentials`/`NewLogin`), the hosts list for `selectRenewalHost`, the `StoredLogin` for `runRenewal`, and inspection of the local and second engines during the renewal. None is in its 12 Uses entries, and `SecondHost` is a return type already shown by `addSecondHost` while `runProgram`/`makeGitRepository`/`workspaceNames` are absent.
- Options: (a) remove the redundant `SecondHost` Uses entry, add `Controller.credentials`, `runProgram` and `makeGitRepository` (or `serveTarget.addProject`), and state the exact project/host-login setup and how the local engine is inspected; take the hosts list from `manamurl status --json` (b) split the test into two cards or reduce its Uses by using CLI commands for login, project and workspace creation and `runCli` JSON output for the hosts
- Proposal: a, because the card already uses `serveTarget.controller`, `startAccountServer`, `runRenewal` and `selectRenewalHost`; the missing names are existing product/test names, and the exact account save values are needed for LGN-34.
- Evidence: current T12c Uses has 12 entries including `SecondHost`; `Controller.credentials` is M3-S7-T02; `runProgram` is M0-S1-T09; `makeGitRepository` is M0-S1-T09; `selectRenewalHost` needs `{ id, name, state, logins }[]`.
- Status: answered

Answer: a. The refresh token is a random value of `startAccountServer`. The engine of the target and the one of the second host are examined with `ps --filter label=manamurl.role=room`. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-529 T12d lacks controller, selection, approval and per-host integrity setup

- Task: M3-S16-T12d
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T12d steps 1 to 4 and tests IMG-46, HRN-25, HST-58; M3-S6-T11 `selectVersion`; M3-S6-T02 `publishScriptedHarness`; M3-S6-T09 `addException`
- Quote: "For HRN-25, publish and approve the version 1.0.0 of the scripted harness, start a workspace on each host, then approve 1.1.0. Let the registry server refuse the archive of 1.1.0 for the second host: change its integrity value before the first build there."
- Problem: The card names no helper to start a server/project for the target, create the custom image project (the project must exist before `manamurl project set --image`), read files in the main containers of two hosts, or call `selectVersion` (which needs `SelectionDeps` and an image function). It also does not say how `publishScriptedHarness` changes the integrity value of 1.1.0 after the target host already built it, or how to create the objects of a different controller for HST-58.
- Options: (a) add to Uses `serveTarget`, `makeGitRepository`, `workspaceNames`, `Controller.versionImages`/`ensureVersionImages` and `addException` (removing `SecondHost`, which `addSecondHost` already returns), and state the exact calls that republish 1.1.0 with a bad integrity for the second host and that create the foreign-labeled objects (b) move the HRN-25 part to a controller test that uses `startGitFlowBench`/`startTestController`, and keep only the two real-host assertions in T12d
- Proposal: a, because the assertions require `selectVersion` results and real engine contents on both hosts; the exact integrity replacement and foreign-object commands must be in the card because `publishScriptedHarness` has only a fixed `replace` and `integrity` option.
- Evidence: current T12d Uses has 10 entries; `selectVersion` needs `SelectionDeps` (`store`, `images`); M3-S6-T02 `publishScriptedHarness` takes `PublishOptions` with `integrity`; M3-S9-T01b `serveTarget`; M3-S2-T06b `project set`.
- Status: answered

Answer: a. For the different integrity value, do as the test of M3-S6-T05b: after the first host made its image of 1.1.0, publish 1.1.0 again with a `replace`, so that its value differs from the recorded one, and then build on the second host. The objects of a different controller are one volume and one stopped container that the test makes through `second.ssh` with `manamurl.managed=1` and a random workspace identifier. The test removes them by their names at its end. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-530 T13 demonstration lacks its controller, project, engine and secret setup names

- Task: M3-S16-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-16.md M3-S16-T13 steps 1, 3, 5 and 6; Gives none; M1-S1-T12 `openE2eTarget`; M3-S9-T01b `serveTarget`; M3-S8-T06 `openSecrets`; M3-S7-T02 `Controller.credentials`
- Quote: "Step 3 sets a login and a secret of `makeKnownTexts`, builds the images, and examines that `findKnownTexts` gives an empty list. Step 4 runs `pruneHostImages`, and prints the versions that stay."
- Problem: The script needs an `E2eTarget` for `addSecondHost`, a running controller/server and project, ways to save the login and secret with `makeKnownTexts` values, to build images, to start a workspace on the second host, and to clean up all engine objects. Its Uses contains only `runCli`, `runWithAnswer`, `runProgram`, `addSecondHost`, `makeKnownTexts`, `findKnownTexts` and `pruneHostImages`; it has no `openE2eTarget`, controller, credentials/secrets, project or workspace helpers, and no step states the exact CLI answers or cleanup engine calls.
- Options: (a) add to Uses `openE2eTarget`, `serveTarget`, `makeGitRepository`, `Controller.credentials`, `openSecrets` and `Controller.settings` (or state the exact CLI commands for project/login/secret), and specify how the script starts the workspace on the second host and cleans up engine objects (b) make the script use only CLI commands through `runCli` and read the controller from a `serve` process started by `runCli`
- Proposal: a, because the demonstration already calls `pruneHostImages(controller, hostId)` and `addSecondHost(target)`, so it needs the real `E2eTarget` and `Controller`; the secret/login setup and cleanup must be named.
- Evidence: current T13 Uses has 7 entries; M1-S1-T12 `openE2eTarget`; M3-S9-T01b `serveTarget`; M3-S8-T06 `openSecrets`; M3-S7-T02 `Controller.credentials`; M3-S16-T09 `pruneHostImages`.
- Status: answered

Answer: a, but not with `openE2eTarget`: a demonstration does not load the isolation of the tests (Q-124). It makes its own `E2eTarget` value and a temporary `MANAMURL_HOME`, as M3-S11-T15 does. The values of `makeKnownTexts` are random and are never printed. The script removes only the objects of its own workspaces and its own project, also after a failure. The list `Uses` of the card stays as it is. The builder can import the names of the question from their source files; this answer is the permission.

## Q-531 The attempts of the last host examination do not leave examineHost

- Task: M3-S15-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T02 step 3 and Files; src/controller/hosts/examination.ts; src/controller/hosts/host-service.ts
- Quote: "3. In `host-service.ts`, keep the attempts of the last examination in memory. Add the method `engineCauses(hostId: string): { engine: string; cause: string }[]` to `HostService`: the result of `engineCauses(attempts)`, or an empty list before the first examination and when an engine is selected."
- Problem: `HostService` calls `examineHost`, which calls `selectEngine` internally and returns only `Outcome<HostFacts, ExaminationFailure>`; the attempts are local to `examineHost` and are not exposed to `host-service.ts`. The line Files changes `host-service.ts` but not `examination.ts`, and a second `selectEngine` call in `host-service.ts` would repeat engine commands.
- Options: (a) add `src/controller/hosts/examination.ts` to Files and let `examineHost` take an optional callback or give the attempts back in a compatible form, so `HostService` stores them; (b) let `HostService` call `selectEngine` itself before or after `examineHost` (duplicated engine commands, and `selectEngine` must be added to Uses)
- Proposal: (a), because `ExaminationAttempt` is made inside `examineHost` (M1-S2-T05) and one examination should not send the engine commands twice; an optional callback keeps the existing callers of `examineHost` unchanged.
- Evidence: `src/controller/hosts/examination.ts` lines 86-96 call `selectEngine` and return only `{ engine, system, mark, at }`; `src/controller/hosts/host-service.ts` line 303 calls `examineHost` and `HostService` has no `engineCauses` member.
- Status: answered

Answer: a, with an optional callback. T02 can change `src/controller/hosts/examination.ts`. No engine command goes out a second time.

## Q-532 The host report test expects three load values not known, but HostView has no load without a host check

- Task: M3-S15-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T02 step 4, test `DAT-33: load values are not known after a restart` and Files; src/controller/hosts/host-service.ts (`viewOf`); src/shared/host-view.ts; src/controller/hosts/host-state.ts
- Quote: "4. In `src/controller/hosts/host-report.ts`, export `readHostReport`. `view` comes from `hosts.view(host.id)`..." and "A second `HostService` on the same store, without an examination, gives a report whose three load values have the kind not known, and `hostReportLines` has no digit in the lines of these values."
- Problem: `viewOf` in the source only puts `load` into `HostView` when `status.load !== undefined`. A new `HostService` on an existing store has no status load, so `report.view.load` is absent, not three `Known` values with `known: false`. `HostLoad` also requires the two numbers `startsInProgress` and `failedStarts`, while the Done when says "no value 0"; the card does not say to change `viewOf` or those numbers.
- Options: (a) change `host-service.ts` (`viewOf` / the starting status) so a view without a load has `processorLoad`, `freeMemoryBytes` and `freeVolumeBytes` as `notKnown("no host check since the start")` and the two controller counts as 0, and state in Done when that the 0 rule applies only to the three host values; (b) keep `HostView.load` optional and have `readHostReport` add those three `notKnown` values to the report's view; (c) another cause text and count values
- Proposal: (a), because DAT-33 asks each client to show the load values as not known after a restart, `hostLines` prints load lines only when `view.load` exists, and `host-service.ts` is already in Files; the cause text already exists in `startingContainers` (`no host check since the start`).
- Evidence: `src/controller/hosts/host-service.ts` line 110 spreads `status.load` only when it is defined; `startingStatus` has no `load`; `src/shared/host-view.ts` declares `HostView.load?: HostViewLoad` and `hostLines` prints load lines only when it is defined.
- Status: answered

Answer: a. The two counts are those of the controller itself, which are 0 after its start and are thus known.

## Q-533 Debug engine command entries have no source and no exact text

- Task: M3-S15-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T05 test `DGN-14: the level changes in the running controller`, step 4 and Files; src/controller/components/start-controller.ts; src/controller/engine-results/engine.ts; src/controller/diagnostics/events.ts
- Quote: "| `DGN-14: the level changes in the running controller` | `src/controller/diagnostics/calls.test.ts` | After `log.level` with `debug`, one engine command to the test engine adds an entry with the level `debug` to the log file. Before the call, the same command adds none. `process.pid` in the log entries of the controller is the same. |"
- Problem: No source file writes a log entry for each engine command at level `debug`; `start-controller.ts` constructs the engine programs without an `observe` callback, and `events.ts` has no event for an engine command. T05 Files changes only `logs.ts`, `calls.ts`, its test and `state.ts`, so the test cannot make an engine command add a debug entry. The exact event and message texts are not given by the specification or a card.
- Options: (a) add `src/controller/components/start-controller.ts` to Files and set `observe` on the local engine programs to log one entry at level `debug`, with exact event and message given in the card (for example event `engine.command`, message `The engine ran a command on host <host>.`, without arguments); (b) add the observation in another file (for example `engine-results/engine.ts`) with the same exact texts; (c) another text and location
- Proposal: (a), because only `start-controller.ts` builds the product `EnginePrograms`, and DGN-14 needs the level to reach engine command entries; the text must be fixed in the card because it is a new log event.
- Evidence: `grep -R 'level: "debug"' src/controller` prints only `src/controller/lifecycle/start-images.ts:119` (`image.progress`); `src/controller/engine-results/engine.ts:48` calls `engine.observe?.(argv, timeLimitMs)`, but `src/controller/components/start-controller.ts` line 305 uses `enginePrograms({ kind: "local" }, options.clock)` with no `observe`.
- Status: answered

Answer: a, with the event `engine.command` and the message `The engine command <first word> ran on the host <host>.` `<first word>` is only the first argument, for example `create`. The entry never has the other arguments, the standard input or the output, because they can have a value of a person. T05 can change `src/controller/components/start-controller.ts` and `src/controller/diagnostics/events.ts`.

## Q-534 The command-output end-to-end tests share one target home, one project and the workspace name red

- Task: M3-S15-T06, M3-S15-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T06 step 5 and Tests; M3-S15-T08b step 5 and Tests; tests/e2e/command-output.test.ts; src/testing/e2e-target.ts (`forEachTarget`); src/testing/scripted-workspace.ts (M3-S3-T03)
- Quote: T06: "Run `manamurl new \"x\" --name red`, and wait until the stored state is `error`." and "`runCli([\"logs\", \"red\"], { home: target.home })`"; T08b: "start a workspace with `startScriptedWorkspace(target, { prompt: \"hello\", name: \"red\" })`" and "the row of `red` ... contains `unreachable`".
- Problem: Both cards change the same end-to-end file, and `forEachTarget` opens one `target.home` and one target for all tests of that describe; cleanup happens only in `afterAll` of the file. T06 creates workspace `red` (in state `error`) and needs a project for `manamurl new`, while T08b's `startScriptedWorkspace` creates a project with harness `scripted` only if no project exists and then creates workspace `red`. Running T06 before T08b leaves a project and the name `red`, so T08b fails with the wrong project or `name-in-use`; T06's `new` also has no project setup in T02b's part of the file.
- Options: (a) keep T08b on `red`, give T06 its own repository and project with `makeGitRepository` and `runCli([\"project\", \"add\", ...])` in step 5, and use a distinct workspace name (for example `broken`) in T06 and its Asserts; (b) keep T06 on `red` and give T08b a distinct project/workspace name; (c) another setup
- Proposal: (a), because T08b's `startScriptedWorkspace` needs to create the scripted project itself when none exists, while T06 only needs one failing workspace; distinct workspace names and project setup remove the shared-state collision and make each card pass in either order.
- Evidence: `src/testing/e2e-target.ts` lines 480-515 run one `beforeAll` per describe and cleanup in `afterAll`; `forEachTarget` comment says a file can share a workspace among its tests. M3-S3-T03 step 3 adds the project only "if there is no project yet". T02b step 5 adds no project.
- Status: answered

Answer: T06 gets its own `forEachTarget("failed build", ...)` in the same file, thus its own target, home, server and project. T08b does the same. The names of the workspaces stay as the cards give them. A different workspace name alone is not sufficient: `startScriptedWorkspace` makes its project only if the home has no project, and would thus use the project of T06.

## Q-535 Gives of productImages drops the Promise fixed in the source and Q-199

- Task: M3-S15-T07
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T07 Gives `productImages`; src/controller/lifecycle/start-images.ts; docs/build/questions.md Q-199
- Quote: Card: "`productImages` in `src/controller/lifecycle/start-images.ts`: `productImages(builder: ImageBuilder, values: (host: LifecycleHost) => Outcome<ProductBuild, string>, progress?: BuildProgress): StartImages`". Source: "`productImages(builder: ImageBuilder, values: (host: LifecycleHost) => Promise<Outcome<ProductBuild, string>>): StartImages`".
- Problem: The source and the answer to Q-199 make `values` asynchronous (`Promise<Outcome<ProductBuild, string>>`), and the M3-S15-T06/T07 Uses entries are corrected to the source with `(M2-S11-T01, source)`. The Gives line of T07 still omits `Promise`, but preparation may not change Gives; a card whose Gives disagrees with the source cannot be implemented without changing the public signature.
- Options: (a) correct Gives of T07 to `productImages(builder: ImageBuilder, values: (host: LifecycleHost) => Promise<Outcome<ProductBuild, string>>, progress?: BuildProgress): StartImages` and update the step/test wording to await `values`; (b) keep the synchronous signature and change `start-images.ts` and all callers back (contradicts Q-199 and the source)
- Proposal: (a), because the source is the reference and Q-199 already decided that `productImages` takes an async `values`; T07 only adds the optional progress parameter.
- Evidence: `src/controller/lifecycle/start-images.ts` lines 31-34 show `Promise<Outcome<ProductBuild, string>>`; Q-199 answer says "`values` of `productImages` ... give `Promise<Outcome<ProductBuild, string>>`".
- Status: answered

Answer: a.

## Q-536 start-controller cannot hand buildProgress to productImages because productImages is called in open-lifecycle.ts

- Task: M3-S15-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T07 step 2 and Files; src/controller/lifecycle/open-lifecycle.ts line 128; src/controller/components/start-controller.ts lines 424-436
- Quote: "2. In `start-controller.ts`, add the field `buildProgress` to `Controller`, and give it to `productImages` as its optional third parameter."
- Problem: `productImages` is not called in `start-controller.ts`; it is called in `src/controller/lifecycle/open-lifecycle.ts` (`steps: makeStartSteps(productImages(parts.builder, parts.images), parts.agent)`). The line Files of T07 does not include `open-lifecycle.ts`, and `LifecycleParts` has no `buildProgress`. Adding the field to `Controller` alone cannot deliver it to `productImages`.
- Options: (a) add `src/controller/lifecycle/open-lifecycle.ts` to Files, add an optional `buildProgress?: BuildProgress` to `LifecycleParts` (or the options of `openLifecycle`), pass `controller.buildProgress` from `start-controller.ts` and call `productImages(parts.builder, parts.images, parts.buildProgress)`; (b) move the construction of the start images from `open-lifecycle.ts` into `start-controller.ts` (much larger change)
- Proposal: (a), because it is the small seam at the existing call site and keeps all other callers of `openLifecycle` working when the optional field is absent.
- Evidence: `src/controller/lifecycle/open-lifecycle.ts:128` has the only source call of `productImages`; `src/controller/components/start-controller.ts` passes `builder` and `images` into `openLifecycle` in the `lifecycle = openLifecycle(controller, { ... })` call.
- Status: answered

Answer: a. T07 can change `src/controller/lifecycle/open-lifecycle.ts`.

## Q-537 currentImages is synchronous in Gives but productBuild is asynchronous

- Task: M3-S15-T07b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T07b Gives `Controller.currentImages`, step 3; src/controller/images/product-build.ts; docs/build/questions.md Q-199; M3-S15-T08 Gives `readWorkspaceNotes`; docs/build/m3-agent/sprint-16.md line 607
- Quote: Gives: "`Controller.currentImages` in `src/controller/components/start-controller.ts`: `controller.currentImages(hostId: string, harnessId?: string): Known<CurrentImages>`"; step 3: "It calls `productBuild` with the present settings, the same programs as the start, and the architecture of the host facts of `hosts.status(hostId)`."
- Problem: `productBuild` is `async` and returns `Promise<Outcome<ProductBuild, ...>>` (source and Q-199), so a synchronous `currentImages` cannot await it. Making it async cascades to T08's synchronous `readWorkspaceNotes` and to M3-S16's `makeKeepRules` caller, and their Gives signatures are fixed in preparation.
- Options: (a) change Gives of T07b to `currentImages(hostId: string, harnessId?: string): Promise<Known<CurrentImages>>`, await it in the tests and in T08 (`readWorkspaceNotes` becomes `Promise<Map<string, WorkspaceNotes>>`, awaited by `stateHandlers`), and update the M3-S16 caller to await; (b) make `currentImages` synchronous by reading build settings without `productBuild` (duplicates build settings/certificate reading and contradicts Q-199); (c) another async seam
- Proposal: (a), because the source `productBuild` and Q-199 require async certificate/settings reading; `stateHandlers` can await a promise, and the later caller in M3-S16 can await too.
- Evidence: `src/controller/images/product-build.ts` line 10 is `export async function productBuild(...): Promise<Outcome<ProductBuild, "file_not_readable" | "no_certificate">>`; Q-199 answer says `productBuild` gives a `Promise` and its later callers await; T07b test calls `currentImages("local")` without await and T08 step 5 calls it synchronously.
- Status: answered

Answer: a: `currentImages` gives `Promise<Known<CurrentImages>>`, and `readWorkspaceNotes` gives `Promise<Map<string, WorkspaceNotes>>`. `readWorkspaceNotes` asks one time for each pair of a host and a harness in one call, because `state` is read often and `productBuild` reads files. The callers in M3-S15-T08 and in M3-S16-T09 wait for the result.

## Q-538 currentImages lacks the harness definition fields and the cause texts

- Task: M3-S15-T07b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T07b steps 1, 3, 4 and Uses; src/controller/images/harness-image.ts (M3-S6-T05b); src/controller/harnesses/definitions.ts (M3-S3-T01)
- Quote: "3. ... For `harnessId`, it takes the version and the `lock` of `readCurrentVersion`." and "4. Without host facts, without a current version of a harness with `npm`, or after a `failure` of `productBuild`, give `notKnown(<cause>)`."
- Problem: `HarnessPackage` needs `{ id, version, packageName, bin, lock }`, but `readCurrentVersion` gives only `version` and `record.lock`; the card does not say to read the harness definition for `packageName` and `bin`, nor to require `definition.npm`, and `Controller.harnesses`/`HarnessSet` are not in Uses. The four `<cause>` texts for the not-known results are also not given, and the "same programs as the start" are constructed inline in `start-controller.ts` rather than exposed as a value.
- Options: (a) add `Controller.harnesses` and `HarnessSet` to Uses and specify in step 3: get the definition with `controller.harnesses.get(harnessId)`, require its `npm` string, use `packageName` from `npm` and `bin` from the definition, with version and record.lock from `readCurrentVersion`; give the exact cause sentence for each not-known case (no host facts, unknown/incomplete harness, harness without npm or no current version, productBuild failure) and how the start programs are reused; (b) another source for packageName/bin and another cause set
- Proposal: (a), because `HarnessPackage` and `HarnessSet` fix those fields and lookups in earlier cards, and the card currently leaves both names and all not-known cause texts open; reading the harness definition also answers the "with `npm`" condition.
- Evidence: `src/controller/images/harness-image.ts` (M3-S6-T05b Gives) has `type HarnessPackage = { id: string; version: string; packageName: string; bin: string; lock: string }`; `src/controller/harnesses/definitions.ts` (M3-S3-T01) gives `HarnessSet.get(id)` and `KnownHarness` with `HarnessDefinition.npm` and `bin`; `src/controller/components/start-controller.ts` builds the container program files inline in the `images` callback.
- Status: answered

Answer: a. The programs are one value in `start-controller.ts` that the start and `currentImages` use. The causes: `The host has no examination.` without host facts, `The harness <id> is not known.` for a failure of `HarnessSet.get`, `The harness <id> has no current version.` for a harness with `npm` and without a current version, and the message of `productBuild` for its failure. A harness without `npm` is no fault: its images have no harness part, as at a start.

## Q-539 problemLines cannot print the workspace name of an agent-status row

- Task: M3-S15-T10b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T10b step 2 and Gives `problemLines`; M3-S4-T08b steps 2-3 and its test `AST-27 AST-31: status shows the question and the notice`; M3-S15-T09 `ProblemRow`
- Quote: T10b: "A row of the kind `agent-status` keeps the line that M3-S4-T05 gave it." M3-S4-T08b: "In `status.ts`, print after these lines one line `<workspace>: <cause>` for each entry of `objects.problem`." and its test expects `red: x`.
- Problem: M3-S4-T05 did not give a status line; M3-S4-T08b gave `<workspace>: <cause>` and resolves the workspace name from the workspace list (`red`, not its identifier). An `agent-status` `ProblemRow` has only `workspaceId`, `cause` and `at`; the Gives signature `problemLines(problems: readonly ProblemRow[]): string[]` receives no workspace list and cannot produce the workspace name. Moving all rows under the `Problems:` heading must also keep the old `red: x` line.
- Options: (a) keep the M3-S4-T08b loop in `status` for rows of kind `agent-status` (it still has the workspace list and produces `<workspace name>: <cause>`), and make `problemLines` return lines only for kind `controller`; correct the step 2 reference to M3-S4-T08b; (b) add `workspaceName` to `ProblemRow` and the state schema (changes M3-S15-T09/M3-S4 types); (c) print `workspaceId` only (breaks the M3-S4-T08b test and the specified text)
- Proposal: (a), because it preserves the M3-S4-T08b output and needs no API change; `problemLines` stays a pure formatter for the controller rows it receives.
- Evidence: M3-S4-T08b card step 3 and test expects `red: x`; T10b Gives `problemLines(problems: readonly ProblemRow[]): string[]`; T09 `ProblemRow` has `workspaceId?: string` and no workspace name field.
- Status: answered

Answer: a.

## Q-540 restart changes the M3-S2-T10c prompt and breaks its test file not in Files

- Task: M3-S15-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T11 steps 1-5 and Files; docs/build/m3-agent/sprint-02.md M3-S2-T10c steps 2-4 and its test `CLI-47 CLI-48: restart names the processes that it ends`; src/cli/commands/workspaces.test.ts
- Quote: T11: "Else print the lines of `moveQuestion(view)` on standard error, and add ` [y/N]` to the last one." and "Each other answer prints `The workspace did not change.` and ends with the exit code 1." Old test: "With a terminal and the answer `n`, `stderr` has `stop: process sleep 1000` before the question, and the target gets 0 calls `workspace.renew`."
- Problem: M3-S2-T10c already implements `restart` with `showEffect`/`confirmEffect` and its test expects the line `stop: process sleep 1000`. T11 replaces the terminal prompt with `moveQuestion` lines (`- node server.js`, `- bash`) and adds ` [y/N]`, so the old test fails (`stop: process ...` is absent). T11 Files changes `workspaces.ts` but not `src/cli/commands/workspaces.test.ts`, so `bun run check` fails. Step 5 also says to keep the no-terminal CLI-53 way and `--force` as M3-S2-T10 made them, but does not say whether those paths still call `showEffect`/`confirmEffect` and how the new `moveQuestion` lines combine with them.
- Options: (a) add `src/cli/commands/workspaces.test.ts` to Files and update the old restart assertions to the `moveQuestion` lines and the new refusal text; keep no-terminal through `confirmEffect`/`confirmation.add` and `--force` through `showEffect` plus `workspace.renew` as M3-S2-T10c does, with `moveQuestion` lines printed for terminal without `--force`; (b) print both the `showEffect` lines and the `moveQuestion` lines so the old assertion stays; (c) another split
- Proposal: (a), because T11's purpose is the `moveQuestion` text for a terminal without `--force`; the old test must change together with the command, while CLI-53 and `--force` must preserve their M3-S2-T10c behavior.
- Evidence: M3-S2-T10c card step 2-4 and test; `src/shared/move-view.ts` `moveQuestion` lines are `- <name>` and `Move <workspace> to the current image?`; T11 Files lists only `workspaces.ts` and new `restart.test.ts`.
- Status: answered

Answer: a. The test keeps its content: the process is named before the question, `n` sends nothing, and `y` sends one call with the shown effect. Only the form of the lines changes.

## Q-541 The new [y/N] prompts do not end in the space that runWithAnswer expects

- Task: M3-S15-T11, M3-S15-T12b, M3-S15-T15
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T11 step 2, M3-S15-T12b steps 2 and 5, M3-S15-T15 step 4; docs/build/m3-agent/sprint-11.md M3-S11-T12 step 5 (`src/testing/run-with-answer.ts`)
- Quote: T11: "add ` [y/N]` to the last one"; T12b: "ask `Add this directory as a project? [y/N]`" and "ask `Use the network mode allowlist? [y/N]`"; M3-S11-T12: "It types the next answer and Enter after each output that ends in `[y/N] ` or in the text `password: ` or `passphrase: `."
- Problem: `runWithAnswer` types an answer only after output that ends in `[y/N] ` with a trailing space. The prompts in T12b end in `[y/N]` without a space, and T11 adds ` [y/N]` without a space; T11/T12b tests use `bench.answer` (which uses `runWithAnswer`), and T15 uses `runWithAnswer` for `project add`. With the prompts as written the tests/demo will wait until timeout instead of answering.
- Options: (a) end the prompt texts in T11 step 2 and T12b steps 2 and 5 with `[y/N] ` (a trailing space), so they match `runWithAnswer` and the `Continue? [y/N] ` convention; (b) change `runWithAnswer` to trigger on `[y/N]` with or without a space (requires adding `src/testing/run-with-answer.ts` to Files of the cards or changing M3-S11-T12); (c) another trigger
- Proposal: (a), because the product prompt text is already given in the cards and a trailing space is the smallest change; it keeps `runWithAnswer` as M3-S11-T12 defines it and makes T11/T12b/T15 tests and the demo work.
- Evidence: M3-S11-T12 step 5 requires the output to end with `[y/N] ` (the code span includes the space); T12b step 2 has `Add this directory as a project? [y/N]` with no trailing space; T11 step 2 adds ` [y/N]` with no trailing space; T11/T12b tests use `answer`, T15 step 4 uses `runWithAnswer`.
- Status: answered

Answer: a. This is the rule for each question of the CLI in each sprint: the text that goes to standard error ends with `[y/N] `, with one space.

## Q-542 A handler cannot set a different next step from NEXT_STEP[code]

- Task: M3-S15-T12, M3-S15-T13, M3-S15-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T12 step 5, M3-S15-T13 step 1, M3-S15-T14 step 2; docs/build/m3-agent/sprint-01.md M3-S1-T04 steps 1, 4 and M3-S1-T08 `Handler`/`withCode`
- Quote: T12: "Map `main_branch_needed` and `main_branch_absent` to `parameter-not-valid`, with the names of the branches in the cause and the next step `Give the name of the main branch.`"; T13: "The next step is `Correct the values and send the command again. No value changed.`"; T14: "the next step is `manamurl project set <project> --host <other host>`."
- Problem: A `Handler` returns `Outcome<unknown, ErrorCode>`, and `answerFor` of M3-S1-T04 builds the error with `next` from the global `NEXT_STEP[code]`; `withCode` of M3-S1-T08 only maps the reason to an `ErrorCode` and keeps the message. A handler cannot supply a per-call next sentence. Adding that ability would change the `Handler`/outcome/`answerFor` types and files of M3-S1, which are not in these cards' Files. The tests of these cards check the code and the cause, not the next sentence.
- Options: (a) drop the three card-specific next sentences and let `parameter-not-valid`/`object-in-use` use `NEXT_STEP[code]` from M3-S1-T04; update the three steps; (b) extend the handler result/API error/`answerFor` to carry a next step per handler and change the M3-S1-T04/T08 files and types; (c) another mechanism
- Proposal: (a), because M3-S1-T04 fixes the next step by code for every method and the existing tests only assert code and cause; if a person needs a different sentence per reason, option (b) requires a change in the M3-S1 cards first.
- Evidence: M3-S1-T04 step 4: "Build the error with `makeError`: `what` from the method definition, the cause from the message of the outcome, `next` from `NEXT_STEP`, and `external` from `externalText`"; M3-S1-T08 Gives `withCode<T>(outcome: Outcome<T>, codes: Record<string, ErrorCode>): Outcome<T, ErrorCode>`; T12/T13/T14 map to existing codes and cannot change `next`.
- Status: answered

Answer: a, but the information stays: the three sentences go to the end of the cause, after a space. The next step comes from `NEXT_STEP` (Q-285). For T14, `<project>` is the name of the first project that uses the host.

## Q-543 The git server mode hang does not hang readOrigin (ls-remote)

- Task: M3-S15-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T12 test `PRJ-6: an origin without an answer is not an origin without a branch`, Uses and Files; src/testing/git-server.ts mode `hang`; src/controller/git-flow/mirror.ts `readOrigin`
- Quote: "| `PRJ-6: an origin without an answer is not an origin without a branch` | same | `startGitServer` in the mode `hang`, with a `TestClock` at the limit: `project.preview` gives `unknown`, and no value `null` for `defaultBranch`. |"
- Problem: `readOrigin` sends `git ls-remote --symref -- source`, which uses `GET /<name>/info/refs?service=git-upload-pack` and (with protocol v2) a POST `git-upload-pack` with `command=ls-refs`. In `src/testing/git-server.ts`, the mode `hang` only holds a POST when `const isFetch = command.includes("command=fetch")`; a `ls-remote` answer is returned normally, so `service.preview` never reaches the timeout/`unknown`. T12 Files does not include `src/testing/git-server.ts`, so the test helper cannot be changed there.
- Options: (a) add `src/testing/git-server.ts` to T12 Files and make the mode `hang` also hold the advertise-refs answer or `command=ls-refs` (and keep the existing fetch hang behavior and git-server tests); (b) arrange a hanging origin inside the test with a local server helper added to Files; (c) another way to make `readOrigin` unknown
- Proposal: (a), because `startGitServer` is already in Uses and its `hang` mode is the test stand-in for no answer; holding `ls-refs`/advertise-refs lets the `TestClock` advance to `GIT_TIME_LIMIT_MS` (60000 ms) and makes `readOrigin` return `unknown`, without changing other tests.
- Evidence: `src/testing/git-server.ts` around the upload-pack POST has `const isFetch = command.includes("command=fetch"); if ((mode === "cut" || mode === "hang") && isFetch)`; `src/controller/git-flow/mirror.ts:22` runs `["ls-remote", "--symref", "--", source]`; `src/controller/git-flow/run-git.ts` has `GIT_TIME_LIMIT_MS = 60000`.
- Status: answered

Answer: With a new mode in the place of a change of `hang`: `hang-refs` holds the answer to `GET /<name>/info/refs` and to `command=ls-refs`. The earlier tests use `hang` for a fetch that stops after a good `ls-remote`, and a change of its meaning would change what they examine. T12 can change `src/testing/git-server.ts` and its test, and its test `PRJ-6` uses `hang-refs`.

## Q-544 T12b and T13 change project.ts and break project.test.ts, which Files does not name

- Task: M3-S15-T12b, M3-S15-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T12b step 1 and Files, M3-S15-T13 step 2 and Files; docs/build/m3-agent/sprint-02.md M3-S2-T07b tests; src/cli/commands/project.test.ts
- Quote: T12b: "Call `project.preview` first. A failure or an unknown result ends the command without `project.add`." T13: "In `project set`, send an option for a number as the number if the text is a decimal number, and else as the text itself. The controller then refuses `4g` with its rule. The command refuses no value by itself." Old test: "`--pids many` gives `exitCode` 1 and no call."
- Problem: The existing M3-S2-T07b test file `src/cli/commands/project.test.ts` uses `RecordingTarget` through `makeCliBench`: `RecordingTarget` returns `success(null)` for a method without an `answers` entry, so after T12b adds `project.preview` before `project.add`, the old `project add` tests receive no preview object and fail. T13 changes `project set` so `--pids many` is sent to the controller (to get the refusal message), while the old test expects `exitCode` 1 and 0 target calls. Both cards omit `project.test.ts` from Files and Acceptance, so `bun run check` breaks it.
- Options: (a) add `src/cli/commands/project.test.ts` to Files of both T12b and T13; update the T12b project add tests to provide a `project.preview` answer in the target (or update their expectations), and update the T13 old test for `--pids many` to expect one `project.update` call and the refusal (adjusting any other non-decimal number case); (b) keep the old tests unchanged by special-casing the behavior (skip preview when target absent is not possible; keep CLI refusing non-decimal numbers contradicts T13 step 2 and its PRJ-11 test); (c) another split
- Proposal: (a), because the two cards intentionally change the command flow and validation, and the unit test file that asserts the old flow must change in the same cards so `bun run check` passes.
- Evidence: M3-S2-T07b card tests; M3-S1-T03 step 8 says a method without an entry in `RecordingTarget.answers` gives `success(null)`; T12b Files lists `src/cli/commands/project.ts` but not `src/cli/commands/project.test.ts`; T13 Files lists `src/cli/commands/project.ts` but not `src/cli/commands/project.test.ts`.
- Status: answered

Answer: a. For T13, the changed test still shows that a value that is not a number changes nothing: the target answers with the refusal, the exit code is 1, and the call is there one time.

## Q-545 T14 changes the host.remove stayed format and breaks host.test.ts, which Files does not name

- Task: M3-S15-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-15.md M3-S15-T14 steps 1 and 3 and Files; docs/build/m3-agent/sprint-02.md M3-S2-T06b test `CLI-11 HST-49: host rm of a host in use names what uses it`; src/cli/commands/host.test.ts; src/shared/host-removal-view.ts
- Quote: T14: "the handler of `host.remove` gives for each entry of `stays` one entry of `stayed` with the name `<kind> <object>` and the cause." and "In `host rm`, make a list of `HostObjectEnd` from `stayed`: the first word of the name is the kind, the other text is the object, and the result is `stays`." Old test: "With `{ stayed: [{ name: \"v1\", cause: \"in use\" }] }`, `stdout` is `stays on b: v1: in use`."
- Problem: The old M3-S2-T06b test supplies a name without a kind (`v1`) and expects `stays on b: v1: in use`. T14's CLI takes the first word as kind, so with `v1` it produces kind `v1`, object `""` and `hostRemovalLines` prints `stays on b: v1 : in use` (and the kind is not `"image" | "volume"`). T14 Files changes `host.ts` but not `src/cli/commands/host.test.ts`, so `bun run check` fails the old test.
- Options: (a) add `src/cli/commands/host.test.ts` to T14 Files and update the old target answer to `{ stayed: [{ name: "volume v1", cause: "in use" }] }` with expected `stays on b: volume v1: in use`; (b) keep backward compatibility for a no-space name (for example print the old name), which contradicts step 1/3's `<kind> <object>` contract; (c) another format/option
- Proposal: (a), because T14 deliberately changes the `stayed` name to `<kind> <object>` and uses `hostRemovalLines`; the old test assertion corresponds to the previous protocol and must change with the card.
- Evidence: `src/shared/host-removal-view.ts` `hostRemovalLines` prints `stays on ${hostName}: ${end.kind} ${end.object}: ${cause}`; M3-S2-T06b test expectation; T14 Files lists `src/cli/commands/host.ts` and new `host-rm.test.ts` but not `src/cli/commands/host.test.ts`.
- Status: answered

Answer: a.

## Q-546 The failure message texts of decideRemoval are not given

- Task: M3-S12-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T02 step 2 and step 4; check warning `failure-text`
- Quote: "If the kind of `confirmation.by` is not `person`, `decideRemoval` gives `failure(\"person_only\", ...)`" and "An `incomplete` or `failed` snapshot without a confirmation gives `failure(\"loss_not_confirmed\", ...)`."
- Problem: The card leaves the messages of `person_only` and `loss_not_confirmed` as `...`, and the check reports both rows as `failure-text`. The specification SNP-21 and SNP-18/19 decide the reasons only, not the person-facing texts; `onlyPerson` in `src/controller/caller.ts` gives `Only a person can <action>.` but the action is not given here.
- Options: (a) fix the messages to `Only a person can confirm a loss.` and `The loss is not confirmed. Use --force to confirm the loss.` (b) choose other exact sentences.
- Proposal: (a), because the first follows the existing `onlyPerson` sentence form and the second names the option of the command that confirms the loss; the `effect_changed` message already comes from M3-S2-T09 step 4 as `The effect changed after the question.` and was written into step 4.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-12.md --warnings` reports `failure-text` on T02 step 2 (`person_only`) and step 4 (`loss_not_confirmed`); `onlyPerson` text is in `src/controller/caller.ts` line 11.
- Status: answered

Answer: a for `person_only`. The message of `loss_not_confirmed` is `The loss is not confirmed.`: the controller has more than one client, and the next step comes from `NEXT_STEP` (Q-285). The command line names `--force` itself.

## Q-547 The id and name of a container, volume and network item of a removal effect are not given

- Task: M3-S12-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T03 step 2; `EffectItem` in M3-S2-T09
- Quote: "`items` has one entry with the action `delete` for each container, volume and network name of `workspaceNames`, with the kinds `container`, `volume` and `network`."
- Problem: `EffectItem` requires `id` and `name`, besides `kind` and `action`, and this step gives none. T04 step 4 only says to put the size text into the `name` of the volume item, and T04 step 5 gives `id` and `name` explicitly for ignored-file items; the base values for the nine objects are open.
- Options: (a) for each container, volume and network item, both `id` and `name` are the name from `workspaceNames`, before T04 replaces a volume `name` with the role and size (b) use a different display name or an id with another prefix.
- Proposal: (a), because T04 step 4 changes only `name` and leaves the object identity in `id`, and `confirmEffect` prints `<action>: <kind> <name>`, for which the engine name is the useful name.
- Evidence: M3-S2-T09 gives `type EffectItem = { kind: string; id: string; name: string; action: "delete" | "replace" | "stop" }`; T04 step 4 and step 5 show how `id` and `name` are used.
- Status: answered

Answer: a.

## Q-548 readRemovalEffect has no snapshot value for the mark none

- Task: M3-S12-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T03 Gives `readRemovalEffect` and step 1
- Quote: "For the mark `none`, it makes no snapshot."
- Problem: The result type requires `snapshot: RemovalFacts[\"snapshot\"]`, one of `complete`, `incomplete`, `failed` or `no_repository`, while the step says no snapshot is made for the mark `none`. `decideRemoval` checks `agentStart: "none"` before it reads `snapshot`, so the field is ignored there, but it is still returned and can be read by callers and tests.
- Options: (a) return `snapshot: "complete"` with `saved: null`, `losses: []` and no `failure` (b) return another value such as `no_repository` or a new value.
- Proposal: (a), because the absence of work is not a failed or absent repository, and `complete` is the non-blocking value of the existing union; the decision for the mark `none` still comes from `agentStart` by SNP-48.
- Evidence: Gives `readRemovalEffect(...): Promise<Outcome<{ effect: RemovalEffect; id: string; snapshot: RemovalFacts["snapshot"]; saved: SavedWork | null }, ...>>`; M3-S12-T02 step 3 checks `agentStart` first.
- Status: answered

Answer: a.

## Q-549 readVolumeSizes does not say how it finds the nested engine container or handles hostOf failure

- Task: M3-S12-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T04 step 1 and step 2
- Quote: "`/home/agent` in the main container, and `/storage` in the engine container, if the workspace has one." and "If the container does not run, the command fails, the output is not a number, or there is no answer, `bytes` is `null`."
- Problem: The card does not say how "the workspace has one" is decided, and `readVolumeSizes` returns `Promise<VolumeSize[]>` with no failure result. It also does not say which entries are returned when `deps.hostOf` fails or has no answer, or when the workspace record is absent.
- Options: (a) read the workspace record with `workspaceKind`; include the `nested engine` entry only when `startSettings.nested` is `true`; on an absent record, or a `failure`/`unknown` of `hostOf`, return the entries with `bytes: null` (and no engine entry when `nested` is not `true`) (b) always return both entries and use `null` when the container cannot be read.
- Proposal: (a), because `startSettings.nested` is the stored fact that decides whether the nested engine exists, and step 2 already makes an unavailable read `bytes: null`, not a failure of the removal.
- Evidence: `src/controller/lifecycle/start.ts` and `src/controller/containers/workspace-objects.ts` use `startSettings.nested` / `nestedEngine`; the Gives return type has no failure.
- Status: answered

Answer: a. The list `Uses` of the card stays as it is; the builder can import the names of the question from their source files.

## Q-550 finalSnapshot has no rule for a failure or an unknown of hostOf

- Task: M3-S12-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T05 step 2
- Quote: "Call `deps.links.close`, and `stopContainers` with the `engine` of `deps.hostOf`. Continue only after its `success`. An `unknown` goes back unchanged. A `failure` gives `failure(\"snapshot_failed\", <its message>)`."
- Problem: `deps.hostOf` itself returns an `Outcome<LifecycleHost, string>` that can be a `failure` or an `unknown`; the step gives no result for that case before `stopContainers` is called. The return type permits `failure("snapshot_failed", ...)` or an `unknown`.
- Options: (a) a `failure` of `hostOf` gives `failure("snapshot_failed", <its message>)` and its `unknown` goes back unchanged (b) both become `unknown("no_answer", ...)`.
- Proposal: (a), because it matches the rule in the same step for `stopContainers`: a refusal is `snapshot_failed`, and not known stays not known.
- Evidence: `LifecycleDeps.hostOf` in `src/controller/lifecycle/start.ts` returns `Outcome<LifecycleHost, string>`; Gives `finalSnapshot(...): Promise<Outcome<SavedWork | null, "snapshot_failed" | "effect_changed">>`.
- Status: answered

Answer: b. After T14, a host that does not answer is no reason for the state `error`: a `failure` or an `unknown` of `hostOf` gives `unknown("no_answer", <its message>)`, as in T01 step 1. The workspace stays `removing`, and the next host check continues (T07 step 4). One more decision for this card: step 5 calls `saveWork` and not `runForSnapshot`, and M3-S11-T09b sets `valid: true` only after a snapshot run. Else a workspace that runs would lose the work between the question and the removal. The two cards have this text now.

## Q-551 The format of `<paths>` in the effect_changed message of finalSnapshot is not given

- Task: M3-S12-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T05 step 6
- Quote: "return `failure(\"effect_changed\", \"New items are not in the saved work: <paths>\")`."
- Problem: The placeholder `<paths>` in the person-facing message has no order or separator. No requirement or source file decides the text.
- Options: (a) sort the new omitted paths and join them with `, ` (b) put one path on each line after the colon.
- Proposal: (a), because the failure message is shown as one `Cause:` line by the CLI and the rest of the failure texts are one line.
- Evidence: T05 step 6; no earlier answer in `docs/build/questions.md` or `docs/build/spec-gaps.md`.
- Status: answered

Answer: a, for at most 10 paths. After them comes ` and <n> more`. Each path goes through `stripControlCharacters`.

## Q-552 T06 requires the state and mark read in the same transaction as T14, but changeState has no such hook

- Task: M3-S12-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T06 step 2 and step 3; `src/controller/lifecycle/transitions.ts`
- Quote: "In the lock, read the state and the agent-start mark again, in the transaction that stores the next state."
- Problem: `changeState` opens its own `store.transact` and only checks state/transition and `StateChange` fields; it returns `Outcome<true, ...>` and cannot run a caller check of `agentStartMark` inside that transaction. T06 Files does not include `src/controller/lifecycle/transitions.ts`. Without a transaction hook the read and the T14 write are two transactions, contrary to step 2.
- Options: (a) add `src/controller/lifecycle/transitions.ts` to T06 Files and extend `changeState`/`StateChange` with a check/condition on the record for this transition, or a stored removal field (b) use the workspace lock as the only guard and read then call `changeState` in two transactions.
- Proposal: (a), because step 2 explicitly requires one transaction and LFC-2 permits a state change only through `changeState`; the cause is a card that asks for a transaction guarantee that the current transition function does not offer.
- Evidence: `src/controller/lifecycle/transitions.ts` lines 87-150: `changeState` has one `deps.store.transact` with no callback for a caller condition; T06 Files names only `remove-workspace.ts`, its test and the e2e file.
- Status: answered

Answer: a. T06 can change `src/controller/lifecycle/transitions.ts` and its test. `StateChange` gets the optional field `condition?: (record: WorkspaceRecord) => Outcome<true, "not_permitted">`, which `changeState` calls in its transaction before the write; a result that is not `success` changes nothing. For T14 with the mark `none`, the condition examines that the mark is still `none`. After a refusal, T06 reads the record again and continues with step 4.

## Q-553 T06 step 4 says the state is stopping after endStart, but a running workspace is not ended

- Task: M3-S12-T06
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T06 steps 1, 2 and 4; docs/specs/workspaces/lifecycle.md section 4.12 and LFC-43
- Quote: "With the mark `asked` or `started`: the state is `stopping` after `endStart`."
- Problem: Step 1 calls `endStart` only when the stored state is `creating`. A removal of an ordinary `running` workspace with mark `asked` or `started` leaves the state `running`; step 4 would then call `stopContainers` and `T9`, but table 3 permits T9 only from `stopping`. The normal section 4.6 sequence snapshots a running workspace before it gets `removing`, and T05's `finalSnapshot` stops the containers after T14.
- Options: (a) step 4 applies only when the state is `stopping` after `endStart` (a removal that ended a `creating` start); a removal of a `running` workspace keeps the T03/T05 path (b) a running removal first does T7 to `stopping`, stops the containers and does T9 before the snapshot run.
- Proposal: (a), because LFC-28 and LFC-43 speak of a removal during a start, and section 4.6 puts the snapshot before `removing`; the T05 path already stops the containers before the final snapshot.
- Evidence: `src/controller/lifecycle/start.ts` `endStart` only aborts when `locks.busy` is `start`; `src/controller/lifecycle/transitions.ts` T9 is from `stopping` only; T05 step 2 and 7.
- Status: answered

Answer: a.

## Q-554 workspace.removal in the shared project record uses the controller type ActionCaller

- Task: M3-S12-T07
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T07 Gives `workspace.removal`; `docs/build/conventions.md` section 3 import rules; `src/controller/caller.ts`
- Quote: "workspace record, new field removal?: { by: ActionCaller; reason?: string; kind: \"no_work\" | \"saved\" | \"confirmed\"; losses: OmittedItem[]; snapshotFailed: boolean; confirmedLoss?: string; operationId: string }"
- Problem: `src/shared/records/projects.ts` is below `src/shared/`, which may import nothing else in `src/`, while `ActionCaller` is in `src/controller/caller.ts`. The shared schema cannot refer to the controller type, and `RecordActor` in `src/shared/records/common.ts` has a different shape (`workspaceId?`, `name?`, `via?`).
- Options: (a) store `RecordActor` in `workspace.removal.by` in the shared record and convert to `ActionCaller` in the controller (b) move `ActionCaller` to `src/shared/` and re-export it from `src/controller/caller.ts`.
- Proposal: (a), because existing shared records and `RemovalRecord` already store `RecordActor`, and the import rules keep controller types out of shared records.
- Evidence: `docs/build/conventions.md` section 3: `src/shared/` can import nothing else in `src/`; `src/shared/records/common.ts` defines `RecordActor`; `src/controller/caller.ts` defines `ActionCaller` with only `person` and `agent` in the present source and M3-S11-T11 adds the other two kinds.
- Status: answered

Answer: a.

## Q-555 T07 cannot write workspace.removal in the transaction of T14 with the present StateChange

- Task: M3-S12-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T07 step 1 and Files; `src/controller/lifecycle/transitions.ts`
- Quote: "`removeWorkspace` writes it in the transaction of `T14`: the decision of the person survives a restart."
- Problem: `StateChange` has only `lifecycle`, `explanation`, `networkFault` and `supervisorInstance`; it has no field for a workspace `removal` decision, and `changeState` does not copy one into the record. T07 Files does not include `src/controller/lifecycle/transitions.ts`, so the executor cannot add that field there. A separate `updateWorkspace` before or after T14 would not be in the transaction of T14.
- Options: (a) add `src/controller/lifecycle/transitions.ts` to T07 Files and add an optional `removal` field to `StateChange` that `changeState` writes into the workspace record (b) write it with a separate `updateWorkspace` around T14 and accept a crash window.
- Proposal: (a), because step 1 requires it to survive a restart together with the transition to `removing`; the missing field and the missing file in Files are a card fault.
- Evidence: `src/controller/lifecycle/transitions.ts` lines 33-39 define `StateChange` without `removal`; lines 134-152 merge only those fields; T07 Files names projects.ts, remove-workspace.ts, continue-removal files, start-controller.ts and the e2e test.
- Status: answered

Answer: a. T07 can change `src/controller/lifecycle/transitions.ts` and its test.

## Q-556 continueRemoval does not say how it finds an absent volume or what it returns after T15

- Task: M3-S12-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T07 step 3 and step 4; Gives `continueRemoval`
- Quote: "If a code or home volume of the workspace is already absent, make no snapshot run. Use the stored `savedWork` if it is valid or the kind is `no_work`. Else do `T15` with the text `A volume is absent and the saved work is not valid.`" and "A `failure` of the deletion does `T15` to `error`, with the name of the object and the cause. An `unknown` keeps `removing`"
- Problem: The card does not say how absence is read (which engine call, which of `deps.hostOf` failure/unknown, `workspaceNames` names), and it does not give the result that `continueRemoval` returns after the T15 transition in step 3 or after the deletion failure of step 4. Its return type is `Outcome<true, WorkspaceRemovalRefusal>`; `unknown` is possible, but the failure reason and message are not fixed.
- Options: (a) read both volumes with `inspect` of the engine from `deps.hostOf` using `workspaceNames`; a failure or unknown of the read keeps the removal as `unknown`, or a `failure`/`unknown` of a volume read returns `unknown`; step 3 T15 returns `failure("snapshot_failed", "A volume is absent and the saved work is not valid.")`, step 4 T15 returns `failure("objects_stay", "<name>: <cause>")`, and an `unknown` of deletion returns the `unknown` unchanged while keeping `removing` (b) use other reasons or treat an unreadable volume as absent.
- Proposal: (a), because `WorkspaceRemovalRefusal` already has `snapshot_failed` and `objects_stay`, T07 step 4 keeps the deletion failure cause with the object name, and T01 treats a read that has no answer as unknown, not as absent.
- Evidence: Gives `continueRemoval(deps: SnapshotDeps, workspaceId: string): Promise<Outcome<true, WorkspaceRemovalRefusal>>`; T07 step 3/4; `workspaceNames` and `removeWorkspaceVolume` in `src/controller/data-model/object-names.ts` / `src/controller/containers/remove-object.ts`.
- Status: answered

Answer: a, with one addition to step 3: for a decision with `snapshotFailed: true`, an absent volume does not stop the removal. It continues with the deletion, because the person confirmed the loss of all the work. Else a removal that stopped in the middle of the deletion could never end. The list `Uses` of the card stays as it is; the builder can import the names of the question from their source files.

## Q-557 forgetWorkspacesOfLostHost has no failure message texts or onlyPerson action

- Task: M3-S12-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T08 step 1 and Gives; `src/controller/caller.ts`
- Quote: "It calls `onlyPerson` first. An absent host gives `not_found`. A `deps.hostState(hostId)` that is not `offline` gives `not_offline`."
- Problem: The card does not give the `action` string passed to `onlyPerson`, nor the message for `not_found` or `not_offline`; `onlyPerson` builds its message from its action argument. These texts reach the client and the failed operation record.
- Options: (a) call `onlyPerson(by, "forget the workspaces of a lost host")` and use `failure("not_found", "There is no host <hostId>.")` and `failure("not_offline", "The host is not offline.")` (b) use other exact texts.
- Proposal: (a), because the `onlyPerson` sentence is then `Only a person can forget the workspaces of a lost host.`, the messages name the host and the HST-61 state, and the store's `not_saved` keeps its own message.
- Evidence: `src/controller/caller.ts` `onlyPerson` returns `failure("person_only", `Only a person can ${action}.`)`; `src/controller/data-model/remove-others.ts` uses `there is no host ${hostId}`; HST-61 in `docs/specs/agents/hosts.md`.
- Status: answered

Answer: a.

## Q-558 forgetWorkspacesOfLostHost has an operationId parameter that no step uses

- Task: M3-S12-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T08 Gives `forgetWorkspacesOfLostHost` and steps 1 to 6
- Quote: "`forgetWorkspacesOfLostHost(deps: LifecycleDeps, hostId: string, by: ActionCaller, operationId: string): Promise<Outcome<Removal[], \"not_offline\" | \"person_only\" | \"not_found\" | \"not_saved\">>`"
- Problem: The parameter `operationId` is in the signature, but no step reads it and `RemovalRecord` has no operation identifier field. The card does not include `runOperation` or `runControlled`, so it is unclear whether the function must record an operation or merely pass the parameter for the later `host.lost` handler of M3-S13.
- Options: (a) remove `operationId` from the Gives signature (and from M3-S13-T10's change of the signature), because the server's record class `host.lost` stores the operation itself (b) keep it and run the store change in `runOperation` with method `host.lost` and that identifier.
- Proposal: (a), because no step uses it and `host.lost` is a `Record` method in table 29 of the server interface, so the server's `runChange` records the operation; the unused parameter would otherwise need an invented use.
- Evidence: `docs/specs/interfaces/server-interface.md` table 29 row `host.lost` class Record; M3-S12-T08 steps 1-6 mention neither `operationId` nor `runOperation`; `RemovalRecord` Gives of M3-S11-T11 has no operationId.
- Status: answered

Answer: a. The signature is changed in the cards of M3-S12, M3-S13 and M3-S16.

## Q-559 removeProject does not give the id, object and paramsHash of its runOperation call

- Task: M3-S12-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T09 step 1; `src/controller/store/run-operation.ts`
- Quote: "`removeProject` calls `onlyPerson` first and runs in `runOperation` with the method `project.remove`."
- Problem: `runOperation` requires `request: { id, method, object, paramsHash }`, but only the method is given. `id` is likely `operationId` and `object` is likely `projectId`, but `paramsHash` has no rule; the store uses it to detect an identifier reused with different parameters (API-17).
- Options: (a) use `id: operationId`, `object: projectId`, and `paramsHash` as the SHA-256 of the command as JSON with sorted keys (b) choose another hash input such as `projectId + effect`.
- Proposal: (a), because `operationId` is the parameter for this purpose, the project is the object of the operation, and earlier cards (M2-S9-T06, M2-S4-T09b) pass the SHA-256 of the command/input JSON as `paramsHash`.
- Evidence: `src/controller/store/run-operation.ts` lines 7-12 require all four fields; M2-S9-T06 step 2 says "the SHA-256 of the command as JSON text".
- Status: answered

Answer: a.

## Q-560 The id and name of each project, task, schedule and secret effect item are not given

- Task: M3-S12-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T09 step 3; `EffectItem` in M3-S2-T09
- Quote: "`readProjectEffect` gives one item for the project, each task, each schedule and each secret, with the kinds `project`, `task`, `schedule` and `secret` and the action `delete`."
- Problem: The step gives the kinds and action only. Every `EffectItem` also needs `id` and `name`; the client prints both through `confirmEffect`, and the tests `PRJ-41`/`PRJ-45` do not decide them.
- Options: (a) `id` is the record identifier (`projectId`, task `id`, schedule `id`, secret `name`) and `name` is the project name, task `name`, schedule `text`, and secret `name` (b) use only identifiers as `name` for all four kinds.
- Proposal: (a), because `ProjectRecord.name`, `TaskRecord.name`, `ScheduleRecord.text` and `SecretRecord.name` exist in the source records and make the effect readable to a person; a secret effect item can use the secret name without its value.
- Evidence: `src/shared/records/projects.ts` project name, `src/shared/records/tasks.ts` task name, `src/shared/records/texts.ts` schedule text, `src/shared/records/credentials.ts` secret name; M3-S2-T09b `showEffect` prints `<action>: <kind> <name>`.
- Status: answered

Answer: a.

## Q-561 Storing and clearing project.removing has no failure rule

- Task: M3-S12-T09, M3-S12-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T09 step 4 and step 5, M3-S12-T10 step 2, step 5 and step 7; `ProjectRefusal`
- Quote: T09 step 4: "`removeProject` stores `removing: \"records\"` before it deletes anything." T10 step 5: "At the end, delete the field `removing`, keep the project" T10 step 7: "delete the field `removing` with the value `workspaces`"
- Problem: The card gives no result when the store refuses or has no answer while writing `removing` initially, while deleting the mark after a secret/login failure or after a workspace stays, or in `finishProjectRemovals` (which returns `Promise<void>`). In T09 step 5 the `not_saved` result is given only for the failure/unknown of secret deletion, not for the mark write/delete itself.
- Options: (a) any `failure` or `unknown` of storing or clearing the mark in `removeProject` gives `failure("not_saved", <its message>)` (and in T09 step 5 the mark delete is attempted after the failure/unknown of secrets/logins); in `finishProjectRemovals` a failed mark delete leaves the mark and does not throw (b) treat a mark write failure as `not_found` or another reason.
- Proposal: (a), because `ProjectRefusal` already has `not_saved`, `finishProjectRemovals` has no result channel, and leaving the mark on failure preserves the ability to finish later.
- Evidence: `src/controller/projects/project-records.ts` `update` returns `Outcome<StoredProject, string>` with `not_found` or the store refusal; `ProjectRefusal` Gives has `not_saved`; T09/T10 steps quoted above.
- Status: answered

Answer: a for a `failure`. An `unknown` stays `unknown`, because the mark is possibly in the store.

## Q-562 T09c step 4 promises a message that names `manamurl rm <workspace> --force`, but no card composes it

- Task: M3-S12-T09c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T09c step 4; M3-S12-T02 step 4; M3-S12-T10 step 5; M3-S12-T09b step 5
- Quote: "A workspace with a loss then stays, and the message tells the person to use `manamurl rm <workspace> --force` for it."
- Problem: `removeProject` gets a `loss_not_confirmed` result from `removeWorkspace`, and T10 step 5 renders a stay line as `<name>: <message of its result>`. `decideRemoval` has no workspace name or mirror path (its `RemovalFacts` has neither), and T09b keeps the message of `removeProject`. Therefore no existing step can produce a message containing the command with the real workspace name, and the exact sentence is not given.
- Options: (a) in T10 step 5, for a workspace result whose reason is `loss_not_confirmed`, use the line `<name>: Use "manamurl rm <name> --force" to confirm the loss.` (and keep the generic `loss_not_confirmed` message for other clients); (b) put a fixed full sentence with `<workspace>` in `decideRemoval` and accept that the name is absent.
- Proposal: (a), because only `removeProject` has the `<name>` and the workspace removal result, and the sentence names the actual command that a person can run; other callers still receive the generic refusal of question 1.
- Evidence: `RemovalFacts` T02 has no name/path; T10 step 5 text; T09b step 5 "Keep the message"; M3-S2-T11 CLI prints `Use --force to confirm this loss.` only for `rm`, not for `project rm`.
- Status: answered

Answer: a.

## Q-563 T10 step 4 cannot get the per-workspace effect identifiers from step 1; failed-snapshot effect is also open

- Task: M3-S12-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T10 step 1 and step 4; Gives `readProjectEffect`
- Quote: "Give each one the effect identifier that `readRemovalEffect` gave for it in step 1, and `loss` of the command." and "A failed snapshot is a loss with the path `<workspace name>/`, the type `other` and the failure text as its cause."
- Problem: `readProjectEffect` returns only `{ effect: RemovalEffect; id: string }`, the identifier of the whole project effect; it does not return the identifier of each workspace effect read in step 1. `removeProject` receives only that whole `id`, so step 4 has no path to the per-workspace ids. Separately, if a failed snapshot `readRemovalEffect` returns `effect.failure`, the step does not say whether that `failure` stays on the project effect as well as the synthetic loss or is replaced by the loss.
- Options: (a) use an internal helper in `remove-project.ts` that returns both the project `{ effect, id }` and `{ workspaceId, effect, id }[]`, export `readProjectEffect` with its Gives signature as a wrapper, and let `removeProject` use the helper; for a failed snapshot, replace its `effect.failure` text by the loss with type `other` so the project effect shows one loss entry per workspace (b) call `readRemovalEffect` again in step 4 for each workspace.
- Proposal: (a), because it avoids a second snapshot/saveWork read between the person's confirmation and the deletion, and the T10 requirement says the failure is a loss of the project effect; the exported Gives signature stays unchanged.
- Evidence: Gives `readProjectEffect(...): Promise<Outcome<{ effect: RemovalEffect; id: string }, ...>>`; T03 `readRemovalEffect` returns `{ effect, id, snapshot, saved }` per workspace; T10 step 1/4.
- Status: answered

Answer: a. The failure text is only in the loss.

## Q-564 cleanMirror failures and deleteRemoval after cleanMirror have no rule

- Task: M3-S12-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T11 steps 1-4 and 6; Gives `cleanMirror` and Uses `deleteRemoval`; M3-S11-T12 Gives `deleteRemoval`
- Quote: "A project record that exists gives `project_exists`." / "A deletion that fails gives `not_deleted`." / "In `deleteRemoval`, after the deletion of the last saved work of a mirror whose project is absent, call `cleanMirror`."
- Problem: `cleanMirror` has failure reasons `project_exists` and `not_deleted`, but the card gives no message texts and no rule for what `removeProject` step 4 does if `cleanMirror` fails (especially the filesystem `not_deleted`). Step 6 calls `cleanMirror` inside `deleteRemoval`, whose Gives reasons are `person_only | not_found | loss_not_confirmed | not_saved | git_refused`, with no `not_deleted`; after `deleteRemovalRecord` has deleted the record the result of a cleanup failure is unclear. Also no rule is given if `git config manamurl.projectName` fails in step 4.
- Options: (a) give messages `The project <id> exists.` and `The mirror <path> could not be deleted.`; `deleteRemoval` maps `cleanMirror` `not_deleted` to `failure("not_saved", message)`; `removeProject` keeps the mirror path and `saved` (PRJ-49/58) and adds `{ name: path, cause: message }` to `stay`; a failed `git config` continues without the name so `listRemovedMirrors` falls back to the project identifier (b) ignore `cleanMirror` failures after the record deletion and treat `not_deleted` only as `kept: true`.
- Proposal: (a), because PRJ-58 keeps a mirror when its contents cannot be known/deleted, PRJ-49/59 show the path, and `deleteRemoval` has `not_saved` for a store/file failure; a failed name write must not stop a removal because the fallback name is already specified.
- Evidence: M3-S11-T12 Gives `deleteRemoval(...): Promise<Outcome<true, "person_only" | "not_found" | "loss_not_confirmed" | "not_saved" | "git_refused">>`; T11 Gives `cleanMirror(...): Promise<Outcome<{ kept: boolean; saved: string[] }, "project_exists" | "not_deleted">>`; T11 steps 4 and 6.
- Status: answered

Answer: a.

## Q-565 runHostCleanups has no rule for a failed cleanup-record delete or the host prefix of a stay cause

- Task: M3-S12-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T12 step 2, step 3 and step 4
- Quote: "`removed` and `absent` delete the record." and "Their cause starts with the host name."
- Problem: The card does not say what happens if deleting the cleanup record with `deps.store.transact` fails or has no answer (the volume is already absent or removed, but the record remains), nor the exact form of "cause starts with the host name" in the `stay` entries of `removeProject` (colon, space, host id or name).
- Options: (a) a failed/unknown cleanup-record delete keeps the record and adds the volume to `stay` with `cause: <store message>`; `runHostCleanups` returns plain result messages and `removeProject` step 4 prefixes each `stay` entry with `<host name>: ` when it collects it (b) delete the record with a best-effort call and ignore a refusal, and use `<host id>: ` as prefix.
- Proposal: (a), because `stay` exists to show what stayed and why, `runHostCleanups` has no failure result of its own, and the host's display name is the name shown to the person in `manamurl status`.
- Evidence: Gives `runHostCleanups(...): Promise<{ removed: string[]; stay: { name: string; cause: string }[] }>`; T12 step 2/3/4; no source function formats that stay cause yet.
- Status: answered

Answer: a.

## Q-566 m3.sh cannot select the scripted harness without a definition writer

- Task: M3-S12-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T13 step 4; `docs/build/conventions.md` section 7; M3-S3-T02b / M3-S3-T04
- Quote: "The script makes a temporary `MANAMURL_HOME` and a bare repository as the origin, and selects the scripted harness by the test configuration."
- Problem: The identifier `scripted` is not a built-in harness; conventions section 7 says only the test configuration adds it. For a separate `manamurl serve` process the definition must be written to the `harnessDefinitions` file by `writeScriptedDefinition` (as the earlier `demo-m3-s3.ts` and `e2e-target.ts` do), or the controller must be started with `builtInHarnesses` containing `buildScripted()`. The card names neither and Files contains only `m3.sh` and `demo-m3-s12.ts`.
- Options: (a) have `m3.sh` call `bun -e` (or a small command) that imports `writeScriptedDefinition` and writes the definition into the temporary `MANAMURL_HOME` before `serve`; add `writeScriptedDefinition` to Uses (b) add a TypeScript helper file to Files that writes the definition and is called by `m3.sh`.
- Proposal: (a), because it needs no new product code and matches the M3-S3-T04 demonstration; the shell script already invokes Bun helper programs such as `run-with-answer.ts`.
- Evidence: M3-S3-T02b gives `writeScriptedDefinition(directories): Promise<void>` and says it writes the definition "for a server that runs as its own process"; M3-S3-T04 step 2 says `demo-m3-s2.ts` calls it before `serve`; T13 Uses has no `writeScriptedDefinition` or `buildScripted`.
- Status: answered

Answer: a. The list `Uses` of the card stays as it is; the builder can import the names of the question from their source files.

## Q-567 m3.sh has no rule for the CLI program and Acceptance has no build

- Task: M3-S12-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T13 step 2, step 4 and Acceptance; `docs/build/conventions.md` section 8
- Quote: "It uses the `manamurl` command, `git` and the engine program." and Acceptance `sh scripts/demo/m3.sh podman@local; echo "exit $?"`
- Problem: Step 2 says the script uses the `manamurl` command, which in the earlier demonstrations is `dist/manamurl` built by `bun run build`, but T13 Acceptance (and the sprint check) never runs `bun run build`, and `dist/` is not in the repository. If `m3.sh` calls `dist/manamurl` on a clean tree it cannot start; if it calls `bun src/cli/main.ts` it is not the built product command and the card does not say so. Step 4 also mentions `bun src/testing/run-with-answer.ts y -- <command>` without saying which program `<command>` starts.
- Options: (a) make `m3.sh` run `bun src/cli/main.ts` as its `manamurl` command (and pass that argv through `run-with-answer.ts`), so the fixed Acceptance works without a build (b) use `dist/manamurl` and ask for `bun run build` in Acceptance/sprint check.
- Proposal: (a), because the preparation can change steps and Uses but not Acceptance, `runCli` in M3-S2-T01 also starts `bun src/cli/main.ts`, and the earlier M3 demos that need `dist/manamurl` explicitly list `bun run build` in their Acceptance (sprint-02/03/04/05).
- Evidence: T13 Acceptance has only `bun scripts/dev/demo-m3-s12.ts`, `sh scripts/demo/m3.sh podman@local; echo "exit $?"`, `bun run check`; conventions section 8 and M3-S2-T01 step 8 use `bun src/cli/main.ts`; sprint-02 Acceptance includes `bun run build` before its `dist/manamurl` demo.
- Status: answered

Answer: a.

## Q-568 checkTargetBranch leaves open the result for a failure of readOrigin

- Task: M3-S9-T02
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T02 step 5 and `checkTargetBranch` in `src/controller/git-flow/check-branch.ts`
- Quote: "An unknown result of `readOrigin` stays `unknown`, and an origin without a default branch counts only the main branch of the project."
- Problem: `readOrigin` returns `Failure<GitRefusal>` as well as `unknown`, but `checkTargetBranch` has only the failure reasons `main_branch` and `bad_name`, and the card does not say what a failure of `readOrigin` gives. Returning `success(true)` would fail open for GIT-37.
- Options: (a) give `unknown("connection_lost", <message of readOrigin>)` for every `failure` and `unknown` of `readOrigin` (b) give a new failure reason for the failure and add it to the `Gives` signature of `checkTargetBranch` (c) continue to the name check without the default branch when `readOrigin` fails
- Proposal: a, because GIT-37 must not permit a branch when the default branch cannot be read, and `checkTargetBranch` has no reason for a git refusal.
- Evidence: `readOrigin` in `src/controller/git-flow/mirror.ts` returns `Promise<Outcome<Origin, GitRefusal>>`; step 5 names only `unknown` and the success case.
- Status: answered

Answer: a for a `failure`. An `unknown` stays as it is, with its own cause.

## Q-569 the newer_commit failure gives neither its message nor where the mirror commit goes

- Task: M3-S9-T02b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T02b step 2 and `publishAsPerson` in `src/controller/git-flow/publish.ts`
- Quote: "If the commit of the mirror is not `commit`, it gives `failure(\"newer_commit\", ...)` with the commit of the mirror, and no push starts."
- Problem: The step does not give the message of the `newer_commit` failure, and an `Outcome` failure has `message` and optional `externalText` only, so it is not stated where the commit of the mirror appears. The same reason is requested by T09 step 3 and is mapped to `commit-changed` in T02b step 5.
- Options: (a) message `The workspace has a newer commit.` and the mirror commit in `externalText` (b) both the sentence and the commit in `message`, for example `The workspace has the newer commit <commit>.`, with no `externalText` (c) another exact pair
- Proposal: b, because GIT-35 requires the person to see the new commit, and a failure result has no structured field for it.
- Evidence: `src/shared/outcome.ts` defines `failure(reason, message, externalText?)`; T11 step 2 explicitly puts another commit in `externalText`, while this step does not.
- Status: answered

Answer: b.

## Q-570 the what and next texts of prError are not given

- Task: M3-S9-T02b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T02b step 3 and `workspace.publish` in `src/shared/api/repository.ts`
- Quote: "the cause `No git host interface is available for this origin.`, the operation identifier as `request`, and a text for `what` and `next`, until M3-S10."
- Problem: The step gives the code, outcome, cause and request of `prError` but only asks for "a text" for `what` and `next`, which are required user-visible fields of `ErrorBody`.
- Options: (a) `what`: `The pull request was not made.`, `next`: `Make the pull request on the git host.` (b) `what`: `The branch was published without a pull request.`, `next`: `Open a pull request from the branch on the git host.` (c) other exact texts
- Proposal: a, because it states the absent function and a direct next step without pretending the publication failed.
- Evidence: `ErrorBody` in `src/shared/errors/error-message.ts` makes `what` and `next` required non-empty texts; no text for them was found in docs/specs or earlier questions.
- Status: answered

Answer: a.

## Q-571 publishCommit gives only the identifier of its runOperation request

- Task: M3-S9-T02b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T02b step 1 and `runOperation` in `src/controller/store/run-operation.ts`
- Quote: "It calls `checkTargetBranch`, then `pushCommit` through `runOperation` ... The `id` for `runOperation` is the first 32 hexadecimal digits of the SHA-256 of `push:<operation>`: the server has a record with `operation` itself."
- Problem: `runOperation` also requires `method`, `object` and `paramsHash`, and it refuses a repeat with the same identifier whose method or hash differs. The card gives only the derived identifier, so two implementations could disagree about the recorded operation.
- Options: (a) `method` `"workspace.publish"`, `object` the workspace identifier, `paramsHash` the SHA-256 of the JSON of `{ workspaceId, commit, branch }` with sorted keys (b) `method` `"git.push"`, `object` the branch name, `paramsHash` the SHA-256 of the JSON of `{ commit, branch }` with sorted keys (c) another exact set of fields
- Proposal: a, because the record belongs to the publication operation of that workspace and the commit and branch are the two values that GIT-34 fixes.
- Evidence: `runOperation` compares `request.method` and `request.paramsHash` with the stored record (`src/controller/store/run-operation.ts`).
- Status: answered

Answer: a.

## Q-572 saveGitLogin gives no identifier, provider or rule for replacing an old login

- Task: M3-S9-T04b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T04b step 2 and `saveGitLogin` in `src/controller/logins/git-login.ts`
- Quote: "Save the login with the identifier and the name `<host>` or `<host>:<port>`, the group `git`, `git` `{ host, user }`, `projects` `[]` and `gitOnly` `true`. ... A login for the same host is replaced."
- Problem: The step names neither the login `id` nor its `provider` value, and `CredentialStore.save` keys a login by `[id, provider]`; it also does not say whether replacing a login for the same host reuses the old identifier or removes the old record.
- Options: (a) `provider` is `"git"`, `id` is the old login identifier for the same scheme, host and port, or `newShortId(controller.ids)` when there is none, and the save uses that key (b) `provider` is `"git"`, a new `newShortId(controller.ids)` is made on each save and `removeLogin` removes the old login for the same host first (c) another exact set
- Proposal: a, because `provider` must pass `ProviderId` (it cannot hold a host name with dots), and reusing the identifier keeps copies and records that name the login valid.
- Evidence: `LoginRecord.id` is a `ShortId` and `LoginRecord.provider` is a `ProviderId` in `src/shared/records/identifiers.ts`; `NewLogin` and `CredentialStore.save` are in M3-S7-T02.
- Status: answered

Answer: a. The login is found again by the scheme, the host and the port of question 6 of this preparation.

## Q-573 GitAccount has no place for the scheme and the port that gitLoginFor compares

- Task: M3-S9-T04b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T04b steps 2 and 3, and `GitAccount` in `src/shared/records/credentials.ts`
- Quote: "`git` `{ host, user }`" and "It compares the scheme, the host and the port of `address` with the logins of the group `git`."
- Problem: `GitAccount` in M3-S7-T02 has only `host` and `user`, and the card Files does not include `src/shared/records/credentials.ts`, yet `gitLoginFor` must compare the scheme and the port as well as the host. The name field has only the host and port, so the scheme has no place.
- Options: (a) `GitAccount.host` holds the origin `scheme://host[:port]` (for example `https://git.example` or `http://127.0.0.1:99`), and `gitLoginFor` compares that origin with the address, while `name` keeps `<host>` or `<host>:<port>` (b) change `GitAccount` in `src/shared/records/credentials.ts` to `{ origin, host, port?, user }` and add that file to the card Files (c) another exact encoding
- Proposal: a, because the card Files cannot change the record schema and a loopback `http` login and an `https` login of one host need different matches.
- Evidence: `GitAccount` is `{ host: string; user: string }` in the M3-S7-T02 Gives; step 2 of T04b says `git { host, user }`.
- Status: answered

Answer: b, in a smaller form: `GitAccount` becomes `{ host: string; user: string; scheme?: "http" | "https"; port?: number }`, and `host` stays only the host name. M3-S7 reads `git.host` as a host name for the network rules (EGR-14), and an address there would take away the access to the git host. An absent `scheme` is `https`, and an absent `port` is the usual port of the scheme. T04b can change `src/shared/records/credentials.ts`.

## Q-574 The insecure failure of saveGitLogin and gitLoginFor has no message text

- Task: M3-S9-T04b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T04b steps 1 and 3 and the tests of GIT-14
- Quote: "`http` gives `insecure`, except for `127.0.0.1`, `[::1]` and `localhost` (GIT-14)." and "gives `failure(\"insecure\", ...)`."
- Problem: Both `saveGitLogin` and `gitLoginFor` return `failure` with reason `insecure`, but the card gives no message text, and the person sees that message.
- Options: (a) `The address does not use encryption.` for both (b) a message that names the address and the three loopback exceptions
- Proposal: a, because the same refusal applies to both functions and does not need to repeat an address that can contain a user name.
- Evidence: `check --warnings` reports `[failure-text] step 3 gives a failure without the text of its message: insecure`; no message was found in docs/specs or earlier questions.
- Status: answered

Answer: a.

## Q-575 The git.login handler gives no code for a CredentialRefusal

- Task: M3-S9-T04b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T04b step 4 and `git.login` in `src/shared/api/logins.ts`
- Quote: "Define `git.login` with the class `external` and add its handler. `bad_address` and `insecure` give `parameter-not-valid`."
- Problem: `saveGitLogin` also returns `CredentialRefusal` (`not_readable`, `not_writable`, `store_refused`), and the step does not say which error code each gives, although the handler must return an `ErrorCode`.
- Options: (a) use the same mapping as the login handlers of M3-S7-T03: `not_readable` gives `file-not-readable`, `not_writable` and `store_refused` give `file-not-writable` or `store-not-writable` (b) `not_readable` gives `file-not-readable`, `not_writable` gives `file-not-writable`, `store_refused` gives `store-not-writable`
- Proposal: b, because `store_refused` is the store refusing the record, not the private files, and table 28 has `store-not-writable` for that case.
- Evidence: `CredentialRefusal` has the three reasons in M3-S7-T02; T04b step 4 names codes for only `bad_address` and `insecure`.
- Status: answered

Answer: b.

## Q-576 runOriginCommand has no result for a CredentialRefusal

- Task: M3-S9-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05 step 1 and `OriginRefusal` in `src/controller/git-flow/origin-command.ts`
- Quote: "`OriginRefusal = \"auth\" | \"insecure\" | \"redirect\" | GitRefusal`" and "With a login, the first try is `runGit` with the values of `gitCredentialCall`"
- Problem: `gitCredentialCall` can return `failure` with `CredentialRefusal` (`not_readable`, `not_writable`, `store_refused`), but `runOriginCommand` returns only `OriginRefusal`, which does not include those reasons. The step says only that `insecure` ends the function before git starts.
- Options: (a) map each `CredentialRefusal` to `failure("git_refused", <its message>, <its externalText>)` (b) add `CredentialRefusal` to `OriginRefusal` in the Gives of the card (c) map each `CredentialRefusal` to `failure("auth", <its message>)`
- Proposal: b, because a broken login file is not a refusal of git and the caller must not fall back to the git configuration of the person as if the login had been refused.
- Evidence: `gitCredentialCall` in T04b returns `Outcome<Found<...>, "insecure" | CredentialRefusal>`; `OriginRefusal` has no `CredentialRefusal`.
- Status: answered

Answer: b. The callers map these reasons as the answer to question 14 of this preparation says. `gitCredentialCall` never puts a value into a message.

## Q-577 the redirect check leaves open a failed fetch or a missing Location

- Task: M3-S9-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05 step 2 and `runOriginCommand` in `src/controller/git-flow/origin-command.ts`
- Quote: "read the target one time with `fetch(<address>/info/refs?service=git-upload-pack, { redirect: \"manual\" })`, without a login. A target with the same scheme, host and port gives one more first try with that address."
- Problem: The step does not give the result when this `fetch` fails (no answer, timeout or a response that is not a redirect and has no `Location` header). It also does not say which result the first failed try gives when its stderr contains `returned error: 30` but the fetch shows no redirect.
- Options: (a) a failed fetch gives `unknown("connection_lost", <its message>)`; a response without `Location` gives `failure("redirect", <message of the first try>)` or `failure("git_refused", ...)` (b) a failed fetch gives `failure("redirect", "<host> did not say where it sends git. The login did not go there.")` and a response without `Location` gives the same (c) another exact result and text
- Proposal: a, because an unanswered redirect check is not known, and a response without a target cannot name a second host; the first try stays a failure.
- Evidence: no result or text for these branches appears in the step or in docs/specs/workspaces/git-flow.md section 4.6.
- Status: answered

Answer: a. A response that is no redirect or has no `Location` gives `failure("git_refused", <message of the first try>)`. The `fetch` ends after 30 seconds of `controller.clock` through an abort signal, and this gives `unknown("timeout", ...)`. Each text goes through `withoutToken`.

## Q-578 the SSH auth message is not given in full

- Task: M3-S9-T05
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05 step 5 and the test of GIT-16
- Quote: "give `failure(\"auth\", \"<git host> refused the login. Run: manamurl login <scheme>://<host and port>\")` (GIT-16). For an SSH address, the message has `Examine the SSH key for <host>.`"
- Problem: For an SSH address the step does not say whether the `Run: manamurl login ...` sentence stays in the message or is replaced, nor the complete message around `Examine the SSH key for <host>.`
- Options: (a) `<host> refused the login. Examine the SSH key for <host>.` (b) `<host> refused the login. Run: manamurl login <scheme>://<host and port>. Examine the SSH key for <host>.` (c) another exact sentence
- Proposal: a, because `manamurl login <address>` stores a token for an HTTP or HTTPS git host, not an SSH key.
- Evidence: the step gives the HTTP form in full but only a phrase for SSH; GIT-16 asks for the name of the git host and the command `manamurl login <address>`.
- Status: answered

Answer: a.

## Q-579 Files omits the callers that the mirror signatures change

- Task: M3-S9-T05b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05b `Files` and step 4
- Quote: "change `src/controller/git-flow/mirror.ts`; change `src/controller/git-flow/refresh.ts`; change `src/controller/projects/project-service.ts`; change `src/controller/git-flow/push.ts`; change `src/controller/components/start-controller.ts`" and step 4 "Correct each other caller that the type check names."
- Problem: Changing `readOrigin`, `fetchOrigin` and `makeMirror` and adding a required `run` to `RefresherDeps` and `ProjectServiceDeps` changes files that the card Files does not permit: `src/controller/git-flow/check-branch.ts`, `src/controller/projects/change-source.ts`, `src/controller/store/recovery.ts`, `src/controller/git-flow/mirror.test.ts`, `src/controller/git-flow/refresh.test.ts`, `src/controller/git-flow/sync.test.ts`, `src/controller/git-flow/workspace-refs.test.ts`, `src/controller/lifecycle/create-workspace.test.ts`, `src/controller/lifecycle/settings-refusal.test.ts`, `src/controller/lifecycle/start-refusal.test.ts`, `src/controller/projects/change-source.test.ts`, `src/controller/projects/project-image.test.ts`, `src/controller/projects/project-service.test.ts`, `src/testing/lifecycle-bench.ts`, `src/testing/project-deps.ts`, `tests/e2e/refresh.test.ts`; and `recoverRecords` in `recovery.ts` only receives `LifecycleDeps`, which has no `runOrigin`.
- Options: (a) add those files to `Files`, add `run: OriginRunner` to the deps of recovery or to `LifecycleDeps` and pass it through `open-lifecycle.ts` (which also needs `Files`) (b) make the new `run` optional in `RefresherDeps` and `ProjectServiceDeps` with a default that calls `runGit`, so old tests compile without change (c) another set of files
- Proposal: a, because GIT-10 requires every operation with the origin, also a recovery, to use the stored login, and an optional default would let a production caller silently skip it.
- Evidence: `grep -rn 'makeMirror\|readOrigin\|fetchOrigin\|createRefresher\|createProjectService' src tests` lists all the callers and test files above; `src/controller/store/recovery.ts:162` calls `makeMirror(deps.clock, ...)`.
- Status: answered

Answer: a. T05b can change the files of the question and `src/controller/lifecycle/open-lifecycle.ts`. In tests, only the parameter changes: no assertion changes (Q-44).

## Q-580 readOrigin loses the signal parameter that its callers use

- Task: M3-S9-T05b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05b Gives and step 1
- Quote: "`readOrigin(run: OriginRunner, source: string): Promise<Outcome<{ branches: string[]; defaultBranch: Found<string> }, string>>`" and "In `readOrigin`, `fetchOrigin` and `makeMirror`, replace the parameter `clock` by `run`"
- Problem: The Gives of `readOrigin` drops the parameter `signal?: AbortSignal`, while the source declaration has it, `fetchOrigin` and `makeMirror` in the same Gives keep it, and `project-service.ts` passes `signal` to `readOrigin` in three places. Replacing only `clock` keeps `signal`.
- Options: (a) keep `signal?: AbortSignal` in `readOrigin` and make the Gives `readOrigin(run: OriginRunner, source: string, signal?: AbortSignal): Promise<Outcome<{ branches: string[]; defaultBranch: Found<string> }, string>>` (b) drop the signal parameter and remove the three arguments in `project-service.ts`
- Proposal: a, because the card text says to replace only `clock`, and the other two functions keep the signal.
- Evidence: source `src/controller/git-flow/mirror.ts:12-15` is `readOrigin(clock: Clock, source: string, signal?: AbortSignal)`; `project-service.ts:184,319,524` call `readOrigin(deps.clock, ..., signal)`.
- Status: answered

Answer: a.

## Q-581 the public results of project service and refresher have no place for the new origin refusal reasons

- Task: M3-S9-T05b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T05b Gives and steps 1 and 2
- Quote: "`readOrigin(run: OriginRunner, source: string): Promise<Outcome<{ branches: string[]; defaultBranch: Found<string> }, string>>`" and "Give it to the project service and to the refresher as `run` in their `deps`."
- Problem: `readOrigin`, `fetchOrigin` and `makeMirror` now return a failure with reason `string`, which can be `auth`, `insecure`, `redirect` or a `CredentialRefusal`, but `Refresher.refresh` returns only `GitRefusal | "not_found" | "not_saved"`, `ProjectService.add` and `setSource` return `AddRefusal`, and `ProjectService.set` returns `SetRefusal`, none of which contain those reasons. The card does not say which public reason and message they become.
- Options: (a) add the new reasons to `AddRefusal`, `SetRefusal`, `Refresher`, and `RefreshResult`, keeping the message and external text of the origin command (b) map `auth`, `insecure`, `redirect` and each `CredentialRefusal` to `git_refused` at the refresher and project service boundary, keeping the message (c) another exact mapping
- Proposal: b, because the existing callers of project service and refresher show a git refusal to the client, and the user-visible message still names the login or redirect problem; changing public unions would touch more cards than this card names.
- Evidence: source `refresh.ts:25-33` lists only `GitRefusal | "not_found" | "not_saved"`; `project-service.ts:15-47` lists `AddRefusal` and `SetRefusal` with `GitRefusal` only.
- Status: answered

Answer: b.

## Q-582 T06 needs the process group end in host-command.ts, which Files omits

- Task: M3-S9-T06
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T06 `Files` and step 3
- Quote: "At the limit, end the full process group of git, with `SIGTERM` and after 5 seconds with `SIGKILL`: the engine command of an `ext::` address is a child of git." and `Files: change src/controller/git-flow/run-git.ts; create src/controller/git-flow/progress.test.ts`
- Problem: `runGit` calls `runHostCommand` in `src/controller/transport/host-command.ts`, which spawns the child and kills only `process_` with `process_.kill(...)` and `KILL_DELAY_MS = 1500`. Ending the full process group and waiting 5 seconds are changes of that file, which the card `Files` does not name; the test also checks that the script process has no process.
- Options: (a) add `src/controller/transport/host-command.ts` and, if they need change, its tests to `Files`, and kill the process group there with 5 seconds or a `killDelayMs` passed from `runGit` (b) start git in its own process group from `runGit` without changing `host-command.ts` by another mechanism that the card names
- Proposal: a, because `runHostCommand` owns the `Bun.spawn` call and the current `process_.kill` cannot send a signal to the child of an `ext::` engine command.
- Evidence: `src/controller/transport/host-command.ts:246-253` spawns without a new process group; `stop()` at lines 360-368 calls `process_.kill("SIGTERM")` and `process_.kill("SIGKILL")` with `KILL_DELAY_MS = 1500`.
- Status: answered

Answer: a, as an option of `runHostCommand` that only `runGit` sets: `processGroup: true` starts the child in its own process group and sends the two signals to the group. `runGit` also gives the existing `killDelayMs` the value 5000. All other commands stay as they are, above all those of `ssh`. T06 can change `src/controller/transport/host-command.ts` and its test.

## Q-583 verifyPush leaves open the result when originAddress fails

- Task: M3-S9-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T07 step 1 and `verifyPush` in `src/controller/git-flow/verify-operation.ts`
- Quote: "It calls `controller.runOrigin(address, { args: (a) => [\"ls-remote\", \"--\", a, \"refs/heads/<branch>\"] })` with the address of `originAddress`. ... Each result that is not a `success` gives `unknown(\"connection_lost\", <its message>)`."
- Problem: `originAddress` returns `Outcome<string, \"git_failed\">`, and can itself be a `failure` or an `unknown`. The step gives a result for a non-success result of `runOrigin` only, not for a non-success result of `originAddress`.
- Options: (a) a non-success `originAddress` gives `unknown(\"connection_lost\", <its message>)` (b) a `failure` gives `failure(\"git_failed\", <its message>)` and an `unknown` stays `unknown` (c) another exact result
- Proposal: a, because `verifyPush` has no failure reason in its result type, and a check that cannot find the origin address is a check without an answer.
- Evidence: `originAddress` in T02 step 1 returns `Promise<Outcome<string, \"git_failed\">>`; `verifyPush` in T07 Gives returns `Promise<Outcome<\"done\" | \"not_done\">>`.
- Status: answered

Answer: a.

## Q-584 verifyFetch does not say which unknown it gives for a failed or absent readRef

- Task: M3-S9-T07
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T07 step 2 and `verifyFetch` in `src/controller/git-flow/verify-operation.ts`
- Quote: "compares the commit with `readRef` of `refs/manamurl/<workspace identifier>/head` in the mirror. Equal commits are `done`, others `not_done`. A read that is not a `success` gives `unknown` with its cause."
- Problem: `readRef` returns `Outcome<Found<string>, GitRefusal>`, whose non-success results are `failure` with a reason (`git_refused` or `git_absent`) and `unknown` with an `UnknownCause`. `unknown()` accepts only an `UnknownCause`, so "with its cause" does not define a value for a `failure`, and it also does not say whether an absent head (`Found` with `found: false`) is `not_done` or an `unknown`.
- Options: (a) `found: false` is `not_done`; an `unknown` stays the same; a `failure` gives `unknown(\"connection_lost\", <its message>)` (b) `found: false` gives `unknown(\"bad_answer\", <message>)`; an `unknown` stays; a `failure` gives `unknown(\"connection_lost\", <its message>)` (c) another exact mapping
- Proposal: a, because an absent reference is a fact and means the mirror does not have the commit, while a failed read of the mirror gives no answer.
- Evidence: `readRef` in `src/controller/git-flow/workspace-refs.ts` returns `Outcome<Found<string>, GitRefusal>`; `unknown(cause, message)` in `src/shared/outcome.ts`.
- Status: answered

Answer: a.

## Q-585 readRepositoryStatus gives no result for bad_object or unknown of fetchWorkspaceHead

- Task: M3-S9-T07b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T07b step 3 and `readRepositoryStatus` in `src/controller/git-flow/repository-status.ts`
- Quote: "Without `commit`, it calls `fetchWorkspaceHead`." and `readRepositoryStatus(...): Promise<Outcome<RepositoryStatus, "no_branch" | "git_failed">>`
- Problem: `fetchWorkspaceHead` returns failure reasons `no_branch`, `bad_object` and `git_failed`, and can return `unknown`. The result type of `readRepositoryStatus` has no `bad_object` reason and the step does not say what a failure or unknown of `fetchWorkspaceHead` becomes.
- Options: (a) `no_branch` stays `no_branch`, `bad_object` and `git_failed` become `failure("git_failed", <its message>, <its externalText>)`, and an `unknown` stays `unknown` (b) add `bad_object` to the failure type of `readRepositoryStatus` and keep every reason (c) every failure becomes `git_failed`
- Proposal: a, because the existing failure type has `no_branch` and `git_failed`, and an unknown cannot become a failure without an answer from git.
- Evidence: `fetchWorkspaceHead` in T01 has `Outcome<{ commit: string }, "no_branch" | "bad_object" | "git_failed">`; `readRepositoryStatus` in T07b Gives has `"no_branch" | "git_failed"`.
- Status: answered

Answer: a.

## Q-586 a failed log or diff command leaves commits or files with no result value

- Task: M3-S9-T07b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T07b steps 3 and 4 and `RepositoryStatus` in `src/shared/api/repository.ts`
- Quote: "If the base or a command fails, `ahead` is `not_known`, and `causes` has the cause."
- Problem: `RepositoryStatus.commits` is `Commit[]` and `RepositoryStatus.files` is `ChangedFile[]` with no `not_known` value. The card does not say what these fields hold when the `log` or `diff` command fails, and `docs/build/conventions.md` section 5.1 says a failed read never becomes an empty list; the card also says `ahead` is `not_known` for such a failure, so returning a failure is not what the step says.
- Options: (a) add `"not_known"` to `commits` and `files` in `RepositoryStatus`, and set the failed field to `"not_known"` while `causes` gets the cause (b) return `failure("git_failed", ...)` for a failed log or diff command, and keep `ahead: "not_known"` only for a failed base or count (c) keep an empty list with the cause in `causes`
- Proposal: a, because this follows the value `not_known` that the same card adds for `ahead`, `dirty` and `dirtyFiles`, and it does not turn a failed read into a clean empty result.
- Evidence: `RepositoryStatus` in T02b Gives has arrays for `commits` and `files`; `docs/build/conventions.md` section 5.1 rule 2.
- Status: answered

Answer: a.

## Q-587 requestPublication does not give id, at or decidedAt values for a request record

- Task: M3-S9-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T08 steps 4 and 5 and `PublicationRequestRecord` in `src/shared/records/messages.ts`
- Quote: "store the request with the commit of the mirror and the state `open`" and "store the request with the state `published`, the decision `approved` and `by` with the kind `automatic` and the name `publish setting`"
- Problem: The card does not say how the identifier of a new request is made, which time goes into `at`, whether an updated open request gets a new `at`, or which `decidedAt` the `published` request of the `allow` setting gets. `PublicationRequestRecord` has `at: number`, `decidedAt?: number`, and `id` of type `LongId`.
- Options: (a) `id` is `newLongId(controller.ids)`, `at` is `controller.clock.now()` on each request also for an open request that is updated, and `decidedAt` is that same time for a `published` record (b) another exact set of values
- Proposal: a, because `LongId` is the identifier type of the record, the clock gives the time, and GIT-54 publishes without a person at that moment.
- Evidence: `publicationRequestSchema` in `src/shared/records/messages.ts` has `id: LongId`, `at: Timestamp` and an optional `decidedAt`; `newLongId` is in `src/shared/records/identifiers.ts`.
- Status: answered

Answer: a.

## Q-588 requestPublication does not say how it reads the subject of the commit

- Task: M3-S9-T08
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T08 step 6
- Quote: "Without a title, use the subject of the commit."
- Problem: The step does not name a function or a git command that reads the subject of the commit from the mirror, nor what the title is if that read fails. The mirror path is known from `controllerFiles(controller.directories).mirror(project.id)`.
- Options: (a) `runGit(controller.clock, { directory: mirror, args: ["log", "-1", "--format=%s", commit] })`, use its trimmed standard output, and if it is not `success` or the text is empty use the empty title (b) another exact command and fallback
- Proposal: a, because `runGit` is the existing mirror reader and `log -1 --format=%s` gives exactly the subject; an empty title is valid in the record schema.
- Evidence: T07b step 3 uses the same format field `%s` for subjects; `PublicationRequestRecord.title` is `string` in `src/shared/records/messages.ts`.
- Status: answered

Answer: a.

## Q-589 no card says where the repeated agent.publish operation is recorded

- Task: M3-S9-T08b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T08b step 4, M3-S9-T08 steps 4 and 5, and `Files`
- Quote: "The same `op` two times gives the same answer and stores one request."
- Problem: `requestPublication` receives `operation`, but T08 steps 4 and 5 do not use it to record an operation or a result, and T08b step 2 only passes `op` to `requestPublication`; T08b Files does not name `src/controller/git-flow/publication-request.ts`, so the handler cannot add the record there either. `docs/specs/interfaces/link-messages.md` LNK-16 and LNK-17 require the receiver to record a change with its operation identifier before it starts and the result after it ends.
- Options: (a) T08 wraps the body of `requestPublication` in `runOperation` with `id` = `operation`, `method` = `"agent.publish"`, `object` = `workspaceId` and `paramsHash` = the SHA-256 of the JSON of `input` with sorted keys, and T08b adds `src/controller/git-flow/publication-request.ts` to its Files if any change remains (b) T08b `agentPublish` wraps the call in `runOperation` with those fields (c) another exact place and set of fields
- Proposal: a, because `requestPublication` already takes `operation` and owns the store write of the request, so one record covers the store write and the answer for both the `open` and `published` cases; no new file is needed if T08 does it.
- Evidence: T08 Gives `requestPublication(controller, workspaceId, input, operation)` and has no mention of `operation` in its steps; T08b step 2 says it returns the `Outcome` of `requestPublication`; T08b Files lists only catalog, agent-publish, start-controller and the test.
- Status: answered

Answer: a.

## Q-590 The not_a_person failure of decideRequest has no message text

- Task: M3-S9-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T09 step 2
- Quote: "An actor whose `kind` is not `person` gives `failure(\"not_a_person\", ...)` as the first check (GIT-36)."
- Problem: The message of the `not_a_person` failure is not given, and the person or client sees it.
- Options: (a) `Only a person can decide about a publication.` (b) `Only a person can approve or refuse a publication request.`
- Proposal: a, because the same check covers approval and refusal and names the restriction of GIT-36.
- Evidence: `check --warnings` reports `[failure-text] step 2 gives a failure without the text of its message: not_a_person`; no message was found in docs/specs or earlier questions.
- Status: answered

Answer: a.

## Q-591 decideRequest gives no operation identifier to publishCommit

- Task: M3-S9-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T09 step 5 and `publishCommit` in M3-S9-T02b
- Quote: "Then call `publishCommit` with the commit and the branch of the request (GIT-34), then store `published`."
- Problem: `publishCommit(controller, input, operation)` requires an operation identifier, but `decideRequest(controller, requestId, input, actor)` has no operation parameter and the step does not say which identifier it passes. The value also determines the identifier of the `runOperation` record in T02b step 1.
- Options: (a) pass the `requestId` (b) make a new operation identifier with `newOperationId(controller.ids, controller.clock)` for each approval (c) add an `operation` parameter to `decideRequest` in the Gives and pass the operation of `inbox.publish`
- Proposal: b, because two publications of two different requests must not share one `runOperation` identifier, and a repeated call of one approval returns `decided` before a push.
- Evidence: T09 `decideRequest` signature has no operation; T02b `publishCommit` has `operation: string` and derives `runOperation` id from `push:<operation>`; `newOperationId` is in `src/shared/records/identifiers.ts`.
- Status: answered

Answer: b.

## Q-592 decideRequest and continuePublications leave open their results for failures and unknowns

- Task: M3-S9-T09
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T09 steps 3, 4, 5 and 6
- Quote: "If the workspace does not answer, continue with the request: its commit is in the mirror." and "A `failure` of the push stores the state `open` again." and "In `continuePublications`, a request in the state `approved` becomes `published` if `verifyPush` gives `done`, and `open` again if it gives `not_done`."
- Problem: Several non-success results are not mapped: (1) a known `failure` or `unknown` of `fetchWorkspaceHead` in step 3, (2) a `failure` or `unknown` of `readRepositoryStatus` in `readRequestView` in steps 1 and 4, (3) the returned `Outcome` when `publishCommit` fails or gives `unknown` in step 5, and (4) the state and problem when `verifyPush` gives `unknown` for an `approved` request in `continuePublications` step 6.
- Options: (a) step 3: only an `unknown` of `fetchWorkspaceHead` continues with the request, and a `failure` returns that failure reason; readRequestView maps `no_branch` and `git_failed` to `git_failed`, an `unknown` stays, and `ahead: \"not_known\"` gives `unknown(\"no_answer\", <first cause>)`; a failed or unknown push is returned unchanged and a `failure` sets `open` while an `unknown` keeps `approved`; continuePublications keeps an `approved` request and raises no problem on an unknown check (b) another exact mapping for each of the four cases
- Proposal: a, because it keeps GIT-35's commit check and GIT-29's "not known" apart, and leaves the open `approved` request for the next controller start as required by the open-publication record.
- Evidence: `fetchWorkspaceHead` and `readRepositoryStatus` have failure and unknown results; `publishCommit` returns `Outcome<Published, PublishRefusal>` which includes `unknown`; `verifyPush` returns `Promise<Outcome<\"done\" | \"not_done\">>` which also includes `unknown`.
- Status: answered

Answer: a, with one more rule for step 3: for a workspace whose stored state is not `running`, do not call `fetchWorkspaceHead` and continue with the request, because its commit is in the mirror. A person can thus also decide about a workspace that is stopped.

## Q-593 OutsideSource has no value for the workspace that the Done when row names

- Task: M3-S9-T09b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T09b `Done when` and `src/shared/outside-text.ts`
- Quote: "The title and the body are marked as text from outside with the workspace as the source."
- Problem: `OutsideSource` is `"agent" | "repository" | "skill" | "web_page" | "service"`, so there is no `"workspace"` source for `outsideText` or for the `outside` map of `MethodDefinition`, and `src/shared/outside-text.ts` is not in this card's Files. Also `PublicationView` has `title: string` and `body: string`, while an `OutsideText` is a class value.
- Options: (a) use source `"agent"` for both fields: `outside: { title: "agent", body: "agent" }` on `inbox.publication`, and put `outsideText(title, "agent")` and `outsideText(body, "agent")` in the result with the workspace identifier as its context (b) add `"workspace"` to `OutsideSource` in `src/shared/outside-text.ts` and add that file to Files, and use that source (c) another exact marking
- Proposal: a, because the existing source list names an agent rather than a workspace and API-18 only checks the source value against the `outside` map; no new `OutsideSource` member is needed.
- Evidence: `src/shared/outside-text.ts:1` defines the five values; T09b Files does not include `outside-text.ts`; M3-S1-T04 says `outside` has paths of fields with their `OutsideSource`.
- Status: answered

Answer: a.

## Q-594 runPublish gives no rule for the operation identifier op

- Task: M3-S9-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T10 step 1 and `runPublish` in `src/agentcmd/commands/publish.ts`
- Quote: "It writes one JSON line `{ \"method\": \"agent.publish\", \"params\": { \"title\", \"body\", \"op\" } }`"
- Problem: The step does not say how `op` is made from `io.ids`, which is the only source in the `runPublish` signature; `newOperationId` needs a `Clock` and `IdSource.randomId` gives letters outside hexadecimal, while the link parameter `op` must match `^[0-9a-f]{32}$`.
- Options: (a) use `newLongId(io.ids)` (32 hexadecimal digits from `randomBytes(16)`) (b) change `io` in the Gives to add `clock: Clock` and use `newOperationId(io.ids, clock)`
- Proposal: a, because the signature already gives `ids` and no clock, and `OperationId` in `src/shared/records/identifiers.ts` accepts 32 hexadecimal digits.
- Evidence: `runPublish` Gives has `ids: IdSource` only; `operationSchema` in `src/shared/link/catalog.ts` is `^[0-9a-f]{32}$`; `newLongId` and `newOperationId` in `src/shared/records/identifiers.ts`.
- Status: answered

Answer: a.

## Q-595 runPublish has no Clock for its 600 second limit

- Task: M3-S9-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T10 step 3 and `runPublish` in `src/agentcmd/commands/publish.ts`
- Quote: "Without an answer in 600 seconds, or after an `unknown`, print `The result is not known. Run the command again.` on standard error and exit with 2."
- Problem: The `runPublish` `io` parameter has `socketPath`, `out`, `err` and `ids` but no `Clock`, so the 600 second limit has no time source; `docs/build/conventions.md` section 5.5 forbids a direct timer call outside the clock files and rule R7 checks it.
- Options: (a) add `clock: Clock` to `io` in the Gives and use `clock.after(600000, ...)` (b) use `systemClock` inside `runPublish` (c) another exact time source and constant name
- Proposal: a, because `main.ts` and unit tests can pass a `Clock` with the other `io` fields and the time limit can be tested without a real 600 seconds.
- Evidence: T10 Gives `runPublish(args: string[], io: { socketPath: string; out(text: string): void; err(text: string): void; ids: IdSource }): Promise<number>`; `docs/build/conventions.md` section 5.5.
- Status: answered

Answer: a. `main.ts` gives `systemClock`.

## Q-596 the answer line of guest.sock for agent.publish has no form

- Task: M3-S9-T10
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T10 steps 1 and 5 and `src/supervisor/guest-socket.ts`
- Quote: "reads one line with an `Outcome`" and "In `supervisor.ts`, a line of `guest.sock` with the method `agent.publish` goes there"
- Problem: The guest socket of M3-S3-T06b answers other lines with JSON of the form `{"ok":true}` or `{"ok":false,"e":"not available"}`, while `answerAgentPublish` returns an `Outcome` and `runPublish` must read an `Outcome` from the line. The card does not give the JSON fields that encode success, failure and unknown on this line, so the supervisor, `runPublish` and the test socket of T10 can disagree.
- Options: (a) the supervisor writes `JSON.stringify(outcome)` (`{"kind":"success","value":...}`, `{"kind":"failure","reason":...,"message":...}`, `{"kind":"unknown","cause":...,"message":...}`) and `runPublish` parses that object with `kind` (b) the supervisor keeps the `{"ok":...}` form with extra fields for the `Outcome` and `runPublish` reads them (c) another exact form
- Proposal: a, because the step says the line is an `Outcome`, and it needs no lossy conversion of `success`, `failure` and `unknown`.
- Evidence: `src/supervisor/guest-socket.ts` has `NOT_AVAILABLE_LINE = '{"ok":false,"e":"not available"}\n'`; M3-S3-T06b answer returns strings; T10 step 1 says reads one line with an `Outcome`.
- Status: answered

Answer: a. The two sides read the line with a schema. A line that does not have this form is `unknown("bad_answer", ...)` for `runPublish`.

## Q-597 branch_moved and confirmation-necessary give no message or detail place for the origin commit

- Task: M3-S9-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T11 steps 3 and 4 and the test of GIT-40
- Quote: "A porcelain line with `stale info` gives `branch_moved` with the new commit at the origin." and "`foreign_branch` and `branch_moved` give the code `confirmation-necessary`, with the commit at the origin in the detail."
- Problem: `pushCommit` returns `Outcome<{ note?: string }, PushRefusal | "branch_moved">`, which has no field for the commit of the branch at the origin, and step 3 gives no message or `externalText` for `branch_moved`. Step 4 says the commit is "in the detail" but `Handler.run` returns `Outcome<unknown, ErrorCode>` with no details field, and `ErrorBody` has only `externalText`. T12 step 5 needs the branch and the commit at the origin to print the confirmation question.
- Options: (a) step 3 gives `failure("branch_moved", "<branch> at the origin leads to <new commit>, which this workspace did not publish.", "<new commit>")`, and the `workspace.publish` handler puts that commit in `externalText` for both `foreign_branch` and `branch_moved`, which T12 reads from `ApiError.external` or the failure message (b) add a result field to `pushCommit` and a detail to the handler (c) another exact message and field
- Proposal: a, because it uses the existing failure message/external text of T11 step 2 for `foreign_branch`, needs no type change in `Gives`, and gives T12 both the branch from its argument and the commit from the error text.
- Evidence: T11 Gives `pushCommit` has no commit field; `ErrorBody` in `src/shared/errors/error-message.ts` has `external` and no `details`; T12 step 5 prints the branch and `<commit>` for `confirmation-necessary`.
- Status: answered

Answer: a.

## Q-598 the test of an unknown target branch cannot hang with the present hang mode

- Task: M3-S9-T11
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T11 test `GIT-39: an unknown branch state is not absent` and M3-S9-T04 step 3 and `src/testing/git-server.ts`
- Quote: "With the mode `hang` of the git server and the idle limit of the clock, the result is `unknown`, and no `POST` arrived."
- Problem: `startGitServer` in M3-S9-T04 keeps the mode `hang` for a `POST` with `command=fetch` only (`src/testing/git-server.ts`, `if ((mode === "cut" || mode === "hang") && isFetch)`), and a `git ls-remote` first gets the advertisement with `GET` and then normally sends a `POST` with `command=ls-refs` in git protocol v2. Thus the mode `hang` neither hangs the `ls-remote` of `examineTarget` nor leaves "no POST" as the request sequence.
- Options: (a) `hang` also hangs the `GET /<name>/info/refs` answer or the `ls-refs` POST, and the test expects one request that does not finish, not "no POST" (b) the test uses the mode `stop-in-answer` or a server that sends the advertisement slowly (c) another exact mode and assertion
- Proposal: a, because GIT-39 needs a branch read that has no answer, and the existing server mode already means a transfer that hangs; the test should assert that no push `POST` with `git-receive-pack` arrived, not that no POST arrived.
- Evidence: `src/testing/git-server.ts` hangs in `mode === "hang" && isFetch`; `git ls-remote` in the git protocol sends `command=ls-refs`; T11 step 1 uses `ls-remote`, while the test says "no `POST` arrived".
- Status: answered

Answer: With the mode `hang-refs` of Q-543: it holds the answer to `GET /<name>/info/refs` and to `command=ls-refs`. T04 adds it to `GitServerMode`, because this sprint comes before M3-S15. M3-S15-T12 then uses it and does not make it again. The test asserts that no request for `git-receive-pack` arrived. `hang` keeps its meaning.

## Q-599 statusText leaves open its short commit, cause and source parameter

- Task: M3-S9-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T12 step 1 and `statusText` in `src/cli/commands/publish.ts`
- Quote: "`statusText(status: RepositoryStatus, branch: string, source: string): string`" and "one line `<short commit> <subject>` for each commit ... and `Commits: not known (<cause>)` for a number that is not known."
- Problem: The step does not give the length of `<short commit>`, which entry of `status.causes` is `<cause>` when it is empty or has several entries, or what the `source` parameter of `statusText` is used for; step 1 names only `branch` and `inlineOutside` (which takes one text). Binary files also have `ChangedFile.binary`, and the step gives no line for them.
- Options: (a) `<short commit>` is the first 7 digits of `Commit.id`; `<cause>` is `status.causes[0] ?? "the cause is not known"`; `source` is unused in the text (or passed to no helper); a binary file prints `<additions> <deletions> <path>` with its numbers; (b) first 8 digits and the joined causes; (c) another exact set
- Proposal: a, because existing CLI commit references use a 7-digit short commit and the first cause is the one that stopped the count; keeping `source` in the signature for T12b needs no change.
- Evidence: `statusText` Gives has `source: string`; step 1 does not use it; `inlineOutside(text: string): string` in M3-S2-T12; no earlier question gives a short commit length.
- Status: answered

Answer: a, with two corrections: a binary file prints `binary <path>`, and the parameter `source` goes away if no line needs it, in T12 and in T12b.

## Q-600 the command printed for confirmation-necessary without a terminal is not given

- Task: M3-S9-T12
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T12 step 5 and the test `CLI-29: force replaces only the shown commit`
- Quote: "Without a terminal and without `--force`, change nothing, print the command with `--force` and exit with 1."
- Problem: The step gives no exact text for the printed command or its stream (standard output or standard error), and does not say how the branch and commit at the origin are read from the `confirmation-necessary` error.
- Options: (a) print `Run: manamurl publish <workspace> --force` on standard error, and read the branch from the command argument or `status.branch` and the commit from the `confirmation-necessary` error text/detail; (b) another exact line and stream
- Proposal: a, because `manamurl publish <workspace> --force` is the command of T12 step 3 without optional arguments, and the next-step pattern of the CLI puts a `Run:` command on standard error.
- Evidence: T12 step 5 has no exact command text; T11 step 4 only says the code is `confirmation-necessary` with the commit in the detail; the CLI error `next` pattern appears in other cards.
- Status: answered

Answer: a, with all the arguments of the call: `Run: manamurl publish <workspace> --force`, and also `--branch <branch>` if the person gave it. Without it, the repeated command would replace a different branch.

## Q-601 InboxDecision.print and the second line of inbox do not fit one text result

- Task: M3-S9-T12b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T12b steps 2 and 3 and `InboxDecision` in `src/cli/commands/inbox.ts`
- Quote: "For a publication, a second line has the last line of `statusText` (GIT-26)." and "`approve` for a publication prints `statusText`, the title and the body as a quote (`quoteOutside`)"
- Problem: `InboxDecision.print` returns one `text` for the entry, but `approve` needs `statusText` followed by a title and body quote, while `inbox` needs specifically the last line of `statusText` (the GIT-26 line) after the table. If `print` returns the full contents, the last line is the end of the body quote and not the GIT-26 line; if `print` returns only `statusText`, `approve` has no title and body from it. The step also does not give the `source` argument for `statusText` or `quoteOutside` (`PublicationView` has `workspaceId`, no workspace name).
- Options: (a) `print` returns the full display text in the order `statusText`, title, quoted body, and `inbox` keeps the last line of the `statusText` part (or calls `inbox.publication` itself to compute it); the source for both is the `workspaceId`; (b) `print` returns only the `statusText` part and `approve` calls `inbox.publication` again for the title and body quote; (c) another split and exact source value
- Proposal: a, because it keeps one call to `inbox.publication` per entry and no text depends on the workspace name, which `PublicationView` does not contain.
- Evidence: `InboxDecision.print` returns `{ text: string; commit?: string }`; `PublicationView` has `workspaceId`, `branch`, `title`, `body`, `status` and no name; step 2 says last line of `statusText`, step 3 says `statusText` then title then quote.
- Status: answered

Answer: a. `print` gives the line of GIT-26 as a separate field `summary` next to `text`, so that `inbox` does not look for it in a text from outside.

## Q-602 approve and refuse give no success text and no exact inbox table values

- Task: M3-S9-T12b
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T12b steps 2 and 3 and the test `CLI-29: approve publishes and refuse does not`
- Quote: "`inbox` prints a table with `ENTRY`, `KIND`, `WORKSPACE`, `TITLE` and `AGE`" and "`approve` for a publication ... sends `inbox.publish`"
- Problem: The step does not give the exact value of each table column (in particular whether `ENTRY` is the request id, whether `WORKSPACE` is the workspace name or its identifier, and the format of `AGE`), nor what `approve` and `refuse` print on success after `inbox.publish` returns `{ approved, at }`.
- Options: (a) `ENTRY` is `entry.id`, `WORKSPACE` is the workspace name from the state list, `AGE` is seconds or `0s`/`5m` text, and `approve` prints `The request is approved.` / `refuse` prints `The request is refused.`; (b) `ENTRY` is the first 10 characters of the id, `WORKSPACE` is `workspaceId`, `AGE` is milliseconds, and no success line; (c) another exact table and success text
- Proposal: a, because the person selects an entry by its identifier, names a workspace by its name, and needs a confirmation line after a change that has no other output in this card.
- Evidence: no column format or success line appears in T12b steps 2 to 5 or in the tests; `RequestEntry` has both `workspaceId` and `title`; `inbox.publish` returns only `{ approved, at }`.
- Status: answered

Answer: a. `ENTRY` is the full identifier. `AGE` has the form `<n>s`, `<n>m`, `<n>h` or `<n>d`, with the largest unit that gives at least 1. `TITLE` goes through `inlineOutside`.

## Q-603 pullToDirectory gives no way to report a failed branch in the everything case

- Task: M3-S9-T13
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T13 step 5 and `Pulled` in `src/shared/api/repository.ts`
- Quote: "A name whose parent is a branch of the directory gives `git_failed` for this name, and the others continue."
- Problem: `pullToDirectory` returns one `Outcome<Pulled, PullRefusal>`, and `Pulled` has only `branches: { name; head }[]`, `leftOut` and `dirtyFiles`. There is no per-branch failure field or list of failed names, so a `git_failed` "for this name" cannot be returned while the other branches continue, and it is not stated whether the whole result is a failure or a success that leaves the name out.
- Options: (a) add a field `failed: { name: string; cause: string }[]` to `Pulled` and continue with the other branches, or fail the whole result only if no branch was copied (b) fail the whole call with `failure("git_failed", ...)` naming the branch and do not continue (c) another exact result field and rule
- Proposal: a, because the step says "the others continue" and a caller like `manamurl pull --all` must show which branch did not come; changing `Pulled` is an addition to the specification.
- Evidence: T13 Gives `type Pulled = { branches: { name: string; head: string }[]; leftOut: boolean | "not_known"; dirtyFiles: number | "not_known" }`; step 5 names `git_failed` per name.
- Status: answered

Answer: a. If no branch was copied, the result is `failure("git_failed", ...)` with the first cause. `manamurl pull` prints each failed name with its cause and ends with 1.

## Q-604 the demonstration does not name how it starts or prompts the scripted agent or changes the setting

- Task: M3-S9-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T14 steps 2 to 6 and `Uses`
- Quote: "Step 1: `manamurl new \"$ echo hi > hi.txt && git add hi.txt && git commit -m hi && manamurl publish --title hi\"`" and "Step 3: a second prompt makes a commit and asks again, then a third one makes one more commit." and "Step 4: set `deny` and print the error in the terminal of the agent. Set `allow` and print the commit at the origin."
- Problem: `waitForText` in `Uses` needs a `ScriptedWorkspace`, but `startScriptedWorkspace` and `E2eTarget` are not in `Uses` and the steps do not say how the script gets it. The steps also do not say how it sends the second, third and `hostilePrompt` prompts to the agent terminal (no command or helper is named) or how it changes the project setting to `deny` and `allow` (`manamurl project set` or `controller.projects.set` and its project identifier). Step 6 also does not say how `publish` follows `hostilePrompt`.
- Options: (a) add `startScriptedWorkspace` and `E2eTarget` to `Uses`, use it on the running controller home, send each later prompt with `workspace.type`, change the setting with `controller.projects.set` (`ProjectService` in `Uses`) and append `$ manamurl publish --title hostile` to the hostile prompt; (b) use only `runCli` commands and name the exact commands for the later prompts and the setting changes; (c) another exact set of helpers and calls
- Proposal: a, because the script already has `waitForText` in `Uses` and that helper belongs to `ScriptedWorkspace`; `manamurl project set` needs a project identifier that the script has from the project it added.
- Evidence: T14 `Uses` has `waitForText` but not `startScriptedWorkspace`, `E2eTarget`, `workspace.type` (in the `M3-S3-T03` Gives), `ProjectService.set`, or any prompt-sending command; steps 3, 4 and 6 name no such call.
- Status: answered

Answer: a, without `openE2eTarget`: a demonstration makes its own `E2eTarget` value (Q-124). The list `Uses` of the card stays as it is; the builder can import the names of the question from their source files.

## Q-605 the demonstration has no named way to remove the engine objects it leaves

- Task: M3-S9-T14
- Date: 2026-12-31
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-09.md M3-S9-T14 step 7 and `Done when`
- Quote: "At the end, also after a failure, remove all objects of the demonstration" and "The script leaves no container, volume or network of its controller."
- Problem: The card does not name how the script lists and removes the containers, volumes and networks of its workspaces, nor the helper that gives their names. `Uses` does not include `workspaceNames`, `repositoryVolumeName`, `readEngine`, `changeEngine`, `controllerFiles`, `workspaceKind`, `projectKind` or an engine access; the existing demonstrations use these helpers for exactly this cleanup.
- Options: (a) add those helpers to `Uses` and remove each workspace's main/gate/engine container, its network, its code/home/engine/owner volumes and the project's repository volume as the M2-S11 demonstration does; (b) call `controller.stop()` and `manamurl rm --force` for each workspace; (c) another exact cleanup
- Proposal: a, because `controller.stop()` does not remove the objects of a workspace and `manamurl rm --force` waits for a confirmation request, while the existing `scripts/dev/demo-m2-s11.ts` removes them directly through the engine.
- Evidence: `scripts/dev/demo-m2-s11.ts` imports `workspaceNames`, `repositoryVolumeName`, `readEngine`, `changeEngine` and removes those objects in `cleanUp`; T14 `Uses` names none of them and has no `EngineAccess` entry.
- Status: answered

Answer: a. The script removes only the objects with the identifiers of its own workspaces and its own project. The list `Uses` of the card stays as it is; the builder can import the names of the question from their source files.

## Q-606 the card has no dependency on the commands and the real Docker that it needs

- Task: M3-S14-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-14.md M3-S14-T01, line `Depends on` and step 1
- Quote: "Write the output of `docker info --format json` of this machine to `docker-info-rootful.json`."
- Problem: The end-to-end test uses `manamurl status --json` and `manamurl host set --engine`, but the card depended on nothing. The workspaces of the agents have no rootful Docker, and an agent then invented the file.
- Options: (a) add the dependencies, and do the card only with an output of a real rootful Docker 27.1 or newer that a person gives (b) accept an invented file
- Proposal: a, because a test on an invented answer examines only the invention
- Evidence: `docker version --format '{{.Server.Version}}'` gives `5.7.0`, which is Podman
- Status: answered

Answer: a. `Uses` names M3-S2-T03 and M3-S2-T06b, thus the card comes after them. The orchestrator starts it only when a person gave the output. The builder never writes a value into the file that is not in this output, except `"removed"`.

## Q-607 startTestController cannot be imported outside the test runner

- Task: M3-S1-T11
- Date: 2026-12-31
- Kind: card fault
- Where: docs/build/m3-agent/sprint-01.md M3-S1-T11 step 1; src/testing/test-controller.ts
- Quote: "starts the controller with `startTestController({ home, clock: systemClock, ids: systemIdSource })`, calls `seed()`"
- Problem: `src/testing/test-controller.ts` imports `src/testing/isolation.ts`, which calls `beforeAll` at module level (Q-124). `seed()` also made identifiers of 8 letters and digits, but `agent.seen` accepts only a short identifier.
- Options: (a) the script starts the controller with `startController` and writes the two records itself (b) the script replaces the isolation module with a mock
- Proposal: a, because Q-124 has the same answer
- Evidence: bun scripts/dev/demo-m3-s1.ts: error: Cannot use beforeAll() outside of the test runner
- Status: answered

Answer: a. The script uses `startController` with `systemClock` and `systemIdSource`, and writes one project and one workspace with `newShortId`, in the same form as `seed()`. It uses no mock and does not import `bun:test`. A machine without `/etc/machine-id` gets `MANAMURL_MACHINE_VALUE` from the person that runs the script, not from the script. `seed()` now makes correct short identifiers.
