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
