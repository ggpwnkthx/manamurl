import { resolve } from "node:path";
import type { Pins } from "../../src/controller/images/pins";
import { assertNever, Bug } from "../../src/shared/bug";
import { failure, type Outcome, success } from "../../src/shared/outcome";
import { requirePublicAccess } from "../../src/testing/public-access";

export type RegistryPackage = {
  versions: Record<string, { dist: { integrity: string } }>;
};

const OS_IMAGE_NAME = "docker.io/library/ubuntu";
const PACKAGE_NAMES = [
  "node-linux-x64",
  "node-linux-arm64",
  "@oven/bun-linux-x64",
  "@oven/bun-linux-aarch64",
  "npm",
] as const;
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

function parseVersion(text: string): [number, number, number] | undefined {
  const match = VERSION.exec(text);
  if (match === null) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareVersions(left: [number, number, number], right: [number, number, number]): number {
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
}

function commonVersion(
  packages: readonly RegistryPackage[],
  accept: (version: [number, number, number]) => boolean,
): string {
  const [first, ...rest] = packages;
  if (first === undefined) {
    throw new Bug("The package list is empty.");
  }
  let best: { text: string; parts: [number, number, number] } | undefined;
  for (const text of Object.keys(first.versions)) {
    const parts = parseVersion(text);
    if (parts === undefined || !accept(parts)) {
      continue;
    }
    if (!rest.every((item) => item.versions[text] !== undefined)) {
      continue;
    }
    if (best === undefined || compareVersions(parts, best.parts) > 0) {
      best = { text, parts };
    }
  }
  if (best === undefined) {
    throw new Bug("The registry gave no common version.");
  }
  return best.text;
}

function packageIntegrity(pkg: RegistryPackage, version: string): string {
  const entry = pkg.versions[version];
  if (entry === undefined) {
    throw new Bug(`The registry gave no version ${version}.`);
  }
  return entry.dist.integrity;
}

function requirePackage(packages: Record<string, RegistryPackage>, name: string): RegistryPackage {
  const found = packages[name];
  if (found === undefined) {
    throw new Bug(`The registry gave no package ${name}.`);
  }
  return found;
}

export function makePins(digest: string, packages: Record<string, RegistryPackage>): Pins {
  const nodeX64 = requirePackage(packages, "node-linux-x64");
  const nodeArm64 = requirePackage(packages, "node-linux-arm64");
  const nodeVersion = commonVersion([nodeX64, nodeArm64], (parts) => parts[0] % 2 === 0);

  const bunX64 = requirePackage(packages, "@oven/bun-linux-x64");
  const bunArm64 = requirePackage(packages, "@oven/bun-linux-aarch64");
  const bunVersion = commonVersion([bunX64, bunArm64], () => true);

  const npm = requirePackage(packages, "npm");
  const npmVersion = commonVersion([npm], () => true);

  return {
    osImage: { name: OS_IMAGE_NAME, digest },
    packages: {
      node: {
        version: nodeVersion,
        x86_64: {
          name: "node-linux-x64",
          integrity: packageIntegrity(nodeX64, nodeVersion),
        },
        arm64: {
          name: "node-linux-arm64",
          integrity: packageIntegrity(nodeArm64, nodeVersion),
        },
      },
      bun: {
        version: bunVersion,
        x86_64: {
          name: "@oven/bun-linux-x64",
          integrity: packageIntegrity(bunX64, bunVersion),
        },
        arm64: {
          name: "@oven/bun-linux-aarch64",
          integrity: packageIntegrity(bunArm64, bunVersion),
        },
      },
      npm: {
        version: npmVersion,
        name: "npm",
        integrity: packageIntegrity(npm, npmVersion),
      },
    },
  };
}

export async function readImageDigest(
  repository: string,
  tag: string,
): Promise<Outcome<string, "no_digest">> {
  const message = `The registry gave no digest for ${repository}:${tag}.`;
  try {
    const tokenResponse = await fetch(
      `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repository}:pull`,
    );
    if (tokenResponse.status !== 200) {
      return failure("no_digest", message);
    }
    const tokenBody: unknown = await tokenResponse.json();
    if (
      typeof tokenBody !== "object" ||
      tokenBody === null ||
      !("token" in tokenBody) ||
      typeof tokenBody.token !== "string" ||
      tokenBody.token === ""
    ) {
      return failure("no_digest", message);
    }
    const manifestResponse = await fetch(
      `https://registry-1.docker.io/v2/${repository}/manifests/${tag}`,
      {
        method: "HEAD",
        headers: {
          Authorization: `Bearer ${tokenBody.token}`,
          Accept:
            "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json",
        },
      },
    );
    if (manifestResponse.status !== 200) {
      return failure("no_digest", message);
    }
    const digest = manifestResponse.headers.get("docker-content-digest");
    if (digest === null || digest === "") {
      return failure("no_digest", message);
    }
    return success(digest);
  } catch {
    return failure("no_digest", message);
  }
}

async function main(): Promise<void> {
  requirePublicAccess("registry.npmjs.org", process.env);

  const packages: Record<string, RegistryPackage> = {};
  for (const name of PACKAGE_NAMES) {
    const response = await fetch(`https://registry.npmjs.org/${name}`);
    if (response.status !== 200) {
      throw new Bug(`The package registry gave no answer for ${name}.`);
    }
    packages[name] = (await response.json()) as RegistryPackage;
  }

  const digest = await readImageDigest("library/ubuntu", "26.04");
  switch (digest.kind) {
    case "success": {
      const pins = makePins(digest.value, packages);
      const text = `${JSON.stringify(pins, null, 2)}\n`;
      if (process.argv.includes("--write")) {
        await Bun.write(resolve(import.meta.dir, "../../images/pins.json"), text);
      } else {
        process.stdout.write(text);
      }
      return;
    }
    case "failure": {
      process.stderr.write(`${digest.message}\n`);
      return process.exit(1);
    }
    case "unknown": {
      process.stderr.write(`${digest.message}\n`);
      return process.exit(1);
    }
    default:
      return assertNever(digest);
  }
}

if (import.meta.main) {
  await main();
}
