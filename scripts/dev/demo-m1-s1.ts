import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listContainers } from "../../src/controller/engine-results/container-list";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { type EngineAccess, readEngine } from "../../src/controller/engine-results/engine";
import { ensureObject } from "../../src/controller/engine-results/make-object";
import { type EngineObject, inspectObject } from "../../src/controller/engine-results/objects";
import { assertNever } from "../../src/shared/bug";
import { type Clock, systemClock } from "../../src/shared/clock";

function fail(step: number, message: string): never {
  console.error(`STEP ${step} FAILED: ${message}`);
  process.exit(1);
}

function printStep(step: number, text: string): void {
  console.log(`STEP ${step} OK: ${text}`);
}

async function step1(engine: EngineAccess): Promise<void> {
  const result = await readEngine(engine, { args: ["version"] });
  switch (result.kind) {
    case "success": {
      if (!result.value.found) {
        fail(1, "the engine did not show its version");
      }
      const text = new TextDecoder().decode(result.value.item.stdout);
      const firstLine = text.split(/\r?\n/)[0] ?? "";
      printStep(1, firstLine);
      return;
    }
    case "failure":
      fail(1, result.message);
      break;
    case "unknown":
      fail(1, `not known: ${result.message}`);
      break;
    default:
      assertNever(result);
  }
}

async function step2(engine: EngineAccess): Promise<void> {
  const result = await listContainers(engine);
  switch (result.kind) {
    case "success":
      printStep(2, String(result.value.length));
      return;
    case "failure":
      fail(2, result.message);
      break;
    case "unknown":
      fail(2, `not known: ${result.message}`);
      break;
    default:
      assertNever(result);
  }
}

async function step3(engine: EngineAccess): Promise<void> {
  const result = await inspectObject(engine, { kind: "container", name: "manamurl-absent" });
  switch (result.kind) {
    case "success":
      if (result.value.found) {
        fail(3, "the container manamurl-absent exists");
      }
      printStep(3, "absent");
      return;
    case "failure":
      fail(3, result.message);
      break;
    case "unknown":
      fail(3, `not known: ${result.message}`);
      break;
    default:
      assertNever(result);
  }
}

async function step4(engine: EngineAccess): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-demo-m1-s1-"));
  const script = join(directory, "wait");
  try {
    await writeFile(script, "#!/bin/sh\nexec sleep 100000\n");
    await chmod(script, 0o700);
    const quickClock: Clock = {
      now: () => systemClock.now(),
      after(ms, run) {
        return systemClock.after(ms / 100, run);
      },
    };
    const waiting: EngineAccess = { ...engine, program: script, clock: quickClock };
    const result = await listContainers(waiting);
    switch (result.kind) {
      case "success":
        fail(4, "the waiting program did not reach its time limit");
        break;
      case "failure":
        fail(4, result.message);
        break;
      case "unknown":
        if (result.cause !== "timeout") {
          fail(4, `not known: ${result.message}`);
        }
        printStep(4, `not known: ${result.message}`);
        break;
      default:
        assertNever(result);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function step5(engine: EngineAccess): Promise<void> {
  const volume: EngineObject = { kind: "volume", name: "manamurl-demo-m1-s1" };
  const hasDemoLabels = (labels: Readonly<Record<string, string>>): boolean =>
    labels["manamurl.managed"] === "1" && labels["manamurl.demo"] === "m1-s1";
  const made = await ensureObject(engine, {
    object: volume,
    args: [
      "volume",
      "create",
      "--label",
      "manamurl.managed=1",
      "--label",
      "manamurl.demo=m1-s1",
      volume.name,
    ],
    isOurs: (data) => hasDemoLabels(data.labels),
  });
  switch (made.kind) {
    case "success":
      if (!made.value.made) {
        fail(5, `the volume ${volume.name} already exists and was not made by this demo`);
      }
      break;
    case "failure":
      fail(5, made.message);
      break;
    case "unknown":
      fail(5, `not known: ${made.message}`);
      break;
    default:
      assertNever(made);
  }

  const read = await inspectObject(engine, volume);
  switch (read.kind) {
    case "success":
      if (!read.value.found) {
        fail(5, `the volume ${volume.name} is absent after it was made`);
      }
      if (!hasDemoLabels(read.value.item.labels)) {
        fail(5, `the volume ${volume.name} does not have the labels of this demo`);
      }
      break;
    case "failure":
      fail(5, read.message);
      break;
    case "unknown":
      fail(5, `not known: ${read.message}`);
      break;
    default:
      assertNever(read);
  }

  const removed = await removeObject(engine, volume);
  switch (removed.kind) {
    case "success":
      printStep(5, `volume ${volume.name} made, read and removed`);
      return;
    case "failure":
      fail(5, removed.message);
      break;
    case "unknown":
      fail(5, `not known: ${removed.message}`);
      break;
    default:
      assertNever(removed);
  }
}

async function main(): Promise<void> {
  const engine: EngineAccess = {
    kind: "podman",
    program: "podman",
    route: { kind: "local" },
    clock: systemClock,
  };
  await step1(engine);
  await step2(engine);
  await step3(engine);
  await step4(engine);
  await step5(engine);
  console.log("M1-S1 DEMO PASSED");
}

await main();
