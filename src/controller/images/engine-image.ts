import { Bug } from "../../shared/bug";
import type { SubordinateRange } from "../nested-engine/subordinate-ids";
import { type BuildSettings, certificateFiles } from "./base-image";
import type { ImageDefinition } from "./build";
import { ENGINE_CONTAINERFILE, ENGINE_START_SH, INSTALL_PACKAGES_SH } from "./image-files";

const encoder = new TextEncoder();

export function engineImageDefinition(
  settings: BuildSettings,
  ranges: readonly SubordinateRange[],
): ImageDefinition {
  if (ranges.length === 0) {
    throw new Bug("an engine image needs at least one subordinate identifier range");
  }
  return {
    type: "engine",
    files: [
      {
        path: "Dockerfile",
        mode: 0o644,
        contents: encoder.encode(ENGINE_CONTAINERFILE),
      },
      {
        path: "scripts/install-packages.sh",
        mode: 0o755,
        contents: encoder.encode(INSTALL_PACKAGES_SH),
      },
      {
        path: "start.sh",
        mode: 0o755,
        contents: encoder.encode(ENGINE_START_SH),
      },
      ...certificateFiles(settings.certificates),
    ],
    args: {
      OS_IMAGE: settings.osImage,
      SUBORDINATE_IDS: ranges.map((range) => `engine:${range.first}:${range.count}`).join(" "),
    },
    labels: {},
    ...(settings.network === undefined ? {} : { network: settings.network }),
  };
}
