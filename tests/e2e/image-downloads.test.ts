import { expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { type BuildSettings, baseImageDefinition } from "../../src/controller/images/base-image";
import { buildImage } from "../../src/controller/images/build";
import { imageName } from "../../src/controller/images/image-name";
import { DEFAULT_OS_IMAGE, PINS, type Pins } from "../../src/controller/images/pins";
import { type DownloadServer, startDownloadServer } from "../../src/testing/download-server";
import { forEachTarget } from "../../src/testing/e2e-target";
import { downloadsStage, standInPins } from "../../src/testing/image-definitions";

function packagePath(name: string, version: string): string {
  const lastPart = name.slice(name.lastIndexOf("/") + 1);
  return `/${name}/-/${lastPart}-${version}.tgz`;
}

function packagePaths(pins: Pins): string[] {
  const { node, bun, npm } = pins.packages;
  return [
    packagePath(node.x86_64.name, node.version),
    packagePath(bun.x86_64.name, bun.version),
    packagePath(npm.name, npm.version),
  ];
}

function settingsFor(server: DownloadServer): BuildSettings {
  return {
    osImage: DEFAULT_OS_IMAGE,
    network: "host",
    registry: server.url,
    certificates: [],
    processor: "x86_64",
  };
}

forEachTarget("image downloads", (target) => {
  test("TST-31: a package with one changed byte stops the build", async () => {
    for (const path of packagePaths(PINS)) {
      const server = await startDownloadServer();
      try {
        const pins = standInPins(server);
        server.setMode({ kind: "change_one_byte", path });
        const definition = downloadsStage(baseImageDefinition(settingsFor(server), pins));
        const name = imageName(definition);
        let output = "";
        const built = await buildImage(target.engine, name, definition, {
          onOutput: (chunk) => {
            output += new TextDecoder().decode(chunk);
          },
        });
        expect(built.kind).not.toBe("success");
        expect(output).toContain("manamurl-cause: hash_not_correct");
        const inspected = await inspectObject(target.engine, { kind: "image", name });
        expect(inspected.kind).toBe("success");
        if (inspected.kind === "success") {
          expect(inspected.value.found).toBe(false);
        }
      } finally {
        await server.stop();
      }
    }
  });

  test("IMG-16: each package comes from the registry of the settings", async () => {
    const server = await startDownloadServer();
    const pins = standInPins(server);
    const paths = packagePaths(pins);
    const definition = downloadsStage(baseImageDefinition(settingsFor(server), pins));
    const name = imageName(definition);
    let output = "";
    let remove = false;
    try {
      const built = await buildImage(target.engine, name, definition, {
        onOutput: (chunk) => {
          output += new TextDecoder().decode(chunk);
        },
      });
      remove = built.kind === "success";
      expect(built.kind).toBe("success");
      const requested = server.requests().map((request) => request.path);
      for (const path of paths) {
        expect(requested).toContain(path);
      }
      expect(output).not.toContain("registry.npmjs.org");
    } finally {
      await server.stop();
      if (remove) {
        const removed = await removeObject(target.engine, { kind: "image", name });
        expect(removed.kind).toBe("success");
      }
    }
  });

  test("IMG-44: a registry that needs a sign-in stops the build", async () => {
    const server = await startDownloadServer();
    try {
      const pins = standInPins(server);
      server.setMode({ kind: "status", status: 401 });
      const definition = downloadsStage(baseImageDefinition(settingsFor(server), pins));
      const name = imageName(definition);
      let output = "";
      const built = await buildImage(target.engine, name, definition, {
        onOutput: (chunk) => {
          output += new TextDecoder().decode(chunk);
        },
      });
      expect(built.kind).not.toBe("success");
      expect(output).toContain("manamurl-cause: registry_sign_in");
    } finally {
      await server.stop();
    }
  });
});
