import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HostEngine, ProgramResult } from "../../src/controller/containers/host-engine";
import { checkProfileIdentity } from "../../src/controller/containers/profile-identity";
import { removeWorkspaceVolume } from "../../src/controller/containers/remove-object";
import { type FlatProfile, profileFor } from "../../src/controller/containers/seccomp-profile";
import { ensureVolume } from "../../src/controller/containers/volumes";
import { workspaceLabels } from "../../src/controller/data-model/object-labels";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import type { E2eTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

type Inspected = { ok: true; item: unknown } | { ok: false; message: string };

type DemoState = {
  target: E2eTarget;
  home: string;
  workspaces: TestWorkspace[];
  engine?: HostEngine;
  step5Volume?: string;
  step5Owned: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function makeRunId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function printProgramResult(label: string, result: ProgramResult): void {
  console.log(`${label}: exit ${result.exitCode}`);
  if (result.stdout.length > 0) {
    console.log(result.stdout.trimEnd());
  }
  if (result.stderr.length > 0) {
    console.log(result.stderr.trimEnd());
  }
}

function outputOf(result: ProgramResult): string {
  return `${result.stdout}\n${result.stderr}`;
}

function labelsOf(kind: "container" | "volume", item: unknown): Record<string, string> | undefined {
  if (!isRecord(item)) {
    return undefined;
  }
  const source = kind === "container" ? item.Config : item;
  if (!isRecord(source)) {
    return undefined;
  }
  const labels = source.Labels;
  if (!isRecord(labels)) {
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(labels)) {
    if (typeof value !== "string") {
      return undefined;
    }
    result[key] = value;
  }
  return result;
}

async function inspectFound(
  engine: HostEngine,
  kind: "container" | "volume",
  name: string,
): Promise<Inspected> {
  const result = await engine.inspect(kind, name);
  switch (result.kind) {
    case "failure":
    case "unknown":
      return { ok: false, message: result.message };
    case "success":
      if (!result.value.found) {
        return { ok: false, message: `${name}: absent` };
      }
      return { ok: true, item: result.value.item };
    default:
      return assertNever(result);
  }
}

async function runStep1(state: DemoState): Promise<boolean> {
  const workspace = await makeTestWorkspace(state.target);
  state.workspaces.push(workspace);
  state.engine ??= workspace.engine;
  const names = workspaceNames(workspace.id);
  const projectId = `${state.target.runId}aaaa`;
  const entries: { kind: "container" | "volume"; name: string }[] = [
    { kind: "container", name: workspace.name },
    { kind: "volume", name: names.codeVolume },
    { kind: "volume", name: names.homeVolume },
    { kind: "volume", name: names.ownerVolume },
    { kind: "volume", name: repositoryVolumeName(projectId) },
  ];
  for (const entry of entries) {
    const inspected = await inspectFound(workspace.engine, entry.kind, entry.name);
    if (!inspected.ok) {
      console.error(`STEP 1: ${entry.name}: ${inspected.message}`);
      return false;
    }
    const labels = labelsOf(entry.kind, inspected.item);
    if (labels === undefined) {
      console.error(`STEP 1: ${entry.name} has no labels in its inspect report`);
      return false;
    }
    console.log(`${entry.kind} ${entry.name} labels ${JSON.stringify(labels)}`);
    if (labels["manamurl.managed"] !== "1") {
      console.error(`STEP 1: ${entry.name} has no manamurl.managed label`);
      return false;
    }
    if (labels["manamurl.project"] !== projectId) {
      console.error(`STEP 1: ${entry.name} has another project label`);
      return false;
    }
    if (entry.kind === "container" || entry.name !== repositoryVolumeName(projectId)) {
      if (labels["manamurl.workspace"] !== workspace.id) {
        console.error(`STEP 1: ${entry.name} has another workspace label`);
        return false;
      }
    }
  }
  return true;
}

async function runStep2(workspace: TestWorkspace): Promise<boolean> {
  const idResult = await workspace.exec(["id"]);
  const touchResult = await workspace.exec(["touch", "/usr/x"]);
  const unshareResult = await workspace.exec(["unshare", "-U", "true"]);
  printProgramResult("id", idResult);
  printProgramResult("touch /usr/x", touchResult);
  printProgramResult("unshare -U true", unshareResult);
  if (!outputOf(idResult).includes("uid=59000")) {
    console.error("STEP 2: id does not show uid=59000");
    return false;
  }
  const touchOutput = outputOf(touchResult);
  if (
    !touchOutput.includes("Read-only file system") &&
    !touchOutput.includes("Permission denied")
  ) {
    console.error("STEP 2: touch /usr/x does not show a read-only or denied file system");
    return false;
  }
  if (!outputOf(unshareResult).includes("Operation not permitted")) {
    console.error("STEP 2: unshare -U true does not show Operation not permitted");
    return false;
  }
  return true;
}

async function runStep3(
  workspace: TestWorkspace,
): Promise<{ ok: true; report: unknown } | { ok: false }> {
  const inspected = await inspectFound(workspace.engine, "container", workspace.name);
  if (!inspected.ok) {
    console.error(`STEP 3: ${inspected.message}`);
    return { ok: false };
  }
  const report = inspected.item;
  if (!isRecord(report)) {
    console.error("STEP 3: the inspect report is not an object");
    return { ok: false };
  }
  const mounts = report.Mounts;
  const hostConfig = report.HostConfig;
  if (!Array.isArray(mounts)) {
    console.error("STEP 3: Mounts is not an array");
    return { ok: false };
  }
  if (!isRecord(hostConfig)) {
    console.error("STEP 3: HostConfig is not an object");
    return { ok: false };
  }
  console.log(`Mounts ${JSON.stringify(mounts)}`);
  console.log(
    `Limits ${JSON.stringify({
      PidsLimit: hostConfig.PidsLimit,
      Memory: hostConfig.Memory,
      NanoCpus: hostConfig.NanoCpus,
    })}`,
  );
  const volumeMounts = mounts.filter((mount) => isRecord(mount) && mount.Type === "volume");
  if (volumeMounts.length !== 4) {
    console.error(`STEP 3: expected 4 volume mounts, saw ${volumeMounts.length}`);
    return { ok: false };
  }
  if (hostConfig.PidsLimit !== 512) {
    console.error(`STEP 3: PidsLimit is ${String(hostConfig.PidsLimit)} and not 512`);
    return { ok: false };
  }
  if (hostConfig.Memory !== 1073741824) {
    console.error(`STEP 3: Memory is ${String(hostConfig.Memory)} and not 1073741824`);
    return { ok: false };
  }
  if (hostConfig.NanoCpus !== 1500000000) {
    console.error(`STEP 3: NanoCpus is ${String(hostConfig.NanoCpus)} and not 1500000000`);
    return { ok: false };
  }
  return { ok: true, report };
}

async function runStep4(
  state: DemoState,
  workspace: TestWorkspace,
  report: unknown,
): Promise<boolean> {
  const first = await checkProfileIdentity(workspace.engine, "workspace", report);
  console.log(`profile identity ${JSON.stringify(first)}`);
  if (first.kind !== "success" || first.value !== true) {
    console.error("STEP 4: the workspace profile identity is not success");
    return false;
  }
  const profile = profileFor("workspace", workspace.engine.facts.architecture);
  switch (profile.kind) {
    case "failure":
    case "unknown":
      console.error(`STEP 4: ${profile.message}`);
      return false;
    case "success":
      break;
    default:
      return assertNever(profile);
  }
  const modified: FlatProfile = {
    ...profile.value,
    syscalls: [...profile.value.syscalls, { names: ["unshare"], action: "SCMP_ACT_ALLOW" }],
  };
  const second = await makeTestWorkspace(state.target, { profile: JSON.stringify(modified) });
  state.workspaces.push(second);
  const inspected = await inspectFound(second.engine, "container", second.name);
  if (!inspected.ok) {
    console.error(`STEP 4: ${inspected.message}`);
    return false;
  }
  const result = await checkProfileIdentity(second.engine, "workspace", inspected.item);
  console.log(`modified profile identity ${JSON.stringify(result)}`);
  if (result.kind !== "failure" || result.reason !== "different_profile") {
    console.error("STEP 4: the modified profile is not different_profile");
    return false;
  }
  return true;
}

async function runStep5(state: DemoState, workspace: TestWorkspace): Promise<boolean> {
  const name = workspaceNames("dddddd").codeVolume;
  const labels = workspaceLabels({ workspaceId: "dddddd", projectId: "ffffff" });
  state.step5Volume = name;
  state.engine ??= workspace.engine;
  const ensured = await ensureVolume(workspace.engine, name, labels);
  switch (ensured.kind) {
    case "failure":
      console.error(`STEP 5: ${ensured.message}`);
      return false;
    case "unknown":
      state.step5Owned = true;
      console.error(`STEP 5: ${ensured.message}`);
      return false;
    case "success":
      state.step5Owned = true;
      break;
    default:
      return assertNever(ensured);
  }
  const removed = await removeWorkspaceVolume(workspace.engine, name, {
    workspaceId: "dddddd",
    projectId: "eeeeee",
  });
  if (removed.kind !== "failure" || removed.reason !== "labels_differ") {
    switch (removed.kind) {
      case "success":
        console.error("STEP 5: removeWorkspaceVolume removed the volume instead of labels_differ");
        break;
      case "failure":
        console.error(`STEP 5: removeWorkspaceVolume gave ${removed.reason}: ${removed.message}`);
        break;
      case "unknown":
        console.error(`STEP 5: removeWorkspaceVolume gave unknown: ${removed.message}`);
        break;
      default:
        return assertNever(removed);
    }
    return false;
  }
  console.log(removed.message);
  const cleared = await workspace.engine.change(["volume", "rm", name]);
  switch (cleared.kind) {
    case "success":
      state.step5Owned = false;
      return true;
    case "failure":
    case "unknown":
      console.error(`STEP 5: volume rm: ${cleared.message}`);
      return false;
    default:
      return assertNever(cleared);
  }
}

async function cleanUp(state: DemoState): Promise<void> {
  if (state.step5Owned && state.step5Volume !== undefined && state.engine !== undefined) {
    const removed = await state.engine.change(["volume", "rm", state.step5Volume]);
    switch (removed.kind) {
      case "success":
        break;
      case "failure":
        if (removed.reason !== "absent") {
          console.error(`cleanup: ${removed.message}`);
          process.exitCode = 1;
        }
        break;
      case "unknown":
        console.error(`cleanup: ${removed.message}`);
        process.exitCode = 1;
        break;
      default:
        assertNever(removed);
    }
  }
  for (const workspace of state.workspaces) {
    try {
      await workspace.cleanup();
    } catch (error) {
      console.error(`cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
  }
  rmSync(state.home, { recursive: true, force: true });
}

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s1-"));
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
  const state: DemoState = { target, home, workspaces: [], step5Owned: false };
  let passed = false;
  try {
    if (!(await runStep1(state))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 1 OK: workspace objects exist with their labels");
    const workspace = state.workspaces[0];
    if (workspace === undefined) {
      console.error("STEP 1: no workspace");
      process.exitCode = 1;
      return;
    }
    if (!(await runStep2(workspace))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 2 OK: the workspace container has its user and limits");
    const step3 = await runStep3(workspace);
    if (!step3.ok) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 3 OK: mounts and resource limits agree");
    if (!(await runStep4(state, workspace, step3.report))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 4 OK: the profile identity detects the original and a changed profile");
    if (!(await runStep5(state, workspace))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 5 OK: removal refuses a volume of another identity");
    console.log("M2-S1 DEMO PASSED");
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
