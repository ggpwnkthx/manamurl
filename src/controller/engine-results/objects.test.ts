import { expect, test } from "bun:test";
import { watch } from "node:fs";
import { dirname } from "node:path";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { TestClock } from "../../testing/test-clock";
import type { EngineKind, ObjectKind } from "./classify";
import type { EngineAccess } from "./engine";
import { type EngineObject, inspectObject } from "./objects";

const KINDS: readonly ObjectKind[] = ["container", "volume", "network", "image"];
const ENGINES: readonly EngineKind[] = ["podman", "docker"];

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

test("ENG-9: an object that the engine does not have is absent", async () => {
  for (const kind of ENGINES) {
    const engine = await makeFakeEngine(kind);
    try {
      for (const objectKind of KINDS) {
        const name = `missing-${objectKind}`;
        engine.setRules([
          {
            match: [objectKind, "inspect", name],
            answer: { stderr: ENGINE_TEXTS[kind][objectKind], exitCode: 125 },
          },
        ]);
        const result = await inspectObject(accessFor(engine, kind, new TestClock(0)), {
          kind: objectKind,
          name,
        });

        expect(result.kind).toBe("success");
        if (result.kind === "success") {
          expect(result.value.found).toBe(false);
        }
      }
    } finally {
      engine.remove();
    }
  }
});

test("ENG-10: an answer that does not come is not absent", async () => {
  {
    const engine = await makeFakeEngine("podman");
    try {
      const clock = new TestClock(0);
      engine.setRules([{ match: ["volume", "inspect", "hang"], answer: { hang: true } }]);
      const hangPromise = inspectObject(accessFor(engine, "podman", clock), {
        kind: "volume",
        name: "hang",
      });

      await waitForCalls(engine, 1);
      clock.advance(60000);
      const hangResult = await hangPromise;
      expect(hangResult.kind).toBe("unknown");
      if (hangResult.kind === "unknown") {
        expect(hangResult.cause).toBe("timeout");
      }

      engine.setRules([
        { match: ["container", "inspect", "empty"], answer: { stdout: "[]", exitCode: 0 } },
        {
          match: ["container", "inspect", "odd"],
          answer: { stderr: "odd failure", exitCode: 125 },
        },
        {
          match: ["container", "inspect", "no-state"],
          answer: {
            stdout: JSON.stringify([{ Id: "c1", Name: "no-state", Config: { Labels: {} } }]),
            exitCode: 0,
          },
        },
      ]);

      const emptyResult = await inspectObject(accessFor(engine, "podman", new TestClock(0)), {
        kind: "container",
        name: "empty",
      });
      expect(emptyResult.kind).toBe("unknown");
      if (emptyResult.kind === "unknown") {
        expect(emptyResult.cause).toBe("bad_answer");
      }

      const oddResult = await inspectObject(accessFor(engine, "podman", new TestClock(0)), {
        kind: "container",
        name: "odd",
      });
      expect(oddResult.kind).toBe("unknown");
      if (oddResult.kind === "unknown") {
        expect(oddResult.cause).toBe("error_text_not_known");
      }

      const noStateResult = await inspectObject(accessFor(engine, "podman", new TestClock(0)), {
        kind: "container",
        name: "no-state",
      });
      expect(noStateResult.kind).toBe("unknown");
      if (noStateResult.kind === "unknown") {
        expect(noStateResult.cause).toBe("bad_answer");
      }
    } finally {
      engine.remove();
    }
  }
});

test("ENG-10: a failure is not absent", async () => {
  const engine = await makeFakeEngine("docker");
  try {
    engine.setRules([
      {
        match: ["network", "inspect", "bad"],
        answer: { stderr: "invalid argument", exitCode: 125 },
      },
    ]);
    const result = await inspectObject(accessFor(engine, "docker", new TestClock(0)), {
      kind: "network",
      name: "bad",
    });

    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("refused");
      expect(result.externalText).toBe("invalid argument");
    }
  } finally {
    engine.remove();
  }
});

test("ENG-9: an object that exists gives its labels", async () => {
  const podmanFixtures: Record<ObjectKind, string> = {
    container: JSON.stringify([
      {
        Id: "container-id",
        Name: "demo-container",
        State: { Running: true },
        Config: { Labels: { "manamurl.managed": "1" } },
      },
    ]),
    volume: JSON.stringify([
      {
        Name: "demo-volume",
        Driver: "local",
        Mountpoint: "/var/lib/containers/storage/volumes/demo-volume/_data",
        Labels: { "manamurl.managed": "1" },
        Scope: "local",
      },
    ]),
    network: JSON.stringify([
      {
        name: "demo-network",
        id: "network-id",
        driver: "bridge",
        labels: { "manamurl.managed": "1" },
      },
    ]),
    image: JSON.stringify([
      {
        Id: "sha256:image-id",
        RepoTags: ["demo-image:latest"],
        Config: { Labels: { "manamurl.managed": "1" } },
      },
    ]),
  };
  const dockerFixtures: Record<ObjectKind, string> = {
    container: JSON.stringify([
      {
        Id: "container-id",
        Name: "/demo-container",
        State: { Running: true },
        Config: { Labels: { "manamurl.managed": "1" } },
      },
    ]),
    volume: JSON.stringify([
      {
        CreatedAt: "2026-01-01T00:00:00Z",
        Driver: "local",
        Labels: { "manamurl.managed": "1" },
        Mountpoint: "/var/lib/docker/volumes/demo-volume/_data",
        Name: "demo-volume",
        Scope: "local",
      },
    ]),
    network: JSON.stringify([
      {
        Name: "demo-network",
        Id: "network-id",
        Driver: "bridge",
        Labels: { "manamurl.managed": "1" },
      },
    ]),
    image: JSON.stringify([
      {
        Id: "sha256:image-id",
        RepoTags: ["demo-image:latest"],
        Config: { Labels: { "manamurl.managed": "1" } },
      },
    ]),
  };
  const expected: Record<ObjectKind, EngineObject> = {
    container: { kind: "container", name: "demo-container" },
    volume: { kind: "volume", name: "demo-volume" },
    network: { kind: "network", name: "demo-network" },
    image: { kind: "image", name: "demo-image:latest" },
  };
  const expectedData: Record<
    ObjectKind,
    { id: string; name: string; labels: Record<string, string>; running?: boolean }
  > = {
    container: {
      id: "container-id",
      name: "demo-container",
      labels: { "manamurl.managed": "1" },
      running: true,
    },
    volume: {
      id: "demo-volume",
      name: "demo-volume",
      labels: { "manamurl.managed": "1" },
    },
    network: {
      id: "network-id",
      name: "demo-network",
      labels: { "manamurl.managed": "1" },
    },
    image: {
      id: "sha256:image-id",
      name: "demo-image:latest",
      labels: { "manamurl.managed": "1" },
    },
  };

  for (const objectKind of KINDS) {
    const seen: {
      id: string;
      name: string;
      labels: Readonly<Record<string, string>>;
      running?: boolean;
    }[] = [];
    for (const engineKind of ENGINES) {
      const engine = await makeFakeEngine(engineKind);
      try {
        const object = expected[objectKind];
        const fixture =
          engineKind === "podman" ? podmanFixtures[objectKind] : dockerFixtures[objectKind];
        engine.setRules([
          { match: [objectKind, "inspect", object.name], answer: { stdout: fixture, exitCode: 0 } },
        ]);
        const result = await inspectObject(accessFor(engine, engineKind, new TestClock(0)), object);
        expect(result.kind).toBe("success");
        if (result.kind === "success" && result.value.found) {
          const data = result.value.item;
          expect(data.id).toBe(expectedData[objectKind].id);
          expect(data.name).toBe(expectedData[objectKind].name);
          expect(data.labels).toEqual(expectedData[objectKind].labels);
          expect(data.running).toBe(expectedData[objectKind].running);
          expect(data.raw).toEqual(JSON.parse(fixture)[0]);
          seen.push({
            id: data.id,
            name: data.name,
            labels: data.labels,
            ...(data.running === undefined ? {} : { running: data.running }),
          });
        } else {
          throw new Error("expected an existing object");
        }
      } finally {
        engine.remove();
      }
    }
    expect(seen).toEqual([
      {
        id: expectedData[objectKind].id,
        name: expectedData[objectKind].name,
        labels: expectedData[objectKind].labels,
        ...(expectedData[objectKind].running === undefined
          ? {}
          : { running: expectedData[objectKind].running }),
      },
      {
        id: expectedData[objectKind].id,
        name: expectedData[objectKind].name,
        labels: expectedData[objectKind].labels,
        ...(expectedData[objectKind].running === undefined
          ? {}
          : { running: expectedData[objectKind].running }),
      },
    ]);
  }

  const engine = await makeFakeEngine("podman");
  try {
    const fixture = '[{"Name":"proto-volume","Labels":{"__proto__":"keep"}}]';
    engine.setRules([
      {
        match: ["volume", "inspect", "proto-volume"],
        answer: { stdout: fixture, exitCode: 0 },
      },
    ]);
    const result = await inspectObject(accessFor(engine, "podman", new TestClock(0)), {
      kind: "volume",
      name: "proto-volume",
    });
    expect(result.kind).toBe("success");
    if (result.kind === "success" && result.value.found) {
      const labels = result.value.item.labels;
      expect(Object.hasOwn(labels, "__proto__")).toBe(true);
      expect(Object.getOwnPropertyDescriptor(labels, "__proto__")?.value).toBe("keep");
    } else {
      throw new Error("expected a volume with its labels");
    }
  } finally {
    engine.remove();
  }
});
