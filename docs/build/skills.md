# Skills for the executor

A skill is a folder of instructions that tells the executor how to do one kind of work.
This file is the catalog of the skills that the task cards call for. Each entry says what the skill must teach.
Most of these skills do not exist yet: the person finds or writes them from the column "Must teach".
Each sprint file has the section `## Skills` at its end, with one row for each task card.
`python3 docs/build/tools/skills.py check` examines these sections against this catalog.

## Baseline

Each task needs these two. A row of a sprint file does not repeat them.

| Skill | Must teach |
| --- | --- |
| `bun-typescript-strict` | Bun as runtime and package manager with exact versions, strict TypeScript with the compiler options of `conventions.md` section 2, Biome for lint and format. |
| `bun-test-first` | `bun test`: write the test first, isolate it from the machine, wait for a state and never sleep, use stand-ins with an injected clock and identifier source. |

## Catalog

| Skill | Must teach |
| --- | --- |
| `zod-schemas` | Schemas of `zod` for each value from outside, inferred types, a bad record gives a result and no exception. |
| `sqlite-bun` | `bun:sqlite`: one file, write-ahead log, `synchronous=FULL`, transactions, migrations, prepared statements, a busy or damaged database. |
| `child-process-cli` | Run a program with `Bun.spawn`: argument lists without a shell, a clean environment, timeouts, output limits, exit codes mapped to results. |
| `container-engine-cli` | The `podman` and `docker` programs: rootless and rootful, create and inspect options, mounts, user namespaces, limits, labels, and how to read their JSON and their errors. |
| `containerfile-images` | `Containerfile` files: a build through standard input, pinned bases and digests, layers, image upkeep and removal. |
| `container-network-gate` | Networks of containers, a proxy as the only way out, HTTP and CONNECT rules, DNS, allow lists, and a test that a blocked path is blocked. |
| `nested-container-engine` | An engine inside a container: its storage, its socket, its privileges and their limits. |
| `e2e-engine-tests` | End-to-end tests that need a real engine: how they get it, unique names, cleanup of containers, networks and volumes, skip rules. |
| `ssh-cli` | The `ssh` program in a child process: options, control connections, host keys, forwards, a remote command with safe quoting, a test `sshd`. |
| `git-cli` | The `git` program with a clean environment: real test repositories, mirrors, branches, fetch and push, merge and conflict states, plumbing output formats. |
| `git-hosting-pull-requests` | The interface of a git hosting service over HTTP: pull requests, issues, check runs, comments, pages of results, credentials, large files, and a stand-in server for tests. |
| `secrets-and-credentials` | Secrets as a type of their own: file modes, no secret in a log, an argument list or an error text, tokens with renewal and expiry, logins of outside services. |
| `outside-text-safety` | Text from an agent, a repository, a skill or a web page is data: mark it, escape it, never run it and never follow it, also as input of a model. |
| `fail-closed-results` | One result type with `success`, `failure` and `unknown`: no failure read as absent, no default after an error, exhaustive cases. |
| `idempotent-operations` | Store first, then act: operations that can be done again, reconciliation after a crash, ownership records, takeover, state machines. |
| `bun-worker-threads` | A `Worker` of Bun: its start in a compiled program, messages, `bun:sqlite` in a worker, and `SharedArrayBuffer` with `Atomics` to limit or cancel its work. |
| `settings-files` | Settings files with types and defaults: a watch for changes with a delay on an injected clock, an invalid file that keeps the last good values, messages with the file path. |
| `safe-workspace-files` | Files below a root that an agent controls: open without following a link out of the root, refuse an escape, write with a temporary file, a version check and a sync. |
| `working-tree-snapshots` | To walk and compare a working tree: no link followed, unreadable, large and ignored items, and the times of the index kept. |
| `structured-logs-diagnostics` | Log records with fields, error messages for a person, log rotation, a diagnostics bundle without secrets. |
| `bun-serve-http-websocket` | `Bun.serve`: HTTP and WebSocket in one process, methods with schemas, access tokens, origin checks, subscriptions and state pushes. |
| `message-link-protocol` | A message link between two processes: frames, acknowledgments, reconnect and resume, sequence numbers, backpressure, delivery at most once or at least once. |
| `pty-terminal` | A pseudo terminal with `Bun.spawn`, `@xterm/headless` and `@xterm/addon-serialize`: sizes, the present screen, input paste, control sequences. |
| `cli-design` | A command line with `parseArgs`: one file for each command, output for a person and as JSON, exit codes, messages on standard error, tests of the built program. |
| `agent-harness-integration` | To start and observe a coding agent program in a terminal: its configuration files, sessions, login flows, status signs, prompts, and a scripted stand-in. |
| `model-service-usage` | Model services: models and their limits, usage and cost records, plan limits, a call to a model with data as input, and a test without a paid call. |
| `agent-skills-format` | The folder form of a skill (`SKILL.md` with its head fields and files), a library of skills, public repositories of skills and their assessment. |
| `task-orchestration` | Goals, tasks, attempts and their dependencies: plan graphs, acceptance and merge, news to an orchestrator, limits of parallel work. |
| `schedules-and-timers` | Schedules with an injected clock: cron-like rules, missed runs, time zones, no real wait in a test. |
| `react-function-components` | React with function components and hooks, one store module with `useSyncExternalStore`, no state or router library, a table of page addresses. |
| `react-unit-tests` | `happy-dom` with `@testing-library/react`: queries by role, events, a store replaced by an object, no layout. |
| `plain-css-tokens` | Plain CSS with custom properties: contrast and size values as tokens, focus styles, reduced motion, no framework. |
| `browser-tests-puppeteer` | `puppeteer-core` against an installed Chromium: start of the product, selectors by role, waits for a state, screenshots, cleanup. |
| `web-accessibility` | WAI-ARIA roles and names, keyboard operation, focus order, live regions, contrast, and `axe-core` rule identifiers in a test. |
| `screen-reader-tests` | `@guidepup/guidepup` with `@guidepup/playwright` in a separate package: what a screen reader speaks, and how a test asserts it. |
| `xterm-browser` | `@xterm/xterm` in a React component: attach to a stream, resize, paste, scrollback, accessibility of the terminal, buttons for a touch screen that send control bytes. |
| `codemirror-6` | CodeMirror 6: state, view, extensions, a read-only view and small changes, large files. |
| `diff-and-review-ui` | To show changes of files: unified and side-by-side views, notes at lines, comparison of two states, large and binary files. |
| `safe-text-rendering` | A hand-written renderer of a small set of text forms: no HTML from input, links with a checked scheme, all else as characters. |
| `web-notifications` | Notifications of a browser: permission, a fallback inside the page, no notification for what the person sees already. |
| `embedded-preview` | To show a web page of a workspace inside the window: frames, sandbox attributes, origins, forwarded ports. |
| `search-and-timeline` | Search over stored text and events: an index in SQLite, ranking, result marks, paging, a timeline of events. |
| `port-forwards` | Ports of a workspace: allocation, forwards through the link or SSH, collisions, a listener that goes away. |
| `serial-devices-ffi` | `bun:ffi` with `ioctl` and `fcntl` of the C library, serial devices passed to a container, a pseudo terminal pair as the test device, and the frames of a serial port over a network (RFC 2217). |
| `demo-fixtures` | A demo mode with invented data: fixtures that pass the real schemas, no real host, a clear mark that it is a demonstration. |
| `tar-ustar` | The ustar form: write and read, and refuse an absolute path, `..`, a link type and a member above its size limit. |
| `backup-age-encryption` | The package `age-encryption` with a passphrase: backup and restore, a wrong passphrase, a file that the `age` program opens. |
| `install-and-upgrade` | One compiled program file for each platform: installation, directories and modes, upgrade with a migration of the store, going back after a failure. |
| `performance-measurement` | Measurements with limits: what to measure, a stable method, a budget as a test, no measurement in the unit suite. |
| `threat-model-tests` | To show a security property by a test: an attack from inside a container, an escape attempt, a forged message, and the exact refusal. |
| `github-actions` | Workflows in `.github/workflows/`: pinned actions, a matrix, caches, services for an engine, least permissions. |
| `release-signing` | `SHA256SUMS`, `cosign sign-blob` and `cosign verify-blob` with the identity of the build service, `gh release create`. |
| `technical-writing` | Documents for a person or an agent in plain technical English: short sentences, one name for one thing, exact commands with their results. |
| `demo-scripts` | A demonstration script below `scripts/dev/`: numbered steps with `STEP <n> OK` lines, no dialog, cleanup, a last line that says it passed, and a shell script for an exit demonstration that cleans up after an interrupt. |

## The section of a sprint file

```markdown
## Skills

Baseline for each task: `bun-typescript-strict`, `bun-test-first`.
Sprint list: `git-cli`, `secrets-and-credentials`

| Task | Skills | Why |
| --- | --- | --- |
| M3-S9-T01 | `git-cli` | It runs `git fetch` in a mirror and reads the output. |
| M3-S9-T02 | `git-cli`, `secrets-and-credentials` | The push gets a token that must not reach a log. |
| M3-S9-T03 | none | Only a type and its schema of the baseline. |
```

Rules:

- The section is the last one of the file, after `## Demonstration`.
- One row for each card of `## Tasks`, in the same sequence, also for the parts `b`, `c` and `d`.
- A row has `none` or one to three skills of the catalog, in backticks, the most important first. It never has a baseline skill.
- Give a skill only when the card has work that the skill teaches: go by `Files`, `Read`, the steps and the tests, not by the title of the sprint.
- `Why` is one sentence of at most 120 characters that names the work of the card that needs the skills.
- `Sprint list` has each skill of the rows once, the most frequent first. It is `none` if each row has `none`.
