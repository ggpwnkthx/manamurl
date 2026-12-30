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

## M2-S8-T01c: the Done when grep still finds links.close in start-steps.ts and workspace-links.test.ts

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01c line Files and Done when
- Quote: "- [ ] `grep -rn 'links.close' src/controller/lifecycle` shows only `close-link.ts` and `marks.ts` or fewer."
- Problem: The card changes only `stop.ts` and `failed-start.ts`; `src/controller/lifecycle/start-steps.ts` line 181 still calls `context.deps.links.close(context.workspaceId)` and `src/controller/lifecycle/workspace-links.test.ts` line 181 calls `links.close(workspaceId)` as the test of `WorkspaceLinks`. Neither file is in Files, so the Done when condition cannot be true after this card as written.
- Options: (a) add `src/controller/lifecycle/start-steps.ts` to Files and call `closeLink` there too (the test of WorkspaceLinks keeps its direct call, so change the grep to exclude `workspace-links.test.ts` or say except tests) (b) leave `start-steps.ts` as it is and change the Done when to allow `start-steps.ts` and `workspace-links.test.ts` (c) another owner decision
- Proposal: (b), because the call in `start-steps.ts` happens before replacing containers during a start, not before a stop of a running workspace, and the unit test of `WorkspaceLinks` must call `links.close` directly.
- Evidence: `src/controller/lifecycle/start-steps.ts:181: context.deps.links.close(context.workspaceId);` and `src/controller/lifecycle/workspace-links.test.ts:181: links.close(workspaceId);`.

## M2-S8-T02b: PRJ-14 reads HostConfig.Memory from a real engine report

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T02b test `PRJ-14: a restart keeps the values of the workspace`
- Quote: "After `restartWorkspace`, `HostConfig.Memory` is 1073741824."
- Problem: The test runs on a real engine (Podman or Docker) and relies on the container inspect report having `HostConfig.Memory` in bytes. No file below `src/` reads `HostConfig.Memory` or tells that both test engines fill it, and fact 13 says to ask when a card relies on such a field.
- Options: (a) keep `HostConfig.Memory` and note that Podman and Docker report it for `container inspect` (b) read the limit from the cgroup file of the container instead (c) another check of the limit
- Proposal: (a), because both engines report `HostConfig.Memory` as the integer byte limit set by `--memory <MiB>m`, and the engine create arguments in `src/controller/containers/container-spec.ts` use `--memory 1024m`.
- Evidence: `src/controller/containers/container-spec.ts` line 112 passes `--memory <memoryMiB>m`; no source file reads `HostConfig.Memory`; `src/testing/engine-reports.ts` has a `HostConfig` object without `Memory`.

## M2-S8-T03: the old setup and agent steps keep waiting and using the link after an abort

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T03 line Files and steps 1 to 4
- Quote: "After the abort, each new `read`, `change`, `run`, `inspect` or `readHostFile` gives `unknown(\"interrupted\", reason)` and is not sent." / "waits for `settled()`, leave the lock"
- Problem: Fact 46 says a stop during a start must say how the old running step is ended before the first engine command of the stop. `abortableEngine` wraps only `HostEngine`, and `settled()` tracks only its commands. `runSetupCommand` in `setup-command.ts` loops `requestRead(link, "term.state")` and waits 1 second up to 15 minutes without reading `context.signal`, and `runAgentStep` in `agent-start.ts` loops `term.state` up to 10 seconds and opens/closes terminals without reading `context.signal`. `runStepWithSignal` resolves on abort but does not wait for the step promise, so after the abort those steps continue sending link requests and can store `setup` marks after the stop or removal. `Files` names neither `setup-command.ts` nor `agent-start.ts`.
- Options: (a) add `src/controller/lifecycle/setup-command.ts` and `src/controller/lifecycle/agent-start.ts` to Files so each wait and each link request reads `context.signal` and ends the step when it is aborted (b) make the abort wait for the step promise to end (but setup can wait 15 minutes) (c) another owner decision
- Proposal: (a), because both steps already receive `StartContext` with `signal`, and this is the first example in fact 46; it lets `runSteps` keep its bounded `settled()` wait.
- Evidence: `src/controller/lifecycle/setup-command.ts` lines 155-204 loop without `context.signal`; `src/controller/lifecycle/agent-start.ts` `waitForAgentEnd` loops without `context.signal`; `runStepWithSignal` in `src/controller/lifecycle/start.ts` resolves on abort without awaiting the step; `abortableEngine` only wraps `HostEngine`.

## M2-S8-T04: step 4 clears mainEnd on T4 and T9, but transitions.ts is not in Files

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T04 line Files and step 4
- Quote: "Let T4 and T9 remove `mainEnd` from `lifecycle`. Thus a `stopped` workspace has `mainEnd` only if its container ended by itself."
- Problem: `changeState` in `src/controller/lifecycle/transitions.ts` merges `more.lifecycle` into the old lifecycle and does not remove `mainEnd` for T4 or T9. T04's Files line names neither `transitions.ts` nor a caller that can pass `mainEnd: undefined` because `Partial<LifecycleData>` treats `undefined` as absent in the merge. No other card before T04 changes this.
- Options: (a) add `src/controller/lifecycle/transitions.ts` to T04 Files so T4 and T9 delete `mainEnd` from the stored lifecycle (b) do it in a later card and remove step 4 from T04 (c) another owner decision
- Proposal: (a), because T8 stores `mainEnd` in T04 and step 4 says when it goes away, and no existing function clears an optional lifecycle field.
- Evidence: `src/controller/lifecycle/transitions.ts` lines 116-121 merge `{ ...lifecycleOf(existingLifecycle), ...more.lifecycle }`; `mainEnd` is optional in `LifecycleData`; `transitions.ts` is absent from T04 Files.

## M2-S8-T04: SeenWorkspace.end has no values for an absent or stopped main container from the list

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T04 step 1, step 2 and Gives SeenWorkspace
- Quote: "`type SeenWorkspace = { main: \"running\" | \"stopped\" | \"absent\"; end: MainEnd; othersRun: boolean; hello: HelloAnswer | null }`" / "an absent one has `exitCode: null`."
- Problem: `MainEnd` requires `exitCode`, `outOfMemory` and `endedAt`, and `SeenWorkspace.end` is always a `MainEnd`. The card gives only `exitCode: null` for an absent main container, and step 2 makes `SeenWorkspace` from the `ContainerData` list, whose `ContainerData` has no `end` field (only `raw`, `state`, `running`). It does not say how to obtain `outOfMemory` and `endedAt` for an absent main, or how to read a stopped main's `end` from `raw.State`, or what to do when those fields are absent or malformed. `readMain` has this parsing for a single inspect (Q-130), but step 2 works from the list.
- Options: (a) absent has `{ exitCode: null, outOfMemory: false, endedAt: 0 }`, and a stopped main reads `raw.State.ExitCode`, `raw.State.OOMKilled` and `raw.State.FinishedAt` with the same rules as `readMain` (Q-130); a malformed `raw.State` gives the same end as absent or makes the workspace not compared (b) call `readMain` for each workspace in step 2 instead of reading `raw` (c) another mapping
- Proposal: (a), because it keeps step 2 free of extra engine commands and matches the `MainEnd` values `readMain` gives for a missing container.
- Evidence: `src/shared/records/lifecycle-data.ts` `MainEnd` has three required fields; `ContainerData` in `src/controller/engine-results/container-list.ts` has `raw`, `state` and `running` but no `end`; `readMain` in `src/controller/lifecycle/read-before-start.ts` returns `{ state: "absent" }` without an `end` and parses `State.ExitCode`, `OOMKilled`, `FinishedAt` (Q-130).

## M2-S8-T04: connectLifecycle does not say what stop() does or how onEnd reconciles one workspace from readMain

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T04 steps 5 and 6 and Gives connectLifecycle
- Quote: "`connectLifecycle(deps: LifecycleDeps): { reconcile: ReconcileHost; settled(): Promise<void>; stop(): void }`" / "With `links.onEnd`, read the main container with `readMain` at once and reconcile this one workspace, without a wait for the next host check (LFC-29)."
- Problem: The card gives `stop()` in the returned type but no behavior for it. It also says `onEnd` reads the main container with `readMain` and reconciles one workspace, while `reconcileHost` takes a `ContainerData[]` list, and `readMain` gives only `{ state, end? }`. It does not say how the single workspace is passed to `planReconciliation`/`reconcileHost`, what happens when `hostOf` or `readMain` gives failure or unknown, or whether link end actions are included in `settled()` and stopped by `stop()`.
- Options: (a) `stop()` removes the `links.onEnd` listener and marks the object stopped; `settled()` waits for the promises started by `reconcile` and by `onEnd`; the `onEnd` action gets the engine with `deps.hostOf(record.hostId)` and on success uses `readMain` result to build a `SeenWorkspace` for that workspace and runs the same locked action as `reconcileHost`; a failure or unknown of `hostOf` or `readMain` does nothing (b) another exact behavior
- Proposal: (a), because it uses LFC-29's read of the main container and keeps `reconcileHost`'s one action path, and a stopped event source must not start new work.
- Evidence: `WorkspaceLinks.onEnd` exists in `src/controller/lifecycle/workspace-links.ts`; `reconcileHost` signature in the card takes `containers: readonly ContainerData[]`; `readMain` returns `Outcome<{ state: "running" | "stopped" | "absent"; end?: MainEnd }>`; the card says nothing for `stop()`.

## M2-S8-T05: stop_archived has no action for other states and no priority against continue_stopping

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T05 steps 1, 2 and 4
- Quote: "The state `stopping` gives `continue_stopping`, with and without a container that runs." / "The archived mark with a container that runs gives `stop_archived`; this rule comes before all rules for a container that runs (LFC-33). For state `running`, do T7 ... For state `stopped`, call `stopContainers` without a transition."
- Problem: A record can be `stopping` with the archived mark and a container that runs, or `error`/`creating`/`removing` with the archived mark and a running container. Step 1 says `stopping` always gives `continue_stopping` with or without a container, step 4 says `stop_archived` applies to a running container in `running`/`stopped` and comes before all rules for a container that runs. The card does not say which rule wins for `stopping` + archived + container runs, nor what action `stop_archived` does in `error`, `creating` or `removing`.
- Options: (a) `stop_archived` applies only in states `running` and `stopped` (the two states whose action is given) and comes before the LFC-47 to LFC-49 rules of T06; a `stopping` record always gives `continue_stopping`, an `error` record gives `stop_after_error`, and `creating`/`removing` keep their own rules (b) `stop_archived` applies in `error` too with T13, `stopContainers`, T10/T9 (c) another priority and action table
- Proposal: (a), because LFC-33 says only that it has priority over LFC-47 to LFC-49, and the card gives actions only for `running` and `stopped`.
- Evidence: LFC-33 text in `docs/specs/workspaces/lifecycle.md` says "LFC-33 has priority over LFC-47 to LFC-49"; T05 steps 1 and 4 as quoted; table 3 T7 is from `running` only and T9 from `stopping` to `stopped`.

## M2-S8-T06b: onHostOnline has no exact warn log fields or lock sequence name

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T06b step 3
- Quote: "For each record of `store.list(gateReplacement)` whose workspace is on this host, call `resumeReplacement` in the lock of the workspace, all at the same time. Log a throw and a result other than `success` with the level `warn`."
- Problem: `LogInput` requires `event` and `message`, and diagnostics table 1 requires `code` and `cause` at level `warn`; the card gives none of these exact texts. The lock has a sequence name in every other card (`start`, `stop`, `archive`, `reconcile`, `route`), but this step says only "in the lock". It also does not say whether a workspace record that is absent or has another `hostId` is skipped, nor what happens when `hostOf` gives failure or unknown.
- Options: (a) lock sequence `"host_online"`; skip a record whose workspace record is absent or has another hostId; if `hostOf` gives failure or unknown, return and send no engine command; on throw log `{ level: "warn", event: "host.gate_replacement_failed", message: "The gate replacement of a workspace could not continue.", workspace: <workspaceId>, code: "gate-replacement-failed", cause: <error text> }`, and on a non-success result log the same with `cause: <result.message>` (b) another exact set
- Proposal: (a), because each entry then has all required fields, carries the workspace and cause, and a host that does not answer sends nothing.
- Evidence: `src/shared/log/log-entry.ts` requires `event` and `message`; diagnostics table 1 requires `code` and `cause` at warn; `WorkspaceLocks.run` takes a `sequence: string`; `src/controller/hosts/offline-notice.ts` uses the same `host.` event style.

## M2-S8-T06b: the gate replacement problem has no exact what and request fields

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T06b step 4
- Quote: "a `notify` that raises the problem `gate-replacement:<workspaceId>` with `makeError`, the code `internal-error`, the cause of the notice and the next step `Start the workspace again.`"
- Problem: `makeError` requires `outcome`, `what` and `request` besides the fields the card names. The card gives no exact `what` sentence, no `request` source, and does not say whether the notice cause is always known (it is a string in `GateNotice`) or what `outcome` is.
- Options: (a) `outcome: "failure"`, `what: \`The gate replacement of workspace ${notice.workspaceId} could not finish.\``, `cause: { known: true, text: notice.cause }`, `next: "Start the workspace again."`, `request: newRequestId(deps.ids)` (b) another exact set
- Proposal: (a), because `internal-error` with a sentence naming the workspace fits the other error bodies and `newRequestId(deps.ids)` is how other controller problems get a request identifier.
- Evidence: `ErrorBody` in `src/shared/errors/error-message.ts` requires `code`, `outcome`, `what`, `cause`, `next`, `request`; `GateNotice` in `src/controller/network-access/gate-replacement.ts` has `workspaceId`, `cause`, `rulesInEffect`; `LifecycleDeps` has `ids`.

## M2-S8-T07: readLabelData has no exact failure messages, check message format or optional field rule

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T07 steps 4 and 5
- Quote: "gives `failure(\"not_readable\", <cause>)`" / "A bad optional field is dropped too." / "The message has the name of the check and at most 80 characters of the value, without control characters."
- Problem: Fact 9 asks for exact message text, but the card gives a placeholder `<cause>` for each not-readable case and no exact format for the messages of the nine faults. It also does not say what "a bad optional field" means for `role`, `supervisorInstance` and `values`: whether each top-level optional field is dropped, whether one bad member of `values` drops all of `values` or only that member, or whether `supervisorInstance` has a maximum length or form.
- Options: (a) `not_readable` messages are `The label manamurl.config is absent.`, `The label manamurl.config is longer than 65536 characters.`, `The label manamurl.config is not valid JSON.` and `The label manamurl.config has no <field>.`; each fault message is `<LabelFault>: <cleaned value cut at 80 characters>`; each top-level optional field is parsed with its schema and omitted when wrong, and `values` is omitted when its object is wrong (a bad member omits `values`) (b) another exact set and optional-field rule
- Proposal: (a), because every message names the label or the check and contains the value without control characters, and dropping a whole bad optional field keeps `DiscoveryData` type-safe.
- Evidence: `LabelFault` in the card has nine values; `ProjectLabelValues` has seven fields; components section 4 lists only the eight required data checks and no message text; `readLabelData` takes `labels: Readonly<Record<string, string>>` and `harnesses`.

## M2-S8-T07: discoveryDataOf has no value for a missing mainBranch and no rule for an invalid stored setting

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T07 step 2
- Quote: "A setting without a stored value has its `defaultValue` of `PROJECT_SETTINGS`; `publication` is the value of the project setting `publish` (default `ask`)."
- Problem: `ProjectLabelValues.mainBranch` is required `string`, but the `PROJECT_SETTINGS` entry for `mainBranch` has `defaultValue: undefined`; a project record with no `mainBranch` has no string to put into the label. The card also does not say whether a stored setting of the wrong type is copied into the label or replaced by the default, nor what `keys` `ProjectLabelValues` takes from a project whose stored `publish`, `networkMode`, `allow`, `ports`, `pids` or `nested` has an invalid value.
- Options: (a) use the stored value only when it has the type of its `ProjectLabelValues` field (for `publication`, the setting key is `publish`), else use the setting's `defaultValue`; for `mainBranch` with no stored string use `""` so `readLabelData` later refuses the branch; for other fields use `PROJECT_SETTINGS` defaults (`publication` `ask`, `networkMode` `public`, `allow` `[]`, `ports` `[]`, `pids` `4096`, `nested` `false`) (b) throw a `Bug` when a required default or stored value has the wrong type (c) another exact mapping
- Proposal: (a), because `discoveryDataOf` always returns `DiscoveryData` and a label with a bad value is refused by the discovery checks instead of crashing the start.
- Evidence: `src/shared/project-settings.ts` `mainBranch` has `defaultValue: undefined`; `publish` default `"ask"`, `networkMode` `"public"`, `allow` `[]`, `ports` `[]`, `pids` `4096`, `nested` `false`; card Gives says `discoveryDataOf` returns `DiscoveryData` (not an Outcome).

## M2-S8-T08: the adoption warning log entry has no fields and no place for the once-per-container marker

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T08 steps 2 and 7
- Quote: "A fault makes no record. Log it with the level `warn` one time for each container identifier." / "If the role is `orchestrator` and the project has a workspace with this role, use `independent` and log it (CMP-34)."
- Problem: `LogInput` requires `event` and `message`, and diagnostics table 1 requires `code` and `cause` at level `warn`; the card gives none of these exact fields for either warning. It also does not say where the once-per-container memory lives, because `adoptWorkspaces` is a plain function and the test `CMP-32` calls `reconcile` three times and expects one line; a module-level set would live for the whole test process and a set in one call would log three times.
- Options: (a) add an in-memory set keyed by container identifier inside the `connectLifecycle` instance and pass it to `adoptWorkspaces` (or keep the set in `adoption.ts` and clear it on `stop()`), with fault entry `{ level: "warn", event: "workspace.adoption_refused", message: "The labels of a workspace container are not usable.", code: "adoption-refused", cause: <fault>: <clean value> }`, and orchestrator entry `{ level: "info", event: "workspace.adoption_role", message: "The workspace adopts the role independent.", workspace: <workspaceId> }` (b) another exact fields and place
- Proposal: (a), because the once-per-container state belongs to one controller lifecycle, and the exact fields satisfy `LogInput` and the diagnostic table.
- Evidence: `LogInput` in `src/shared/log/log-entry.ts`; diagnostics table 1; `connectLifecycle` in `src/controller/lifecycle/host-events.ts` is the lifetime of one controller's reconciliation; T08 test `CMP-32` expects one line after three `reconcile` calls.

## M2-S8-T08: limitedProject has no exact mainBranch and pids values

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T08 step 3
- Quote: "`settings` has `mainBranch`, `host`, `publish` (`ask`, or `deny` for `deny`), `ports` `[]`, `nested` `false` and `pids` (at most 4096). Each value has a line in one table with `// LFC-36`."
- Problem: The card does not say where `mainBranch` comes from (label `values.mainBranch`, the workspace `branch`, or the `PROJECT_SETTINGS` default, which is `undefined`), nor how `pids` becomes "at most 4096" when the label gives a value below 256 or above 4096. `data.values` is optional, so both cases occur when a label has no `values`.
- Options: (a) `mainBranch` is `data.values?.mainBranch ?? data.branch`; `pids` is `Math.min(4096, Math.max(256, data.values?.pids ?? 4096))`; `host` is `hostId`; `publish` is `data.values?.publication === "deny" ? "deny" : "ask"`; `ports` `[]`; `nested` `false` (b) another exact mapping
- Proposal: (a), because the workspace branch is a valid branch when the label has no project value, and clamping `pids` keeps a permitted project value at or below the default 4096.
- Evidence: `ProjectLabelValues` has optional `values` with `mainBranch`, `pids`; `PROJECT_SETTINGS` `mainBranch` default is `undefined`, `pids` default 4096 and permitted minimum 256; LFC-36 requires no value that permits more than the default.

## M2-S8-T08: the adopted record has no startSettings, role default or source for the helper image name

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T08 steps 5 and 6
- Quote: "Make the workspace record: ..." / "`startSettings.nested` is `true` if the host shows its engine container. The two names of `lifecycle.images` are `Config.Image` of `raw` of the container."
- Problem: `WorkspaceRecord` requires `role` and `startSettings`; the card does not say what `role` is when the label has no `role`, nor what `startSettings` contains for an adopted workspace. `lifecycle.images` has two names, `workspace` and `helper`, but a workspace group can have a main container (workspace image) and a gate container (helper image), or no gate in an open network, or an engine container; the card says only "the container" and does not say which container gives each name or what `helper` is without a gate.
- Options: (a) `role` is `data.role ?? "independent"`; `startSettings` is `valuesForWorkspace`-like values from the limited project and defaults in `data.values` (host `hostId`, harness `data.harness`, network mode limited to `public`/`allowlist`, allow list only for `allowlist`, nested from the engine container, pids at most 4096); `workspace` is the main container's `Config.Image`, `helper` is the gate container's `Config.Image` when a gate container exists, else the main container's `Config.Image` (b) another exact record shape and image source
- Proposal: (a), because the record must satisfy `workspaceSchema`, an adopted workspace cannot take permissions above defaults, and the gate container is the container that runs the helper image.
- Evidence: `workspaceSchema` requires `role` and `startSettings`; `LifecycleData.images` has `{ workspace: string; helper: string }`; `src/controller/containers/workspace-objects.ts` uses `images.workspace` for the main container and `images.helper` for the gate.

## M2-S8-T09: stop.ts and marks.ts must refuse an adopted workspace, but Files does not name them

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T09 line Files and step 3
- Quote: "- Files: create `src/controller/lifecycle/after-takeover.ts`; create `src/controller/lifecycle/after-takeover.test.ts`; change `src/controller/lifecycle/transitions.ts`; change `src/controller/lifecycle/transitions.test.ts`; change `src/controller/lifecycle/reconcile.ts`; change `src/controller/lifecycle/start.ts`" / "A start, a stop, a restart and an archive of an adopted workspace give this failure before each engine command that changes an object. Read `adopted` in the lock before the first command; the archive reads it before it sets the mark."
- Problem: `stopWorkspace` from `stopped` returns `success({ state: "stopped" })` without calling `changeState`, so an adopted stopped workspace would not give `failure("adopted", ...)` without a change in `stop.ts`. `archiveWorkspace` sets the archived mark with `updateWorkspace` before its T7 call, so it sets the mark before `changeState` can refuse an adopted workspace; `marks.ts` is not in Files. `restartWorkspace` from stopped/error calls `startWorkspace` (changed in T09) and from running calls T6 before any changing command, so it can be covered through T06/T11/T17 checks.
- Options: (a) add `src/controller/lifecycle/stop.ts` and `src/controller/lifecycle/marks.ts` to Files, so stop checks `adopted` in the lock at the start and archive checks `adopted` in the lock before `updateWorkspace` and gives the same `failure("adopted", ...)` (b) another card changes them (c) another owner decision
- Proposal: (a), because step 3 names both behaviors and both files hold the first write or early return that bypasses `changeState`.
- Evidence: `src/controller/lifecycle/stop.ts` T01 step 3 returns `success` from `stopped` without `changeState`; `src/controller/lifecycle/marks.ts` calls `updateWorkspace` with `archived: true` before T7; neither path is in T09 Files.

## M2-S8-T09: firstContact leaves its store result kinds, messages and name check open

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T09 steps 4, 5 and 6
- Quote: "export `firstContact`. The takeover of M2-S9 calls it in the lock, after it changed the owner. It sets `adopted: false`. With the terminal `agent` in the state `running`, it stores the instance of `hello` and the mark `started`." / "If `name` obeys the form of `readLabelData` and no other workspace has it, store it (CMP-35). Else keep the name."
- Problem: `firstContact` returns `Outcome<{ agent: "running" | "none" }, string>`, but the card gives no result and no exact failure message for an absent workspace, a failed or unknown store write, a failed or unknown `setAgentStartMark`, or a name update that fails, and it does not say whether the write of `adopted: false` and the mark/instance/name happen in one store transaction. It also does not say which workspace-name check from `readLabelData` to call (that check is not exported in T07's Gives).
- Options: (a) absent gives `failure("absent", "There is no workspace <id>.")`; do the record update in one `updateWorkspace` transaction (`lifecycle.adopted: false`, stored `supervisorInstance: hello.instance` and `agentStartMark: "started"` only when an agent terminal runs, and a valid unused `name`); a store `failure` gives `failure("not_saved", <message>)`, an `unknown` gives `unknown(result.cause, result.message, result.externalText)`; validate the name with the same workspace-name check as `readLabelData` (export or share a helper in `after-takeover.ts` / `label-data.ts`) and return `{ agent: "running" }` or `{ agent: "none" }` on success (b) another exact set
- Proposal: (a), because one transaction prevents a half-updated adopted record and uses the existing `updateWorkspace` result kinds; sharing the name check keeps CMP-35 and CMP-32 identical.
- Evidence: `updateWorkspace` returns `Outcome<true, "absent" | "not_saved">`; `setAgentStartMark` returns `Outcome<true, string>`; T07 `LabelFault` includes `workspace_name` but Gives does not export the check function.

## M2-S8-T09: the new kind main_runs is missing from the Gives of ReconcileAction and its result handling is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T09 Gives and step 2
- Quote: "In `planReconciliation`, ... the new kind `main_runs` for T17 from `stopped`." / "In `reconcileHost`, `main_runs` does T17, and no adopted workspace gets a link."
- Problem: `ReconcileAction` is given by M2-S8-T06 as a closed union without `main_runs`, and T09's Gives line has no `ReconcileAction` entry (Gives is not allowed to change in preparation). The card also does not say what `reconcileHost` does when T17 for `main_runs` gives `failure` or `unknown`, and step 2 says `main_ended` for T8 while step 3/Done when says T09 only follows its container; it does not say whether the adopted rule comes before `stop_archived` and `snapshotRun` of T05/T06.
- Options: (a) add `main_runs` to `ReconcileAction` in `reconcile.ts` (and to a Gives entry of T09) and make the adopted rule come before all other rules including `stop_archived` and `snapshotRun`; reconcileHost ignores a failure or unknown result of T17 because it returns void (b) another owner decision
- Proposal: (a), because LFC-53 and `STO-41` restrict an adopted workspace to T8/T17/T18, and a void `reconcileHost` lets the next host check try again.
- Evidence: T06 Gives `ReconcileAction = { kind: "none" | "continue_stopping" | "stop_after_error" | "stop_archived" | "continue_removal" | "connect" | "continue_agent" | "stop_again" | "new_instance" } | { kind: "main_ended"; end: MainEnd }`; T09 Gives has only `firstContact` and `changeState`; T05/T06 give `stop_archived` priority over container-running rules.

## M2-S8-T10: isControlled has no cause or message for its unknown result

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T10 step 1
- Quote: "In `control.ts`, export `isControlled`. For now it gives `success(!adopted)`, and `unknown` for an absent record."
- Problem: `Outcome<boolean>` requires a cause, a message and optionally an external text for an `unknown`; the card gives none. It also does not say whether an adopted check is `record.lifecycle?.adopted === true` for an old record without `lifecycle`.
- Options: (a) an absent record gives `unknown("bad_answer", "There is no workspace <id>.")` (or another cause) and an absent `lifecycle` counts as not adopted (`adopted !== true`), so `success(true)` (b) another cause and message
- Proposal: (a), because step 3 says a failure or unknown means no link, and an old record without `lifecycle` is not an adopted record (`LFC-51` sets `adopted: true` in lifecycle).
- Evidence: `unknown(cause, message)` in `src/shared/outcome.ts`; `WorkspaceRecord.lifecycle` is optional in `src/shared/records/projects.ts`; `LifecycleData.adopted` is required in `src/shared/records/lifecycle-data.ts`.

## M2-S8-T10: the reconcile sequence and settled() do not say whether reconcile waits for links and adopt

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T10 steps 3 and 4
- Quote: "The sequence of `reconcile` for one list is: `reconcileHost`, `adoptWorkspaces`, then `links.connect` for each workspace of `shouldConnect` without a link." / "Open at most 8 links at the same time for one host (addition to the specification). A link that does not open does not hold the others."
- Problem: T04 step 5 says `connectLifecycle.reconcile` returns without waiting for the actions because a host check must not wait for a start, and `settled()` resolves when all actions end. T10 gives a new sequence that includes `adoptWorkspaces` and `links.connect`, whose results are asynchronous and can take 60 seconds; it does not say whether `reconcile` awaits this sequence (which would make the host check wait) or starts a tracked background task, nor whether `settled()` waits for the connect attempts and for `adoptWorkspaces`. The T10 tests say "After `reconcile`, `received()` has one `hello`" without naming `settled()`. It also does not say how `mainRuns` in `shouldConnect` is obtained from the given container list (main container name and `running`).
- Options: (a) `reconcile` starts a tracked task that awaits `reconcileHost`, then `adoptWorkspaces`, then launches at most 8 `links.connect` attempts at once without waiting for their answers, and `reconcile` returns at once; `settled()` waits for that task and for all connect attempts; `mainRuns` is true when the container list has a container with the main container name of the workspace and `running: true` (b) `reconcile` awaits the sequence including connects (contrary to T04 step 5) (c) another ordering and wait rule
- Proposal: (a), because T04's host check must not wait for a start and the 60-second connect limit of one silent supervisor must not hold the other links or the host check.
- Evidence: T04 step 5 and its test assert `reconcile` returns without waiting; `WorkspaceLinks.connect` waits up to 60000 ms on a silent supervisor (`CONNECT_LIMIT_MS` in `src/controller/lifecycle/workspace-links.ts`); T10 tests quote `received()` after `reconcile`.

## M2-S8-T11: the demonstration needs a local git repository and the host has no git program

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T11 step 1
- Quote: "Create `demo-m2-s8.ts` with a temporary `MANAMURL_HOME` and a local git project"
- Problem: Fact 44 says the test machine has no git program on the host of the engine, and a card that needs a git program there must ask. The demonstration needs a local repository as the project source, as `demo-m2-s7.ts` did with `git` child processes on the host. `makeGitRepository` in `src/testing/git-repository.ts` also runs the host `git` program.
- Options: (a) the demonstration uses the host `git` program as `demo-m2-s7.ts` and `makeGitRepository` do, on the test machine where those already run (b) the demonstration makes the repository through a container or another suite helper that provides git, on a path the controller can read (c) another owner decision
- Proposal: (a), because the earlier M2-S7 demonstration and the bench already use the host git program on the test machine, so this card needs no new mechanism.
- Evidence: `scripts/dev/demo-m2-s7.ts` `makeRepository` runs `git` child processes; `src/testing/git-repository.ts` runs `git`; fact 44 says to ask.

## M2-S8-T11: Step 5 expects the stop to show state stopping long enough to kill the child

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T11 steps 4 and 5
- Quote: "run these words, end the child with `SIGKILL` at `state stopping`, open a new controller, and print `stopped`."
- Problem: Fact 26 says a card that depends on a real engine or process must say what was measured or ask. The card does not give a measurement that `demo-controller.ts` sees and prints `state stopping` before `stopWorkspace` reaches `stopped`, nor what happens if the stop of all containers finishes between two reads; the kill must come after `state stopping` is printed and before the stop ends. `demo-controller.ts` prints state changes with a `setImmediate` poll while a start runs; the card does not say the same loop works for a stop on the real engine.
- Options: (a) `demo-controller.ts` prints each stored state with a `setImmediate` poll during `stopWorkspace`; the parent reads its standard output and sends `SIGKILL` at the line `state stopping` with a time limit of 30000 ms; if the child exits before that line the step fails (b) measure on the test machine that a real stop always leaves enough time, and record the measurement in the card (c) another controlled way to end the process in state stopping
- Proposal: (a), because it uses the same event loop and time limit pattern as `demo-m2-s7.ts` and does not sleep; the measurement of the real stop belongs to the answer of the owner.
- Evidence: `scripts/dev/demo-controller.ts` currently polls with `setImmediate` for `startWorkspace`; `scripts/dev/demo-m2-s7.ts` waits for `state creating` the same way; no file gives a measured duration for `stopWorkspace`.

## M2-S8-T01c: closeLink adds a supervisor.log link request to stop sequences, but Files does not name the bench and child script

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-08.md M2-S8-T01c line Files and steps 1 and 4
- Quote: "- Files: create `src/controller/lifecycle/close-link.ts`; create `src/controller/lifecycle/close-link.test.ts`; change `src/controller/lifecycle/stop.ts`; change `src/controller/lifecycle/failed-start.ts`; change `tests/e2e/stop.test.ts`" / "a fetch that sends `supervisor.log` with `requestRead` and one try."
- Problem: Fact 50 says a card that adds a link request to a sequence adds a default answer for it to the default supervisor script of the lifecycle bench AND to `src/testing/fixtures/lifecycle/controller-child.ts`, and needs both files in its Files line else ask. `closeLink` adds `requestRead(link, "supervisor.log", ...)` to the stop and failed-start sequences, and later cards call it in reconciliation stop actions (T05, T06, T03 abort). The default script in `src/testing/lifecycle-bench.ts` and the default answers override in `controller-child.ts` have no `supervisor.log` answer, so a bench test with an open link and a fake clock waits 5 seconds of TestClock (or hangs without advancing it) before `stopContainers` runs. Neither file is in T01c's Files line.
- Options: (a) add `src/testing/lifecycle-bench.ts` and `src/testing/fixtures/lifecycle/controller-child.ts` to T01c Files and add `"supervisor.log": [{ ok: { text: "" } }]` to their default answers, keeping the other default answers (b) another answer and wait rule for a missing bench answer (c) another owner decision
- Proposal: (a), because it is exactly fact 50's rule, and one default answer lets T03, T05 and T06 bench tests use closeLink without a clock advance.
- Evidence: `src/testing/lifecycle-bench.ts` default script answers only `repo.init` and `term.open`; `src/testing/fixtures/lifecycle/controller-child.ts` `defaultAnswers` answers only `repo.init` and `term.open`; `closeLink` calls `requestRead(link, "supervisor.log", {}, 1)` with the 5 second `supervisor.log` catalog limit; T01c Files names neither file.
