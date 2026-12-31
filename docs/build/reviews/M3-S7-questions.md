# M3-S7 preparation questions
## M3-S7 question 1 M3-S7-T02: extending LoginRecord breaks earlier tests that Files does not name

- Task: M3-S7-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T02 line Files and step 1; src/controller/data-model/credential-records.test.ts and src/controller/data-model/remove-others.test.ts
- Quote: "In `credentials.ts` of the records, extend the schema of `loginKind` to `LoginRecord`. The new fields `group`, `account`, `without`, `gitOnly`, `git` and `at` have no private value."
- Problem: The source `loginSchema` is strict and the two existing test files construct login records without the new required fields, so both fail after the schema changes. Both files are outside the card's Files line.
- Options: (a) allow M3-S7-T02 to change `src/controller/data-model/credential-records.test.ts` and `src/controller/data-model/remove-others.test.ts` only to give the new required fields of their login fixtures (b) make the new fields optional in the schema (c) another owner decision
- Proposal: a, because the card's Gives makes the fields required in `LoginRecord` and the fixtures must match it; no assertion changes.
- Evidence: `src/shared/records/credentials.ts` line 13 uses `z.strictObject`; the fixtures are at `credential-records.test.ts:54-63` and `remove-others.test.ts:356-364`.
- Status: open
## M3-S7 question 2 M3-S7-T02: save and removeLogin have no exact failure messages or rule for a partial change

- Task: M3-S7-T02
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T02 steps 4 and 5 and the Gives of `CredentialStore`
- Quote: "`save` writes the values first and then the record." / "`removeLogin` removes the record first and then the values."
- Problem: `CredentialRefusal` includes `not_readable`, `not_writable` and `store_refused`, but the card gives no message text for the failures of `save` and `removeLogin` and does not say what result follows when the first write succeeds and the second fails.
- Options: (a) propagate the message of the underlying `PrivateValues` or `Store` failure; if the record write fails after the values write, try to delete the written login value and give `failure("store_refused", <store message>)`; if the value delete fails after the record delete, give `failure("not_writable", <value message>)` (b) propagate the messages and leave the successful first half as it is (c) another owner decision
- Proposal: a, because it gives the exact message from the source that failed and does not leave an unused private value behind a failed save.
- Evidence: `src/controller/components/private-values.ts` and `src/controller/store/store.ts` carry their own messages; the card leaves the mapping to `CredentialRefusal` open.
- Status: open
## M3-S7 question 3 M3-S7-T03: loginViews has no field mapping and no answer for an unreadable key file

- Task: M3-S7-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T03 step 3 and the Gives of `loginViews`
- Quote: "Export `loginViews`: one entry for each stored login, and one for each stored key with the provider as `id`, `group` `models`, `use` `key` and `signedIn` `true`."
- Problem: `Login` has `use`, `signedIn`, `harnesses`, `projects`, `at`, `expiresAt`, `account`, `problem` and `copies`, but the card does not say which values a stored login entry gets for `use`, `signedIn` and the absent optional fields, nor what list `loginViews` returns when `keys.names()` gives `failure("not_readable")` and number and identifiers of keys are unknown.
- Options: (a) for a stored login set `use: "login"`, `signedIn: true`, copy `name`, `group`, `account`, `at`, `expiresAt`, `harnesses`, `projects`, and compute `copies`; when `keys.names()` fails return the login entries plus one key entry with id `keys` and `problem` `The key file is not readable.` (b) when `keys.names()` fails return only the login entries with no key entry and set `problem` on the login entries (c) another owner decision
- Proposal: a, because the view must show the `problem` `The key file is not readable.` and `Login` requires a non-empty id for an entry.
- Evidence: `Login` in table 16 of docs/specs/interfaces/server-interface.md; `keys.names()` in the Gives of T02 returns only names or `not_readable`.
- Status: open
## M3-S7 question 4 M3-S7-T03: login.token has no exact method what or failure messages

- Task: M3-S7-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T03 steps 1 and 4
- Quote: "define `login.token` with `defineMethod`, the class `record` and the result `Login`." / "An empty token or a token with a line feed gives `parameter-not-valid`. An unknown provider gives `object-not-known`."
- Problem: `defineMethod` requires `what` and the handler failures need message texts, but the card gives none and no requirement or source file decides them for `login.token`.
- Options: (a) `what`: `The key was not stored.`; messages: `The token is empty or has a line feed.`, `The provider is not known.`, `The key file is not readable.`, `The key file is not writable.` (b) another exact set
- Proposal: a, because these sentences name the input or file that refused and match the message forms of the other server methods.
- Evidence: `MethodDefinition` in the Gives of M3-S1-T03 and M3-S1-T04 has required `what`; T03 step 4 names the reasons only.
- Status: open
## M3-S7 question 5 M3-S7-T04: typed account and signIn elements break an earlier definition fixture

- Task: M3-S7-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04 line Files and step 1; src/controller/data-model/harness-file.test.ts
- Quote: "In `harness-definition.ts`, give the elements a form ...: `accounts` is a map from a provider identifier to an `AccountElement`, and \"signIn\" is a map from a provider identifier to a `SignInElement`."
- Problem: The existing test `DAT-36: a definition with each name of table 10 is accepted` uses `accounts: { alpha: { token: "one" } }` and `signIn: { url: "https://login.example.test" }`, which the new schemas refuse because they lack `needsRefresh` and `command`. That test file is not in the card's Files line.
- Options: (a) allow M3-S7-T04 to change `src/controller/data-model/harness-file.test.ts` only to replace the two fixture objects with valid `AccountElement` and `SignInElement` values (b) make the new fields optional (c) another owner decision
- Proposal: a, because the card gives both new element types with required fields and T04's own test requires `needsRefresh` to be required.
- Evidence: `src/controller/data-model/harness-file.test.ts:33` and `:37`; `src/shared/harness-definition.ts:29` and `:33` currently use `z.record(z.string(), z.unknown())`.
- Status: open
## M3-S7 question 6 M3-S7-T04: the sign-in script has no exit code after `sign-in refused`

- Task: M3-S7-T04
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04 step 6; M3-S7-T13 step 2
- Quote: "It prints `signed in` or `sign-in refused`." / "`manamurl login <provider>` ... sends `login.save` ... after the program of the room ended with 0. Else it sends `login.close` and exits with 1."
- Problem: Step 6 gives the two printed words but not the exit code of the script on a refused sign-in; T13 decides between saving and closing from that exit code, so the script cannot be written without a choice.
- Options: (a) the script exits with 0 after `signed in` and with 1 after `sign-in refused` (b) the script exits with 0 in both cases and the CLI uses the printed text (c) another owner decision
- Proposal: a, because the shell's `curl -s -f` failure naturally sets a nonzero status and T13 already keys the next step on exit code 0.
- Evidence: T04 step 6 names only the two printed texts; T13 step 2 uses the exit code of the room program.
- Status: open
## M3-S7 question 7 M3-S7-T04b: RoomRefusal reasons and close failures have no mapping or message texts

- Task: M3-S7-T04b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04b Gives `RoomRefusal`, steps 1 to 7 and Done when
- Quote: "`type RoomRefusal = \"host_not_online\" | \"no_image\" | \"not_started\"`" / "`close` ends the link and removes the container, the gate and the network."
- Problem: The card gives the three refusal reasons but does not say which failure of the host, images or container maps to each one, and gives no message text for them or for a `failure`/`unknown` of `close` and `removeOld`.
- Options: (a) a host lookup failure or unknown gives `host_not_online` with `The host is not online.`; a `harnessImages` failure gives `no_image` with its message; a failed container start gives `not_started` with its message; `close`/`removeOld` propagate the engine failure or unknown and add the path or object name to `cause` (b) another exact set
- Proposal: a, because the first two messages already exist in the source lifecycle (`hostNotOnline` in `src/controller/lifecycle/open-lifecycle.ts`) and `harnessImages` already carries its message.
- Evidence: `harnessImages` Gives in T03c returns `failure("no_image", <its message>)`; the RoomRefusal type is in T04b without a step that maps it.
- Status: open
## M3-S7 question 8 M3-S7-T04c: the five login methods have no exact what, messages or error-code map

- Task: M3-S7-T04c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04c steps 1, 2, 3, 4 and 6
- Quote: "define the five methods with `defineMethod`." / "An absent access token, or a value that is not a text, gives `bad_file`."
- Problem: `defineMethod` requires `what`; the card gives neither `what` texts nor failure messages for the five methods, the message of `readAccountFile`'s `bad_file`, or the maps for `person_only` and `CredentialRefusal` in `login.save`.
- Options: (a) `what` texts `The room was not opened.`, `The text was not sent.`, `The files were not read.`, `The login was not saved.`, `The room was not closed.`; `readAccountFile` message `The account file is not complete.`; map `not_readable` to `file-not-readable`, `not_writable` to `file-not-writable`, `store_refused` to `store-not-writable`, `person_only` to `state-not-permitted` (b) another exact set
- Proposal: a, because it follows the existing code map of M2-S6 and the code names in T04c step 6.
- Evidence: `MethodDefinition` requires `what`; T04c step 6 maps only `bad_file`, an absent file, `no_sign_in` and `no_link`.
- Status: open
## M3-S7 question 9 M3-S7-T04c: login.save ignores its files list and saveAccount leaves record defaults open

- Task: M3-S7-T04c
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T04c steps 3, 5 and 6
- Quote: "`login.save({ room: string; name: string; files: string[]; projects: string[] | \"all\" }): Login`" / "`saveAccount` ... calls `save` of `CredentialStore` with the provider identifier as the login identifier ... `group` `models`, `projects` `all` and the harnesses whose `accounts` has the provider."
- Problem: Step 6 reads only the one account file and never says what the `files` parameter does, what `login.found` uses for file sizes, or which `name`, `without` and `gitOnly` values `saveAccount` stores when `name` is absent and the record requires all three.
- Options: (a) `files` is only the list of file paths from `login.found` that must be in the room before save (the account path must be one); `name` defaults to the provider identifier; `without` is `[]` and `gitOnly` `false`; `login.found` reads sizes with `exec` `stat -c %s` (b) another exact behavior
- Proposal: a, because it uses the server-interface parameter and produces every required field of `NewLogin` without a second value.
- Evidence: `NewLogin` in T02 requires `name`, `without` and `gitOnly`; T04c step 3 mentions only paths and sizes; T04c step 6 does not mention `files`.
- Status: open
## M3-S7 question 10 M3-S7-T05: buildHarnessEnvironment has no result for an absent key or an unreadable login value

- Task: M3-S7-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T05 step 6 and the Gives of `buildHarnessEnvironment`
- Quote: "In `buildHarnessEnvironment`, use the function with the names of `keys.names()` in the place of the selection by name. `hasAccountToken` is `true` if one entry comes from a login."
- Problem: The card does not say what `buildHarnessEnvironment` returns when a selected key name is absent from `keys.get`, when `values(loginId)` gives `failure("not_readable")`, or when a selected login has no `accessToken`; it also does not say whether `hasAccountToken` requires a token value or only a login entry.
- Options: (a) an absent key is omitted; `failure("not_readable")` of `values` goes back as `failure("not_readable", <its message>)`; a login entry with no `accessToken` is omitted; `hasAccountToken` is `true` only when an environment variable was filled from a login (b) another exact behavior
- Proposal: a, because T03b already says an absent key is an absent variable and a not-readable file must not become an empty environment.
- Evidence: `KeyStore.get` returns `Found<Secret>`; `CredentialStore.values` returns `Outcome<Found<LoginValues>, "not_readable">`; step 6 stops at the empty-credential refusal.
- Status: open
## M3-S7 question 11 M3-S7-T06: makeWorkspaceCopy has no message text for bad_file

- Task: M3-S7-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T06 step 1
- Quote: "Without `file` in the element, or without an access token in the values, it gives `[]` or `failure(\"bad_file\", ...)`."
- Problem: The failure reason `bad_file` needs a message and no requirement or source file decides it; the sentence also does not say which of the two conditions gives the empty list and which gives the failure.
- Options: (a) without `file` gives `success([])`; without an access token gives `failure("bad_file", "The login has no access token.")` (b) another exact pair
- Proposal: a, because the order of the two conditions matches the two results and the message names the missing value for a person.
- Evidence: `Outcome<LoginCopy[], "bad_file">` in Gives; `failure` requires a message; T04c's `readAccountFile` uses the same reason for an incomplete file.
- Status: open
## M3-S7 question 12 M3-S7-T06: the expiry field has no unit for a workspace copy

- Task: M3-S7-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T06 step 2, M3-S7-T04 `AccountElement`, and M3-S7-T01 step 5
- Quote: "`content` is a new JSON object with only the fields that `file.fields` names: ... the expiration time and the account if they are known."
- Problem: T01 finds `expiresUnit` (`ms` or `s`) and T04c reads an expiry below 10^11 as seconds, but `AccountElement.file` has no `expiresUnit` field and `LoginRecord.expiresAt` has no stated unit, so `makeWorkspaceCopy` cannot know whether to write milliseconds or seconds for a harness that expects seconds.
- Options: (a) add `expiresUnit?: "ms" | "s"` to `AccountElement.file` (Gives of T04), set it in the Claude definition from `credentialFields.expiresUnit`, store `LoginRecord.expiresAt` in milliseconds, and convert in `makeWorkspaceCopy` to the field's unit (b) declare that every workspace copy writes milliseconds and remove the `expiresUnit` conversion (c) another owner decision
- Proposal: a, because T01 already records the unit as a fact and T04c already normalizes the stored time to milliseconds by threshold.
- Evidence: `credentialFields` in T01 has `expiresUnit`; `AccountElement` in T04 has only `fields: { access, refresh?, expires?, account? }`.
- Status: open
## M3-S7 question 13 M3-S7-T07: not_permitted and bad_target have no exact message texts

- Task: M3-S7-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T07 steps 3 and 5 and Done when
- Quote: "An empty `controller`, an empty `revision` or a different controller than `owner` gives `failure(\"not_permitted\", ...)`." / "If the file is not a JSON object, change nothing and give `failure(\"bad_target\", <path>)`."
- Problem: The card gives no message text for any `not_permitted` failure, no exact form of the `bad_target` message, and no reason or message when an existing entry file cannot be read (its Done when only says it is a failure).
- Options: (a) `failure("not_permitted", "The login request is not for this workspace.")`; `failure("bad_target", `${path} is not a JSON object.`)`; a file that `openInside` refuses gives `failure("not_permitted", <openInside message>)` and an unreadable existing JSON file gives `failure("bad_target", <the message of openInside>)` (b) another exact set
- Proposal: a, because LNK-30 only requires refusal and the message names the path or the scope check, in the form of the source `openInside` messages.
- Evidence: T07 step 3 uses `...`; step 5 writes a placeholder `<path>`; `installLogins` reasons are `not_permitted | bad_target | not_writable`.
- Status: open
## M3-S7 question 14 M3-S7-T07: installLogins has no rule for a failed git setting, a failed removal or an absent owner

- Task: M3-S7-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T07 steps 7 and 8
- Quote: "With `gitStore`, run `git config --global credential.helper store`. If it is `false` and the record has `true`, unset it." / "`owner` is the `controllerId` that `owner()` of the `OwnerGate` gives."
- Problem: The card gives no result or message when the git command fails, when `removeCopy` of an omitted copy fails during `installLogins`, or when `owner()` gives `failure`, `unknown` or an absent record.
- Options: (a) a failed git command gives `failure("not_writable", <git error text>)`; a failed removal gives `failure` with the `removeCopy` reason and message and keeps the rest of the list written; an absent owner record or a non-success of `owner()` gives `failure("not_permitted", "The workspace has no ownership record.")` or the failure/unknown of `owner()` unchanged (b) another exact set
- Proposal: a, because a change that cannot complete must fail closed and the removal reason already exists in `removeCopy`.
- Evidence: `OwnerGate.owner()` returns `Promise<Outcome<Found<OwnershipRecord>>>`; `removeCopy` returns `Outcome<true, "bad_target" | "not_writable">`; T07 steps 7 and 8 leave the results open.
- Status: open
## M3-S7 question 15 M3-S7-T08: no_link has no message and the login-copies problem has no fields

- Task: M3-S7-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T08 steps 4 and 5
- Quote: "Without a link it gives `failure(\"no_link\", ...)`." / "It raises the problem `login-copies:<workspace id>` with the cause, and the next step `Start the agent again with: manamurl launch <workspace>`."
- Problem: The card gives no message for `no_link`, and `Problems.raise` needs an `ErrorBody` whose `what`, `code`, `outcome` and `request` are not given; `<workspace>` in the next step is also not decided (identifier or name).
- Options: (a) `failure("no_link", "The workspace has no link.")`; problem uses `code: "login-copies-not-sent"`, `outcome: "failure"`, `what: "The login copies of workspace ${workspaceId} were not sent."`, `cause: { known: true, text: <message of the failure or unknown> }`, `next: "Start the agent again with: manamurl launch ${workspaceName}."`, `request: newRequestId(controller.ids)` (b) another exact set
- Proposal: a, because the message matches the `workspace-no-answer` text of M3-S1-T08b and the CLI selects a workspace by its name.
- Evidence: T08 step 4 has `...`; `Problems.raise(key, error: ErrorBody)` in M0-S4-T08 requires all fields; T08 step 5 writes a placeholder.
- Status: open
## M3-S7 question 16 M3-S7-T08: the copies assertion conflicts with sendLogins and copy records cannot be linked to logins

- Task: M3-S7-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T08 step 4, Gives and test `LGN-13: an empty list of projects gives no copy`
- Quote: "`sendLogins(...): Promise<Outcome<{ copies: number }, ...>>`" / "With `projects` `[]`, `copies` is `[]`. With `all`, it has one entry for each of the two projects."
- Problem: `copies` in the Gives is a number, while the test treats it as a list of two entries for two projects; moreover `LoginPutParams.copies` carries only path, entry, content and revision, so step 4 cannot tell which login identifier each copy belongs to when it writes `credentialCopyKind` records.
- Options: (a) the test means the `copies` array of the `login.put` request for each of two workspaces (empty for `projects: []`, one entry per workspace for `all`), and `sendLogins` keeps its `{ copies: number }` count; for the copy records, `loginListOf` also returns the login identifiers and record revisions for the selected copies (b) change the Gives and test to another shape (c) another owner decision
- Proposal: a, because it keeps the published Gives of `sendLogins` and makes the credential copy records possible; the person can correct the test wording to name the request's `copies`.
- Evidence: `credentialCopyKind` requires `credential` and numeric `revision`; `LoginPutParams.copies[].revision` is a text and has no login identifier.
- Status: open
## M3-S7 question 17 M3-S7-T08b: login.put, login.update and login.out have no exact what, messages or error codes

- Task: M3-S7-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T08b steps 3, 4, 5 and 6
- Quote: "define the three methods with `defineMethod` and the class `record`." / "`use` gives `function-not-available` in this sprint."
- Problem: The card gives no `what` texts or failure messages for the three methods and no error code or result when `login.put` has an unknown `id`, when paths are invalid, when `login.update` or `login.out` has an unknown id, or when `use` is given.
- Options: (a) `what` texts `The login was not stored.`, `The login was not changed.`, `The login was not deleted.`; unknown or invalid `id` gives `object-not-known` with `The login is not known.`; bad path or size gives `parameter-not-valid` with `A file path or size is not permitted.`; `use` gives `function-not-available` with `The use of a login cannot be changed yet.` (b) another exact set
- Proposal: a, because the code names follow the existing server error codes and the sentences say which operation refused.
- Evidence: `MethodDefinition` requires `what`; step 4 names `parameter-not-valid` only; step 5 names only `function-not-available`.
- Status: open
## M3-S7 question 18 M3-S7-T08b: sendToAll does not say which sendLogins failures go to waits or how an initial start resends

- Task: M3-S7-T08b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T08b steps 1 and 2
- Quote: "A workspace without a link, or with an `unknown`, goes into `waits` and into a set of the class." / "`onLinkOpen` sends the list again to a workspace of this set, and to each workspace after a start of the controller."
- Problem: `sendLogins` can return `failure("no_link")`, `failure("not_readable")`, `failure("refused")` or `unknown`; the card mentions only "without a link" and `unknown`, leaving the other three results unclear. It also does not say how the controller sends to each workspace after a start, because `onLinkOpen` only fires when a link opens.
- Options: (a) `no_link` and `unknown` go into `waits`; `not_readable` and `refused` go into `waits` too because the next link open may succeed; `onLinkOpen` is registered at start and each workspace that already has an open link gets `sendLogins` once, and a workspace in the set is sent again only when its link opens (b) only `no_link` and `unknown` go into `waits`, and the other failures are only logged (c) another exact decision
- Proposal: a, because LGN-21 says the controller must try on each link presentation and a refusal of one link does not make the next list old.
- Evidence: `sendLogins` Gives has four result reasons; `onLinkOpen` in `src/controller/lifecycle/control.ts` only calls its listener on a status change to `open`.
- Status: open
## M3-S7 question 19 M3-S7-T09: removeInstalledCopies leaves the record form, stderr text and time limit open

- Task: M3-S7-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T09 steps 2, 3 and 4
- Quote: "If `left` is empty, delete the record." / "Write each item of `left` as one line to standard error." / "It has a limit of 5000 ms."
- Problem: The card does not say whether deleting the record removes the `.manamurl/login-copies.json` file or writes an empty copy list, what the one stderr line contains, or what result and message follow when the 5000 ms limit is reached.
- Options: (a) delete the record file by unlinking it; stderr line is `<path>: <cause>`; at 5000 ms the stop sequence continues without waiting and writes `The login copies could not all be removed in time.` to stderr; `removeInstalledCopies` returns the `removed` and `left` collected so far (b) another exact set
- Proposal: a, because the record file is absent after an empty list and the line names the copy and cause without a secret; the stop must continue inside its container limit.
- Evidence: `writeCopyRecord` and `removeCopy` have no delete function; T09 Done when requires the removal to end in 5 seconds.
- Status: open
## M3-S7 question 20 M3-S7-T10: the two functions of login-look.ts have no names and the log entry has no fields

- Task: M3-S7-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10 step 2 and step 4
- Quote: "In `login-look.ts`, export the two functions." / "In `supervisor.ts`, add the two handlers. Log the paths and never the contents."
- Problem: The Gives line names only the catalog methods `login.look (link)` and `login.changed (link)`, not the two exported functions in `login-look.ts` that `supervisor.ts` must import, and step 4 gives no event, message or code for its log entries.
- Options: (a) export `loginLook(params: unknown, home: string): Promise<Outcome<unknown>>` and `loginChanged(params: unknown, home: string): Promise<Outcome<unknown>>`; log entries `{ level: "debug", event: "supervisor.login_look", message: "The supervisor read login copies.", cause: <paths joined by comma> }` and `{ level: "debug", event: "supervisor.login_changed", message: "The supervisor checked login copies.", cause: <paths> }` (b) another exact set
- Proposal: a, because the names follow the method names and the log entry carries only paths, as step 4 requires.
- Evidence: Gives lists only the two catalog rows; `supervisor.ts` handlers in the source use methods of `LinkHandlers`; T10 step 4 names no event or message.
- Status: open
## M3-S7 question 21 M3-S7-T10: making login.look and login.changed ready breaks schemas.test.ts, which Files does not name

- Task: M3-S7-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10 line Files and step 1; src/shared/link/schemas.test.ts
- Quote: "In `LINK_CATALOG`, fill the rows `login.look` and `login.changed` with the class `read` and the limit of 60000 ms."
- Problem: The source test `LNK-12: an unknown optional field has no effect` expects exactly 24 ready rows and a valid sample in `validParams` for each ready row; two more ready rows fail both checks, and the test file is not in the card's Files line (the same holds for T07's `login.put`).
- Options: (a) allow M3-S7-T07 to change `src/shared/link/schemas.test.ts` for `login.put` and M3-S7-T10 for `login.look` and `login.changed`: add valid parameter samples and raise the expected ready count to 25 and 27 (b) make the rows ready but keep the count wrong (c) another owner decision
- Proposal: a, because the catalog test must accept the new ready methods; only the samples and count change, no assertion of behavior weakens.
- Evidence: `src/shared/link/schemas.test.ts:80` `expect(ready.length).toBe(24)` and the loop requires `validParams[method]`; `LINK_CATALOG` currently has the three rows with `notReady`.
- Status: open
## M3-S7 question 22 M3-S7-T10: login.look and login.changed leave their failure and over-limit results open

- Task: M3-S7-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10 steps 2 and 3
- Quote: "`login.look` opens each path with `openInside` for the home directory, at most 16 paths." / "A record that is not readable gives `failure`."
- Problem: The card does not say what happens for more than 16 paths, whether the request is refused or the list is cut, and gives no reason or message for `login.changed` when the copy record is not readable or absent.
- Options: (a) more than 16 paths is refused by the catalog parameter schema and the handler gives `failure("bad_request", "At most 16 paths are permitted.")`; an absent record gives `{ paths: [] }`; an unreadable record returns `failure("not_readable", <readCopyRecord message>)` (b) another exact behavior
- Proposal: a, because a cut list would hide files and the source `openInside` already has the `not_readable` message to pass on.
- Evidence: T10 step 2 fixes only the number 16; step 3 says only "gives `failure`".
- Status: open
## M3-S7 question 23 M3-S7-T10b: login.adopt has no exact what, messages or error-code map

- Task: M3-S7-T10b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10b step 6 and the Gives of `importLogin`
- Quote: "Define `login.adopt` with the class `external`, and add its handler: `no_sign_in` and `bad_file` give `login-absent`, `no_link` gives `workspace-no-answer`."
- Problem: The card gives no `what` for `login.adopt`, no failure messages for its reasons, and no error-code map for `person_only` or the three `CredentialRefusal` reasons that `importLogin` can also return.
- Options: (a) `what: "The sign-in of the workspace was not imported."`; messages: `The workspace has no sign-in.`, `The sign-in file is not complete.`, `The workspace has no link.`; map `person_only` to `state-not-permitted`, `not_readable` to `file-not-readable`, `not_writable` to `file-not-writable`, `store_refused` to `store-not-writable` (b) another exact set
- Proposal: a, because it completes the partial map in step 6 with the existing code names from T04c and uses one sentence per refusal.
- Evidence: `importLogin` Gives lists `"person_only" | "no_sign_in" | "bad_file" | "no_link" | CredentialRefusal`; step 6 maps only two pairs.
- Status: open
## M3-S7 question 24 M3-S7-T10b: loginListOf gains an `also` parameter that its Gives lacks and the next lists have no way to keep the copy

- Task: M3-S7-T10b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10b step 3
- Quote: "in `send-logins.ts`, give `loginListOf` the optional parameter `also: string[]` with provider identifiers whose `makeWorkspaceCopy` goes into the list, also if the harness gets the account in a variable. The next lists of this workspace keep it."
- Problem: Changing `loginListOf`'s signature is not in the Gives line of T10b (or any card), and no stored marker or record is named that makes later `loginListOf` calls without `also` keep the copy; without that, the next start of the workspace drops the imported file again.
- Options: (a) T10b Gives also changes `loginListOf(controller, workspaceId, also?: string[])`; `sendLogins` calls it with `also` containing the imported providers, and a persisted record (the `credentialCopyKind` record for the login in this workspace) makes later `loginListOf` calls include those providers until the login leaves the workspace (b) another owner decision
- Proposal: a, because LGN-46 requires the replaced file to remain in that workspace and the existing credential copy record already ties a login to one workspace.
- Evidence: T08 Gives `loginListOf(controller: Controller, workspaceId: string): Promise<...>`; T12 Uses that signature later; T10b Gives has no entry for `loginListOf` or `sendLogins`.
- Status: open
## M3-S7 question 25 M3-S7-T10b: the import log entry has no event, message or actor text

- Task: M3-S7-T10b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T10b step 2
- Quote: "Log the actor, the workspace and the provider, and no value."
- Problem: `Logger.log` needs an `event` and `message`, and the card gives neither the event name nor how the `ActionCaller` is written as the actor.
- Options: (a) `{ level: "info", event: "login.adopted", message: "The sign-in of the workspace was imported.", workspace: <workspaceId>, cause: `${caller.kind === "person" ? "person" : `agent ${caller.workspaceId}`}:${providerId}` }` (b) another exact entry
- Proposal: a, because the log fields in `LogInput` already include `workspace` and `cause` and an agent caller has a workspace; keep the actor out of the value fields.
- Evidence: `LogInput` in M0-S4-T03 requires `event` and `message`; T10b step 2 names only the content.
- Status: open
## M3-S7 question 26 M3-S7-T11: the pseudo-terminal test has no helper in Uses

- Task: M3-S7-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T11 test `HST-55: host add asks, and no answer means off`
- Quote: "In a pseudo terminal, standard error has the question."
- Problem: The card's Uses has `runCli`, whose options have only `stdin` as a string, and no pseudo-terminal helper; the source test helpers `makeCliBench` with `terminal: true` or a pty helper are not in Uses or Files.
- Options: (a) add `makeCliBench` and `CliBench` from M3-S2-T04 to Uses and run the CLI test through `makeCliBench(new RecordingTarget())` with `terminal: true` (b) add a pseudo-terminal process helper from the source (c) another owner decision
- Proposal: a, because M3-S2-T06b already uses that same bench option for the interactive prompt and it exposes `stdin` and `stderr`.
- Evidence: `runCli` Gives in M3-S2-T01 has `stdin?: string`; `makeCliBench` in M3-S2-T04 has `terminal?: boolean`.
- Status: open
## M3-S7 question 27 M3-S7-T11: the condition for the LOGINS value `not known` is not given

- Task: M3-S7-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T11 step 5
- Quote: "In `status.ts`, the table of the hosts has the column `LOGINS` with `on`, `off` or `not known`."
- Problem: `HostRecord` always stores a boolean `logins`, so the card does not say which state of a host shows `not known` in the table.
- Options: (a) show `on` for `true`, `off` for `false`, and `not known` when the host entry in the state has no boolean `logins` field (b) show only `on` and `off` and never `not known` (c) another owner decision
- Proposal: a, because the state is text from outside and can lose a field; the table then does not guess.
- Evidence: `src/shared/records/hosts.ts` has `logins: z.boolean()`; `Host` in M3-S1-T10 is a view; T11 step 5 gives three values without a condition.
- Status: open
## M3-S7 question 28 M3-S7-T12b: the login-policy problem has no exact what, code, request or next text

- Task: M3-S7-T12b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T12b step 3
- Quote: "After each stop, raise the problem `login-policy:<workspace id>` with the cause `The login policy of the host is off.` and the next step `manamurl launch <workspace>`."
- Problem: `Problems.raise` needs an `ErrorBody` with `what`, `code`, `outcome` and `request`, and the card gives none of them or whether `<workspace>` is the workspace name or identifier.
- Options: (a) `code: "login-policy-off"`, `outcome: "failure"`, `what: "The agent of workspace ${workspaceId} was stopped because the login policy is off."`, `cause: { known: true, text: "The login policy of the host is off." }`, `next: "manamurl launch ${workspaceName}."`, `request: newRequestId(controller.ids)` (b) another exact set
- Proposal: a, because it names the stopped workspace and the CLI launch takes the workspace name.
- Evidence: `Problems.raise` in M0-S4-T08 needs all `ErrorBody` fields; DLV/CLI `launch` selects by workspace name; T12b step 3 writes a placeholder.
- Status: open
## M3-S7 question 29 M3-S7-T12b: term.close results and the restart comparison have no exact rule

- Task: M3-S7-T12b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T12b steps 2, 4 and 5
- Quote: "A workspace without a link, or an `unknown` of `term.close`, goes into `waits` and into a set." / "After a restart of the controller, `onLinkOpen` compares the policy with the newest agent run, so that a lost set has no effect."
- Problem: The card does not say whether a `failure` of `term.close` goes to `waits` or into `stopped`, does not say how a workspace whose newest run is already ended or has a different policy is handled after a restart, and says "before other requests of this class" without ordering between LoginChanges and PolicyChange listeners.
- Options: (a) a `no_link` or `unknown` of `term.close` goes to `waits`; any other `failure` is also kept in `waits` so a later link can retry; after a restart `onLinkOpen` stops the workspace only if `hostPermitsLogins` is false and the newest `AgentRunRecord` has `endedAt` absent and (`hasAccountToken` true or absent); `PolicyChange` registers its listener after `LoginChanges` so `term.close` is sent first (b) another exact behavior
- Proposal: a, because LGN-40 requires stopping active harnesses with tokens and retrying when the link was not open, and the list of `login.put` should not race the stop.
- Evidence: `sendLogins` in T08 returns `no_link | not_readable | refused | unknown`; T12b steps 4 and 5 leave the failure and restart branches open.
- Status: open
## M3-S7 question 30 M3-S7-T13: login list cells and import message placeholders have no exact texts

- Task: M3-S7-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T13 steps 1, 4 and 5
- Quote: "prints `table` with `NAME`, `PROVIDER`, `ACCOUNT`, `EXPIRES`, `PROJECTS` and `COPIES`" / "`The login <name> now has the sign-in of <workspace>.`"
- Problem: The card gives no rendering for an absent optional field, no time format for `EXPIRES`, no list format for `PROJECTS` and `COPIES`, and does not say what fills `<harness>`, `<provider>`, `<name>` and `<workspace>` in the sentences of steps 4 and 5.
- Options: (a) an absent field is the empty text; `EXPIRES` is the ISO time `new Date(expiresAt).toISOString()`; `PROJECTS` is `all` or comma-joined identifiers; `COPIES` is the number of copies; `<harness>` and `<provider>` are the identifiers, `<name>` is the login name returned by `login.adopt`, `<workspace>` is the workspace name (b) another exact set
- Proposal: a, because `table` takes only text cells and `M3-S8-T11` uses ISO time and `no known end` for the same column; the identifiers are what the state lists.
- Evidence: T13 steps 1, 4 and 5; `table(columns: string[], rows: string[][])`; no source file has a login table yet.
- Status: open
## M3-S7 question 31 M3-S7-T13: the login room command has no login.save parameters or failure path details

- Task: M3-S7-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T13 step 2 and the Gives of `attachTerminal`
- Quote: "`manamurl login <provider>` sends `login.open`, attaches the terminal of the room, and sends `login.save` with the name of the provider after the program of the room ended with 0. Else it sends `login.close` and exits with 1."
- Problem: The card does not give the `files` and `projects` parameters of `login.save`, what target identifier and terminal `attachTerminal` gets for a room, or whether a `no_terminal` failure or a missing room id closes the room.
- Options: (a) `login.save` gets `{ room: room.id, name: provider, files: [], projects: "all" }`; `attachTerminal` gets `{ workspace: room.id, terminal: room.terminal ?? "sign-in" }`; `no_terminal` still sends `login.close` and exits 1 (b) another exact behavior
- Proposal: a, because T04c's `login.save` already has the room and account file and T04b made the terminal `sign-in` and room links reachable by room id.
- Evidence: `login.save` requires `files: string[]` and `projects: string[] | "all"`; `attachTerminal` target requires `workspace` and `terminal`; T13 step 2 names neither.
- Status: open
## M3-S7 question 32 M3-S7-T14: makeStartSteps cannot make `extras` the third parameter without losing `givenAudit`

- Task: M3-S7-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T14 Gives and step 3; src/controller/lifecycle/start-steps.ts; M3-S3-T03 Gives
- Quote: "`makeStartSteps(images: StartImages, agent: AgentCommands | AgentStep, extras?: StartExtras): StartStep[]`" / "In `start-steps.ts`, export `StartExtras`, the third parameter of `makeStartSteps`."
- Problem: Today `makeStartSteps` has the third parameter `givenAudit?: Audit`, used by `src/controller/nested-engine/start-engine.test.ts` and `src/testing/lifecycle-bench.ts`; M3-S3-T03 Gives only two parameters and T14 puts `extras` in the third place, so the change drops a used parameter and breaks callers not in T14's Files.
- Options: (a) M3-S3-T03 and T14 keep `givenAudit?: Audit` as the third parameter and add `extras?: StartExtras` as the fourth, and update the Gives of T14 and each caller if needed (b) another owner decision
- Proposal: a, because it preserves today's behavior and callers and only adds the optional new part; the plan's rule is that the file wins for a declaration that exists today.
- Evidence: `src/controller/lifecycle/start-steps.ts:367-371`; `src/controller/nested-engine/start-engine.test.ts:178`; `src/testing/lifecycle-bench.ts:1163`.
- Status: open
## M3-S7 question 33 M3-S7-T14: the four rule sources live in start.ts and route-check.ts, which Files does not name

- Task: M3-S7-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T14 line Files, step 3 and Done when; src/controller/lifecycle/start.ts and route-check.ts
- Quote: "The step `containers` gives the result of `ruleSources` to `gateRules` in the place of its present sources; without the function, these stay." / "One function collects the four sources of a workspace."
- Problem: The present `gateRules` call and its four hard-coded sources are in `networkInputOf` in `src/controller/lifecycle/start.ts`, and `route-check.ts` calls the same function; neither file is in T14's Files, so changing only `start-steps.ts` leaves two collectors and does not replace the present sources.
- Options: (a) add `src/controller/lifecycle/start.ts` and `src/controller/lifecycle/route-check.ts` to T14's Files (or let `networkInputOf` take optional `RuleSources`) and make both callers use `workspaceRuleSources` (b) another owner decision
- Proposal: a, because Done when requires one function to collect the four sources and the route check must agree with the gate at start.
- Evidence: `src/controller/lifecycle/start.ts:83-101`; `src/controller/lifecycle/route-check.ts:85`; `src/controller/lifecycle/start-steps.ts:179`.
- Status: open
## M3-S7 question 34 M3-S7-T14: workspaceRuleSources has a not_readable failure with no source and no rule for missing Git hosts

- Task: M3-S7-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-07.md M3-S7-T14 Gives `workspaceRuleSources` and step 2
- Quote: "`workspaceRuleSources(controller: Controller, workspaceId: string): Promise<Outcome<RuleSources, \"not_readable\">>`" / "`logins` has the host of `git` of each login that `selectCredentials` gives in `projectLogins`, with the policy of the host."
- Problem: The card does not say which call can give `not_readable` (all reads named by it are synchronous or boolean), nor the message text, and does not say what happens for a project login without a `git` host or when the workspace host has the policy off.
- Options: (a) `not_readable` is for a workspace record that is absent or that has no readable `startSettings`; message `The workspace settings are not readable.`; a login without `git.host` adds no host; `hostPermitsLogins(controller.store, workspace.hostId)` false makes `logins` empty (b) another exact decision
- Proposal: a, because the store read is the only fallible read in the function and LGN-18 says a host with the policy off gets no project login.
- Evidence: `selectCredentials` is pure and `hostPermitsLogins` returns a boolean; `startSettings` is `Record<string, unknown>` in `src/shared/records/projects.ts`.
- Status: open

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S7-T02: credential-store.test.ts needs `openStore`, `ALL_RECORD_KINDS` and a test clock/id source to build a store and directories; none is in `Uses` or `Depends on` (M0-S2-T01b, M0-S3-T02, M0-S1-T08).
- M3-S7-T03: calls.test.ts needs `startTestController` (M3-S1-T08b), `createCallTarget` (M3-S1-T08) and the `state` method (M3-S1-T10) to exercise the handler and state list; only `productHandlers`, `stateHandlers`, `Handler` and `SCRIPTED` are listed.
- M3-S7-T04b: the end-to-end test needs the test target/controller helpers (`forEachTarget` from M1-S1-T12, `startTestController` from M3-S1-T08b, and engine inspection helpers) not in `Uses`/`Depends on`.
- M3-S7-T04c: step 3 sends `term.type` through the room link and needs `requestChange`/`WorkspaceLink` from M2-S6-T05, not in `Uses`; the e2e test also needs `startTestController` (M3-S1-T08b).
- M3-S7-T05: step 5 uses `ClaudeFactName` facts added by M3-S7-T01 (only transitively behind T02-T04c) and the test `LGN-45: the view of a harness names its providers` needs a controller from `startTestController` (M3-S1-T08b), neither in direct `Uses` nor `Depends on`.
- M3-S7-T08: needs `Controller.harnesses`/`HarnessSet` (M3-S3-T01), `workspaceKind` and `Store` (M0-S3-T02b, M0-S2-T10, M0-S3-T01) to read the workspace and write copy records; the test also needs `SCRIPTED` (M3-S3-T02b) and `startTestSupervisor` (M2-S5-T04), none listed.
- M3-S7-T08b: `login.out` needs the harness list behind `Controller.harnesses` (M3-S3-T01) for `keyNameOf` and `Store.list`/delete (M0-S2-T10) for copy records; not listed.
- M3-S7-T10b: needs `Controller.harnesses`/`HarnessSet` (M3-S3-T01), `workspaceKind`/`Store` (M0-S3-T02b, M0-S2-T10) and `Controller.credentials` (M3-S7-T02) to find the harness and read/store the login; not in `Uses`.
- M3-S7-T11: the pseudo-terminal test needs `makeCliBench`/`CliBench` (M3-S2-T04), not in `Uses` (question 26).
- M3-S7-T12b: needs `agentRunKind`/`workspaceKind` and `Store.list` (M0-S3-T02b, M0-S3-T05/M0-S2-T10) to find newest runs and workspaces of the host, and `Controller.loginChanges` (M3-S7-T08b) to call `sendToAll`; none listed.
- M3-S7-T13: needs the `state` method (M3-S1-T10), `makeCliBench`/`CliBench` (M3-S2-T04) for login.test and the demo/CLI connection types from M3-S2-T01; not in `Uses`.
- M3-S7-T14: needs `startTestController` (M3-S1-T08b) and a credential-store fixture for workspace-rules.test.ts, plus the `start.ts`/`route-check.ts` behavior in question 33; not in `Uses` or `Depends on`.

### (b) `Depends on` that no name, file or behavior of the depender needs

- M3-S7-T02 -> M3-S7-T01: T02 uses no name, file or behavior of T01 (the facts file is not read by credential-store).
- M3-S7-T03c -> M3-S7-T03b: harnessImages uses selectVersion/ensureVersionImages/harnessImages, not the key environment or start-agent changes of T03b.
- M3-S7-T04 -> M3-S7-T03c: account-server does not call harnessImages or any file/name of T03c.
- M3-S7-T05 -> M3-S7-T04c: T05 uses AccountElement (T04) and buildHarnessEnvironment (T03b), not sign-in.ts or login.open/save (T04c).
- M3-S7-T07 -> M3-S7-T06: login-put installs generic copy content and does not call makeWorkspaceCopy or assertNoRefreshToken; it needs T02/T03 for LoginPutParams/credentials but not T06.
- M3-S7-T10 -> M3-S7-T09: login-look only uses readCopyRecord (T07) and installLogins (T07); removeInstalledCopies (T09) is not used.
- M3-S7-T12 -> M3-S7-T11: T12 reads the existing `host.logins` record through hostPermitsLogins; it uses no name, file or behavior added by T11.
- M3-S7-T12 -> M3-S7-T10b: T12 uses T05, T03b, T08 and T04; no name or behavior of T10b is in its `Uses` (the shared send-logins.ts overlap is listed in (c)).
- M3-S7-T14 -> M3-S7-T13: T14 uses no CLI command, demo script or name from T13.

### (c) Files that several cards of this sprint change

- `src/controller/components/start-controller.ts` (T02, T04b, T08b, T12b, T14): T02/T04b/T08b/T12b add separate fields and initialisers (`credentials`, `rooms`, `loginChanges`, policy-change object); T14 changes the existing lifecycle parts/open call with `extras` and `ruleSources`, so its lines touch the existing call region and can conflict with the added fields.
- `src/controller/harnesses/start-agent.ts` (T03b, T08, T12): T03b adds environment values to the request before `term.open`; T08 inserts the `sendLogins` call before `term.open` in the same region; T12 changes the agent-run record write. T03b and T08 touch the same pre-open region.
- `src/controller/logins/calls.ts` (T03, T04c, T08b, T10b): T03 creates the handler table; T04c, T08b and T10b each add separate handler entries; T08b also changes the existing `login.token`/`login.save` handler bodies to call `sendToAll`, and T10b adds the `login.adopt` handler and `loginListOf` argument. The additions are separate lines except T08b's edit inside handlers T03/T04c created.
- `src/controller/logins/harness-environment.ts` (T03b, T05, T12): T03b creates the key selection; T05 replaces the selection body with `selectCredentials`; T12 modifies the `selectCredentials` call to add `hostLogins`. T05 and T12 change the same call/body lines.
- `src/controller/logins/select-credentials.ts` and `.test.ts` (T05, T12): T05 creates the function and tests; T12 changes `SelectionInput`, `LeftOutCause`, the environment/files/projectLogins handling and the tests. Same lines in the same function.
- `src/controller/logins/send-logins.ts` (T08, T10b, T12): T08 creates `loginListOf`/`sendLogins`; T10b adds the optional `also` parameter and copy content; T12 changes the `selectCredentials` call and host-policy filtering. T10b and T12 both change `loginListOf` lines; T12 also changes `sendLogins` line.
- `src/shared/api/logins.ts` (T03, T04c, T08b, T10b): each card adds separate method definitions and types (`login.token`/`Login`, five room methods/`RoomView`, three record methods, `login.adopt`); separate added blocks, no existing line changed.
- `src/shared/link/catalog.ts` (T07, T10): T07 fills the `login.put` row; T10 fills the `login.look` and `login.changed` rows. Separate catalogue entries on separate lines.
- `src/supervisor/logins/copy-record.ts` (T07, T09): T07 creates the file with record read/write/remove; T09 adds `removeInstalledCopies` as separate new lines.
- `src/supervisor/supervisor.ts` (T07, T10): T07 adds the `login.put` handler; T10 adds two handler entries; all are separate additions in the handler table (same surrounding block, no shared line).
- `src/testing/scripted-harness/definition.ts` (T03, T04): T03 adds `secrets` to `SCRIPTED`; T04 adds `accounts`, `domains` and `signIn`. Separate fields of the same object literal; same lines if formatted as one object edit.
- `tests/e2e/login-policy.test.ts` (T12, T12b): T12b adds test rows to the file T12 creates; separate test blocks.
- `tests/e2e/login-room.test.ts` (T04b, T04c): T04c adds test rows to the file T04b creates; separate test blocks.
- `tests/e2e/login-transfer.test.ts` (T08, T08b): T08b adds test rows to the file T08 creates; separate test blocks.
