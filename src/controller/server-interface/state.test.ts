import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { projectKind, workspaceKind } from "../../shared/records/projects";
import { TestClock } from "../../testing/test-clock";
import { startTestController, type TestController } from "../../testing/test-controller";
import { startTestSupervisor } from "../../testing/test-supervisor";
import { createCallTarget } from "./call-target";
import { productHandlers } from "./state";

type StateObject = {
  id?: string;
  name?: string;
  workspaceId?: string;
  turn?: number;
  at?: number;
  terminals?: { id: string }[];
};

type StateResult = {
  revision: string;
  objects: Record<string, StateObject[] | undefined>;
};

function context(operation?: string) {
  return {
    request: "request-1",
    client: "client-1",
    ...(operation === undefined ? {} : { operation }),
  };
}

async function call(
  target: ReturnType<typeof createCallTarget>,
  method: string,
  params: unknown,
  operation?: string,
): Promise<unknown> {
  const outcome = await target.call(method, params, context(operation));
  switch (outcome.kind) {
    case "success":
      return outcome.value;
    case "failure":
      throw new Error(`${outcome.reason}: ${outcome.message}`);
    case "unknown":
      throw new Error(`${outcome.cause}: ${outcome.message}`);
    default:
      return assertNever(outcome);
  }
}

function stateOf(value: unknown): StateResult {
  return value as StateResult;
}

function namesOf(list: StateObject[] | undefined): (string | undefined)[] {
  return (list ?? []).map((entry) => entry.name);
}

function hexIds(): IdSource {
  let next = 0;
  return {
    randomId(): string {
      next += 1;
      return next.toString(16).padStart(10, "0");
    },
    randomBytes(count: number): Uint8Array {
      const bytes = new Uint8Array(count);
      for (let index = 0; index < count; index++) {
        bytes[index] = index;
      }
      return bytes;
    },
  };
}

test("CMP-16: the state has the hosts, projects and workspaces of the store", async () => {
  const started = await startTestController();
  try {
    const seeded = await started.seed();
    const target = createCallTarget(started.controller, productHandlers(started.controller));
    const first = stateOf(await call(target, "state", {}));
    expect(first.revision).toMatch(/^[0-9a-f]{64}$/);
    expect((first.objects.host ?? []).map((entry) => entry.id)).toEqual(["local"]);
    expect(namesOf(first.objects.project)).toEqual(["demo"]);
    expect(namesOf(first.objects.workspace)).toEqual(["red"]);

    const stored = started.controller.store.get(projectKind, [seeded.projectId]);
    if (!stored.found) {
      throw new Error(`There is no project ${seeded.projectId}.`);
    }
    const written = await started.controller.store.put(projectKind, {
      ...stored.item,
      name: "other",
    });
    if (written.kind !== "success") {
      throw new Error(written.message);
    }
    const second = stateOf(await call(target, "state", {}));
    expect(second.revision).not.toBe(first.revision);
  } finally {
    await started.stop();
  }
});

test("CMP-16: a bad record does not hide the others", async () => {
  const home = await mkdtemp(join(tmpdir(), "manamurl-state-bad-"));
  let first: TestController | undefined;
  try {
    first = await startTestController({ home });
    const seeded = await first.seed();
    const stored = first.controller.store.get(workspaceKind, [seeded.workspaceId]);
    if (!stored.found) {
      throw new Error(`There is no workspace ${seeded.workspaceId}.`);
    }
    const otherId = "wsother1";
    const written = await first.controller.store.put(workspaceKind, {
      ...stored.item,
      id: otherId,
      name: "blue",
    });
    if (written.kind !== "success") {
      throw new Error(written.message);
    }
    await first.stop();
    first = undefined;

    const database = new Database(join(home, "state", "store.db"));
    try {
      database
        .query("UPDATE records SET value = ? WHERE kind = ? AND key = ?")
        .run("{", "workspace", JSON.stringify([seeded.workspaceId]));
    } finally {
      database.close();
    }

    const second = await startTestController({ home });
    try {
      const target = createCallTarget(second.controller, productHandlers(second.controller));
      const result = stateOf(await call(target, "state", {}));
      expect(namesOf(result.objects.workspace)).toEqual(["blue"]);
      expect((result.objects.workspace ?? []).map((entry) => entry.id)).toEqual([otherId]);

      // A terminal with an identifier that is not correct does not hide the others either.
      const terminal = { generation: 1, cols: 80, rows: 24, state: "running", exitCode: null };
      const hello = {
        protocol: 1,
        instance: "a".repeat(32),
        revision: 0,
        supports: [],
        needs: [],
        terminals: [
          { ...terminal, terminal: "weird-1" },
          { ...terminal, terminal: "shell-1" },
        ],
      };
      const supervisor = await startTestSupervisor({
        protocol: 1,
        instance: "a".repeat(32),
        supports: [],
        needs: [],
        answers: { hello: [{ ok: hello }], ping: [{ ok: "pong" }] },
      });
      try {
        expect((await second.connect(otherId, supervisor)).kind).toBe("success");
        const connected = stateOf(await call(target, "state", {}));
        const shown = connected.objects.workspace?.[0]?.terminals ?? [];
        expect(shown.map((entry) => entry.id)).toEqual(["shell-1"]);
      } finally {
        await supervisor.stop();
      }
    } finally {
      await second.stop();
    }
  } finally {
    if (first !== undefined) {
      await first.stop();
    }
    await rm(home, { recursive: true, force: true });
  }
});

test("CMP-16: a lower turn does not change the seen mark", async () => {
  const clock = new TestClock(1700000000000);
  const started = await startTestController({ clock, ids: hexIds() });
  try {
    const seeded = await started.seed();
    const target = createCallTarget(started.controller, productHandlers(started.controller));
    const firstAt = clock.now();
    expect(
      await call(target, "agent.seen", { id: seeded.workspaceId, turn: 3 }, "a".repeat(32)),
    ).toEqual({ at: firstAt });
    clock.advance(1000);
    expect(
      await call(target, "agent.seen", { id: seeded.workspaceId, turn: 2 }, "b".repeat(32)),
    ).toEqual({ at: firstAt });
    const result = stateOf(await call(target, "state", {}));
    expect(result.objects.seenMark).toEqual([
      { workspaceId: seeded.workspaceId, turn: 3, at: firstAt },
    ]);
  } finally {
    await started.stop();
  }
});
