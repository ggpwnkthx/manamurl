import type { ImageDefinition } from "../controller/images/build";
import { PINS, type Pins } from "../controller/images/pins";
import { Bug } from "../shared/bug";
import { type DownloadServer, servePackage } from "./download-server";

const DOWNLOAD_STAGE_END = "# end of stage downloads";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function cutDownloadsStage(text: string): string {
  const lines = text.split("\n");
  const end = lines.findIndex((line) => line.trim() === DOWNLOAD_STAGE_END);
  if (end === -1) {
    throw new Bug(`the Dockerfile has no line ${DOWNLOAD_STAGE_END}`);
  }
  return `${lines.slice(0, end + 1).join("\n")}\n`;
}

export function downloadsStage(definition: ImageDefinition): ImageDefinition {
  const files = definition.files.map((file) => {
    if (file.path !== "Dockerfile") {
      return file;
    }
    return {
      ...file,
      contents: encoder.encode(cutDownloadsStage(decoder.decode(file.contents))),
    };
  });
  return { ...definition, files };
}

export function standInPins(server: DownloadServer): Pins {
  const { node, bun, npm } = PINS.packages;
  const nodeX86_64 = servePackage(server, node.x86_64.name, node.version, {
    "bin/node": "node",
  });
  const nodeArm64 = servePackage(server, node.arm64.name, node.version, {
    "bin/node": "node",
  });
  const bunX86_64 = servePackage(server, bun.x86_64.name, bun.version, {
    "bin/bun": "bun",
  });
  const bunArm64 = servePackage(server, bun.arm64.name, bun.version, {
    "bin/bun": "bun",
  });
  const npmPackage = servePackage(server, npm.name, npm.version, {
    "bin/npm-cli.js": "npm",
  });
  return {
    osImage: PINS.osImage,
    packages: {
      node: {
        version: node.version,
        x86_64: { ...node.x86_64, integrity: nodeX86_64.integrity },
        arm64: { ...node.arm64, integrity: nodeArm64.integrity },
      },
      bun: {
        version: bun.version,
        x86_64: { ...bun.x86_64, integrity: bunX86_64.integrity },
        arm64: { ...bun.arm64, integrity: bunArm64.integrity },
      },
      npm: {
        version: npm.version,
        name: npm.name,
        integrity: npmPackage.integrity,
      },
    },
  };
}
