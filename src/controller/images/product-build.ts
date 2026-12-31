import { assertNever } from "../../shared/bug";
import type { GlobalSettings } from "../../shared/global-settings";
import { type Outcome, success } from "../../shared/outcome";
import type { BuildSettings } from "./base-image";
import { buildSettingsOf } from "./build-settings";
import type { ManamurlFiles } from "./workspace-image";

export type ProductBuild = { settings: BuildSettings; programs: ManamurlFiles };

export async function productBuild(
  settings: GlobalSettings,
  programs: ManamurlFiles,
  processor: BuildSettings["processor"],
): Promise<Outcome<ProductBuild, "file_not_readable" | "no_certificate">> {
  const built = await buildSettingsOf(settings, processor);
  switch (built.kind) {
    case "success":
      return success({ settings: built.value, programs });
    case "failure":
      return built;
    case "unknown":
      return built;
    default:
      return assertNever(built);
  }
}
