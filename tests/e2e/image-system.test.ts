import { afterAll, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { type BuildSettings, baseImageDefinition } from "../../src/controller/images/base-image";
import { buildImage, type ImageDefinition } from "../../src/controller/images/build";
import { imageName } from "../../src/controller/images/image-name";
import { DEFAULT_OS_IMAGE, PINS } from "../../src/controller/images/pins";
import { type DownloadServer, startDownloadServer } from "../../src/testing/download-server";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { downloadsStage } from "../../src/testing/image-definitions";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function helperDefinition(dockerfile: string): ImageDefinition {
  return {
    type: "helper",
    files: [{ path: "Dockerfile", mode: 0o644, contents: encoder.encode(dockerfile) }],
    args: {},
    labels: {},
  };
}

function settingsFor(server: DownloadServer, osImage: string): BuildSettings {
  return {
    osImage,
    network: "host",
    registry: server.url,
    certificates: [],
    processor: "x86_64",
  };
}

function filesBelow(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...filesBelow(path));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files.sort();
}

forEachTarget("image system", (target) => {
  let engine: E2eTarget["engine"] | undefined;
  const builtImages: string[] = [];

  afterAll(async () => {
    if (engine === undefined) {
      return;
    }
    for (const name of builtImages) {
      const removed = await removeObject(engine, { kind: "image", name });
      expect(removed.kind).toBe("success");
    }
  });

  test("IMG-45: an image that is not Ubuntu stops the build", async () => {
    engine = target.engine;
    const server = await startDownloadServer();
    try {
      const testImage = `localhost/manamurl-test-${target.runId}:debian`;
      const helper = await buildImage(
        engine,
        testImage,
        helperDefinition(
          `FROM ${DEFAULT_OS_IMAGE}\nRUN sed -i 's/^ID=.*/ID=debian/' /etc/os-release\n`,
        ),
        {},
      );
      expect(helper.kind).toBe("success");
      if (helper.kind !== "success") {
        return;
      }
      builtImages.push(testImage);

      const definition = downloadsStage(baseImageDefinition(settingsFor(server, testImage), PINS));
      const name = imageName(definition);
      let output = "";
      const built = await buildImage(engine, name, definition, {
        onOutput: (chunk) => {
          output += decoder.decode(chunk);
        },
      });
      expect(built.kind).not.toBe("success");
      expect(output).toContain("manamurl-cause: system_not_ubuntu");
      expect(server.requests()).toEqual([]);
    } finally {
      await server.stop();
    }
  });

  test("TST-47: a package list without a signature stops the build", async () => {
    engine = target.engine;
    const server = await startDownloadServer();
    try {
      const date = new Date(target.engine.clock.now()).toUTCString().replace("GMT", "UTC");
      const release = [
        "Origin: test",
        "Suite: test",
        "Codename: test",
        "Components: main",
        `Date: ${date}`,
        "SHA256:",
        "",
      ].join("\n");
      server.serve("/dists/test/Release", encoder.encode(release));

      const sourceLines = [
        "Types: deb",
        `URIs: ${server.url}/`,
        "Suites: test",
        "Components: main",
        "Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg",
      ];
      const quoted = sourceLines.map((line) => `'${line}'`).join(" ");
      const testImage = `localhost/manamurl-test-${target.runId}:unsigned`;
      const helper = await buildImage(
        engine,
        testImage,
        helperDefinition(
          `FROM ${DEFAULT_OS_IMAGE}\nRUN printf '%s\\n' ${quoted} > /etc/apt/sources.list.d/ubuntu.sources\n`,
        ),
        {},
      );
      expect(helper.kind).toBe("success");
      if (helper.kind !== "success") {
        return;
      }
      builtImages.push(testImage);

      const definition = downloadsStage(baseImageDefinition(settingsFor(server, testImage), PINS));
      const name = imageName(definition);
      let output = "";
      const built = await buildImage(engine, name, definition, {
        onOutput: (chunk) => {
          output += decoder.decode(chunk);
        },
      });
      expect(built.kind).not.toBe("success");
      expect(output).toContain("is not signed");
      const inspected = await inspectObject(engine, { kind: "image", name });
      expect(inspected.kind).toBe("success");
      if (inspected.kind === "success") {
        expect(inspected.value.found).toBe(false);
      }
    } finally {
      await server.stop();
    }
  });

  test("TST-47: no definition switches the signature check off", () => {
    const images = resolve(import.meta.dir, "../../images");
    const files = filesBelow(images);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text).not.toContain("allow-unauthenticated");
      expect(text).not.toContain("trusted=yes");
      expect(text).not.toContain("AllowInsecureRepositories");
    }
  });
});
