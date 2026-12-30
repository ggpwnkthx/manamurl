import { expect, test } from "bun:test";
import type { StateEvent, TerminalDetails } from "../shared/link/schemas";
import { type Outcome, success, unknown } from "../shared/outcome";
import { TestClock } from "../testing/test-clock";
import { StateEvents } from "./state-events";
import { parseListeners, SupervisorStatus } from "./status";

const INSTANCE = "0123456789abcdef0123456789abcdef";

type Notification = {
  readonly event: string;
  readonly data: StateEvent;
};

async function flush(): Promise<void> {
  for (let index = 0; index < 10; index++) {
    await Promise.resolve();
  }
}

const HEAD =
  "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode";

test("CMP-7: only a change gives an event", async () => {
  const clock = new TestClock(0);
  const reads: Outcome<number[], string>[] = [
    success([80]),
    success([80]),
    success([80, 8080]),
    unknown("bad_answer", "not known"),
    success([8080]),
  ];
  let readIndex = 0;
  const notifications: Notification[] = [];
  const status = new SupervisorStatus({
    clock,
    terminals: () => [],
    readPorts: async () => {
      const next = reads[readIndex];
      readIndex += 1;
      return next ?? success([]);
    },
  });
  status.onStart(
    new StateEvents(INSTANCE, (event, data) => {
      notifications.push({ event, data });
    }),
  );

  try {
    status.start();
    await flush();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toEqual({
      event: "ports",
      data: {
        instance: INSTANCE,
        revision: 1,
        changes: { set: { "80": true }, removed: [] },
      },
    });

    clock.advance(2000);
    await flush();
    expect(notifications).toHaveLength(1);

    clock.advance(2000);
    await flush();
    expect(notifications).toHaveLength(2);
    expect(notifications[1]).toEqual({
      event: "ports",
      data: {
        instance: INSTANCE,
        revision: 2,
        changes: { set: { "8080": true }, removed: [] },
      },
    });

    clock.advance(2000);
    await flush();
    expect(notifications).toHaveLength(2);

    clock.advance(2000);
    await flush();
    expect(notifications).toHaveLength(3);
    expect(notifications[2]).toEqual({
      event: "ports",
      data: {
        instance: INSTANCE,
        revision: 3,
        changes: { set: {}, removed: ["80"] },
      },
    });
  } finally {
    status.stop();
  }
});

test("CMP-7: a terminal gives an event at its start and its end", () => {
  const clock = new TestClock(0);
  let current: TerminalDetails[] = [];
  const notifications: Notification[] = [];
  const status = new SupervisorStatus({
    clock,
    terminals: () => current,
    readPorts: async () => success([]),
  });
  status.onStart(
    new StateEvents(INSTANCE, (event, data) => {
      notifications.push({ event, data });
    }),
  );

  current = [
    { terminal: "t", generation: 1, cols: 80, rows: 24, state: "running", exitCode: null },
  ];
  status.terminalsChanged();
  expect(notifications).toHaveLength(1);
  expect(notifications[0]).toEqual({
    event: "terminals",
    data: {
      instance: INSTANCE,
      revision: 1,
      changes: {
        set: {
          t: { terminal: "t", generation: 1, cols: 80, rows: 24, state: "running", exitCode: null },
        },
        removed: [],
      },
    },
  });

  current = [{ terminal: "t", generation: 1, cols: 80, rows: 24, state: "ended", exitCode: 0 }];
  status.terminalsChanged();
  expect(notifications).toHaveLength(2);
  expect(notifications[1]).toEqual({
    event: "terminals",
    data: {
      instance: INSTANCE,
      revision: 2,
      changes: {
        set: {
          t: { terminal: "t", generation: 1, cols: 80, rows: 24, state: "ended", exitCode: 0 },
        },
        removed: [],
      },
    },
  });

  current = [];
  status.terminalsChanged();
  expect(notifications).toHaveLength(3);
  expect(notifications[2]).toEqual({
    event: "terminals",
    data: {
      instance: INSTANCE,
      revision: 3,
      changes: { set: {}, removed: ["t"] },
    },
  });

  expect(status.hello()).toEqual({
    revision: 3,
    terminals: [],
    ports: "not_known",
  });
});

test("CMP-7: the port table gives the listeners", () => {
  const tcp = [
    HEAD,
    "   0: 0100007F:0016 00000000:0000 0A 00000000:00000000 00:00000000 00000000 0 0 100 1",
    "   1: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000 0 0 101 1",
    "   2: 0100007F:1234 0100007F:9999 01 00000000:00000000 00:00000000 00000000 0 0 102 1",
  ].join("\n");
  const tcp6 = [
    HEAD,
    "   0: 00000000000000000000000000000000:1F90 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000 0 0 103 1",
  ].join("\n");

  const result = parseListeners(tcp, tcp6);
  expect(result).toEqual(success([22, 8080]));

  const empty = parseListeners("", "");
  expect(empty.kind).toBe("failure");
  if (empty.kind === "failure") {
    expect(empty.reason).toBe("bad_table");
    expect(empty.message).toBe("the port table has no head line");
  }
});
