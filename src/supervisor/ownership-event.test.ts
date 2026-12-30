import { expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import { systemClock } from "../shared/clock";
import type { Frame } from "../shared/link/frames";
import type { OwnershipRecord } from "../shared/ownership";
import { makeLinkPair } from "../testing/link-pair";

type CapturedEvent = { name: string; data: unknown };

function record(controllerId: string, controllerName: string, revision: number): OwnershipRecord {
  return {
    version: 1,
    controllerId,
    controllerName,
    revision,
    changedAt: revision,
  };
}

function waitForEnd(promise: Promise<void>, text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const cancel = systemClock.after(2000, () => {
      reject(new Error(text));
    });
    void promise.then(
      () => {
        cancel();
        resolve();
      },
      (error: unknown) => {
        cancel();
        reject(error);
      },
    );
  });
}

function capture(pair: Awaited<ReturnType<typeof makeLinkPair>>): {
  events: CapturedEvent[];
  order: string[];
  ended: Promise<void>;
} {
  const events: CapturedEvent[] = [];
  const order: string[] = [];
  const decoder = new TextDecoder();
  pair.filter((frame: Frame, to: "controller" | "supervisor") => {
    if (to === "controller" && frame.kind === 0) {
      const message: unknown = JSON.parse(decoder.decode(frame.payload));
      if (typeof message === "object" && message !== null && "t" in message) {
        const item = message as { t?: unknown; e?: unknown; d?: unknown };
        if (item.t === "evt" && typeof item.e === "string") {
          events.push({ name: item.e, data: item.d });
          order.push("event");
        }
      }
    }
    return frame;
  });
  let resolveEnded: () => void = () => {};
  const ended = new Promise<void>((resolve) => {
    resolveEnded = resolve;
  });
  let endSeen = false;
  pair.link.onStatusChange((status) => {
    if (!endSeen && (status.state === "down" || status.state === "closed")) {
      endSeen = true;
      order.push("end");
      resolveEnded();
    }
  });
  return { events, order, ended };
}

test("STO-50: the link of the earlier owner closes", async () => {
  const pair = await makeLinkPair({ owner: record("a", "A", 1) });
  try {
    const seen = capture(pair);
    await writeFile(pair.ownerFile, JSON.stringify(record("b", "B", 2)), { mode: 0o600 });
    const refused = await pair.link.request("supervisor.log", {});
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.message).toBe("not_owner: b");
    }
    const connected = await pair.connectAs("b");
    expect(connected.kind).toBe("success");
    await waitForEnd(seen.ended, "the first link did not end");
    expect(seen.events).toEqual([
      { name: "ownership", data: { owner: { controllerId: "b", controllerName: "B" } } },
    ]);
    expect(seen.order).toEqual(["event", "end"]);
  } finally {
    await pair.stop();
  }
});

test("STO-50: the link closes also when the new owner does not connect", async () => {
  const pair = await makeLinkPair({ owner: record("a", "A", 1) });
  try {
    const seen = capture(pair);
    await writeFile(pair.ownerFile, JSON.stringify(record("b", "B", 2)), { mode: 0o600 });
    pair.clock.advance(10000);
    await waitForEnd(seen.ended, "the old link did not end");
    expect(seen.events).toEqual([
      { name: "ownership", data: { owner: { controllerId: "b", controllerName: "B" } } },
    ]);
    expect(seen.order).toEqual(["event", "end"]);
    expect(pair.link.status().state).toBe("down");
  } finally {
    await pair.stop();
  }
});
