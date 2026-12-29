import { expect, test } from "bun:test";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { TestClock } from "../../testing/test-clock";
import { mayDeleteRecord, removeObject, removeObjects, stopContainer } from "./end-object";
import type { EngineAccess } from "./engine";

function containerInspect(name: string, running: boolean): string {
  return JSON.stringify([
    {
      Name: `/${name}`,
      Id: `id-${name}`,
      State: { Running: running },
      Config: { Labels: {} },
    },
  ]);
}

function engineFor(
  fake: FakeEngine,
  clock: TestClock,
  hangOn: readonly string[],
  observed?: string[][],
) {
  return {
    kind: "podman",
    program: fake.program,
    route: { kind: "local" },
    clock,
    observe: (argv: readonly string[], timeLimitMs: number | null) => {
      observed?.push([...argv]);
      if (timeLimitMs === null) {
        return;
      }
      const joined = argv.join(" ");
      if (hangOn.some((part) => joined.includes(part))) {
        queueMicrotask(() => {
          clock.advance(timeLimitMs + 5000);
        });
      }
    },
  } satisfies EngineAccess;
}

test("ENG-17: a stop without an answer is followed by a read", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules([
      { match: ["stop", "--time", "10", "app"], answer: { hang: true } },
      {
        match: ["container", "inspect", "app"],
        answer: { exitCode: 125, stderr: ENGINE_TEXTS.podman.container },
      },
    ]);
    const clock = new TestClock(0);
    const observed: string[][] = [];
    const engine = engineFor(fake, clock, ["stop --time 10 app"], observed);

    const result = await stopContainer(engine, "app", 10);
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value).toEqual({ stopped: true, by: "read" });
    }
    expect(observed.map((argv) => argv.slice(1))).toEqual([
      ["stop", "--time", "10", "app"],
      ["container", "inspect", "app"],
    ]);
    const calls = fake.calls().map((call) => call.argv);
    expect(calls[0]).toEqual(["container", "inspect", "app"]);
  } finally {
    fake.remove();
  }
});

test("ENG-16 ENG-18: a container that runs after a refused stop did not stop", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules([
      {
        match: ["stop", "--time", "10", "web"],
        answer: { exitCode: 125, stderr: "xyz" },
      },
      {
        match: ["container", "inspect", "web"],
        answer: { stdout: containerInspect("web", true) },
      },
    ]);
    const clock = new TestClock(0);
    const engine = engineFor(fake, clock, []);

    const result = await stopContainer(engine, "web", 10);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("still_runs");
      expect(result.externalText).toBe("xyz");
    }
    expect(fake.calls().map((call) => call.argv)).toEqual([
      ["stop", "--time", "10", "web"],
      ["container", "inspect", "web"],
    ]);
  } finally {
    fake.remove();
  }
});

test("ENG-16: only an answer of the engine shows the stop", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules([
      { match: ["stop", "--time", "10", "ctr"], answer: { hang: true } },
      { match: ["container", "inspect", "ctr"], answer: { hang: true } },
    ]);
    const clockUnknown = new TestClock(0);
    const engineUnknown = engineFor(fake, clockUnknown, [
      "stop --time 10 ctr",
      "container inspect ctr",
    ]);
    const unknownResult = await stopContainer(engineUnknown, "ctr", 10);
    expect(unknownResult.kind).toBe("unknown");

    fake.setRules([
      { match: ["stop", "--time", "10", "ctr"], answer: { hang: true } },
      {
        match: ["container", "inspect", "ctr"],
        answer: { stdout: containerInspect("ctr", false) },
      },
    ]);
    const clockRead = new TestClock(0);
    const engineRead = engineFor(fake, clockRead, ["stop --time 10 ctr"]);
    const readResult = await stopContainer(engineRead, "ctr", 10);
    expect(readResult).toEqual({ kind: "success", value: { stopped: true, by: "read" } });
  } finally {
    fake.remove();
  }
});

test("ENG-20: a volume that stays keeps the record", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules([
      { match: ["rm", "app"], answer: {} },
      {
        match: ["volume", "rm", "vol"],
        answer: { exitCode: 125, stderr: "volume vol is being used" },
      },
      { match: ["network", "rm", "net"], answer: {} },
    ]);
    const clock = new TestClock(0);
    const engine = engineFor(fake, clock, []);

    const ends = await removeObjects(engine, [
      { kind: "container", name: "app" },
      { kind: "volume", name: "vol" },
      { kind: "network", name: "net" },
    ]);
    expect(fake.calls().map((call) => call.argv)).toEqual([
      ["rm", "app"],
      ["volume", "rm", "vol"],
      ["network", "rm", "net"],
    ]);
    expect(ends.map((entry) => entry.result.kind)).toEqual(["success", "failure", "success"]);
    expect(mayDeleteRecord(ends, false)).toBe(false);
    expect(mayDeleteRecord(ends, true)).toBe(true);
  } finally {
    fake.remove();
  }
});

test("ENG-20: an unknown end keeps the record", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules([
      { match: ["network", "rm", "net"], answer: { hang: true } },
      { match: ["network", "inspect", "net"], answer: { stdout: "not json" } },
    ]);
    const clock = new TestClock(0);
    const engine = engineFor(fake, clock, ["network rm net"]);
    const object = { kind: "network" as const, name: "net" };

    const result = await removeObject(engine, object);
    expect(result.kind).toBe("unknown");
    const ends = await removeObjects(engine, [object]);
    expect(mayDeleteRecord(ends, false)).toBe(false);
  } finally {
    fake.remove();
  }
});
