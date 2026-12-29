import { describe, expect, test } from "bun:test";
import {
  type FakeAnswer,
  type FakeEngine,
  type FakeRule,
  makeFakeEngine,
} from "../../testing/fake-engine/fake-engine";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { TestClock } from "../../testing/test-clock";
import { listContainers } from "./container-list";
import type { EngineAccess } from "./engine";

const ID_A = "a".repeat(64);
const ID_B = "b".repeat(64);
const ID_C = "c".repeat(64);

type ItemOptions = {
  readonly name?: string;
  readonly image?: string;
  readonly status?: string;
  readonly running?: boolean;
  readonly mounts?: readonly Record<string, unknown>[];
  readonly networks?: Readonly<Record<string, Record<string, unknown>>>;
  readonly labels?: Readonly<Record<string, string>>;
};

function inspectItem(id: string, options: ItemOptions = {}): Record<string, unknown> {
  return {
    Id: id,
    Name: `/${options.name ?? "box"}`,
    Config: {
      Image: options.image ?? "localhost/workspace:latest",
      Labels: options.labels ?? { "manamurl.managed": "1" },
    },
    State: {
      Status: options.status ?? "running",
      Running: options.running ?? true,
    },
    Mounts: options.mounts ?? [],
    NetworkSettings: {
      Networks: options.networks ?? {},
    },
  };
}

function makeEngine(fake: FakeEngine, kind: "podman" | "docker", clock: TestClock): EngineAccess {
  return {
    kind,
    program: fake.program,
    route: { kind: "local" },
    clock,
  };
}

function psRule(ids: readonly string[], answer: FakeAnswer = {}): FakeRule {
  return {
    match: ["ps"],
    answer: {
      stdout: ids.length === 0 ? "" : `${ids.join("\n")}\n`,
      ...answer,
    },
  };
}

function inspectRule(items: readonly Record<string, unknown>[], answer: FakeAnswer = {}): FakeRule {
  return {
    match: ["container", "inspect"],
    answer: {
      stdout: JSON.stringify(items),
      ...answer,
    },
  };
}

function inspectOneRule(id: string, item: Record<string, unknown>): FakeRule {
  return {
    match: ["container", "inspect", id],
    answer: {
      stdout: JSON.stringify([item]),
    },
  };
}

function absentRule(kind: "podman" | "docker", match: readonly string[], times?: number): FakeRule {
  return {
    match,
    ...(times === undefined ? {} : { times }),
    answer: {
      stderr: ENGINE_TEXTS[kind].container,
      exitCode: 1,
    },
  };
}

function waitForCall(
  engine: EngineAccess,
  predicate: (argv: readonly string[]) => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    const previous = engine.observe;
    engine.observe = (argv, timeLimitMs) => {
      previous?.(argv, timeLimitMs);
      if (predicate(argv)) {
        resolve();
      }
    };
  });
}

describe("container list", () => {
  test("ENG-12: data for two of three containers is not a list", async () => {
    const fake = await makeFakeEngine("podman");
    try {
      fake.setRules([
        psRule([ID_A, ID_B, ID_C]),
        inspectRule([inspectItem(ID_A), inspectItem(ID_B)]),
      ]);
      const engine = makeEngine(fake, "podman", new TestClock(0));
      const result = await listContainers(engine);
      expect(result).toMatchObject({
        kind: "unknown",
        cause: "bad_answer",
        externalText: `no data for ${ID_C}`,
      });
    } finally {
      fake.remove();
    }
  });

  test("ENG-13: a list with one command without an answer is not known", async () => {
    const hangingFake = await makeFakeEngine("podman");
    try {
      hangingFake.setRules([
        psRule([ID_A]),
        { match: ["container", "inspect"], answer: { hang: true } },
      ]);
      const clock = new TestClock(0);
      const engine = makeEngine(hangingFake, "podman", clock);
      const inspectStarted = waitForCall(engine, (argv) => argv.includes("inspect"));
      const pending = listContainers(engine);
      await inspectStarted;
      clock.advance(62000);
      const result = await pending;
      expect(result).toMatchObject({ kind: "unknown", cause: "timeout" });
    } finally {
      hangingFake.remove();
    }

    const refusedFake = await makeFakeEngine("podman");
    try {
      refusedFake.setRules([psRule([], { stderr: "invalid argument", exitCode: 1 })]);
      const engine = makeEngine(refusedFake, "podman", new TestClock(0));
      const result = await listContainers(engine);
      expect(result).toMatchObject({
        kind: "unknown",
        cause: "error_text_not_known",
        externalText: "invalid argument",
      });
    } finally {
      refusedFake.remove();
    }
  });

  test("ENG-14: a container that goes away between the commands is left out", async () => {
    const fake = await makeFakeEngine("podman");
    try {
      const itemA = inspectItem(ID_A);
      const itemB = inspectItem(ID_B);
      fake.setRules([
        psRule([ID_A, ID_B, ID_C]),
        absentRule("podman", ["container", "inspect"], 1),
        inspectOneRule(ID_A, itemA),
        inspectOneRule(ID_B, itemB),
        absentRule("podman", ["container", "inspect", ID_C]),
      ]);
      const engine = makeEngine(fake, "podman", new TestClock(0));
      const result = await listContainers(engine);
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        expect(result.value.map((container) => container.id)).toEqual([ID_A, ID_B]);
      }
    } finally {
      fake.remove();
    }

    const mismatchFake = await makeFakeEngine("podman");
    try {
      const itemB = inspectItem(ID_B);
      mismatchFake.setRules([
        psRule([ID_A, ID_B]),
        absentRule("podman", ["container", "inspect"], 1),
        inspectOneRule(ID_A, itemB),
        inspectOneRule(ID_B, itemB),
      ]);
      const engine = makeEngine(mismatchFake, "podman", new TestClock(0));
      const result = await listContainers(engine);
      expect(result).toMatchObject({
        kind: "unknown",
        cause: "bad_answer",
        externalText: `no data for ${ID_A}`,
      });
    } finally {
      mismatchFake.remove();
    }
  });

  test("ENG-14: an unknown answer in the second round is not a shorter list", async () => {
    const fake = await makeFakeEngine("podman");
    try {
      fake.setRules([
        psRule([ID_A, ID_B, ID_C]),
        absentRule("podman", ["container", "inspect"], 1),
        inspectOneRule(ID_A, inspectItem(ID_A)),
        inspectOneRule(ID_B, inspectItem(ID_B)),
        { match: ["container", "inspect", ID_C], answer: { hang: true } },
      ]);
      const clock = new TestClock(0);
      const engine = makeEngine(fake, "podman", clock);
      const thirdStarted = waitForCall(
        engine,
        (argv) => argv.includes("inspect") && argv.includes(ID_C),
      );
      const pending = listContainers(engine);
      await thirdStarted;
      clock.advance(62000);
      const result = await pending;
      expect(result).toMatchObject({ kind: "unknown", cause: "timeout" });
    } finally {
      fake.remove();
    }
  });

  test("ENG-15: only the answer of the engine gives an empty list", async () => {
    const emptyFake = await makeFakeEngine("podman");
    try {
      emptyFake.setRules([psRule([])]);
      const engine = makeEngine(emptyFake, "podman", new TestClock(0));
      const result = await listContainers(engine);
      expect(result).toEqual({ kind: "success", value: [] });
      expect(emptyFake.calls()).toHaveLength(1);
    } finally {
      emptyFake.remove();
    }

    const hangingFake = await makeFakeEngine("podman");
    try {
      hangingFake.setRules([{ match: ["ps"], answer: { hang: true } }]);
      const clock = new TestClock(0);
      const engine = makeEngine(hangingFake, "podman", clock);
      const psStarted = waitForCall(engine, (argv) => argv.includes("ps"));
      const pending = listContainers(engine);
      await psStarted;
      clock.advance(62000);
      const result = await pending;
      expect(result).toMatchObject({ kind: "unknown", cause: "timeout" });
    } finally {
      hangingFake.remove();
    }

    const unknownTextFake = await makeFakeEngine("podman");
    try {
      unknownTextFake.setRules([psRule([], { stderr: "something new went wrong", exitCode: 1 })]);
      const engine = makeEngine(unknownTextFake, "podman", new TestClock(0));
      const result = await listContainers(engine);
      expect(result).toMatchObject({
        kind: "unknown",
        cause: "error_text_not_known",
        externalText: "something new went wrong",
      });
    } finally {
      unknownTextFake.remove();
    }
  });

  test("ENG-12: the list has the facts of each container", async () => {
    const podmanItem = inspectItem(ID_A, {
      name: "podman-box",
      image: "localhost/workspace:pod",
      status: "running",
      running: true,
      mounts: [
        { Type: "volume", Name: "v", Destination: "/workspace" },
        { Type: "bind", Source: "/tmp/source", Destination: "/other" },
      ],
      networks: {
        podman: { IPAddress: "10.88.0.2" },
        empty: { IPAddress: "" },
      },
    });
    const podmanFake = await makeFakeEngine("podman");
    try {
      podmanFake.setRules([psRule([ID_A]), inspectRule([podmanItem])]);
      const engine = makeEngine(podmanFake, "podman", new TestClock(0));
      const result = await listContainers(engine);
      expect(result).toEqual({
        kind: "success",
        value: [
          {
            id: ID_A,
            name: "podman-box",
            labels: { "manamurl.managed": "1" },
            running: true,
            raw: podmanItem,
            image: "localhost/workspace:pod",
            state: "running",
            mounts: [{ volume: "v", target: "/workspace" }, { target: "/other" }],
            addresses: ["10.88.0.2"],
          },
        ],
      });
      expect(podmanFake.calls().map((call) => call.argv)).toEqual([
        [
          "ps",
          "--all",
          "--no-trunc",
          "--filter",
          "label=manamurl.managed=1",
          "--format",
          "{{.ID}}",
        ],
        ["container", "inspect", ID_A],
      ]);
    } finally {
      podmanFake.remove();
    }

    const dockerItem = inspectItem(ID_B, {
      name: "docker-box",
      image: "docker.io/library/alpine",
      status: "exited",
      running: false,
      mounts: [{ Type: "volume", Name: "dv", Destination: "/workspace" }],
      networks: {
        bridge: { IPAddress: "172.17.0.3" },
        none: { IPAddress: "" },
      },
    });
    const dockerFake = await makeFakeEngine("docker");
    try {
      dockerFake.setRules([psRule([ID_B]), inspectRule([dockerItem])]);
      const engine = makeEngine(dockerFake, "docker", new TestClock(0));
      const result = await listContainers(engine);
      expect(result).toEqual({
        kind: "success",
        value: [
          {
            id: ID_B,
            name: "docker-box",
            labels: { "manamurl.managed": "1" },
            running: false,
            raw: dockerItem,
            image: "docker.io/library/alpine",
            state: "exited",
            mounts: [{ volume: "dv", target: "/workspace" }],
            addresses: ["172.17.0.3"],
          },
        ],
      });
      expect(dockerFake.calls().map((call) => call.argv)).toEqual([
        [
          "ps",
          "--all",
          "--no-trunc",
          "--filter",
          "label=manamurl.managed=1",
          "--format",
          "{{.ID}}",
        ],
        ["container", "inspect", ID_B],
      ]);
    } finally {
      dockerFake.remove();
    }
  });
});
