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
