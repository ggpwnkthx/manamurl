import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { changeEngine, type EngineAccess } from "../../src/controller/engine-results/engine";
import { DEFAULT_OS_IMAGE } from "../../src/controller/images/pins";
import { makeTar } from "../../src/shared/tar";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";

const encoder = new TextEncoder();

function listBelow(root: string): string[] {
  const entries: string[] = [];
  const walk = (directory: string, prefix: string): void => {
    for (const child of readdirSync(directory, { withFileTypes: true })) {
      const relative = prefix === "" ? child.name : `${prefix}/${child.name}`;
      entries.push(child.isDirectory() ? `${relative}/` : relative);
      if (child.isDirectory()) {
        walk(join(directory, child.name), relative);
      }
    }
  };
  walk(root, "");
  return entries.sort();
}

type ChangeResult = Awaited<ReturnType<typeof changeEngine>>;

function requireFoundSuccess(result: ChangeResult) {
  expect(result.kind).toBe("success");
  if (result.kind !== "success" || !result.value.found) {
    throw new Error("the engine did not give a found success");
  }
  return result.value.item;
}

function requireDeniedMkdir(result: ChangeResult): void {
  expect(result.kind).not.toBe("success");
  if (result.kind === "success") {
    throw new Error("the blocked mkdir succeeded");
  }
  const stderr = result.externalText ?? "";
  expect(stderr.toLowerCase()).toContain("mkdir");
  // Podman reports the seccomp denial as EACCES ("Permission denied") on this host,
  // other engines report EPERM ("Operation not permitted"). Both are positive denial evidence.
  expect(stderr).toMatch(/Operation not permitted|Permission denied/);
}

function profileBytes(blockMkdir: boolean): Uint8Array {
  return encoder.encode(
    JSON.stringify({
      defaultAction: "SCMP_ACT_ALLOW",
      syscalls: blockMkdir ? [{ names: ["mkdir", "mkdirat"], action: "SCMP_ACT_ERRNO" }] : [],
    }),
  );
}

async function buildImage(target: E2eTarget, image: string): Promise<void> {
  const context = makeTar([
    {
      path: "Dockerfile",
      mode: 0o644,
      contents: encoder.encode(`FROM ${DEFAULT_OS_IMAGE}\nCOPY a.txt /a.txt\n`),
    },
    { path: "a.txt", mode: 0o644, contents: encoder.encode("manamurl\n") },
  ]);
  const built = await changeEngine(target.engine, {
    args: ["build", "--tag", image, "--label", "manamurl.managed=1", "-"],
    stdin: context,
  });
  const item = requireFoundSuccess(built);
  expect(item.exitCode).toBe(0);
}

async function runMkdir(
  engine: EngineAccess,
  image: string,
  blockMkdir: boolean,
): Promise<ChangeResult> {
  return await changeEngine(engine, {
    args: ["run", "--rm", "--security-opt", "seccomp=/dev/stdin", image, "mkdir", "/tmp/x"],
    stdin: profileBytes(blockMkdir),
  });
}

async function removeImage(target: E2eTarget, image: string): Promise<void> {
  const removed = await removeObject(target.engine, { kind: "image", name: image });
  expect(removed.kind).toBe("success");
}

forEachTarget("engine input", (target) => {
  test("TRN-6: the engine builds from standard input and applies the profile", async () => {
    const image = `localhost/manamurl-e2e-${target.runId}:input`;
    let failure: unknown;
    try {
      await buildImage(target, image);
      const read = await changeEngine(target.engine, {
        args: ["run", "--rm", image, "cat", "/a.txt"],
      });
      const readItem = requireFoundSuccess(read);
      expect(new TextDecoder().decode(readItem.stdout)).toBe("manamurl\n");

      const blocked = await runMkdir(target.engine, image, true);
      requireDeniedMkdir(blocked);
      const allowed = await runMkdir(target.engine, image, false);
      const allowedItem = requireFoundSuccess(allowed);
      expect(allowedItem.exitCode).toBe(0);
    } catch (error) {
      failure = error;
    } finally {
      await removeImage(target, image);
    }
    if (failure !== undefined) {
      throw failure;
    }
  });

  test("TRN-2: the controller leaves no file on the host outside the engine", async () => {
    const image = `localhost/manamurl-e2e-${target.runId}:files`;
    const before = { home: listBelow(target.home), temporary: listBelow(tmpdir()) };
    let failure: unknown;
    try {
      await buildImage(target, image);
      const blocked = await runMkdir(target.engine, image, true);
      requireDeniedMkdir(blocked);
      const allowed = await runMkdir(target.engine, image, false);
      const allowedItem = requireFoundSuccess(allowed);
      expect(allowedItem.exitCode).toBe(0);

      const after = { home: listBelow(target.home), temporary: listBelow(tmpdir()) };
      expect(after.home).toEqual(before.home);
      expect(after.temporary).toEqual(before.temporary);
    } catch (error) {
      failure = error;
    } finally {
      await removeImage(target, image);
    }
    if (failure !== undefined) {
      throw failure;
    }
  });
});
