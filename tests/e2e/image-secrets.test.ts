import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, open, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGunzip } from "node:zlib";
import { type BuildSettings, baseImageDefinition } from "../../src/controller/images/base-image";
import { buildImage, type ImageDefinition } from "../../src/controller/images/build";
import { imageName } from "../../src/controller/images/image-name";
import { PINS } from "../../src/controller/images/pins";
import {
  helperImageDefinition,
  productPrograms,
  workspaceImageDefinition,
} from "../../src/controller/images/workspace-image";
import type { E2eTarget } from "../../src/testing/e2e-target";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";
import { runProgram } from "../../src/testing/run-program";
import { targetBuildSettings } from "../../src/testing/target-images";

const SECRET_LENGTH = 32;
const OVERLAP_BYTES = SECRET_LENGTH - 1;
const SAVE_TIME_LIMIT_MS = 280000;
const CONTROL_TEXT = "manamurl.test";

function randomSecret(): string {
  return randomBytes(16).toString("hex");
}

function countInText(text: string, needles: readonly string[]): number {
  let total = 0;
  for (const needle of needles) {
    let start = 0;
    while (start <= text.length - needle.length) {
      const index = text.indexOf(needle, start);
      if (index === -1) {
        break;
      }
      total++;
      start = index + 1;
    }
  }
  return total;
}

async function countInChunks(
  chunks: AsyncIterable<Uint8Array>,
  needles: readonly string[],
): Promise<number> {
  const encoded = needles.map((needle) => Buffer.from(needle, "utf8"));
  let pending = Buffer.alloc(0);
  let total = 0;
  for await (const chunk of chunks) {
    const next = Buffer.from(chunk);
    const window = Buffer.concat([pending, next]);
    for (const needle of encoded) {
      let start = 0;
      while (start <= window.length - needle.length) {
        const index = window.indexOf(needle, start);
        if (index === -1) {
          break;
        }
        if (index + needle.length > pending.length) {
          total++;
        }
        start = index + 1;
      }
    }
    pending =
      window.length > OVERLAP_BYTES
        ? Buffer.from(window.subarray(window.length - OVERLAP_BYTES))
        : Buffer.from(window);
  }
  return total;
}

async function countInFile(path: string, needles: readonly string[]): Promise<number> {
  const header = Buffer.alloc(2);
  const handle = await open(path, "r");
  let bytesRead = 0;
  try {
    const result = await handle.read(header, 0, 2, 0);
    bytesRead = result.bytesRead;
  } finally {
    await handle.close();
  }
  const isGzip = bytesRead === 2 && header[0] === 0x1f && header[1] === 0x8b;
  const source = createReadStream(path);
  const stream = isGzip ? source.pipe(createGunzip()) : source;
  try {
    return await countInChunks(stream as AsyncIterable<Uint8Array>, needles);
  } finally {
    source.destroy();
    if (isGzip) {
      stream.destroy();
    }
  }
}

async function filesBelow(directory: string): Promise<string[]> {
  const files: string[] = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await filesBelow(path)));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files.sort();
}

async function runEngine(
  target: E2eTarget,
  args: readonly string[],
  timeoutMs?: number,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const routeEnv = target.engine.route.env;
  const result = await runProgram([target.engine.program, ...args], {
    ...(routeEnv === undefined ? {} : { env: { ...routeEnv } }),
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  if (result.value.exitCode !== 0) {
    throw new Error(
      `engine command ${args.join(" ")} failed with exit code ${result.value.exitCode}: ${result.value.stderr}`,
    );
  }
  return result.value;
}

function withTestLabel(definition: ImageDefinition, runId: string): ImageDefinition {
  return {
    ...definition,
    labels: { ...definition.labels, [CONTROL_TEXT]: runId },
  };
}

forEachTarget("image secrets", (target) => {
  let engine: E2eTarget["engine"] | undefined;
  let workDirectory = "";
  let repositoryPath: string | undefined;
  let baseName: string | undefined;
  let helperName: string | undefined;
  let workspaceName: string | undefined;
  const builtNames: string[] = [];
  const secrets: string[] = [];
  let oldManamurlToken: string | undefined;
  let oldNpmToken: string | undefined;

  beforeAll(async () => {
    engine = target.engine;
    const envToken = randomSecret();
    const npmToken = randomSecret();
    const keysSecret = randomSecret();
    const repositorySecret = randomSecret();
    secrets.push(envToken, npmToken, keysSecret, repositorySecret);

    oldManamurlToken = process.env.MANAMURL_TEST_TOKEN;
    oldNpmToken = process.env.NPM_TOKEN;
    process.env.MANAMURL_TEST_TOKEN = envToken;
    process.env.NPM_TOKEN = npmToken;

    await writeFile(
      join(target.home, "config", "keys.json"),
      `${JSON.stringify({ token: keysSecret }, null, 2)}\n`,
    );

    const repository = await makeGitRepository({ "repository-secret.txt": repositorySecret });
    if (repository.kind !== "success") {
      throw new Error(repository.message);
    }
    repositoryPath = repository.value.path;

    workDirectory = await mkdtemp(join(tmpdir(), "manamurl-image-secrets-"));

    const settings: BuildSettings = targetBuildSettings(target);
    const baseDefinition = withTestLabel(baseImageDefinition(settings, PINS), target.runId);
    baseName = imageName(baseDefinition);
    const baseResult = await buildImage(target.engine, baseName, baseDefinition, {});
    if (baseResult.kind !== "success") {
      throw new Error(`${baseResult.message} ${baseResult.externalText ?? ""}`);
    }
    builtNames.push(baseName);

    const programs = productPrograms();
    const helperDefinition = withTestLabel(
      helperImageDefinition(baseName, programs, settings),
      target.runId,
    );
    helperName = imageName(helperDefinition);
    const helperResult = await buildImage(target.engine, helperName, helperDefinition, {});
    if (helperResult.kind !== "success") {
      throw new Error(helperResult.message);
    }
    builtNames.push(helperName);

    const workspaceDefinition = withTestLabel(
      workspaceImageDefinition(baseName, programs, settings),
      target.runId,
    );
    workspaceName = imageName(workspaceDefinition);
    const workspaceResult = await buildImage(target.engine, workspaceName, workspaceDefinition, {});
    if (workspaceResult.kind !== "success") {
      throw new Error(workspaceResult.message);
    }
    builtNames.push(workspaceName);
  });

  test("IMG-5 IMG-6: no known secret is in an image", async () => {
    const images = [
      { type: "base", name: baseName },
      { type: "helper", name: helperName },
      { type: "workspace", name: workspaceName },
    ];
    for (const image of images) {
      if (image.name === undefined) {
        throw new Error(`the ${image.type} image was not built`);
      }

      const inspect = await runEngine(target, ["image", "inspect", image.name]);
      expect(countInText(inspect.stdout, secrets)).toBe(0);

      const history = await runEngine(target, [
        "history",
        "--no-trunc",
        "--format",
        "json",
        image.name,
      ]);
      expect(countInText(history.stdout, secrets)).toBe(0);

      const archive = join(workDirectory, `${image.type}.tar`);
      await runEngine(target, ["save", "--output", archive, image.name], SAVE_TIME_LIMIT_MS);

      const unpacked = join(workDirectory, `unpacked-${image.type}`);
      await mkdir(unpacked, { recursive: true });
      const untar = await runProgram(["tar", "-xf", archive, "-C", unpacked]);
      if (untar.kind !== "success") {
        throw new Error(untar.message);
      }
      if (untar.value.exitCode !== 0) {
        throw new Error(`tar -xf failed: ${untar.value.stderr}`);
      }

      let secretHits = 0;
      let controlHits = 0;
      for (const file of await filesBelow(unpacked)) {
        secretHits += await countInFile(file, secrets);
        controlHits += await countInFile(file, [CONTROL_TEXT]);
      }
      expect(secretHits).toBe(0);
      expect(controlHits).toBeGreaterThan(0);
    }
  });

  afterAll(async () => {
    const failures: string[] = [];
    if (engine !== undefined) {
      for (const name of [...builtNames].reverse()) {
        const routeEnv = engine.route.env;
        const result = await runProgram([engine.program, "image", "rm", name], {
          ...(routeEnv === undefined ? {} : { env: { ...routeEnv } }),
        });
        if (result.kind !== "success") {
          failures.push(`could not remove image ${name}: ${result.message}`);
        } else if (result.value.exitCode !== 0) {
          failures.push(
            `could not remove image ${name}: exit code ${result.value.exitCode}: ${result.value.stderr}`,
          );
        }
      }
    }
    if (workDirectory !== "") {
      await rm(workDirectory, { recursive: true, force: true });
    }
    if (repositoryPath !== undefined) {
      await rm(repositoryPath, { recursive: true, force: true });
    }
    if (oldManamurlToken === undefined) {
      delete process.env.MANAMURL_TEST_TOKEN;
    } else {
      process.env.MANAMURL_TEST_TOKEN = oldManamurlToken;
    }
    if (oldNpmToken === undefined) {
      delete process.env.NPM_TOKEN;
    } else {
      process.env.NPM_TOKEN = oldNpmToken;
    }
    if (failures.length > 0) {
      throw new Error(failures.join("; "));
    }
  });
});
