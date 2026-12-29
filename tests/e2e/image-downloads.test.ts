import { expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { readEngine } from "../../src/controller/engine-results/engine";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { type BuildSettings, baseImageDefinition } from "../../src/controller/images/base-image";
import { buildImage } from "../../src/controller/images/build";
import { imageName } from "../../src/controller/images/image-name";
import { DEFAULT_OS_IMAGE, PINS, type Pins } from "../../src/controller/images/pins";
import { makeTestAuthority, makeTestCertificate } from "../../src/testing/certificates";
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

function settingsFor(server: DownloadServer, certificates: readonly string[] = []): BuildSettings {
  return {
    osImage: DEFAULT_OS_IMAGE,
    network: "host",
    registry: server.url,
    certificates,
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

  test("IMG-17: a build trusts the authority of the certificate file", async () => {
    const authority = await makeTestAuthority();
    const tls = await makeTestCertificate(authority);
    const server = await startDownloadServer({ tls });
    const pins = standInPins(server);
    const definition = downloadsStage(
      baseImageDefinition(settingsFor(server, [tls.authorityPem]), pins),
    );
    const name = imageName(definition);
    let remove = false;
    try {
      const built = await buildImage(target.engine, name, definition, {});
      remove = built.kind === "success";
      expect(built.kind).toBe("success");
      const requested = server.requests().map((request) => request.path);
      for (const path of packagePaths(pins)) {
        expect(requested).toContain(path);
      }
      const command = await readEngine(target.engine, {
        args: [
          "run",
          "--rm",
          "--network",
          "host",
          name,
          "curl",
          "--silent",
          "--show-error",
          "--fail",
          `${server.url}/npm/-/npm-${PINS.packages.npm.version}.tgz`,
          "--output",
          "/dev/null",
        ],
      });
      expect(command.kind).toBe("success");
      if (command.kind === "success") {
        expect(command.value.found).toBe(true);
      }
    } finally {
      await server.stop();
      if (remove) {
        const removed = await removeObject(target.engine, { kind: "image", name });
        expect(removed.kind).toBe("success");
      }
    }
  });

  test("IMG-19: a certificate that nobody trusts stops the build", async () => {
    const authority = await makeTestAuthority();
    const tls = await makeTestCertificate(authority);
    const server = await startDownloadServer({ tls });
    try {
      const pins = standInPins(server);
      const definition = downloadsStage(baseImageDefinition(settingsFor(server), pins));
      const name = imageName(definition);
      let output = "";
      const built = await buildImage(target.engine, name, definition, {
        onOutput: (chunk) => {
          output += new TextDecoder().decode(chunk);
        },
      });
      expect(built.kind).not.toBe("success");
      expect(output).toContain("curl: (60)");
      expect(server.requests()).toEqual([]);
    } finally {
      await server.stop();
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
