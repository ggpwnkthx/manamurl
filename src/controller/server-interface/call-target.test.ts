import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { defineMethod } from "../../shared/api/method";
import { success } from "../../shared/outcome";
import { OPERATION } from "../../shared/records/operation";
import { TestClock } from "../../testing/test-clock";
import type { Controller } from "../components/start-controller";
import { openStore, type Store } from "../store/store";
import { createCallTarget, type Handler } from "./call-target";

defineMethod({
  name: "test.call-target-read",
  class: "read",
  params: z.unknown(),
  result: z.unknown(),
  what: "The test read failed.",
});

defineMethod({
  name: "test.call-target-record",
  class: "record",
  params: z.unknown(),
  result: z.unknown(),
  what: "The test record failed.",
});

function testController(store: Store, clock: TestClock): Controller {
  return { store, clock } as unknown as Controller;
}

test("API-16: a read needs no operation identifier", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-call-target-"));
  try {
    const clock = new TestClock(1000);
    const opened = await openStore({
      stateDirectory: directory,
      kinds: [OPERATION],
      clock,
    });
    if (opened.kind !== "success") {
      throw new Error(`store did not open: ${opened.message}`);
    }
    const store = opened.value;
    try {
      const controller = testController(store, clock);
      let readRuns = 0;
      const readHandler: Handler = {
        async run() {
          readRuns += 1;
          return success({ number: readRuns });
        },
      };
      const recordHandler: Handler = {
        async run() {
          return success("recorded");
        },
      };
      const handlers = new Map<string, Handler>([
        ["test.call-target-read", readHandler],
        ["test.call-target-record", recordHandler],
      ]);
      const target = createCallTarget(controller, handlers);
      const callContext = { request: "request-1", client: "client-1" };

      const first = await target.call("test.call-target-read", {}, callContext);
      const second = await target.call("test.call-target-read", {}, callContext);
      expect(first).toEqual(success({ number: 1 }));
      expect(second).toEqual(success({ number: 2 }));
      expect(readRuns).toBe(2);
      expect(store.list(OPERATION).length).toBe(0);

      const record = await target.call("test.call-target-record", {}, callContext);
      expect(record.kind).toBe("failure");
      if (record.kind === "failure") {
        expect(record.reason).toBe("operation-id-absent");
      }
    } finally {
      await store.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
