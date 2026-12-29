import type { ImageDefinition } from "./build";
import {
  BASE_CONTAINERFILE,
  BUNDLE_PROGRAMS_SH,
  CHECK_SYSTEM_SH,
  FETCH_CLIENTS_SH,
  FETCH_PACKAGE_SH,
  INSTALL_PACKAGES_SH,
} from "./image-files";
import type { Pins } from "./pins";

export type BuildSettings = {
  osImage: string;
  network?: string;
  // comes from parseRegistryAddress only (IMG-7)
  registry: string;
  certificates: readonly string[];
  processor: "x86_64" | "arm64";
};

const encoder = new TextEncoder();

export function certificateFiles(certificates: readonly string[]): ImageDefinition["files"] {
  return [
    ...certificates.map((text, index) => ({
      path: `certificates/manamurl-${index + 1}.crt`,
      mode: 0o644,
      contents: encoder.encode(text),
    })),
    { path: "certificates/none", mode: 0o644, contents: new Uint8Array() },
  ];
}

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
        path: "scripts/check-system.sh",
        mode: 0o755,
        contents: encoder.encode(CHECK_SYSTEM_SH),
      },
      {
        path: "scripts/fetch-clients.sh",
        mode: 0o755,
        contents: encoder.encode(FETCH_CLIENTS_SH),
      },
      {
        path: "scripts/bundle-programs.sh",
        mode: 0o755,
        contents: encoder.encode(BUNDLE_PROGRAMS_SH),
      },
      {
        path: "scripts/fetch-package.sh",
        mode: 0o755,
        contents: encoder.encode(FETCH_PACKAGE_SH),
      },
      {
        path: "scripts/install-packages.sh",
        mode: 0o755,
        contents: encoder.encode(INSTALL_PACKAGES_SH),
      },
      ...certificateFiles(settings.certificates),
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
