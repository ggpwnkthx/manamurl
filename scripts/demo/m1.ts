import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { controllerFiles } from "../../src/controller/data-model/controller-files";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { listBranches } from "../../src/controller/git-flow/mirror";
import { checkHost } from "../../src/controller/hosts/host-check";
import { LOCAL_HOST_ID, openHostRecords } from "../../src/controller/hosts/host-records";
import { enginePrograms } from "../../src/controller/hosts/select-engine";
import { buildSettingsOf } from "../../src/controller/images/build-settings";
import { createImageBuilder } from "../../src/controller/images/image-builder";
import { ensureWorkspaceImages } from "../../src/controller/images/image-set";
import { productPrograms } from "../../src/controller/images/workspace-image";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { hostKind } from "../../src/shared/records/hosts";
import { makeGitRepository } from "../../src/testing/git-repository";
import { runProgram } from "../../src/testing/run-program";
import { TestClock } from "../../src/testing/test-clock";

type StepOutcome = { ok: true; text: string } | { ok: false; cause: string };

function failed(cause: string): StepOutcome {
  return { ok: false, cause };
}

function sleepReal(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, resolve);
  });
}

function sameRecord(first: unknown, second: unknown): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

async function step1(controller: Controller): Promise<StepOutcome> {
  const deadline = systemClock.now() + 60000;
  let status = controller.hosts.status(LOCAL_HOST_ID);
  while (!(status.state === "online" && status.facts !== undefined)) {
    if (systemClock.now() >= deadline) {
      const detail = status.cause === undefined ? status.state : `${status.state}: ${status.cause}`;
      return failed(`the host did not become online within 60000 ms (${detail})`);
    }
    await sleepReal(100);
    status = controller.hosts.status(LOCAL_HOST_ID);
  }
  const facts = status.facts;
  if (facts === undefined) {
    return failed("the host has no facts");
  }
  const engine = facts.engine;
  const version = engine.version.known
    ? engine.version.value
    : `not known: ${engine.version.cause}`;
  const mode = engine.rootless.known
    ? engine.rootless.value
      ? "rootless"
      : "root"
    : `not known: ${engine.rootless.cause}`;
  console.log(`engine ${engine.kind}, version ${version}, mode ${mode}, state ${status.state}`);
  controller.hosts.stopChecks();
  return {
    ok: true,
    text: `${engine.kind} ${version} ${mode} ${status.state}`,
  };
}

async function step2(controller: Controller): Promise<StepOutcome> {
  const status = controller.hosts.status(LOCAL_HOST_ID);
  const facts = status.facts;
  if (facts === undefined) {
    return failed("the host has no facts");
  }
  const processorFact = facts.system.processor;
  if (!processorFact.known) {
    return failed(processorFact.cause);
  }
  const settingsResult = await buildSettingsOf(
    controller.settings.state().settings,
    processorFact.value,
  );
  if (settingsResult.kind !== "success") {
    return failed(settingsResult.message);
  }
  const accessResult = controller.hosts.access(LOCAL_HOST_ID);
  if (accessResult.kind !== "success") {
    return failed(accessResult.message);
  }
  const podman = accessResult.value.programs.podman;
  const builder = createImageBuilder();
  const request = {
    hostId: LOCAL_HOST_ID,
    engine: podman,
    settings: settingsResult.value,
    programs: productPrograms(),
    onProgress: () => {},
  };
  const first = await ensureWorkspaceImages(builder, request);
  if (first.kind !== "success") {
    return failed(first.message);
  }
  for (const name of [first.value.base, first.value.helper, first.value.workspace]) {
    const inspected = await inspectObject(podman, { kind: "image", name });
    if (inspected.kind !== "success") {
      return failed(inspected.message);
    }
    if (!inspected.value.found) {
      return failed(`the image ${name} is absent after the build`);
    }
    const data = inspected.value.item;
    console.log(`${data.name}: id=${data.id} labels=${JSON.stringify(data.labels)}`);
  }
  const second = await ensureWorkspaceImages(builder, request);
  if (second.kind !== "success") {
    return failed(second.message);
  }
  if (second.value.built.length > 0) {
    return failed(`the second build did not reuse the images: ${second.value.built.join(", ")}`);
  }
  console.log("reused");
  return { ok: true, text: "printed the images and the second build reused them" };
}

async function step3(controller: Controller, cleanupPaths: string[]): Promise<StepOutcome> {
  const made = await makeGitRepository({ "README.md": "Manamurl M1 demonstration\n" });
  if (made.kind !== "success") {
    return failed(made.message);
  }
  const repo = made.value;
  cleanupPaths.push(repo.path);
  const branch = await runProgram(["git", "-C", repo.path, "branch", "dev"]);
  if (branch.kind !== "success") {
    return failed(branch.message);
  }
  if (branch.value.exitCode !== 0) {
    return failed(`git branch dev failed: ${branch.value.stderr.trim()}`);
  }
  const added = await controller.projects.add({ kind: "person" }, { source: repo.path });
  if (added.kind !== "success") {
    return failed(added.message);
  }
  const project = added.value;
  const mirror = controllerFiles(controller.directories).mirror(project.id);
  const branches = await listBranches(controller.clock, mirror);
  if (branches.kind !== "success") {
    return failed(branches.message);
  }
  for (const entry of branches.value) {
    console.log(`${entry.name} ${entry.commit}`);
  }
  return { ok: true, text: `added project ${project.name} and printed the branches of its mirror` };
}

async function step4(controller: Controller, tempRoot: string): Promise<StepOutcome> {
  const engineDirectory = mkdtempSync(join(tempRoot, "engine-"));
  const script = join(engineDirectory, "podman");
  writeFileSync(script, "#!/bin/sh\nexec sleep 1000\n");
  chmodSync(script, 0o755);

  const clock = new TestClock(0);
  const records = openHostRecords(controller.store, systemIdSource);
  const before = controller.store.get(hostKind, [LOCAL_HOST_ID]);
  const pending = checkHost(
    {
      records,
      clock,
      reconcile: async () => {},
      starts: () => ({ inProgress: 0, failedInLastHour: 0 }),
    },
    LOCAL_HOST_ID,
    { kind: "podman", program: script, route: { kind: "local" }, clock },
    controller.hosts.status(LOCAL_HOST_ID),
  );
  await sleepReal(500);
  clock.advance(60000);
  const next = await pending;
  const after = controller.store.get(hostKind, [LOCAL_HOST_ID]);
  if (!next.containers.known) {
    console.log(`containers: not known: ${next.containers.cause}`);
  }
  if (!sameRecord(before, after)) {
    return failed("the host record changed after the check with an engine that does not answer");
  }
  if (next.containers.known) {
    return failed("the containers are known although the engine did not answer");
  }
  if (next.containers.cause !== "Time limit") {
    return failed(`the containers cause is not Time limit: ${next.containers.cause}`);
  }
  return {
    ok: true,
    text: "the unanswered engine gave containers: not known: Time limit and the host record is unchanged",
  };
}

function reportStep(number: number, outcome: StepOutcome): number {
  if (outcome.ok) {
    console.log(`STEP ${number} OK: ${outcome.text}`);
    return 0;
  }
  console.log(`STEP ${number} FAILED: ${outcome.cause}`);
  return 1;
}

async function main(): Promise<number> {
  const tempRoot = mkdtempSync(join(tmpdir(), "manamurl-m1-demo-"));
  const homeDirectory = join(tempRoot, "home");
  const runtimeDirectory = join(tempRoot, "runtime");
  const env: Record<string, string | undefined> = {
    ...process.env,
    MANAMURL_HOME: homeDirectory,
    XDG_RUNTIME_DIR: runtimeDirectory,
  };
  const cleanupPaths: string[] = [];
  let controller: Controller | undefined;

  try {
    const started = await startController({
      env,
      clock: systemClock,
      ids: systemIdSource,
      programs: enginePrograms({ kind: "local" }, systemClock),
    });
    if (started.kind !== "success") {
      console.log(`STEP 1 FAILED: ${started.message}`);
      return 1;
    }
    controller = started.value;

    const first = await step1(controller);
    if (reportStep(1, first) !== 0) {
      return 1;
    }
    const second = await step2(controller);
    if (reportStep(2, second) !== 0) {
      return 1;
    }
    const third = await step3(controller, cleanupPaths);
    if (reportStep(3, third) !== 0) {
      return 1;
    }
    const fourth = await step4(controller, tempRoot);
    if (reportStep(4, fourth) !== 0) {
      return 1;
    }
    console.log("M1 DEMO PASSED");
    return 0;
  } finally {
    if (controller !== undefined) {
      await controller.stop();
    }
    for (const path of cleanupPaths) {
      rmSync(path, { recursive: true, force: true });
    }
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

process.exitCode = await main();
