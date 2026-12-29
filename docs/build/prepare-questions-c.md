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
