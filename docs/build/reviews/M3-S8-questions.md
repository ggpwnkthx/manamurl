# Questions for M3-S8

## M3-S8 question 1 The message text of failure("refused", ...) in runRenewal is not given

- Task: M3-S8-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T01 step 5
- Quote: "An exit code other than 0 gives `failure(\"refused\", ...)` with the last 20 lines of the terminal in `externalText`, after `redact` of the registry of secret values."
- Problem: `failure` requires a message for a person, but the card gives only the reason and the `externalText`. Neither the requirement text LGN-32 to LGN-36 nor section 4 "Renewal" of docs/specs/agents/logins.md gives the message sentence.
- Options: (a) message `The renewal command ended with exit code <exit code>.` with the last 20 lines in `externalText` (b) reuse the sentence of another card for a program that ended with a nonzero code
- Proposal: a, because it names the actual outcome without a token and keeps the command output in `externalText` as ENG-7 requires.
- Evidence: `plan.py check docs/build/m3-agent/sprint-08.md --warnings` prints `WARNING [failure-text] step 5 gives a failure without the text of its message: refused`.
- Status: open

## M3-S8 question 2 The message text of unknown("timeout", ...) in Rooms.waitForEnd is not given

- Task: M3-S8-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T01 step 2
- Quote: "At the limit it gives `unknown(\"timeout\", ...)`."
- Problem: The `unknown` result needs a message for a person, and the card gives none. Neither the requirement text LGN-32 to LGN-36 nor section 4 "Renewal" of docs/specs/agents/logins.md or the room card M3-S7-T04b gives that text.
- Options: (a) message `The room did not end within <limitMs> ms.` (b) another fixed sentence that names the room terminal and the limit
- Proposal: a, because it states the limit that was reached and contains no text from the terminal.
- Evidence: `src/controller/logins/room.ts` does not exist before M3-S7-T04b, and no source file has `waitForEnd`.
- Status: open

## M3-S8 question 3 runRenewal has no stated source for the provider AccountElement or the scopes

- Task: M3-S8-T01
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T01 steps 3 and 4 and Uses
- Quote: "A login without a refresh token, or a provider without `renew`, gives `no_refresh_token` and opens no room." / "With `variables`, give the refresh token and the scopes in `env` under these names."
- Problem: `runRenewal` receives a `StoredLogin` with `providerId`, but the card does not say how it finds the `AccountElement` with `renew` when several harnesses may carry the provider, and its Uses has no `Controller.harnesses`. It also does not say where `scopes` comes from: `readAccountFile` returns only `values`, `account` and `expiresAt`, and `LoginValues` has no scopes field.
- Options: (a) `runRenewal` takes the first harness of `controller.harnesses.list()` whose `accounts` has `login.providerId` and that has `renew`, as M3-S7-T04c does for `signIn`, and reads scopes from the account file text in `values.files` with `element.file.fields.scopes` (b) add `scopes` to `LoginValues` in M3-S7-T02 and return it from `readAccountFile` in M3-S7-T04c
- Proposal: a, because it stays inside M3-S8-T01's Files and uses the same first-matching-harness rule as the sign-in card.
- Evidence: `readAccountFile` in M3-S7-T04c returns `{ values: LoginValues; account?: string; expiresAt?: number }`; `LoginValues` in M3-S7-T02 is `{ files, accessToken?, refreshToken? }`; `Controller` gains `harnesses` in M3-S3-T01.
- Status: open

## M3-S8 question 4 The test of checkRenewal says startAccountServer gives an Outcome with other_account

- Task: M3-S8-T02
- Date: 2026-12-31
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T02 test `LGN-37: files of a different account are refused`; M3-S7-T04 Gives `startAccountServer`
- Quote: "The answer of `startAccountServer` in the mode `other-account` gives `failure` with `other_account` and a text that starts with `The renewal gave the account `, ends with `, expected person@example.test.` and contains no token."
- Problem: `startAccountServer(options?)` returns `Promise<AccountServer>`, not an `Outcome`; only the pure function `checkRenewal` returns `failure("other_account", ...)`. The card does not say how the test gets the other-account `RenewedAccount` values from the server or why `runRenewal` is in `Uses` when the test file is `check-renewal.test.ts`.
- Options: (a) the test builds the `RenewedAccount` for `other@example.test` directly and calls `checkRenewal`, and `startAccountServer` and `runRenewal` leave `Uses` (b) the test starts `startAccountServer` in mode `other-account`, reads its token answer with `fetch`, maps it to `RenewedAccount`, and calls `checkRenewal`
- Proposal: a, because `checkRenewal` is a pure function and the other tests of the file give it constructed values; this also removes two unused `Uses` entries.
- Evidence: M3-S7-T04 Gives `startAccountServer(options?: { port?: number; mode?: AccountMode }): Promise<AccountServer>`; M3-S8-T02 Gives `checkRenewal(current, next, refreshReusable): Outcome<RenewedAccount, "other_account" | "earlier_expiry" | "bad_file">`.
- Status: open

## M3-S8 question 5 renewLogin gives no paramsHash for runOperation

- Task: M3-S8-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T03 step 2
- Quote: "It runs through `runOperation` with a new identifier, the method `login.renew` and the login as the object."
- Problem: `runOperation` requires a `paramsHash` string in its request, and the card gives no value for it. It also says two calls for one login at the same time get the same promise, but a new identifier for each call makes `runOperation` treat them as two operations; the card does not say to keep an in-flight promise for the login.
- Options: (a) `paramsHash` is the SHA-256 hex of `JSON.stringify({ id: login.id })`, and `renewLogin` keeps an in-memory promise for each login identifier until it ends (b) `paramsHash` is the SHA-256 hex of the empty text and the duplicate call is expected to pass the same operation identifier
- Proposal: a, because `runOperation` identifies an operation by its identifier and hash, while "two calls ... at the same time get the same promise" needs one in-flight promise for the login.
- Evidence: `src/controller/store/run-operation.ts` lines 103-108 and 128-147 deduplicate by `request.id` only and require `paramsHash`.
- Status: open

## M3-S8 question 6 Step 4 gives no way to read the room account file after an unknown result

- Task: M3-S8-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T03 step 4 and Uses
- Quote: "If the result of the command is `unknown` and the room still answers, read its account file one time. A correct new file counts as the result."
- Problem: The card does not say which function reads the account file, how the harness `AccountElement` for the provider is found, or what "the room still answers" means. Its Uses list is already at the limit of 12 and has neither `readAccountFile` nor `Controller.harnesses`; `runRenewal` in M3-S8-T01 does not return the account element or the raw files after an unknown result.
- Options: (a) step 4 adds `readAccountFile` and `Controller.harnesses` to Uses (removing an unused entry such as `loginViews`) and checks that `rooms.get(room)` is found and `controller.rooms.link(room)` is found, then calls `exec` `cat` and `readAccountFile` with the same harness element that `runRenewal` used (b) M3-S8-T01 returns the account element or a reader in its result and T03 reuses it
- Proposal: a, because it makes no change to M3-S8-T01's Gives and uses the existing room and sign-in functions.
- Evidence: M3-S8-T01 Gives `runRenewal(...): Promise<{ room?: string; result: Outcome<RenewedAccount, ...> }>`; M3-S7-T04b `Rooms` has `get(id)` and `link(id)` but its `exec` is on `Rooms`; M3-S7-T04c Gives `readAccountFile`.
- Status: open

## M3-S8 question 7 The login-renewal problem has no makeError fields

- Task: M3-S8-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T03 step 5
- Quote: "Raise the problem `login-renewal:<login id>:<cause>` with the name, the cause, the time at which the access ends and the next step `manamurl login <provider>`. The same key gives no second message."
- Problem: `Problems.raise` takes an `ErrorBody` built with `makeError`, which requires `code`, `outcome`, `what`, `cause`, `next` and `request`; the card gives no `code`, `outcome`, exact `what` sentence, cause text format or request identifier source. LGN-38 and LGN-39 do not decide them either. The failure message of step 5 for the renewal itself is independent of this problem text.
- Options: (a) `code: "login-renewal"`, `outcome: "failure"`, `what: \`The login <name> could not be renewed.\``, `cause: { known: true, text: \`<cause>. The access ends at <ISO time>.\` }`, `next: \`manamurl login <provider>\``, `request: newRequestId(controller.ids)` (b) another exact set
- Proposal: a, because it names the login, the cause and the expiration time without a token, and matches the next step the card gives.
- Evidence: `src/shared/errors/error-message.ts` `makeError` requires the six fields; `src/controller/diagnostics/problems.ts` `Problems.raise(key, error: ErrorBody)` takes the result.
- Status: open

## M3-S8 question 8 Files does not name login-changes.ts, which must clear toSend at a controller start

- Task: M3-S8-T03
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T03 step 6 and Files
- Quote: "At a start of the controller, `LoginChanges` sends the present list to each workspace; set `toSend` to `false` after it."
- Problem: `LoginChanges` lives in `src/controller/logins/login-changes.ts`, which M3-S7-T08b creates and this card's Files does not name. The existing `sendToAll` and `onLinkOpen` know nothing of the new `toSend` field, so the card cannot make the controller start clear it without editing that file (or start-controller.ts).
- Options: (a) add `src/controller/logins/login-changes.ts` to Files and change `sendToAll`/`onLinkOpen` to clear `toSend` for each login after a successful send (b) drop step 6 from this card and let a later card handle `toSend`
- Proposal: a, because LGN-38 needs the stored renewed login to be sent at the next controller start and only `LoginChanges` does that send.
- Evidence: M3-S7-T08b Gives `LoginChanges` in `src/controller/logins/login-changes.ts`; M3-S8-T03 Files lists `renew-login.ts`, `credentials.ts`, `login-view.ts` and the two test files only.
- Status: open

## M3-S8 question 9 The no_eligible_host message format for several hosts is open

- Task: M3-S8-T05
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T05 step 2
- Quote: "Without an eligible host, give `failure(\"no_eligible_host\", \"No host can renew the login: <name> is <state>, account logins <on or off>; ...\")` with each host."
- Problem: The template shows one host followed by `; ...`, but does not give the separator or punctuation for several hosts. The test fixes the single-host text only (`No host can renew the login: local is not_known, account logins on`), so the multi-host text cannot be written without a guess.
- Options: (a) repeat `<name> is <state>, account logins <on or off>` for each host joined by `; ` after `No host can renew the login: ` and with no final punctuation (b) join with `, ` or put each host on its own sentence ending in `.`
- Proposal: a, because it matches the single-host test text exactly and names every host in list order.
- Evidence: M3-S8-T05 test `LGN-34: a host with an unknown state is not selected` expects exactly `No host can renew the login: local is not_known, account logins on`; no requirement text in LGN-33 or LGN-34 gives a multi-host sentence.
- Status: open

## M3-S8 question 10 secretHandlers has no codes for person_only and store_refused

- Task: M3-S8-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T06 step 7 and Gives `SecretRefusal`
- Quote: "Map `bad_name`, `reserved_name` and `empty` to `parameter-not-valid`, `no_project` and `absent` to `object-not-known`, `not_readable` to `file-not-readable` and `not_writable` to `file-not-writable`."
- Problem: `SecretRefusal` also contains `person_only` and `store_refused` (through `CredentialRefusal`), and the card maps neither to an `ErrorCode`. The handler must give one code for each reason of the union. LGN/PRJ requirements and table 28 of server-interface do not give this reason-to-code mapping.
- Options: (a) `person_only` to `internal-error`, and `store_refused` to `store-not-writable` (b) `person_only` to `state-not-permitted` and `store_refused` to `internal-error`
- Proposal: a, because a handler is always called by a person, so `person_only` is an internal fault, and the other cards of M3 (M3-S12-T03 and M3-S13-T10) map `person_only` to `internal-error` and store refusals to `store-not-writable`.
- Evidence: M3-S8-T06 Gives `SecretRefusal = "person_only" | "bad_name" | "reserved_name" | "empty" | "no_project" | "absent" | CredentialRefusal`; M3-S7-T02 Gives `CredentialRefusal = "not_readable" | "not_writable" | "store_refused"`.
- Status: open

## M3-S8 question 11 The failure message texts of checkSecretName and openSecrets are not given

- Task: M3-S8-T06
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T06 steps 1, 2, 5 and 7
- Quote: "The message has the name and never the value."
- Problem: The card gives the refusal reasons `bad_name`, `reserved_name`, `empty`, `no_project` and `absent`, and a content rule for their messages, but no exact sentence for any of them. PRJ-31, PRJ-32 and table 4 do not give the messages either, so the cause that the server shows cannot be written without a guess.
- Options: (a) `The secret name <name> is not valid.` for `bad_name`; `The secret name <name> is reserved.` for `reserved_name`; `The secret <name> is empty.` for `empty`; `There is no project <scope>.` for `no_project`; `There is no secret <name> in that range.` for `absent` (b) another exact sentence for each reason
- Proposal: a, because each sentence names the secret or project and never `value`, as step 7 requires, and keeps the reason words from step 1.
- Evidence: `docs/specs/controller/projects.md` section 4.6 and requirements PRJ-31, PRJ-32, PRJ-33 contain no message text; `src/controller/caller.ts` `onlyPerson` uses its own message.
- Status: open

## M3-S8 question 12 Files does not name secret-calls.ts, which must map the three new secret limits

- Task: M3-S8-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T07 Files and step 6
- Quote: "A refusal gives `failure` with its reason, and the server maps the three reasons to `parameter-not-valid`."
- Problem: The server mapping of `SecretRefusal` reasons is in `src/controller/projects/secret-calls.ts`, which M3-S8-T06 creates and M3-S8-T07's Files does not name. Without editing that file, the three new reasons `too_many`, `too_large` and `total_too_large` have no code in the handler.
- Options: (a) add `src/controller/projects/secret-calls.ts` to Files and map the three reasons to `parameter-not-valid` there (b) move the reason-to-code map into `secrets.ts`
- Proposal: a, because the handler map belongs with the other secret handler mappings in `secret-calls.ts`.
- Evidence: M3-S8-T06 step 7 maps the reasons in `secret-calls.ts`; M3-S8-T07 Files lists only `secret-limits.ts`, `secrets.ts` and `secret-limits.test.ts`.
- Status: open

## M3-S8 question 13 The <project> placeholder in the too_many message is not defined

- Task: M3-S8-T07
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T07 step 3
- Quote: "Above 100 secrets of the project, the message is `A project can have at most 100 secrets. <project> has 100.`"
- Problem: The card does not say whether `<project>` is the project name or the project identifier. The total message test uses `<project name>`, but the too_many test does not assert the message, and PRJ-65 only requires the message to name the limit.
- Options: (a) `<project>` is the project name everywhere (b) `<project>` is the project identifier in too_many and the name in total
- Proposal: a, because the `projects` argument of `checkSecretLimits` carries `name` and `id` and the total message already uses the project name for a person.
- Evidence: M3-S8-T07 step 4 and the test `PRJ-65 PRJ-66: the total of 1 MiB is examined for each project and harness` write `<project name>`.
- Status: open

## M3-S8 question 14 The `<cause>` text of the damaged key file message is not given

- Task: M3-S8-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T08 step 1
- Quote: "The message is `The key file <path> is not readable: <cause>.` and has no part of its contents."
- Problem: The card gives the message frame and forbids contents in it, but does not give the `<cause>` sentence for each damage case: text that is not JSON, a `secret ` key with a bad name, a `secret ` key with an empty value, and a directory at the path. PRJ-39 and PRJ-40 require the cause to be shown but give no text.
- Options: (a) fixed causes `the text is not JSON`, `the secret key <scope> <name> is not valid`, `the secret key <scope> <name> is empty`, and `the path is a directory`, never the value or file contents (b) reuse the raw error text of the file or JSON parse
- Proposal: a, because b can quote file contents in the message, which step 1 forbids.
- Evidence: M3-S7-T02 step 3 only says a `not_readable` or `damaged` file gives `failure("not_readable", ...)`; no message is fixed there; PRJ-39/PRJ-40 give no sentence.
- Status: open

## M3-S8 question 15 Step 2 gives a start failure a next step that Outcome cannot carry

- Task: M3-S8-T08
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T08 step 2 and Files
- Quote: "A `failure` refuses the start (PRJ-39) with the message of `all` and the next step `Correct the file or put back a backup, then start the agent again.`"
- Problem: `buildHarnessEnvironment` returns an `Outcome` failure, which has only `message` and `externalText`; the API error `next` is added later in `answerFor`. The card's Files changes neither `start-agent.ts` nor `calls.ts`, so no place in the card can set a separate next step. M3-S7-T03b put its next step sentence in the failure message.
- Options: (a) the failure message is the message of `all` followed by a space and `Correct the file or put back a backup, then start the agent again.` (b) T08 also changes `start-agent.ts`/`calls.ts` to build the error with that `next`
- Proposal: a, because it follows M3-S7-T03b's existing `start-refused` message shape and stays within T08's Files.
- Evidence: M3-S7-T03b step 3 has message `The key file is not readable. Correct or remove it, then start the agent again.`; `buildHarnessEnvironment` Gives `Promise<Outcome<..., "not_readable" | "no_credential">>`; M3-S3-T09 `startAgent` takes only that failure's message.
- Status: open

## M3-S8 question 16 workspaceSecrets does not say how an earlier secretsGiven entry for the same terminal is replaced

- Task: M3-S8-T09
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T09 step 2 and Gives `WorkspaceRecord.secretsGiven`
- Quote: "It then writes `secretsGiven` for this terminal into the workspace record: the names, the scopes and the change times, never a value or a hash of a value."
- Problem: The card does not say whether an entry already present for the same terminal, scope and name is replaced, whether all entries of that terminal are replaced, or whether entries of other terminals stay. This matters for the `agent` terminal, whose name is reused by a new agent run and for T11's old-value comparison.
- Options: (a) remove all earlier entries with the same `terminal`, then add the new entries for this terminal, keeping entries of other terminals (b) replace only entries with the same `terminal`, `scope` and `name`, keeping other entries of this terminal (c) append without removal
- Proposal: a, because the terminal `agent` represents the current agent process and T11 compares each entry with the current secret; keeping an old entry for the same terminal would still show an old value after a restart.
- Evidence: M3-S8-T09 Gives `secretsGiven?: { terminal; name; scope; changedAt }[]`; M3-S8-T11 step 1 compares every entry of `secretsGiven` with the current `changedAt`; a restart starts the terminal `agent` again.
- Status: open
