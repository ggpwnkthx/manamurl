## M2-S1-T04: The message of profileFor for the engine role is not given

- Kind: open behavior
- Where: docs/build/m2-workspace/sprint-01.md M2-S1-T04 step 6
- Quote: "The role `engine` gives `failure(\"role_not_ready\", ...)` until M2-S10."
- Problem: The card gives no exact message for `failure("role_not_ready", ...)`, and the tests check only the reason `role_not_ready`.
- Options: (a) same message as M2-S1-T02 `renderCreateArgs`: `the engine container comes with M2-S10` (b) another fixed message for `profileFor`
- Proposal: a, because T02 uses this reason and message for the same role and the same milestone boundary M2-S10.
- Evidence: `grep -n 'role_not_ready' docs/build/m2-workspace/sprint-01.md` gives the exact message in T02 and the elided one in T04; `src/controller/containers/seccomp-profile.ts` does not exist yet.
