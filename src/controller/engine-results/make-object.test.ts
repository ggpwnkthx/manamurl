import { expect, test } from "bun:test";
import { watch } from "node:fs";
import { dirname } from "node:path";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { TestClock } from "../../testing/test-clock";
import type { EngineKind } from "./classify";
import type { EngineAccess } from "./engine";
import { ensureObject, type MakeObject } from "./make-object";

function waitForCalls(engine: FakeEngine, count: number): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (): void => {
      if (done) {
        return;
      }
      done = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      watcher.close();
      resolvePromise();
    };
    const watcher = watch(dirname(engine.program), () => {
      if (engine.calls().length >= count) {
        finish();
      }
    });
    timer = setTimeout(() => {
      if (done) {
        return;
      }
      done = true;
      watcher.close();
      reject(new Error(`The fake engine did not record ${count} calls.`));
    }, 5000);
    if (engine.calls().length >= count) {
      finish();
    }
  });
}

function accessFor(engine: FakeEngine, kind: EngineKind, clock: TestClock): EngineAccess {
  return {
    kind,
    program: engine.program,
    route: { kind: "local" },
    clock,
  };
}

const containerFixture = (name: string): string =>
  JSON.stringify([
    {
      Id: "container-id",
      Name: name,
      State: { Running: true },
      Config: { Labels: { "manamurl.managed": "1" } },
    },
  ]);

test("ENG-11: a read without an answer makes no object", async () => {
  {
    const engine = await makeFakeEngine("podman");
    try {
      const clock = new TestClock(0);
      const name = "demo-network";
      engine.setRules([{ match: ["network", "inspect", name], answer: { hang: true } }]);
      const promise = ensureObject(accessFor(engine, "podman", clock), {
        object: { kind: "network", name },
        args: ["network", "create", name],
        isOurs: () => true,
      });

      await waitForCalls(engine, 1);
      clock.advance(60000);
      const result = await promise;

      expect(result.kind).toBe("unknown");
      const calls = engine.calls().map((call) => call.argv);
      expect(calls).toEqual([["network", "inspect", name]]);
      expect(calls.some((argv) => argv[0] === "network" && argv[1] === "create")).toBe(false);
    } finally {
      engine.remove();
    }
  }
  {
    const engine = await makeFakeEngine("podman");
    try {
      const name = "demo-image";
      engine.setRules([
        { match: ["image", "inspect", name], answer: { stderr: "xyz", exitCode: 125 } },
      ]);
      const result = await ensureObject(accessFor(engine, "podman", new TestClock(0)), {
        object: { kind: "image", name },
        args: ["build", "-t", name, "."],
        isOurs: () => true,
      });

      expect(result.kind).toBe("unknown");
      const calls = engine.calls().map((call) => call.argv);
      expect(calls).toEqual([["image", "inspect", name]]);
      expect(calls.some((argv) => argv[0] === "build")).toBe(false);
    } finally {
      engine.remove();
    }
  }
});

test("ENG-19: a lost answer to create is followed by a read", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const clock = new TestClock(0);
    const name = "demo-container";
    engine.setRules([
      {
        match: ["container", "inspect", name],
        times: 1,
        answer: { stderr: ENGINE_TEXTS.podman.container, exitCode: 125 },
      },
      { match: ["create", name], times: 1, answer: { hang: true } },
      {
        match: ["container", "inspect", name],
        answer: { stderr: ENGINE_TEXTS.podman.container, exitCode: 125 },
      },
    ]);
    const make: MakeObject = {
      object: { kind: "container", name },
      args: ["create", name],
      isOurs: () => true,
    };
    const access = accessFor(engine, "podman", clock);

    const promise = ensureObject(access, make);
    await waitForCalls(engine, 2);
    clock.advance(120000);
    const result = await promise;

    expect(result.kind).toBe("unknown");
    expect(engine.calls().map((call) => call.argv)).toEqual([
      ["container", "inspect", name],
      ["create", name],
      ["container", "inspect", name],
    ]);

    engine.setRules([
      {
        match: ["container", "inspect", name],
        answer: { stdout: containerFixture(name), exitCode: 0 },
      },
    ]);
    const before = engine.calls().length;
    const second = await ensureObject(access, make);

    expect(second.kind).toBe("success");
    const calls = engine.calls().map((call) => call.argv);
    expect(calls[before]).toEqual(["container", "inspect", name]);
    expect(calls.filter((argv) => argv[0] === "create")).toHaveLength(1);
  } finally {
    engine.remove();
  }
});

test("ENG-19: an object that the lost command made is used", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const clock = new TestClock(0);
    const name = "demo-container";
    engine.setRules([
      {
        match: ["container", "inspect", name],
        times: 1,
        answer: { stderr: ENGINE_TEXTS.podman.container, exitCode: 125 },
      },
      { match: ["create", name], times: 1, answer: { hang: true } },
      {
        match: ["container", "inspect", name],
        answer: { stdout: containerFixture(name), exitCode: 0 },
      },
    ]);
    const promise = ensureObject(accessFor(engine, "podman", clock), {
      object: { kind: "container", name },
      args: ["create", name],
      isOurs: (data) => data.labels["manamurl.managed"] === "1",
    });

    await waitForCalls(engine, 2);
    clock.advance(120000);
    const result = await promise;

    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.made).toBe(true);
      expect(result.value.data.id).toBe("container-id");
      expect(result.value.data.name).toBe(name);
    }
    const calls = engine.calls().map((call) => call.argv);
    expect(calls).toEqual([
      ["container", "inspect", name],
      ["create", name],
      ["container", "inspect", name],
    ]);
    expect(calls.filter((argv) => argv[0] === "create")).toHaveLength(1);
  } finally {
    engine.remove();
  }
});

test("ENG-36: an unknown error text of create is followed by a read", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const name = "demo-container";
    engine.setRules([
      {
        match: ["container", "inspect", name],
        times: 1,
        answer: { stderr: ENGINE_TEXTS.podman.container, exitCode: 125 },
      },
      { match: ["create", name], answer: { stderr: "xyz", exitCode: 125 } },
      {
        match: ["container", "inspect", name],
        answer: { stderr: ENGINE_TEXTS.podman.container, exitCode: 125 },
      },
    ]);
    const result = await ensureObject(accessFor(engine, "podman", new TestClock(0)), {
      object: { kind: "container", name },
      args: ["create", name],
      isOurs: () => true,
    });

    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("error_text_not_known");
      expect(result.externalText).toBe("xyz");
    }
    expect(engine.calls().map((call) => call.argv)).toEqual([
      ["container", "inspect", name],
      ["create", name],
      ["container", "inspect", name],
    ]);
  } finally {
    engine.remove();
  }
});

test("ENG-11: an object of a different program is not used", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const name = "other-volume";
    engine.setRules([
      {
        match: ["volume", "inspect", name],
        answer: {
          stdout: JSON.stringify([{ Name: name, Labels: { program: "different" } }]),
          exitCode: 0,
        },
      },
    ]);
    const result = await ensureObject(accessFor(engine, "podman", new TestClock(0)), {
      object: { kind: "volume", name },
      args: ["volume", "create", name],
      isOurs: (data) => data.labels.program === "ours",
    });

    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("not_ours");
      expect(result.message).toBe(`an object with the name ${name} belongs to a different program`);
    }
    expect(engine.calls().map((call) => call.argv)).toEqual([["volume", "inspect", name]]);
  } finally {
    engine.remove();
  }
});
