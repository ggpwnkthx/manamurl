# More than one session at the same time

`README.md` describes one executor that does one card after the other. This file says how an orchestrator
gives the cards of a sprint to more than one session at the same time, and what changes for each session.
An orchestrator is a person or a program that starts the sessions, examines their work and merges it.
Where this file says nothing, `README.md` and `AGENTS.md` apply.

## What runs at the same time, and what does not

| Level | Rule | Reason |
| --- | --- | --- |
| Milestones | One after the other. A person runs the exit demonstration between two milestones. | The gate of a milestone is a decision of a person. |
| Sprints | The preparation and the cards: at the same time inside one milestone, as `plan.py schedule <milestone>` permits. The sprint checks and the check marks: one after the other, in the sequence of `roadmap.md`. | A person decided this on 2026-12-31 for M3: cards of different sprints can be built at the same time if no card needs the other one. The 332 cards of M3 have 254 steps in sequence with one sprint after the other, and 161 with this rule. |
| Cards of one sprint | At the same time, as `plan.py schedule <sprint>` permits. | The cards have a line `Depends on`. The 71 sprints have 1385 cards, and about 860 steps if each card starts when the cards before it are done. |
| Preparation, sprint check, review | One session for each sprint. No card of the sprint runs during its preparation or its sprint check. The preparations of the sprints of one milestone can run at the same time, before its first card. The review can run while other cards are built. | The preparation changes the cards. The sprint check needs all of them. |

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

### The cards of more than one sprint

```sh
python3 docs/build/tools/plan.py schedule M3    # the cards of all sprints of the milestone
python3 docs/build/tools/plan.py ready M3       # the cards that can start now, the longest sequence first
```

- A card then comes after its `Depends on`, after each card of the milestone that gives a name of its `Uses`, and after the nearest earlier card with the same file. `left` is the number of cards in sequence from this card to the end: start the card with the largest number first.
- `ready` gives a card only if its sprint is prepared and the exit demonstration of the milestone before it is recorded.
- A sprint that was prepared before the source of the earlier sprints existed was compared with the cards of those sprints. Step 3 of the working loop (`plan.py verify <id>`) compares each card with the real source before its first test. If this shows a difference that changes the behavior of the card, the session stops with a question.
- An answer in `questions.md` can permit a card to change a file that is not in its line `Files`. The schedule does not know these files. The session reads them with `plan.py answers <id>`, and the orchestrator corrects a merge conflict in such a file.
- The section Order in `docs/build/reviews/<sprint>-questions.md` names what the preparation found about the sequence: a card that needs a name of a card that its lines do not name also waits for that card.
- The orchestrator runs the sprint checks in the sequence of `roadmap.md`, each when all cards of its sprint are merged. The tree can then have cards of later sprints. One pull request goes out for each completed sprint.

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
