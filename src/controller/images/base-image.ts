import type { ImageDefinition } from "./build";
import { BASE_CONTAINERFILE, FETCH_PACKAGE_SH } from "./image-files";
import type { Pins } from "./pins";

export type BuildSettings = {
  osImage: string;
  network?: string;
  registry: string;
  certificates: readonly string[];
  processor: "x86_64" | "arm64";
};

const encoder = new TextEncoder();

export function baseImageDefinition(settings: BuildSettings, pins: Pins): ImageDefinition {
  const { node, bun, npm } = pins.packages;
  const nodePackage = node[settings.processor];
  const bunPackage = bun[settings.processor];
  return {
    type: "base",
    files: [
      {
        path: "Dockerfile",
        mode: 0o644,
        contents: encoder.encode(BASE_CONTAINERFILE),
      },
      {
        path: "scripts/fetch-package.sh",
        mode: 0o755,
        contents: encoder.encode(FETCH_PACKAGE_SH),
      },
    ],
    args: {
      OS_IMAGE: settings.osImage,
      REGISTRY: settings.registry,
      NODE_NAME: nodePackage.name,
      NODE_VERSION: node.version,
      NODE_INTEGRITY: nodePackage.integrity,
      BUN_NAME: bunPackage.name,
      BUN_VERSION: bun.version,
      BUN_INTEGRITY: bunPackage.integrity,
      NPM_NAME: npm.name,
      NPM_VERSION: npm.version,
      NPM_INTEGRITY: npm.integrity,
    },
    labels: {},
    ...(settings.network === undefined ? {} : { network: settings.network }),
  };
}
