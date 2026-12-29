import { expect, test } from "bun:test";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { TestClock } from "../../testing/test-clock";
import { mayDeleteRecord, removeObjects, stopContainer } from "./end-object";
import { CHANGE_TIME_LIMIT_MS, type EngineAccess, READ_TIME_LIMIT_MS } from "./engine";

const EXTRA_TIME_MS = 5000;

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

function engineFor(fake: FakeEngine, clock: TestClock): EngineAccess {
  return {
    kind: "podman",
    program: fake.program,
    route: { kind: "local" },
    clock,
  };
}

function callArgs(fake: FakeEngine): string[][] {
  return fake.calls().map((call) => call.argv);
}

async function waitForCall(
  fake: FakeEngine,
  index: number,
  expected: readonly string[],
): Promise<void> {
  for (;;) {
    const calls = callArgs(fake);
    const actual = calls[index];
    if (actual !== undefined) {
      expect(actual).toEqual([...expected]);
      return;
    }
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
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
    const engine = engineFor(fake, clock);

    const pending = stopContainer(engine, "app", 10);
    await waitForCall(fake, 0, ["stop", "--time", "10", "app"]);
    clock.advance(CHANGE_TIME_LIMIT_MS + EXTRA_TIME_MS);
    const result = await pending;

    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value).toEqual({ stopped: true, by: "read" });
    }
    expect(callArgs(fake)).toEqual([
      ["stop", "--time", "10", "app"],
      ["container", "inspect", "app"],
    ]);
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
    const engine = engineFor(fake, clock);

    const result = await stopContainer(engine, "web", 10);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("still_runs");
      expect(result.externalText).toBe("xyz");
    }
    expect(callArgs(fake)).toEqual([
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
    const engineUnknown = engineFor(fake, clockUnknown);

    const unknownPending = stopContainer(engineUnknown, "ctr", 10);
    await waitForCall(fake, 0, ["stop", "--time", "10", "ctr"]);
    clockUnknown.advance(CHANGE_TIME_LIMIT_MS + EXTRA_TIME_MS);
    await waitForCall(fake, 1, ["container", "inspect", "ctr"]);
    clockUnknown.advance(READ_TIME_LIMIT_MS + EXTRA_TIME_MS);
    const unknownResult = await unknownPending;
    expect(unknownResult.kind).toBe("unknown");
    expect(callArgs(fake)).toEqual([
      ["stop", "--time", "10", "ctr"],
      ["container", "inspect", "ctr"],
    ]);

    const base = callArgs(fake).length;
    fake.setRules([
      { match: ["stop", "--time", "10", "ctr"], answer: { hang: true } },
      {
        match: ["container", "inspect", "ctr"],
        answer: { stdout: containerInspect("ctr", false) },
      },
    ]);
    const clockRead = new TestClock(0);
    const engineRead = engineFor(fake, clockRead);
    const readPending = stopContainer(engineRead, "ctr", 10);
    await waitForCall(fake, base, ["stop", "--time", "10", "ctr"]);
    clockRead.advance(CHANGE_TIME_LIMIT_MS + EXTRA_TIME_MS);
    await waitForCall(fake, base + 1, ["container", "inspect", "ctr"]);
    const readResult = await readPending;
    expect(readResult).toEqual({ kind: "success", value: { stopped: true, by: "read" } });
    expect(callArgs(fake)).toEqual([
      ["stop", "--time", "10", "ctr"],
      ["container", "inspect", "ctr"],
      ["stop", "--time", "10", "ctr"],
      ["container", "inspect", "ctr"],
    ]);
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
    const engine = engineFor(fake, clock);

    const ends = await removeObjects(engine, [
      { kind: "container", name: "app" },
      { kind: "volume", name: "vol" },
      { kind: "network", name: "net" },
    ]);
    expect(callArgs(fake)).toEqual([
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
    const engine = engineFor(fake, clock);
    const object = { kind: "network" as const, name: "net" };

    const pending = removeObjects(engine, [object]);
    await waitForCall(fake, 0, ["network", "rm", "net"]);
    clock.advance(CHANGE_TIME_LIMIT_MS + EXTRA_TIME_MS);
    const ends = await pending;

    expect(callArgs(fake)).toEqual([
      ["network", "rm", "net"],
      ["network", "inspect", "net"],
    ]);
    expect(ends).toHaveLength(1);
    expect(ends[0]?.result.kind).toBe("unknown");
    expect(mayDeleteRecord(ends, false)).toBe(false);
  } finally {
    fake.remove();
  }
});
