import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";

test("PRJ-23: a bad value at the start is a problem with its setting", async () => {
  const home = await mkdtemp(join(tmpdir(), "manamurl-settings-e2e-"));
  let controller: Controller | undefined;
  try {
    await mkdir(join(home, "config"), { recursive: true });
    await writeFile(join(home, "config", "config.json"), '{"allow": 443}');
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: systemClock,
      ids: systemIdSource,
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    controller = started.value;
    const problem = controller.problems.present().find((entry) => entry.key === "global-settings");
    expect(problem).toBeDefined();
    expect(problem?.error.cause).toContain("allow: The value must be a list of names.");
  } finally {
    if (controller !== undefined) {
      await controller.stop();
    }
    await rm(home, { recursive: true, force: true });
  }
});

test("PRJ-26: an unknown name is a problem and ends after the correction", async () => {
  const home = await mkdtemp(join(tmpdir(), "manamurl-settings-e2e-"));
  let controller: Controller | undefined;
  try {
    const path = join(home, "config", "config.json");
    await mkdir(join(home, "config"), { recursive: true });
    await writeFile(path, '{"alow": []}');
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: systemClock,
      ids: systemIdSource,
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    const running = started.value;
    controller = running;
    const problem = running.problems.present().find((entry) => entry.key === "global-settings");
    expect(problem).toBeDefined();
    expect(problem?.error.cause).toBe("alow: unknown name");

    const ended = new Promise<void>((resolve, reject) => {
      let stopListening = () => {};
      const cancel = systemClock.after(5000, () => {
        stopListening();
        reject(new Error("The global-settings problem did not end within 5000 ms."));
      });
      stopListening = running.problems.onChange((event) => {
        if (event.kind === "ended" && event.problem.key === "global-settings") {
          cancel();
          stopListening();
          resolve();
        }
      });
    });
    await writeFile(path, "{}");
    await ended;
    expect(running.problems.present().some((entry) => entry.key === "global-settings")).toBe(false);
  } finally {
    if (controller !== undefined) {
      await controller.stop();
    }
    await rm(home, { recursive: true, force: true });
  }
});
