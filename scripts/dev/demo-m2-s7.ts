import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import type { Controller } from "../../src/controller/components/start-controller";
import {
  HOST_MARK,
  OUT_NETWORK,
  repositoryVolumeName,
  workspaceNames,
} from "../../src/controller/data-model/object-names";
import type { EngineKind, ObjectKind } from "../../src/controller/engine-results/classify";
import {
  changeEngine,
  type EngineAccess,
  readEngine,
} from "../../src/controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import {
  createWorkspace,
  makeWorkspaceRecord,
} from "../../src/controller/lifecycle/create-workspace";
import { continueInterruptedStarts } from "../../src/controller/lifecycle/interrupted-start";
import { archiveWorkspace, unarchiveWorkspace } from "../../src/controller/lifecycle/marks";
import { type LifecycleDeps, startWorkspace } from "../../src/controller/lifecycle/start";
import { updateWorkspace } from "../../src/controller/lifecycle/transitions";
import { systemClock } from "../../src/shared/clock";
import type { Outcome } from "../../src/shared/outcome";
import { workspaceKind } from "../../src/shared/records/projects";
import type { E2eTarget } from "../../src/testing/e2e-target";
import { openDemoController } from "./demo-controller";

const TASK_PROMPT = "M2-S7 demonstration task";
const ZERO_COMMIT = "0".repeat(40);
const WAIT_LIMIT_MS = 30000;
const STATE_POLL_MS = 5;
const CONTROLLER_SCRIPT = join(import.meta.dir, "demo-controller.ts");

const AGENT: AgentCommands = {
  first: (text) => ["/home/agent/test-agent.sh", text],
  resume: () => ["/home/agent/test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

type DemoState = {
  home: string;
  repository: string | undefined;
  projectId: string | undefined;
  workspaceIds: string[];
  target: E2eTarget;
  controller: Controller | undefined;
  child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
  outNetworkExisted: boolean;
  hostMarkExisted: boolean;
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
  throw new Error(`STEP ${step}: ${message}`);
}

function makeRunId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function makeRepository(): Promise<string> {
  const path = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s7-repo-"));
  const commands: string[][] = [
    ["init", "-b", "main"],
    ["config", "user.name", "Manamurl Demo"],
    ["config", "user.email", "demo@example.invalid"],
  ];
  for (const args of commands) {
    const child = Bun.spawn(["git", "-C", path, ...args], {
      env: { ...process.env },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    if (code !== 0) {
      throw new Error(`git ${args.join(" ")} failed: ${stderr.trim()}`);
    }
  }
  await Bun.write(join(path, "README.md"), "M2-S7 demo repository\n");
  for (const args of [
    ["add", "-A"],
    ["commit", "-m", "Initial commit"],
  ]) {
    const child = Bun.spawn(["git", "-C", path, ...args], {
      env: { ...process.env },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    if (code !== 0) {
      throw new Error(`git ${args.join(" ")} failed: ${stderr.trim()}`);
    }
  }
  return path;
}

async function objectExists(
  engine: EngineAccess,
  kind: ObjectKind,
  name: string,
): Promise<boolean> {
  const result = await readEngine(engine, { args: [kind, "inspect", name] });
  if (result.kind === "success") {
    return result.value.found;
  }
  return true;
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

async function waitFor(
  condition: () => boolean,
  what: string,
  limitMs: number = WAIT_LIMIT_MS,
): Promise<void> {
  const deadline = systemClock.now() + limitMs;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error(`${what} did not happen in ${limitMs} ms`);
    }
    await wait(STATE_POLL_MS);
  }
}

function storedState(controller: Controller, workspaceId: string): string | undefined {
  const stored = controller.store.get(workspaceKind, [workspaceId]);
  return stored.found ? stored.item.state : undefined;
}

function addWorkspaceId(state: DemoState, workspaceId: string): void {
  if (!state.workspaceIds.includes(workspaceId)) {
    state.workspaceIds.push(workspaceId);
  }
}

async function step1(
  state: DemoState,
  controller: Controller,
  deps: LifecycleDeps,
): Promise<string> {
  const before = new Set(controller.store.list(workspaceKind).map((entry) => entry.value.id));
  const seen = new Map<string, string[]>();
  const record = (workspaceId: string, current: string): void => {
    const history = seen.get(workspaceId) ?? [];
    if (history[history.length - 1] !== current) {
      history.push(current);
      seen.set(workspaceId, history);
      console.log(`state ${current} at ${new Date(controller.clock.now()).toISOString()}`);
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
  let made: Outcome<{ workspaceId: string }, string>;
  try {
    made = await createWorkspace(deps, {
      projectId: state.projectId ?? "",
      hostId: LOCAL_HOST_ID,
      name: "demo",
      taskPrompt: TASK_PROMPT,
    });
  } finally {
    clearInterval(timer);
  }
  if (made.kind !== "success") {
    fail(1, `createWorkspace failed: ${outcomeMessage(made)}`);
  }
  const id = made.value.workspaceId;
  addWorkspaceId(state, id);
  const final = controller.store.get(workspaceKind, [id]);
  if (final.found) {
    record(id, final.item.state);
  }
  const history = seen.get(id);
  if (
    history === undefined ||
    history.length !== 2 ||
    history[0] !== "creating" ||
    history[1] !== "running"
  ) {
    fail(
      1,
      `the stored states were not creating and then running: ${JSON.stringify(history ?? [])}`,
    );
  }
  for (const stored of controller.store.list(workspaceKind)) {
    if (stored.value.id === id) {
      console.log(`workspace ${id} state ${stored.value.state}`);
    }
  }
  return id;
}

async function execInMain(
  engine: EngineAccess,
  workspaceId: string,
  argv: string[],
): Promise<string> {
  const names = workspaceNames(workspaceId);
  const result = await readEngine(engine, {
    args: ["exec", names.main, ...argv],
  });
  if (result.kind !== "success" || !result.value.found) {
    throw new Error(`exec ${argv.join(" ")} failed: ${outcomeMessage(result)}`);
  }
  if (result.value.item.exitCode !== 0) {
    throw new Error(
      `exec ${argv.join(" ")} exited ${result.value.item.exitCode}: ${result.value.item.stderr.trim()}`,
    );
  }
  return new TextDecoder().decode(result.value.item.stdout).trim();
}

async function step2(state: DemoState, workspaceId: string): Promise<void> {
  const branch = await execInMain(state.target.engine, workspaceId, [
    "git",
    "-C",
    "/workspace",
    "branch",
    "--show-current",
  ]);
  const commit = await execInMain(state.target.engine, workspaceId, [
    "git",
    "-C",
    "/workspace",
    "rev-parse",
    "HEAD",
  ]);
  console.log(`branch ${branch}`);
  console.log(`commit ${commit}`);
  if (!branch.startsWith("manamurl/")) {
    fail(2, `the branch is ${branch}`);
  }
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    fail(2, `the last commit is ${commit}`);
  }
}

async function step3(state: DemoState, workspaceId: string): Promise<void> {
  const text = await execInMain(state.target.engine, workspaceId, [
    "cat",
    "/home/agent/test-agent.log",
  ]);
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  console.log(`test agent log: ${lines.join(" | ")}`);
  if (lines.length !== 1 || lines[0] !== TASK_PROMPT) {
    fail(3, `the test agent log has ${JSON.stringify(lines)}`);
  }
}

async function killChildAtCreating(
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
  let sawCreating = false;
  let timedOut = false;
  let cancelTimeout: (() => void) | undefined;
  const timeout = new Promise<void>((resolve) => {
    cancelTimeout = systemClock.after(WAIT_LIMIT_MS, () => {
      timedOut = true;
      child.kill("SIGKILL");
      resolve();
    });
  });
  const readAll = (async (): Promise<void> => {
    while (!sawCreating) {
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
        if (line === "state creating") {
          sawCreating = true;
          break;
        }
      }
    }
  })();
  await Promise.race([readAll, timeout]);
  cancelTimeout?.();
  if (sawCreating) {
    child.kill("SIGKILL");
  } else if (child.exitCode === null) {
    child.kill("SIGKILL");
  }
  await child.exited;
  state.child = undefined;
  const stderr = (await stderrPromise).trim();
  if (!sawCreating) {
    fail(
      4,
      timedOut
        ? `demo-controller did not reach state creating in ${WAIT_LIMIT_MS} ms`
        : `demo-controller ended before state creating: ${stderr}`,
    );
  }
}

async function step4(state: DemoState, workspaceId: string): Promise<void> {
  const controller = state.controller;
  if (controller === undefined) {
    throw new Error("no controller");
  }
  await controller.stop();
  state.controller = undefined;
  await killChildAtCreating(state, state.home, workspaceId);
  const reopened = await openDemoController({ home: state.home, agent: AGENT });
  state.controller = reopened;
  addWorkspaceId(state, workspaceId);
  const states: string[] = [];
  const record = (): void => {
    const current = storedState(reopened, workspaceId);
    if (current !== undefined && states[states.length - 1] !== current) {
      states.push(current);
    }
  };
  record();
  const timer = setInterval(record, STATE_POLL_MS);
  try {
    await continueInterruptedStarts(reopened.lifecycle, LOCAL_HOST_ID);
    await waitFor(
      () => storedState(reopened, workspaceId) === "running",
      "the continued start reaching running",
    );
  } finally {
    clearInterval(timer);
  }
  record();
  const stored = reopened.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    fail(4, "the continued workspace is absent");
  }
  const attempt = stored.item.lifecycle?.attempt;
  console.log(`state ${stored.item.state}`);
  console.log(`attempt ${String(attempt)}`);
  if (stored.item.state !== "running" || states[states.length - 1] !== "running" || attempt !== 1) {
    fail(4, `the continued state is ${stored.item.state} and attempt ${String(attempt)}`);
  }
}

async function step5(state: DemoState, controller: Controller): Promise<void> {
  const before = new Set(controller.store.list(workspaceKind).map((entry) => entry.value.id));
  const histories = new Map<string, string[]>();
  let workspaceId: string | undefined;
  const record = (id: string, current: string): void => {
    const history = histories.get(id) ?? [];
    if (history[history.length - 1] !== current) {
      history.push(current);
      histories.set(id, history);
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
  try {
    const made = await makeWorkspaceRecord(controller.lifecycle, {
      projectId: state.projectId ?? "",
      hostId: LOCAL_HOST_ID,
      taskPrompt: TASK_PROMPT,
    });
    if (made.kind !== "success") {
      fail(5, `makeWorkspaceRecord failed: ${outcomeMessage(made)}`);
    }
    workspaceId = made.value.workspaceId;
    addWorkspaceId(state, workspaceId);
    const updated = await updateWorkspace(controller.store, workspaceId, (old) => ({
      ...old,
      baseCommit: ZERO_COMMIT,
    }));
    if (updated.kind !== "success") {
      fail(5, `updateWorkspace failed: ${outcomeMessage(updated)}`);
    }
    const started = await startWorkspace(controller.lifecycle, workspaceId, "first_start");
    if (started.kind !== "failure" && started.kind !== "unknown") {
      fail(5, `the start with an absent base commit gave ${started.kind}`);
    }
  } finally {
    clearInterval(timer);
  }
  if (workspaceId === undefined) {
    fail(5, "makeWorkspaceRecord made no workspace");
  }
  const stored = controller.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    fail(5, "the failed workspace is absent");
  }
  record(workspaceId, stored.item.state);
  const history = histories.get(workspaceId) ?? [];
  const explanation = stored.item.explanation ?? "";
  console.log(`state ${stored.item.state}`);
  console.log(`explanation ${explanation}`);
  if (stored.item.state !== "error" || history[history.length - 1] !== "error") {
    fail(5, `the state is ${stored.item.state}`);
  }
  if (!explanation.includes("checkout")) {
    fail(5, `the explanation has no step checkout: ${explanation}`);
  }
}

async function step6(controller: Controller, workspaceId: string): Promise<void> {
  const archived = await archiveWorkspace(controller.lifecycle, workspaceId);
  if (archived.kind !== "success") {
    fail(6, `archiveWorkspace failed: ${outcomeMessage(archived)}`);
  }
  if (archived.value.stopped.kind !== "success") {
    fail(6, `the archived workspace did not stop: ${outcomeMessage(archived.value.stopped)}`);
  }
  const afterArchive = controller.store.get(workspaceKind, [workspaceId]);
  if (!afterArchive.found || afterArchive.item.state !== "stopped") {
    fail(6, "the archived workspace is not stopped");
  }
  console.log(`stopped ${afterArchive.item.state}`);
  const unarchived = await unarchiveWorkspace(controller.lifecycle, workspaceId);
  if (unarchived.kind !== "success") {
    fail(6, `unarchiveWorkspace failed: ${outcomeMessage(unarchived)}`);
  }
  const afterUnarchive = controller.store.get(workspaceKind, [workspaceId]);
  if (!afterUnarchive.found || afterUnarchive.item.archived) {
    fail(6, "the archived mark stays");
  }
}

async function cleanUp(state: DemoState): Promise<void> {
  if (state.child !== undefined) {
    state.child.kill("SIGKILL");
    await state.child.exited.catch(() => undefined);
    state.child = undefined;
  }
  if (state.controller !== undefined) {
    await state.controller.stop().catch(() => undefined);
    state.controller = undefined;
  }
  const engine = state.target.engine;
  for (const workspaceId of state.workspaceIds) {
    const names = workspaceNames(workspaceId);
    for (const name of [names.main, names.gate, names.newGate, names.engine]) {
      await removeKind(engine, "container", name);
    }
    await removeKind(engine, "network", names.network);
    for (const name of [names.codeVolume, names.homeVolume, names.ownerVolume]) {
      await removeKind(engine, "volume", name);
    }
  }
  if (state.projectId !== undefined) {
    await removeKind(engine, "volume", repositoryVolumeName(state.projectId));
  }
  if (!state.outNetworkExisted) {
    await removeKind(engine, "network", OUT_NETWORK);
  }
  if (!state.hostMarkExisted) {
    await removeKind(engine, "volume", HOST_MARK);
  }
  if (state.repository !== undefined) {
    rmSync(state.repository, { recursive: true, force: true });
  }
  rmSync(state.home, { recursive: true, force: true });
}

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s7-"));
  const target: E2eTarget = {
    name: "podman@local",
    engine: {
      kind: "podman" satisfies EngineKind,
      program: "podman",
      route: { kind: "local" },
      clock: systemClock,
    },
    home,
    settings: {},
    runId: makeRunId(),
    async cleanup() {},
  };
  const state: DemoState = {
    home,
    repository: undefined,
    projectId: undefined,
    workspaceIds: [],
    target,
    controller: undefined,
    child: undefined,
    outNetworkExisted: await objectExists(target.engine, "network", OUT_NETWORK),
    hostMarkExisted: await objectExists(target.engine, "volume", HOST_MARK),
  };
  let passed = false;
  try {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      fail(1, `the processor ${process.arch} has no container program`);
    }
    const built = await buildContainerProgram(process.arch);
    if (built !== 0) {
      fail(1, "the container program did not build");
    }
    state.repository = await makeRepository();
    const controller = await openDemoController({ home, agent: AGENT });
    state.controller = controller;
    const added = await controller.projects.add({ kind: "person" }, { source: state.repository });
    if (added.kind !== "success") {
      throw new Error(`projects.add failed: ${outcomeMessage(added)}`);
    }
    state.projectId = added.value.id;
    const script = readFileSync(join(import.meta.dir, "../../src/testing/test-agent.sh"), "utf8");
    const setup = `cat > /home/agent/test-agent.sh <<'MANAMURL_TEST_AGENT_SCRIPT'\n${script}\nMANAMURL_TEST_AGENT_SCRIPT\nchmod 0755 /home/agent/test-agent.sh`;
    const configured = await controller.projects.set({ kind: "person" }, state.projectId, {
      networkMode: "open",
      setup,
    });
    if (configured.kind !== "success") {
      throw new Error(`projects.set failed: ${outcomeMessage(configured)}`);
    }

    const workspaceId = await step1(state, controller, controller.lifecycle);
    await step2(state, workspaceId);
    console.log("STEP 1 OK: the workspace reached running through creating");
    console.log("STEP 2 OK: the workspace has its branch and last commit");
    await step3(state, workspaceId);
    console.log("STEP 3 OK: the test agent has one task prompt");
    await step4(state, workspaceId);
    console.log("STEP 4 OK: the interrupted start continued as attempt 1");
    await step5(state, state.controller ?? controller);
    console.log("STEP 5 OK: the absent base commit gives error and the checkout explanation");
    await step6(state.controller ?? controller, workspaceId);
    console.log("STEP 6 OK: the first workspace is stopped and its archived mark is removed");
    console.log("M2-S7 DEMO PASSED");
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
