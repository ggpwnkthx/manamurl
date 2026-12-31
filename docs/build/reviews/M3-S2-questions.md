# M3-S2 questions

## M3-S2 question 1 The placeholder `function-not-available` message of `status` is not given

- Task: M3-S2-T01
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T01 step 7
- Quote: "Its `run` gives `commandFailure(\"function-not-available\", ...)` until M3-S2-T02."
- Problem: `commandFailure` takes `what` and `cause` as required text, but the card gives neither for the temporary `status` command. The implementer must invent user-visible text that no specification or source gives.
- Options: (a) give the exact `what` and `cause` for this temporary result (b) state that the temporary result may use a fixed pair of texts chosen by the implementer
- Proposal: a, because the result is printed to a person and every other failure in the sprint has fixed text.
- Evidence: none
- Status: open

## M3-S2 question 2 The CLI-created errors of `resultOf` and `messageResult` do not give all fields

- Task: M3-S2-T04
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T04 steps 1, 5 and 6
- Quote: "`failed` gives a failure with `The message did not go to the agent.` and the cause. `maybe` gives not known with `It is not known if the message arrived.` and the next step `Look at the terminal before a new try.`"
- Problem: `CommandResult` for failure and not known holds an `ApiError`, which needs `code`, `what`, `cause`, `next` and `request`. The card gives some sentences and the cause but not which field holds each, not the code, not the cause of `maybe`, and not the `request`; step 1 likewise leaves `what` and `request` of the `resultOf` not-known error open.
- Options: (a) give the exact `code`, `what`, `cause`, `next` and `request` for `resultOf` not known and for `messageResult` failed and maybe (b) name a rule that copies these values from `Delivery` and `NEXT_STEP`
- Proposal: a, because the JSON error is part of the program output and the card fixes every other printed text.
- Evidence: none
- Status: open

## M3-S2 question 3 `readRepository` cannot tell an absent origin from another `unknown` of `runGit`

- Task: M3-S2-T05
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T05 steps 3 and 4
- Quote: "An origin that git does not have leaves the field out." and "Each other refusal, an absent git program and an `unknown` result give `failure(\"git-failed\", ...)`."
- Problem: In the source `runGit` in `src/controller/git-flow/run-git.ts`, `git config --get remote.origin.url` in a repository without that key exits with code 1 and empty standard error, which `classifyExit` turns into `unknown(\"error_text_not_known\", ...)`. Step 3 says to leave the field out for that case while step 4 says every `unknown` gives `git-failed`; the card does not give the rule that separates them.
- Options: (a) treat an `unknown` from `config --get remote.origin.url` with empty `externalText` as an absent origin, and every other `unknown` as `git-failed` (b) call a different git command or read `.git/config` for the origin
- Proposal: a, because it keeps the two commands that the card names and the only error that git gives for an absent key has an empty error text.
- Evidence: `src/controller/git-flow/run-git.ts` `classifyExit` returns `unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, stderr)` for a non-zero exit whose stderr has no refused or connection text.
- Status: open

## M3-S2 question 4 The message texts of `selectProject`, `selectHost` and `readRepository` are not given

- Task: M3-S2-T05
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-02.md M3-S2-T05 steps 2 and 4
- Quote: "Export `selectProject` and `selectHost`. Step 1: the identifier or the full name. Step 2: the full name without a difference between capital and small letters." and "Each other refusal, an absent git program and an `unknown` result give `failure(\"git-failed\", ...)`."
- Problem: The failure outcomes of `selectProject` and `selectHost` need a `.message`, and the `git-failed` failure needs its message, but the card gives exact texts only for `selectWorkspace` and `ask-for-project`. The command-line selection section does not give the other texts.
- Options: (a) give the exact absent and ambiguous texts for project and host and the text of `git-failed` (b) give a template for each kind
- Proposal: a, because `selectionFailure` prints the message to the person and the three selectors should agree in form.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-02.md --warnings` prints WARNING [failure-text] at M3-S2-T05 step 4.
- Status: open
