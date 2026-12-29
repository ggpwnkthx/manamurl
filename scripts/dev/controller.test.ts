import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { hostKind } from "../../src/shared/records/hosts";
import { projectKind, workspaceKind } from "../../src/shared/records/projects";

const SCRIPT = join(import.meta.dir, "controller.ts");

async function readFirstLine(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes("\n")) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text.split("\n")[0] ?? "";
}

async function waitForReady(child: Bun.Subprocess<"pipe", "pipe", "pipe">): Promise<string> {
  let cancel = () => {};
  const timeout = new Promise<never>((_, reject) => {
    cancel = systemClock.after(10_000, () => {
      reject(new Error("The script did not print READY."));
    });
  });
  try {
    return await Promise.race([readFirstLine(child.stdout), timeout]);
  } finally {
    cancel();
  }
}

test("CMP-1: the records of host, project and workspace stay after a restart", async () => {
  const home = mkdtempSync(join(tmpdir(), "manamurl-controller-"));
  const child = Bun.spawn(["bun", SCRIPT, "--seed"], {
    env: { ...process.env, MANAMURL_HOME: home },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  let controller: Controller | undefined;
  try {
    const ready = await waitForReady(child);
    expect(ready).toBe(`READY ${child.pid}`);

    child.kill("SIGKILL");
    await child.exited;

    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: systemClock,
      ids: systemIdSource,
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      throw new Error(started.message);
    }
    controller = started.value;

    expect(controller.store.list(hostKind).map((record) => record.value.id)).toEqual([
      "aaaaaaaaaa",
      "local",
    ]);
    expect(controller.store.list(projectKind).map((record) => record.value.id)).toEqual([
      "bbbbbbbbbb",
    ]);
    expect(controller.store.list(workspaceKind).map((record) => record.value.id)).toEqual([
      "cccccccccc",
    ]);
  } finally {
    if (controller !== undefined) {
      await controller.stop();
    }
    if (child.exitCode === null) {
      child.kill("SIGKILL");
      await child.exited;
    }
    rmSync(home, { recursive: true, force: true });
  }
});

test("CMP-1: a failed start exits with 1", async () => {
  const parent = mkdtempSync(join(tmpdir(), "manamurl-controller-fail-"));
  const homeFile = join(parent, "home");
  writeFileSync(homeFile, "not a directory\n");
  const child = Bun.spawn(["bun", SCRIPT], {
    env: { ...process.env, MANAMURL_HOME: homeFile },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  try {
    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(exitCode).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).not.toBe("");
  } finally {
    if (child.exitCode === null) {
      child.kill("SIGKILL");
      await child.exited;
    }
    rmSync(parent, { recursive: true, force: true });
  }
});
