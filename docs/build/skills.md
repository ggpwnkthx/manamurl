# Skills for the executor

A skill is a folder of instructions that tells the executor how to do one kind of work.
This file is the catalog of the skills that the task cards call for.
Each skill is in one of three public repositories: `mattpocock/skills`, `obra/superpowers` and `EveryInc/compound-engineering-plugin`.
A skill is always written with its full path, `<owner>/<repository>/<skill>`. A short name is an error.
These skills teach a way of working, not a technology. The technology of a card is in `conventions.md` and in the card.
Each sprint file has the section `## Skills` at its end, with one row for each task card.
`python3 docs/build/tools/skills.py check` examines these sections against this catalog.

## Baseline

Each task needs these two. A row of a sprint file does not repeat them.

| Skill | What it teaches |
| --- | --- |
| `obra/superpowers/test-driven-development` | Write the test first, see it fail, then write the least code that makes it pass. |
| `obra/superpowers/verification-before-completion` | Run the commands that show the work and read their output before a card is called done. |

## Catalog

| Skill | Give it to a card that |
| --- | --- |
| `mattpocock/skills/tdd` | has an integration or end-to-end test against a real outside part: the built program, a real engine or container, a real `git` or `ssh`, a real server over a socket, or a database file across a restart. A test inside one process with stand-ins is baseline work. |
| `mattpocock/skills/codebase-design` | has as its main work a new module interface, type or seam that later cards build on: a result type, a store interface, a stand-in with the same interface as the real part, a protocol between two processes. A card that only adds a function or a command to an interface that exists does not get it. |
| `mattpocock/skills/domain-modeling` | adds or changes names of the domain or records a decision: `docs/specs/glossary.md`, `docs/build/names.md`, `docs/specs/decisions.md`, or a state machine whose states get names. |
| `mattpocock/skills/research` | must first find facts about an outside program, package or service from its own documents: options of an engine, the output form of a harness, the interface of a hosting service. |
| `mattpocock/skills/writing-for-agents` | has as its main work the wording of a text that an agent reads: `AGENTS.md`, the orchestrator guide, a prompt, the help of the agent command. A card that only formats, quotes or delivers a text does not get it. |
| `mattpocock/skills/wizard` | writes a script that leads a person through steps that only the person can do: a login, a credential, a setting of an outside service. |
| `obra/superpowers/systematic-debugging` | repairs a failure whose cause is not known yet, or is a sprint's demonstration or exit card, where a failed step must be traced to its cause. |
| `obra/superpowers/writing-skills` | makes or changes a skill folder (`SKILL.md` and its files) that the product gives to an agent. |
| `EveryInc/compound-engineering-plugin/ce-test-browser` | has a browser test (a file that `bun run test:browser` runs) or examines a page of the window in a real browser. |
| `EveryInc/compound-engineering-plugin/ce-optimize` | measures performance against a budget: a duration, a memory or file size, or a rate that a measurement of the running product must meet. A timeout value or a maximum count that the code only enforces is not a measurement. |
| `EveryInc/compound-engineering-plugin/ce-simplify-code` | moves, splits or rewrites code of earlier cards and must keep its behavior. |
| `EveryInc/compound-engineering-plugin/ce-noslop` | writes a document or a longer text for a person: a guide, a change list, an error message catalog, the text of a help page. |

The other skills of the three repositories are not for a task card.
They need a person in the conversation, an issue tracker, a pull request or helper agents, and the executor has none of these while it works on a card.

## The section of a sprint file

```markdown
## Skills

Baseline for each task: `obra/superpowers/test-driven-development`, `obra/superpowers/verification-before-completion`.
Sprint list: `mattpocock/skills/tdd`, `mattpocock/skills/codebase-design`

| Task | Skills | Why |
| --- | --- | --- |
| M3-S9-T01 | `mattpocock/skills/tdd` | Its test runs `git fetch` in a real mirror and reads the output. |
| M3-S9-T02 | `mattpocock/skills/tdd`, `mattpocock/skills/codebase-design` | Makes the push interface that later cards call, with a test against a real repository. |
| M3-S9-T03 | none | Only a type and its schema, which the baseline covers. |
```

Rules:

- The section is the last one of the file, after `## Demonstration`.
- One row for each card of `## Tasks`, in the same sequence, also for the parts `b`, `c` and `d`.
- A row has `none` or one to three skills of the catalog, each with its full path, in backticks, the most important first. It never has a baseline skill.
  The skills of one row can be from different repositories.
- Give a skill only when the card has work that the skill teaches: go by `Files`, `Read`, the steps and the tests, not by the title of the sprint.
  `none` is a correct row for a card of plain unit-tested code.
- `Why` is one sentence of at most 120 characters that names the work of the card that needs the skills.
- `Sprint list` has each skill of the rows once, the most frequent first. It is `none` if each row has `none`.
