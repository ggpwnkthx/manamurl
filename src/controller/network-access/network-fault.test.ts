import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { ABSENT, failure, found, success, unknown } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import { checkRoute, repairGate, updateNetworkFault } from "./network-fault";

const WORKSPACE_ID = "bbbbbbbbbb";
const PROJECT_ID = "aaaaaaaaaa";
const NETWORK = "manamurl-bbbbbbbbbb";
const GATE = "manamurl-bbbbbbbbbb-gate";
const ADDRESS = "10.213.7.18";

async function requireStore(directory: string, clock: TestClock): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock,
  });
  if (opened.kind !== "success") {
    throw new Bug(`the store did not open: ${opened.kind}`);
  }
  return opened.value;
}

function workspace(id: string, networkFault?: { cause: string; at: number }): WorkspaceRecord {
  return {
    id,
    name: "demo-workspace",
    projectId: PROJECT_ID,
    hostId: "local",
    state: "running",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "0123456789abcdef0123456789abcdef01234567",
    startSettings: {},
    archived: false,
    pinned: false,
    ...(networkFault === undefined ? {} : { networkFault }),
  };
}

function gateReport(overrides?: {
  running?: boolean;
  address?: string | undefined;
  labels?: Record<string, string>;
}): Record<string, unknown> {
  const running = overrides?.running ?? true;
  const address = "address" in (overrides ?? {}) ? overrides?.address : ADDRESS;
  return {
    State: { Running: running },
    Config: {
      Env: ['MANAMURL_GATE_RULES={"mode":"public"}'],
      Labels: overrides?.labels ?? { "manamurl.workspace": WORKSPACE_ID },
    },
    NetworkSettings: {
      Networks: {
        [NETWORK]: { IPAddress: address },
      },
    },
  };
}

function input() {
  return { gate: GATE, network: NETWORK, address: ADDRESS };
}

test("EGR-44: a fault does not change the stored state", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-network-fault-"));
  const store = await requireStore(directory, new TestClock(1_000));
  try {
    const record = workspace(WORKSPACE_ID);
    expect((await store.put(workspaceKind, record)).kind).toBe("success");

    const causes = [
      "the gate is absent",
      "the gate does not run",
      "the gate does not have its address",
      "the proxy of the gate does not answer",
    ];
    const answers = [
      (call: { method: string }) =>
        call.method === "inspect"
          ? success(ABSENT)
          : failure("refused", `unexpected ${call.method}`),
      (call: { method: string }) =>
        call.method === "inspect"
          ? success(found(gateReport({ running: false })))
          : failure("refused", `unexpected ${call.method}`),
      (call: { method: string }) =>
        call.method === "inspect"
          ? success(found(gateReport({ address: "10.213.7.20" })))
          : failure("refused", `unexpected ${call.method}`),
      (call: { method: string }) => {
        if (call.method === "inspect") {
          return success(found(gateReport()));
        }
        if (call.method === "run") {
          return success({ exitCode: 1, stdout: "no answer in 2 seconds", stderr: "" });
        }
        return failure("refused", `unexpected ${call.method}`);
      },
    ];

    for (let index = 0; index < causes.length; index++) {
      const expected = causes[index];
      const answer = answers[index];
      if (expected === undefined || answer === undefined) {
        throw new Bug("the cause table is incomplete");
      }
      const engine = makeRecordingEngine(answer);
      const route = await checkRoute(engine, input());
      expect(route).toEqual(success({ fault: true, cause: expected }));

      const updated = await updateNetworkFault(store, WORKSPACE_ID, route);
      expect(updated.kind).toBe("success");
      const stored = store.get(workspaceKind, [WORKSPACE_ID]);
      expect(stored.found).toBe(true);
      if (stored.found) {
        expect(stored.item.state).toBe("running");
        expect(stored.item.networkFault?.cause).toBe(expected);
        expect(typeof stored.item.networkFault?.at).toBe("number");
      }
    }

    const healthy = makeRecordingEngine((call) => {
      if (call.method === "inspect") {
        return success(found(gateReport()));
      }
      if (call.method === "run") {
        return success({ exitCode: 0, stdout: "", stderr: "" });
      }
      return failure("refused", `unexpected ${call.method}`);
    });
    const clearRoute = await checkRoute(healthy, input());
    expect(clearRoute).toEqual(success({ fault: false }));
    const cleared = await updateNetworkFault(store, WORKSPACE_ID, clearRoute);
    expect(cleared.kind).toBe("success");
    const afterClear = store.get(workspaceKind, [WORKSPACE_ID]);
    expect(afterClear.found).toBe(true);
    if (afterClear.found) {
      expect(afterClear.item.state).toBe("running");
      expect("networkFault" in afterClear.item).toBe(false);
    }

    const absent = await updateNetworkFault(store, "cccccccccc", clearRoute);
    expect(absent.kind).toBe("failure");
    if (absent.kind === "failure") {
      expect(absent.reason).toBe("absent");
      expect(absent.message).toBe("there is no workspace cccccccccc");
    }

    const gateInput = {
      name: GATE,
      network: NETWORK,
      subnet: "10.213.7.16/28",
      offset: 2,
      image: "localhost/manamurl-test:helper",
      rules: { mode: "public" as const },
      labels: { "manamurl.workspace": WORKSPACE_ID },
    };
    const foreignLabels = { "manamurl.workspace": "other12345" };
    const stoppedForeign = makeRecordingEngine((call) => {
      if (call.method === "inspect") {
        return success(found(gateReport({ running: false, labels: foreignLabels })));
      }
      return failure("refused", `unexpected ${call.method}`);
    });
    const stoppedResult = await repairGate(stoppedForeign, gateInput);
    expect(stoppedResult).toEqual(
      failure(
        "name_in_use",
        `${GATE}: a container with this name belongs to a different workspace`,
      ),
    );
    expect(
      stoppedForeign.calls.some((call) => call.method === "change" && call.args[0] === "start"),
    ).toBe(false);

    const runningForeign = makeRecordingEngine((call) => {
      if (call.method === "inspect") {
        return success(found(gateReport({ running: true, labels: foreignLabels })));
      }
      return failure("refused", `unexpected ${call.method}`);
    });
    const runningResult = await repairGate(runningForeign, gateInput);
    expect(runningResult).toEqual(
      failure(
        "name_in_use",
        `${GATE}: a container with this name belongs to a different workspace`,
      ),
    );
  } finally {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("EGR-44: an unknown read keeps the earlier value", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-network-fault-"));
  const store = await requireStore(directory, new TestClock(1_000));
  try {
    const withFaultId = "dddddddddd";
    const withoutFaultId = "eeeeeeeeee";
    const withFault = workspace(withFaultId, { cause: "the gate does not run", at: 123 });
    const withoutFault = workspace(withoutFaultId);
    expect((await store.put(workspaceKind, withFault)).kind).toBe("success");
    expect((await store.put(workspaceKind, withoutFault)).kind).toBe("success");

    const engine = makeRecordingEngine(() => unknown("timeout", "the engine did not answer"));
    const route = await checkRoute(engine, input());
    expect(route.kind).toBe("unknown");

    const first = await updateNetworkFault(store, withFaultId, route);
    expect(first.kind).toBe("success");
    expect(store.get(workspaceKind, [withFaultId])).toEqual({
      found: true,
      item: withFault,
    });

    const second = await updateNetworkFault(store, withoutFaultId, route);
    expect(second.kind).toBe("success");
    expect(store.get(workspaceKind, [withoutFaultId])).toEqual({
      found: true,
      item: withoutFault,
    });
  } finally {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
