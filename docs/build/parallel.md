# More than one session at the same time

`README.md` describes one executor that does one card after the other. This file says how an orchestrator
gives the cards of a sprint to more than one session at the same time, and what changes for each session.
An orchestrator is a person or a program that starts the sessions, examines their work and merges it.
Where this file says nothing, `README.md` and `AGENTS.md` apply.

## What runs at the same time, and what does not

| Level | Rule | Reason |
| --- | --- | --- |
| Milestones | One after the other. A person runs the exit demonstration between two milestones. | The gate of a milestone is a decision of a person. |
| Sprints | One after the other, in the sequence of `roadmap.md`. | Each sprint changes shared files of the sprints before it (`package.json`, the registries, the stand-ins), and its preparation needs the complete source of the earlier sprints. A measurement of the lines `Uses` and `Files` of all cards found only seven of the 71 sprints that could start before the sprint before them is complete, most of them by one sprint. |
| Cards of one sprint | At the same time, as `plan.py schedule <sprint>` permits. | The cards have a line `Depends on`. The 71 sprints have 1385 cards, and about 860 steps if each card starts when the cards before it are done. |
| Preparation, sprint check, review | One session each. No card of the sprint runs during its preparation or its sprint check. The review can run while the next sprint is prepared. | The preparation changes the cards. The sprint check needs all of them. |

## The schedule of a sprint

```sh
python3 docs/build/tools/plan.py schedule M0-S3    # each card: the cards that it comes after, its skills, its state
python3 docs/build/tools/plan.py ready             # the cards of the open sprint that can start now
```

`schedule` gives for each card the cards that must be merged before it starts:

- the cards of its line `Depends on`;
- the nearest earlier card that has the same file in its line `Files` (`(same file: ...)` in the output).
  Two cards that change one file never run at the same time, also if neither needs a name of the other.
  The files that most cards of a sprint add a line to (a registry, a catalog, a page shell) make that sprint a sequence. That is correct.

`ready` gives the cards whose earlier cards are `done` in `progress.md` and that are not `started`, `blocked` or `done`.
The column `skills` is the cell of the card in the section Skills of the sprint file. The two baseline skills of `skills.md` go to each session.

## The loop of the orchestrator

1. `plan.py next`. For `PREPARE`, `SPRINT-CHECK`, `MILESTONE-DEMO`, `BLOCKED`: do what `README.md` says, with one session. For `TASK` or `RESUME`: continue here.
2. `plan.py schedule <sprint>`. Start one session for each card that can start, each on a branch of its own that starts from the main line of the build.
   Give the session the text of `prompts/parallel-task.md` with the task identifier.
3. When a session ends, examine its branch: only the files of the line `Files` (and those that `AGENTS.md` permits) changed, the commands of `Acceptance` give `Expected`, and `bun run check` exits with 0. Run them again on the merged tree if a different branch was merged since the session started.
4. Merge the branch into the main line. Then start each card that `plan.py ready` now gives.
5. A session that cannot continue reports a question (see below). Its card and the cards after it wait. The other cards continue.
6. When `plan.py next` prints `SPRINT-CHECK`, no session of the sprint is open: run the sprint check with one session.

Start a session for a card only from a main line that has each card before it. A card is never given to two sessions.

## What changes for a session

A session that an orchestrator started for one card does the working loop of `AGENTS.md` with these differences:

- It does not run `plan.py next`. The orchestrator gave it the task identifier.
- It runs `plan.py start` and `plan.py done` as the loop says. `progress.md` is merged with the union rule of `.gitattributes`: each branch only adds lines to the end of the section Task log, and a merge keeps the lines of the two sides.
- It does not run `plan.py question` or `plan.py block`, and it does not change `questions.md`: two branches would give the same number to two questions.
  If it cannot continue, it commits what it has with the message `<id>: work in progress`, does not run `plan.py done`, and ends with the lines of an entry of `questions.md` (Kind, Where, Quote, Problem, Options, Proposal, Evidence) in its last message.
- It does not write the section Handover of `progress.md`. Its last message has that text.
- It does not use `git stash`: its branch is its own, and the orchestrator reads the incomplete work there.

## Questions

Only the orchestrator writes `questions.md`, on the main line: `plan.py question <task>`, then the entry, then `plan.py block <task> Q-<n>`.
The one exception is the session of a preparation: it runs alone, so it writes its questions and its blocks itself, as `prompts/prepare-sprint.md` says.
The orchestrator answers a question itself when the specification, the source or a decision of `conventions.md` decides it, and also when a reasonable assumption does and the owner of the plan permitted that.
An answer by an assumption says so in its line `Answer`, and gets a row in `spec-gaps.md` if it adds to a specification (`conventions.md` section 10.5).
A question that only a person can decide (a row of `for-the-person.md`, an account, a cost, a change of a specification, a weaker limit of the isolation) goes to the person.
After the answer: `plan.py unblock <task>`, and a new session for the card with the answer in its order.

## What stays with a person

The exit demonstration of each milestone and `plan.py milestone-done`, each step that starts with `A person:`, the rows of `for-the-person.md`, and the pilot decision after M0 (`README.md`, "State of this plan").
