## M2-S8-T01: stopWorkspace from stopping when continueStopping ends in error

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01 step 3
- Quote: "From `stopping`, call `continueStopping`: a `failure` or `unknown` goes back unchanged, and a `success` with state `stopped` gives `success({ state: \"stopped\" })`."
- Problem: `continueStopping` returns `Outcome<{ state: "stopped" | "error" }, string>`, while `stopWorkspace` gives `Outcome<{ state: "stopped" }, string>`. When the stored cause is `failed_start`, `continueStopping` can give `success({ state: "error" })`. The card does not say what `stopWorkspace` gives then, and no result of its signature can carry `error`.
- Options: (a) return `failure("not_permitted", "A workspace in the state error cannot be stopped.")` after `continueStopping` stored `error` (b) return `failure("still_running", ...)` or another reason and exact message (c) change the Gives signature of `stopWorkspace` to allow `state: "stopped" | "error"` (not permitted in preparation)
- Proposal: (a), because the stored state after the engine answer is `error` by T10, and the command then refuses a workspace in `error` with the same sentence as step 3.
- Evidence: `continueStopping` in `src/controller/lifecycle/failed-start.ts` returns `{ state: "stopped" | "error" }`; `stopWorkspace` Gives in the card has only `{ state: "stopped" }`.

## M2-S8-T01b: making supervisor.log ready breaks schemas.test.ts, which Files does not name

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01b line Files and step 1
- Quote: "- Files: change `src/shared/link/catalog.ts`; change `src/supervisor/supervisor.ts`; create `src/supervisor/supervisor-log.ts`; create `src/supervisor/supervisor-log.test.ts`" / "In `catalog.ts`, `supervisor.log` has the parameters `{}` and the answer `{ text: string }` with a text of at most 1048576 bytes."
- Problem: `src/shared/link/catalog.ts` already has `supervisor.log` with `notReady` parameters and answer. Giving it a real `params` makes it a ready method, so `src/shared/link/schemas.test.ts` fails: it expects 21 ready methods and has no `validParams` sample for `supervisor.log`. The card's Files line does not name `src/shared/link/schemas.test.ts`, and fact 1/40 asks for a question unless Q-44 applies (it does not).
- Options: (a) add `src/shared/link/schemas.test.ts` to Files to add a `supervisor.log: {}` sample and change the expected count from 21 to 22, keeping the test name and other assertions (b) leave `supervisor.log` not ready and carry the read in another way (c) another owner decision
- Proposal: (a), because a ready catalog method must have a schema sample, and the schema test already names the ready-method count.
- Evidence: `src/shared/link/catalog.ts` line 139 has `"supervisor.log": makeEntry("controller", 5, "read")` with default `notReady`; `src/shared/link/schemas.test.ts` lines 74-82 filter `entry.params !== notReady`, expect 21, and require `validParams[method]`.

## M2-S8-T01b: the start, link and failure log entries have no exact event or message

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01b step 3
- Quote: "Write one entry with the level `info` for the start of the supervisor, and for each new link with its instance. Write one entry with the level `warn` for each handler that gives a failure, with the name of the request and the reason, never with its parameters."
- Problem: `LogInput` requires `event` and `message`, and at level `warn` diagnostics table 1 requires `code` and `cause`. The card gives none of these exact texts or fields, nor how the request name is carried, and none of the named specification sections decides them.
- Options: (a) start `{ level: "info", event: "supervisor.start", message: "The supervisor started." }`; link `{ level: "info", event: "supervisor.link", message: "The supervisor has a new link." , cause: <instance> }`; failed handler `{ level: "warn", event: "supervisor.request_failed", message: "The request <method> failed.", code: "request-failed", cause: <reason> }` (b) another exact set
- Proposal: (a), because each entry has the fields of `LogInput` and diagnostics table 1, the request name and reason are present, and the parameters are absent.
- Evidence: `src/shared/log/log-entry.ts` requires `event` and `message`, and `LogInput` has optional `code` and `cause`; diagnostics section 4.2 table 1 requires code and cause at level warn; DGN-46 to DGN-48 give no event names or sentences.
