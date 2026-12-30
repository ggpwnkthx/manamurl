# M2-S8 Stop, restart and reconciliation

Milestone: M2 workspace
Sprint: M2-S8
Depends on: M2-S7
Requirements: CMP 28-30, 32, 34-36; LFC 25-27, 29-33, 36, 41, 47-51, 53
Specifications: docs/specs/controller/components.md, docs/specs/workspaces/lifecycle.md
Tasks: 15
New dependencies: none

## Goal

A person stops and restarts a workspace, and its files stay.
When a host answers, the controller compares the store with the containers of the host, corrects the store and continues what did not end.
A workspace that the controller finds through its labels gets a record, but no control.

## Prerequisites

`startWorkspace` of M2-S7 brings a workspace to `running`.

```sh
bun run check
podman info --format '{{.Host.Security.Rootless}}'
bun run trace M2-S7
```

Expected: exit code 0; `true`; `0 requirements without a test`.

## Deliveries

- D1: Stop and restart keep the volumes and obey LFC-25 to LFC-27 (M2-S8-T01, M2-S8-T01b, M2-S8-T01c, M2-S8-T02, M2-S8-T02b, M2-S8-T03, M2-S8-T05)
- D2: The reconciliation compares the store with the container list of a host and acts only on known results (LFC-29 to LFC-33, LFC-47 to LFC-49) (M2-S8-T04, M2-S8-T05, M2-S8-T06, M2-S8-T06b)
- D3: The controller finds workspaces by their labels and checks the label data before use (CMP-28 to CMP-36) (M2-S8-T07, M2-S8-T08, M2-S8-T09, M2-S8-T10)
- D4: Adoption makes a local record and leaves the owner unchanged (LFC-36, LFC-41, LFC-50, LFC-51, LFC-53) (M2-S8-T08, M2-S8-T09)

## Tasks

### M2-S8-T01 Stop a workspace on a command

- Size: medium
- Depends on: none
- Implements: LFC-26
- Secondary: LFC-3, ENG-16
- Read: docs/specs/workspaces/lifecycle.md section 4.5 last two paragraphs, and section 5 table 3 rows T7 and T9
- Files: create `src/controller/lifecycle/stop.ts`; create `src/controller/lifecycle/stop.test.ts`; change `src/controller/lifecycle/marks.ts`; change `src/testing/fixtures/lifecycle/controller-child.ts`; create `tests/e2e/stop.test.ts`
- Gives:
  - `stopWorkspace` in `src/controller/lifecycle/stop.ts`: `stopWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" }, string>>`
- Uses:
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `changeState` in `src/controller/lifecycle/transitions.ts`: `changeState(deps: LifecycleDeps, workspaceId: string, transitionId: TransitionId, more?: StateChange): Promise<Outcome<true, "not_permitted" | "not_saved">>` (M2-S7-T02, source)
  - `stopContainers` in `src/controller/lifecycle/stop-containers.ts`: `stopContainers(engine: HostEngine, workspaceId: string): Promise<Outcome<{ allStopped: true }, "still_running">>` (M2-S7-T04)
  - `continueStopping` in `src/controller/lifecycle/failed-start.ts`: `continueStopping(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" | "error" }, string>>` (M2-S7-T04)
  - `WorkspaceLocks` in `src/controller/lifecycle/workspace-lock.ts`: `class WorkspaceLocks { run<T>(workspaceId: string, sequence: string, work: (signal: AbortSignal) => Promise<T>): Promise<T>; busy(workspaceId: string): Found<string>; abort(workspaceId: string, cause: string): Promise<void> }` (M2-S7-T02)
  - `archiveWorkspace` in `src/controller/lifecycle/marks.ts`: `archiveWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ archived: true; stopped: Outcome<true> }, string>>` (M2-S7-T15)
  - `readWorkspaceViews` in `src/controller/lifecycle/workspace-view.ts`: `readWorkspaceViews(deps: LifecycleDeps, lists: ReadonlyMap<string, { containers: Known<ContainerData[]>; lastAnswerAt: number | null }>): WorkspaceView[]` (M2-S7-T14)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)
  - `runControllerChild` in `src/testing/lifecycle-bench.ts`: `runControllerChild(directory: string, words: string[]): { waitFor(line: string): Promise<void>; kill(): Promise<void> }` (M2-S7-T01b)
  - `createWorkspace` in `src/controller/lifecycle/create-workspace.ts`: `createWorkspace(deps: LifecycleDeps, input: CreateInput): Promise<Outcome<{ workspaceId: string }, string>>` (M2-S7-T02b)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)

**Goal.** A stop command ends the containers of a workspace, keeps its volumes, and stores `stopped` only after the engine showed it.

**Steps**
1. In `stop.ts`, export `stopWorkspace`. It runs in `deps.locks.run` with sequence `stop` and reads the record again inside the lock. From `running`, do T7 with `lifecycle: { stopCause: "stop_command" }` before the first engine command; a `failure` of `changeState` goes back unchanged. Then call `deps.links.close(workspaceId)`.
2. Get the host with `deps.hostOf(record.hostId)`: a `failure` or `unknown` goes back unchanged and the state stays `stopping`. The home volume keeps `/home/agent/.manamurl/operations.db`; the stopped container ends its terminals. With the host, call `stopContainers(host.engine, workspaceId)`.
3. After a `success` of `stopContainers`, do T9 and give `success({ state: "stopped" })`; a `failure` or `unknown` of T9 goes back unchanged. After a `failure` (`still_running` with the engine text as its message) or an `unknown` of `stopContainers`, keep `stopping` and give that result unchanged (LFC-26).
4. From `stopped`, give `success({ state: "stopped" })` and send no command. From `stopping`, call `continueStopping`: a `failure` or `unknown` goes back unchanged, and a `success` with state `stopped` gives `success({ state: "stopped" })`. From `error` and `removing`, give `failure("not_permitted", "A workspace in the state ${record.state} cannot be stopped.")`.
5. From `creating`, the lock waits until the start leaves it; read the record again inside the lock and apply these rules to the new state; M2-S8-T03 changes this. In `archiveWorkspace`, set the mark in the lock as now; its `failure` or `unknown` goes back as now.
6. In `archiveWorkspace`, `deps.hostOf` `failure` or `unknown` gives `success({ archived: true, stopped: unknown("no_answer", "The host does not answer.") })` with no state change (LFC-57); another state than `running` gives `success({ archived: true, stopped: success(true) })`.
7. Else `archiveWorkspace` leaves the lock, calls `stopWorkspace`, and puts its result as `stopped` in `success({ archived: true, stopped })`: `success` becomes `success(true)`, and `failure` or `unknown` keeps its fields. Remove its `links.close`, T7 and T9. Add `stop <id>` to `controller-child.ts`, calling `stopWorkspace` and keeping `--hold` for both commands.
8. In `tests/e2e/stop.test.ts`, use the target wrapper with one controller and one workspace `demo` in `beforeAll`; write a file in `/workspace` and one in `/home/agent`, stop and leave `stopped`. `afterAll` stops the controller and removes the workspace containers, network, volumes, repository volume, images it made and temporary directory.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `LFC-26: a container that runs keeps the state stopping` | `src/controller/lifecycle/stop.test.ts` | `stop` gives a `failure` with `message` `cannot stop`, and `bench.engine.inspect("container", names.main)` has `State.Running` `true`. The state is `stopping`, and the message of the result contains `cannot stop`. |
| `LFC-26 ENG-16: no answer keeps the state stopping` | same | `stop` and `container inspect` give `unknown`. The state is `stopping`, and the result has the kind `unknown`. |
| `LFC-3: the store has stopping before the first engine command of a stop` | same | The child runs with `--hold stop` and `stop <id>`, and gets `SIGKILL` at `held`. The store of its directory has `stopping`. |
| `LFC-26: a stop keeps the volumes and the network` | `tests/e2e/stop.test.ts` | A file is in `/workspace` and one in `/home/agent`. After the stop, `ps --all` has no container of the workspace with `State.Running` `true`, the state is `stopped`, and the output of `volume ls --format '{{.Name}}'` and `network ls --format '{{.Name}}'` equals the output before the stop. |

**Acceptance**

```sh
bun test src/controller/lifecycle/stop.test.ts
bun test tests/e2e/stop.test.ts
bun run check
```

Expected: `3 pass`, `0 fail`; `1 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `stop.ts` contains no `rm` command.

**Out of scope.** The supervisor log (M2-S8-T01c). The removal of a workspace (M3-S12).

### M2-S8-T01b Give the supervisor log over the link

- Size: medium
- Depends on: none
- Implements: none
- Secondary: DGN-46
- Read: docs/specs/quality/diagnostics.md section 4.4; docs/specs/interfaces/link-messages.md section 4 row `supervisor.log`
- Files: change `src/shared/link/catalog.ts`; change `src/supervisor/supervisor.ts`; create `src/supervisor/supervisor-log.ts`; create `src/supervisor/supervisor-log.test.ts`
- Gives:
  - `supervisorLog` in `src/supervisor/supervisor-log.ts`: `supervisorLog(clock: Clock): { log(input: LogInput): void; handlers: LinkHandlers }`
- Uses:
  - `LINK_CATALOG` in `src/shared/link/catalog.ts`: `const LINK_CATALOG: Readonly<Record<string, LinkCatalogEntry>>` (M2-S5-T02)
  - `LinkHandlers` in `src/shared/link/session.ts`: `type LinkHandlers = Record<string, (params: unknown) => Promise<Outcome<unknown, string>>>` (M2-S5-T03)
  - `startSupervisor` in `src/supervisor/supervisor.ts`: `startSupervisor(deps: SupervisorDeps): Promise<Outcome<Supervisor, "cannot_listen">>` (M2-S5-T05)
  - `createMemoryLog` in `src/shared/log/memory-log.ts`: `createMemoryLog(clock: Clock, limit?: number): MemoryLog` (M0-S4-T10)
  - `makeLinkPair` in `src/testing/link-pair.ts`: `makeLinkPair(options?: { cutAt?: number }): Promise<LinkPair>` (M2-S6-T01b)
  - `requestRead` in `src/controller/transport/workspace-link.ts`: `requestRead(link: WorkspaceLink, method: string, params: unknown, tries: number): Promise<Outcome<unknown>>` (M2-S6-T05)
  - `SUPERVISOR_LOG_LIMIT_BYTES` in `src/shared/log/memory-log.ts`: `const SUPERVISOR_LOG_LIMIT_BYTES = 1048576` (M0-S4-T10)

**Goal.** The controller can read the newest log entries of a supervisor.

**Steps**
1. In `catalog.ts`, `supervisor.log` has the parameters `{}` and the answer `{ text: string }` with a text of at most 1048576 bytes.
2. In `supervisor-log.ts`, export `supervisorLog`. It makes one `createMemoryLog` with `SUPERVISOR_LOG_LIMIT_BYTES` of the same file. Its handler for `supervisor.log` gives `newest()`.
3. In `supervisor.ts`, make it at the start. Write one entry with the level `info` for the start of the supervisor, and for each new link with its instance. Write one entry with the level `warn` for each handler that gives a failure, with the name of the request and the reason, never with its parameters.
4. The log writes no file and has no other output (DGN-46).

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `DGN-46: the supervisor log is only in memory` | `src/supervisor/supervisor-log.test.ts` | After 100 requests over `makeLinkPair()`, the list of files below its `runDirectory` is equal to the list before them. |
| `DGN-46: the controller reads the newest entries` | same | A request that fails, then `supervisor.log`. The text has one line for the start, and one line with the name of the failed request and without its parameters. |

**Acceptance**

```sh
bun test src/supervisor/supervisor-log.test.ts
bun run check
```

Expected: `2 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `supervisor-log.ts` imports no `node:fs`.

### M2-S8-T01c Keep the supervisor log before each stop

- Size: small
- Depends on: M2-S8-T01, M2-S8-T01b
- Implements: none
- Secondary: DGN-47, DGN-48
- Read: docs/specs/quality/diagnostics.md requirements DGN-46 to DGN-48
- Files: create `src/controller/lifecycle/close-link.ts`; create `src/controller/lifecycle/close-link.test.ts`; change `src/controller/lifecycle/stop.ts`; change `src/controller/lifecycle/failed-start.ts`; change `tests/e2e/stop.test.ts`
- Gives:
  - `closeLink` in `src/controller/lifecycle/close-link.ts`: `closeLink(deps: LifecycleDeps, workspaceId: string): Promise<void>`
- Uses:
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `WorkspaceLinks` in `src/controller/lifecycle/workspace-links.ts`: `class WorkspaceLinks { connect(workspaceId: string): Promise<Outcome<HelloAnswer>>; get(workspaceId: string): Found<WorkspaceLink>; close(workspaceId: string): void; onEnd(run: (workspaceId: string, cause: string) => void): () => void }` (M2-S7-T01b)
  - `stopContainers` in `src/controller/lifecycle/stop-containers.ts`: `stopContainers(engine: HostEngine, workspaceId: string): Promise<Outcome<{ allStopped: true }, "still_running">>` (M2-S7-T04)
  - `keepSupervisorLog` in `src/controller/diagnostics/supervisor-log.ts`: `keepSupervisorLog(context: { stateDirectory: string; clock: Clock; logger: Logger; registry: SecretRegistry }, workspaceId: string, fetchLog: () => Promise<Outcome<string>>): Promise<Outcome<string, "not_writable">>` (M0-S4-T10)
  - `requestRead` in `src/controller/transport/workspace-link.ts`: `requestRead(link: WorkspaceLink, method: string, params: unknown, tries: number): Promise<Outcome<unknown>>` (M2-S6-T05)
  - `stopWorkspace` in `src/controller/lifecycle/stop.ts`: `stopWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" }, string>>` (M2-S8-T01)
  - `endFailedStart` in `src/controller/lifecycle/failed-start.ts`: `endFailedStart(deps: LifecycleDeps, workspaceId: string, failed: FailedStep): Promise<Outcome<true, string>>` (M2-S7-T04)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)
  - `LifecycleDeps.registry` in `src/controller/lifecycle/start.ts`: `registry: SecretRegistry` (M2-S7-T02c)
  - `startWorkspace` in `src/controller/lifecycle/start.ts`: `startWorkspace(deps: LifecycleDeps, workspaceId: string, kind: StartKind): Promise<Outcome<{ state: "running" }, string>>` (M2-S7-T01)
  - `stripControlCharacters` in `src/shared/outside-text.ts`: `stripControlCharacters(text: OutsideText): string` (M0-S1-T07)
  - `SUPERVISOR_LOG_LIMIT_BYTES` in `src/shared/log/memory-log.ts`: `const SUPERVISOR_LOG_LIMIT_BYTES = 1048576` (M0-S4-T10)

**Goal.** The log of a supervisor is in a file before its container stops.

**Steps**
1. In `close-link.ts`, export `closeLink`. If `deps.links.get(workspaceId)` is absent, call `deps.links.close(workspaceId)` and return. Else call `keepSupervisorLog` with `deps.dirs.state`, `deps.clock`, `deps.logger`, `deps.registry` and a fetch.
2. The fetch calls `requestRead(link, "supervisor.log", {}, 1)`: a `failure` or `unknown` goes back with its same reason, cause, message and external text as `Outcome<string>`. A `success` has the `{ text: string }` answer of T01b and gives `success(stripControlCharacters(outsideText(text, "service")))`.
3. `keepSupervisorLog` cuts the clean text at `SUPERVISOR_LOG_LIMIT_BYTES`, has the limit of 5 seconds and writes the cause of a log that did not come. After its `success`, `failure` or `unknown`, call `deps.links.close(workspaceId)`; no result of the log changes the result of a stop (DGN-48).
4. In `stop.ts` and `failed-start.ts`, call `closeLink` in the place of `links.close`. It is after the transition and before `stopContainers`.
5. In `tests/e2e/stop.test.ts` (one controller and workspace `demo`), T01 leaves `demo` `stopped`. This test starts it with `startWorkspace` kind `other_start`, stops it and leaves it `stopped`, then checks `supervisor-<id>-*.log` below the state directory has the supervisor start entry; T02 restarts it from `stopped`.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `DGN-48: a supervisor without an answer does not hold the stop` | `src/controller/lifecycle/close-link.test.ts` | `supervisor.log` has the answer `{ silent: true }`. After `clock.advance(5000)`, `stopWorkspace` gives `success`. |
| `DGN-47: the log is in a file before the stop command` | same | The answer has the text `line-1`. At the moment of the first `stop` in `engine.calls()`, a file `supervisor-<id>-*.log` with `line-1` exists below the state directory. |
| `DGN-47: a stop of a real workspace keeps its log` | `tests/e2e/stop.test.ts` | After `stopWorkspace`, one file `supervisor-<id>-*.log` exists, and it has the entry for the start of the supervisor. |

**Acceptance**

```sh
bun test src/controller/lifecycle/close-link.test.ts
bun test tests/e2e/stop.test.ts
bun run check
```

Expected: `2 pass`, `0 fail`; `2 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `grep -rn 'links.close' src/controller/lifecycle` shows only `close-link.ts` and `marks.ts` or fewer.

### M2-S8-T02 Restart a workspace

- Size: small
- Depends on: M2-S8-T01c
- Implements: none
- Secondary: LFC-13, LFC-16
- Read: docs/specs/workspaces/lifecycle.md section 4.5 and section 5 table 3 row T6
- Files: create `src/controller/lifecycle/restart.ts`; create `src/controller/lifecycle/restart.test.ts`; change `tests/e2e/stop.test.ts`
- Gives:
  - `restartWorkspace` in `src/controller/lifecycle/restart.ts`: `restartWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "running" }, string>>`
- Uses:
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `changeState` in `src/controller/lifecycle/transitions.ts`: `changeState(deps: LifecycleDeps, workspaceId: string, transitionId: TransitionId, more?: StateChange): Promise<Outcome<true, "not_permitted" | "not_saved">>` (M2-S7-T02, source)
  - `startWorkspace` in `src/controller/lifecycle/start.ts`: `startWorkspace(deps: LifecycleDeps, workspaceId: string, kind: StartKind): Promise<Outcome<{ state: "running" }, string>>` (M2-S7-T01)
  - `runSteps` in `src/controller/lifecycle/start.ts`: `runSteps(deps: LifecycleDeps, workspaceId: string, run: { kind: StartKind; before: BeforeStart; keep: boolean; signal: AbortSignal }): Promise<Outcome<{ state: "running" }, string>>` (M2-S7-T12)
  - `readMain` in `src/controller/lifecycle/read-before-start.ts`: `readMain(engine: HostEngine, workspaceId: string): Promise<Outcome<{ state: "running" | "stopped" | "absent"; end?: MainEnd }>>` (M2-S7-T03)
  - `closeLink` in `src/controller/lifecycle/close-link.ts`: `closeLink(deps: LifecycleDeps, workspaceId: string): Promise<void>` (M2-S8-T01c)
  - `stopContainers` in `src/controller/lifecycle/stop-containers.ts`: `stopContainers(engine: HostEngine, workspaceId: string): Promise<Outcome<{ allStopped: true }, "still_running">>` (M2-S7-T04)
  - `endFailedStart` in `src/controller/lifecycle/failed-start.ts`: `endFailedStart(deps: LifecycleDeps, workspaceId: string, failed: FailedStep): Promise<Outcome<true, string>>` (M2-S7-T04)
  - `WorkspaceLocks` in `src/controller/lifecycle/workspace-lock.ts`: `class WorkspaceLocks { run<T>(workspaceId: string, sequence: string, work: (signal: AbortSignal) => Promise<T>): Promise<T>; busy(workspaceId: string): Found<string>; abort(workspaceId: string, cause: string): Promise<void> }` (M2-S7-T02)
  - `AgentCommands` in `src/controller/lifecycle/agent-start.ts`: `type AgentCommands = { first(text: string): string[]; resume(): string[]; env: Record<string, string>; promptRoute: "argument" | "terminal" }` (M2-S7-T11)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)

**Goal.** A restart command replaces the containers of a workspace that runs, and the agent continues its conversation.

**Steps**
1. In `restart.ts`, export `restartWorkspace`. From `stopped` and `error`, return `startWorkspace(deps, workspaceId, "restart_by_person")` unchanged (its `success`, `failure` or `unknown`). From `creating`, `stopping` and `removing`, give `failure("not_permitted", "A workspace in the state ${record.state} cannot be restarted.")`.
2. From `running`, work in `deps.locks.run` with sequence name `start`, read the record again and get the host with `deps.hostOf(record.hostId)`: a `failure` or `unknown` goes back unchanged and nothing changes. A restart ends the old terminals; `/home/agent/.manamurl/operations.db` and the conversation stay in the home volume.
3. Call `readMain(host.engine, workspaceId)`: a `failure` or `unknown` goes back unchanged and nothing changes; a `success` continues whatever its state is. Then do T6 with `changeState`: a `failure` goes back unchanged.
4. Call `closeLink` and `stopContainers(host.engine, workspaceId)`. A `failure` or `unknown` of `stopContainers` goes to `endFailedStart` with `{ step: "containers", since, result }`, where `since` is `deps.clock.now()` before T6; ignore its result and return the `failure` or `unknown` unchanged.
5. After a `success` of `stopContainers`, call `runSteps` with kind `restart_by_person`, `before: { main: "stopped" }`, `keep: false` and the signal of the lock, and return its result unchanged (`success`, `failure` or `unknown`). The mark `started` makes the agent program continue (LFC-16).
6. In `tests/e2e/stop.test.ts`, T01 and T01c leave `demo` `stopped`; this test calls `restartWorkspace`, writes a file in `/workspace` and makes a commit with `git` inside the container through `exec` (with `-c user.name=... -c user.email=...`), checks both remain and the main container `Id` differs, and leaves `demo` `running`.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `LFC-13: a restart goes from running through creating to running` | `src/controller/lifecycle/restart.test.ts` | The changes of the state are `creating` and `running`. No change has the state `stopped`, and `rm` of the main container comes after its `stop`. |
| `LFC-16: a restart tells the agent program to continue` | same | `argv` of the `term.open` for `agent` is equal to `resume()`. |
| `LFC-13: a restart without an answer to the read changes nothing` | same | `container inspect` gives `unknown`. The state is `running`, and no call starts with `stop`. |
| `LFC-13: a restart keeps the files` | `tests/e2e/stop.test.ts` | A file in `/workspace` and a commit are there after the restart. `container inspect` gives a different `Id` for the main container. |

**Acceptance**

```sh
bun test src/controller/lifecycle/restart.test.ts
bun test tests/e2e/stop.test.ts
bun run check
```

Expected: `3 pass`, `0 fail`; `3 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `restart.ts` contains no copy of the start steps.

**Out of scope.** The list of the processes that a restart ends (M3-S2). The move to a newer image (M5-S7).

### M2-S8-T02b Keep the image and the values of a workspace

- Size: medium
- Depends on: M2-S8-T02
- Implements: none
- Secondary: IMG-27, IMG-48, IMG-49, IMG-50, PRJ-14
- Read: docs/specs/hosts/images.md section 4.6 and requirements IMG-27 and IMG-48 to IMG-50; docs/specs/controller/projects.md requirement PRJ-14
- Files: change `src/controller/lifecycle/start-images.ts`; create `tests/e2e/start-image.test.ts`
- Gives: none
- Uses:
  - `productImages` in `src/controller/lifecycle/start-images.ts`: `productImages(builder: ImageBuilder, values: () => { settings: BuildSettings; programs: ManamurlFiles }): StartImages` (M2-S7-T01c)
  - `StartImages` in `src/controller/lifecycle/start-images.ts`: `type StartImages = (context: StartContext) => Promise<Outcome<{ workspace: string; helper: string }>>` (M2-S7-T01c)
  - `openLifecycle` in `src/controller/lifecycle/open-lifecycle.ts`: `openLifecycle(controller: Controller, parts: LifecycleParts): LifecycleDeps` (M2-S7-T02c)
  - `LifecycleParts` in `src/controller/lifecycle/open-lifecycle.ts`: `type LifecycleParts = { clock: Clock; ids: IdSource; hosts: HostService; projects: ProjectRecords; refresher: Refresher; builder: ImageBuilder; images(): { settings: BuildSettings; programs: ManamurlFiles }; accessOf: HostServiceDeps["accessOf"]; agent: AgentCommands }` (M2-S7-T11)
  - `createWorkspace` in `src/controller/lifecycle/create-workspace.ts`: `createWorkspace(deps: LifecycleDeps, input: CreateInput): Promise<Outcome<{ workspaceId: string }, string>>` (M2-S7-T02b)
  - `startWorkspace` in `src/controller/lifecycle/start.ts`: `startWorkspace(deps: LifecycleDeps, workspaceId: string, kind: StartKind): Promise<Outcome<{ state: "running" }, string>>` (M2-S7-T01)
  - `stopWorkspace` in `src/controller/lifecycle/stop.ts`: `stopWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" }, string>>` (M2-S8-T01)
  - `restartWorkspace` in `src/controller/lifecycle/restart.ts`: `restartWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "running" }, string>>` (M2-S8-T02)
  - `ManamurlFiles` in `src/controller/images/workspace-image.ts`: `type ManamurlFiles = readonly { path: string; mode: number; contents: Uint8Array }[]` (M1-S3-T12b)
  - `ProjectRecords` in `src/controller/projects/project-records.ts`: `interface ProjectRecords { list(): StoredProject[]; get(id: string): Found<StoredProject>; add(id: string, make: (names: string[]) => Outcome<ProjectInput, string>): Promise<Outcome<StoredProject, string>>; update(id: string, change: ProjectChange): Promise<Outcome<StoredProject, string>> }` (M1-S5-T03b)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)
  - `openE2eTarget` in `src/testing/e2e-target.ts`: `openE2eTarget(name: string): Promise<E2eTarget>` (M1-S1-T12)

**Goal.** A real workspace gets the image that the project setting permits, and keeps the values of its start.

**Steps**
1. Write `tests/e2e/start-image.test.ts` first. Start a controller on the target and open a `LifecycleDeps` with `openLifecycle` whose `images()` gives the product settings and programs. `newerImage()` of the test changes one program file by one byte, so the helper and workspace image names change and the base image name stays.
2. The image of a workspace is `Config.Image` of `container inspect` for the main container (the field that the container list reader reads as `image`). Compare it with `lifecycle.images.workspace` of the record.
3. If a test fails, correct only `start-images.ts`. The decision itself is in the function of M1-S4-T07 and stays there. A move ends the old terminals; `/home/agent/.manamurl/operations.db` and the conversation stay in the home volume.
4. For IMG-49, stop the workspace, remove its containers and delete the image `lifecycle.images.workspace` with `image rm`. the image selection of M1-S4-T07 gives `failure("last_image_absent", "The image of the last start is not on the host. Run \"manamurl restart ${record.name}\" to move the workspace to the current image.")` before a container is made.
5. In `tests/e2e/start-image.test.ts`, make one controller on the target with mutable `images()` and one workspace `demo`; tests run in the table order and leave `demo` `stopped` after IMG-48 and after IMG-27 stops it before IMG-49, and `running` after PRJ-14. IMG-50 makes an old workspace before `newerImage()` and a new workspace after it, and removes the extra workspace.
6. In `afterAll`, stop the controller, remove all workspace containers, network, volumes, repository volume and temporary directory, and remove every image that did not exist before the test and that the test made; never remove an image that was present before.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `IMG-50: a first start and a restart command get the current image` | `tests/e2e/start-image.test.ts` | The project setting for newer images is `off`. After `newerImage()`, a new workspace has the new name, and `restartWorkspace` gives an old workspace the new name. |
| `IMG-48: a later start keeps the image with the setting off` | same | The setting is `off`. After `newerImage()`, `stopWorkspace` and `startWorkspace` with `other_start`, the image has the old name. |
| `IMG-27: a later start gets the current image with the setting on` | same | The same sequence with the setting `on` gives the new name. |
| `IMG-49: a start without its image is refused` | same | The setting is `off`, and the old image is deleted. The start gives a `failure` whose `message` contains `manamurl restart`, and `ps --all` has no container of the workspace. |
| `PRJ-14: a restart keeps the values of the workspace` | same | The memory limit of the project was 1024 at the first start and is now 2048. After `restartWorkspace`, `HostConfig.Memory` is 1073741824. |

**Acceptance**

```sh
bun test tests/e2e/start-image.test.ts
bun run check
```

Expected: `5 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] The test deletes each image that it made and no other one.

**Out of scope.** The move of an idle workspace to a newer image (M5-S7).

### M2-S8-T03 End a start for a stop command

- Size: medium
- Depends on: M2-S8-T01c
- Implements: LFC-25
- Read: docs/specs/workspaces/lifecycle.md section 4.12, and section 5 table 3 row T5
- Files: change `src/controller/lifecycle/stop.ts`; change `src/controller/lifecycle/start.ts`; create `src/controller/lifecycle/abortable-engine.ts`; create `src/controller/lifecycle/stop-during-start.test.ts`
- Gives:
  - `abortableEngine` in `src/controller/lifecycle/abortable-engine.ts`: `abortableEngine(engine: HostEngine, signal: AbortSignal): { engine: HostEngine; settled(): Promise<void> }`
  - `endStart` in `src/controller/lifecycle/start.ts`: `endStart(deps: LifecycleDeps, workspaceId: string, cause: "stop_command" | "removal_command"): Promise<void>`
- Uses:
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `HostEngine` in `src/controller/containers/host-engine.ts`: `interface HostEngine { read(args: string[]): EngineReply; change(args: string[], stdin?: string): EngineReply; inspect(kind: ObjectKind, name: string): InspectReply; readHostFile(path: string): FileReply; openStream(args: string[]): ByteProcess } // also run, facts of M2-S1-T01` (M2-S5-T06b)
  - `WorkspaceLocks` in `src/controller/lifecycle/workspace-lock.ts`: `class WorkspaceLocks { run<T>(workspaceId: string, sequence: string, work: (signal: AbortSignal) => Promise<T>): Promise<T>; busy(workspaceId: string): Found<string>; abort(workspaceId: string, cause: string): Promise<void> }` (M2-S7-T02)
  - `runSteps` in `src/controller/lifecycle/start.ts`: `runSteps(deps: LifecycleDeps, workspaceId: string, run: { kind: StartKind; before: BeforeStart; keep: boolean; signal: AbortSignal }): Promise<Outcome<{ state: "running" }, string>>` (M2-S7-T12)
  - `changeState` in `src/controller/lifecycle/transitions.ts`: `changeState(deps: LifecycleDeps, workspaceId: string, transitionId: TransitionId, more?: StateChange): Promise<Outcome<true, "not_permitted" | "not_saved">>` (M2-S7-T02, source)
  - `stopWorkspace` in `src/controller/lifecycle/stop.ts`: `stopWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" }, string>>` (M2-S8-T01)
  - `stopContainers` in `src/controller/lifecycle/stop-containers.ts`: `stopContainers(engine: HostEngine, workspaceId: string): Promise<Outcome<{ allStopped: true }, "still_running">>` (M2-S7-T04)
  - `continueStopping` in `src/controller/lifecycle/failed-start.ts`: `continueStopping(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" | "error" }, string>>` (M2-S7-T04)
  - `closeLink` in `src/controller/lifecycle/close-link.ts`: `closeLink(deps: LifecycleDeps, workspaceId: string): Promise<void>` (M2-S8-T01c)
  - `continueInterruptedStarts` in `src/controller/lifecycle/interrupted-start.ts`: `continueInterruptedStarts(deps: LifecycleDeps, hostId: string): Promise<void>` (M2-S7-T12)
  - `endFailedStart` in `src/controller/lifecycle/failed-start.ts`: `endFailedStart(deps: LifecycleDeps, workspaceId: string, failed: FailedStep): Promise<Outcome<true, string>>` (M2-S7-T04)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)

**Goal.** A stop command that comes during a start ends the start at once and leaves no failed start.

**Steps**
1. In `abortable-engine.ts`, export `abortableEngine`. Obtain the reason as `start.ts` does: `signal.reason` when a string, its `message` when an `Error`, `interrupted` when undefined, else `String(reason)`. After the abort, each new `read`, `change`, `run`, `inspect` or `readHostFile` gives `unknown("interrupted", reason)` and is not sent.
2. For `openStream`, after the abort send no command and return a process that ends at once with the reason. A command that runs when the abort comes gives `unknown("interrupted", reason)` at once; the wrapper keeps its promise and `settled()` resolves only when no such command runs. `runSteps` puts this engine into `context.host`.
3. In `runSteps`, an abort with reason `stop_command` or `removal_command` does not call `endFailedStart` and writes no explanation and no failed start. Any other abort reason gives `unknown("interrupted", reason)` as now and calls no `endFailedStart`.
4. For `stop_command` or `removal_command`, do T5 with `lifecycle: { stopCause: reason }`. If T5 is a `failure`, wait for `settled()`, leave the lock and give that `failure` back. The stop of the containers ends their terminals; `/home/agent/.manamurl/operations.db` stays in the home volume.
5. Otherwise call `closeLink`, call `stopContainers(context.host.engine, workspaceId)` (its `success`, `failure` or `unknown` does not change the start result), wait for `settled()`, leave the lock and give `failure("ended_by_command", "A command ended the start.")`.
6. In `start.ts`, export `endStart`. If `deps.locks.busy(workspaceId)` gives the sequence `start`, call `deps.locks.abort(workspaceId, cause)`; any other result does nothing.
7. In `stopWorkspace`, for state `creating`, call `endStart(deps, workspaceId, "stop_command")` before the lock. Take the lock and read the record again: `stopping` goes to `continueStopping` as in T01.
8. If no start was busy and the state is still `creating`, do T5 with `lifecycle: { stopCause: "stop_command" }`, call `closeLink` and `stopContainers`, and on `success` do T9; a `failure` or `unknown` keeps `stopping` and goes back unchanged. An image build that a second start needs continues (IMG-24): the signal ends only the wait of this start for the build.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `LFC-25: a stop during each step ends the start` | `src/controller/lifecycle/stop-during-start.test.ts` | For each step name in its own trial, the test holds the step and calls `stopWorkspace`. The changes of the state are `creating`, `stopping`, `stopped`. The store has 0 failed starts and no `explanation`. |
| `LFC-25: a container that a late create made is stopped` | same | The abort comes while `create` of the main container is held. The test then releases it, and the container is there. The state becomes `stopped` only after a `stop` of this container. |
| `LFC-25: a stop during a continued start` | same | `continueInterruptedStarts` runs a start, and the test holds its step `checkout`. After `stopWorkspace`, the state is `stopped`, and the store has 0 failed starts. |

**Acceptance**

```sh
bun test src/controller/lifecycle/stop-during-start.test.ts
bun run check
```

Expected: `3 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] The first `stop` command goes out without a call of `clock.advance`.

**Out of scope.** The removal command during a start (M3-S12), which calls `endStart` with `removal_command`.

**Common mistakes.** Do not treat `interrupted` as a failure of the step: it gives a false failed start.

### M2-S8-T04 Compare the store with a host

- Size: medium
- Depends on: M2-S8-T01c
- Implements: LFC-29, LFC-30, LFC-31
- Secondary: LFC-13
- Read: docs/specs/workspaces/lifecycle.md section 4.8; docs/specs/hosts/engine-results.md section 4 "The list of containers" and "Host checks"
- Files: create `src/controller/lifecycle/reconcile.ts`; create `src/controller/lifecycle/reconcile.test.ts`; create `src/controller/lifecycle/host-events.ts`; change `src/controller/components/start-controller.ts`
- Gives:
  - `ReconcileAction` in `src/controller/lifecycle/reconcile.ts`: `type ReconcileAction = { kind: "none" } | { kind: "main_ended"; end: MainEnd }`
  - `SeenWorkspace` in `src/controller/lifecycle/reconcile.ts`: `type SeenWorkspace = { main: "running" | "stopped" | "absent"; end: MainEnd; othersRun: boolean; hello: HelloAnswer | null }`
  - `planReconciliation` in `src/controller/lifecycle/reconcile.ts`: `planReconciliation(record: WorkspaceRecord, seen: SeenWorkspace): ReconcileAction`
  - `reconcileHost` in `src/controller/lifecycle/reconcile.ts`: `reconcileHost(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[]): Promise<void>`
  - `connectLifecycle` in `src/controller/lifecycle/host-events.ts`: `connectLifecycle(deps: LifecycleDeps): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }`
- Uses:
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `WorkspaceRecord` in `src/shared/records/projects.ts`: `type WorkspaceRecord = z.infer<typeof workspaceSchema> // Workspace in table 3 of docs/specs/interfaces/data-model.md, with id and hostId` (M0-S3-T02b)
  - `WorkspaceLinks` in `src/controller/lifecycle/workspace-links.ts`: `class WorkspaceLinks { connect(workspaceId: string): Promise<Outcome<HelloAnswer>>; get(workspaceId: string): Found<WorkspaceLink>; close(workspaceId: string): void; onEnd(run: (workspaceId: string, cause: string) => void): () => void }` (M2-S7-T01b)
  - `MainEnd` in `src/shared/records/lifecycle-data.ts`: `type MainEnd = { exitCode: number | null; outOfMemory: boolean; endedAt: number }` (M2-S7-T01)
  - `HelloAnswer` in `src/shared/link/schemas.ts`: `type HelloAnswer = { protocol: unknown; instance: string; revision: number; supports: string[]; needs: string[]; name?: unknown; kernel?: unknown; limits?: unknown; agent?: unknown; terminals?: unknown; ports?: unknown; engine?: unknown; tests?: unknown; repository?: unknown; prompted?: unknown }` (M2-S5-T02b)
  - `ContainerData` in `src/controller/engine-results/container-list.ts`: `type ContainerData = ObjectData & { running: boolean; image: string; state: string; mounts: { volume?: string; target: string }[]; addresses: string[] }` (M1-S1-T09)
  - `changeState` in `src/controller/lifecycle/transitions.ts`: `changeState(deps: LifecycleDeps, workspaceId: string, transitionId: TransitionId, more?: StateChange): Promise<Outcome<true, "not_permitted" | "not_saved">>` (M2-S7-T02, source)
  - `readMain` in `src/controller/lifecycle/read-before-start.ts`: `readMain(engine: HostEngine, workspaceId: string): Promise<Outcome<{ state: "running" | "stopped" | "absent"; end?: MainEnd }>>` (M2-S7-T03)
  - `continueInterruptedStarts` in `src/controller/lifecycle/interrupted-start.ts`: `continueInterruptedStarts(deps: LifecycleDeps, hostId: string): Promise<void>` (M2-S7-T12)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)
  - `checkWorkspaceRoutes` in `src/controller/lifecycle/route-check.ts`: `checkWorkspaceRoutes(deps: LifecycleDeps, hostId: string): Promise<void>` (M2-S7-T15)
  - `ReconcileHost` in `src/controller/hosts/host-check.ts`: `type ReconcileHost = (hostId: string, containers: readonly ContainerData[]) => Promise<void>` (M1-S2-T09)

**Goal.** At each host check the stored states agree with the containers that the engine reported, and a workspace that works gets only reads.

**Steps**
1. In `reconcile.ts`, export the pure function `planReconciliation`. A `running` workspace whose main container is `stopped` or `absent` gives `main_ended` with its end; an absent one has `exitCode: null`. Each other case gives `none` for now (LFC-30).
2. Export `reconcileHost`. Group the containers by the label `manamurl.workspace`; ignore a container without that label. Work on all workspaces of the host without a sequence in `locks.busy` at the same time, so that one without an answer does not hold the others.
3. For each such workspace make `SeenWorkspace` from its containers: `othersRun` is true when a container of the group other than the main container runs; `hello` is that of an open link, else `null`. Use `planReconciliation` to decide the action.
4. If the plan is not `none`, take the lock with sequence `reconcile`, read the record and `readMain` again, and plan again. A `failure` or `unknown` of `readMain` does nothing. Then do the action. `main_ended` does T8 with `lifecycle: { mainEnd }` in one transaction (LFC-31), and closes the link; a `failure` of T8 is ignored.
5. Let T4 and T9 remove `mainEnd` from `lifecycle`. Thus a `stopped` workspace has `mainEnd` only if its container ended by itself.
6. In `host-events.ts`, export `connectLifecycle`. `reconcile` starts `reconcileHost`, then `checkWorkspaceRoutes`, and at the same time `continueInterruptedStarts` for the host, and returns without a wait for the actions: a host check must not wait for a start. `settled` resolves when all of them ended.
7. With `links.onEnd`, read the main container with `readMain` at once and reconcile this one workspace, without a wait for the next host check (LFC-29). In `start-controller.ts`, give `reconcile` to the host service in the place of the function of M2-S7-T12.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `LFC-29: the end of a link leads to a read of the main container` | `src/controller/lifecycle/reconcile.test.ts` | The test supervisor of a `running` workspace ends. The next engine call is `container inspect` of the main container. |
| `LFC-13 LFC-30: a workspace that works gets only reads` | same | Two calls of `reconcile` for a `running` workspace with an open link. Each engine call is a `ps`, an `inspect` or a `version`. |
| `LFC-31: a main container that ended gives stopped with its exit code` | same | The container ended with the code 137 and a lack of memory. The state is `stopped`, and `mainEnd` has `exitCode: 137` and `outOfMemory: true`. |
| `LFC-31: a read that is not known changes nothing` | same | The list has no main container for a `running` workspace, and the second read, `container inspect`, gives `unknown`. After `reconcile` and `settled()`, the records of the store are equal to those before. |

**Acceptance**

```sh
bun test src/controller/lifecycle/reconcile.test.ts
bun run check
```

Expected: `4 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `planReconciliation` is pure and has the full decision. `reconcileHost` only does the actions.

**Out of scope.** The other actions (M2-S8-T05 and M2-S8-T06).

**Common mistakes.** A workspace that is not in a successful list has no container. A workspace of a list that failed has an unknown container.

### M2-S8-T05 Continue what did not end

- Size: medium
- Depends on: M2-S8-T04
- Implements: LFC-27, LFC-32, LFC-33
- Read: docs/specs/workspaces/lifecycle.md sections 4.8 and 4.10
- Files: change `src/controller/lifecycle/reconcile.ts`; change `src/controller/lifecycle/reconcile.test.ts`; change `src/controller/lifecycle/host-events.ts`; change `src/controller/lifecycle/failed-start.ts`
- Gives:
  - `ReconcileAction` in `src/controller/lifecycle/reconcile.ts`: `type ReconcileAction = { kind: "none" | "continue_stopping" | "stop_after_error" | "stop_archived" | "continue_removal" } | { kind: "main_ended"; end: MainEnd }`
  - `ContinueRemoval` in `src/controller/lifecycle/reconcile.ts`: `type ContinueRemoval = (deps: LifecycleDeps, workspaceId: string) => Promise<Outcome<true, string>>`
  - `connectLifecycle` in `src/controller/lifecycle/host-events.ts`: `connectLifecycle(deps: LifecycleDeps, continueRemoval?: ContinueRemoval): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }`
  - `reconcileHost` in `src/controller/lifecycle/reconcile.ts`: `reconcileHost(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[], continueRemoval: ContinueRemoval): Promise<void>`
- Uses:
  - `planReconciliation` in `src/controller/lifecycle/reconcile.ts`: `planReconciliation(record: WorkspaceRecord, seen: SeenWorkspace): ReconcileAction` (M2-S8-T04)
  - `reconcileHost` in `src/controller/lifecycle/reconcile.ts`: `reconcileHost(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[]): Promise<void>` (M2-S8-T04)
  - `connectLifecycle` in `src/controller/lifecycle/host-events.ts`: `connectLifecycle(deps: LifecycleDeps): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }` (M2-S8-T04)
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `MainEnd` in `src/shared/records/lifecycle-data.ts`: `type MainEnd = { exitCode: number | null; outOfMemory: boolean; endedAt: number }` (M2-S7-T01)
  - `changeState` in `src/controller/lifecycle/transitions.ts`: `changeState(deps: LifecycleDeps, workspaceId: string, transitionId: TransitionId, more?: StateChange): Promise<Outcome<true, "not_permitted" | "not_saved">>` (M2-S7-T02, source)
  - `stopContainers` in `src/controller/lifecycle/stop-containers.ts`: `stopContainers(engine: HostEngine, workspaceId: string): Promise<Outcome<{ allStopped: true }, "still_running">>` (M2-S7-T04)
  - `continueStopping` in `src/controller/lifecycle/failed-start.ts`: `continueStopping(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" | "error" }, string>>` (M2-S7-T04)
  - `archiveWorkspace` in `src/controller/lifecycle/marks.ts`: `archiveWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ archived: true; stopped: Outcome<true> }, string>>` (M2-S7-T15)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)
  - `runControllerChild` in `src/testing/lifecycle-bench.ts`: `runControllerChild(directory: string, words: string[]): { waitFor(line: string): Promise<void>; kill(): Promise<void> }` (M2-S7-T01b)
  - `closeLink` in `src/controller/lifecycle/close-link.ts`: `closeLink(deps: LifecycleDeps, workspaceId: string): Promise<void>` (M2-S8-T01c)

**Goal.** A stop that did not end continues without a command, and a container without permission to run gets a stop.

**Steps**
1. Add the four new kinds to `ReconcileAction`. The state `stopping` gives `continue_stopping`, with and without a container that runs. Its action calls `closeLink`, then `continueStopping`, and ignores its `success` (`stopped` or `error`), `failure` and `unknown`; `reconcileHost` gives void.
2. The state `error` with a container of the workspace that runs gives `stop_after_error`: do T13 with `lifecycle: { stopCause: "failed_start" }`; if that is not success stop. Else call `closeLink`, then `continueStopping`, which calls `stopContainers` and then T10 by `pendingExplanation` (LFC-32).
3. The `explanation` of the record stays: `continueStopping` writes a new one only if `pendingExplanation` is there, and a `stopped` or `error` result of it is ignored as in step 1. When T10 writes that `pendingExplanation` as `explanation`, clear `pendingExplanation` (Q-133).
4. The archived mark with a container that runs gives `stop_archived`; this rule comes before all rules for a container that runs (LFC-33). For state `running`, do T7 with `lifecycle: { stopCause: "stop_command" }` as `archiveWorkspace` does; for state `stopped`, no transition. Then call `closeLink`, `stopContainers`, and for `running` T9 on success; ignore each result.
5. The state `removing` gives `continue_removal`. It calls `continueRemoval(deps, workspaceId)` and ignores its result; the default gives `failure("not_available", "The removal comes in a later version.")`. M3-S12 gives the function. The state does not change.
6. A new controller needs no other code: its first host check calls `reconcile` with the first list, and this continues a stop that the last controller did not end.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `LFC-27: a stop continues when the engine accepts it` | `src/controller/lifecycle/reconcile.test.ts` | The state is `stopping` after a failure of `stop`. Then the engine accepts it. After one `reconcile` and `settled()`, the state is `stopped`. |
| `LFC-27: a new controller continues a stop` | same | The child gets `SIGKILL` in `stop`. A new bench on the same directory calls `reconcile` one time. The state is `stopped`. |
| `LFC-32: a container of a workspace in error is stopped` | same | The state is `error` with the explanation `x`, and the main container runs. The changes of the state are `stopping` and `error`, the container does not run, and the explanation is `x`. |
| `LFC-33: an archived workspace is stopped when its host answers` | same | The mark was set while `hostOf` gave `host_not_online`. After `reconcile`, no container runs, and the state is `stopped`. |

**Acceptance**

```sh
bun test src/controller/lifecycle/reconcile.test.ts
bun run check
```

Expected: `8 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] The start of a controller and a host check use the same function.

### M2-S8-T06 Decide about a container that runs again

- Size: medium
- Depends on: M2-S8-T03, M2-S8-T05
- Implements: LFC-47, LFC-48, LFC-49
- Read: docs/specs/workspaces/lifecycle.md section 4.3, and section 4.8 from "A main container can run although"
- Files: change `src/controller/lifecycle/reconcile.ts`; change `src/controller/lifecycle/reconcile.test.ts`; create `tests/e2e/reconcile.test.ts`
- Gives:
  - `ReconcileAction` in `src/controller/lifecycle/reconcile.ts`: `type ReconcileAction = { kind: "none" | "continue_stopping" | "stop_after_error" | "stop_archived" | "continue_removal" | "connect" | "continue_agent" | "stop_again" | "new_instance" } | { kind: "main_ended"; end: MainEnd }`
- Uses:
  - `planReconciliation` in `src/controller/lifecycle/reconcile.ts`: `planReconciliation(record: WorkspaceRecord, seen: SeenWorkspace): ReconcileAction` (M2-S8-T04)
  - `reconcileHost` in `src/controller/lifecycle/reconcile.ts`: `reconcileHost(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[], continueRemoval: ContinueRemoval): Promise<void>` (M2-S8-T05)
  - `SeenWorkspace` in `src/controller/lifecycle/reconcile.ts`: `type SeenWorkspace = { main: "running" | "stopped" | "absent"; end: MainEnd; othersRun: boolean; hello: HelloAnswer | null }` (M2-S8-T04)
  - `WorkspaceLinks` in `src/controller/lifecycle/workspace-links.ts`: `class WorkspaceLinks { connect(workspaceId: string): Promise<Outcome<HelloAnswer>>; get(workspaceId: string): Found<WorkspaceLink>; close(workspaceId: string): void; onEnd(run: (workspaceId: string, cause: string) => void): () => void }` (M2-S7-T01b)
  - `AGENT_TERMINAL` in `src/controller/lifecycle/read-before-start.ts`: `const AGENT_TERMINAL = "agent"` (M2-S7-T03)
  - `changeState` in `src/controller/lifecycle/transitions.ts`: `changeState(deps: LifecycleDeps, workspaceId: string, transitionId: TransitionId, more?: StateChange): Promise<Outcome<true, "not_permitted" | "not_saved">>` (M2-S7-T02, source)
  - `setAgentStartMark` in `src/controller/lifecycle/agent-start.ts`: `setAgentStartMark(deps: LifecycleDeps, workspaceId: string, mark: "asked" | "started", more?: { instance: string; operation: string }): Promise<Outcome<true, string>>` (M2-S7-T11)
  - `runSteps` in `src/controller/lifecycle/start.ts`: `runSteps(deps: LifecycleDeps, workspaceId: string, run: { kind: StartKind; before: BeforeStart; keep: boolean; signal: AbortSignal }): Promise<Outcome<{ state: "running" }, string>>` (M2-S7-T12)
  - `stopContainers` in `src/controller/lifecycle/stop-containers.ts`: `stopContainers(engine: HostEngine, workspaceId: string): Promise<Outcome<{ allStopped: true }, "still_running">>` (M2-S7-T04)
  - `stopWorkspace` in `src/controller/lifecycle/stop.ts`: `stopWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" }, string>>` (M2-S8-T01)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)
  - `closeLink` in `src/controller/lifecycle/close-link.ts`: `closeLink(deps: LifecycleDeps, workspaceId: string): Promise<void>` (M2-S8-T01c)

**Goal.** A `stopped` workspace whose main container runs is connected, continued or stopped, by what the controller knows about its end.

**Steps**
1. In `reconcileHost`, for a main container that runs and no open link, with state `stopped` or `running`, call `links.connect` before the plan. Its `failure` or `unknown` gives plan `none` and the next host check tries again. After plan `stop_again`, call `closeLink` before `stopContainers`; after plan `none` for state `stopped`, call `links.close`. For state `running`, keep an open link.
2. For state `stopped`, plan `connect` when `hello` has terminal `AGENT_TERMINAL` in state `running`. Do T17 with `{ supervisorInstance: hello.instance }`, then `setAgentStartMark(deps, workspaceId, "started")`, and keep the link open (LFC-47). If either is not `success`, stop; the next host check tries again.
3. Without such a terminal, a record with `mainEnd` plans `continue_agent`: do T17 with `{ supervisorInstance: hello.instance }`, then T6, then `runSteps` with kind `other_start`, `before: { main: "running", agent: "none", hello }`, `keep: true` and the signal of the lock; ignore its result (LFC-48).
4. Without such a terminal and without `mainEnd`, the plan is `stop_again`: call `stopContainers` and keep state `stopped`; ignore its `success`, `failure` or `unknown` (LFC-49).
5. For state `running` with a stored `supervisorInstance` that differs from `hello.instance`, plan `new_instance`: do T6, then `runSteps` with kind `other_start`, `before: { main: "running", agent: "none", hello }`, `keep: true` and the signal of the lock; ignore its result. A `running` record without a stored instance gives `none` (M2-S8-T09 uses this).
6. A record with `snapshotRun` true gives `none` for these four actions; M3-S11 sets it. The rule `stop_archived` comes before them. The home volume keeps `/home/agent/.manamurl/operations.db`; stopping or a new supervisor instance ends the old terminals and the new list has none.
7. In `tests/e2e/reconcile.test.ts`, make one controller and one workspace `demo` in `beforeAll`. The LFC-48 test kills the main container, does one host check, starts it with the engine, does a second host check and leaves `demo` `running`; LFC-49 calls `stopWorkspace`, starts the main container with the engine, does one host check and leaves `demo` `stopped`.
8. `afterAll` stops the controller and removes the containers, network, volumes, repository volume and temporary directories of the workspace and each image the test made; the end-to-end target wrapper cleans the target after `afterAll`.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `LFC-47: a stopped workspace with an agent terminal becomes running` | `src/controller/lifecycle/reconcile.test.ts` | The state is `stopped`, the container runs, and `hello` has the terminal `agent` with `running`. The state becomes `running`, and no call starts with `stop`. |
| `LFC-48: a container that the engine started again continues its agent` | same | The first list has the main container with `running` `false`, and the second list has it with `running` `true` and `hello.instance` a new value. The changes of the state are `stopped`, `running`, `creating`, `running`, and `term.open` has `resume()`. |
| `LFC-49: a container that runs after a stop command is stopped` | same | After `stopWorkspace`, the bench sets the container to run. After `reconcile`, it does not run, `received()` has no `term.open`, and the state is `stopped`. |
| `LFC-47: no answer to hello decides nothing` | same | `hello` has the answer `{ silent: true }`. After `clock.advance(60000)`, the state is `stopped`, and no call starts with `stop`. |
| `LFC-48: a killed main container continues on a real engine` | `tests/e2e/reconcile.test.ts` | The test kills the main container with the engine, does one host check, starts it with the engine, and does a second one. The last line of `/home/agent/test-agent.log` is `--continue`. |
| `LFC-49: a stopped workspace that a person starts with the engine` | same | After `stopWorkspace` and a start of the main container with the engine, one host check stops it again. |

**Acceptance**

```sh
bun test src/controller/lifecycle/reconcile.test.ts
bun test tests/e2e/reconcile.test.ts
bun run check
```

Expected: `12 pass`, `0 fail`; `2 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `reconcile.test.ts` has one test case of `planReconciliation` for each kind.

**Common mistakes.** `podman kill` counts as an explicit stop for the restart policy. The test starts the container itself.

### M2-S8-T06b Show an end that the engine reported

- Size: medium
- Depends on: M2-S8-T04, M2-S8-T06
- Implements: none
- Secondary: HST-45, HST-47, EGR-56
- Read: docs/specs/hosts/hosts.md requirements HST-45 and HST-47
- Files: change `src/controller/lifecycle/host-events.ts`; create `src/controller/lifecycle/host-online.test.ts`; change `src/controller/components/start-controller.ts`; change `src/controller/hosts/host-service.ts`; create `src/controller/components/running-count.test.ts`; change `tests/e2e/reconcile.test.ts`
- Gives:
  - `onHostOnline` in `src/controller/lifecycle/host-events.ts`: `onHostOnline(deps: LifecycleDeps, hostId: string): Promise<void>`
  - `HostServiceDeps.onOnline` in `src/controller/hosts/host-service.ts`: `onOnline?: (hostId: string) => void`
- Uses:
  - `connectLifecycle` in `src/controller/lifecycle/host-events.ts`: `connectLifecycle(deps: LifecycleDeps, continueRemoval?: ContinueRemoval): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }` (M2-S8-T05)
  - `readWorkspaceViews` in `src/controller/lifecycle/workspace-view.ts`: `readWorkspaceViews(deps: LifecycleDeps, lists: ReadonlyMap<string, { containers: Known<ContainerData[]>; lastAnswerAt: number | null }>): WorkspaceView[]` (M2-S7-T14)
  - `HostService` in `src/controller/hosts/host-service.ts`: `interface HostService // add, change, status, access, startChecks, stopChecks, view and remove have their own member signatures` (M1-S4-T11)
  - `Problems` in `src/controller/diagnostics/problems.ts`: `interface Problems { raise(key: string, error: ErrorBody): void; end(key: string): void; present(): readonly Problem[]; onChange(listener: (event: { kind: "raised" | "changed" | "ended"; problem: Problem }) => void): () => void }` (M0-S4-T08)
  - `createWorkspace` in `src/controller/lifecycle/create-workspace.ts`: `createWorkspace(deps: LifecycleDeps, input: CreateInput): Promise<Outcome<{ workspaceId: string }, string>>` (M2-S7-T02b)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)
  - `openE2eTarget` in `src/testing/e2e-target.ts`: `openE2eTarget(name: string): Promise<E2eTarget>` (M1-S1-T12)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)
  - `resumeReplacement` in `src/controller/network-access/resume-replacement.ts`: `resumeReplacement(store: Store, deps: ReplacementDeps, workspaceId: string): Promise<Outcome<true, string>>` (M2-S4-T09b)
  - `gateReplacement` in `src/shared/records/gate-replacement.ts`: `const gateReplacement: RecordKind<{ workspaceId: string; operationId: string; projectId: string; network: string; subnet: string; image: string; newRules: GateRules; oldRules: GateRules; startedAt: number }>` (M2-S4-T09b)
  - `ReplacementDeps` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementDeps = { engine: HostEngine; audit: Audit; clock: Clock; notify: (notice: GateNotice) => Promise<Outcome<true, string>> }` (M2-S4-T08)
  - `makeError` in `src/shared/errors/error-message.ts`: `makeError(input: Omit<ErrorBody, "cause"> & { cause: ErrorCause }): ErrorBody` (M0-S4-T06)

**Goal.** A person sees the end of a container that Manamurl did not stop, and one message for a host that went away. A gate replacement continues when its host answers again.

**Steps**
1. In `start-controller.ts`, give the host service a `countRunning` that counts the workspace records of the host with the state `running`. Until now the count was 0 or a stand-in. An adopted workspace counts too.
2. In `tests/e2e/reconcile.test.ts` (one controller and workspace `demo`; T06 leaves it `stopped`), bring `demo` to `running` with the controller, end the main container with the engine, do one host check of the host service, wait for `settled()`, read `readWorkspaceViews` and leave `demo` `stopped`.
3. In `host-events.ts`, export `onHostOnline`. For each record of `store.list(gateReplacement)` whose workspace is on this host, call `resumeReplacement` in the lock of the workspace, all at the same time. Log a throw and a result other than `success` with the level `warn`. Later cards add their work for a host here.
4. The `ReplacementDeps` have the engine of `hostOf`, the clock, the same audit as the step `audit` of a start but with `requireWorkspace: false`, and a `notify` that raises the problem `gate-replacement:<workspaceId>` with `makeError`, the code `internal-error`, the cause of the notice and the next step `Start the workspace again.`
5. In `start-controller.ts`, give the host service an optional `onOnline` that calls `onHostOnline`. In `host-service.ts`, call it in `setStatus` when the state changes to `online` from another state, including the first check after the start; an online-to-online check calls nothing.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `HST-47: a host with a running workspace gives one message` | `src/controller/components/running-count.test.ts` | A host with one `running` workspace has four checks without an answer. `problems.present()` has one entry with the key `host-offline:<host id>`, and `error.cause` is not empty. A host with one `stopped` workspace gives none. |
| `HST-45: a container that ended outside Manamurl shows stopped` | `tests/e2e/reconcile.test.ts` | After `podman kill` or `docker kill` of the main container and one host check, the view has the state `stopped`, and `mainEnd.exitCode` is 137. |
| `EGR-56: a host that comes online continues its replacement` | `src/controller/lifecycle/host-online.test.ts` | Two workspaces of the host have a record `gateReplacement`; for the first, each read of the gate gives `unknown`. After `onHostOnline`, the record of the second is gone, and that of the first is still there. A record of a workspace on a different host gives no engine command. |

**Acceptance**

```sh
bun test src/controller/components/running-count.test.ts
bun test src/controller/lifecycle/host-online.test.ts
bun test tests/e2e/reconcile.test.ts
bun run check
```

Expected: `1 pass`, `0 fail`; `1 pass`, `0 fail`; `3 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] The count reads the store at each change of the host state and is kept in no variable.

### M2-S8-T07 Write and check the label data

- Size: medium
- Depends on: none
- Implements: CMP-28, CMP-29, CMP-32
- Read: docs/specs/controller/components.md section 4 "Discovery and ownership"
- Files: change `src/controller/data-model/object-labels.ts`; create `src/controller/data-model/label-data.ts`; create `src/controller/data-model/label-data.test.ts`; change `src/controller/lifecycle/start-steps.ts`
- Gives:
  - `ProjectLabelValues` in `src/controller/data-model/object-labels.ts`: `type ProjectLabelValues = { mainBranch: string; publication: "ask" | "allow" | "deny"; networkMode: "open" | "public" | "allowlist"; allow: string[]; ports: number[]; pids: number; nested: boolean }`
  - `DiscoveryData` in `src/controller/data-model/object-labels.ts`: `type DiscoveryData = { workspaceId: string; workspaceName: string; branch: string; baseCommit: string; harness: string; projectId: string; projectName: string; source: string; role?: "independent" | "orchestrator" | "task"; supervisorInstance?: string; values?: ProjectLabelValues }`
  - `discoveryDataOf` in `src/controller/data-model/label-data.ts`: `discoveryDataOf(workspace: { id: string; record: WorkspaceRecord }, project: ProjectRecord): DiscoveryData`
  - `LabelFault` in `src/controller/data-model/label-data.ts`: `type LabelFault = "not_readable" | "workspace_id" | "project_id" | "id_disagrees" | "source" | "workspace_name" | "branch" | "base" | "harness"`
  - `readLabelData` in `src/controller/data-model/label-data.ts`: `readLabelData(labels: Readonly<Record<string, string>>, harnesses: ReadonlySet<string>): Outcome<DiscoveryData, LabelFault>`
- Uses:
  - `DiscoveryData` in `src/controller/data-model/object-labels.ts`: `type DiscoveryData = { workspaceId: string; workspaceName: string; branch: string; baseCommit: string; harness: string; projectId: string; projectName: string; source: string }` (M2-S1-T08)
  - `configLabel` in `src/controller/data-model/object-labels.ts`: `configLabel(data: DiscoveryData): Outcome<Record<string, string>, "bad_label">` (M2-S1-T08)
  - `WorkspaceRecord` in `src/shared/records/projects.ts`: `type WorkspaceRecord = z.infer<typeof workspaceSchema> // Workspace in table 3 of docs/specs/interfaces/data-model.md, with id and hostId` (M0-S3-T02b)
  - `ProjectRecord` in `src/shared/records/projects.ts`: `type ProjectRecord = { id: string; name: string; source: string; settings: Record<string, unknown>; imageDigest?: string; imageDigestAt?: number; approvedAddresses: string[]; refreshedAt?: number; refreshFailure?: string }` (M0-S3-T02b)
  - `makeStartSteps` in `src/controller/lifecycle/start-steps.ts`: `makeStartSteps(images: StartImages, agent: AgentCommands): StartStep[]` (M2-S7-T11)
  - `createWorkspaceObjects` in `src/controller/containers/workspace-objects.ts`: `createWorkspaceObjects(engine: HostEngine, ids: IdSource, input: WorkspaceObjectsInput): Promise<Outcome<{ targets: AuditTarget[] }, ObjectReason>>` (M2-S3-T10b)
  - `PROJECT_SETTINGS` in `src/shared/project-settings.ts`: `const PROJECT_SETTINGS: readonly ProjectSetting[]` (M1-S5-T05)

**Goal.** The label `manamurl.config` has the data that a controller without a record needs, and a reader accepts only correct data.

**Steps**
1. In `object-labels.ts`, add `role`, `supervisorInstance` and `values` to the `zod` object of `DiscoveryData` (addition to the specification: the names of the fields). `configLabel` stays strict and refuses each other field, and checks `source` with the same forms of Components section 4 as `readLabelData` (absolute path, URL with scheme http/https/ssh/git without credentials, or user@host:path).
2. In `label-data.ts`, export `discoveryDataOf`. It builds the object field by field, and copies no record. A setting without a stored value has its `defaultValue` of `PROJECT_SETTINGS`; `publication` is the value of the project setting `publish` (default `ask`).
3. The task prompt, the setup command and the names of secrets are not in `discoveryDataOf` (CMP-29). In `start-steps.ts`, remove the manual `discovery` object and `labelSource`; the `containers` step calls `discoveryDataOf({ id: record.id, record }, storedProject.item)` and gives the result to `createWorkspaceObjects` as `discovery`.
4. Export `readLabelData`. A label that is absent, longer than 65536 characters, not JSON, or without the eight required fields gives `failure("not_readable", <cause>)`. It drops unknown fields, because a newer controller can write one. A bad optional field is dropped too.
5. Then do each check of the list in Components section 4 "Discovery and ownership" as one function with its own `LabelFault`. The checks come in the sequence of the type. The message has the name of the check and at most 80 characters of the value, without control characters.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `CMP-28: the label has the workspace and project data` | `src/controller/data-model/label-data.test.ts` | `configLabel(discoveryDataOf(w, p))` is a `success`. `readLabelData` of its labels together with `"manamurl.workspace": id` gives an object equal to `discoveryDataOf(w, p)`. |
| `CMP-29: the label has no task prompt` | same | With the task prompt `zq81-prompt` and the setup command `zq82-setup`, the label text contains neither `zq81` nor `zq82`. |
| `CMP-32: each check that fails refuses the data` | same | Each of these values gives its own fault: an identifier `abcde`, a different `manamurl.workspace`, a source with a newline, `file:///x`, the name `a--b`, the branches `a..b` and `a.lock`, a base with 39 digits, and the harness `x`. |
| `CMP-32: the three source forms are accepted` | same | `/srv/a`, `https://example.org/a.git` and `git@example.org:a/b.git` give `success`. |

**Acceptance**

```sh
bun test src/controller/data-model/label-data.test.ts
bun run check
```

Expected: `4 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] No other file parses `manamurl.config`: `grep -rn 'manamurl.config' src/controller` shows only the two files.

### M2-S8-T08 Adopt a workspace that the host shows

- Size: medium
- Depends on: M2-S8-T05, M2-S8-T07
- Implements: CMP-30, CMP-34, LFC-36, LFC-51
- Secondary: CMP-32, LFC-13
- Read: docs/specs/workspaces/lifecycle.md section 4.9; docs/specs/controller/projects.md table 1
- Files: create `src/controller/lifecycle/adoption.ts`; create `src/controller/lifecycle/adoption.test.ts`; change `src/controller/lifecycle/host-events.ts`
- Gives:
  - `adoptWorkspaces` in `src/controller/lifecycle/adoption.ts`: `adoptWorkspaces(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[]): Promise<void>`
  - `HARNESS_NAMES` in `src/controller/lifecycle/adoption.ts`: `const HARNESS_NAMES: ReadonlySet<string>`
  - `limitedProject` in `src/controller/lifecycle/adoption.ts`: `limitedProject(data: DiscoveryData, hostId: string): ProjectRecord`
- Uses:
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `LifecycleData` in `src/shared/records/lifecycle-data.ts`: `type LifecycleData = { taskPrompt: string; attempt: number; adopted: boolean; promptTyped: boolean; stopCause?: StopCause; pendingExplanation?: string; setup?: SetupMark; setupNotice?: string; agentOp?: string; images?: { workspace: string; helper: string }; mainEnd?: MainEnd }` (M2-S7-T10)
  - `ContainerData` in `src/controller/engine-results/container-list.ts`: `type ContainerData = ObjectData & { running: boolean; image: string; state: string; mounts: { volume?: string; target: string }[]; addresses: string[] }` (M1-S1-T09)
  - `DiscoveryData` in `src/controller/data-model/object-labels.ts`: `type DiscoveryData = { workspaceId: string; workspaceName: string; branch: string; baseCommit: string; harness: string; projectId: string; projectName: string; source: string; role?: "independent" | "orchestrator" | "task"; supervisorInstance?: string; values?: ProjectLabelValues }` (M2-S8-T07)
  - `readLabelData` in `src/controller/data-model/label-data.ts`: `readLabelData(labels: Readonly<Record<string, string>>, harnesses: ReadonlySet<string>): Outcome<DiscoveryData, LabelFault>` (M2-S8-T07)
  - `configLabel` in `src/controller/data-model/object-labels.ts`: `configLabel(data: DiscoveryData): Outcome<Record<string, string>, "bad_label">` (M2-S1-T08)
  - `ProjectRecord` in `src/shared/records/projects.ts`: `type ProjectRecord = { id: string; name: string; source: string; settings: Record<string, unknown>; imageDigest?: string; imageDigestAt?: number; approvedAddresses: string[]; refreshedAt?: number; refreshFailure?: string }` (M0-S3-T02b)
  - `WorkspaceRecord` in `src/shared/records/projects.ts`: `type WorkspaceRecord = z.infer<typeof workspaceSchema> // Workspace in table 3 of docs/specs/interfaces/data-model.md, with id and hostId` (M0-S3-T02b)
  - `uniqueWorkspaceName` in `src/controller/data-model/names.ts`: `uniqueWorkspaceName(text: string, taken: ReadonlySet<string>): Outcome<string, "empty">` (M0-S3-T04)
  - `connectLifecycle` in `src/controller/lifecycle/host-events.ts`: `connectLifecycle(deps: LifecycleDeps, continueRemoval?: ContinueRemoval): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }` (M2-S8-T05)
  - `reconcileHost` in `src/controller/lifecycle/reconcile.ts`: `reconcileHost(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[], continueRemoval: ContinueRemoval): Promise<void>` (M2-S8-T05)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)

**Goal.** A workspace without a record gets a record from its labels, and nothing on the host changes.

**Steps**
1. In `adoption.ts`, export `adoptWorkspaces`. `reconcile` of `connectLifecycle` calls it after `reconcileHost`, at each host check. The list of the host check has only containers with the label `manamurl.managed=1` (CMP-30).
2. Take each container with the label `manamurl.role=workspace` whose workspace has no record and no removal record. Read it with `readLabelData` and the harnesses `HARNESS_NAMES`, the constant `new Set(["claude"])` of this file. M3-S3 takes the names from the harness definitions. A fault makes no record. Log it with the level `warn` one time for each container identifier.
3. If the project has no record, make one with `limitedProject`. It takes the identifier, the name and the source; `approvedAddresses` is empty. `settings` has `mainBranch`, `host`, `publish` (`ask`, or `deny` for `deny`), `ports` `[]`, `nested` `false` and `pids` (at most 4096). Each value has a line in one table with `// LFC-36`.
4. Its network mode is `public`, or `allowlist` with the list of the label for `allowlist`. A project that has a record stays without a change.
5. Make the workspace record: `lifecycle: { taskPrompt: "", attempt: 1, adopted: true, promptTyped: false }`, the mark `asked` (LFC-51), no `supervisorInstance`, and state `running` (T2) or `stopped` (T3) from `running` of the container.
6. `startSettings.nested` is `true` if the host shows its engine container. The two names of `lifecycle.images` are `Config.Image` of `raw` of the container. Write the two records in one `transact`, with the two kinds of `src/shared/records/projects.ts`; a `failure` or `unknown` of the transaction writes no record and the next host check tries again.
7. If the name is in use, take that of `uniqueWorkspaceName`. If the role is `orchestrator` and the project has a workspace with this role, use `independent` and log it (CMP-34). A fault of one workspace does not stop the others. Send no engine command.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `CMP-30: the list selects the managed containers` | `src/controller/lifecycle/adoption.test.ts` | `reconcile` gets a list with one managed main container and one container without labels. The store gets one new workspace, and the log has no line for the other container. |
| `CMP-32: data that fails a check makes no record` | same | The branch of the label is `a..b`. After three calls of `reconcile`, the store has no new record, and the log has one line with `branch`. |
| `LFC-36: a permission in the label is not taken` | same | The label has the publication setting `allow`, the ports 80 and 443 and the network mode `open`. `settings` of the new project has `publish` `ask`, `ports` `[]` and `networkMode` `public`. |
| `LFC-51: an adopted workspace has the mark asked` | same | The record has the mark `asked`, `adopted: true` and no `supervisorInstance`, although the label has one. |
| `CMP-34: a project keeps one orchestrator` | same | The project has an orchestrator, and the label has the role `orchestrator`. The new record has the role `independent`. |
| `LFC-13 CMP-30: an adoption changes nothing on the host` | same | Each engine call is a `ps`, an `inspect` or a `version`. |

**Acceptance**

```sh
bun test src/controller/lifecycle/adoption.test.ts
bun run check
```

Expected: `6 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `adoption.ts` calls no function of the engine.

**Out of scope.** The takeover (M2-S9).

### M2-S8-T09 Limit the changes of an adopted workspace

- Size: medium
- Depends on: M2-S8-T02, M2-S8-T06, M2-S8-T08
- Implements: LFC-41, LFC-50, LFC-53, CMP-35
- Read: docs/specs/workspaces/lifecycle.md sections 4.3 and 4.9
- Files: create `src/controller/lifecycle/after-takeover.ts`; create `src/controller/lifecycle/after-takeover.test.ts`; change `src/controller/lifecycle/transitions.ts`; change `src/controller/lifecycle/transitions.test.ts`; change `src/controller/lifecycle/reconcile.ts`; change `src/controller/lifecycle/start.ts`
- Gives:
  - `firstContact` in `src/controller/lifecycle/after-takeover.ts`: `firstContact(deps: LifecycleDeps, workspaceId: string, hello: HelloAnswer, name?: string): Promise<Outcome<{ agent: "running" | "none" }, string>>`
  - `changeState` in `src/controller/lifecycle/transitions.ts`: `changeState(deps: LifecycleDeps, workspaceId: string, transition: TransitionId, more?: StateChange): Promise<Outcome<true, "adopted" | "not_permitted" | "not_saved">>`
- Uses:
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `changeState` in `src/controller/lifecycle/transitions.ts`: `changeState(deps: LifecycleDeps, workspaceId: string, transitionId: TransitionId, more?: StateChange): Promise<Outcome<true, "not_permitted" | "not_saved">>` (M2-S7-T02, source)
  - `updateWorkspace` in `src/controller/lifecycle/transitions.ts`: `updateWorkspace(store: Store, workspaceId: string, change: (old: WorkspaceRecord) => Omit<WorkspaceRecord, "state">): Promise<Outcome<true, "absent" | "not_saved">>` (M2-S7-T02)
  - `planReconciliation` in `src/controller/lifecycle/reconcile.ts`: `planReconciliation(record: WorkspaceRecord, seen: SeenWorkspace): ReconcileAction` (M2-S8-T04)
  - `reconcileHost` in `src/controller/lifecycle/reconcile.ts`: `reconcileHost(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[], continueRemoval: ContinueRemoval): Promise<void>` (M2-S8-T05)
  - `readLabelData` in `src/controller/data-model/label-data.ts`: `readLabelData(labels: Readonly<Record<string, string>>, harnesses: ReadonlySet<string>): Outcome<DiscoveryData, LabelFault>` (M2-S8-T07)
  - `startWorkspace` in `src/controller/lifecycle/start.ts`: `startWorkspace(deps: LifecycleDeps, workspaceId: string, kind: StartKind): Promise<Outcome<{ state: "running" }, string>>` (M2-S7-T01)
  - `stopWorkspace` in `src/controller/lifecycle/stop.ts`: `stopWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" }, string>>` (M2-S8-T01)
  - `restartWorkspace` in `src/controller/lifecycle/restart.ts`: `restartWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "running" }, string>>` (M2-S8-T02)
  - `archiveWorkspace` in `src/controller/lifecycle/marks.ts`: `archiveWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ archived: true; stopped: Outcome<true> }, string>>` (M2-S7-T15)
  - `HelloAnswer` in `src/shared/link/schemas.ts`: `type HelloAnswer = { protocol: unknown; instance: string; revision: number; supports: string[]; needs: string[]; name?: unknown; kernel?: unknown; limits?: unknown; agent?: unknown; terminals?: unknown; ports?: unknown; engine?: unknown; tests?: unknown; repository?: unknown; prompted?: unknown }` (M2-S5-T02b)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)

**Goal.** An adopted workspace only follows its container in the store, and the first contact after a takeover starts no agent.

**Steps**
1. In `changeState`, after finding the record and before the `from` check, an adopted record (`record.lifecycle?.adopted === true`) permits only T8 and T17. Each other transition gives `failure("adopted", "A different controller can control this workspace. Take over the workspace first.")`. T18 deletes the record and is no call of `changeState`.
2. In `planReconciliation`, for an adopted workspace before the other rules: state `running` with main `stopped` or `absent` gives `main_ended` for T8, and state `stopped` with main `running` gives the new kind `main_runs` for T17; each other case gives `none`. In `reconcileHost`, `main_runs` does T17, and no adopted workspace gets a link.
3. A start, a stop, a restart and an archive of an adopted workspace give this failure before each engine command that changes an object. Read `adopted` in the lock before the first command; the archive reads it before it sets the mark.
4. In `after-takeover.ts`, export `firstContact`. The takeover of M2-S9 calls it in the lock, after it changed the owner. It sets `adopted: false`. With the terminal `agent` in the state `running`, it stores the instance of `hello` and the mark `started`.
5. Without such a terminal, it stores no instance and starts nothing. A `running` record without an instance gives the plan `none` (M2-S8-T06). Let `startWorkspace` accept this one case of `running`: it does T6 and then the start. The mark `asked` without an instance first tells the harness to continue (LFC-21).
6. If `name` obeys the form of `readLabelData` and no other workspace has it, store it (CMP-35). Else keep the name. Never use the `supervisorInstance` of the label data (LFC-41). A start of the running record ends the old terminals; `/home/agent/.manamurl/operations.db` stays in the home volume.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `LFC-53: an adopted workspace follows only its container` | `src/controller/lifecycle/transitions.test.ts` | Each transition of `changeState` for an adopted record: T8 from `running` and T17 from `stopped` give `success`, and each other one gives `failure` with `adopted`. |
| `LFC-53: the four commands refuse an adopted workspace` | `src/controller/lifecycle/after-takeover.test.ts` | A start, a stop, a restart and an archive give `failure` with `adopted`. Each engine call is a read. |
| `LFC-53: a host check of an adopted workspace sends only reads` | same | The container ends: the state is `stopped`. It runs again: the state is `running`. Each engine call is a read, and `received()` is empty. |
| `LFC-41: the supervisor instance of the label is not used` | same | The label has the instance `old`, and `hello` has `new` and an agent terminal. After `firstContact` and a `reconcile`, the stored instance is `new`, and `received()` has no `term.open`. |
| `LFC-50: no agent starts before a command` | same | `hello` has no agent terminal. After `firstContact` and two calls of `reconcile`, `received()` has no `term.open`. After `startWorkspace`, it has one with `resume()`. |
| `CMP-35: the first hello gives the name` | same | `firstContact` with the name `shop-fix` stores it. The names `a--b` and one that another workspace has change nothing. |

**Acceptance**

```sh
bun test src/controller/lifecycle/transitions.test.ts src/controller/lifecycle/after-takeover.test.ts
bun run check
```

Expected: `8 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `grep -n supervisorInstance src/controller/lifecycle/adoption.ts` prints nothing.
- [ ] `firstContact` is the only place that sets `adopted` to `false`.

**Out of scope.** The change of the owner on the host, and the name in `hello` (M2-S9).

### M2-S8-T10 Connect to the workspaces under control

- Size: medium
- Depends on: M2-S8-T09
- Implements: CMP-36
- Read: docs/specs/controller/components.md section 4 "Link and agent requests"
- Files: change `src/controller/lifecycle/host-events.ts`; create `src/controller/lifecycle/host-events.test.ts`; create `src/controller/lifecycle/control.ts`; create `src/controller/lifecycle/control.test.ts`; change `src/controller/lifecycle/workspace-links.ts`; change `src/controller/lifecycle/open-lifecycle.ts`
- Gives:
  - `isControlled` in `src/controller/lifecycle/control.ts`: `isControlled(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<boolean>>`
  - `shouldConnect` in `src/controller/lifecycle/host-events.ts`: `shouldConnect(view: { record: WorkspaceRecord; mainRuns: boolean; controlled: boolean }): boolean`
  - `WorkspaceLinks` in `src/controller/lifecycle/workspace-links.ts`: `class WorkspaceLinks { close(workspaceId: string): void; onStatus(run: (workspaceId: string, status: LinkStatus) => void): () => void; onStateEvent(run: (workspaceId: string, name: string, changes: StateChanges) => void): () => void } // also onEnd, connect, get of M2-S7-T01b`
  - `linkOf` in `src/controller/lifecycle/control.ts`: `linkOf(controller: Pick<Controller, "lifecycle">, workspaceId: string): Found<WorkspaceLink>`
  - `openLink` in `src/controller/lifecycle/control.ts`: `openLink(controller: Pick<Controller, "lifecycle">, workspaceId: string): Found<WorkspaceLink>`
  - `onLinkStatus` in `src/controller/lifecycle/control.ts`: `onLinkStatus(controller: Pick<Controller, "lifecycle">, listener: (workspaceId: string, status: LinkStatus) => void): () => void`
  - `onLinkOpen` in `src/controller/lifecycle/control.ts`: `onLinkOpen(controller: Pick<Controller, "lifecycle">, listener: (workspaceId: string, link: WorkspaceLink) => void): () => void`
  - `onStateEvent` in `src/controller/lifecycle/control.ts`: `onStateEvent(controller: Pick<Controller, "lifecycle">, name: string, listener: (workspaceId: string, changes: StateChanges) => void): () => void`
- Uses:
  - `LifecycleDeps` in `src/controller/lifecycle/start.ts`: `type LifecycleDeps = { store: Store; clock: Clock; ids: IdSource; logger: Logger; problems: Problems; projects: ProjectRecords; refresher: Refresher; dirs: ManamurlDirectories; hostOf(hostId: string): Outcome<LifecycleHost, string>; steps: StartStep[]; links: WorkspaceLinks; locks: WorkspaceLocks }` (M2-S7-T02)
  - `WorkspaceRecord` in `src/shared/records/projects.ts`: `type WorkspaceRecord = z.infer<typeof workspaceSchema> // Workspace in table 3 of docs/specs/interfaces/data-model.md, with id and hostId` (M0-S3-T02b)
  - `WorkspaceLinks` in `src/controller/lifecycle/workspace-links.ts`: `class WorkspaceLinks { connect(workspaceId: string): Promise<Outcome<HelloAnswer>>; get(workspaceId: string): Found<WorkspaceLink>; close(workspaceId: string): void; onEnd(run: (workspaceId: string, cause: string) => void): () => void }` (M2-S7-T01b)
  - `connectLifecycle` in `src/controller/lifecycle/host-events.ts`: `connectLifecycle(deps: LifecycleDeps, continueRemoval?: ContinueRemoval): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }` (M2-S8-T05)
  - `adoptWorkspaces` in `src/controller/lifecycle/adoption.ts`: `adoptWorkspaces(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[]): Promise<void>` (M2-S8-T08)
  - `reconcileHost` in `src/controller/lifecycle/reconcile.ts`: `reconcileHost(deps: LifecycleDeps, hostId: string, containers: readonly ContainerData[], continueRemoval: ContinueRemoval): Promise<void>` (M2-S8-T05)
  - `makeLifecycleBench` in `src/testing/lifecycle-bench.ts`: `makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench>` (M2-S7-T01b)
  - `Controller` in `src/controller/components/start-controller.ts`: `type Controller = { directories: ManamurlDirectories; store: Store; logger: Logger; clock: Clock; ids: IdSource; registry: SecretRegistry; problems: Problems; hosts: HostService; settings: SettingsFile; projects: ProjectService; refresher: Refresher; stop(): Promise<void>; lifecycle: LifecycleDeps }` (M2-S7-T02c)
  - `WorkspaceLink` in `src/controller/transport/workspace-link.ts`: `class WorkspaceLink { start(): void; close(): void; status(): LinkStatus; request(method: string, params: unknown, limitMs?: number): Promise<Outcome<unknown, RequestReason>>; readonly terminals: TerminalClients } // also constructor, sendData of M2-S5-T07` (M2-S5-T10b)
  - `LinkStatus` in `src/controller/transport/workspace-link.ts`: `type LinkStatus = { state: "opening" | "open" | "down" | "closed" | "refused"; cause?: string; hello?: HelloAnswer }` (M2-S5-T07)
  - `StateChanges` in `src/shared/link/state-event.ts`: `type StateChanges = { set: Record<string, unknown>; removed: string[] }` (M2-S6-T08)
  - `requestHandlerOf` in `src/controller/transport/supervisor-requests.ts`: `requestHandlerOf(controller: object): SupervisorRequestHandler` (M2-S5-T11)

**Goal.** When a host comes online, the controller opens a link to each active workspace that it controls, and to no other one. Each later part gets the links and their events from one place.

**Steps**
1. In `control.ts`, export `isControlled`. For now it gives `success(!adopted)`, and `unknown` for an absent record. M2-S9 adds the ownership record there.
2. In `host-events.ts`, export the pure function `shouldConnect`. It is `true` only for a controlled workspace without the archived mark, with the stored state `running` and a main container that runs.
3. The sequence of `reconcile` for one list is: `reconcileHost`, `adoptWorkspaces`, then `links.connect` for each workspace of `shouldConnect` without a link. A `failure` or an `unknown` of `isControlled` means no link. A list that is not known does not call `reconcile`, thus the next host check does the full sequence.
4. Open at most 8 links at the same time for one host (addition to the specification). A link that does not open does not hold the others.
5. When a host goes `offline`, do nothing: the links have their own pause and repair.
6. In `workspace-links.ts`, add `onStatus` and `onStateEvent`; they pass on the listeners `onStatusChange` and `onStateEvent` of each link (M2-S6-T08b), also of a link made later. A throwing listener does not stop the others. Make `handle` optional in the dependencies of `WorkspaceLinks` and give each link its handlers; `open-lifecycle.ts` gives `requestHandlerOf(controller)`.
7. In `control.ts`, export `linkOf`, which gives the link in each state, and `openLink`, which gives it only in the state `open`. Both use `controller.lifecycle.links`.
8. Export `onLinkStatus`, `onLinkOpen` for each new state `open`, and `onStateEvent` for the events with this one name. Each gives a function that removes the listener.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `CMP-36: only active workspaces under control get a link` | `src/controller/lifecycle/host-events.test.ts` | The host has a `running` workspace, a `stopped` one, an archived one and an adopted one that runs. After `reconcile`, `received()` has one `hello`, that of the first workspace. |
| `CMP-36: one link that fails does not hold the others` | same | Three workspaces are `running`, and the supervisor of the first gives no `hello`. Without `clock.advance`, `links.get` finds an open link for the other two. |
| `CMP-36: a list that is not known opens no link` | same | The host became `online`, and no list came: without a call of `reconcile`, `received()` is empty. After `reconcile` with a list, the link is open. |
| `CMP-36: a listener gets each new link and its events` | `src/controller/lifecycle/control.test.ts` | The listeners are added before the first link. After two `connect`, `onLinkOpen` ran for each workspace. An event `ports` of one supervisor gives one call of `onStateEvent(..., "ports", ...)` with this workspace, and none for `terminals`. After the function of the listener ran, there are no more calls. |
| `CMP-36: a link that is down is not open` | same | The supervisor of an open link ends. `onLinkStatus` gives `down`, `openLink` finds nothing, and `linkOf` still finds the link. For a workspace without a link, both find nothing. |

**Acceptance**

```sh
bun test src/controller/lifecycle/host-events.test.ts src/controller/lifecycle/control.test.ts
bun run check
```

Expected: `5 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `isControlled` is the only place that decides about control.

**Out of scope.** The ownership record (M2-S9).

### M2-S8-T11 Add the demonstration of stop and adoption

- Size: small
- Depends on: M2-S8-T10, M2-S8-T06b, M2-S8-T02b
- Implements: none
- Read: docs/build/conventions.md section 8
- Files: create `scripts/dev/demo-m2-s8.ts`; change `scripts/dev/demo-controller.ts`
- Gives: none
- Uses:
  - `openDemoController` in `scripts/dev/demo-controller.ts`: `openDemoController(options: { home: string; agent: AgentCommands }): Promise<Controller & { lifecycle: LifecycleDeps }>` (M2-S7-T15b)
  - `createWorkspace` in `src/controller/lifecycle/create-workspace.ts`: `createWorkspace(deps: LifecycleDeps, input: CreateInput): Promise<Outcome<{ workspaceId: string }, string>>` (M2-S7-T02b)
  - `startWorkspace` in `src/controller/lifecycle/start.ts`: `startWorkspace(deps: LifecycleDeps, workspaceId: string, kind: StartKind): Promise<Outcome<{ state: "running" }, string>>` (M2-S7-T01)
  - `stopWorkspace` in `src/controller/lifecycle/stop.ts`: `stopWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "stopped" }, string>>` (M2-S8-T01)
  - `restartWorkspace` in `src/controller/lifecycle/restart.ts`: `restartWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<Outcome<{ state: "running" }, string>>` (M2-S8-T02)
  - `readWorkspaceViews` in `src/controller/lifecycle/workspace-view.ts`: `readWorkspaceViews(deps: LifecycleDeps, lists: ReadonlyMap<string, { containers: Known<ContainerData[]>; lastAnswerAt: number | null }>): WorkspaceView[]` (M2-S7-T14)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)
  - `connectLifecycle` in `src/controller/lifecycle/host-events.ts`: `connectLifecycle(deps: LifecycleDeps, continueRemoval?: ContinueRemoval): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }` (M2-S8-T05)
  - `buildContainerProgram` in `scripts/build.ts`: `buildContainerProgram(processor: "x64" | "arm64"): Promise<number>` (M2-S3-T02b)

**Goal.** One script shows the deliveries of the sprint with two controllers on one engine.

**Steps**
1. Create `demo-m2-s8.ts` with temporary `MANAMURL_HOME` and a local git project (setting `networkMode: "open"`; setup writes `/home/agent/test-agent.sh`, mode 0755). Make the target value itself as the M2-S6 demonstration does; import only its type. Build the container program first with `buildContainerProgram(process.arch)`, keep state history, and add identifiers to cleanup before a step fails.
2. Step 1 starts a workspace, writes a file in `/workspace`, stops it, and prints `stopped` and the three volume names of `workspaceNames`. Step 2 restarts it with `restartWorkspace`, prints the file's text and the last line of `/home/agent/test-agent.log`, `--continue`.
3. Step 3 restarts the running workspace without awaiting, waits by state change with a time limit for stored `creating`, calls `stopWorkspace`, waits for both, and prints the state history and `0` failed start records. Step 4 starts the main container of the stopped workspace with the engine, does one host check with `connectLifecycle` and its `settled()`, and prints that no container runs.
4. Add the words `<home> stop <workspaceId>` to `demo-controller.ts`; it calls `stopWorkspace` and prints `state <state>` on each change. In Step 5 stop the first controller, bring the workspace to `running` with `startWorkspace`, run these words, end the child with `SIGKILL` at `state stopping`, open a new controller, and print `stopped`.
5. Step 6 opens a second controller with an empty `MANAMURL_HOME` on the same engine. It waits by state change with a time limit for the adopted workspace, prints it, its state, the publication setting `ask`, and that this controller sent only reads; with `readWorkspaceViews` it checks the view and with `observe` on the target engine it checks each command is a read.
6. Print `STEP <n> OK: <text>` for each step and `M2-S8 DEMO PASSED` last; exit with 1 at the first failed step. Remove in each case all engine objects the demo made (containers, networks, volumes, images) and all temporary directories; leave `manamurl-out` and `manamurl-host` if they existed before.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| (none) | | The commands of Acceptance show the result. |

**Acceptance**

```sh
bun scripts/dev/demo-m2-s8.ts
bun run trace M2-S8
bun run check
```

Expected: six lines that start with `STEP 1 OK` to `STEP 6 OK` and the last line `M2-S8 DEMO PASSED`; `0 requirements without a test`; exit code 0.

**Done when**
- [ ] The script leaves no container, volume or network of its controllers.
- [ ] No step sleeps: each wait has an event and a time limit.

## Carried

| Requirement | What is left | Target sprint |
| --- | --- | --- |
| LFC-25 | A removal command ends a start and records no failed start. | M3-S12 |
| LFC-27 | A new controller continues an incomplete removal without a command. | M3-S16 |
| LFC-41 | After a real takeover of a workspace whose label data has an old supervisor instance, the agent process stays. | M2-S9 |
| LFC-50 | After a real takeover without an agent terminal, no agent starts before a command. | M2-S9 |
| LFC-51 | The removal of an adopted workspace after a takeover makes a snapshot. | M3-S16 |
| CMP-34 | The adoption of a second orchestrator is tested with a real orchestrator of the project. | M5-S12 |
| CMP-35 | The first `hello` after a real takeover gives the name. | M2-S9 |
| CMP-36 | With workspaces of two owners on one host, the controller connects only to its own. | M2-S9 |
| LFC-53 | The two clients show the state of the container of an adopted workspace after a host check. | M4-S13 |

## Not by test

None.

## Sprint check

```sh
bun run check
bun run test:e2e
bun run trace M2-S8
```

Expected: each command exits with 0; the end-to-end suite reports `0 fail`; the trace prints `0 requirements without a test`.

## Demonstration

```sh
bun scripts/dev/demo-m2-s8.ts
```

Expected: `STEP 1 OK` to `STEP 6 OK`. Step 2 shows the same file before and after the restart. Step 6 shows an adopted workspace. The last line is `M2-S8 DEMO PASSED`.

## Skills

Baseline for each task: `obra/superpowers/test-driven-development`, `obra/superpowers/verification-before-completion`.
Sprint list: `mattpocock/skills/tdd`, `obra/superpowers/systematic-debugging`

| Task | Skills | Why |
| --- | --- | --- |
| M2-S8-T01 | `mattpocock/skills/tdd` | Stops a workspace and verifies stopping behaviour on a real engine. |
| M2-S8-T01b | none | Adds an in-memory supervisor log through the existing link and supervisor. |
| M2-S8-T01c | `mattpocock/skills/tdd` | Closes the link before stopping and checks the stop on a real engine. |
| M2-S8-T02 | `mattpocock/skills/tdd` | Restarts a workspace through creating and verifies removal order on a real engine. |
| M2-S8-T02b | `mattpocock/skills/tdd` | Uses the current image for starts and restarts and checks it on a real engine. |
| M2-S8-T03 | none | Wraps engine calls so a start can abort and records the end start step. |
| M2-S8-T04 | none | Reconciles workspace records from host events through existing lifecycle benches. |
| M2-S8-T05 | none | Continues stopping and removal through the existing reconciliation actions. |
| M2-S8-T06 | `mattpocock/skills/tdd` | Observes containers without a link and verifies reconciliation on a real engine. |
| M2-S8-T06b | `mattpocock/skills/tdd` | Brings links back when a host comes online and checks it on a real engine. |
| M2-S8-T07 | none | Reads and writes discovery labels through the existing benchmark objects. |
| M2-S8-T08 | none | Adopts workspace containers from their labels through existing reconcile actions. |
| M2-S8-T09 | none | Handles first contact after takeover through existing transition and bench seams. |
| M2-S8-T10 | none | Limits links to controlled workspaces through existing control and link seams. |
| M2-S8-T11 | `obra/superpowers/systematic-debugging` | Runs the stop and reconcile demonstration and traces failures until it passes. |
