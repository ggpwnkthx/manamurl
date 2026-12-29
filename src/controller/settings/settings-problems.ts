import type { IdSource } from "../../shared/id-source";
import type { Problems } from "../diagnostics/problems";
import type { SettingsState } from "./settings-file";

export function tellSettings(
  problems: Problems,
  state: SettingsState,
  path: string,
  ids: IdSource,
): void {
  if (state.errors.length === 0 && state.unknownNames.length === 0) {
    problems.end("global-settings");
    return;
  }
  const cause = [
    ...state.errors.map((error) => `${error.setting}: ${error.cause}`),
    ...state.unknownNames.map((name) => `${name}: unknown name`),
  ].join(" ");
  problems.raise("global-settings", {
    code: "settings-not-valid",
    outcome: "failure",
    what: "The global settings file is not correct.",
    cause,
    next: `Correct the file ${path}.`,
    request: ids.randomId(32),
  });
}
