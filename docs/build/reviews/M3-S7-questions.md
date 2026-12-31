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
