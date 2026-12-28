import { Database } from "bun:sqlite";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createHostRecord,
  createProjectRecord,
  createWorkspaceRecord,
} from "../../src/controller/data-model/create";
import { readHarnessFile } from "../../src/controller/data-model/harness-file";
import { findMissingReferences } from "../../src/controller/data-model/missing-references";
import { removeWorkspaceRecords } from "../../src/controller/data-model/remove";
import { openStore, type Store } from "../../src/controller/store/store";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { ALL_RECORD_KINDS } from "../../src/shared/records/all-kinds";
import { removalKind } from "../../src/shared/records/runs";

type StepResult =
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly message: string };

type DemoContext = {
  readonly stateDirectory: string;
  store: Store | undefined;
  hostId: string;
  projectId: string;
  firstWorkspaceId: string;
  secondWorkspaceId: string;
};

function pass(text: string): StepResult {
  return { ok: true, text };
}

function fail(message: string): StepResult {
  return { ok: false, message };
}

async function step1(context: DemoContext): Promise<StepResult> {
  mkdirSync(context.stateDirectory, { recursive: true });
  const opened = await openStore({
    stateDirectory: context.stateDirectory,
    kinds: ALL_RECORD_KINDS,
    clock: systemClock,
  });
  switch (opened.kind) {
    case "failure":
      return fail(`openStore failed: ${opened.reason}: ${opened.message}`);
    case "unknown":
      return fail(`openStore is unknown: ${opened.cause}: ${opened.message}`);
    case "success":
      break;
    default:
      return assertNever(opened);
  }
  const store = opened.value;
  context.store = store;

  const host = await createHostRecord(store, systemIdSource, {
    name: "Build",
    logins: false,
    maxWorkspaces: 2,
  });
  switch (host.kind) {
    case "failure":
      return fail(`createHostRecord failed: ${host.reason}: ${host.message}`);
    case "unknown":
      return fail(`createHostRecord is unknown: ${host.cause}: ${host.message}`);
    case "success":
      break;
    default:
      return assertNever(host);
  }
  if (host.value.name !== "Build") {
    return fail(`the host name is ${host.value.name}`);
  }

  const project = await createProjectRecord(store, systemIdSource, {
    name: "demo-project",
    source: "https://example.invalid/demo.git",
    settings: {},
    approvedAddresses: [],
  });
  switch (project.kind) {
    case "failure":
      return fail(`createProjectRecord failed: ${project.reason}: ${project.message}`);
    case "unknown":
      return fail(`createProjectRecord is unknown: ${project.cause}: ${project.message}`);
    case "success":
      break;
    default:
      return assertNever(project);
  }
  if (project.value.name !== "demo-project") {
    return fail(`the project name is ${project.value.name}`);
  }

  const first = await createWorkspaceRecord(store, systemIdSource, {
    name: "workspace-one",
    projectId: project.value.id,
    hostId: host.value.id,
    state: "stopped",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "0000000000000000000000000000000000000000",
    startSettings: {},
    archived: false,
    pinned: false,
  });
  switch (first.kind) {
    case "failure":
      return fail(`createWorkspaceRecord failed: ${first.reason}: ${first.message}`);
    case "unknown":
      return fail(`createWorkspaceRecord is unknown: ${first.cause}: ${first.message}`);
    case "success":
      break;
    default:
      return assertNever(first);
  }

  const second = await createWorkspaceRecord(store, systemIdSource, {
    name: "workspace-two",
    projectId: project.value.id,
    hostId: host.value.id,
    state: "stopped",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "0000000000000000000000000000000000000000",
    startSettings: {},
    archived: false,
    pinned: false,
  });
  switch (second.kind) {
    case "failure":
      return fail(`createWorkspaceRecord failed: ${second.reason}: ${second.message}`);
    case "unknown":
      return fail(`createWorkspaceRecord is unknown: ${second.cause}: ${second.message}`);
    case "success":
      break;
    default:
      return assertNever(second);
  }

  if (first.value.id === second.value.id) {
    return fail(`the two workspaces have the same identifier ${first.value.id}`);
  }

  context.hostId = host.value.id;
  context.projectId = project.value.id;
  context.firstWorkspaceId = first.value.id;
  context.secondWorkspaceId = second.value.id;
  return pass(
    `host=${host.value.id} project=${project.value.id} workspaces=${first.value.id},${second.value.id}`,
  );
}

async function step2(context: DemoContext): Promise<StepResult> {
  const store = context.store;
  if (store === undefined) {
    return fail("the store is not open");
  }
  const result = await createHostRecord(store, systemIdSource, {
    name: "build",
    logins: false,
    maxWorkspaces: 1,
  });
  switch (result.kind) {
    case "failure":
      if (result.reason !== "name_in_use") {
        return fail(`expected name_in_use, got ${result.reason}: ${result.message}`);
      }
      return pass(result.message);
    case "unknown":
      return fail(`createHostRecord is unknown: ${result.cause}: ${result.message}`);
    case "success":
      return fail(`expected name_in_use, got a host with identifier ${result.value.id}`);
    default:
      return assertNever(result);
  }
}

async function step3(context: DemoContext): Promise<StepResult> {
  const store = context.store;
  if (store === undefined) {
    return fail("the store is not open");
  }
  const removal = {
    id: context.firstWorkspaceId,
    name: "workspace-one",
    projectId: context.projectId,
    hostId: context.hostId,
    state: "stopped",
    by: { kind: "person" as const, name: "demo" },
    at: systemClock.now(),
    omitted: [],
    lossConfirmed: false,
    hostLost: false,
  };
  const removed = await removeWorkspaceRecords(store, removal);
  switch (removed.kind) {
    case "failure":
      return fail(`removeWorkspaceRecords failed: ${removed.reason}: ${removed.message}`);
    case "unknown":
      return fail(`removeWorkspaceRecords is unknown: ${removed.cause}: ${removed.message}`);
    case "success":
      break;
    default:
      return assertNever(removed);
  }
  const stored = store.get(removalKind, [context.firstWorkspaceId]);
  if (!stored.found) {
    return fail(`there is no removal record for ${context.firstWorkspaceId}`);
  }
  if (
    stored.item.id !== context.firstWorkspaceId ||
    stored.item.projectId !== context.projectId ||
    stored.item.hostId !== context.hostId
  ) {
    return fail(
      `the removal record does not match the removed workspace: ${JSON.stringify(stored.item)}`,
    );
  }
  return pass(JSON.stringify(stored.item));
}

async function step4(context: DemoContext): Promise<StepResult> {
  if (context.store !== undefined) {
    await context.store.close();
    context.store = undefined;
  }
  const database = new Database(join(context.stateDirectory, "store.db"));
  let changes = 0;
  try {
    changes = database
      .query("DELETE FROM records WHERE kind = ? AND key = ?")
      .run("project", JSON.stringify([context.projectId])).changes;
  } finally {
    database.close();
  }
  if (changes !== 1) {
    return fail(`expected to delete one project row, deleted ${changes}`);
  }

  const opened = await openStore({
    stateDirectory: context.stateDirectory,
    kinds: ALL_RECORD_KINDS,
    clock: systemClock,
  });
  switch (opened.kind) {
    case "failure":
      return fail(`openStore failed: ${opened.reason}: ${opened.message}`);
    case "unknown":
      return fail(`openStore is unknown: ${opened.cause}: ${opened.message}`);
    case "success":
      break;
    default:
      return assertNever(opened);
  }
  const store = opened.value;
  context.store = store;
  try {
    const missing = findMissingReferences(store, ALL_RECORD_KINDS);
    const expected = `refers to absent project ${context.projectId}`;
    const causes = missing.map((record) => record.cause);
    if (causes.length !== 1 || causes[0] !== expected) {
      return fail(`expected one cause "${expected}", got ${JSON.stringify(causes)}`);
    }
    return pass(causes.join("; "));
  } finally {
    await store.close();
    context.store = undefined;
  }
}

async function step5(context: DemoContext): Promise<StepResult> {
  const path = join(context.stateDirectory, "harnesses.json");
  const content = [
    { id: "good-harness", name: "Good harness" },
    { id: "bad-harness", args: "x" },
  ];
  writeFileSync(path, JSON.stringify(content), { mode: 0o600 });

  const read = await readHarnessFile(path);
  switch (read.kind) {
    case "failure":
      return fail(`readHarnessFile failed: ${read.reason}: ${read.message}`);
    case "unknown":
      return fail(`readHarnessFile is unknown: ${read.cause}: ${read.message}`);
    case "success":
      break;
    default:
      return assertNever(read);
  }
  const { definitions, refused } = read.value;
  if (definitions.length !== 1 || definitions[0]?.id !== "good-harness") {
    return fail(`expected one definition good-harness, got ${JSON.stringify(definitions)}`);
  }
  if (refused.length !== 1 || refused[0]?.item !== "bad-harness" || refused[0].element !== "args") {
    return fail(`expected one refused item bad-harness at args, got ${JSON.stringify(refused)}`);
  }
  return pass(`definitions=${JSON.stringify(definitions)} refused=${JSON.stringify(refused)}`);
}

async function main(): Promise<number> {
  const temporaryRoot = mkdtempSync(join(tmpdir(), "manamurl-demo-m0-s3-"));
  const context: DemoContext = {
    stateDirectory: join(temporaryRoot, "state"),
    store: undefined,
    hostId: "",
    projectId: "",
    firstWorkspaceId: "",
    secondWorkspaceId: "",
  };
  try {
    const steps: ((context: DemoContext) => Promise<StepResult>)[] = [
      step1,
      step2,
      step3,
      step4,
      step5,
    ];
    for (const [index, step] of steps.entries()) {
      const number = index + 1;
      const result = await step(context);
      if (!result.ok) {
        console.error(`STEP ${number} FAILED: ${result.message}`);
        return 1;
      }
      console.log(`STEP ${number} OK: ${result.text}`);
    }
    console.log("M0-S3 DEMO PASSED");
    return 0;
  } finally {
    if (context.store !== undefined) {
      await context.store.close();
    }
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
}

process.exit(await main());
