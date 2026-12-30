import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openHostStream } from "../../src/controller/transport/host-command";
import type { TerminalClient } from "../../src/controller/transport/terminal-clients";
import { requestChange, WorkspaceLink } from "../../src/controller/transport/workspace-link";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import type { TerminalDetails } from "../../src/shared/link/schemas";
import type { Outcome } from "../../src/shared/outcome";
import { newOperationId } from "../../src/shared/records/identifiers";
import type { E2eTarget } from "../../src/testing/e2e-target";
import {
  defaultScript,
  startTestSupervisor,
  type TestSupervisor,
} from "../../src/testing/test-supervisor";
import { startTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

type DemoState = {
  target: E2eTarget;
  home: string;
  links: WorkspaceLink[];
  supervisors: TestSupervisor[];
  workspace?: TestWorkspace;
};

type ScreenClient = {
  client: TerminalClient;
  text(): string;
};

function makeRunId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function outcomeMessage(result: Outcome<unknown, string>): string {
  switch (result.kind) {
    case "success":
      return "";
    case "failure":
      return `${result.reason}: ${result.message}`;
    case "unknown":
      return `${result.cause}: ${result.message}`;
    default:
      return assertNever(result);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, () => resolve());
  });
}

async function waitFor(
  condition: () => Promise<boolean> | boolean,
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
    await sleep(20);
  }
}

function fail(step: number, message: string): never {
  throw new Error(`STEP ${step}: ${message}`);
}

function screenClient(): ScreenClient {
  const decoder = new TextDecoder();
  let screen = "";
  return {
    client: {
      onScreen(value: string): void {
        screen = value;
      },
      onOutput(bytes: Uint8Array): void {
        screen += decoder.decode(bytes, { stream: true });
      },
      onLinkClosed(): void {},
      onTerminalEnded(): void {},
    },
    text(): string {
      return screen;
    },
  };
}

async function processList(): Promise<string[]> {
  const child = Bun.spawn(["ps", "-eo", "pid=,args="], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env },
  });
  const [code, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
  if (code !== 0) {
    throw new Error(`ps exited with ${code}`);
  }
  return stdout.split("\n");
}

function execLine(workspaceName: string): string {
  return `exec -i ${workspaceName} /opt/manamurl/bin/manamurl connect`;
}

async function execPids(workspaceName: string): Promise<number[]> {
  const expected = execLine(workspaceName);
  const pids: number[] = [];
  for (const line of await processList()) {
    if (!line.includes(expected)) {
      continue;
    }
    const match = /^\s*(\d+)\s/.exec(line);
    if (match === null || match[1] === undefined) {
      continue;
    }
    const pid = Number(match[1]);
    if (Number.isInteger(pid)) {
      pids.push(pid);
    }
  }
  return pids;
}

async function clearExecProcesses(workspaceName: string): Promise<void> {
  const deadline = systemClock.now() + 5000;
  for (;;) {
    const pids = await execPids(workspaceName);
    if (pids.length === 0) {
      return;
    }
    for (const pid of pids) {
      try {
        process.kill(pid, "SIGKILL");
      } catch (error) {
        void error;
      }
    }
    if (systemClock.now() >= deadline) {
      throw new Error(`the exec -i process of ${workspaceName} stays after cleanup`);
    }
    await sleep(50);
  }
}

async function cleanUp(state: DemoState): Promise<void> {
  for (const link of state.links) {
    try {
      link.close();
    } catch (error) {
      console.error(`link cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
  }
  for (const supervisor of state.supervisors) {
    try {
      await supervisor.stop();
    } catch (error) {
      console.error(`supervisor cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
  }
  if (state.workspace !== undefined) {
    const workspace = state.workspace;
    try {
      await workspace.cleanup();
    } catch (error) {
      console.error(`workspace cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
    try {
      await clearExecProcesses(workspace.name);
    } catch (error) {
      console.error(`exec cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
  }
  rmSync(state.home, { recursive: true, force: true });
}

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s5-"));
  const runId = makeRunId();
  const target: E2eTarget = {
    name: "podman@local",
    engine: {
      kind: "podman",
      program: "podman",
      route: { kind: "local" },
      clock: systemClock,
    },
    home,
    settings: {},
    runId,
    async cleanup() {},
  };
  const state: DemoState = { target, home, links: [], supervisors: [] };
  let passed = false;
  try {
    const started = await startTestWorkspace(target);
    state.workspace = started.workspace;
    state.links.push(started.link);
    if (started.result.kind !== "success") {
      fail(1, `startTestWorkspace failed: ${outcomeMessage(started.result)}`);
    }
    const hello = started.link.status().hello;
    if (hello === undefined) {
      fail(1, "the open link has no hello answer");
    }
    console.log(`protocol ${JSON.stringify(hello.protocol)}`);
    console.log(`instance ${hello.instance}`);
    console.log(`supports ${JSON.stringify(hello.supports)}`);
    console.log(`needs ${JSON.stringify(hello.needs)}`);
    console.log("STEP 1 OK: the link opened and gave its hello answer");

    const firstAudit = started.audits[0];
    if (firstAudit === undefined) {
      fail(2, "the startup made no audit result");
    }
    const checks = firstAudit.containers.flatMap((container) => container.checks);
    for (const id of ["kernel-capabilities", "kernel-no-new-privileges", "kernel-seccomp"]) {
      const check = checks.find((entry) => entry.id === id);
      if (check === undefined) {
        fail(2, `the audit has no check ${id}`);
      }
      console.log(`${check.id}: ${check.state} ${check.found}`);
      if (check.state !== "ok") {
        fail(2, `${id} is ${check.state} and not ok`);
      }
    }
    console.log("STEP 2 OK: the kernel checks are ok");

    const link = started.link;
    const terminal = "demo-bash";
    const opened = await requestChange(
      link,
      "term.open",
      {
        terminal,
        argv: ["bash"],
        env: {},
        cwd: "/workspace",
        cols: 120,
        rows: 40,
      },
      newOperationId(systemIdSource, systemClock),
    );
    if (opened.kind !== "success") {
      fail(3, `term.open failed: ${outcomeMessage(opened)}`);
    }
    const details = opened.value as TerminalDetails;
    const first = screenClient();
    const attached = await link.terminals.attach(
      link,
      { id: terminal, generation: details.generation },
      first.client,
    );
    if (attached.kind !== "success") {
      fail(3, `term.attach failed: ${outcomeMessage(attached)}`);
    }
    attached.value.input(
      new TextEncoder().encode(
        "id\ntouch /usr/x\ncurl --fail --max-time 3 http://169.254.169.254/\n",
      ),
    );
    await waitFor(
      () =>
        first.text().includes("uid=59000") &&
        first.text().includes("Read-only file system") &&
        first.text().includes("curl: ("),
      "the terminal answers",
      20_000,
    );
    console.log(first.text());
    await attached.value.detach();
    console.log("STEP 3 OK: the terminal runs commands as uid 59000 in the workspace");
    if (first.text() === "") {
      fail(3, "the terminal screen is empty");
    }

    const pids = await execPids(started.workspace.name);
    if (pids.length === 0) {
      fail(4, "the host has no exec -i process of the workspace link");
    }
    for (const pid of pids) {
      process.kill(pid, "SIGKILL");
    }
    const states: string[] = [];
    let sawDown = false;
    const deadline = systemClock.now() + 15_000;
    for (;;) {
      const current = link.status().state;
      if (!sawDown) {
        if (current === "down") {
          sawDown = true;
          states.push("down");
          console.log("link state down");
        }
      } else if (states[states.length - 1] !== current) {
        states.push(current);
        console.log(`link state ${current}`);
        if (current === "open") {
          break;
        }
      }
      if (systemClock.now() >= deadline) {
        fail(4, `the link did not go down and open again: saw ${states.join(", ")}`);
      }
      await sleep(5);
    }
    const downIndex = states.indexOf("down");
    const openingIndex = states.indexOf("opening");
    const openIndex = states.indexOf("open");
    if (downIndex === -1 || openingIndex <= downIndex || openIndex <= openingIndex) {
      fail(4, `the link states are ${states.join(", ")} and not down, opening, open`);
    }
    const second = screenClient();
    const reattached = await link.terminals.attach(
      link,
      { id: terminal, generation: details.generation },
      second.client,
    );
    if (reattached.kind !== "success") {
      fail(4, `the second term.attach failed: ${outcomeMessage(reattached)}`);
    }
    console.log(second.text());
    if (!second.text().includes("uid=59000")) {
      fail(4, "the reattached terminal has no uid=59000 output");
    }
    if (!second.text().includes("Read-only file system") || !second.text().includes("curl: (")) {
      fail(4, "the reattached terminal does not have the output of step 3");
    }
    await reattached.value.detach();
    console.log("STEP 4 OK: the link comes back and the terminal keeps its output");

    const script = defaultScript({ protocol: 9 });
    const supervisor = await startTestSupervisor(script);
    state.supervisors.push(supervisor);
    const refusedLink = new WorkspaceLink({
      controllerId: systemIdSource.randomId(32),
      open: () => openHostStream(target.engine.route, supervisor.argv),
      clock: systemClock,
    });
    state.links.push(refusedLink);
    refusedLink.start();
    await waitFor(() => refusedLink.status().state === "refused", "the refused link", 10_000);
    const refused = refusedLink.status();
    console.log(`link state ${refused.state}`);
    console.log(`cause ${refused.cause ?? ""}`);
    if (refused.state !== "refused") {
      fail(5, `the link state is ${refused.state} and not refused`);
    }
    if (refused.cause === undefined || !refused.cause.includes("Start the workspace again")) {
      fail(5, `the refusal cause is ${refused.cause ?? "absent"}`);
    }
    refusedLink.close();
    console.log("STEP 5 OK: a supervisor with protocol 9 is refused with its cause");
    console.log("M2-S5 DEMO PASSED");
    passed = true;
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  } finally {
    await cleanUp(state);
    if (!passed && process.exitCode === undefined) {
      process.exitCode = 1;
    }
  }
}

await main();
