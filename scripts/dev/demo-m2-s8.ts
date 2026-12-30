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
import { listContainers } from "../../src/controller/engine-results/container-list";
import {
  changeEngine,
  type EngineAccess,
  readEngine,
} from "../../src/controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { connectLifecycle } from "../../src/controller/lifecycle/host-events";
import { restartWorkspace } from "../../src/controller/lifecycle/restart";
import { startWorkspace } from "../../src/controller/lifecycle/start";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { ownerReadingsOf, readWorkspaceViews } from "../../src/controller/lifecycle/workspace-view";
import { systemClock } from "../../src/shared/clock";
import { known } from "../../src/shared/known";
import type { Outcome } from "../../src/shared/outcome";
import { projectKind, workspaceKind } from "../../src/shared/records/projects";
import { failedStartKind } from "../../src/shared/records/runs";
import type { E2eTarget } from "../../src/testing/e2e-target";
import { openDemoController } from "./demo-controller";

const TASK_PROMPT = "M2-S8 demonstration task";
const WAIT_LIMIT_MS = 30000;
const STATE_POLL_MS = 5;
const CONTROLLER_SCRIPT = join(import.meta.dir, "demo-controller.ts");

const AGENT: AgentCommands = {
  first: (text) => ["/home/agent/test-agent.sh", text],
  resume: () => ["/home/agent/test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

type ObservedCommand = { argv: string[]; timeLimitMs: number | null };

const CHANGE_COMMAND_WORDS: ReadonlySet<string> = new Set([
  "create",
  "run",
  "start",
  "stop",
  "restart",
  "kill",
  "rm",
  "rmi",
  "rename",
  "exec",
  "cp",
  "build",
  "pull",
  "push",
  "tag",
  "load",
  "import",
  "commit",
  "pause",
  "unpause",
  "update",
  "prune",
  "connect",
  "disconnect",
]);

const OBJECT_COMMAND_WORDS: ReadonlySet<string> = new Set([
  "container",
  "image",
  "volume",
  "network",
  "system",
]);

function isChangeCommand(argv: readonly string[]): boolean {
  const first = argv[1];
  const second = argv[2];
  if (first === undefined) {
    return false;
  }
  if (CHANGE_COMMAND_WORDS.has(first)) {
    return true;
  }
  return (
    OBJECT_COMMAND_WORDS.has(first) && second !== undefined && CHANGE_COMMAND_WORDS.has(second)
  );
}

type Observation = {
  recording: boolean;
  commands: ObservedCommand[];
};

type DemoState = {
  home: string;
  secondHome?: string;
  repository?: string;
  projectId?: string;
  workspaceIds: string[];
  target: E2eTarget;
  observation: Observation;
  controllers: Set<Controller>;
  child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
  history: string[];
  outNetworkExisted: boolean;
  hostMarkExisted: boolean;
  imagesBefore: Set<string>;
  imagesBeforeKnown: boolean;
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
  const path = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s8-repo-"));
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
  await Bun.write(join(path, "README.md"), "M2-S8 demo repository\n");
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

async function readImageIds(engine: EngineAccess): Promise<Set<string> | undefined> {
  const result = await readEngine(engine, { args: ["images", "--format", "{{.ID}}"] });
  if (result.kind !== "success" || !result.value.found) {
    return undefined;
  }
  const text = new TextDecoder().decode(result.value.item.stdout);
  return new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  );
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

function lastHistoryState(state: DemoState, workspaceId: string): string | undefined {
  const prefix = `${workspaceId} `;
  for (let index = state.history.length - 1; index >= 0; index -= 1) {
    const entry = state.history[index];
    if (entry !== undefined && entry.startsWith(prefix)) {
      return entry.slice(prefix.length);
    }
  }
  return undefined;
}

function addWorkspaceId(state: DemoState, workspaceId: string): void {
  if (!state.workspaceIds.includes(workspaceId)) {
    state.workspaceIds.push(workspaceId);
  }
}

function scanWorkspaceIds(state: DemoState, controller: Controller): void {
  for (const stored of controller.store.list(workspaceKind)) {
    addWorkspaceId(state, stored.value.id);
  }
}

function startHistory(state: DemoState, controller: Controller): () => void {
  let stopped = false;
  let cancel: (() => void) | undefined;
  const seen = new Map<string, string>();
  const tick = (): void => {
    for (const stored of controller.store.list(workspaceKind)) {
      const id = stored.value.id;
      addWorkspaceId(state, id);
      const current = stored.value.state;
      if (seen.get(id) !== current) {
        seen.set(id, current);
        state.history.push(`${id} ${current}`);
      }
    }
  };
  const loop = (): void => {
    if (stopped) {
      return;
    }
    tick();
    cancel = systemClock.after(STATE_POLL_MS, () => {
      cancel = undefined;
      loop();
    });
  };
  loop();
  return () => {
    if (stopped) {
      return;
    }
    stopped = true;
    cancel?.();
    tick();
  };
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

async function step1(state: DemoState, controller: Controller): Promise<string> {
  let made: Outcome<{ workspaceId: string }, string>;
  try {
    made = await createWorkspace(controller.lifecycle, {
      projectId: state.projectId ?? "",
      hostId: LOCAL_HOST_ID,
      name: "demo",
      taskPrompt: TASK_PROMPT,
    });
  } finally {
    scanWorkspaceIds(state, controller);
  }
  if (made.kind !== "success") {
    fail(1, `createWorkspace failed: ${outcomeMessage(made)}`);
  }
  const workspaceId = made.value.workspaceId;
  addWorkspaceId(state, workspaceId);
  const names = workspaceNames(workspaceId);
  await execInMain(state.target.engine, workspaceId, [
    "sh",
    "-c",
    "printf 'M2-S8 demo file\\n' > /workspace/demo-file.txt",
  ]);
  const stopped = await stopWorkspace(controller.lifecycle, workspaceId);
  if (stopped.kind !== "success") {
    fail(1, `stopWorkspace failed: ${outcomeMessage(stopped)}`);
  }
  const stored = controller.store.get(workspaceKind, [workspaceId]);
  if (!stored.found || stored.item.state !== "stopped") {
    fail(1, `the workspace state is ${stored.found ? stored.item.state : "absent"}`);
  }
  console.log("stopped");
  console.log(`volume ${names.codeVolume}`);
  console.log(`volume ${names.homeVolume}`);
  console.log(`volume ${names.ownerVolume}`);
  return workspaceId;
}

async function step2(state: DemoState, controller: Controller, workspaceId: string): Promise<void> {
  const restarted = await restartWorkspace(controller.lifecycle, workspaceId);
  if (restarted.kind !== "success") {
    fail(2, `restartWorkspace failed: ${outcomeMessage(restarted)}`);
  }
  const text = await execInMain(state.target.engine, workspaceId, [
    "cat",
    "/workspace/demo-file.txt",
  ]);
  const logText = await execInMain(state.target.engine, workspaceId, [
    "cat",
    "/home/agent/test-agent.log",
  ]);
  const lines = logText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const last = lines[lines.length - 1] ?? "";
  console.log(`file ${text}`);
  console.log(`test agent last line ${last}`);
  if (text !== "M2-S8 demo file") {
    fail(2, `the file text is ${JSON.stringify(text)}`);
  }
  if (last !== "--continue") {
    fail(2, `the last line of the test agent log is ${JSON.stringify(last)}`);
  }
}

async function step3(state: DemoState, controller: Controller, workspaceId: string): Promise<void> {
  const restarting = restartWorkspace(controller.lifecycle, workspaceId);
  await waitFor(
    () => storedState(controller, workspaceId) === "creating",
    "the stored state creating",
  );
  const stopping = stopWorkspace(controller.lifecycle, workspaceId);
  const [restarted, stopped] = await Promise.all([restarting, stopping]);
  if (stopped.kind !== "success" || stopped.value.state !== "stopped") {
    fail(3, `stopWorkspace failed: ${outcomeMessage(stopped)}`);
  }
  if (restarted.kind !== "failure" || restarted.reason !== "ended_by_command") {
    fail(3, `restartWorkspace gave ${outcomeMessage(restarted)}`);
  }
  const stored = controller.store.get(workspaceKind, [workspaceId]);
  if (!stored.found || stored.item.state !== "stopped") {
    fail(3, `the workspace state is ${stored.found ? stored.item.state : "absent"}`);
  }
  await waitFor(
    () => lastHistoryState(state, workspaceId) === "stopped",
    "the state history ending in stopped",
  );
  console.log(`state history ${state.history.join(" -> ")}`);
  const states = state.history
    .filter((entry) => entry.startsWith(`${workspaceId} `))
    .map((entry) => entry.slice(workspaceId.length + 1));
  const tail = states.slice(-3);
  if (tail.join(",") !== "creating,stopping,stopped") {
    fail(3, `the state history ends ${JSON.stringify(tail)}`);
  }
  const failedStarts = controller.store
    .list(failedStartKind)
    .filter((entry) => entry.value.workspaceId === workspaceId).length;
  console.log(`failed starts ${failedStarts}`);
  if (failedStarts !== 0) {
    fail(3, `there are ${failedStarts} failed start records`);
  }
}

async function step4(state: DemoState, controller: Controller, workspaceId: string): Promise<void> {
  const names = workspaceNames(workspaceId);
  const started = await changeEngine(state.target.engine, { args: ["start", names.main] });
  if (started.kind !== "success") {
    fail(4, `the main container did not start: ${outcomeMessage(started)}`);
  }
  const events = connectLifecycle(controller.lifecycle);
  try {
    const listed = await listContainers(state.target.engine);
    if (listed.kind !== "success") {
      fail(4, `listContainers failed: ${outcomeMessage(listed)}`);
    }
    await events.reconcile(LOCAL_HOST_ID, listed.value);
    await events.settled();
  } finally {
    events.stop();
  }
  const after = await listContainers(state.target.engine);
  if (after.kind !== "success") {
    fail(4, `listContainers failed: ${outcomeMessage(after)}`);
  }
  const running = after.value.filter(
    (container) => container.labels["manamurl.workspace"] === workspaceId && container.running,
  );
  if (running.length !== 0) {
    fail(4, `the workspace has ${running.length} running containers`);
  }
  console.log("no container runs");
}

async function stopChildAtStopping(
  state: DemoState,
  home: string,
  workspaceId: string,
): Promise<void> {
  const child = Bun.spawn(["bun", CONTROLLER_SCRIPT, home, "stop", workspaceId], {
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
  let sawStopping = false;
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
    while (!sawStopping) {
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
        if (line === "state stopping") {
          sawStopping = true;
          break;
        }
      }
    }
  })();
  await Promise.race([readAll, timeout]);
  cancelTimeout?.();
  if (sawStopping || child.exitCode === null) {
    child.kill("SIGKILL");
  }
  await child.exited;
  await readAll.catch(() => undefined);
  state.child = undefined;
  const stderr = (await stderrPromise).trim();
  if (!sawStopping) {
    fail(
      5,
      timedOut
        ? `demo-controller did not reach state stopping in ${WAIT_LIMIT_MS} ms`
        : `demo-controller ended before state stopping: ${stderr}`,
    );
  }
}

async function step5(
  state: DemoState,
  firstController: Controller,
  workspaceId: string,
): Promise<void> {
  await firstController.stop();
  state.controllers.delete(firstController);
  const runner = await openDemoController({ home: state.home, agent: AGENT });
  state.controllers.add(runner);
  const started = await startWorkspace(runner.lifecycle, workspaceId, "other_start");
  if (started.kind !== "success") {
    fail(5, `startWorkspace failed: ${outcomeMessage(started)}`);
  }
  const running = runner.store.get(workspaceKind, [workspaceId]);
  if (!running.found || running.item.state !== "running") {
    fail(5, `the workspace state is ${running.found ? running.item.state : "absent"}`);
  }
  await runner.stop();
  state.controllers.delete(runner);
  await stopChildAtStopping(state, state.home, workspaceId);
  const reopened = await openDemoController({ home: state.home, agent: AGENT });
  state.controllers.add(reopened);
  await waitFor(
    () => storedState(reopened, workspaceId) === "stopped",
    "the workspace stopped after the killed stop",
  );
  const stored = reopened.store.get(workspaceKind, [workspaceId]);
  if (!stored.found || stored.item.state !== "stopped") {
    fail(5, `the workspace state is ${stored.found ? stored.item.state : "absent"}`);
  }
  console.log("stopped");
}

async function step6(state: DemoState, workspaceId: string): Promise<void> {
  const secondHome = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s8-second-"));
  state.secondHome = secondHome;
  state.observation.commands.length = 0;
  state.observation.recording = true;
  const second = await openDemoController({
    home: secondHome,
    agent: AGENT,
    engine: state.target.engine,
  });
  state.controllers.add(second);
  try {
    await waitFor(
      () => second.store.get(workspaceKind, [workspaceId]).found,
      "the adopted workspace",
    );
    const stored = second.store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      fail(6, "the adopted workspace is absent");
    }
    const record = stored.item;
    if (record.lifecycle?.adopted !== true) {
      fail(6, "the workspace is not adopted");
    }
    const project = second.store.get(projectKind, [record.projectId]);
    if (!project.found) {
      fail(6, "the adopted project is absent");
    }
    const publication = project.item.settings.publish;
    if (publication !== "ask") {
      fail(6, `the publication setting is ${JSON.stringify(publication)}`);
    }
    console.log(`adopted workspace ${record.id}`);
    console.log(`state ${record.state}`);
    console.log(`publication ${publication}`);
    const listed = await listContainers(state.target.engine);
    if (listed.kind !== "success") {
      fail(6, `listContainers failed: ${outcomeMessage(listed)}`);
    }
    const at = systemClock.now();
    const views = readWorkspaceViews(
      second.lifecycle,
      new Map([
        [
          LOCAL_HOST_ID,
          {
            containers: known(listed.value, at),
            lastAnswerAt: at,
          },
        ],
      ]),
      ownerReadingsOf(second.lifecycle),
    );
    const view = views.find((entry) => entry.workspaceId === workspaceId);
    if (view === undefined) {
      fail(6, "readWorkspaceViews has no view of the adopted workspace");
    }
    if (!view.shown.adopted) {
      fail(6, "the view is not adopted");
    }
    if (view.shown.stored !== record.state) {
      fail(6, `the view stored state is ${view.shown.stored} and not ${record.state}`);
    }
    const changes = state.observation.commands.filter((entry) => isChangeCommand(entry.argv));
    if (changes.length > 0) {
      const text = changes.map((entry) => entry.argv.join(" ")).join("; ");
      fail(6, `commands that are changes: ${text}`);
    }
    console.log(
      `second controller sent only reads (${state.observation.commands.length} commands)`,
    );
  } finally {
    state.observation.recording = false;
  }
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
  const engine = state.target.engine;
  for (const workspaceId of state.workspaceIds) {
    const names = workspaceNames(workspaceId);
    for (const name of [names.main, names.gate, names.newGate, names.engine]) {
      await removeKind(engine, "container", name);
    }
    await removeKind(engine, "network", names.network);
    for (const name of [
      names.codeVolume,
      names.homeVolume,
      names.engineVolume,
      names.ownerVolume,
    ]) {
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
  if (state.imagesBeforeKnown) {
    const current = await readImageIds(engine);
    if (current !== undefined) {
      for (const image of current) {
        if (!state.imagesBefore.has(image)) {
          await removeKind(engine, "image", image);
        }
      }
    }
  }
  if (state.repository !== undefined) {
    rmSync(state.repository, { recursive: true, force: true });
  }
  rmSync(state.home, { recursive: true, force: true });
  if (state.secondHome !== undefined) {
    rmSync(state.secondHome, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s8-"));
  const observation: Observation = { recording: false, commands: [] };
  const target: E2eTarget = {
    name: "podman@local",
    engine: {
      kind: "podman" satisfies EngineKind,
      program: "podman",
      route: { kind: "local" },
      clock: systemClock,
      observe: (argv, timeLimitMs) => {
        if (observation.recording) {
          observation.commands.push({ argv: [...argv], timeLimitMs });
        }
      },
    },
    home,
    settings: {},
    runId: makeRunId(),
    async cleanup() {},
  };
  const state: DemoState = {
    home,
    workspaceIds: [],
    target,
    observation,
    controllers: new Set(),
    child: undefined,
    history: [],
    outNetworkExisted: await objectExists(target.engine, "network", OUT_NETWORK),
    hostMarkExisted: await objectExists(target.engine, "volume", HOST_MARK),
    imagesBefore: new Set(),
    imagesBeforeKnown: false,
  };
  const beforeImages = await readImageIds(target.engine);
  if (beforeImages !== undefined) {
    state.imagesBefore = beforeImages;
    state.imagesBeforeKnown = true;
  }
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
    state.controllers.add(controller);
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

    const stopHistory = startHistory(state, controller);
    let workspaceId: string;
    try {
      workspaceId = await step1(state, controller);
      console.log("STEP 1 OK: the workspace stopped and kept its three volumes");
      await step2(state, controller, workspaceId);
      console.log("STEP 2 OK: the restart kept the file and continued the agent");
      await step3(state, controller, workspaceId);
      console.log("STEP 3 OK: the stop command ended the restart and recorded no failed start");
    } finally {
      stopHistory();
    }
    await step4(state, controller, workspaceId);
    console.log("STEP 4 OK: the host check stopped the running container of the stopped workspace");
    await step5(state, controller, workspaceId);
    console.log("STEP 5 OK: a new controller stopped the workspace after the killed stop");
    await step6(state, workspaceId);
    console.log("STEP 6 OK: a second controller adopted the workspace and sent only reads");
    console.log("M2-S8 DEMO PASSED");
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
