import { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { hostKind } from "../../src/shared/records/hosts";
import { projectKind, workspaceKind } from "../../src/shared/records/projects";

const projectRoot = resolve(import.meta.dir, "../..");

type RunningChild = {
  kill(signal?: NodeJS.Signals | number): void;
  readonly exited: Promise<number>;
};

const activeChildren = new Set<RunningChild>();

function spawnControllerProcess(
  env: Record<string, string | undefined>,
  seed: boolean,
): Bun.Subprocess<"ignore", "pipe", "inherit"> {
  const args = ["bun", join(projectRoot, "scripts/dev/controller.ts")];
  if (seed) {
    args.push("--seed");
  }
  return Bun.spawn(args, {
    cwd: projectRoot,
    env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
  });
}

async function waitForReady(child: Bun.Subprocess<"ignore", "pipe", "inherit">): Promise<boolean> {
  const reader = child.stdout.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) {
        return false;
      }
      buffer += decoder.decode(result.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const rawLine of lines) {
        const line = rawLine.replace(/\r$/, "");
        if (line.startsWith("READY ")) {
          return true;
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

async function startAndWait(
  env: Record<string, string | undefined>,
  seed: boolean,
): Promise<Bun.Subprocess<"ignore", "pipe", "inherit"> | undefined> {
  const child = spawnControllerProcess(env, seed);
  activeChildren.add(child);
  const ready = await waitForReady(child);
  if (!ready) {
    child.kill("SIGTERM");
    await child.exited;
    activeChildren.delete(child);
    return undefined;
  }
  return child;
}

async function endChild(child: RunningChild, signal: NodeJS.Signals): Promise<number> {
  child.kill(signal);
  const code = await child.exited;
  activeChildren.delete(child);
  return code;
}

async function step1(): Promise<boolean> {
  const child = Bun.spawn(["bun", "run", "check"], {
    cwd: projectRoot,
    stdin: "ignore",
    stdout: "inherit",
    stderr: "inherit",
  });
  activeChildren.add(child);
  const code = await child.exited;
  activeChildren.delete(child);
  if (code !== 0) {
    console.error(`STEP 1 failed: bun run check exited with ${code}.`);
    return false;
  }
  console.log("STEP 1 OK: bun run check passed");
  return true;
}

async function step2And3(env: Record<string, string | undefined>): Promise<{
  ok: boolean;
  restarted: Bun.Subprocess<"ignore", "pipe", "inherit"> | undefined;
}> {
  const seeded = await startAndWait(env, true);
  if (seeded === undefined) {
    console.error("STEP 2 failed: the controller did not print READY.");
    return { ok: false, restarted: undefined };
  }
  console.log("STEP 2 OK: the controller started with the seed records");

  await endChild(seeded, "SIGKILL");
  const restarted = await startAndWait(env, false);
  if (restarted === undefined) {
    console.error("STEP 3 failed: the controller did not print READY after SIGKILL.");
    return { ok: false, restarted: undefined };
  }
  console.log("STEP 3 OK: the controller started again after SIGKILL");
  return { ok: true, restarted };
}

function addBadRecord(storePath: string): boolean {
  const db = new Database(storePath);
  try {
    db.run("INSERT INTO records (kind, key, value, revision) VALUES (?, ?, ?, ?)", [
      "project",
      JSON.stringify(["BAD"]),
      "{}",
      99,
    ]);
  } finally {
    db.close();
  }
  return true;
}

async function step4(
  env: Record<string, string | undefined>,
): Promise<{ ok: boolean; directories: Controller["directories"] | undefined }> {
  const firstResult = await startController({
    env,
    clock: systemClock,
    ids: systemIdSource,
  });
  if (firstResult.kind !== "success") {
    console.error(`STEP 4 failed: ${firstResult.message}`);
    return { ok: false, directories: undefined };
  }
  const firstController = firstResult.value;
  const directories = firstController.directories;
  let recordsOk = false;
  try {
    // The store also has the local host (HST-1), so the check names the seed records.
    const host = firstController.store.get(hostKind, ["aaaaaaaaaa"]);
    const project = firstController.store.get(projectKind, ["bbbbbbbbbb"]);
    const workspace = firstController.store.get(workspaceKind, ["cccccccccc"]);
    recordsOk = host.found && project.found && workspace.found;
  } finally {
    await firstController.stop();
  }
  if (!recordsOk) {
    console.error("STEP 4 failed: the three seed records were not found.");
    return { ok: false, directories };
  }

  addBadRecord(join(directories.state, "store.db"));

  const secondResult = await startController({
    env,
    clock: systemClock,
    ids: systemIdSource,
  });
  if (secondResult.kind !== "success") {
    console.error(`STEP 4 failed: ${secondResult.message}`);
    return { ok: false, directories };
  }
  const secondController = secondResult.value;
  let badRecordOk = false;
  try {
    const badRecords = secondController.store.badRecords();
    for (const record of badRecords) {
      console.log(`${record.kind} ${record.key}: ${record.cause}`);
    }
    badRecordOk = badRecords.some(
      (record) =>
        record.kind === "project" && record.key === JSON.stringify(["BAD"]) && record.cause !== "",
    );
  } finally {
    await secondController.stop();
  }
  if (!badRecordOk) {
    console.error("STEP 4 failed: the bad project record was not shown.");
    return { ok: false, directories };
  }
  console.log("STEP 4 OK: read the three records and showed the bad record");
  return { ok: true, directories };
}

function step5(directories: Controller["directories"]): boolean {
  const logPath = join(directories.state, "controller.log");
  const logText = readFileSync(logPath, "utf8");
  const lines = logText.endsWith("\n") ? logText.slice(0, -1).split("\n") : logText.split("\n");
  const lastFive = lines.slice(-5);
  for (const line of lastFive) {
    console.log(line);
  }

  const paths = [
    directories.config,
    directories.state,
    directories.data,
    directories.controlSockets,
  ];
  let modesOk = true;
  for (const path of paths) {
    const mode = statSync(path).mode & 0o777;
    const modeText = mode.toString(8).padStart(4, "0");
    console.log(`${path} ${modeText}`);
    if (mode !== 0o700) {
      modesOk = false;
    }
  }
  if (!modesOk) {
    console.error("STEP 5 failed: a Manamurl directory does not have mode 0700.");
    return false;
  }
  console.log("STEP 5 OK: printed the controller log and the directory modes");
  return true;
}

async function main(): Promise<number> {
  const tempRoot = mkdtempSync(join(tmpdir(), "manamurl-m0-demo-"));
  const homeDirectory = join(tempRoot, "home");
  const runtimeDirectory = join(tempRoot, "runtime");
  const env: Record<string, string | undefined> = {
    ...process.env,
    MANAMURL_HOME: homeDirectory,
    XDG_RUNTIME_DIR: runtimeDirectory,
  };

  try {
    if (!(await step1())) {
      return 1;
    }

    const firstTwo = await step2And3(env);
    if (!firstTwo.ok || firstTwo.restarted === undefined) {
      return 1;
    }
    const stopCode = await endChild(firstTwo.restarted, "SIGTERM");
    if (stopCode !== 0) {
      console.error(`STEP 4 failed: the controller stopped with code ${stopCode}.`);
      return 1;
    }

    const result4 = await step4(env);
    if (!result4.ok || result4.directories === undefined) {
      return 1;
    }

    if (!step5(result4.directories)) {
      return 1;
    }

    console.log("M0 DEMO PASSED");
    return 0;
  } finally {
    for (const child of [...activeChildren]) {
      child.kill("SIGTERM");
      await child.exited;
      activeChildren.delete(child);
    }
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

process.exitCode = await main();
