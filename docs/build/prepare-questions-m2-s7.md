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
