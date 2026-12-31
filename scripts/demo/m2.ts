import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import type { Controller } from "../../src/controller/components/start-controller";
import { readLastAudit } from "../../src/controller/containers/audit-record";
import type { HostEngine, ProgramResult } from "../../src/controller/containers/host-engine";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import type { ObjectKind } from "../../src/controller/engine-results/classify";
import {
  changeEngine,
  type EngineAccess,
  readHostProgram,
} from "../../src/controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import {
  createWorkspace,
  makeWorkspaceRecord,
} from "../../src/controller/lifecycle/create-workspace";
import { continueInterruptedStarts } from "../../src/controller/lifecycle/interrupted-start";
import { restartWorkspace } from "../../src/controller/lifecycle/restart";
import type { LifecycleHost } from "../../src/controller/lifecycle/start";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { requestSupervisorReport } from "../../src/controller/transport/supervisor-report";
import type { TerminalClient } from "../../src/controller/transport/terminal-clients";
import { requestChange } from "../../src/controller/transport/workspace-link";
import { systemClock } from "../../src/shared/clock";
import type { TerminalDetails } from "../../src/shared/link/schemas";
import { outsideText, stripControlCharacters } from "../../src/shared/outside-text";
import { newOperationId } from "../../src/shared/records/identifiers";
import { workspaceKind } from "../../src/shared/records/projects";
import { failedStartKind } from "../../src/shared/records/runs";
import { makeGitRepository } from "../../src/testing/git-repository";
import { openDemoController } from "../dev/demo-controller";

const TASK_PROMPT = "M2 demonstration task";
const WAIT_LIMIT_MS = 60000;
const STATE_POLL_MS = 10;
const CHECKOUT_LIMIT_MS = 30000;
const CONTROLLER_SCRIPT = join(import.meta.dir, "..", "dev", "demo-controller.ts");
const PERMITTED_URL = process.env.MANAMURL_DEMO_URL ?? "https://registry.npmjs.org/";
const OTHER_WORKSPACE_ID = "demoa1b2c3";
const OTHER_PROJECT_ID = "demoz9y8x7";
const OTHER_CONTAINER = "manamurl-demo-other-controller";

const AGENT: AgentCommands = {
  first: (text) => ["/home/agent/test-agent.sh", text],
  resume: () => ["/home/agent/test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

const LOCAL_ENGINE: EngineAccess = {
  kind: "podman",
  program: "podman",
  route: { kind: "local" },
  clock: systemClock,
};

type ScreenClient = { client: TerminalClient; text(): string };

type DemoState = {
  home: string;
  repository?: string;
  projectId?: string;
  workspaceIds: string[];
  controllers: Set<Controller>;
  child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
  otherContainer: boolean;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function outcomeMessage(result: {
  kind: string;
  reason?: string;
  cause?: string;
  message?: string;
}): string {
  if (result.kind === "success") {
    return "";
  }
  if (result.kind === "failure") {
    return `${result.reason ?? "failure"}: ${result.message ?? ""}`;
  }
  return `${result.cause ?? "unknown"}: ${result.message ?? ""}`;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, () => resolve());
  });
}

function fail(step: number, message: string): never {
  throw new StepError(step, message);
}

class StepError extends Error {
  readonly step: number;
  constructor(step: number, message: string) {
    super(message);
    this.step = step;
  }
}

async function waitFor(
  condition: () => boolean | Promise<boolean>,
  what: string,
  limitMs: number = WAIT_LIMIT_MS,
): Promise<void> {
  const deadline = systemClock.now() + limitMs;
  for (;;) {
    if (await condition()) {
      return;
    }
    if (systemClock.now() > deadline) {
      throw new Error(`${what} did not happen in ${limitMs} ms`);
    }
    await wait(STATE_POLL_MS);
  }
}

function cleanServiceText(text: string): string {
  return stripControlCharacters(outsideText(text, "service")).slice(0, 8000);
}

function shellQuote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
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

function hostOf(controller: Controller, step: number): LifecycleHost {
  const result = controller.lifecycle.hostOf(LOCAL_HOST_ID);
  if (result.kind !== "success") {
    fail(step, `hostOf failed: ${outcomeMessage(result)}`);
  }
  return result.value;
}

async function hostRun(engine: HostEngine, args: string[]): Promise<ProgramResult> {
  const result = await engine.run(args);
  if (result.kind !== "success") {
    throw new Error(`${result.kind}: ${result.message}`);
  }
  return result.value;
}

async function execInMain(
  engine: HostEngine,
  workspaceId: string,
  argv: string[],
): Promise<ProgramResult> {
  const names = workspaceNames(workspaceId);
  return await hostRun(engine, ["exec", names.main, ...argv]);
}

async function requireExec(
  engine: HostEngine,
  workspaceId: string,
  argv: string[],
): Promise<string> {
  const result = await execInMain(engine, workspaceId, argv);
  if (result.exitCode !== 0) {
    throw new Error(`exec ${argv.join(" ")} exited ${result.exitCode}: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

async function engineRun(engine: EngineAccess, args: string[]): Promise<ProgramResult> {
  const child = Bun.spawn([engine.program, ...args], {
    env: { ...process.env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { exitCode: code, stdout, stderr };
}

async function linesOf(engine: EngineAccess, args: string[]): Promise<string[]> {
  const output = await engineRun(engine, args);
  return output.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

async function removeKind(engine: EngineAccess, kind: ObjectKind, name: string): Promise<void> {
  const args =
    kind === "container"
      ? ["rm", "--force", name]
      : kind === "volume"
        ? ["volume", "rm", "--force", name]
        : kind === "network"
          ? ["network", "rm", "--force", name]
          : ["rmi", "--force", name];
  await changeEngine(engine, { args });
}

async function removeOwnedByLabels(engine: EngineAccess, projectId: string): Promise<void> {
  const filter = `label=manamurl.project=${projectId}`;
  const containers = await linesOf(engine, [
    "ps",
    "--all",
    "--filter",
    filter,
    "--format",
    "{{.Names}}",
  ]);
  for (const name of containers) {
    await removeKind(engine, "container", name);
  }
  const networks = await linesOf(engine, ["network", "ls", "--quiet", "--filter", filter]);
  for (const name of networks) {
    await removeKind(engine, "network", name);
  }
  const volumes = await linesOf(engine, ["volume", "ls", "--quiet", "--filter", filter]);
  for (const name of volumes) {
    await removeKind(engine, "volume", name);
  }
}

async function createTwoBranchRepository(state: DemoState): Promise<void> {
  const made = await makeGitRepository({ "README.md": "Manamurl M2 demonstration\n" });
  if (made.kind !== "success") {
    throw new Error(made.message);
  }
  state.repository = made.value.path;
  const child = Bun.spawn(["git", "-C", made.value.path, "branch", "dev"], {
    env: { ...process.env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  if (code !== 0) {
    throw new Error(`git branch dev failed: ${stderr.trim()}`);
  }
}

function addWorkspaceId(state: DemoState, workspaceId: string): void {
  if (!state.workspaceIds.includes(workspaceId)) {
    state.workspaceIds.push(workspaceId);
  }
}

async function step1(state: DemoState, controller: Controller): Promise<string> {
  if (process.arch !== "x64" && process.arch !== "arm64") {
    fail(1, `the processor ${process.arch} has no container program`);
  }
  const built = await buildContainerProgram(process.arch);
  if (built !== 0) {
    fail(1, "the container program did not build");
  }
  await createTwoBranchRepository(state);
  if (state.repository === undefined) {
    fail(1, "the repository is absent");
  }
  const added = await controller.projects.add({ kind: "person" }, { source: state.repository });
  if (added.kind !== "success") {
    fail(1, `projects.add failed: ${outcomeMessage(added)}`);
  }
  state.projectId = added.value.id;
  const script = readFileSync(join(import.meta.dir, "../../src/testing/test-agent.sh"), "utf8");
  const setup = `cat > /home/agent/test-agent.sh <<'MANAMURL_TEST_AGENT_SCRIPT'\n${script}\nMANAMURL_TEST_AGENT_SCRIPT\nchmod 0755 /home/agent/test-agent.sh`;
  const configured = await controller.projects.set({ kind: "person" }, state.projectId, {
    networkMode: "open",
    setup,
  });
  if (configured.kind !== "success") {
    fail(1, `projects.set failed: ${outcomeMessage(configured)}`);
  }

  const before = new Set(controller.store.list(workspaceKind).map((entry) => entry.value.id));
  const histories = new Map<string, string[]>();
  const record = (workspaceId: string, current: string): void => {
    const history = histories.get(workspaceId) ?? [];
    if (history[history.length - 1] !== current) {
      history.push(current);
      histories.set(workspaceId, history);
      console.log(`state ${current}`);
    }
  };
  const timer = setInterval(() => {
    for (const stored of controller.store.list(workspaceKind)) {
      const id = stored.value.id;
      if (before.has(id)) {
        continue;
      }
      addWorkspaceId(state, id);
      record(id, stored.value.state);
    }
  }, STATE_POLL_MS);
  let made: Awaited<ReturnType<typeof createWorkspace>>;
  try {
    made = await createWorkspace(controller.lifecycle, {
      projectId: state.projectId,
      hostId: LOCAL_HOST_ID,
      name: "demo",
      taskPrompt: TASK_PROMPT,
      values: { nested: true },
    });
  } finally {
    clearInterval(timer);
  }
  if (made.kind !== "success") {
    for (const entry of controller.store.list(failedStartKind)) {
      console.error(cleanServiceText(entry.value.explanation));
    }
    fail(1, `createWorkspace failed: ${outcomeMessage(made)}`);
  }
  const workspaceId = made.value.workspaceId;
  addWorkspaceId(state, workspaceId);
  const final = controller.store.get(workspaceKind, [workspaceId]);
  if (final.found) {
    record(workspaceId, final.item.state);
  }
  const history = histories.get(workspaceId) ?? [];
  if (history[history.length - 1] !== "running") {
    fail(1, `the stored states end in ${history[history.length - 1] ?? "nothing"}`);
  }
  const host = hostOf(controller, 1);
  const wrote = await execInMain(host.engine, workspaceId, [
    "sh",
    "-c",
    "printf 'M2 demo file\\n' > /workspace/demo-file.txt",
  ]);
  if (wrote.exitCode !== 0) {
    fail(1, `writing the demonstration file failed: ${wrote.stderr.trim()}`);
  }
  console.log(`workspace ${workspaceId}`);
  return workspaceId;
}

async function step2(controller: Controller, workspaceId: string): Promise<void> {
  const audit = readLastAudit(controller.store, workspaceId);
  if (!audit.found) {
    fail(2, "there is no audit result for the workspace");
  }
  console.log(`audit passed=${audit.item.passed} checks=${JSON.stringify(audit.item.checks)}`);
  if (!audit.item.passed) {
    fail(2, "the audit result did not pass");
  }
  const foundLink = controller.lifecycle.links.get(workspaceId);
  if (!foundLink.found) {
    fail(2, "the workspace has no link");
  }
  const report = await requestSupervisorReport(foundLink.item);
  if (report.kind !== "success") {
    fail(2, `requestSupervisorReport failed: ${outcomeMessage(report)}`);
  }
  const cleanReport = {
    capEff: cleanServiceText(report.value.capEff),
    capBnd: cleanServiceText(report.value.capBnd),
    noNewPrivs: cleanServiceText(report.value.noNewPrivs),
    seccomp: cleanServiceText(report.value.seccomp),
  };
  console.log(`supervisor report ${JSON.stringify(cleanReport)}`);
}

async function step3(controller: Controller, workspaceId: string, step: number): Promise<void> {
  const foundLink = controller.lifecycle.links.get(workspaceId);
  if (!foundLink.found) {
    fail(step, "the workspace has no link");
  }
  const link = foundLink.item;
  const terminal = "m2-demo-terminal";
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
    newOperationId(controller.ids, controller.clock),
  );
  if (opened.kind !== "success") {
    fail(step, `term.open failed: ${outcomeMessage(opened)}`);
  }
  const details = opened.value as TerminalDetails;
  const client = screenClient();
  const attached = await link.terminals.attach(
    link,
    { id: terminal, generation: details.generation },
    client.client,
  );
  if (attached.kind !== "success") {
    fail(step, `term.attach failed: ${outcomeMessage(attached)}`);
  }
  const commands = [
    "id",
    "touch /usr/x; printf '\\n__TOUCH__=%s\\n' $?",
    `curl --fail --silent --show-error --max-time 30 --output /dev/null ${shellQuote(PERMITTED_URL)}; printf '\\n__ALLOW__=%s\\n' $?`,
    "curl --fail --silent --show-error --max-time 10 http://169.254.169.254/; printf '\\n__META__=%s\\n' $?",
  ];
  attached.value.input(new TextEncoder().encode(`${commands.join("\n")}\n`));
  try {
    await waitFor(
      () =>
        /__TOUCH__=\d+/.test(client.text()) &&
        /__ALLOW__=\d+/.test(client.text()) &&
        /__META__=\d+/.test(client.text()),
      "the terminal answers the four commands",
      60000,
    );
  } finally {
    await attached.value.detach();
  }
  const text = cleanServiceText(client.text());
  console.log(text);
  const touchExit = /__TOUCH__=(\d+)/.exec(text)?.[1];
  const allowExit = /__ALLOW__=(\d+)/.exec(text)?.[1];
  const metaExit = /__META__=(\d+)/.exec(text)?.[1];
  if (!text.includes("uid=59000")) {
    fail(step, "id did not print uid=59000");
  }
  if (touchExit === undefined || Number(touchExit) === 0) {
    fail(step, `touch /usr/x did not fail: ${touchExit ?? "no exit"}`);
  }
  if (allowExit === undefined || Number(allowExit) !== 0) {
    fail(step, `the permitted request failed: ${allowExit ?? "no exit"}`);
  }
  if (metaExit === undefined || Number(metaExit) === 0) {
    fail(step, `the metadata request did not fail: ${metaExit ?? "no exit"}`);
  }
}

type ProcessRow = { pid: number; ppid: number; args: string };

function parseProcesses(text: string): Map<number, ProcessRow> {
  const map = new Map<number, ProcessRow>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (match === null) {
      continue;
    }
    const pid = Number(match[1]);
    const ppid = Number(match[2]);
    const args = match[3] ?? "";
    map.set(pid, { pid, ppid, args });
  }
  return map;
}

function isSleep4242(args: string): boolean {
  const words = args.trim().split(/\s+/);
  const first = words[0];
  if (first === undefined) {
    return false;
  }
  const base = first.slice(first.lastIndexOf("/") + 1);
  return base === "sleep" && words[1] === "4242";
}

function reachesAncestor(
  processes: Map<number, ProcessRow>,
  pid: number,
  ancestor: number,
): boolean {
  const seen = new Set<number>();
  let current = pid;
  for (;;) {
    if (current === ancestor) {
      return true;
    }
    if (seen.has(current)) {
      return false;
    }
    seen.add(current);
    const row = processes.get(current);
    if (row === undefined) {
      return false;
    }
    current = row.ppid;
  }
}

function findNestedSleepPid(psOutput: string, enginePid: number): number {
  const processes = parseProcesses(psOutput);
  const matches: number[] = [];
  for (const row of processes.values()) {
    if (isSleep4242(row.args) && reachesAncestor(processes, row.pid, enginePid)) {
      matches.push(row.pid);
    }
  }
  if (matches.length !== 1) {
    throw new Error(
      `expected one sleep 4242 below engine pid ${enginePid}, found ${matches.length}: ${matches.join(",")}`,
    );
  }
  const pid = matches[0];
  if (pid === undefined) {
    throw new Error("the nested sleep process has no pid");
  }
  return pid;
}

function statePid(item: unknown): number {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    throw new Error("the inspect report of the engine container is not an object");
  }
  const state = (item as Record<string, unknown>).State;
  if (typeof state !== "object" || state === null || Array.isArray(state)) {
    throw new Error("the inspect report of the engine container has no State");
  }
  const pid = (state as Record<string, unknown>).Pid;
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) {
    throw new Error("the inspect report of the engine container has no State.Pid");
  }
  return pid;
}

async function step4(controller: Controller, workspaceId: string): Promise<void> {
  const host = hostOf(controller, 4);
  const engine = host.engine;
  const script = readFileSync(join(import.meta.dir, "../../src/testing/nested-rootfs.sh"), "utf8");
  await requireExec(engine, workspaceId, [
    "sh",
    "-c",
    `cat > /workspace/nested-rootfs.sh <<'MANAMURL_NESTED_ROOTFS_M2'\n${script}\nMANAMURL_NESTED_ROOTFS_M2\nchmod 0755 /workspace/nested-rootfs.sh`,
  ]);
  await requireExec(engine, workspaceId, [
    "sh",
    "/workspace/nested-rootfs.sh",
    "/workspace/nested-rootfs",
  ]);
  await requireExec(engine, workspaceId, [
    "sh",
    "-c",
    "tar -C /workspace/nested-rootfs -c . | docker import - manamurl-demo/root",
  ]);
  await requireExec(engine, workspaceId, [
    "docker",
    "run",
    "-d",
    "--name",
    "nested-demo",
    "-v",
    "/workspace:/workspace",
    "manamurl-demo/root",
    "sleep",
    "4242",
  ]);
  const inner = await requireExec(engine, workspaceId, [
    "docker",
    "exec",
    "nested-demo",
    "id",
    "-u",
  ]);
  if (inner !== "0") {
    fail(4, `the nested container user is ${inner}`);
  }
  const names = workspaceNames(workspaceId);
  const inspected = await engine.inspect("container", names.engine);
  if (inspected.kind !== "success") {
    fail(4, `${inspected.kind}: ${inspected.message}`);
  }
  if (!inspected.value.found) {
    fail(4, `the engine has no report for ${names.engine}`);
  }
  const enginePid = statePid(inspected.value.item);
  const listed = await readHostProgram(
    host.access.route,
    host.access.clock,
    ["ps", "-e", "-o", "pid=,ppid=,args="],
    60000,
  );
  if (listed.kind !== "success") {
    fail(4, `${listed.kind}: ${listed.message}`);
  }
  const decoder = new TextDecoder();
  const sleepPid = findNestedSleepPid(decoder.decode(listed.value.stdout), enginePid);
  const status = await engine.readHostFile(`/proc/${sleepPid}/status`);
  if (status.kind !== "success") {
    fail(4, `${status.kind}: ${status.message}`);
  }
  const uidMatch = /^Uid:\s+(.+)$/m.exec(status.value);
  const hostUid = uidMatch?.[1]?.trim().split(/\s+/)[0];
  if (hostUid === undefined) {
    fail(4, "the host process has no user identifier");
  }
  console.log(`nested uid ${inner} host uid ${hostUid}`);
  if (hostUid === "0") {
    fail(4, "the nested process is user 0 on the host");
  }
}

async function killChildAtCheckout(
  state: DemoState,
  home: string,
  workspaceId: string,
): Promise<void> {
  const child = Bun.spawn(["bun", CONTROLLER_SCRIPT, home, "start", workspaceId], {
    env: { ...process.env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  state.child = child;
  const stderrPromise = new Response(child.stderr).text();
  const decoder = new TextDecoder();
  const reader = child.stdout.getReader();
  let buffer = "";
  let sawCheckout = false;
  let timedOut = false;
  let cancelTimeout: (() => void) | undefined;
  const timeout = new Promise<void>((resolve) => {
    cancelTimeout = systemClock.after(CHECKOUT_LIMIT_MS, () => {
      timedOut = true;
      resolve();
    });
  });
  const readAll = (async (): Promise<void> => {
    while (!sawCheckout) {
      const next = await reader.read();
      if (next.done) {
        break;
      }
      if (next.value === undefined) {
        continue;
      }
      buffer += decoder.decode(next.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const raw of lines) {
        const line = raw.trim();
        if (line.length === 0) {
          continue;
        }
        console.log(`demo-controller: ${line}`);
        if (line === "step checkout") {
          sawCheckout = true;
          break;
        }
      }
    }
  })();
  await Promise.race([readAll, timeout]);
  cancelTimeout?.();
  if (timedOut || !sawCheckout) {
    if (child.exitCode === null) {
      child.kill("SIGKILL");
    }
  } else {
    child.kill("SIGKILL");
  }
  await child.exited;
  await readAll.catch(() => undefined);
  state.child = undefined;
  if (!sawCheckout) {
    const stderr = (await stderrPromise).trim();
    fail(
      5,
      timedOut
        ? `demo-controller did not reach step checkout in ${CHECKOUT_LIMIT_MS} ms`
        : `demo-controller ended before step checkout: ${stderr}`,
    );
  }
}

async function step5(
  state: DemoState,
  controller: Controller,
  step: number,
): Promise<{ controller: Controller; workspaceId: string }> {
  const made = await makeWorkspaceRecord(controller.lifecycle, {
    projectId: state.projectId ?? "",
    hostId: LOCAL_HOST_ID,
    name: "demo-two",
    taskPrompt: TASK_PROMPT,
  });
  if (made.kind !== "success") {
    fail(step, `makeWorkspaceRecord failed: ${outcomeMessage(made)}`);
  }
  const secondId = made.value.workspaceId;
  addWorkspaceId(state, secondId);
  await controller.stop();
  state.controllers.delete(controller);
  await killChildAtCheckout(state, state.home, secondId);
  const reopened = await openDemoController({ home: state.home, agent: AGENT });
  state.controllers.add(reopened);
  await continueInterruptedStarts(reopened.lifecycle, LOCAL_HOST_ID);
  await waitFor(() => {
    const stored = reopened.store.get(workspaceKind, [secondId]);
    return stored.found && stored.item.state === "running";
  }, "the continued second workspace reaching running");
  const stored = reopened.store.get(workspaceKind, [secondId]);
  if (!stored.found || stored.item.state !== "running") {
    fail(step, `the second workspace state is ${stored.found ? stored.item.state : "absent"}`);
  }
  const failedStarts = reopened.store
    .list(failedStartKind)
    .filter((entry) => entry.value.workspaceId === secondId).length;
  console.log(`state ${stored.item.state}`);
  console.log(`failed starts ${failedStarts}`);
  if (failedStarts !== 0) {
    fail(step, `there are ${failedStarts} failed start records`);
  }
  return { controller: reopened, workspaceId: secondId };
}

async function step6(state: DemoState, controller: Controller, firstId: string): Promise<void> {
  const stopped = await stopWorkspace(controller.lifecycle, firstId);
  if (stopped.kind !== "success") {
    fail(6, `stopWorkspace failed: ${outcomeMessage(stopped)}`);
  }
  const restarted = await restartWorkspace(controller.lifecycle, firstId);
  if (restarted.kind !== "success") {
    fail(6, `restartWorkspace failed: ${outcomeMessage(restarted)}`);
  }
  const host = hostOf(controller, 6);
  const fileText = await requireExec(host.engine, firstId, ["cat", "/workspace/demo-file.txt"]);
  console.log(`file ${fileText}`);
  if (fileText !== "M2 demo file") {
    fail(6, `the file text is ${JSON.stringify(fileText)}`);
  }

  const storedFirst = controller.store.get(workspaceKind, [firstId]);
  const image = storedFirst.found ? storedFirst.item.lifecycle?.images?.workspace : undefined;
  if (image === undefined) {
    fail(6, "the first workspace has no workspace image");
  }
  const created = await hostRun(host.engine, [
    "create",
    "--name",
    OTHER_CONTAINER,
    "--label",
    "manamurl.managed=1",
    "--label",
    `manamurl.workspace=${OTHER_WORKSPACE_ID}`,
    "--label",
    `manamurl.project=${OTHER_PROJECT_ID}`,
    "--label",
    "manamurl.role=workspace",
    image,
    "sleep",
    "1000",
  ]);
  if (created.exitCode !== 0) {
    fail(6, `creating the other controller container failed: ${created.stderr.trim()}`);
  }
  state.otherContainer = true;
  const beforeOther = await hostRun(host.engine, [
    "inspect",
    "--format",
    "{{.Id}}",
    OTHER_CONTAINER,
  ]);
  if (beforeOther.exitCode !== 0) {
    fail(6, `inspecting the other controller container failed: ${beforeOther.stderr.trim()}`);
  }
  const otherIdBefore = beforeOther.stdout.trim();

  await removeOwnedByLabels(LOCAL_ENGINE, state.projectId ?? "");
  const filter = `label=manamurl.project=${state.projectId ?? ""}`;
  const remainingContainers = await linesOf(LOCAL_ENGINE, [
    "ps",
    "--all",
    "--filter",
    filter,
    "--format",
    "{{.Names}}",
  ]);
  const remainingNetworks = await linesOf(LOCAL_ENGINE, [
    "network",
    "ls",
    "--quiet",
    "--filter",
    filter,
  ]);
  const remainingVolumes = await linesOf(LOCAL_ENGINE, [
    "volume",
    "ls",
    "--quiet",
    "--filter",
    filter,
  ]);
  console.log(`ps -a: ${JSON.stringify(remainingContainers)}`);
  console.log(`networks: ${JSON.stringify(remainingNetworks)}`);
  console.log(`volumes: ${JSON.stringify(remainingVolumes)}`);
  if (
    remainingContainers.length !== 0 ||
    remainingNetworks.length !== 0 ||
    remainingVolumes.length !== 0
  ) {
    fail(6, "objects of the demonstration remain after the labeled removal");
  }
  const afterOther = await hostRun(host.engine, [
    "inspect",
    "--format",
    "{{.Id}}",
    OTHER_CONTAINER,
  ]);
  if (afterOther.exitCode !== 0 || afterOther.stdout.trim() !== otherIdBefore) {
    fail(6, "the managed container of the other controller changed or was removed");
  }
  console.log(`other controller container ${OTHER_CONTAINER}`);
}

async function cleanUp(state: DemoState): Promise<void> {
  if (state.child !== undefined) {
    state.child.kill("SIGKILL");
    await state.child.exited.catch(() => undefined);
    state.child = undefined;
  }
  for (const controller of [...state.controllers]) {
    state.controllers.delete(controller);
    await controller.stop().catch(() => undefined);
  }
  if (state.otherContainer) {
    await removeKind(LOCAL_ENGINE, "container", OTHER_CONTAINER).catch(() => undefined);
    state.otherContainer = false;
  }
  if (state.projectId !== undefined) {
    try {
      await removeOwnedByLabels(LOCAL_ENGINE, state.projectId);
    } catch {
      // cleanup continues
    }
  }
  if (state.repository !== undefined) {
    rmSync(state.repository, { recursive: true, force: true });
  }
  rmSync(state.home, { recursive: true, force: true });
}

async function main(): Promise<number> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-"));
  const state: DemoState = {
    home,
    workspaceIds: [],
    controllers: new Set(),
    child: undefined,
    otherContainer: false,
  };
  let currentStep = 1;
  let passed = false;
  try {
    const controller = await openDemoController({ home, agent: AGENT, engine: LOCAL_ENGINE });
    state.controllers.add(controller);
    currentStep = 1;
    const firstId = await step1(state, controller);
    console.log("STEP 1 OK: the project has two branches and the workspace reached running");

    currentStep = 2;
    await step2(controller, firstId);
    console.log("STEP 2 OK: printed the last audit and the supervisor report");

    currentStep = 3;
    await step3(controller, firstId, 3);
    console.log("STEP 3 OK: the terminal has uid 59000, a failure, a success and a failure");

    currentStep = 4;
    await step4(controller, firstId);
    console.log("STEP 4 OK: the nested container user is 0 and its host user is not 0");

    currentStep = 5;
    const second = await step5(state, controller, 5);
    console.log("STEP 5 OK: a killed checkout continued to running with 0 failed starts");

    currentStep = 6;
    await step6(state, second.controller, firstId);
    console.log("STEP 6 OK: the first workspace kept its file and only its objects were removed");
    console.log("M2 DEMO PASSED");
    passed = true;
    return 0;
  } catch (error) {
    const step = error instanceof StepError ? error.step : currentStep;
    console.error(`STEP ${step} FAILED: ${errorMessage(error)}`);
    return 1;
  } finally {
    await cleanUp(state);
    if (!passed) {
      process.exitCode = 1;
    }
  }
}

process.exitCode = await main();
