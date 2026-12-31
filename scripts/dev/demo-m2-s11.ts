import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import type { Controller } from "../../src/controller/components/start-controller";
import { controllerFiles } from "../../src/controller/data-model/controller-files";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import { workspaceOutputs } from "../../src/controller/diagnostics/container-outputs";
import type { ObjectKind } from "../../src/controller/engine-results/classify";
import {
  changeEngine,
  type EngineAccess,
  readEngine,
} from "../../src/controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { resolveDirectories } from "../../src/controller/installation/directories";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { systemClock } from "../../src/shared/clock";
import { stripControlCharacters } from "../../src/shared/outside-text";
import { projectKind, workspaceKind } from "../../src/shared/records/projects";
import { makeGitRepository } from "../../src/testing/git-repository";
import { type GitServer, startGitServer } from "../../src/testing/git-server";
import { openDemoController } from "./demo-controller";

const TASK_PROMPT = "M2-S11 demonstration task";
const OUT_NETWORK = "manamurl-out";
const HOST_MARK = "manamurl-host";
const WAIT_LIMIT_MS = 5000;
const STATE_POLL_MS = 20;

const AGENT: AgentCommands = {
  first: (text) => ["/home/agent/test-agent.sh", text],
  resume: () => ["/home/agent/test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

type DemoState = {
  home: string;
  engine: EngineAccess;
  repository?: string;
  server: GitServer | undefined;
  projectId?: string;
  workspaceIds: string[];
  controllers: Set<Controller>;
  imagesBefore: Set<string>;
  imagesBeforeKnown: boolean;
  outNetworkExisted: boolean;
  hostMarkExisted: boolean;
};

class StepError extends Error {
  readonly step: number;

  constructor(step: number, message: string) {
    super(message);
    this.step = step;
  }
}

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

function addWorkspaceId(state: DemoState, workspaceId: string): void {
  if (!state.workspaceIds.includes(workspaceId)) {
    state.workspaceIds.push(workspaceId);
  }
}

function collectWorkspaceIds(state: DemoState): void {
  for (const controller of state.controllers) {
    for (const stored of controller.store.list(workspaceKind)) {
      addWorkspaceId(state, stored.value.id);
    }
  }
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

async function cleanUp(state: DemoState): Promise<void> {
  collectWorkspaceIds(state);
  for (const controller of [...state.controllers]) {
    state.controllers.delete(controller);
    await controller.stop().catch(() => undefined);
  }
  if (state.server !== undefined) {
    const server = state.server;
    state.server = undefined;
    await server.stop().catch(() => undefined);
  }
  const engine = state.engine;
  try {
    for (const workspaceId of state.workspaceIds) {
      const names = workspaceNames(workspaceId);
      for (const name of [names.engine, names.main, names.gate, names.newGate]) {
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
  } finally {
    if (state.repository !== undefined) {
      rmSync(state.repository, { recursive: true, force: true });
    }
    rmSync(state.home, { recursive: true, force: true });
  }
}

async function main(): Promise<number> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s11-"));
  const engine: EngineAccess = {
    kind: "podman",
    program: "podman",
    route: { kind: "local" },
    clock: systemClock,
  };
  const state: DemoState = {
    home,
    engine,
    server: undefined,
    workspaceIds: [],
    controllers: new Set(),
    imagesBefore: new Set(),
    imagesBeforeKnown: false,
    outNetworkExisted: false,
    hostMarkExisted: false,
  };
  const beforeImages = await readImageIds(engine);
  if (beforeImages !== undefined) {
    state.imagesBefore = beforeImages;
    state.imagesBeforeKnown = true;
  }
  state.outNetworkExisted = await objectExists(engine, "network", OUT_NETWORK);
  state.hostMarkExisted = await objectExists(engine, "volume", HOST_MARK);

  let currentStep = 1;
  let passed = false;
  try {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      fail(1, `the processor ${process.arch} has no container program`);
    }
    const built = await buildContainerProgram(process.arch);
    if (built !== 0) {
      fail(1, "the container program did not build");
    }

    const dirs = resolveDirectories(
      { ...process.env, MANAMURL_HOME: home },
      homedir(),
      tmpdir(),
      process.getuid?.() ?? 0,
    );
    const files = controllerFiles(dirs);
    const settingsPath = files.globalSettings;
    mkdirSync(dirname(settingsPath), { recursive: true, mode: 0o700 });
    const absentCa = join(home, "absent-ca.pem");
    writeFileSync(settingsPath, `${JSON.stringify({ build: { caFile: absentCa } })}\n`, "utf8");

    currentStep = 1;
    const made = await makeGitRepository({ "README.md": "M2-S11 demo repository\n" });
    if (made.kind !== "success") {
      fail(1, `makeGitRepository failed: ${made.message}`);
    }
    state.repository = made.value.path;
    const server = await startGitServer(dirname(made.value.path));
    state.server = server;

    const controller = await openDemoController({ home, agent: AGENT, engine });
    state.controllers.add(controller);
    const added = await controller.projects.add(
      { kind: "person" },
      { source: server.url(basename(made.value.path)) },
    );
    if (added.kind !== "success") {
      fail(1, `projects.add failed: ${outcomeMessage(added)}`);
    }
    state.projectId = added.value.id;
    const script = readFileSync(join(import.meta.dir, "../../src/testing/test-agent.sh"), "utf8");
    const setup = `cat > /home/agent/test-agent.sh <<'MANAMURL_TEST_AGENT_SCRIPT'\n${script}\nMANAMURL_TEST_AGENT_SCRIPT\nchmod 0755 /home/agent/test-agent.sh`;
    const configured = await controller.projects.set({ kind: "person" }, state.projectId, {
      setup,
    });
    if (configured.kind !== "success") {
      fail(1, `projects.set failed: ${outcomeMessage(configured)}`);
    }

    const refused = await createWorkspace(controller.lifecycle, {
      projectId: state.projectId,
      hostId: LOCAL_HOST_ID,
      name: "certificate-demo",
      taskPrompt: TASK_PROMPT,
    });
    console.log(`certificate failure ${outcomeMessage(refused)}`);
    if (refused.kind === "success") {
      fail(1, "a workspace started with an absent certificate file");
    }
    if (!refused.message.includes(absentCa)) {
      fail(
        1,
        `the failure does not name the certificate path ${absentCa}: ${outcomeMessage(refused)}`,
      );
    }
    writeFileSync(settingsPath, "{}\n", "utf8");
    await waitFor(
      () => controller.lifecycle.settings().settings.build.caFile === undefined,
      "the settings file to have no caFile",
    );
    console.log(
      "STEP 1 OK: the absent certificate file stopped the start with its path and the new settings have no caFile",
    );

    currentStep = 2;
    await server.stop();
    state.server = undefined;
    const started = await createWorkspace(controller.lifecycle, {
      projectId: state.projectId,
      hostId: LOCAL_HOST_ID,
      name: "refresh-demo",
      taskPrompt: TASK_PROMPT,
    });
    if (started.kind !== "success") {
      fail(2, `createWorkspace failed: ${outcomeMessage(started)}`);
    }
    const workspaceId = started.value.workspaceId;
    addWorkspaceId(state, workspaceId);
    const storedWorkspace = controller.store.get(workspaceKind, [workspaceId]);
    if (!storedWorkspace.found) {
      fail(2, `the workspace ${workspaceId} is absent from the store`);
    }
    const workspaceState = storedWorkspace.item.state;
    console.log(`state ${workspaceState}`);
    if (workspaceState !== "running") {
      fail(2, `the workspace state is ${workspaceState}`);
    }
    const storedProject = controller.store.get(projectKind, [state.projectId]);
    const refreshFailure = storedProject.found ? storedProject.item.refreshFailure : undefined;
    console.log(`refresh failure ${refreshFailure ?? ""}`);
    if (refreshFailure === undefined || refreshFailure.trim() === "") {
      fail(2, "the project record has no refresh failure after the server stopped");
    }
    console.log(
      "STEP 2 OK: a workspace of the project ran while the origin was stopped and named the refresh failure",
    );

    currentStep = 3;
    const outputs = await workspaceOutputs(controller.lifecycle, workspaceId);
    if (outputs.kind !== "success") {
      fail(3, `workspaceOutputs failed: ${outcomeMessage(outputs)}`);
    }
    if (outputs.value.length === 0) {
      fail(3, "workspaceOutputs gave no containers");
    }
    for (const entry of outputs.value) {
      if (!entry.output.known) {
        fail(3, `the output of ${entry.container} is not known: ${entry.output.cause}`);
      }
      const firstLine = stripControlCharacters(entry.output.text).split(/\r?\n/)[0] ?? "";
      console.log(`${entry.container} ${firstLine}`);
    }
    console.log("STEP 3 OK: each container of the workspace gave its name and first output line");

    currentStep = 4;
    collectWorkspaceIds(state);
    await controller.stop();
    state.controllers.delete(controller);
    writeFileSync(settingsPath, "{", "utf8");
    const reopened = await openDemoController({ home, agent: AGENT, engine });
    state.controllers.add(reopened);
    const refusedAgain = await createWorkspace(reopened.lifecycle, {
      projectId: state.projectId,
      hostId: LOCAL_HOST_ID,
      name: "settings-demo",
      taskPrompt: TASK_PROMPT,
    });
    console.log(`settings failure ${outcomeMessage(refusedAgain)}`);
    if (refusedAgain.kind === "success") {
      fail(4, "a workspace started with a settings file that is not JSON");
    }
    if (!refusedAgain.message.includes(settingsPath)) {
      fail(
        4,
        `the refusal does not name the settings file ${settingsPath}: ${outcomeMessage(refusedAgain)}`,
      );
    }
    if (refusedAgain.kind === "failure" && refusedAgain.reason !== "settings_not_correct") {
      fail(4, `the refusal reason is ${refusedAgain.reason}`);
    }
    console.log("STEP 4 OK: the second controller refused a workspace and named the settings file");
    console.log("M2-S11 DEMO PASSED");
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
