import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { OPERATION, type StoredOperation } from "../../shared/records/operation";
import { TestClock } from "../../testing/test-clock";
import { runOperation } from "./run-operation";
import { openStore } from "./store";

function operationId(character: string): string {
  return character.repeat(32);
}

async function temporaryDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "manamurl-operation-"));
}

async function openTestStore(directory: string, clock: TestClock, refuseCommit = false) {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: [OPERATION],
    clock,
    ...(refuseCommit ? { faults: { refuseCommit: true } } : {}),
  });
  if (opened.kind !== "success") {
    throw new Error(`store did not open: ${opened.kind}`);
  }
  return opened.value;
}

test("the intention is stored before the action", async () => {
  const directory = await temporaryDirectory();
  const clock = new TestClock(1000);
  const store = await openTestStore(directory, clock);
  try {
    const id = operationId("a");
    let stateInside: StoredOperation["state"] | undefined;
    const result = await runOperation(
      store,
      clock,
      { id, method: "start", object: "workspace", paramsHash: "hash-a" },
      async () => {
        const current = store.get(OPERATION, [id]);
        if (current.found) {
          stateInside = current.item.state;
        }
        return success({ answer: 42 });
      },
    );

    expect(stateInside).toBe("intended");
    expect(result).toEqual(success({ answer: 42 }));
    const stored = store.get(OPERATION, [id]);
    expect(stored.found).toBe(true);
    if (stored.found) {
      expect(stored.item.state).toBe("success");
      expect(stored.item.result).toEqual({ answer: 42 });
    }
  } finally {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("a repeat has no second effect", async () => {
  const directory = await temporaryDirectory();
  const clock = new TestClock(2000);
  let calls = 0;
  const action = async (): Promise<Outcome<string>> => {
    calls += 1;
    return success("done");
  };
  const request = {
    id: operationId("b"),
    method: "start",
    object: "workspace",
    paramsHash: "hash-b",
  };
  let first: Outcome<string>;
  let second: Outcome<string>;
  let third: Outcome<string>;
  const firstStore = await openTestStore(directory, clock);
  try {
    const firstPromise = runOperation(firstStore, clock, request, action);
    const secondPromise = runOperation(firstStore, clock, request, action);
    [first, second] = await Promise.all([firstPromise, secondPromise]);
  } finally {
    await firstStore.close();
  }
  try {
    const secondStore = await openTestStore(directory, clock);
    try {
      third = await runOperation(secondStore, clock, request, action);
    } finally {
      await secondStore.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  expect(calls).toBe(1);
  expect(second).toEqual(first);
  expect(third).toEqual(first);
});

test("each outcome is stored and comes back", async () => {
  const directory = await temporaryDirectory();
  const clock = new TestClock(3000);
  const store = await openTestStore(directory, clock);
  try {
    const refusedRequest = {
      id: operationId("c"),
      method: "remove",
      object: "workspace",
      paramsHash: "hash-c",
    };
    const refused = await runOperation(store, clock, refusedRequest, async () =>
      failure("refused", "m", "x"),
    );
    const refusedAgain = await runOperation(store, clock, refusedRequest, async () =>
      success("unexpected"),
    );
    expect(refused).toEqual(failure("refused", "m", "x"));
    expect(refusedAgain).toEqual(refused);

    const timeoutRequest = {
      id: operationId("d"),
      method: "remove",
      object: "workspace",
      paramsHash: "hash-d",
    };
    const timedOut = await runOperation(store, clock, timeoutRequest, async () =>
      unknown("timeout", "m"),
    );
    const timedOutAgain = await runOperation(store, clock, timeoutRequest, async () =>
      success("unexpected"),
    );
    expect(timedOut).toEqual(unknown("timeout", "m"));
    expect(timedOutAgain).toEqual(timedOut);
  } finally {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("an open intention after a restart is not known", async () => {
  const directory = await temporaryDirectory();
  const clock = new TestClock(4000);
  const id = operationId("e");
  const request = {
    id,
    method: "start",
    object: "workspace",
    paramsHash: "hash-e",
  };
  const firstStore = await openTestStore(directory, clock);
  try {
    const record: StoredOperation = {
      id,
      method: "start",
      object: "workspace",
      paramsHash: "hash-e",
      state: "intended",
      startedAt: 3500,
    };
    const written = await firstStore.put(OPERATION, record);
    expect(written.kind).toBe("success");
  } finally {
    await firstStore.close();
  }
  let calls = 0;
  const result = await (async () => {
    const secondStore = await openTestStore(directory, clock);
    try {
      return await runOperation(secondStore, clock, request, async () => {
        calls += 1;
        return success("done");
      });
    } finally {
      await secondStore.close();
      await rm(directory, { recursive: true, force: true });
    }
  })();

  expect(calls).toBe(0);
  expect(result).toEqual(unknown("interrupted", "the controller stopped during the operation"));
});

test("a reused identifier is refused", async () => {
  const directory = await temporaryDirectory();
  const clock = new TestClock(5000);
  const store = await openTestStore(directory, clock);
  try {
    const id = operationId("f");
    let calls = 0;
    const first = await runOperation(
      store,
      clock,
      { id, method: "start", object: "workspace", paramsHash: "hash-f" },
      async () => {
        calls += 1;
        return success("done");
      },
    );
    expect(first).toEqual(success("done"));
    const reused = await runOperation(
      store,
      clock,
      { id, method: "stop", object: "workspace", paramsHash: "hash-f" },
      async () => {
        calls += 1;
        return success("unexpected");
      },
    );
    expect(reused).toEqual(
      failure("operation_id_reused", "the operation identifier belongs to a different operation"),
    );
    expect(calls).toBe(1);
  } finally {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("a failed intention write stops the action", async () => {
  const directory = await temporaryDirectory();
  const clock = new TestClock(6000);
  const store = await openTestStore(directory, clock, true);
  try {
    let calls = 0;
    const result = await runOperation(
      store,
      clock,
      {
        id: operationId("1"),
        method: "start",
        object: "workspace",
        paramsHash: "hash-1",
      },
      async () => {
        calls += 1;
        return success("done");
      },
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("not_writable");
    }
    expect(calls).toBe(0);
  } finally {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
