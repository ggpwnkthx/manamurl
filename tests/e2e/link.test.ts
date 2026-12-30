import { afterAll, beforeAll, expect, test } from "bun:test";
import { readdirSync, readFileSync, readlinkSync } from "node:fs";
import { workspaceLink } from "../../src/controller/transport/workspace-link";
import { systemClock } from "../../src/shared/clock";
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
  const child = Bun.spawn(["ps", "-eo", "args"], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...realEnvironment },
  });
  const [code, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
  expect(code).toBe(0);
  return stdout.split("\n");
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
    const link = workspaceLink(started.engine, started.name, {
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
});
