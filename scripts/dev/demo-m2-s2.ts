import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AuditResult } from "../../src/controller/containers/audit";
import { auditRecorder, readLastAudit } from "../../src/controller/containers/audit-record";
import { openStore, type Store } from "../../src/controller/store/store";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import type { Outcome } from "../../src/shared/outcome";
import { ALL_RECORD_KINDS } from "../../src/shared/records/all-kinds";
import type { E2eTarget } from "../../src/testing/e2e-target";
import {
  startTestWorkspace,
  type TestChange,
  type TestWorkspace,
} from "../../src/testing/workspace-target";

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
      return result.message;
    case "unknown":
      return `not known: ${result.message}`;
    default:
      return assertNever(result);
  }
}

async function runStep1(
  target: E2eTarget,
  workspaces: TestWorkspace[],
): Promise<{ audit: AuditResult; workspaceId: string } | undefined> {
  const started = await startTestWorkspace(target);
  workspaces.push(started.workspace);
  switch (started.result.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      console.error(`STEP 1: ${outcomeMessage(started.result)}`);
      return undefined;
    default:
      return assertNever(started.result);
  }
  const audit = started.audits[0];
  if (audit === undefined) {
    console.error("STEP 1: the startup recorded no audit");
    return undefined;
  }
  let allOk = true;
  for (const container of audit.containers) {
    for (const check of container.checks) {
      console.log(`${container.name} ${check.id} ${check.state} ${check.found}`);
      if (check.state !== "ok") {
        allOk = false;
      }
    }
  }
  if (!audit.passed || !allOk || audit.containers.length === 0) {
    console.error("STEP 1: the correct workspace did not pass every check");
    return undefined;
  }
  return { audit, workspaceId: started.workspace.id };
}

async function runStep2(target: E2eTarget, workspaces: TestWorkspace[]): Promise<boolean> {
  const cases: { change: TestChange; token: string }[] = [
    { change: { remove: ["--cap-drop"] }, token: "capabilities" },
    { change: { remove: ["--read-only"] }, token: "read-only-root" },
    { change: { remove: ["--security-opt seccomp=/dev/stdin"] }, token: "seccomp-profile" },
  ];
  for (const testCase of cases) {
    const started = await startTestWorkspace(target, testCase.change);
    workspaces.push(started.workspace);
    switch (started.result.kind) {
      case "success":
        console.error(`STEP 2: the weakened container with ${testCase.token} started`);
        return false;
      case "failure":
        console.log(started.result.message);
        console.log("the agent did not start");
        if (!started.result.message.includes(testCase.token)) {
          console.error(
            `STEP 2: the message does not contain ${testCase.token}: ${started.result.message}`,
          );
          return false;
        }
        break;
      case "unknown":
        console.error(`STEP 2: the audit is not known: ${started.result.message}`);
        return false;
      default:
        return assertNever(started.result);
    }
    if (started.stages.length !== 0) {
      console.error(
        `STEP 2: the stages of ${testCase.token} are not empty: ${started.stages.join(", ")}`,
      );
      return false;
    }
  }
  return true;
}

async function runStep3(target: E2eTarget, workspaces: TestWorkspace[]): Promise<boolean> {
  const started = await startTestWorkspace(target, undefined, async (workspace) => {
    const removed = await workspace.engine.change(["rm", "--force", workspace.name]);
    if (removed.kind !== "success") {
      console.error(`STEP 3: rm --force: ${outcomeMessage(removed)}`);
    }
  });
  workspaces.push(started.workspace);
  switch (started.result.kind) {
    case "success":
      console.error("STEP 3: the workspace without its main container passed the audit");
      return false;
    case "failure":
      console.log(started.result.message);
      if (!started.result.message.includes("container")) {
        console.error(`STEP 3: the message does not contain container: ${started.result.message}`);
        return false;
      }
      break;
    case "unknown":
      console.error(`STEP 3: the audit is not known: ${started.result.message}`);
      return false;
    default:
      return assertNever(started.result);
  }
  return true;
}

async function runStep4(store: Store, workspaceId: string, audit: AuditResult): Promise<boolean> {
  const recorded = await auditRecorder(store, workspaceId)(audit);
  switch (recorded.kind) {
    case "success":
      break;
    case "failure":
      console.error(`STEP 4: the audit was not saved: ${recorded.message}`);
      return false;
    case "unknown":
      console.error(`STEP 4: the audit save is not known: ${recorded.message}`);
      return false;
    default:
      return assertNever(recorded);
  }
  const stored = readLastAudit(store, workspaceId);
  if (!stored.found) {
    console.error("STEP 4: the audit record is absent");
    return false;
  }
  console.log(`time ${stored.item.time}`);
  console.log(`passed: ${String(stored.item.passed)}`);
  if (!stored.item.passed) {
    console.error("STEP 4: the stored audit did not pass");
    return false;
  }
  if (stored.item.time !== audit.time) {
    console.error(`STEP 4: the stored time ${stored.item.time} is not ${audit.time}`);
    return false;
  }
  return true;
}

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s2-"));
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
  const workspaces: TestWorkspace[] = [];
  let store: Store | undefined;
  let passed = false;
  try {
    const opened = await openStore({
      stateDirectory: target.home,
      kinds: ALL_RECORD_KINDS,
      clock: systemClock,
    });
    switch (opened.kind) {
      case "success":
        store = opened.value;
        break;
      case "failure":
      case "unknown":
        console.error(`store: ${outcomeMessage(opened)}`);
        process.exitCode = 1;
        return;
      default:
        return assertNever(opened);
    }

    const step1 = await runStep1(target, workspaces);
    if (step1 === undefined) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 1 OK: the correct workspace passed the audit");
    if (!(await runStep2(target, workspaces))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 2 OK: the weaker containers did not start");
    if (!(await runStep3(target, workspaces))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 3 OK: a missing container failed the audit");
    if (!(await runStep4(store, step1.workspaceId, step1.audit))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 4 OK: the audit result was saved and read");
    console.log("M2-S2 DEMO PASSED");
    passed = true;
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  } finally {
    if (store !== undefined) {
      try {
        await store.close();
      } catch (error) {
        console.error(`store close: ${errorMessage(error)}`);
        process.exitCode = 1;
      }
    }
    for (const workspace of workspaces) {
      try {
        await workspace.cleanup();
      } catch (error) {
        console.error(`cleanup: ${errorMessage(error)}`);
        process.exitCode = 1;
      }
    }
    rmSync(home, { recursive: true, force: true });
    if (!passed && process.exitCode === undefined) {
      process.exitCode = 1;
    }
  }
}

await main();
