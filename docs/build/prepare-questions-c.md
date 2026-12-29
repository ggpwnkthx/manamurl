Card: M1-S5-T11
Kind: open behavior
Where: docs/build/m1-hosts/sprint-05.md M1-S5-T11 step 5
Quote: A bad value gives an error with the name (`build.registry` for a value in `build`) and the cause `The value must be <what the rule permits>.`, for `allow` `a list of names`.
Problem: The exact `<what the rule permits>` wording is given only for `allow`; it is missing for `baseImage`, `build.network`, `build.caFile`, `modelCatalog`, `usageBias`/`build`, `automaticMoves`/`releaseCheck`/`defaultSkillRepos` and `keptTextDays`. `build.registry` uses `parseRegistryAddress`. The causes are user-visible and reused by T12/T12c.
Options: (a) give the exact cause text for each rule (b) leave the wording to the implementation
Proposal: a, because these causes are shown to the person and tests/messages depend on them.
Evidence: grep found no existing "The value must be" text in src, tests or scripts.

Card: M1-S5-T11
Kind: open behavior
Where: docs/build/m1-hosts/sprint-05.md M1-S5-T11 step 6 and test `PRJ-26: an unknown name is told`
Quote: An unknown name, also `build.<name>`, is not an error: it is in `unknownNames`, and the other values apply.
Problem: The sequence of `unknownNames` is not given, while the test compares `["alow", "build.x"]` as an ordered array.
Options: (a) the order in which the names appear in the JSON text, top-level keys in order and each `build` entries in order (b) alphabetical order
Proposal: a, because it matches the order of the JSON object and the example.
Evidence: none.

Card: M1-S5-T11b
Kind: card cannot be done as written
Where: docs/build/m1-hosts/sprint-05.md M1-S5-T11b line `Gives` and step 2
Quote: `buildSettingsOf(settings: GlobalSettings, processor: "x86_64" | "arm64"): Outcome<BuildSettings, "file_not_readable" | "no_certificate">` and "With `settings.build.caFile`, `certificates` has the texts of `await readCertificateFile(...)`."
Problem: `readCertificateFile` in the source is async and returns `Promise<Outcome<...>>`, so `buildSettingsOf` cannot stay synchronous with the locked `Gives` signature. The giving card M1-S3-T09 also still shows the old non-Promise signature, so `plan.py check` rejects changing the `Uses` signature.
Options: (a) change `Gives` to `buildSettingsOf(...): Promise<Outcome<BuildSettings, "file_not_readable" | "no_certificate">>` and await it in steps/tests (b) read the file synchronously without `readCertificateFile`
Proposal: a, because the source file is the reference and the test is naturally async.
Evidence: src/controller/images/certificates.ts:6 declares `export async function readCertificateFile(path: string): Promise<Outcome<string[], "file_not_readable" | "no_certificate">>`.

Card: M1-S5-T12b
Kind: open behavior
Where: docs/build/m1-hosts/sprint-05.md M1-S5-T12b step 2
Quote: An error or a new unknown name gives `failure("not_permitted", <setting>: <cause>)`.
Problem: `parseGlobalSettings` reports unknown names separately without a `<cause>`, so the exact message for a new unknown name and the joining of several entries are not given.
Options: (a) each new unknown name gives `<name>: unknown name`, joined with the other refusal lines by one space (b) another fixed message
Proposal: a, because T12c step 3 already uses `<name>: unknown name`.
Evidence: none.

Card: M1-S5-T12c
Kind: open behavior
Where: docs/build/m1-hosts/sprint-05.md M1-S5-T12c step 5
Quote: In `events.ts`, add the event `settings.not_correct` with the level `warn` and the text of `cause`, in the form of the other functions of this file.
Problem: The maker name, message sentence and `code` are not given. Diagnostics table 1 requires `code` and `cause` for a `warn` entry, and the other warn makers each have a fixed one-sentence message and code.
Options: (a) `settingsNotCorrect(cause: string): LogInput` returning `{ level: "warn", event: "settings.not_correct", message: "The global settings file is not correct.", code: "settings-not-valid", cause }` (b) another fixed message/code
Proposal: a, because the `ErrorBody` already uses code `settings-not-valid` and the same `what` sentence.
Evidence: docs/specs/quality/diagnostics.md table 1; pattern of `storeWriteFailed` in src/controller/diagnostics/events.ts.

Card: M1-S5-T13
Kind: open behavior
Where: docs/build/m1-hosts/sprint-05.md M1-S5-T13 step 6
Quote: Else write the new `source` with `records.update`, then call `refresher.refresh`.
Problem: The result when `records.update` is not `success` is not given, while the `setSource` return type includes `not_saved`, `not_found` and an `unknown` result.
Options: (a) `not_found` and an `unknown` go back unchanged; each other `failure` gives `failure("not_saved", <its message>)` (b) another mapping
Proposal: a, because `add` and `set` follow this rule (M1-S5-T04, M1-S5-T05b) and Q-15 did the same for `refresh`.
Evidence: none.
