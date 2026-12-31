import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { defineMethod } from "../../shared/api/method";
import { ABSENT, found, success, unknown } from "../../shared/outcome";
import { OPERATION, type StoredOperation } from "../../shared/records/operation";
import { TestClock } from "../../testing/test-clock";
import type { Controller } from "../components/start-controller";
import { openStore, type Store } from "../store/store";
import type { Handler } from "./call-target";
import { runChange } from "./changes";

defineMethod({
  name: "test.change",
  class: "record",
  params: z.unknown(),
  result: z.unknown(),
  what: "The test change failed.",
});

defineMethod({
  name: "test.other",
  class: "record",
  params: z.unknown(),
  result: z.unknown(),
  what: "The other test change failed.",
});

function testController(store: Store, clock: TestClock): Controller {
  return { store, clock } as unknown as Controller;
}

function operationId(character: string): string {
  return character.repeat(32);
}

function paramsHash(params: unknown): string {
  return createHash("sha256").update(JSON.stringify(params)).digest("hex");
}

async function withTemporaryStore(
  run: (directory: string, clock: TestClock) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-changes-"));
  try {
    await run(directory, new TestClock(1000));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function openTestStore(directory: string, clock: TestClock): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: [OPERATION],
    clock,
  });
  if (opened.kind !== "success") {
    throw new Error(`store did not open: ${opened.message}`);
  }
  return opened.value;
}

function context(operation?: string) {
  return {
    request: "request-1",
    client: "client-1",
    ...(operation === undefined ? {} : { operation }),
  };
}

test("API-15: the intention is stored before the start and the result after the end", async () => {
  await withTemporaryStore(async (directory, clock) => {
    const store = await openTestStore(directory, clock);
    try {
      const controller = testController(store, clock);
      const id = operationId("a");
      let stateInside: StoredOperation["state"] | undefined;
      let resultInside: unknown = "not read";
      const handler: Handler = {
        async run(params) {
          const stored = store.get(OPERATION, [id]);
          if (stored.found) {
            stateInside = stored.item.state;
            resultInside = stored.item.result;
          }
          return success({ saved: params });
        },
      };
      const params = { id: "workspace-1", value: 7 };

      const outcome = await runChange(controller, "test.change", params, context(id), handler);

      expect(stateInside).toBe("intended");
      expect(resultInside).toBeUndefined();
      expect(outcome).toEqual(success({ saved: params }));
      const stored = store.get(OPERATION, [id]);
      expect(stored.found).toBe(true);
      if (stored.found) {
        expect(stored.item.state).toBe("success");
        expect(stored.item.result).toEqual({ saved: params });
      }
    } finally {
      await store.close();
    }
  });
});

test("API-16: a repeat returns the recorded result", async () => {
  await withTemporaryStore(async (directory, clock) => {
    const store = await openTestStore(directory, clock);
    try {
      const controller = testController(store, clock);
      let calls = 0;
      const handler: Handler = {
        async run() {
          calls += 1;
          return success({ number: calls });
        },
      };

      const firstId = operationId("b");
      const first = await runChange(
        controller,
        "test.change",
        { id: "w1" },
        context(firstId),
        handler,
      );
      const second = await runChange(
        controller,
        "test.change",
        { id: "w1" },
        context(firstId),
        handler,
      );
      expect(calls).toBe(1);
      expect(first).toEqual(second);

      const concurrentId = operationId("c");
      const before = calls;
      const [left, right] = await Promise.all([
        runChange(controller, "test.change", { id: "w2" }, context(concurrentId), handler),
        runChange(controller, "test.change", { id: "w2" }, context(concurrentId), handler),
      ]);
      expect(calls).toBe(before + 1);
      expect(left).toEqual(right);
    } finally {
      await store.close();
    }
  });
});

test("API-16: a repeat after an interruption examines the effect", async () => {
  await withTemporaryStore(async (directory, clock) => {
    const params = { id: "workspace-1" };
    const hash = paramsHash(params);
    const ids = {
      found: operationId("d"),
      absent: operationId("e"),
      unknown: operationId("f"),
    };
    const firstStore = await openTestStore(directory, clock);
    try {
      for (const id of Object.values(ids)) {
        const record: StoredOperation = {
          id,
          method: "test.change",
          object: "workspace-1",
          paramsHash: hash,
          state: "intended",
          startedAt: clock.now(),
        };
        const written = await firstStore.put(OPERATION, record);
        expect(written.kind).toBe("success");
      }
    } finally {
      await firstStore.close();
    }

    const store = await openTestStore(directory, clock);
    try {
      const controller = testController(store, clock);

      let foundRuns = 0;
      const foundHandler: Handler = {
        async run() {
          foundRuns += 1;
          return success("unexpected");
        },
        examine: async () => success(found(5)),
      };
      const foundOutcome = await runChange(
        controller,
        "test.change",
        params,
        context(ids.found),
        foundHandler,
      );
      expect(foundOutcome).toEqual(success(5));
      expect(foundRuns).toBe(0);
      const foundRecord = store.get(OPERATION, [ids.found]);
      expect(foundRecord.found).toBe(true);
      if (foundRecord.found) {
        expect(foundRecord.item.state).toBe("success");
        expect(foundRecord.item.result).toBe(5);
      }

      let absentRuns = 0;
      const absentHandler: Handler = {
        async run() {
          absentRuns += 1;
          return success({ created: true });
        },
        examine: async () => success(ABSENT),
      };
      const absentOutcome = await runChange(
        controller,
        "test.change",
        params,
        context(ids.absent),
        absentHandler,
      );
      expect(absentOutcome).toEqual(success({ created: true }));
      expect(absentRuns).toBe(1);

      let unknownRuns = 0;
      const unknownHandler: Handler = {
        async run() {
          unknownRuns += 1;
          return success("unexpected");
        },
        examine: async () => unknown("bad_answer", "the examination gave no answer"),
      };
      const unknownOutcome = await runChange(
        controller,
        "test.change",
        params,
        context(ids.unknown),
        unknownHandler,
      );
      expect(unknownOutcome.kind).toBe("unknown");
      if (unknownOutcome.kind === "unknown") {
        expect(unknownOutcome.cause).toBe("interrupted");
      }
      expect(unknownRuns).toBe(0);
      const unknownRecord = store.get(OPERATION, [ids.unknown]);
      expect(unknownRecord.found).toBe(true);
      if (unknownRecord.found) {
        expect(unknownRecord.item.state).toBe("not_known");
      }

      const simultaneousId = operationId("8");
      const intended: StoredOperation = {
        id: simultaneousId,
        method: "test.change",
        object: "workspace-1",
        paramsHash: hash,
        state: "intended",
        startedAt: clock.now(),
      };
      const putIntended = await store.put(OPERATION, intended);
      expect(putIntended.kind).toBe("success");
      let releaseSecondExamine = (): void => undefined;
      const secondExamineGate = new Promise<void>((resolve) => {
        releaseSecondExamine = resolve;
      });
      let simultaneousExamines = 0;
      let simultaneousRuns = 0;
      const simultaneousHandler: Handler = {
        async run() {
          simultaneousRuns += 1;
          return success({ created: true });
        },
        async examine() {
          simultaneousExamines += 1;
          if (simultaneousExamines === 1) {
            return success(ABSENT);
          }
          await secondExamineGate;
          return success(ABSENT);
        },
      };
      const firstSimultaneous = runChange(
        controller,
        "test.change",
        params,
        context(simultaneousId),
        simultaneousHandler,
      );
      const secondSimultaneous = runChange(
        controller,
        "test.change",
        params,
        context(simultaneousId),
        simultaneousHandler,
      );
      const firstSimultaneousResult = await firstSimultaneous;
      releaseSecondExamine();
      const secondSimultaneousResult = await secondSimultaneous;
      expect(simultaneousExamines).toBe(1);
      expect(simultaneousRuns).toBe(1);
      expect(firstSimultaneousResult).toEqual(secondSimultaneousResult);
      const simultaneousRecord = store.get(OPERATION, [simultaneousId]);
      expect(simultaneousRecord.found).toBe(true);
      if (simultaneousRecord.found) {
        expect(simultaneousRecord.item.state).toBe("success");
      }
    } finally {
      await store.close();
    }
  });
});

test("API-17: a different method or parameter cannot use the identifier", async () => {
  await withTemporaryStore(async (directory, clock) => {
    const store = await openTestStore(directory, clock);
    try {
      const controller = testController(store, clock);
      const id = operationId("1");
      let calls = 0;
      const handler: Handler = {
        async run() {
          calls += 1;
          return success("done");
        },
      };

      const first = await runChange(
        controller,
        "test.change",
        { id: "w1", value: 1 },
        context(id),
        handler,
      );
      expect(first).toEqual(success("done"));

      const otherMethod = await runChange(
        controller,
        "test.other",
        { id: "w1", value: 1 },
        context(id),
        handler,
      );
      expect(otherMethod.kind).toBe("failure");
      if (otherMethod.kind === "failure") {
        expect(otherMethod.reason).toBe("operation-id-reused");
      }

      const otherParams = await runChange(
        controller,
        "test.change",
        { id: "w1", value: 2 },
        context(id),
        handler,
      );
      expect(otherParams.kind).toBe("failure");
      if (otherParams.kind === "failure") {
        expect(otherParams.reason).toBe("operation-id-reused");
      }

      expect(calls).toBe(1);
    } finally {
      await store.close();
    }
  });
});
