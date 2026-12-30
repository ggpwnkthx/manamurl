## M2-S4-T02: The HTTP forwarding of T02 breaks the earlier gate-main test that expects 501

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T02 line Files and Acceptance; src/supervisor/gate/gate-main.test.ts
- Quote: "Remove the answer `501`." and "`expect(getResponse.split(\"\\r\\n\")[0]).toBe(\"HTTP/1.1 501 Not Implemented\")`"
- Problem: `src/supervisor/gate/gate-main.test.ts`, made by M2-S3-T02, asserts in `the first gate refuses each request` that `GET http://example.org/ HTTP/1.1` gets `HTTP/1.1 501 Not Implemented`. T02 removes that answer and forwards a permitted plain HTTP request, so this earlier test fails. The line Files of T02 does not name `src/supervisor/gate/gate-main.test.ts`, and its Acceptance does not run that file. Fact 1 says a card that breaks an earlier test file must name that file in Files; Files cannot be changed in preparation, and Q-44 covers only new fields of shared types.
- Options: (a) add `src/supervisor/gate/gate-main.test.ts` to Files and to the second Acceptance command of M2-S4-T02, and change the assertion for `GET http://example.org/` to the new forwarding/refusal behaviour of T02; (b) change the gate-main test in T02's Files only to expect a gateway answer that T02 can give without a destination; (c) another file list from the source owner
- Proposal: (a), because the earlier test states the old answer 501 that T02 explicitly removes, and the test needs an engine-free expected answer at T02 (for example `502` when the gate has no resolver/connection to example.org on the test network, or the new assertion chosen by the source owner).
- Evidence: grep finds the only expectation of `501 Not Implemented` in `src/supervisor/gate/gate-main.test.ts:148`; T02 Files lists only `src/supervisor/gate/proxy.ts`, `request-head.ts`, two new gate files and `tests/e2e/network-modes.test.ts`; no tests/e2e or scripts/dev assertion depends on 501 (grep tests/e2e scripts/dev for 501 is empty).
## M2-S4-T04: The real-engine reuse control relies on Podman network report fields driver and internal

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T04 steps 1 and 2, table Tests `EGR-41 EGR-42: a prepared network with a direct route is refused`; src/controller/network-access/workspace-network.ts and tests/e2e/network.test.ts
- Quote: "`makeTestWorkspace` with this `id` throws a message with `the property internal is false and not true`"
- Problem: On a real rootless Podman the control expects `checkNetwork` to read the lowercase report fields `driver` and `internal`. The source confirms from a real engine only `labels`, `subnets[].subnet` and `dns_enabled` (tests/e2e/network.test.ts reads these; object-model.ts writes all five lowercase names). Fact 13 asks for a question when a real-engine control relies on an engine report field that the source does not show the engine fills.
- Options: (a) confirm that Podman 6.2.1 rootless `podman network inspect` reports `driver` and `internal` with these names, and keep step 1 as written (b) if one field has another name or is absent, the card needs that field name/source change before it can assert the exact text `the property internal is false and not true`
- Proposal: (a), after checking `podman network inspect` on the test machine; the field names in src/testing/object-model.ts are the expected Podman names.
- Evidence: tests/e2e/network.test.ts:344-358 reads `report.labels`, `report.subnets` and `report.dns_enabled` from a real Podman network inspect, but not `driver` or `internal`; src/testing/object-model.ts:456-467 writes `driver`, `internal`, `dns_enabled`, labels and subnets for its stand-in.
## M2-S4-T05: The three no_answer messages of probeGate are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T05 step 5
- Quote: "If the gate is absent, does not run or has a different address on the network, give `failure(\"no_answer\", <which one>)`"
- Problem: Step 5 names three conditions but no exact message text for each, and fact 9 requires the exact message text in the card. No requirement text or source file decides these messages; T10 step 1 does give three cause texts for the same conditions (`the gate is absent`, `the gate does not run`, `the gate does not have its address`), but T10 is a later card and its fourth cause differs.
- Options: (a) use the three texts of T10 step 1 in T05 step 5: `the gate is absent`, `the gate does not run`, `the gate does not have its address` (b) another three exact texts from the source owner
- Proposal: (a), because T10 must later distinguish the same three conditions without a second vocabulary, and the three texts are already in the sprint file at T10 step 1.
- Evidence: M2-S4-T05 step 5 has `<which one>`; M2-S4-T10 step 1 names `the gate is absent`, `the gate does not run`, `the gate does not have its address` and `the proxy of the gate does not answer`; src/shared/outcome.ts has no text for these conditions.
## M2-S4-T05: readGateState reads Config.Env from a real container report

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T05 step 4; src/testing/engine-reports.ts and src/controller/engine-results/objects.ts
- Quote: "`rules` is the value of `MANAMURL_GATE_RULES` in `Config.Env`"
- Problem: The card relies on container inspect reports on a real engine having `Config.Env` as an array of `KEY=VALUE` strings (T05 unit tests write it, and later real-engine checks call `readGateState`). The source confirms real-engine fields `State.Running`, `Config.Labels`, `NetworkSettings.Networks[].IPAddress` in tests/e2e and objects.ts, but no source file or earlier end-to-end test shows the engine fills `Config.Env`; fact 13 asks for a question when this cannot be told from the source.
- Options: (a) confirm that Podman 6.2.1 rootless and Docker 28 container inspect report `Config.Env` as an array like `["MANAMURL_GATE_RULES=...","MANAMURL_GATE_SUBNET=..."]`, and keep step 4 (b) if not, the card needs the field/path from which rules are read on a real engine
- Proposal: (a), after checking `podman container inspect` on a gate container of the test machine.
- Evidence: src/testing/engine-reports.ts `goodReport` Config has only `User`; tests/e2e/labels.test.ts and network.test.ts confirm labels/network settings on real Podman, not `Config.Env`; grep for `Config.Env` in src/tests/e2e/scripts is empty before T05.
## M2-S4-T08: The message text of the no_gate failure is not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T08 step 5 (and the same failure in steps 3 and 4)
- Quote: "If the old gate does not answer, keep the two containers and give `failure(\"no_gate\", ...)`."
- Problem: The card uses `...` in place of the exact message text. Fact 9 requires the exact message text in the card and asks for the proposed text in a question when the card has `...`. No requirement text or source file decides this message.
- Options: (a) `failure("no_gate", "the old gate does not answer")` for all `no_gate` results of step 5 (and steps 3 and 4) (b) another exact text from the source owner
- Proposal: (a), because it says which gate and which fact failed without adding a new fact, and the same text can be used by T09 step 5 and T08 steps 3 and 4.
- Evidence: all occurrences of `no_gate` in docs/build before preparation are in this sprint file with the placeholder; grep of src finds no `no_gate` text.
## M2-S4-T08: rollBack removes the new gate but its Gives signature cannot give name_in_use

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-04.md M2-S4-T08 line Gives `rollBack` and step 4; fact 21
- Quote: "`rollBack(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, \"no_gate\">>`"
- Problem: Fact 21 says an object is removed only if its label `manamurl.workspace` is exactly the workspace identifier; an absent or different label gives `name_in_use` and removes nothing, and each card that removes or replaces a container must say so. Step 4 removes the new gate, but the Gives signature of `rollBack` limits failure reasons to `"no_gate"`, so it cannot return `failure("name_in_use", ...)`. The Gives signature and Files cannot be changed in preparation.
- Options: (a) widen the failure reason of `rollBack` in Gives and in the source to `GateReason` (or add `"name_in_use"`) so a foreign `newGate` gives `failure("name_in_use", "<name>: a container with this name belongs to a different workspace")` and is not removed (b) keep the Gives signature and define the foreign-label result as the existing `no_gate` failure with no removal
- Proposal: (a), because fact 21 explicitly names `name_in_use` for an absent or different label, and GateReason already contains `name_in_use` through HostEngineRefusal.
- Evidence: M2-S4-T08 Gives line `rollBack(...): Promise<Outcome<true, "no_gate">>`; M2-S4-T06 step 3 and the existing `ensureWorkspaceAccess` use `failure("name_in_use", "<name>: a container with this name belongs to a different workspace")`; no `name_in_use` is in the `"no_gate"` reason type.
