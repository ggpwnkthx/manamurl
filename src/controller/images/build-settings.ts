import { assertNever } from "../../shared/bug";
import type { GlobalSettings } from "../../shared/global-settings";
import { type Outcome, success } from "../../shared/outcome";
import type { BuildSettings } from "./base-image";
import { readCertificateFile } from "./certificates";
import { DEFAULT_OS_IMAGE } from "./pins";

export async function buildSettingsOf(
  settings: GlobalSettings,
  processor: "x86_64" | "arm64",
): Promise<Outcome<BuildSettings, "file_not_readable" | "no_certificate">> {
  let certificates: readonly string[] = [];
  if (settings.build.caFile !== undefined) {
    const read = await readCertificateFile(settings.build.caFile);
    switch (read.kind) {
      case "success":
        certificates = read.value;
        break;
      case "failure":
        return read;
      case "unknown":
        return read;
      default:
        return assertNever(read);
    }
  }
  return success({
    osImage: settings.baseImage ?? DEFAULT_OS_IMAGE,
    ...(settings.build.network === undefined ? {} : { network: settings.build.network }),
    registry: settings.build.registry,
    certificates,
    processor,
  });
}
