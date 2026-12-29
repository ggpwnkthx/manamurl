import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import type { HostState } from "../../src/controller/hosts/host-state";
import { type EnginePrograms, enginePrograms } from "../../src/controller/hosts/select-engine";
import { mayStartOn } from "../../src/controller/hosts/start-permission";
import { examineEngines, firstStartText } from "../../src/controller/installation/machine-programs";
import { type Clock, systemClock } from "../../src/shared/clock";
import { hostLines } from "../../src/shared/host-view";
import { systemIdSource } from "../../src/shared/id-source";
import { type HostRecord, hostKind } from "../../src/shared/records/hosts";

const LOCAL_HOST_ID = "local";

function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

function failStep(step: number, message: string): number {
  process.stderr.write(`STEP ${step} FAILED: ${message}\n`);
  return 1;
}

function delay(clock: Clock, ms: number): Promise<void> {
  return new Promise((resolve) => {
    clock.after(ms, resolve);
  });
}

async function waitForState(
  controller: Controller,
  wanted: HostState,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = controller.clock.now() + timeoutMs;
  while (true) {
    if (controller.hosts.status(LOCAL_HOST_ID).state === wanted) {
      return true;
    }
    if (controller.clock.now() >= deadline) {
      return false;
    }
    await delay(controller.clock, 50);
  }
}

async function main(): Promise<number> {
  const temporaryHome = mkdtempSync(join(tmpdir(), "manamurl-demo-m1-s2-"));
  const env: Record<string, string | undefined> = {
    ...process.env,
    MANAMURL_HOME: temporaryHome,
    XDG_RUNTIME_DIR: join(temporaryHome, "run"),
  };
  const basePrograms = enginePrograms({ kind: "local" }, systemClock);
  let controller: Controller | undefined;
  let recordAfterFirstStop: HostRecord | undefined;

  try {
    const reports = await examineEngines(basePrograms);
    const lines = firstStartText(reports);
    for (const line of lines) {
      writeLine(line);
    }
    if (lines.length === 0) {
      return failStep(1, "firstStartText printed no lines");
    }
    writeLine(`STEP 1 OK: ${lines.length} line(s) of first-start text`);

    const firstStart = await startController({
      env,
      clock: systemClock,
      ids: systemIdSource,
      programs: basePrograms,
    });
    if (firstStart.kind !== "success") {
      return failStep(2, firstStart.message);
    }
    controller = firstStart.value;

    const online = await waitForState(controller, "online", 60_000);
    if (!online) {
      return failStep(2, `the local host stayed ${controller.hosts.status(LOCAL_HOST_ID).state}`);
    }
    const onlineView = controller.hosts.view(LOCAL_HOST_ID);
    if (onlineView.kind !== "success") {
      return failStep(2, onlineView.message);
    }
    for (const line of hostLines(onlineView.value, controller.clock.now())) {
      writeLine(line);
    }
    writeLine("STEP 2 OK: the local host is online");

    const record = controller.store.get(hostKind, [LOCAL_HOST_ID]);
    if (!record.found) {
      return failStep(3, "the local host record is absent");
    }
    const status = controller.hosts.status(LOCAL_HOST_ID);
    const permission = mayStartOn(record.item, status);
    writeLine(JSON.stringify(permission));
    writeLine(`STEP 3 OK: mayStartOn returned ${permission.kind}`);

    await controller.stop();
    const storedAfterStop = controller.store.get(hostKind, [LOCAL_HOST_ID]);
    if (storedAfterStop.found) {
      recordAfterFirstStop = storedAfterStop.item;
    }
    controller = undefined;

    const absentPrograms: EnginePrograms = {
      podman: { ...basePrograms.podman, program: "/absent/podman" },
      docker: { ...basePrograms.docker, program: "/absent/podman" },
    };
    const secondStart = await startController({
      env,
      clock: systemClock,
      ids: systemIdSource,
      programs: absentPrograms,
    });
    if (secondStart.kind !== "success") {
      return failStep(4, secondStart.message);
    }
    controller = secondStart.value;

    const offline = await waitForState(controller, "offline", 60_000);
    if (!offline) {
      return failStep(4, `the local host stayed ${controller.hosts.status(LOCAL_HOST_ID).state}`);
    }
    const offlineView = controller.hosts.view(LOCAL_HOST_ID);
    if (offlineView.kind !== "success") {
      return failStep(4, offlineView.message);
    }
    const offlineLines = hostLines(offlineView.value, controller.clock.now());
    for (const line of offlineLines) {
      writeLine(line);
    }
    const containersLine = "containers: not known: no engine program answers on this host";
    if (!offlineLines.includes(containersLine)) {
      return failStep(4, `the containers line does not match: ${JSON.stringify(offlineLines)}`);
    }
    writeLine("STEP 4 OK: the local host is offline without an engine program");

    if (recordAfterFirstStop === undefined) {
      return failStep(5, "the local host record was absent after the first stop");
    }
    const nowRecord = controller.store.get(hostKind, [LOCAL_HOST_ID]);
    if (!nowRecord.found) {
      return failStep(5, "the local host record is absent now");
    }
    writeLine(JSON.stringify(recordAfterFirstStop));
    writeLine(JSON.stringify(nowRecord.item));
    const fields: readonly ("engine" | "mark" | "lastGoodCheck")[] = [
      "engine",
      "mark",
      "lastGoodCheck",
    ];
    for (const field of fields) {
      if (recordAfterFirstStop[field] !== nowRecord.item[field]) {
        return failStep(
          5,
          `${field} changed from ${String(recordAfterFirstStop[field])} to ${String(nowRecord.item[field])}`,
        );
      }
    }
    writeLine("STEP 5 OK: engine, mark and lastGoodCheck are equal");
  } finally {
    try {
      if (controller !== undefined) {
        await controller.stop();
      }
    } finally {
      rmSync(temporaryHome, { recursive: true, force: true });
    }
  }

  writeLine("M1-S2 DEMO PASSED");
  return 0;
}

process.exitCode = await main();
