## M2-S5-T01: The message texts of the frame failures are not given

- Kind: card cannot be done as written
- Where: docs/build/m2-workspace/sprint-05.md M2-S5-T01 steps 2, 4 and 5; table Tests
- Quote: "A length above the limit gives `too_large`." / "Below 5 or above the limit gives `bad_length`. A kind above 5 gives `bad_kind`." / "If not, give `bad_json`."
- Problem: Each failure result of `encodeFrame` and `FrameReader` has a reason but the card gives no message text for it. Fact 9 requires the exact message text in the card, and no specification or source file decides these four messages.
- Options: (a) `failure("too_large", "the frame is larger than 32 MiB")`, `failure("bad_length", "the frame length is not valid")`, `failure("bad_kind", "the frame kind is not valid")` and `failure("bad_json", "the frame message is not valid JSON")` (b) another exact set of four texts from the source owner
- Proposal: a, because each text names the frame fault and the limit from TRN-38 and TRN-39.
- Evidence: `python3 docs/build/tools/plan.py check docs/build/m2-workspace/sprint-05.md --warnings` does not flag these because the steps do not write `failure("reason", ...)`, but `src/shared/outcome.ts` requires a message on every failure.
