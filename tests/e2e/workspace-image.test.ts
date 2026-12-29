import { afterAll, beforeAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { changeEngine, readEngine } from "../../src/controller/engine-results/engine";
import { createImageBuilder } from "../../src/controller/images/image-builder";
import { ensureWorkspaceImages } from "../../src/controller/images/image-set";
import { productPrograms } from "../../src/controller/images/workspace-image";
import { makeTar } from "../../src/shared/tar";
import { PRODUCT_VERSION } from "../../src/shared/version";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { OLD_OS_IMAGE } from "../../src/testing/old-system";
import { targetBuildSettings, targetImages } from "../../src/testing/target-images";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function exitCodes(output: string): Map<string, number> {
  const codes = new Map<string, number>();
  for (const line of output.split("\n")) {
    const lastSpace = line.lastIndexOf(" ");
    if (lastSpace === -1) {
      continue;
    }
    const code = Number(line.slice(lastSpace + 1));
    if (Number.isInteger(code)) {
      codes.set(line.slice(0, lastSpace), code);
    }
  }
  return codes;
}

type RunResult = { exitCode: number; stdout: string; stderr: string };

async function runIn(
  engine: E2eTarget["engine"],
  image: string,
  script: string,
): Promise<RunResult> {
  const result = await readEngine(engine, {
    args: ["run", "--rm", image, "bash", "-c", script],
    timeLimitMs: 120000,
  });
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  expect(result.value.found).toBe(true);
  if (!result.value.found) {
    throw new Error("the container gave no output");
  }
  const item = result.value.item;
  return {
    exitCode: item.exitCode,
    stdout: decoder.decode(item.stdout),
    stderr: item.stderr,
  };
}

forEachTarget("workspace image", (target) => {
  let baseImage: string;
  let workspaceImage: string;
  let helperImage: string;
  let oldImage: string | undefined;
  let engine: E2eTarget["engine"] | undefined;

  beforeAll(async () => {
    engine = target.engine;
    const images = await targetImages(target);
    baseImage = images.base;
    helperImage = images.helper;
    workspaceImage = images.workspace;
  }, 2700000);

  afterAll(async () => {
    if (oldImage !== undefined && engine !== undefined) {
      const removed = await removeObject(engine, { kind: "image", name: oldImage });
      expect(removed.kind).toBe("success");
    }
  });

  test("IMG-2: each Manamurl program is below its directory", async () => {
    const names = ["node", "npm", "bun", "docker", "podman"];
    const script = [
      "for name in node npm bun docker podman; do",
      '  printf \'%s %s\\n\' "$name" "$(readlink -f "/usr/local/bin/$name")"',
      "done",
    ].join("\n");
    const result = await runIn(target.engine, baseImage, script);
    expect(result.exitCode).toBe(0);
    const lines = result.stdout.split("\n");
    for (const name of names) {
      const line = lines.find((text) => text.startsWith(`${name} `));
      expect(line).toBeDefined();
      const path = line?.slice(name.length + 1) ?? "";
      expect(path.startsWith("/opt/manamurl/")).toBe(true);
    }
  });

  test("IMG-2: the bundled programs use the bundled library", async () => {
    const execPath = await runIn(
      target.engine,
      baseImage,
      "/opt/manamurl/bin/node -p process.execPath",
    );
    expect(execPath.exitCode).toBe(0);
    expect(execPath.stdout.trim()).toBe("/opt/manamurl/bin/node");

    const debug = await runIn(
      target.engine,
      baseImage,
      "LD_DEBUG=libs /opt/manamurl/bin/node -p 1",
    );
    expect(debug.exitCode).toBe(0);
    const stderrLines = debug.stderr.split("\n");
    expect(
      stderrLines.some((line) => line.includes("calling init: /opt/manamurl/lib/libc.so.6")),
    ).toBe(true);
    expect(
      stderrLines.some((line) => line.includes("calling init:") && line.includes("/usr/lib/")),
    ).toBe(false);
  });

  test("IMG-2: the programs operate in an image with an older library", async () => {
    oldImage = `localhost/manamurl-e2e-${target.runId}:old-system`;
    const dockerfile = [
      `FROM ${baseImage} AS programs`,
      `FROM ${OLD_OS_IMAGE}`,
      "COPY --from=programs /opt/manamurl /opt/manamurl",
      "",
    ].join("\n");
    const context = makeTar([
      { path: "Dockerfile", mode: 0o644, contents: encoder.encode(dockerfile) },
    ]);
    const built = await changeEngine(target.engine, {
      args: ["build", "--tag", oldImage, "-"],
      stdin: context,
    });
    expect(built.kind).toBe("success");
    if (built.kind !== "success") {
      throw new Error(built.message);
    }
    expect(built.value.found).toBe(true);
    if (!built.value.found) {
      throw new Error("the engine gave no build result");
    }
    expect(built.value.item.exitCode).toBe(0);

    const commands = [
      "/opt/manamurl/bin/node --version",
      "/opt/manamurl/bin/tini --version",
      "/opt/manamurl/bin/docker --version",
      "/opt/manamurl/bin/podman --version",
      "/opt/manamurl/bin/docker-compose version",
    ];
    const script = [
      'check() { "$@" >/dev/null 2>&1; code=$?; printf \'%s %s\\n\' "$*" "$code"; }',
      ...commands.map((command) => `check ${command}`),
    ].join("\n");
    const result = await runIn(target.engine, oldImage, script);
    expect(result.exitCode).toBe(0);
    const codes = exitCodes(result.stdout);
    for (const command of commands) {
      expect(codes.get(command)).toBe(0);
    }
  });

  test("IMG-3: the image has the user of the agent", async () => {
    const identity = await runIn(target.engine, workspaceImage, "id");
    expect(identity.exitCode).toBe(0);
    expect(identity.stdout.trim()).toBe("uid=59000(agent) gid=59000(agent) groups=59000(agent)");
    const account = await runIn(target.engine, workspaceImage, "getent passwd agent");
    expect(account.exitCode).toBe(0);
    expect(account.stdout.trim().endsWith(":/home/agent:/bin/bash")).toBe(true);
    const owner = await runIn(target.engine, workspaceImage, "stat -c %u /workspace");
    expect(owner.exitCode).toBe(0);
    expect(owner.stdout.trim()).toBe("59000");
  });

  test("IMG-2: the two images have the files of Manamurl", async () => {
    const workspace = await runIn(target.engine, workspaceImage, "cat /opt/manamurl/version");
    expect(workspace.exitCode).toBe(0);
    expect(workspace.stdout.trim()).toBe(PRODUCT_VERSION);
    const helper = await runIn(target.engine, helperImage, "cat /opt/manamurl/version");
    expect(helper.exitCode).toBe(0);
    expect(helper.stdout.trim()).toBe(PRODUCT_VERSION);
  });

  test("IMG-21: a second call makes nothing", async () => {
    const commands: (readonly string[])[] = [];
    const observed: E2eTarget["engine"] = {
      ...target.engine,
      observe: (argv, timeLimitMs) => {
        commands.push(argv);
        target.engine.observe?.(argv, timeLimitMs);
      },
    };
    const second = await ensureWorkspaceImages(createImageBuilder(), {
      hostId: target.name,
      engine: observed,
      settings: targetBuildSettings(target),
      programs: productPrograms(),
      onProgress: () => {},
    });
    expect(second.kind).toBe("success");
    if (second.kind !== "success") {
      throw new Error(second.message);
    }
    expect({
      base: second.value.base,
      helper: second.value.helper,
      workspace: second.value.workspace,
    }).toEqual({ base: baseImage, helper: helperImage, workspace: workspaceImage });
    expect(second.value.built).toEqual([]);
    for (const argv of commands) {
      expect(argv).not.toContain("build");
    }
  });
});
