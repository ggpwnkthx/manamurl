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

## M3-S8 question 17 secretsNotSent and secret.left have no result for an unknown project or harness

- Task: M3-S8-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T10 steps 2 and 5 and Gives `secretsNotSent`
- Quote: "Export `secretsNotSent`: `leftOut` for a project, a harness and a host." / "Without `harness` or `hostId`, use the defaults of the project. `host` is the name of the host."
- Problem: The card does not say what `secretsNotSent` or `secret.left` do when the project identifier is unknown, when the harness identifier is unknown or incomplete, or when a given host identifier has no record. `secretsNotSent` can fail only with `not_readable`, and `secret.left` is not an `Outcome`, so the handlers cannot report these cases as `object-not-known` without a rule.
- Options: (a) add `project-not-known` and `harness-not-known` to `secretsNotSent`'s failure union and map them to `object-not-known`; `secret.left` fails the same way; an absent host record counts as logins off and returns the host identifier if no name exists (b) treat an unknown project or harness as having no secrets or no used names and always succeed
- Proposal: a, because the handler's type `Host` and `SecretScope` can name unknown objects and other handlers map `object-not-known`; b would silently report no omitted secrets.
- Evidence: M3-S8-T10 Gives `secretsNotSent(controller, projectId, harnessId, hostId): Promise<Outcome<string[], "not_readable">>` and `secret.left(...): { host: string; names: string[] }`; M3-S7-T12 `hostPermitsLogins` is false for an absent host record.
- Status: open

## M3-S8 question 18 workspace.create does not say which harness and host defaults it uses for secretsNotSent

- Task: M3-S8-T10
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T10 steps 3 and 4
- Quote: "Give the result of `workspace.create` the field `secretsNotSent` (PRJ-62, addition to the specification). It is absent if the list is empty." / "If the secrets are not readable, `workspace.create` gives `file-not-readable` and makes no record."
- Problem: `workspace.create` has optional `harness` and `hostId`, and the card does not say whether `secretsNotSent` uses those values alone or the project defaults (as `secret.left` does in step 5). It also does not say whether the failure happens before `makeWorkspaceRecord`, though step 4 requires no record.
- Options: (a) resolve `host` and `harness` with `valuesForWorkspace(input, project)` as the existing handler does for `makeWorkspaceRecord`, call `secretsNotSent(controller, projectId, values.harness, values.host)` before `makeWorkspaceRecord`, and return `failure("file-not-readable", message)` on its failure (b) pass only the fields that the request contains and let empty strings stand for defaults
- Proposal: a, because the started workspace's own defaults decide its host and harness, and `secret.left` uses the same defaults.
- Evidence: M3-S2-T08 step 4 already uses `valuesForWorkspace` for the host and other values of `workspace.create`; M3-S8-T10 step 5 says `secret.left` uses the defaults of the project.
- Status: open

## M3-S8 question 19 printOmittedSecrets drops the error fields that step 3 says to print

- Task: M3-S8-T10b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T10b Gives `printOmittedSecrets` and step 3
- Quote: "`printOmittedSecrets(...): Promise<Outcome<true, ErrorCode>>`" / "If the call gives a `failure` or an `unknown`, print its error, send no change, and exit with 1, or with 2 for `unknown`."
- Problem: `ApiClient.call` returns `Outcome<unknown, ErrorCode> & { error?: ApiError }`, whose `error` has `what`, `cause`, `next` and `request`. `printOmittedSecrets` returns a plain `Outcome<true, ErrorCode>`, so it cannot pass that `ApiError` to `new`/`start`/`restart`/`launch`, and the command cannot print the server error in the `finish` form; it also has no `ErrorCode` for a local `unknown` cause. The card does not say whether `printOmittedSecrets` prints the error itself or returns it.
- Options: (a) `printOmittedSecrets` returns `Promise<Outcome<true, ErrorCode> & { error?: ApiError }>` and keeps the `error` from `ApiClient.call`; the commands turn it into a `CommandResult` with `resultOf` or `finish` (b) `printOmittedSecrets` itself prints the error with `finish` and returns a failure reason that tells the caller the exit code
- Proposal: a, because the commands already return `CommandResult` and M3-S2-T04 makes `finish` the only printer of errors; an `ApiError` must stay in the outcome to print its `what`, `cause` and `next`.
- Evidence: M3-S1-T09 Gives `ApiClient.call` as `Promise<Outcome<unknown, ErrorCode> & { error?: ApiError }>`; M3-S2-T04 Gives `resultOf` and `finish`; M3-S8-T10b Gives `printOmittedSecrets` as `Promise<Outcome<true, ErrorCode>>`.
- Status: open

## M3-S8 question 20 Files does not name shared/api/state.ts for the new workspace field oldSecrets

- Task: M3-S8-T11
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T11 step 5 and Files
- Quote: "In `state.ts`, give each workspace the field `oldSecrets` with the names of its old values. It is absent if there is none."
- Problem: `Workspace` and its schema live in `src/shared/api/state.ts` (M3-S1-T10), not in `src/controller/server-interface/state.ts`; the card's Files changes only the controller state file. Adding `oldSecrets` to the object without the schema/type change either does not type-check or sends a field that the schema drops.
- Options: (a) add `src/shared/api/state.ts` to Files and add optional `oldSecrets: string[]` to the `Workspace` schema and type, then fill it in `stateHandlers`/`workspaceObject` (b) make `oldSecrets` an unvalidated extra field in the controller's object
- Proposal: a, because `Workspace` is a valided API object of table 16 and spec-gaps.md records `oldSecrets` as an addition to disk/state; the plan keeps new API fields in the shared schema.
- Evidence: M3-S1-T10 Gives `state` in `src/shared/api/state.ts` and `Workspace` type there; M3-S8-T11 Files lists `src/controller/server-interface/state.ts` only.
- Status: open

## M3-S8 question 21 The range text in secret rm messages is not defined

- Task: M3-S8-T12
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T12 steps 2 and 5
- Quote: "With it, it prints `Range: project <name>`." / "`secret rm` for a range that has no such secret exits with 1, prints `<name> is not a secret of <range>. It is a secret of: <ranges>`"
- Problem: Step 2 defines `all projects` for the all-projects range but not the `--project` text (`project <name>` leaves open whether `<name>` is what the person typed or the selected project name). Step 5 uses `<range>` in the first sentence and `<ranges>` for several ranges without giving their text or separator; the test asserts only the ending `It is a secret of: all projects`.
- Options: (a) use `all projects` or `project <selected project name>` for a range, both in `Range:` and in the `secret rm` messages, and join several range texts with `, ` (b) use the project identifier in one place and the name in another
- Proposal: a, because step 2 already uses the words `project <name>` and `all projects`, and a person sees project names, not identifiers.
- Evidence: M3-S8-T12 step 2 and the test `CLI-35: a range without the secret changes nothing`; PRJ-38/CLI-35 give no message text.
- Status: open

## M3-S8 question 22 Interactive logout gives no answer handling or refusal result

- Task: M3-S8-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T13 step 4
- Quote: "`manamurl logout <name>` asks `End the access of <name>? [y/N]` on standard error; the option `--yes` omits the question."
- Problem: The card does not say which answers confirm (for example `y` and `yes` only, as M3-S2-T09b), what a different answer or the end of the input prints, which exit code it gives, or whether it sends `login.out`. It also does not say what happens without a terminal and without `--yes`.
- Options: (a) only `y` and `yes` on a terminal confirm; each other answer and the end of input give `failure("refused", "The person did not confirm.")` and the command maps `refused` to `confirmation-necessary`; without a terminal and without `--yes`, it gives the same refusal (b) without a terminal it continues without asking, as `--yes`
- Proposal: a, because it follows the confirmation rule of M3-S2-T09b and never deletes a login without the person's answer or `--yes`.
- Evidence: M3-S2-T09b step 2 uses `y`/`yes`, `failure("refused", "The person did not confirm.")` and `confirmation-necessary`; CLI-33 does not decide the interactive answer.
- Status: open

## M3-S8 question 23 The cell texts of the login table are not defined

- Task: M3-S8-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T13 step 1
- Quote: "`manamurl login` prints for each login: `NAME`, `GROUP`, `ACCOUNT`, `EXPIRES`, `RENEWED`, `PROJECTS`, `HARNESSES` and `COPIES`. An absent expiration time is `no known end`."
- Problem: The card gives the columns and one absent text but not the cell text of an absent account or renewed time, the time format of `EXPIRES`/`RENEWED`, or how lists of projects, harnesses and copies are written (`all`, commas, workspace names?). CLI-33 only says the login is listed without its value.
- Options: (a) ISO time for present times, `no known end` for an absent `expiresAt`, `no known renewal` for an absent `renewedAt`, `all` for projects `all`, and comma+space names for projects, harnesses and copy workspace identifiers (b) another exact set
- Proposal: a, because step 6 uses ISO time and `all projects` elsewhere, and comma+space matches the omitted-secrets list of T10b.
- Evidence: M3-S8-T13 step 1 and 6; M3-S7-T13 step 1 also lists login columns without cell formats.
- Status: open

## M3-S8 question 24 login renew does not say what it prints when the new login has no expiration time

- Task: M3-S8-T13
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T13 step 6
- Quote: "`manamurl login renew <name>` sends `login.renew`, reads the state again and prints `The login <name> ends at <ISO time>.` or the cause."
- Problem: A login can have no `expiresAt` (T02 accepts that when the current login also has none, and the list says `no known end`), but step 6 gives only the ISO-time sentence. It also does not say which `name` is used: the word the person typed or the login's name from state.
- Options: (a) use the name from state; when `expiresAt` is absent print `The login <name> has no known end.` (b) use the typed name and print `no known end` in place of the ISO time
- Proposal: a, because `findLogin` already selects the login by identifier or name and the state has the canonical name and expiration.
- Evidence: M3-S8-T02 step 3 allows an absent `expiresAt`; M3-S8-T13 step 1 says `no known end`; step 6 names only the ISO sentence.
- Status: open

## M3-S8 question 25 The failure message texts of putProvider and deleteProvider are not given

- Task: M3-S8-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14 steps 2 and 3 and Gives `ProviderInput`
- Quote: "The identifier ... must match `^[a-z0-9-]{1,31}$`; else give `bad_name`. The address must be `https` without a user name and a password. `http` is accepted only for `127.0.0.1`, `::1` and `localhost`. Else give `bad_address`." / "`deleteProvider` removes the record and the key, and gives the running workspaces of its projects."
- Problem: `putProvider` and `deleteProvider` return failure reasons but the card gives no message sentence for `bad_name`, `bad_address`, `absent` or a `CredentialRefusal` (`not_readable`, `not_writable`, `store_refused`). CLI-34 and table 25 do not give messages, so the cause of the API error cannot be written without a guess.
- Options: (a) `The provider identifier <id> is not valid.`, `The provider address <url> is not valid.`, `There is no provider <id>.`, and for credentials use the message of the key operation (b) another exact sentence for each reason
- Proposal: a, because each sentence names the refused value or object; the key messages come from the existing KeyStore results and contain no key.
- Evidence: M3-S8-T14 step 2 and 3; docs/specs/interfaces/data-model.md table 5 only defines the record fields.
- Status: open

## M3-S8 question 26 service.put and service.delete have no mapping from refusal reasons to ErrorCodes

- Task: M3-S8-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14 step 5
- Quote: "Define the two methods with the class `record` and add their handlers."
- Problem: `putProvider` can fail with `bad_address`, `bad_name` or `CredentialRefusal`, and `deleteProvider` with `absent` or `CredentialRefusal`. The card gives no `ErrorCode` for any of these reasons; table 25 of server-interface lists no mapping, and the existing login handler does not cover them.
- Options: (a) `bad_address` and `bad_name` -> `parameter-not-valid`; `absent` -> `object-not-known`; `not_readable` -> `file-not-readable`; `not_writable` -> `file-not-writable`; `store_refused` -> `store-not-writable` (b) another set of codes
- Proposal: a, because it follows the secret handler mapping of M3-S8-T06 and the file codes of M3-S7-T03.
- Evidence: M3-S8-T14 Gives both failure unions; M3-S7-T02 defines `CredentialRefusal`; M3-S7-T03 step 4 maps `not_readable` to `file-not-readable` and `not_writable` to `file-not-writable`.
- Status: open

## M3-S8 question 27 The loginViews entry of a provider definition leaves its Login fields open

- Task: M3-S8-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14 step 5
- Quote: "`loginViews` has one entry for each provider with the group `models` and `use` `key`."
- Problem: The `Login` type needs `id`, `name`, `group`, `signedIn`, `use`, `harnesses`, `copies` and optional `account`, `at`, `expiresAt`, `renewedAt`, `problem`, `projects`. The card gives only group and use; it does not say the name (`record.name` or `id`), the `signedIn` value, which `copies` a provider has, or how `harnesses: string[]` represents a provider with `harnesses: "all"`.
- Options: (a) `id` is the record id, `name` is `record.name`, `signedIn` is `true`, `projects` is `record.projects`, `harnesses` is all harness identifiers from `controller.harnesses.list()` when it is `all`, `copies` is `[]`, and no account/time fields (b) another exact set
- Proposal: a, because a provider with a stored key is a key credential and M3-S7-T03 already sets `use: "key"` and `signedIn: true`; `all` can only be shown as the list of known harnesses.
- Evidence: M3-S7-T03 Gives `Login` and step 3 makes key entries with `signedIn: true`; M3-S8-T14 Gives `ProviderDefinitionRecord` with `harnesses: string[] | "all"`; `Login.harnesses` is `string[]`.
- Status: open

## M3-S8 question 28 login.update on a provider does not define how without changes harnesses

- Task: M3-S8-T14
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14 step 5
- Quote: "`login.update` with its identifier changes `projects` and `harnesses` by `projects` and `without`."
- Problem: `ProviderDefinitionRecord` has `harnesses: string[] | "all"` and no `without` field. The card does not say whether `without` removes those harnesses from the current list, replaces `harnesses` with the complement of `without` in `controller.harnesses.list()`, or is stored elsewhere; it also does not say what `projects` does when it is absent or `"all"`.
- Options: (a) when `projects` is present, set `projects` to that value; when `without` is present, set `harnesses` to the identifiers of `controller.harnesses.list()` that are not in `without` (if `without` is empty, `"all"`); absent fields stay as they are (b) when `without` is present, remove its entries from the current `harnesses` list only
- Proposal: a, because M3-S8-T14b step 4 says `--for <harnesses>` gives `without` with each other harness, so `without` is the complement of the selected harnesses among all known harnesses.
- Evidence: M3-S8-T14b step 4; M3-S8-T14 Gives `ProviderDefinitionRecord` has `harnesses: string[] | "all"` and no `without`; M3-S7-T08b `login.update` accepts `projects?: string[] | "all"` and `without?: string[]`.
- Status: open

## M3-S8 question 29 login share --models on has no stated effect

- Task: M3-S8-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14b step 4
- Quote: "`login share <name> [--project <project>] [--for <harnesses with commas>] [--models on|off] [--off]` sends `login.update`." / "`--models off` gives `gitOnly: true`."
- Problem: The syntax offers `--models on|off`, but the step gives only the effect of `--models off`. It does not say whether `--models on` sends `gitOnly: false` or omits `gitOnly`, nor what happens when neither is given.
- Options: (a) `--models off` sends `gitOnly: true`, `--models on` sends `gitOnly: false`, and no `--models` option omits `gitOnly` (b) `--models on` prints `Each agent ...` without sending `gitOnly`
- Proposal: a, because `login.update` already has optional `gitOnly?: boolean` and `gitOnly` is the record field that M3-S7-T05 tests for model exclusion.
- Evidence: M3-S8-T14b syntax and step 4; M3-S7-T08b Gives `login.update({..., gitOnly?: boolean})`.
- Status: open

## M3-S8 question 30 The usage error text for a bad --speaks value is not given

- Task: M3-S8-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14b step 2 and test `CLI-34: a bad protocol sends nothing`
- Quote: "A different value of `--speaks` is a usage error with the three permitted words."
- Problem: The test checks only that the output has `chat, responses, anthropic`, but the usage error sentence itself is not given. CLI-34 and Command line table 6 do not give it.
- Options: (a) `The value of --speaks is not one of: chat, responses, anthropic.` (b) another exact sentence that lists the three words in order
- Proposal: a, because it names the option and lists the three permitted words exactly as the test expects.
- Evidence: M3-S8-T14b test `CLI-34: a bad protocol sends nothing`; M3-S2-T01 step 2 gives usage failure texts for other option errors but none for a wrong enum value.
- Status: open

## M3-S8 question 31 Interactive login remove gives no answer handling or refusal result

- Task: M3-S8-T14b
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T14b step 3
- Quote: "`login remove <name>` asks `Delete the provider <name> and its key? [y/N]`, or takes `--yes`, and sends `service.delete`."
- Problem: As with logout in question 22, the card does not say which answers confirm, what a different answer or the end of input prints, which exit code it gives, or what happens without a terminal and without `--yes`. It also does not say whether `<name>` is the provider name or identifier for the question.
- Options: (a) only `y` and `yes` on a terminal confirm; each other answer and the end of input give `failure("refused", "The person did not confirm.")` mapped to `confirmation-necessary`; without a terminal and without `--yes` the same refusal; `<name>` is the selected provider's name (b) without a terminal it continues without asking
- Proposal: a, because it matches the confirmation rule of M3-S2-T09b and question 22 for logout and never deletes a provider without `--yes` or a confirming answer.
- Evidence: M3-S2-T09b step 2; M3-S8-T14b step 3; CLI-34 does not decide the interactive answer.
- Status: open

## M3-S8 question 32 The demonstration has no stated way to find each new gate for startAccountDestination.attach

- Task: M3-S8-T15
- Date: 2026-12-31
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-08.md M3-S8-T15 step 1
- Quote: "Make a temporary `MANAMURL_HOME`, a controller with the scripted harness, its server, and `startAccountDestination`. Attach each new gate to it."
- Problem: `startAccountDestination(target)` returns `attach(gate: string)`, which needs the gate container name, but the card does not say how the script obtains the name of each new room or workspace gate. `login.open` returns a `RoomView` with an `id` but no gate, and the workspace state of table 16 has no gate field; the room and workspace naming helpers are not in `Uses`.
- Options: (a) the script lists the containers of `target.engine` with the label `manamurl.role=egress` before and after each start and calls `attach` with the new container name (b) add a state/API field or helper that returns the gate identifier
- Proposal: a, because the labels are already fixed by M3-S7-T04b (`manamurl.role=egress`) and M2 object names, and it needs no new API.
- Evidence: M3-S7-T04 Gives `startAccountDestination(...): Promise<{ attach(gate: string): Promise<void>; ... }>`; M3-S7-T04b step 4 labels a gate `manamurl.role=egress`; M3-S1-T10 Workspace has no `gate` field.
- Status: open

## Order

### (a) Cards that need a name, file or behavior of another card not in Depends on or Uses

- M3-S8-T09: its test `PRJ-19: a real agent cannot set a secret` runs `manamurl secret set FROM_AGENT`, which is the command behavior of M3-S8-T12. T12 is not in T09's `Depends on` or `Uses`; in fact T12 reaches T09 through T11 -> T10 -> T09b -> T09, so this test cannot wait for T12 without a cycle. (The test can pass only because the command is absent or fails with a nonzero code; it should be moved or rewritten after T12.)
- M3-S8-T15: steps 4 and 5 use `manamurl secret set`, whose behavior is M3-S8-T12, and step 7 uses `manamurl logout`, whose behavior is M3-S8-T13. Neither T12 nor T13 is in T15's `Depends on` or `Uses`; T15 currently reaches them only through T14c -> T14b -> T14 -> T13 -> T12, and T14c is not needed by T15 (see b). If T14c is removed, T15 needs T12 and T13 explicitly.
- M3-S8-T01: step 1 changes `AccountElement` of M3-S7-T04, which is not in its `Uses` or `Depends on` (the sprint depends on M3-S7, so this is cross-sprint; the entry should be added to `Uses` when the sprint is complete).
- M3-S8-T03: step 6 needs a change in `src/controller/logins/login-changes.ts` from M3-S7-T08b; the giving card is named in `Uses` (`Controller.loginChanges`) but the file is not in `Files` (question 8).
- M3-S8-T08: step 2 gives a start failure a separate next step, but `start-agent.ts`/`calls.ts` from M3-S3-T09/M3-S7-T04c are not in `Files` and no entry shows how the next step is carried (question 15).
- M3-S8-T11: step 5 needs `src/shared/api/state.ts` from M3-S1-T10, which is not in `Files` (question 20).

### (b) `Depends on` that no name, file or behavior needs

- M3-S8-T09 Depends on M3-S8-T05: T09 uses no name from T05, neither changes the other's files, and no step of T09 needs renewal selection or `login.renew`. T09 could be built beside T05 (the needed T07/T08 are already its other dependencies).
- M3-S8-T13 Depends on M3-S8-T12: T13 uses no name from T12, the two cards change no common file (`login.ts`/login tests against `secret.ts`/`command.ts`/secret tests), and no step of T13 needs a secret command. T13 only needs T05 and M3-S7 cards.
- M3-S8-T14c Depends on M3-S8-T14b: T14c uses `ProviderDefinitionRecord`/`putProvider` from T14 and no name or file from T14b; the CLI provider commands in `login-provider.ts` are not used by T14c. T14c could be built beside T14b after T14.
- M3-S8-T15 Depends on M3-S8-T14c: none of T15's steps uses a provider key or a provider command; its demonstration covers renewal, secrets, omitted secrets and logout. It needs T10b (as written) and the behavior of T05/T12/T13, not T14c.

### (c) Files changed by several cards of this sprint

| File | Cards | Kind of change |
| --- | --- | --- |
| `src/cli/command.ts` | T12, T14b | Separate imports/registry entries in `COMMANDS`; can merge if each adds its own entry. |
| `src/controller/components/start-controller.ts` | T04, T05, T09b | T04 adds the schedule start/stop; T05 changes the same schedule wiring lines (same lines). T09b adds a separate `extras.secrets` line. |
| `src/controller/lifecycle/calls.ts` | T09, T10 | T09 changes the `terminal.shell` handler; T10 changes the `workspace.create` handler; separate handlers/lines. |
| `src/controller/logins/calls.ts` | T05, T14 | T05 adds the `login.renew` handler; T14 adds `service.put`/`service.delete` and changes `login.update`; separate handler groups, except both add entries to the same handler map (separate lines). |
| `src/controller/logins/credential-store.ts` | T06, T08 | T06 changes `keys.names`/adds `secretKeys`; T08 adds validation to the same `KeyStore` read/write functions (same lines). |
| `src/controller/logins/harness-environment.ts` | T08, T09, T14c | All three change the body of `buildHarnessEnvironment` (T08 damaged-file check, T09 secret merge, T14c provider keys); same function/lines, must be sequential. |
| `src/controller/logins/login-view.ts` | T03, T14 | T03 fills `renewedAt`/`problem`; T14 adds provider entries in `loginViews`; same function, likely adjacent lines in the same view assembly. |
| `src/controller/logins/renew-login.test.ts` | T01, T03 | T03 adds tests to the file T01 creates; mostly separate test rows, but shared helpers may be changed. |
| `src/controller/logins/renew-login.ts` | T01, T03 | T03 changes the result handling around T01's `runRenewal` and adds `renewLogin`; step 4 can change the same `unknown` branch (same lines). |
| `src/controller/projects/secret-calls.ts` | T06, T10, T11 | T06 creates `secret.set`/`secret.delete` handlers; T10 adds `secret.left` (separate handler); T11 changes the answers of the two T06 handlers (same lines as T06). |
| `src/controller/projects/secrets.ts` | T06, T07, T08 | T07 changes `set` to call limits and extends the refusal type; T08 changes `set`/`delete` to read `all` first; all change the same functions/lines. |
| `src/controller/projects/select-secrets.test.ts` | T09, T10 | T10 adds tests/assertions to the file T09 creates; separate test rows, shared fixtures may change. |
| `src/controller/projects/select-secrets.ts` | T09, T10 | T10 changes `selectSecrets` and `workspaceSecrets` signatures/bodies created in T09 (same lines). |
| `src/controller/server-interface/state.ts` | T06, T11 | T06 adds the `secret` list; T11 adds `oldSecrets` to workspace objects; different parts of the state assembly (mostly separate lines). |
| `src/shared/api/logins.ts` | T05, T14 | T05 adds `login.renew`; T14 adds `service.put`/`service.delete` and `ProviderInput`; separate definitions/exports (separate lines). |
| `src/shared/api/secrets.ts` | T06, T10, T11 | T06 adds `secret.set`/`secret.delete`; T10 adds `secret.left` (separate); T11 changes the results of T06's two methods and adds `OldValue` (same lines as T06). |
| `src/shared/records/credentials.ts` | T03, T14 | T03 changes `LoginRecord`; T14 changes `ProviderDefinitionRecord`; separate record schemas/types (separate lines). |
| `tests/e2e/cli-login.test.ts` | T13, T14b | T14b adds tests/commands to the file T13 creates; separate test rows/helpers. |
| `tests/e2e/login-renewal.test.ts` | T01, T03 | T03 adds a test row to the file T01 creates; separate test rows/helpers. |
| `tests/e2e/secrets.test.ts` | T08, T09, T09b, T10, T11 | Each card adds its own test rows to one file; mostly separate lines, but shared setup helpers can be edited by later cards. |
