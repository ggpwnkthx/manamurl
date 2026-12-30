## M2-S8-T01: stopWorkspace from stopping when continueStopping ends in error

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01 step 3
- Quote: "From `stopping`, call `continueStopping`: a `failure` or `unknown` goes back unchanged, and a `success` with state `stopped` gives `success({ state: \"stopped\" })`."
- Problem: `continueStopping` returns `Outcome<{ state: "stopped" | "error" }, string>`, while `stopWorkspace` gives `Outcome<{ state: "stopped" }, string>`. When the stored cause is `failed_start`, `continueStopping` can give `success({ state: "error" })`. The card does not say what `stopWorkspace` gives then, and no result of its signature can carry `error`.
- Options: (a) return `failure("not_permitted", "A workspace in the state error cannot be stopped.")` after `continueStopping` stored `error` (b) return `failure("still_running", ...)` or another reason and exact message (c) change the Gives signature of `stopWorkspace` to allow `state: "stopped" | "error"` (not permitted in preparation)
- Proposal: (a), because the stored state after the engine answer is `error` by T10, and the command then refuses a workspace in `error` with the same sentence as step 3.
- Evidence: `continueStopping` in `src/controller/lifecycle/failed-start.ts` returns `{ state: "stopped" | "error" }`; `stopWorkspace` Gives in the card has only `{ state: "stopped" }`.
