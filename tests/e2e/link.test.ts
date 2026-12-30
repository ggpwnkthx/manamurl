import { afterAll, beforeAll, expect, test } from "bun:test";
import { readdirSync, readFileSync, readlinkSync } from "node:fs";
import {
  type LinkStatus,
  requestChange,
  workspaceLink,
} from "../../src/controller/transport/workspace-link";
import { WorkspaceStatus } from "../../src/controller/transport/workspace-status";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import type { TerminalDetails } from "../../src/shared/link/schemas";
import type { StateEventData } from "../../src/shared/link/state-event";
import { newOperationId } from "../../src/shared/records/identifiers";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { realEnvironment } from "../../src/testing/isolation";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

type PortLines = { tcp: string[]; tcp6: string[] };

function parseListening(text: string, inodes?: ReadonlySet<string>): string[] {
  const lines: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") {
      continue;
    }
    const fields = line.split(/\s+/);
    if (fields.length < 10 || fields[3] !== "0A") {
      continue;
    }
    const inode = fields[9];
    if (inode === undefined) {
      continue;
    }
    if (inodes !== undefined && !inodes.has(inode)) {
      continue;
    }
    lines.push(fields.slice(1).join(" "));
  }
  return lines.sort();
}

function processTree(root: number): Set<number> {
  const children = new Map<number, number[]>();
  let names: string[];
  try {
    names = readdirSync("/proc");
  } catch {
    return new Set([root]);
  }
  for (const name of names) {
    if (!/^\d+$/.test(name)) {
      continue;
    }
    const pid = Number(name);
    let status: string;
    try {
      status = readFileSync(`/proc/${name}/status`, "utf8");
    } catch {
      continue;
    }
    const match = /^PPid:\s+(\d+)/m.exec(status);
    if (match === null || match[1] === undefined) {
      continue;
    }
    const ppid = Number(match[1]);
    const list = children.get(ppid);
    if (list === undefined) {
      children.set(ppid, [pid]);
    } else {
      list.push(pid);
    }
  }
  const result = new Set<number>();
  const queue = [root];
  while (queue.length > 0) {
    const pid = queue.shift();
    if (pid === undefined || result.has(pid)) {
      continue;
    }
    result.add(pid);
    for (const child of children.get(pid) ?? []) {
      queue.push(child);
    }
  }
  return result;
}

function socketInodes(): Set<string> {
  const inodes = new Set<string>();
  for (const pid of processTree(process.pid)) {
    let entries: string[];
    try {
      entries = readdirSync(`/proc/${pid}/fd`);
    } catch {
      continue;
    }
    for (const entry of entries) {
      try {
        const target = readlinkSync(`/proc/${pid}/fd/${entry}`);
        const match = /^socket:\[(\d+)\]$/.exec(target);
        if (match !== null && match[1] !== undefined) {
          inodes.add(match[1]);
        }
      } catch (error) {
        void error;
      }
    }
  }
  return inodes;
}

function hostPorts(): PortLines {
  const inodes = socketInodes();
  return {
    tcp: parseListening(readFileSync("/proc/net/tcp", "utf8"), inodes),
    tcp6: parseListening(readFileSync("/proc/net/tcp6", "utf8"), inodes),
  };
}

async function containerPorts(workspace: TestWorkspace): Promise<PortLines> {
  const tcp = await workspace.exec(["cat", "/proc/net/tcp"]);
  const tcp6 = await workspace.exec(["cat", "/proc/net/tcp6"]);
  expect(tcp.exitCode).toBe(0);
  expect(tcp6.exitCode).toBe(0);
  return { tcp: parseListening(tcp.stdout), tcp6: parseListening(tcp6.stdout) };
}

async function hostProcessList(): Promise<string[]> {
  const child = Bun.spawn(["ps", "-eo", "pid=,args="], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...realEnvironment },
  });
  const [code, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
  expect(code).toBe(0);
  return stdout.split("\n");
}

function processIdOf(line: string): number | undefined {
  const match = /^\s*(\d+)\s/.exec(line);
  if (match === null || match[1] === undefined) {
    return undefined;
  }
  const pid = Number(match[1]);
  return Number.isInteger(pid) ? pid : undefined;
}

async function containerStartedAt(workspace: TestWorkspace): Promise<string> {
  const inspected = await workspace.engine.inspect("container", workspace.name);
  if (inspected.kind !== "success") {
    throw new Error(inspected.message);
  }
  if (!inspected.value.found) {
    throw new Error(`the container ${workspace.name} is absent`);
  }
  const raw = inspected.value.item;
  if (typeof raw !== "object" || raw === null || !("State" in raw)) {
    throw new Error("the container report has no State");
  }
  const state = raw.State;
  if (typeof state !== "object" || state === null || !("StartedAt" in state)) {
    throw new Error("the container report has no State.StartedAt");
  }
  const value = state.StartedAt;
  if (typeof value !== "string") {
    throw new Error("State.StartedAt is not a string");
  }
  return value;
}

async function waitForCondition(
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
    await new Promise<void>((resolve) => {
      systemClock.after(50, () => resolve());
    });
  }
}

forEachTarget("link", (target: E2eTarget) => {
  let workspace: TestWorkspace | undefined;

  const current = (): TestWorkspace => {
    if (workspace === undefined) {
      throw new Error("the test workspace is not ready");
    }
    return workspace;
  };

  beforeAll(async () => {
    workspace = await makeTestWorkspace(target);
  });

  afterAll(async () => {
    const finished = workspace;
    workspace = undefined;
    if (finished !== undefined) {
      await finished.cleanup();
    }
  });

  test("TRN-27 TRN-28 CMP-18: the link is an exec process without a port", async () => {
    const started = current();
    const beforeHost = hostPorts();
    const beforeContainer = await containerPorts(started);
    const expectedLine = `exec -i ${started.name} /opt/manamurl/bin/manamurl connect`;
    const link = workspaceLink(started.engine, started.name, started.name, {
      clock: target.engine.clock,
    });
    try {
      link.start();
      await waitForCondition(
        async () => {
          const state = link.status().state;
          return state === "open" || state === "down";
        },
        "the link status",
        30_000,
      );
      const status = link.status();
      if (status.state !== "open") {
        throw new Error(`the link did not open: ${status.cause ?? status.state}`);
      }
      expect(status.hello?.instance).toHaveLength(32);

      await waitForCondition(
        async () => (await hostProcessList()).some((line) => line.includes(expectedLine)),
        "the exec process in ps",
        10_000,
      );

      const afterHost = hostPorts();
      const afterContainer = await containerPorts(started);
      expect(afterHost).toEqual(beforeHost);
      expect(afterContainer).toEqual(beforeContainer);
    } finally {
      link.close();
    }
    await waitForCondition(
      async () => !(await hostProcessList()).some((line) => line.includes(expectedLine)),
      "the end of the exec process",
      5_000,
    );
  });

  test("CMP-5 CMP-6: a terminal works through the link", async () => {
    const started = current();
    const link = workspaceLink(started.engine, started.name, started.name, {
      clock: target.engine.clock,
    });
    let terminal: string | undefined;
    try {
      link.start();
      await waitForCondition(async () => link.status().state === "open", "the open link", 30_000);
      terminal = "link-term";
      const opened = await requestChange(
        link,
        "term.open",
        {
          terminal,
          argv: ["bash"],
          env: {},
          cwd: "/workspace",
          cols: 100,
          rows: 30,
        },
        newOperationId(systemIdSource, systemClock),
      );
      expect(opened.kind).toBe("success");
      if (opened.kind !== "success") {
        throw new Error(opened.message);
      }
      const details = opened.value as TerminalDetails;
      const decoder = new TextDecoder();
      let output = "";
      const client = {
        onScreen(screen: string): void {
          output += screen;
        },
        onOutput(bytes: Uint8Array): void {
          output += decoder.decode(bytes, { stream: true });
        },
        onLinkClosed(): void {},
        onTerminalEnded(): void {},
      };
      const attached = await link.terminals.attach(
        link,
        { id: terminal, generation: details.generation },
        client,
      );
      expect(attached.kind).toBe("success");
      if (attached.kind !== "success") {
        throw new Error(attached.message);
      }
      attached.value.input(new TextEncoder().encode("id; ps -o comm= -p $PPID\n"));
      await waitForCondition(
        async () =>
          output.includes("uid=59000(agent)") &&
          output.split("\n").some((line) => line.trim() === "manamurl"),
        "the terminal answer",
        10_000,
      );
      await attached.value.detach();
    } finally {
      if (terminal !== undefined) {
        await requestChange(
          link,
          "term.close",
          { terminal },
          newOperationId(systemIdSource, systemClock),
        );
      }
      link.close();
    }
  });

  test("CMP-7: a new listener and a new terminal reach the controller", async () => {
    const started = current();
    const status = new WorkspaceStatus();
    const link = workspaceLink(started.engine, started.name, started.name, {
      clock: target.engine.clock,
      onEvent(name, data) {
        status.apply(name, (data as StateEventData).changes);
      },
    });
    let terminal: string | undefined;
    let terminalClosed = false;
    try {
      link.start();
      await waitForCondition(async () => link.status().state === "open", "the open link", 30_000);
      const hello = link.status().hello;
      if (hello === undefined) {
        throw new Error("the open link has no hello answer");
      }
      status.baseline(hello);
      terminal = "web";
      const opened = await requestChange(
        link,
        "term.open",
        {
          terminal,
          argv: ["python3", "-m", "http.server", "8123"],
          env: {},
          cwd: "/workspace",
          cols: 100,
          rows: 30,
        },
        newOperationId(systemIdSource, systemClock),
      );
      expect(opened.kind).toBe("success");
      if (opened.kind !== "success") {
        throw new Error(opened.message);
      }
      await waitForCondition(
        async () => {
          const view = status.view();
          if (view === undefined || !view.ports.found) {
            return false;
          }
          return (
            view.terminals.some((entry) => entry.terminal === "web") &&
            view.ports.item.includes(8123)
          );
        },
        "the new terminal and port",
        10_000,
      );
      const closed = await requestChange(
        link,
        "term.close",
        { terminal },
        newOperationId(systemIdSource, systemClock),
      );
      expect(closed.kind).toBe("success");
      terminalClosed = true;
      await waitForCondition(
        async () => {
          const view = status.view();
          if (view === undefined || !view.ports.found) {
            return false;
          }
          return (
            !view.terminals.some((entry) => entry.terminal === "web") &&
            !view.ports.item.includes(8123)
          );
        },
        "the removed terminal and port",
        10_000,
      );
    } finally {
      if (terminal !== undefined && !terminalClosed) {
        await requestChange(
          link,
          "term.close",
          { terminal },
          newOperationId(systemIdSource, systemClock),
        );
      }
      link.close();
    }
  });

  test("TRN-34: the link comes back after its process ends", async () => {
    const started = current();
    const expectedLine = `exec -i ${started.name} /opt/manamurl/bin/manamurl connect`;
    const statuses: LinkStatus[] = [];
    const link = workspaceLink(started.engine, started.name, started.name, {
      clock: target.engine.clock,
      onStatus(status) {
        statuses.push(status);
      },
    });
    try {
      link.start();
      await waitForCondition(async () => link.status().state === "open", "the open link", 30_000);
      const instance = link.status().hello?.instance;
      expect(instance).toHaveLength(32);
      const startedAtBefore = await containerStartedAt(started);
      await waitForCondition(
        async () => (await hostProcessList()).some((line) => line.includes(expectedLine)),
        "the exec process in ps",
        10_000,
      );
      const beforeEventCount = statuses.length;
      const line = (await hostProcessList()).find((entry) => entry.includes(expectedLine));
      if (line === undefined) {
        throw new Error("the exec process is not in ps");
      }
      const pid = processIdOf(line);
      if (pid === undefined) {
        throw new Error(`the exec process line has no pid: ${line}`);
      }
      process.kill(pid, "SIGKILL");
      await waitForCondition(
        async () => {
          if (link.status().state !== "open") {
            return false;
          }
          const after = statuses.slice(beforeEventCount).map((status) => status.state);
          const downIndex = after.indexOf("down");
          return downIndex !== -1 && after.lastIndexOf("open") > downIndex;
        },
        "the link open again",
        10_000,
      );
      expect(link.status().hello?.instance).toBe(instance);
      const startedAtAfter = await containerStartedAt(started);
      expect(startedAtAfter).toBe(startedAtBefore);
    } finally {
      link.close();
    }
  });
});
