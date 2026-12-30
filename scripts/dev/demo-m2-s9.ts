import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import type { Controller } from "../../src/controller/components/start-controller";
import type { HostEngine, ProgramResult } from "../../src/controller/containers/host-engine";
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
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { ownerReadingsOf, readWorkspaceViews } from "../../src/controller/lifecycle/workspace-view";
import { ownIdentity } from "../../src/controller/store/controller-identity";
import { planTakeover, takeOver } from "../../src/controller/store/takeover";
import { planTakeoverAll, takeOverAll } from "../../src/controller/store/takeover-all";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { OWNER_FILE, ownershipSchema } from "../../src/shared/ownership";
import { newOperationId } from "../../src/shared/records/identifiers";
import { workspaceKind } from "../../src/shared/records/projects";
import type { E2eTarget } from "../../src/testing/e2e-target";
import { openDemoController } from "./demo-controller";

const TASK_PROMPT = "M2-S9 demonstration task";
const WAIT_LIMIT_MS = 60000;
const STATE_POLL_MS = 20;
const OUT_NETWORK = "manamurl-out";
const HOST_MARK = "manamurl-host";

const AGENT: AgentCommands = {
  first: (text) => ["/home/agent/test-agent.sh", text],
  resume: () => ["/home/agent/test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

type OwnerRecord = ReturnType<typeof ownershipSchema.parse>;

type DemoState = {
  target: E2eTarget;
  homes: string[];
  repository?: string;
  projectId?: string;
  workspaceIds: string[];
  controllers: Set<Controller>;
  imagesBefore: Set<string>;
  imagesBeforeKnown: boolean;
  outNetworkExisted: boolean;
  hostMarkExisted: boolean;
};

function makeRunId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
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
  throw new Error(`STEP ${step}: ${message}`);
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

async function makeRepository(): Promise<string> {
  const path = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s9-repo-"));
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
  await Bun.write(join(path, "README.md"), "M2-S9 demo repository\n");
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

async function readOwner(engine: HostEngine, workspaceId: string): Promise<OwnerRecord> {
  const result = await execInMain(engine, workspaceId, ["cat", OWNER_FILE]);
  if (result.exitCode !== 0) {
    throw new Error(`cat ${OWNER_FILE} exited ${result.exitCode}: ${result.stderr.trim()}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.stdout.trim());
  } catch (error) {
    throw new Error(`the ownership record is not JSON: ${errorMessage(error)}`);
  }
  const checked = ownershipSchema.safeParse(parsed);
  if (!checked.success) {
    throw new Error("the ownership record has no valid fields");
  }
  return checked.data;
}

async function agentPidOrUndefined(
  engine: HostEngine,
  workspaceId: string,
): Promise<string | undefined> {
  const result = await execInMain(engine, workspaceId, ["cat", "/tmp/manamurl-agent.pid"]);
  if (result.exitCode !== 0) {
    return undefined;
  }
  const text = result.stdout.trim();
  return text === "" ? undefined : text;
}

async function readAgentPid(engine: HostEngine, workspaceId: string): Promise<string> {
  let pid: string | undefined;
  await waitFor(async () => {
    pid = await agentPidOrUndefined(engine, workspaceId);
    return pid !== undefined;
  }, "the test agent to write its process identifier");
  if (pid === undefined) {
    throw new Error("the test agent did not write its process identifier");
  }
  return pid;
}

function addWorkspaceId(state: DemoState, workspaceId: string): void {
  if (!state.workspaceIds.includes(workspaceId)) {
    state.workspaceIds.push(workspaceId);
  }
}

function linkIsOpen(controller: Controller, workspaceId: string): boolean {
  const found = controller.lifecycle.links.get(workspaceId);
  return found.found && found.item.status().state === "open";
}

async function deleteStore(home: string): Promise<void> {
  const state = join(home, "state");
  const entries = await readdir(state);
  for (const entry of entries) {
    if (entry === "store.db" || entry.startsWith("store.db-") || entry === "store.owner") {
      await rm(join(state, entry), { recursive: true, force: true });
    }
  }
}

async function cleanUp(state: DemoState): Promise<void> {
  for (const controller of state.controllers) {
    for (const stored of controller.store.list(workspaceKind)) {
      addWorkspaceId(state, stored.value.id);
    }
  }
  for (const controller of [...state.controllers]) {
    state.controllers.delete(controller);
    await controller.stop().catch(() => undefined);
  }
  const engine = state.target.engine;
  try {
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
    await state.target.cleanup();
  } finally {
    for (const home of state.homes) {
      rmSync(home, { recursive: true, force: true });
    }
    if (state.repository !== undefined) {
      rmSync(state.repository, { recursive: true, force: true });
    }
  }
}

async function main(): Promise<void> {
  const targetHome = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s9-target-"));
  const target: E2eTarget = {
    name: "podman@local",
    engine: {
      kind: "podman",
      program: "podman",
      route: { kind: "local" },
      clock: systemClock,
    },
    home: targetHome,
    settings: {},
    runId: makeRunId(),
    async cleanup() {
      rmSync(targetHome, { recursive: true, force: true });
    },
  };
  const homeA = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s9-a-"));
  const homeB = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s9-b-"));
  const state: DemoState = {
    target,
    homes: [homeA, homeB],
    workspaceIds: [],
    controllers: new Set(),
    imagesBefore: new Set(),
    imagesBeforeKnown: false,
    outNetworkExisted: false,
    hostMarkExisted: false,
  };
  const engine = target.engine;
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
    state.repository = await makeRepository();
    const a = await openDemoController({ home: homeA, agent: AGENT, engine });
    state.controllers.add(a);
    const hostResult = a.lifecycle.hostOf(LOCAL_HOST_ID);
    if (hostResult.kind !== "success") {
      fail(1, `hostOf failed: ${outcomeMessage(hostResult)}`);
    }
    const hostEngine = hostResult.value.engine;
    const added = await a.projects.add({ kind: "person" }, { source: state.repository });
    if (added.kind !== "success") {
      fail(1, `projects.add failed: ${outcomeMessage(added)}`);
    }
    state.projectId = added.value.id;
    const script = readFileSync(join(import.meta.dir, "../../src/testing/test-agent.sh"), "utf8");
    const firstLineEnd = script.indexOf("\n");
    const firstLine = firstLineEnd === -1 ? `${script}\n` : script.slice(0, firstLineEnd + 1);
    const rest = firstLineEnd === -1 ? "" : script.slice(firstLineEnd + 1);
    const setup = `cat > /home/agent/test-agent.sh <<'MANAMURL_TEST_AGENT_SCRIPT'\n${firstLine}echo $$ > /tmp/manamurl-agent.pid\n${rest}MANAMURL_TEST_AGENT_SCRIPT\nchmod 0755 /home/agent/test-agent.sh`;
    const configured = await a.projects.set({ kind: "person" }, state.projectId, {
      networkMode: "open",
      setup,
    });
    if (configured.kind !== "success") {
      fail(1, `projects.set failed: ${outcomeMessage(configured)}`);
    }

    const first = await createWorkspace(a.lifecycle, {
      projectId: state.projectId,
      hostId: LOCAL_HOST_ID,
      name: "take-first",
      taskPrompt: TASK_PROMPT,
    });
    if (first.kind !== "success") {
      fail(1, `createWorkspace failed: ${outcomeMessage(first)}`);
    }
    const firstId = first.value.workspaceId;
    addWorkspaceId(state, firstId);
    const second = await createWorkspace(a.lifecycle, {
      projectId: state.projectId,
      hostId: LOCAL_HOST_ID,
      name: "take-second",
      taskPrompt: TASK_PROMPT,
    });
    if (second.kind !== "success") {
      fail(1, `createWorkspace failed: ${outcomeMessage(second)}`);
    }
    const secondId = second.value.workspaceId;
    addWorkspaceId(state, secondId);
    await readAgentPid(hostEngine, firstId);
    await readAgentPid(hostEngine, secondId);
    await waitFor(
      () => linkIsOpen(a, firstId) && linkIsOpen(a, secondId),
      "the first controller to open both links",
    );
    const aId = ownIdentity(a.store).controllerId;
    const firstOwner = await readOwner(hostEngine, firstId);
    const secondOwner = await readOwner(hostEngine, secondId);
    console.log(`ownership ${firstId} ${JSON.stringify(firstOwner)}`);
    console.log(`ownership ${secondId} ${JSON.stringify(secondOwner)}`);
    if (firstOwner.controllerId !== aId || secondOwner.controllerId !== aId) {
      fail(1, "the ownership records do not name the first controller");
    }
    console.log("STEP 1 OK: the first controller made two workspaces with its ownership record");

    const beforeChange = await readOwner(hostEngine, firstId);
    const overwrite = await execInMain(hostEngine, firstId, [
      "sh",
      "-c",
      `printf 'changed\\n' > ${OWNER_FILE}`,
    ]);
    if (overwrite.exitCode === 0) {
      fail(2, "the main container changed the ownership record");
    }
    const errorText = overwrite.stderr.trim();
    if (errorText === "") {
      fail(2, "the failed change gave no error text");
    }
    console.log(`change error ${errorText}`);
    const afterChange = await readOwner(hostEngine, firstId);
    if (
      afterChange.controllerId !== beforeChange.controllerId ||
      afterChange.revision !== beforeChange.revision
    ) {
      fail(2, "the ownership record changed after the failed write");
    }
    console.log("STEP 2 OK: the main container cannot change the ownership record");

    const b = await openDemoController({ home: homeB, agent: AGENT, engine });
    state.controllers.add(b);
    await waitFor(
      () =>
        b.store.get(workspaceKind, [firstId]).found && b.store.get(workspaceKind, [secondId]).found,
      "the second controller to adopt both workspaces",
    );
    const refused = await stopWorkspace(b.lifecycle, firstId);
    if (refused.kind !== "failure" || refused.reason !== "adopted") {
      fail(3, `stopWorkspace from the second controller gave ${outcomeMessage(refused)}`);
    }
    console.log(`stop refusal ${refused.reason}: ${refused.message}`);
    console.log("STEP 3 OK: the second controller adopted both workspaces and cannot stop one");

    const plan = await planTakeover(b.lifecycle, firstId);
    if (plan.kind !== "success") {
      fail(4, `planTakeover failed: ${outcomeMessage(plan)}`);
    }
    console.log(`plan ${plan.value.effect}`);
    if (!plan.value.effect.includes("has a link to it now")) {
      fail(4, `the plan does not name the link of the owner: ${plan.value.effect}`);
    }
    const firstLinkBefore = a.lifecycle.links.get(firstId);
    if (!firstLinkBefore.found) {
      fail(4, "the first controller has no link before the takeover");
    }
    const pidBefore = await readAgentPid(hostEngine, firstId);
    const takenFirst = await takeOver(b.lifecycle, {
      operationId: newOperationId(b.ids, b.clock),
      workspaceId: firstId,
      by: "person",
      expected: plan.value.expected,
    });
    if (takenFirst.kind !== "success") {
      fail(4, `takeOver failed: ${outcomeMessage(takenFirst)}`);
    }
    const bId = ownIdentity(b.store).controllerId;
    const ownerAfterFirst = await readOwner(hostEngine, firstId);
    console.log(`owner ${ownerAfterFirst.controllerId} ${ownerAfterFirst.controllerName}`);
    if (ownerAfterFirst.controllerId !== bId) {
      fail(4, "the ownership record does not name the second controller after the takeover");
    }
    const pidAfter = await readAgentPid(hostEngine, firstId);
    console.log(`agent pid ${pidAfter}`);
    if (pidAfter !== pidBefore) {
      fail(4, `the process identifier of the agent changed from ${pidBefore} to ${pidAfter}`);
    }
    console.log(
      "STEP 4 OK: the second controller took over the first workspace and kept the agent",
    );

    await waitFor(
      () =>
        a.problems.present().some((problem) => problem.key === `ownership:${firstId}`) &&
        firstLinkBefore.found &&
        firstLinkBefore.item.status().state === "closed",
      "the first controller to learn of the loss of the first workspace",
    );
    const lost = a.problems.present().filter((problem) => problem.key === `ownership:${firstId}`);
    const problem = lost[0];
    if (lost.length !== 1 || problem === undefined) {
      fail(5, `the first controller has ${lost.length} problems about the first workspace`);
    }
    console.log(`problem ${problem.error.what}`);
    const linkState = firstLinkBefore.found ? firstLinkBefore.item.status().state : "closed";
    console.log(`link ${linkState}`);
    if (linkState !== "closed") {
      fail(5, `the link of the first controller is ${linkState}`);
    }

    const secondLinkBefore = a.lifecycle.links.get(secondId);
    if (!secondLinkBefore.found) {
      fail(5, "the first controller has no link to the second workspace before the takeover");
    }
    const planSecond = await planTakeover(b.lifecycle, secondId);
    if (planSecond.kind !== "success") {
      fail(5, `planTakeover failed for the second workspace: ${outcomeMessage(planSecond)}`);
    }
    const takenSecond = await takeOver(b.lifecycle, {
      operationId: newOperationId(b.ids, b.clock),
      workspaceId: secondId,
      by: "person",
      expected: planSecond.value.expected,
    });
    if (takenSecond.kind !== "success") {
      fail(5, `takeOver failed for the second workspace: ${outcomeMessage(takenSecond)}`);
    }
    const ownerAfterSecond = await readOwner(hostEngine, secondId);
    if (ownerAfterSecond.controllerId !== bId) {
      fail(5, "the ownership record does not name the second controller for the second workspace");
    }
    await waitFor(
      () =>
        a.problems.present().some((problemEntry) => problemEntry.key === `ownership:${secondId}`) &&
        secondLinkBefore.found &&
        secondLinkBefore.item.status().state === "closed",
      "the first controller to learn of the loss of the second workspace",
    );
    console.log(
      "STEP 5 OK: the first controller got the problem and closed link, and B took workspace two",
    );

    await b.stop();
    state.controllers.delete(b);
    await deleteStore(homeB);
    const b2 = await openDemoController({ home: homeB, agent: AGENT, engine });
    state.controllers.add(b2);
    const bIdAgain = ownIdentity(b2.store).controllerId;
    console.log(`controller identifier ${bIdAgain}`);
    if (bIdAgain !== bId) {
      fail(6, `the controller identifier changed from ${bId} to ${bIdAgain}`);
    }
    await waitFor(
      () =>
        b2.store.get(workspaceKind, [firstId]).found &&
        b2.store.get(workspaceKind, [secondId]).found,
      "the restarted controller to adopt both workspaces",
    );
    await waitFor(
      () =>
        [firstId, secondId].every((workspaceId) => {
          const reading = ownerReadingsOf(b2.lifecycle).get(workspaceId);
          return reading.kind === "success" && reading.value !== null;
        }),
      "the restarted controller to read the owner of both workspaces",
    );
    const status = b2.hosts.status(LOCAL_HOST_ID);
    const containers = status.containers;
    if (!containers.known) {
      fail(6, `the containers of the host are not known: ${containers.cause}`);
    }
    const at = b2.clock.now();
    const views = readWorkspaceViews(
      b2.lifecycle,
      new Map([
        [
          LOCAL_HOST_ID,
          {
            containers,
            lastAnswerAt: status.lastGoodCheck ?? at,
          },
        ],
      ]),
      ownerReadingsOf(b2.lifecycle),
    );
    const plannedAll = await planTakeoverAll(b2.lifecycle, views, bIdAgain);
    if (plannedAll.plans.length !== 2) {
      fail(6, `planTakeoverAll made ${plannedAll.plans.length} plans`);
    }
    if (plannedAll.notKnown.length !== 0) {
      fail(6, `planTakeoverAll named ${plannedAll.notKnown.length} unknown entries`);
    }
    const results = await takeOverAll(b2.lifecycle, plannedAll.plans);
    if (results.length !== 2) {
      fail(6, `takeOverAll gave ${results.length} results`);
    }
    for (const entry of results) {
      if (entry.result.kind !== "success") {
        fail(6, `takeOverAll failed for ${entry.workspaceId}: ${outcomeMessage(entry.result)}`);
      }
      console.log(
        `result ${entry.workspaceId} success earlier owner ${entry.result.value.earlierOwner ?? "none"}`,
      );
    }
    const firstFinalOwner = await readOwner(hostEngine, firstId);
    const secondFinalOwner = await readOwner(hostEngine, secondId);
    if (firstFinalOwner.controllerId !== bIdAgain || secondFinalOwner.controllerId !== bIdAgain) {
      fail(6, "the final ownership records do not name the restarted controller");
    }
    console.log(
      "STEP 6 OK: the restarted controller kept its identifier and took over both workspaces",
    );
    console.log("M2-S9 DEMO PASSED");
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
