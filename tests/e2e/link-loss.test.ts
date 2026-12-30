import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { type LinkStatus, requestChange } from "../../src/controller/transport/workspace-link";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import type { TerminalDetails } from "../../src/shared/link/schemas";
import { newOperationId } from "../../src/shared/records/identifiers";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { realEnvironment } from "../../src/testing/isolation";
import { type LinkedWorkspace, makeLinkedWorkspace } from "../../src/testing/linked-workspace";

const CHILD_PATH = resolve(import.meta.dir, "../../src/testing/fixtures/lifecycle/link-child.ts");

function recordOf(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} is not an object`);
  }
  return value as Record<string, unknown>;
}

async function containerId(workspace: LinkedWorkspace): Promise<string> {
  const inspected = await workspace.engine.inspect("container", workspace.main);
  if (inspected.kind !== "success") {
    throw new Error(inspected.message);
  }
  if (!inspected.value.found) {
    throw new Error(`the container ${workspace.main} is absent`);
  }
  const id = recordOf(inspected.value.item, "the container report").Id;
  if (typeof id !== "string") {
    throw new Error("the container report has no Id");
  }
  return id;
}

async function sleepProcessId(workspace: LinkedWorkspace): Promise<string> {
  const result = await workspace.exec(["pgrep", "-f", "sleep 1000"]);
  if (result.exitCode !== 0) {
    throw new Error(`pgrep failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

async function waitFor(
  condition: () => Promise<boolean>,
  label: string,
  timeoutMs: number,
): Promise<void> {
  const deadline = systemClock.now() + timeoutMs;
  for (;;) {
    if (await condition()) {
      return;
    }
    if (systemClock.now() >= deadline) {
      throw new Error(`not done in ${timeoutMs} ms: ${label}`);
    }
    await new Promise<void>((resolveWait) => {
      systemClock.after(50, () => resolveWait());
    });
  }
}

async function waitForOpenChild(
  child: Bun.Subprocess<"ignore", "pipe", "pipe">,
  timeoutMs: number,
): Promise<void> {
  const reader = child.stdout.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let cancel: (() => void) | undefined;
  try {
    await Promise.race([
      (async () => {
        for (;;) {
          const next = await reader.read();
          if (next.done) {
            const stderr = await new Response(child.stderr).text();
            throw new Error(`link-child ended before it printed open: ${stderr.slice(0, 1000)}`);
          }
          text += decoder.decode(next.value, { stream: true });
          if (text.split(/\r?\n/).includes("open")) {
            return;
          }
        }
      })(),
      new Promise<void>((_, reject) => {
        cancel = systemClock.after(timeoutMs, () => {
          reject(new Error(`link-child did not print open in ${timeoutMs} ms`));
        });
      }),
    ]);
  } finally {
    cancel?.();
    reader.releaseLock();
  }
}

function terminalGeneration(status: LinkStatus, terminal: string): number | undefined {
  const terminals = status.hello?.terminals;
  if (!Array.isArray(terminals)) {
    return undefined;
  }
  for (const entry of terminals) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    if (record.terminal === terminal && typeof record.generation === "number") {
      return record.generation;
    }
  }
  return undefined;
}

forEachTarget("link loss", (target: E2eTarget) => {
  let workspace: LinkedWorkspace | undefined;
  let terminal: TerminalDetails | undefined;

  const current = (): LinkedWorkspace => {
    if (workspace === undefined) {
      throw new Error("the linked workspace is not ready");
    }
    return workspace;
  };

  beforeAll(async () => {
    workspace = await makeLinkedWorkspace(target);
    const opened = await requestChange(
      workspace.link,
      "term.open",
      {
        terminal: "keeper",
        argv: ["sleep", "1000"],
        env: {},
        cwd: "/workspace",
        cols: 80,
        rows: 24,
      },
      newOperationId(systemIdSource, systemClock),
    );
    if (opened.kind !== "success") {
      throw new Error(opened.message);
    }
    terminal = opened.value as TerminalDetails;
  });

  afterAll(async () => {
    if (workspace !== undefined) {
      await workspace.cleanup();
      workspace = undefined;
    }
  });

  test("CMP-23: the workspace continues when the controller ends", async () => {
    const linked = current();
    const lines = await containerId(linked);
    const pid = await sleepProcessId(linked);
    const child = Bun.spawn(
      [process.execPath, CHILD_PATH, target.engine.program, linked.main, linked.controllerId],
      {
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        env: { ...process.env, ...realEnvironment },
      },
    );
    try {
      await waitForOpenChild(child, 20_000);
      child.kill("SIGKILL");
      await child.exited;
      expect(await containerId(linked)).toBe(lines);
      expect(await sleepProcessId(linked)).toBe(pid);
    } finally {
      if (child.exitCode === null) {
        child.kill("SIGKILL");
        await child.exited;
      }
    }
  });

  test("CMP-24: the same process runs after a new link", async () => {
    const linked = current();
    if (terminal === undefined) {
      throw new Error("the terminal is not open");
    }
    const generation = terminal.generation;
    const pid = await sleepProcessId(linked);
    const statuses: string[] = [];
    const remove = linked.link.onStatusChange((status) => {
      statuses.push(status.state);
    });
    try {
      const killed = await linked.exec(["pkill", "-KILL", "-f", "manamurl connect"]);
      expect(killed.exitCode).toBe(0);
      await waitFor(
        async () => {
          const down = statuses.indexOf("down");
          return down !== -1 && statuses.lastIndexOf("open") > down;
        },
        "the link open again",
        20_000,
      );
      expect(terminalGeneration(linked.link.status(), "keeper")).toBe(generation);
      expect(await sleepProcessId(linked)).toBe(pid);
    } finally {
      remove();
    }
  });

  test("CMP-27: the main container has the restart policy unless-stopped", async () => {
    const linked = current();
    const inspected = await linked.engine.inspect("container", linked.main);
    if (inspected.kind !== "success") {
      throw new Error(inspected.message);
    }
    if (!inspected.value.found) {
      throw new Error(`the container ${linked.main} is absent`);
    }
    const report = recordOf(inspected.value.item, "the container report");
    const hostConfig = recordOf(report.HostConfig, "HostConfig");
    const restartPolicy = recordOf(hostConfig.RestartPolicy, "RestartPolicy");
    expect(restartPolicy.Name).toBe("unless-stopped");
  });
});
