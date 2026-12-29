## M2-S1-T12: the no_evidence messages of readAppliedProfile are not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T12 step 4
- Quote: "An absent `OCIConfigPath`, an absent `linux.seccomp`, an absent entry, the text `unconfined`, a text that is not JSON, and a key that the schema does not know (for example `listenerPath`) give `failure(\"no_evidence\", <what is absent or not known>)`."
- Problem: The card gives a placeholder for the message of each `no_evidence` case, and neither ISO-40 nor the audit section of containers.md gives the text. The tests check only the reason `no_evidence`.
- Options: (a) one fixed message for each case: absent OCIConfigPath `the engine report has no OCIConfigPath`; absent linux.seccomp `the seccomp profile has no linux.seccomp`; absent SecurityOpt entry `the engine report has no seccomp security option`; unconfined `the seccomp profile is unconfined`; not JSON `the seccomp profile is not JSON`; unknown key `the seccomp profile has the unknown key <key>` (b) one fixed message for every case: `the container gives no evidence of its seccomp profile`
- Proposal: a, because each message names the value that is absent or not known, as the placeholder asks.
- Evidence: `python3 docs/build/tools/plan.py card M2-S1-T12` shows step 4; ISO-40 and section 4 of docs/specs/isolation/containers.md give no message text.

## M2-S1-T12: the result of checkProfileIdentity for the role engine is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T12 step 6 and Gives `checkProfileIdentity`
- Quote: "It reads the applied profile and compares it with `profileFor(role, engine.facts.architecture)`. A difference gives `failure(\"different_profile\", \"the container has a different seccomp profile\")`."
- Problem: `profileFor` gives `failure(\"role_not_ready\", ...)` for the role `engine`, but the failure reasons of `checkProfileIdentity` are only `no_evidence` and `different_profile`, and step 6 gives no result for that failure. The tests do not call `checkProfileIdentity` with the role `engine`.
- Options: (a) `failure("no_evidence", <the message of profileFor>)` (b) `failure("different_profile", "the container has a different seccomp profile")`
- Proposal: a, because there is no expected profile to compare and the refusal stays a lack of evidence rather than a difference.
- Evidence: M2-S1-T04 step 6 (Q-26) makes `profileFor("engine", ...)` give `failure("role_not_ready", "the engine container comes with M2-S10")`; step 6 of T12 omits it.

## M2-S1-T14: the result of basicAudit for a failed inspect is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T14 step 4
- Quote: "For each target it calls `engine.inspect(\"container\", name)`. Absent gives `failure(\"audit_failed\", \"<name>: the engine has no such container\")`. `unknown` stays `unknown`."
- Problem: `engine.inspect` can also give a `failure` of `EngineRefusal`, but step 4 gives no result for it, and the failure reason of `Audit` is only `audit_failed`. The tests do not call `basicAudit` with a failed inspect.
- Options: (a) `failure("audit_failed", "<name>: <message>")`, the same form as step 5 (b) another fixed message
- Proposal: a, because step 5 already gives this form for a failed `checkProfileIdentity` and the container name and cause stay visible.
- Evidence: M2-S1-T01 step 5 makes `HostEngine.inspect` give `Outcome<Found<unknown>, EngineRefusal>`; T14 step 4 names only `ABSENT` and `unknown`.

## M2-S1-T14: the order of the inspect and profile checks in basicAudit is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T14 steps 4 and 5
- Quote: "For each target it calls `engine.inspect(\"container\", name)`... Then `basicAudit` calls `checkProfileIdentity`."
- Problem: The card does not say whether it inspects one target and then checks that profile before the next target, or inspects all targets first and then checks the profiles, nor whether a result other than `success` stops the remaining checks. The tests check only the final result.
- Options: (a) for each target in the sequence: inspect it and then call `checkProfileIdentity`, and stop at the first result other than `success` (b) inspect all targets first, then call `checkProfileIdentity` for each target, and stop at the first result other than `success`
- Proposal: a, because a refused target must stop the audit before more engine calls are sent for other targets.
- Evidence: T14 steps 4 and 5 give no sequence between the two calls; the test `ISO-24: an absent container fails the audit` checks only the reason.
