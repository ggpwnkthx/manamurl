# M3-S12 preparation

Questions of the preparation. Checked against `docs/build/questions.md` and `docs/build/spec-gaps.md` before writing; none of the open matters below has an earlier answer. Q-218 records that M3-S13-T12 may later change the removal and stop files for `abortableEngine`; that does not decide these questions.

## M3-S12 question 1 The failure message texts of decideRemoval are not given

- Task: M3-S12-T02
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T02 step 2 and step 4; check warning `failure-text`
- Quote: "If the kind of `confirmation.by` is not `person`, `decideRemoval` gives `failure(\"person_only\", ...)`" and "An `incomplete` or `failed` snapshot without a confirmation gives `failure(\"loss_not_confirmed\", ...)`."
- Problem: The card leaves the messages of `person_only` and `loss_not_confirmed` as `...`, and the check reports both rows as `failure-text`. The specification SNP-21 and SNP-18/19 decide the reasons only, not the person-facing texts; `onlyPerson` in `src/controller/caller.ts` gives `Only a person can <action>.` but the action is not given here.
- Options: (a) fix the messages to `Only a person can confirm a loss.` and `The loss is not confirmed. Use --force to confirm the loss.` (b) choose other exact sentences.
- Proposal: (a), because the first follows the existing `onlyPerson` sentence form and the second names the option of the command that confirms the loss; the `effect_changed` message already comes from M3-S2-T09 step 4 as `The effect changed after the question.` and was written into step 4.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m3-agent/sprint-12.md --warnings` reports `failure-text` on T02 step 2 (`person_only`) and step 4 (`loss_not_confirmed`); `onlyPerson` text is in `src/controller/caller.ts` line 11.

## M3-S12 question 2 The id and name of a container, volume and network item of a removal effect are not given

- Task: M3-S12-T03
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T03 step 2; `EffectItem` in M3-S2-T09
- Quote: "`items` has one entry with the action `delete` for each container, volume and network name of `workspaceNames`, with the kinds `container`, `volume` and `network`."
- Problem: `EffectItem` requires `id` and `name`, besides `kind` and `action`, and this step gives none. T04 step 4 only says to put the size text into the `name` of the volume item, and T04 step 5 gives `id` and `name` explicitly for ignored-file items; the base values for the nine objects are open.
- Options: (a) for each container, volume and network item, both `id` and `name` are the name from `workspaceNames`, before T04 replaces a volume `name` with the role and size (b) use a different display name or an id with another prefix.
- Proposal: (a), because T04 step 4 changes only `name` and leaves the object identity in `id`, and `confirmEffect` prints `<action>: <kind> <name>`, for which the engine name is the useful name.
- Evidence: M3-S2-T09 gives `type EffectItem = { kind: string; id: string; name: string; action: "delete" | "replace" | "stop" }`; T04 step 4 and step 5 show how `id` and `name` are used.

## M3-S12 question 3 readRemovalEffect has no snapshot value for the mark none

- Task: M3-S12-T03
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T03 Gives `readRemovalEffect` and step 1
- Quote: "For the mark `none`, it makes no snapshot."
- Problem: The result type requires `snapshot: RemovalFacts[\"snapshot\"]`, one of `complete`, `incomplete`, `failed` or `no_repository`, while the step says no snapshot is made for the mark `none`. `decideRemoval` checks `agentStart: "none"` before it reads `snapshot`, so the field is ignored there, but it is still returned and can be read by callers and tests.
- Options: (a) return `snapshot: "complete"` with `saved: null`, `losses: []` and no `failure` (b) return another value such as `no_repository` or a new value.
- Proposal: (a), because the absence of work is not a failed or absent repository, and `complete` is the non-blocking value of the existing union; the decision for the mark `none` still comes from `agentStart` by SNP-48.
- Evidence: Gives `readRemovalEffect(...): Promise<Outcome<{ effect: RemovalEffect; id: string; snapshot: RemovalFacts["snapshot"]; saved: SavedWork | null }, ...>>`; M3-S12-T02 step 3 checks `agentStart` first.

## M3-S12 question 4 readVolumeSizes does not say how it finds the nested engine container or handles hostOf failure

- Task: M3-S12-T04
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T04 step 1 and step 2
- Quote: "`/home/agent` in the main container, and `/storage` in the engine container, if the workspace has one." and "If the container does not run, the command fails, the output is not a number, or there is no answer, `bytes` is `null`."
- Problem: The card does not say how "the workspace has one" is decided, and `readVolumeSizes` returns `Promise<VolumeSize[]>` with no failure result. It also does not say which entries are returned when `deps.hostOf` fails or has no answer, or when the workspace record is absent.
- Options: (a) read the workspace record with `workspaceKind`; include the `nested engine` entry only when `startSettings.nested` is `true`; on an absent record, or a `failure`/`unknown` of `hostOf`, return the entries with `bytes: null` (and no engine entry when `nested` is not `true`) (b) always return both entries and use `null` when the container cannot be read.
- Proposal: (a), because `startSettings.nested` is the stored fact that decides whether the nested engine exists, and step 2 already makes an unavailable read `bytes: null`, not a failure of the removal.
- Evidence: `src/controller/lifecycle/start.ts` and `src/controller/containers/workspace-objects.ts` use `startSettings.nested` / `nestedEngine`; the Gives return type has no failure.

## M3-S12 question 5 finalSnapshot has no rule for a failure or an unknown of hostOf

- Task: M3-S12-T05
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T05 step 2
- Quote: "Call `deps.links.close`, and `stopContainers` with the `engine` of `deps.hostOf`. Continue only after its `success`. An `unknown` goes back unchanged. A `failure` gives `failure(\"snapshot_failed\", <its message>)`."
- Problem: `deps.hostOf` itself returns an `Outcome<LifecycleHost, string>` that can be a `failure` or an `unknown`; the step gives no result for that case before `stopContainers` is called. The return type permits `failure("snapshot_failed", ...)` or an `unknown`.
- Options: (a) a `failure` of `hostOf` gives `failure("snapshot_failed", <its message>)` and its `unknown` goes back unchanged (b) both become `unknown("no_answer", ...)`.
- Proposal: (a), because it matches the rule in the same step for `stopContainers`: a refusal is `snapshot_failed`, and not known stays not known.
- Evidence: `LifecycleDeps.hostOf` in `src/controller/lifecycle/start.ts` returns `Outcome<LifecycleHost, string>`; Gives `finalSnapshot(...): Promise<Outcome<SavedWork | null, "snapshot_failed" | "effect_changed">>`.

## M3-S12 question 6 The format of `<paths>` in the effect_changed message of finalSnapshot is not given

- Task: M3-S12-T05
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T05 step 6
- Quote: "return `failure(\"effect_changed\", \"New items are not in the saved work: <paths>\")`."
- Problem: The placeholder `<paths>` in the person-facing message has no order or separator. No requirement or source file decides the text.
- Options: (a) sort the new omitted paths and join them with `, ` (b) put one path on each line after the colon.
- Proposal: (a), because the failure message is shown as one `Cause:` line by the CLI and the rest of the failure texts are one line.
- Evidence: T05 step 6; no earlier answer in `docs/build/questions.md` or `docs/build/spec-gaps.md`.

## M3-S12 question 7 T06 requires the state and mark read in the same transaction as T14, but changeState has no such hook

- Task: M3-S12-T06
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T06 step 2 and step 3; `src/controller/lifecycle/transitions.ts`
- Quote: "In the lock, read the state and the agent-start mark again, in the transaction that stores the next state."
- Problem: `changeState` opens its own `store.transact` and only checks state/transition and `StateChange` fields; it returns `Outcome<true, ...>` and cannot run a caller check of `agentStartMark` inside that transaction. T06 Files does not include `src/controller/lifecycle/transitions.ts`. Without a transaction hook the read and the T14 write are two transactions, contrary to step 2.
- Options: (a) add `src/controller/lifecycle/transitions.ts` to T06 Files and extend `changeState`/`StateChange` with a check/condition on the record for this transition, or a stored removal field (b) use the workspace lock as the only guard and read then call `changeState` in two transactions.
- Proposal: (a), because step 2 explicitly requires one transaction and LFC-2 permits a state change only through `changeState`; the cause is a card that asks for a transaction guarantee that the current transition function does not offer.
- Evidence: `src/controller/lifecycle/transitions.ts` lines 87-150: `changeState` has one `deps.store.transact` with no callback for a caller condition; T06 Files names only `remove-workspace.ts`, its test and the e2e file.

## M3-S12 question 8 T06 step 4 says the state is stopping after endStart, but a running workspace is not ended

- Task: M3-S12-T06
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T06 steps 1, 2 and 4; docs/specs/workspaces/lifecycle.md section 4.12 and LFC-43
- Quote: "With the mark `asked` or `started`: the state is `stopping` after `endStart`."
- Problem: Step 1 calls `endStart` only when the stored state is `creating`. A removal of an ordinary `running` workspace with mark `asked` or `started` leaves the state `running`; step 4 would then call `stopContainers` and `T9`, but table 3 permits T9 only from `stopping`. The normal section 4.6 sequence snapshots a running workspace before it gets `removing`, and T05's `finalSnapshot` stops the containers after T14.
- Options: (a) step 4 applies only when the state is `stopping` after `endStart` (a removal that ended a `creating` start); a removal of a `running` workspace keeps the T03/T05 path (b) a running removal first does T7 to `stopping`, stops the containers and does T9 before the snapshot run.
- Proposal: (a), because LFC-28 and LFC-43 speak of a removal during a start, and section 4.6 puts the snapshot before `removing`; the T05 path already stops the containers before the final snapshot.
- Evidence: `src/controller/lifecycle/start.ts` `endStart` only aborts when `locks.busy` is `start`; `src/controller/lifecycle/transitions.ts` T9 is from `stopping` only; T05 step 2 and 7.

## M3-S12 question 9 workspace.removal in the shared project record uses the controller type ActionCaller

- Task: M3-S12-T07
- Kind: texts disagree
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T07 Gives `workspace.removal`; `docs/build/conventions.md` section 3 import rules; `src/controller/caller.ts`
- Quote: "workspace record, new field removal?: { by: ActionCaller; reason?: string; kind: \"no_work\" | \"saved\" | \"confirmed\"; losses: OmittedItem[]; snapshotFailed: boolean; confirmedLoss?: string; operationId: string }"
- Problem: `src/shared/records/projects.ts` is below `src/shared/`, which may import nothing else in `src/`, while `ActionCaller` is in `src/controller/caller.ts`. The shared schema cannot refer to the controller type, and `RecordActor` in `src/shared/records/common.ts` has a different shape (`workspaceId?`, `name?`, `via?`).
- Options: (a) store `RecordActor` in `workspace.removal.by` in the shared record and convert to `ActionCaller` in the controller (b) move `ActionCaller` to `src/shared/` and re-export it from `src/controller/caller.ts`.
- Proposal: (a), because existing shared records and `RemovalRecord` already store `RecordActor`, and the import rules keep controller types out of shared records.
- Evidence: `docs/build/conventions.md` section 3: `src/shared/` can import nothing else in `src/`; `src/shared/records/common.ts` defines `RecordActor`; `src/controller/caller.ts` defines `ActionCaller` with only `person` and `agent` in the present source and M3-S11-T11 adds the other two kinds.

## M3-S12 question 10 T07 cannot write workspace.removal in the transaction of T14 with the present StateChange

- Task: M3-S12-T07
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T07 step 1 and Files; `src/controller/lifecycle/transitions.ts`
- Quote: "`removeWorkspace` writes it in the transaction of `T14`: the decision of the person survives a restart."
- Problem: `StateChange` has only `lifecycle`, `explanation`, `networkFault` and `supervisorInstance`; it has no field for a workspace `removal` decision, and `changeState` does not copy one into the record. T07 Files does not include `src/controller/lifecycle/transitions.ts`, so the executor cannot add that field there. A separate `updateWorkspace` before or after T14 would not be in the transaction of T14.
- Options: (a) add `src/controller/lifecycle/transitions.ts` to T07 Files and add an optional `removal` field to `StateChange` that `changeState` writes into the workspace record (b) write it with a separate `updateWorkspace` around T14 and accept a crash window.
- Proposal: (a), because step 1 requires it to survive a restart together with the transition to `removing`; the missing field and the missing file in Files are a card fault.
- Evidence: `src/controller/lifecycle/transitions.ts` lines 33-39 define `StateChange` without `removal`; lines 134-152 merge only those fields; T07 Files names projects.ts, remove-workspace.ts, continue-removal files, start-controller.ts and the e2e test.

## M3-S12 question 11 continueRemoval does not say how it finds an absent volume or what it returns after T15

- Task: M3-S12-T07
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T07 step 3 and step 4; Gives `continueRemoval`
- Quote: "If a code or home volume of the workspace is already absent, make no snapshot run. Use the stored `savedWork` if it is valid or the kind is `no_work`. Else do `T15` with the text `A volume is absent and the saved work is not valid.`" and "A `failure` of the deletion does `T15` to `error`, with the name of the object and the cause. An `unknown` keeps `removing`"
- Problem: The card does not say how absence is read (which engine call, which of `deps.hostOf` failure/unknown, `workspaceNames` names), and it does not give the result that `continueRemoval` returns after the T15 transition in step 3 or after the deletion failure of step 4. Its return type is `Outcome<true, WorkspaceRemovalRefusal>`; `unknown` is possible, but the failure reason and message are not fixed.
- Options: (a) read both volumes with `inspect` of the engine from `deps.hostOf` using `workspaceNames`; a failure or unknown of the read keeps the removal as `unknown`, or a `failure`/`unknown` of a volume read returns `unknown`; step 3 T15 returns `failure("snapshot_failed", "A volume is absent and the saved work is not valid.")`, step 4 T15 returns `failure("objects_stay", "<name>: <cause>")`, and an `unknown` of deletion returns the `unknown` unchanged while keeping `removing` (b) use other reasons or treat an unreadable volume as absent.
- Proposal: (a), because `WorkspaceRemovalRefusal` already has `snapshot_failed` and `objects_stay`, T07 step 4 keeps the deletion failure cause with the object name, and T01 treats a read that has no answer as unknown, not as absent.
- Evidence: Gives `continueRemoval(deps: SnapshotDeps, workspaceId: string): Promise<Outcome<true, WorkspaceRemovalRefusal>>`; T07 step 3/4; `workspaceNames` and `removeWorkspaceVolume` in `src/controller/data-model/object-names.ts` / `src/controller/containers/remove-object.ts`.

## M3-S12 question 12 forgetWorkspacesOfLostHost has no failure message texts or onlyPerson action

- Task: M3-S12-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T08 step 1 and Gives; `src/controller/caller.ts`
- Quote: "It calls `onlyPerson` first. An absent host gives `not_found`. A `deps.hostState(hostId)` that is not `offline` gives `not_offline`."
- Problem: The card does not give the `action` string passed to `onlyPerson`, nor the message for `not_found` or `not_offline`; `onlyPerson` builds its message from its action argument. These texts reach the client and the failed operation record.
- Options: (a) call `onlyPerson(by, "forget the workspaces of a lost host")` and use `failure("not_found", "There is no host <hostId>.")` and `failure("not_offline", "The host is not offline.")` (b) use other exact texts.
- Proposal: (a), because the `onlyPerson` sentence is then `Only a person can forget the workspaces of a lost host.`, the messages name the host and the HST-61 state, and the store's `not_saved` keeps its own message.
- Evidence: `src/controller/caller.ts` `onlyPerson` returns `failure("person_only", `Only a person can ${action}.`)`; `src/controller/data-model/remove-others.ts` uses `there is no host ${hostId}`; HST-61 in `docs/specs/agents/hosts.md`.

## M3-S12 question 13 forgetWorkspacesOfLostHost has an operationId parameter that no step uses

- Task: M3-S12-T08
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T08 Gives `forgetWorkspacesOfLostHost` and steps 1 to 6
- Quote: "`forgetWorkspacesOfLostHost(deps: LifecycleDeps, hostId: string, by: ActionCaller, operationId: string): Promise<Outcome<Removal[], \"not_offline\" | \"person_only\" | \"not_found\" | \"not_saved\">>`"
- Problem: The parameter `operationId` is in the signature, but no step reads it and `RemovalRecord` has no operation identifier field. The card does not include `runOperation` or `runControlled`, so it is unclear whether the function must record an operation or merely pass the parameter for the later `host.lost` handler of M3-S13.
- Options: (a) remove `operationId` from the Gives signature (and from M3-S13-T10's change of the signature), because the server's record class `host.lost` stores the operation itself (b) keep it and run the store change in `runOperation` with method `host.lost` and that identifier.
- Proposal: (a), because no step uses it and `host.lost` is a `Record` method in table 29 of the server interface, so the server's `runChange` records the operation; the unused parameter would otherwise need an invented use.
- Evidence: `docs/specs/interfaces/server-interface.md` table 29 row `host.lost` class Record; M3-S12-T08 steps 1-6 mention neither `operationId` nor `runOperation`; `RemovalRecord` Gives of M3-S11-T11 has no operationId.

## M3-S12 question 14 removeProject does not give the id, object and paramsHash of its runOperation call

- Task: M3-S12-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T09 step 1; `src/controller/store/run-operation.ts`
- Quote: "`removeProject` calls `onlyPerson` first and runs in `runOperation` with the method `project.remove`."
- Problem: `runOperation` requires `request: { id, method, object, paramsHash }`, but only the method is given. `id` is likely `operationId` and `object` is likely `projectId`, but `paramsHash` has no rule; the store uses it to detect an identifier reused with different parameters (API-17).
- Options: (a) use `id: operationId`, `object: projectId`, and `paramsHash` as the SHA-256 of the command as JSON with sorted keys (b) choose another hash input such as `projectId + effect`.
- Proposal: (a), because `operationId` is the parameter for this purpose, the project is the object of the operation, and earlier cards (M2-S9-T06, M2-S4-T09b) pass the SHA-256 of the command/input JSON as `paramsHash`.
- Evidence: `src/controller/store/run-operation.ts` lines 7-12 require all four fields; M2-S9-T06 step 2 says "the SHA-256 of the command as JSON text".

## M3-S12 question 15 The id and name of each project, task, schedule and secret effect item are not given

- Task: M3-S12-T09
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T09 step 3; `EffectItem` in M3-S2-T09
- Quote: "`readProjectEffect` gives one item for the project, each task, each schedule and each secret, with the kinds `project`, `task`, `schedule` and `secret` and the action `delete`."
- Problem: The step gives the kinds and action only. Every `EffectItem` also needs `id` and `name`; the client prints both through `confirmEffect`, and the tests `PRJ-41`/`PRJ-45` do not decide them.
- Options: (a) `id` is the record identifier (`projectId`, task `id`, schedule `id`, secret `name`) and `name` is the project name, task `name`, schedule `text`, and secret `name` (b) use only identifiers as `name` for all four kinds.
- Proposal: (a), because `ProjectRecord.name`, `TaskRecord.name`, `ScheduleRecord.text` and `SecretRecord.name` exist in the source records and make the effect readable to a person; a secret effect item can use the secret name without its value.
- Evidence: `src/shared/records/projects.ts` project name, `src/shared/records/tasks.ts` task name, `src/shared/records/texts.ts` schedule text, `src/shared/records/credentials.ts` secret name; M3-S2-T09b `showEffect` prints `<action>: <kind> <name>`.

## M3-S12 question 16 Storing and clearing project.removing has no failure rule

- Task: M3-S12-T09, M3-S12-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T09 step 4 and step 5, M3-S12-T10 step 2, step 5 and step 7; `ProjectRefusal`
- Quote: T09 step 4: "`removeProject` stores `removing: \"records\"` before it deletes anything." T10 step 5: "At the end, delete the field `removing`, keep the project" T10 step 7: "delete the field `removing` with the value `workspaces`"
- Problem: The card gives no result when the store refuses or has no answer while writing `removing` initially, while deleting the mark after a secret/login failure or after a workspace stays, or in `finishProjectRemovals` (which returns `Promise<void>`). In T09 step 5 the `not_saved` result is given only for the failure/unknown of secret deletion, not for the mark write/delete itself.
- Options: (a) any `failure` or `unknown` of storing or clearing the mark in `removeProject` gives `failure("not_saved", <its message>)` (and in T09 step 5 the mark delete is attempted after the failure/unknown of secrets/logins); in `finishProjectRemovals` a failed mark delete leaves the mark and does not throw (b) treat a mark write failure as `not_found` or another reason.
- Proposal: (a), because `ProjectRefusal` already has `not_saved`, `finishProjectRemovals` has no result channel, and leaving the mark on failure preserves the ability to finish later.
- Evidence: `src/controller/projects/project-records.ts` `update` returns `Outcome<StoredProject, string>` with `not_found` or the store refusal; `ProjectRefusal` Gives has `not_saved`; T09/T10 steps quoted above.

## M3-S12 question 17 T09c step 4 promises a message that names `manamurl rm <workspace> --force`, but no card composes it

- Task: M3-S12-T09c
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T09c step 4; M3-S12-T02 step 4; M3-S12-T10 step 5; M3-S12-T09b step 5
- Quote: "A workspace with a loss then stays, and the message tells the person to use `manamurl rm <workspace> --force` for it."
- Problem: `removeProject` gets a `loss_not_confirmed` result from `removeWorkspace`, and T10 step 5 renders a stay line as `<name>: <message of its result>`. `decideRemoval` has no workspace name or mirror path (its `RemovalFacts` has neither), and T09b keeps the message of `removeProject`. Therefore no existing step can produce a message containing the command with the real workspace name, and the exact sentence is not given.
- Options: (a) in T10 step 5, for a workspace result whose reason is `loss_not_confirmed`, use the line `<name>: Use "manamurl rm <name> --force" to confirm the loss.` (and keep the generic `loss_not_confirmed` message for other clients); (b) put a fixed full sentence with `<workspace>` in `decideRemoval` and accept that the name is absent.
- Proposal: (a), because only `removeProject` has the `<name>` and the workspace removal result, and the sentence names the actual command that a person can run; other callers still receive the generic refusal of question 1.
- Evidence: `RemovalFacts` T02 has no name/path; T10 step 5 text; T09b step 5 "Keep the message"; M3-S2-T11 CLI prints `Use --force to confirm this loss.` only for `rm`, not for `project rm`.

## M3-S12 question 18 T10 step 4 cannot get the per-workspace effect identifiers from step 1; failed-snapshot effect is also open

- Task: M3-S12-T10
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T10 step 1 and step 4; Gives `readProjectEffect`
- Quote: "Give each one the effect identifier that `readRemovalEffect` gave for it in step 1, and `loss` of the command." and "A failed snapshot is a loss with the path `<workspace name>/`, the type `other` and the failure text as its cause."
- Problem: `readProjectEffect` returns only `{ effect: RemovalEffect; id: string }`, the identifier of the whole project effect; it does not return the identifier of each workspace effect read in step 1. `removeProject` receives only that whole `id`, so step 4 has no path to the per-workspace ids. Separately, if a failed snapshot `readRemovalEffect` returns `effect.failure`, the step does not say whether that `failure` stays on the project effect as well as the synthetic loss or is replaced by the loss.
- Options: (a) use an internal helper in `remove-project.ts` that returns both the project `{ effect, id }` and `{ workspaceId, effect, id }[]`, export `readProjectEffect` with its Gives signature as a wrapper, and let `removeProject` use the helper; for a failed snapshot, replace its `effect.failure` text by the loss with type `other` so the project effect shows one loss entry per workspace (b) call `readRemovalEffect` again in step 4 for each workspace.
- Proposal: (a), because it avoids a second snapshot/saveWork read between the person's confirmation and the deletion, and the T10 requirement says the failure is a loss of the project effect; the exported Gives signature stays unchanged.
- Evidence: Gives `readProjectEffect(...): Promise<Outcome<{ effect: RemovalEffect; id: string }, ...>>`; T03 `readRemovalEffect` returns `{ effect, id, snapshot, saved }` per workspace; T10 step 1/4.

## M3-S12 question 19 cleanMirror failures and deleteRemoval after cleanMirror have no rule

- Task: M3-S12-T11
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T11 steps 1-4 and 6; Gives `cleanMirror` and Uses `deleteRemoval`; M3-S11-T12 Gives `deleteRemoval`
- Quote: "A project record that exists gives `project_exists`." / "A deletion that fails gives `not_deleted`." / "In `deleteRemoval`, after the deletion of the last saved work of a mirror whose project is absent, call `cleanMirror`."
- Problem: `cleanMirror` has failure reasons `project_exists` and `not_deleted`, but the card gives no message texts and no rule for what `removeProject` step 4 does if `cleanMirror` fails (especially the filesystem `not_deleted`). Step 6 calls `cleanMirror` inside `deleteRemoval`, whose Gives reasons are `person_only | not_found | loss_not_confirmed | not_saved | git_refused`, with no `not_deleted`; after `deleteRemovalRecord` has deleted the record the result of a cleanup failure is unclear. Also no rule is given if `git config manamurl.projectName` fails in step 4.
- Options: (a) give messages `The project <id> exists.` and `The mirror <path> could not be deleted.`; `deleteRemoval` maps `cleanMirror` `not_deleted` to `failure("not_saved", message)`; `removeProject` keeps the mirror path and `saved` (PRJ-49/58) and adds `{ name: path, cause: message }` to `stay`; a failed `git config` continues without the name so `listRemovedMirrors` falls back to the project identifier (b) ignore `cleanMirror` failures after the record deletion and treat `not_deleted` only as `kept: true`.
- Proposal: (a), because PRJ-58 keeps a mirror when its contents cannot be known/deleted, PRJ-49/59 show the path, and `deleteRemoval` has `not_saved` for a store/file failure; a failed name write must not stop a removal because the fallback name is already specified.
- Evidence: M3-S11-T12 Gives `deleteRemoval(...): Promise<Outcome<true, "person_only" | "not_found" | "loss_not_confirmed" | "not_saved" | "git_refused">>`; T11 Gives `cleanMirror(...): Promise<Outcome<{ kept: boolean; saved: string[] }, "project_exists" | "not_deleted">>`; T11 steps 4 and 6.

## M3-S12 question 20 runHostCleanups has no rule for a failed cleanup-record delete or the host prefix of a stay cause

- Task: M3-S12-T12
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T12 step 2, step 3 and step 4
- Quote: "`removed` and `absent` delete the record." and "Their cause starts with the host name."
- Problem: The card does not say what happens if deleting the cleanup record with `deps.store.transact` fails or has no answer (the volume is already absent or removed, but the record remains), nor the exact form of "cause starts with the host name" in the `stay` entries of `removeProject` (colon, space, host id or name).
- Options: (a) a failed/unknown cleanup-record delete keeps the record and adds the volume to `stay` with `cause: <store message>`; `runHostCleanups` returns plain result messages and `removeProject` step 4 prefixes each `stay` entry with `<host name>: ` when it collects it (b) delete the record with a best-effort call and ignore a refusal, and use `<host id>: ` as prefix.
- Proposal: (a), because `stay` exists to show what stayed and why, `runHostCleanups` has no failure result of its own, and the host's display name is the name shown to the person in `manamurl status`.
- Evidence: Gives `runHostCleanups(...): Promise<{ removed: string[]; stay: { name: string; cause: string }[] }>`; T12 step 2/3/4; no source function formats that stay cause yet.

## M3-S12 question 21 m3.sh cannot select the scripted harness without a definition writer

- Task: M3-S12-T13
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T13 step 4; `docs/build/conventions.md` section 7; M3-S3-T02b / M3-S3-T04
- Quote: "The script makes a temporary `MANAMURL_HOME` and a bare repository as the origin, and selects the scripted harness by the test configuration."
- Problem: The identifier `scripted` is not a built-in harness; conventions section 7 says only the test configuration adds it. For a separate `manamurl serve` process the definition must be written to the `harnessDefinitions` file by `writeScriptedDefinition` (as the earlier `demo-m3-s3.ts` and `e2e-target.ts` do), or the controller must be started with `builtInHarnesses` containing `buildScripted()`. The card names neither and Files contains only `m3.sh` and `demo-m3-s12.ts`.
- Options: (a) have `m3.sh` call `bun -e` (or a small command) that imports `writeScriptedDefinition` and writes the definition into the temporary `MANAMURL_HOME` before `serve`; add `writeScriptedDefinition` to Uses (b) add a TypeScript helper file to Files that writes the definition and is called by `m3.sh`.
- Proposal: (a), because it needs no new product code and matches the M3-S3-T04 demonstration; the shell script already invokes Bun helper programs such as `run-with-answer.ts`.
- Evidence: M3-S3-T02b gives `writeScriptedDefinition(directories): Promise<void>` and says it writes the definition "for a server that runs as its own process"; M3-S3-T04 step 2 says `demo-m3-s2.ts` calls it before `serve`; T13 Uses has no `writeScriptedDefinition` or `buildScripted`.

## M3-S12 question 22 m3.sh has no rule for the CLI program and Acceptance has no build

- Task: M3-S12-T13
- Kind: card cannot be done as written
- Where: docs/build/m3-agent/sprint-12.md M3-S12-T13 step 2, step 4 and Acceptance; `docs/build/conventions.md` section 8
- Quote: "It uses the `manamurl` command, `git` and the engine program." and Acceptance `sh scripts/demo/m3.sh podman@local; echo "exit $?"`
- Problem: Step 2 says the script uses the `manamurl` command, which in the earlier demonstrations is `dist/manamurl` built by `bun run build`, but T13 Acceptance (and the sprint check) never runs `bun run build`, and `dist/` is not in the repository. If `m3.sh` calls `dist/manamurl` on a clean tree it cannot start; if it calls `bun src/cli/main.ts` it is not the built product command and the card does not say so. Step 4 also mentions `bun src/testing/run-with-answer.ts y -- <command>` without saying which program `<command>` starts.
- Options: (a) make `m3.sh` run `bun src/cli/main.ts` as its `manamurl` command (and pass that argv through `run-with-answer.ts`), so the fixed Acceptance works without a build (b) use `dist/manamurl` and ask for `bun run build` in Acceptance/sprint check.
- Proposal: (a), because the preparation can change steps and Uses but not Acceptance, `runCli` in M3-S2-T01 also starts `bun src/cli/main.ts`, and the earlier M3 demos that need `dist/manamurl` explicitly list `bun run build` in their Acceptance (sprint-02/03/04/05).
- Evidence: T13 Acceptance has only `bun scripts/dev/demo-m3-s12.ts`, `sh scripts/demo/m3.sh podman@local; echo "exit $?"`, `bun run check`; conventions section 8 and M3-S2-T01 step 8 use `bun src/cli/main.ts`; sprint-02 Acceptance includes `bun run build` before its `dist/manamurl` demo.

## Order

### (a) Cards that need a name, file or behavior of another card not in `Depends on` or `Uses`

- M3-S12-T03 needs the method `workspace.remove` from M3-S2-T11 (`src/shared/api/workspaces.ts`) for its handler and effect registration; the card names `manamurl rm` but not the method.
- M3-S12-T03 also needs `manamurl removed` from M3-S11-T12c for its e2e test (`manamurl removed --json`), which is not in Uses.
- M3-S12-T04 needs the fields of `IgnoredFiles` (`paths`, `more`, `bytes`) from M3-S10-T09b and the `SnapshotReport`/`SavedWork` shape from M3-S11-T01/T02c for `report.ignored`; only `readRemovalEffect` is in Uses, not those types.
- M3-S12-T06 and M3-S12-T07 need a change to `src/controller/lifecycle/transitions.ts` (`changeState`/`StateChange`) for the same-transaction mark/removal writes; the file is in neither Files nor Uses (questions 7 and 10).
- M3-S12-T06's e2e test "Call the restart" needs the restart action (`restartWorkspace` of M2-S8-T02 or the CLI/API restart from M3-S2-T10), which is not in Uses.
- M3-S12-T07 needs `makeRemovalRecord`, `removalAnswer` and `removeWorkspaceRecords` from M3-S11-T11 and M0-S3-T09 for the post-T14 part moved into `continue-removal.ts`; they are not in Uses (step 2 says "the removal record" only).
- M3-S12-T07 needs `HostEngine`, `workspaceNames` and the volume-read behavior for step 3's absence check; they are not in Uses (question 11).
- M3-S12-T08's step 1 needs an action string and failure texts for `onlyPerson`/`not_found`/`not_offline`; question 12. Its `removeLostHostRecords` Uses entry still carries the old M0-S3-T09b signature while its own Gives has the new `options` signature.
- M3-S12-T09 needs `projectKind`, `workspaceKind`, `taskKind`, `scheduleKind`, `secretKind` and `removalKind` for its tests; these were added as `source` Uses entries. It also needs the `ProjectRecords` update behavior for the `removing` mark (question 16).
- M3-S12-T09b's `projectRemovalDeps` needs `Controller.credentials` and `openSecrets` (both in Uses) and `finishProjectRemovals` at the start of `start-controller.ts`; T09b Files changes `start-controller.ts` and T07 also changes it (see (c)).
- M3-S12-T09c step 1 needs `state` (M3-S1-T10) to select the project; it was added to Uses. Step 4 needs the message composition from question 17.
- M3-S12-T10 needs the after-T14 code of T07 and the effect helper details of question 18; its tests need task/schedule records from M3-S11/M3-S12-T09.
- M3-S12-T10b needs `serveTarget` (M3-S9-T01b), `manamurl ls` (M3-S2-T08b), `controllerFiles` (M0-S3-T12) and `runGit` (M1-S5-T01) to inspect the controller and mirror; they were added to Uses.
- M3-S12-T11 needs `makeSnapshotDeps` for its new test and the project/removal record kinds; they were added. Step 6 needs the `deleteRemoval` failure mapping of question 19.
- M3-S12-T11b needs `RecordingTarget` (M3-S1-T03) and `makeCliBench` (M3-S2-T04) for the recording-target test; they were added to Uses.
- M3-S12-T11c needs `projectRemovalDeps` (M3-S12-T09b) and the removal of a project with saved work; it was added to Uses.
- M3-S12-T12 needs `makeSnapshotDeps` for its unit test and `projectKind`, `hostKind`, `repositoryLabels`; they were added. It needs the cleanup-record delete rule of question 20.
- M3-S12-T13 needs the roadmap's commands (`manamurl serve`, `host add`, `project add`, `send`, `queue`, `checkpoint`, `restore`, `publish`, `approve`), the scripted harness writer `writeScriptedDefinition` (M3-S3-T02b) or `buildScripted`, and the program path/build rule; they are not in Uses (questions 21 and 22).

### (b) `Depends on` entries that the card's own names, files or behavior do not need

- M3-S12-T05 `Depends on: M3-S12-T04`: T05 uses no name or behavior of T04; T04 does not change `remove-workspace.ts` or any T05 file except the appended tests in `tests/e2e/removal.test.ts`. T05 can start after T03 (it uses `deleteWorkspaceObjects`, `SavedWork`, `stopContainers`, `runForSnapshot` and `removeWorkspace`).
- M3-S12-T07b `Depends on: M3-S12-T07`: T07b is a new e2e test file and uses only names from T01b/T03/T05/M3-S11 (`removeWorkspace`, `readRemovalEffect`, `makeSnapshotDeps`, `listRemovals`, `startScriptedWorkspace`, `serveTarget`, `runGit`); it needs no name, file or behavior of T07.
- M3-S12-T07c `Depends on: M3-S12-T07b`: T07b changes only a new test file; T07c changes `start.ts`, `open-lifecycle.ts`, `lifecycle-bench.ts` and a new test. It uses no name or behavior of T07b and could start after T07 (or earlier after its own Uses cards are present).
- M3-S12-T09 `Depends on: M3-S12-T08`: T09 uses no name, file or behavior of T08; its Files share only `src/shared/records/projects.ts` with T07, not T08. T09 could start after T07 (and after T04 for `stableEffect`).
- M3-S12-T10 `Depends on: M3-S12-T09c`: T10 uses no name, file or behavior of T09c (the CLI command); it changes `remove-project.ts`, `remove-project.test.ts`, `start.ts` and `create-workspace.ts`, and could start after T09b.
- M3-S12-T11 `Depends on: M3-S12-T10b`: T10b changes only the e2e test file; T11 changes `remove-project.ts`, `saved-work-list.ts`, the new removed-mirrors module and `shared/api/projects.ts`. T11 needs T10's `remove-project.ts` state but no name or behavior of T10b; it could start after T10.
- M3-S12-T12 `Depends on: M3-S12-T11c`: T12 uses no name of T11c (`listRemovedMirrors`, `project.removed`), and its Files share only `tests/e2e/project-removal.test.ts` with T11c (separate test blocks). T12 could start after T11, whose `remove-project.ts` change it needs.

### (c) Files that several cards change

- `src/controller/lifecycle/removal/remove-workspace.ts` (T01b create; T02, T03, T05, T06, T07 change): the changes touch the same function `removeWorkspace` and its `saveWork`/decision/removal-effect/final-snapshot/start/continue-removal code; same lines, must run in sequence.
- `src/controller/lifecycle/removal/remove-workspace.test.ts` (T01b create; T02 change): T02 appends the `SNP-48` test row to T01b's file; separate lines (only imports shared).
- `tests/e2e/removal.test.ts` (T01b create; T02, T03, T04, T05, T06, T07 change): each later card appends test blocks; separate test lines, only the import header is shared.
- `src/controller/lifecycle/removal/removal-effect.ts` (T03 create; T04 change): T04 changes `readRemovalEffect` by adding volume sizes/ignored files and stable effect ids; same function lines, sequence.
- `src/shared/records/projects.ts` (T07 change; T09 change): T07 adds the workspace `removal` field/schema and T09 adds the project `removing` field/schema; separate fields in separate schema declarations, separate lines (both only extend their own record).
- `src/controller/components/start-controller.ts` (T07 change; T09b change): T07 passes the second parameter to `connectLifecycle`; T09b calls `finishProjectRemovals` after the controller parts are made. Different lines and different wiring points; separate lines (import block shared).
- `src/controller/lifecycle/start.ts` (T07c change; T10 change): T07c adds `hostState` to `LifecycleDeps`; T10 changes `startWorkspace` to refuse a project in `removing`; different declarations/functions, separate lines.
- `src/controller/projects/remove-project.ts` (T09 create; T10, T11, T12 change): T10 changes `readProjectEffect`/`removeProject` for agents, T11 changes `removeProject` for the mirror/`cleanMirror`, and T12 changes `removeProject`'s transaction and end for host cleanup; these touch the same `removeProject`/`readProjectEffect` bodies, so sequence is required.
- `src/controller/projects/remove-project.test.ts` (T09 create; T10 change): T10 appends four tests; separate test rows/lines, shared imports only.
- `src/shared/api/projects.ts` (T09b change; T11 change): T09b adds `project.remove`; T11 adds `project.removed`; separate definitions/lines.
- `src/controller/projects/calls.ts` (T09b change; T11c change): T09b adds `projectRemovalDeps`, the `project.remove` effect registration and handler; T11c adds the `project.removed` handler; separate lines (imports and the handlers map shared but new entries separate).
- `src/controller/projects/calls.test.ts` (T09b change; T11c change): T09b adds four tests and T11c appends one; separate test rows/lines.
- `tests/e2e/project-removal.test.ts` (T10b create; T11c, T12 change): T11c and T12 append separate test blocks; separate lines, shared imports/setup.
- `scripts/demo/m3.sh` is created by T13 and changed later by M3-S13-T14 (not in this sprint); no overlap with another card of M3-S12.
