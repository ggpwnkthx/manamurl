import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { controllerFiles } from "../../src/controller/data-model/controller-files";
import { listBranches } from "../../src/controller/git-flow/mirror";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import type { Outcome } from "../../src/shared/outcome";
import { directoryLines } from "../../src/shared/project-view";
import { projectKind } from "../../src/shared/records/projects";
import { refreshLines } from "../../src/shared/refresh-view";
import { makeGitRepository } from "../../src/testing/git-repository";
import { type GitServer, startGitServer } from "../../src/testing/git-server";
import { runProgram } from "../../src/testing/run-program";

function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

function failStep(step: number, cause: string): number {
  process.stderr.write(`STEP ${step} FAILED: ${cause}\n`);
  return 1;
}

function causeOf(result: Outcome<unknown, string>): string {
  if (result.kind === "success") {
    return "";
  }
  if (result.kind === "unknown") {
    return `not known: ${result.message}`;
  }
  return result.message;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, resolve);
  });
}

async function createBranch(repoPath: string, branch: string): Promise<string | undefined> {
  const result = await runProgram(["git", "-C", repoPath, "branch", branch]);
  if (result.kind === "failure") {
    return result.message;
  }
  if (result.kind === "unknown") {
    return `not known: ${result.message}`;
  }
  if (result.value.exitCode !== 0) {
    return (
      result.value.stderr.trim() || `git branch ${branch} exited with ${result.value.exitCode}`
    );
  }
  return undefined;
}

async function main(): Promise<number> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m1-s5-"));
  let controller: Controller | undefined;
  let server: GitServer | undefined;
  let repoPath: string | undefined;

  try {
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: systemClock,
      ids: systemIdSource,
    });
    if (started.kind !== "success") {
      return failStep(1, causeOf(started));
    }
    controller = started.value;

    const made = await makeGitRepository({});
    if (made.kind !== "success") {
      return failStep(1, made.message);
    }
    repoPath = made.value.path;
    for (const branch of ["dev", "x"]) {
      const branchCause = await createBranch(repoPath, branch);
      if (branchCause !== undefined) {
        return failStep(1, branchCause);
      }
    }
    server = await startGitServer(dirname(repoPath));

    const preview = await controller.projects.preview(repoPath);
    if (preview.kind !== "success") {
      return failStep(1, causeOf(preview));
    }
    for (const line of directoryLines(preview.value.branches)) {
      writeLine(line);
    }
    writeLine("STEP 1 OK: showed the branches before the addition");

    const added = await controller.projects.add(
      { kind: "person" },
      { source: server.url(basename(repoPath)) },
    );
    if (added.kind !== "success") {
      return failStep(2, causeOf(added));
    }
    const id = added.value.id;
    const mirror = controllerFiles(controller.directories).mirror(id);
    const branches = await listBranches(controller.clock, mirror);
    if (branches.kind !== "success") {
      return failStep(2, causeOf(branches));
    }
    for (const branch of branches.value) {
      writeLine(branch.name);
    }
    writeLine("STEP 2 OK: added the project and listed its mirror branches");

    const refused = await controller.projects.set({ kind: "person" }, id, {
      cpus: 2,
      memoryMb: "4g",
    });
    if (refused.kind === "success") {
      return failStep(3, "the set with the wrong memory limit succeeded");
    }
    if (refused.kind === "unknown") {
      return failStep(3, `not known: ${refused.message}`);
    }
    writeLine(refused.message);
    const afterSet = controller.store.get(projectKind, [id]);
    if (afterSet.found && "cpus" in afterSet.item.settings) {
      return failStep(3, "the project has cpus after the refused set");
    }
    writeLine("STEP 3 OK: refused the wrong memory limit and stored no value");

    await server.stop();
    server = undefined;
    const refreshed = await controller.refresher.refresh(id);
    if (refreshed.kind === "success") {
      return failStep(4, "the refresh did not fail while the server was stopped");
    }
    const stored = controller.store.list(projectKind).find((entry) => entry.value.id === id);
    if (stored === undefined) {
      return failStep(4, `the project ${id} is absent from the store`);
    }
    const record = stored.value;
    if (record.refreshFailure === undefined) {
      return failStep(4, "the project record has no refresh failure");
    }
    for (const line of refreshLines(
      { refreshedAt: record.refreshedAt ?? 0, failure: record.refreshFailure },
      controller.clock.now(),
    )) {
      writeLine(line);
    }
    writeLine("STEP 4 OK: refreshed with the git server stopped");

    const settingsPath = controllerFiles(controller.directories).globalSettings;
    writeFileSync(settingsPath, JSON.stringify({ alow: [] }));
    const deadline = controller.clock.now() + 5000;
    let unknownNames = controller.settings.state().unknownNames;
    while (!unknownNames.includes("alow")) {
      if (controller.clock.now() >= deadline) {
        return failStep(
          5,
          `the settings file did not report alow; unknown names: ${JSON.stringify(unknownNames)}`,
        );
      }
      await delay(50);
      unknownNames = controller.settings.state().unknownNames;
    }
    for (const name of unknownNames) {
      writeLine(name);
    }
    writeLine("STEP 5 OK: the settings file reported the unknown name alow");

    writeLine("M1-S5 DEMO PASSED");
    return 0;
  } finally {
    try {
      if (controller !== undefined) {
        await controller.stop();
      }
    } finally {
      try {
        if (server !== undefined) {
          await server.stop();
        }
      } finally {
        rmSync(home, { recursive: true, force: true });
        if (repoPath !== undefined) {
          rmSync(repoPath, { recursive: true, force: true });
        }
      }
    }
  }
}

process.exitCode = await main();
