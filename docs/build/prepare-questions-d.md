Card: M1-S5-T15c
Kind: card cannot be done as written
Where: docs/build/m1-hosts/sprint-05.md M1-S5-T15c step 2 and the `buildSettingsOf` entry of Uses
Quote: `buildSettingsOf(settings: GlobalSettings, processor: "x86_64" | "arm64"): Outcome<BuildSettings, "file_not_readable" | "no_certificate">` and "Gets `settings` from `buildSettingsOf(settings.state().settings, processor)`"
Problem: The open question for M1-S5-T11b in `docs/build/prepare-questions-c.md` notes that `readCertificateFile` is async, so `buildSettingsOf` may become `Promise<Outcome<...>>`. M1-S5-T15c calls it synchronously in step 2; if the answer makes it async, step 2 must await it. The answer is not yet in `docs/build/questions.md`.
Options: (a) await `buildSettingsOf(...)` in step 2 and handle the resolved `Outcome` as written (b) keep `buildSettingsOf` synchronous
Proposal: a, because `readCertificateFile` already returns `Promise<Outcome<...>>` and the M1-S5-T11b question proposes the same.
Evidence: docs/build/prepare-questions-c.md (block for M1-S5-T11b); src/controller/images/certificates.ts:6.
