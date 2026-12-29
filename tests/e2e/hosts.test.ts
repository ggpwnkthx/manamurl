import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readEngine } from "../../src/controller/engine-results/engine";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import { examineHost, type HostAccess } from "../../src/controller/hosts/examination";
import { HOST_MARK_VOLUME } from "../../src/controller/hosts/host-mark";
import { openHostRecords } from "../../src/controller/hosts/host-records";
import { readLoad } from "../../src/controller/hosts/load";
import { enginePrograms } from "../../src/controller/hosts/select-engine";
import { type DeviceMode, readSystemFacts } from "../../src/controller/hosts/system-facts";
import { openStore, type Store } from "../../src/controller/store/store";
import { systemIdSource } from "../../src/shared/id-source";
import { ALL_RECORD_KINDS } from "../../src/shared/records/all-kinds";
import { forEachTarget } from "../../src/testing/e2e-target";

const decoder = new TextDecoder();

function expectedDeviceMode(file: string): DeviceMode | undefined {
  try {
    accessSync(dirname(file), constants.R_OK);
  } catch {
    return undefined;
  }
  let mode: number;
  try {
    mode = statSync(file).mode & 0o777;
  } catch {
    return "absent";
  }
  return (mode & 0o666) === 0o666 ? "open" : "closed";
}

forEachTarget("host imports", (target) => {
  test("HST-16: the real engine gives its facts", async () => {
    const factsResult = await readEngineFacts(target.engine);
    expect(factsResult.kind).toBe("success");
    if (factsResult.kind !== "success") {
      throw new Error(`the engine facts were ${factsResult.kind}`);
    }
    const facts = factsResult.value;

    const versionResult = await readEngine(target.engine, {
      args: ["version", "--format", "{{.Client.Version}}"],
    });
    expect(versionResult.kind).toBe("success");
    if (versionResult.kind !== "success" || !versionResult.value.found) {
      throw new Error("the engine did not give its version");
    }
    const expectedVersion = decoder.decode(versionResult.value.item.stdout).trim();

    expect(facts.version).toEqual({ known: true, value: expectedVersion, at: expect.any(Number) });
    expect(facts.rootless).toEqual({ known: true, value: true, at: expect.any(Number) });
    expect(facts.seccomp).toEqual({ known: true, value: true, at: expect.any(Number) });
    expect(facts.volumeLocation.known).toBe(true);
    if (facts.volumeLocation.known) {
      expect(existsSync(facts.volumeLocation.value)).toBe(true);
      expect(statSync(facts.volumeLocation.value).isDirectory()).toBe(true);
    }
  });

  test("HST-16: the script reads each fact of this machine", async () => {
    const result = await readSystemFacts(target.engine.route, target.engine.clock);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(`the system facts were ${result.kind}`);
    }
    const facts = result.value;

    const expectedProcessors = Number(execFileSync("nproc", { encoding: "utf8" }).trim());
    expect(facts.processors).toEqual({
      known: true,
      value: expectedProcessors,
      at: expect.any(Number),
    });

    const meminfo = readFileSync("/proc/meminfo", "utf8");
    const match = /^MemTotal:\s+(\d+)/m.exec(meminfo);
    expect(match).not.toBeNull();
    if (match === null) {
      throw new Error("MemTotal is absent from /proc/meminfo");
    }
    const expectedMemory = Number(match[1]) * 1024;
    expect(facts.memoryBytes).toEqual({
      known: true,
      value: expectedMemory,
      at: expect.any(Number),
    });

    expect(facts.kernelSeccomp).toEqual({ known: true, value: true, at: expect.any(Number) });

    for (const [path, fact] of [
      ["/dev/net/tun", facts.tunDevice],
      ["/dev/fuse", facts.fuseDevice],
    ] as const) {
      const expected = expectedDeviceMode(path);
      if (expected === undefined) {
        expect(fact.known).toBe(false);
      } else {
        expect(fact).toEqual({ known: true, value: expected, at: expect.any(Number) });
      }
    }
  });
});

function listBelow(root: string): string[] {
  const entries: string[] = [];
  const walk = (directory: string, prefix: string): void => {
    for (const child of readdirSync(directory, { withFileTypes: true })) {
      const relative = prefix === "" ? child.name : `${prefix}/${child.name}`;
      entries.push(child.isDirectory() ? `${relative}/` : relative);
      if (child.isDirectory()) {
        walk(join(directory, child.name), relative);
      }
    }
  };
  walk(root, "");
  return entries.sort();
}

async function engineIds(
  engine: import("../../src/controller/engine-results/engine").EngineAccess,
  args: readonly string[],
): Promise<string[]> {
  const result = await readEngine(engine, { args });
  expect(result.kind).toBe("success");
  if (result.kind !== "success" || !result.value.found) {
    throw new Error(`the engine list command failed: ${args.join(" ")}`);
  }
  return decoder
    .decode(result.value.item.stdout)
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .sort();
}

forEachTarget("host examination", (target) => {
  test("HST-18: two examinations change nothing but the mark", async () => {
    const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-hosts-e2e-"));
    let store: Store | undefined;
    try {
      const opened = await openStore({
        stateDirectory,
        kinds: ALL_RECORD_KINDS,
        clock: target.engine.clock,
      });
      expect(opened.kind).toBe("success");
      if (opened.kind !== "success") {
        throw new Error(`store did not open: ${opened.kind}`);
      }
      store = opened.value;
      const records = openHostRecords(store, systemIdSource);
      const added = await records.add({
        name: "e2e host",
        logins: true,
        maxWorkspaces: 20,
        engine: target.engine.kind,
      });
      expect(added.kind).toBe("success");
      if (added.kind !== "success") {
        throw new Error(`host was not added: ${added.kind}`);
      }
      const access: HostAccess = {
        route: target.engine.route,
        programs: enginePrograms(target.engine.route, target.engine.clock),
        clock: target.engine.clock,
        ids: systemIdSource,
      };

      const before = {
        containers: await engineIds(target.engine, [
          "container",
          "ls",
          "-a",
          "--format",
          "{{.ID}}",
        ]),
        volumes: await engineIds(target.engine, ["volume", "ls", "--format", "{{.Name}}"]),
        networks: await engineIds(target.engine, ["network", "ls", "--format", "{{.ID}}"]),
        images: await engineIds(target.engine, ["image", "ls", "--format", "{{.ID}}"]),
        home: listBelow(target.home),
      };

      const first = await examineHost(access, records, added.value.id);
      expect(first.kind).toBe("success");
      if (first.kind !== "success") {
        const detail = first.kind === "failure" ? first.reason : first.cause;
        throw new Error(`first examination failed: ${first.kind} ${detail}`);
      }
      expect(first.value.mark.known).toBe(true);
      const second = await examineHost(access, records, added.value.id);
      expect(second.kind).toBe("success");
      if (second.kind !== "success") {
        const detail = second.kind === "failure" ? second.reason : second.cause;
        throw new Error(`second examination failed: ${second.kind} ${detail}`);
      }
      expect(second.value.mark.known).toBe(true);
      if (first.value.mark.known && second.value.mark.known) {
        expect(second.value.mark.value).toBe(first.value.mark.value);
      }

      const after = {
        containers: await engineIds(target.engine, [
          "container",
          "ls",
          "-a",
          "--format",
          "{{.ID}}",
        ]),
        volumes: await engineIds(target.engine, ["volume", "ls", "--format", "{{.Name}}"]),
        networks: await engineIds(target.engine, ["network", "ls", "--format", "{{.ID}}"]),
        images: await engineIds(target.engine, ["image", "ls", "--format", "{{.ID}}"]),
        home: listBelow(target.home),
      };

      expect(after.containers).toEqual(before.containers);
      expect(after.volumes.filter((name) => name !== HOST_MARK_VOLUME)).toEqual(
        before.volumes.filter((name) => name !== HOST_MARK_VOLUME),
      );
      expect(after.volumes).toContain(HOST_MARK_VOLUME);
      expect(after.networks).toEqual(before.networks);
      expect(after.images).toEqual(before.images);
      expect(after.home).toEqual(before.home);
    } finally {
      if (store !== undefined) {
        await store.close();
      }
      await rm(stateDirectory, { recursive: true, force: true });
    }
  });
});

forEachTarget("host load", (target) => {
  test("HST-41: the real host gives its load", async () => {
    const factsResult = await readEngineFacts(target.engine);
    expect(factsResult.kind).toBe("success");
    if (factsResult.kind !== "success") {
      throw new Error(`the engine facts were ${factsResult.kind}`);
    }
    const location = factsResult.value.volumeLocation;
    expect(location.known).toBe(true);
    if (!location.known) {
      throw new Error("the engine did not give its volume location");
    }
    const load = await readLoad(target.engine.route, target.engine.clock, location, {
      inProgress: 0,
      failedInLastHour: 0,
    });

    expect(load.freeMemoryBytes.known).toBe(true);
    if (load.freeMemoryBytes.known) {
      const meminfo = readFileSync("/proc/meminfo", "utf8");
      const match = /^MemTotal:\s+(\d+)/m.exec(meminfo);
      expect(match).not.toBeNull();
      if (match === null) {
        throw new Error("MemTotal is absent from /proc/meminfo");
      }
      const totalBytes = Number(match[1]) * 1024;
      expect(load.freeMemoryBytes.value).toBeGreaterThan(0);
      expect(load.freeMemoryBytes.value).toBeLessThanOrEqual(totalBytes);
    }

    expect(load.freeVolumeBytes.known).toBe(true);
    if (load.freeVolumeBytes.known) {
      const output = execFileSync("df", ["-P", "-k", location.value], { encoding: "utf8" });
      const lines = output.trim().split(/\r?\n/);
      const line = lines[lines.length - 1];
      if (line === undefined) {
        throw new Error("df gave no output");
      }
      const fields = line.trim().split(/\s+/);
      const availableText = fields[3];
      if (availableText === undefined) {
        throw new Error("df gave no available column");
      }
      const expectedBytes = Number(availableText) * 1024;
      expect(Math.abs(load.freeVolumeBytes.value - expectedBytes)).toBeLessThan(1_000_000_000);
    }
  });
});
