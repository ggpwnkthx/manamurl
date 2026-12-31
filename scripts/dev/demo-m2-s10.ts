import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import { readLastAudit } from "../../src/controller/containers/audit-record";
import type { HostEngine, ProgramResult } from "../../src/controller/containers/host-engine";
import { decideCall, profileFor } from "../../src/controller/containers/seccomp-profile";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import type { ObjectKind } from "../../src/controller/engine-results/classify";
import {
  changeEngine,
  type EngineAccess,
  readEngine,
} from "../../src/controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { decideNestedEngine } from "../../src/controller/nested-engine/host-conditions";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { workspaceKind } from "../../src/shared/records/projects";
import { makeGitRepository } from "../../src/testing/git-repository";
import { openDemoController } from "./demo-controller";

const TASK_PROMPT = "M2-S10 demonstration task";
const OUT_NETWORK = "manamurl-out";
const HOST_MARK = "manamurl-host";
const AGENT: AgentCommands = {
  first: (text) => ["/home/agent/test-agent.sh", text],
  resume: () => ["/home/agent/test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

type DemoController = Awaited<ReturnType<typeof openDemoController>>;

type DemoState = {
  home: string;
  repository?: string;
  projectId?: string;
  workspaceIds: string[];
  controller: DemoController | undefined;
  engine: EngineAccess;
  imagesBefore: Set<string>;
  imagesBeforeKnown: boolean;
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

function fail(step: number, message: string): never {
  throw new Error(`STEP ${step}: ${message}`);
}

function addWorkspaceId(state: DemoState, workspaceId: string): void {
  if (!state.workspaceIds.includes(workspaceId)) {
    state.workspaceIds.push(workspaceId);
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

async function execInMain(
  engine: HostEngine,
  workspaceId: string,
  argv: string[],
): Promise<ProgramResult> {
  const names = workspaceNames(workspaceId);
  const result = await engine.run(["exec", names.main, ...argv]);
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
    case "unknown":
      throw new Error(`exec ${argv.join(" ")} failed: ${outcomeMessage(result)}`);
    default:
      return assertNever(result);
  }
}

async function cleanUp(state: DemoState): Promise<void> {
  const controller = state.controller;
  if (controller !== undefined) {
    state.controller = undefined;
    for (const stored of controller.store.list(workspaceKind)) {
      addWorkspaceId(state, stored.value.id);
    }
    await controller.stop().catch(() => undefined);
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

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s10-"));
  const engine: EngineAccess = {
    kind: "podman",
    program: "podman",
    route: { kind: "local" },
    clock: systemClock,
  };
  const state: DemoState = {
    home,
    controller: undefined,
    workspaceIds: [],
    engine,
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

  let passed = false;
  try {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      fail(1, `the processor ${process.arch} has no container program`);
    }
    const built = await buildContainerProgram(process.arch);
    if (built !== 0) {
      fail(1, "the container program did not build");
    }
    const made = await makeGitRepository({ "README.md": "M2-S10 demo repository\n" });
    if (made.kind !== "success") {
      fail(1, `makeGitRepository failed: ${made.message}`);
    }
    state.repository = made.value.path;

    const controller = await openDemoController({ home, agent: AGENT });
    state.controller = controller;
    const added = await controller.projects.add({ kind: "person" }, { source: state.repository });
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

    const status = controller.hosts.status(LOCAL_HOST_ID);
    const answer = decideNestedEngine(status.facts);
    console.log(`nested engine ${JSON.stringify(answer)}`);
    console.log("STEP 1 OK: the host answers if it can run a nested engine");

    const hostResult = controller.lifecycle.hostOf(LOCAL_HOST_ID);
    if (hostResult.kind !== "success") {
      fail(2, `hostOf failed: ${outcomeMessage(hostResult)}`);
    }
    const hostEngine = hostResult.value.engine;
    const created = await createWorkspace(controller.lifecycle, {
      projectId: state.projectId,
      hostId: LOCAL_HOST_ID,
      name: "nested-demo",
      taskPrompt: TASK_PROMPT,
      values: { nested: true, networkMode: "public" },
    });
    if (created.kind !== "success") {
      fail(2, `createWorkspace failed: ${outcomeMessage(created)}`);
    }
    const workspaceId = created.value.workspaceId;
    addWorkspaceId(state, workspaceId);
    const names = workspaceNames(workspaceId);
    const audit = readLastAudit(controller.store, workspaceId);
    if (!audit.found) {
      fail(2, "the workspace has no audit result");
    }
    if (!audit.item.passed) {
      fail(2, "the audit of the workspace did not pass");
    }
    for (const name of [names.main, names.gate, names.engine]) {
      const checks = Object.entries(audit.item.checks).filter(([key]) =>
        key.startsWith(`${name}/`),
      );
      if (checks.length === 0) {
        fail(2, `the audit names no checks for ${name}`);
      }
      console.log(`${name} ${JSON.stringify(Object.fromEntries(checks))}`);
    }
    console.log(
      "STEP 2 OK: the workspace starts with a nested engine and its three containers pass the audit",
    );

    const info = await execInMain(hostEngine, workspaceId, [
      "docker",
      "info",
      "--format",
      "{{.ServerVersion}}",
    ]);
    if (info.exitCode !== 0) {
      fail(3, `docker info exited ${info.exitCode}: ${info.stderr.trim()}`);
    }
    const version = info.stdout.trim();
    if (version === "") {
      fail(3, "docker info printed no server version");
    }
    console.log(`docker server version ${version}`);
    console.log("STEP 3 OK: the main container reaches the nested engine");

    const architecture = process.arch === "arm64" ? "arm64" : "x86_64";
    const profile = profileFor("engine", architecture);
    if (profile.kind !== "success") {
      fail(4, `profileFor failed: ${outcomeMessage(profile)}`);
    }
    const calls = ["bpf", "keyctl"] as const;
    for (const name of calls) {
      const decision = decideCall(profile.value, name, []);
      console.log(`${name} ${decision.action} ${decision.errnoRet}`);
      if (decision.action !== "SCMP_ACT_ERRNO") {
        fail(4, `the engine profile gives ${name} the action ${decision.action}`);
      }
    }
    console.log("STEP 4 OK: the engine profile refuses bpf and keyctl with SCMP_ACT_ERRNO");

    console.log("M2-S10 DEMO PASSED");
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
