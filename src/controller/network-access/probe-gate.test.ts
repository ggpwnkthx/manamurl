import { expect, test } from "bun:test";
import { ABSENT, failure, found, success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { probeGate } from "./probe-gate";

const NETWORK = "workspace-net";
const GATE = "gate";
const ADDRESS = "10.213.7.18";

function gateReport(overrides?: {
  running?: boolean;
  address?: string;
  status?: string;
}): Record<string, unknown> {
  const running = overrides?.running ?? true;
  return {
    State: {
      Running: running,
      ...(overrides?.status === undefined ? {} : { Status: overrides.status }),
    },
    Config: {
      Env: ['MANAMURL_GATE_RULES={"mode":"public"}'],
      Labels: { "manamurl.workspace": "ws-1" },
    },
    NetworkSettings: {
      Networks: {
        [NETWORK]: { IPAddress: overrides?.address ?? ADDRESS },
      },
    },
  };
}

function inspectEngine(report: unknown) {
  return makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(found(report));
    }
    return failure("refused", `unexpected call ${call.method}`);
  });
}

test("EGR-52: the address must belong to the gate", async () => {
  const wrong = inspectEngine(gateReport({ address: "10.213.7.20" }));
  const wrongResult = await probeGate(wrong, GATE, NETWORK, ADDRESS);
  expect(wrongResult.kind).toBe("failure");
  if (wrongResult.kind === "failure") {
    expect(wrongResult.reason).toBe("no_answer");
    expect(wrongResult.message).toBe("the gate does not have its address");
  }
  expect(wrong.calls.some((call) => call.method === "run")).toBe(false);

  const stopped = inspectEngine(gateReport({ running: false, status: "exited" }));
  const stoppedResult = await probeGate(stopped, GATE, NETWORK, ADDRESS);
  expect(stoppedResult.kind).toBe("failure");
  if (stoppedResult.kind === "failure") {
    expect(stoppedResult.reason).toBe("no_answer");
    expect(stoppedResult.message).toBe("the gate does not run");
  }
  expect(stopped.calls.some((call) => call.method === "run")).toBe(false);

  const absent = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(ABSENT);
    }
    return failure("refused", `unexpected call ${call.method}`);
  });
  const absentResult = await probeGate(absent, GATE, NETWORK, ADDRESS);
  expect(absentResult.kind).toBe("failure");
  if (absentResult.kind === "failure") {
    expect(absentResult.reason).toBe("no_answer");
    expect(absentResult.message).toBe("the gate is absent");
  }
  expect(absent.calls.some((call) => call.method === "run")).toBe(false);

  const lostInspect = makeRecordingEngine(() => unknown("timeout", "the engine did not answer"));
  const lostResult = await probeGate(lostInspect, GATE, NETWORK, ADDRESS);
  expect(lostResult.kind).toBe("unknown");
});

test("EGR-52: a lost answer of the check is not known", async () => {
  const lostRun = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(found(gateReport()));
    }
    return unknown("timeout", "the run did not answer");
  });
  const lostResult = await probeGate(lostRun, GATE, NETWORK, ADDRESS);
  expect(lostResult.kind).toBe("unknown");
  if (lostResult.kind === "unknown") {
    expect(lostResult.cause).toBe("timeout");
    expect(lostResult.message).toBe("the run did not answer");
  }
  expect(lostRun.calls.find((call) => call.method === "run")?.args).toEqual([
    "exec",
    GATE,
    "/opt/manamurl/bin/manamurl",
    "gate-check",
    ADDRESS,
  ]);

  const code125 = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(found(gateReport()));
    }
    return success({ exitCode: 125, stdout: "", stderr: "engine error" });
  });
  const result125 = await probeGate(code125, GATE, NETWORK, ADDRESS);
  expect(result125.kind).toBe("unknown");
  if (result125.kind === "unknown") {
    expect(result125.cause).toBe("no_answer");
    expect(result125.message).toBe("engine error");
  }

  const code1 = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(found(gateReport()));
    }
    return success({ exitCode: 1, stdout: "no answer in 2 seconds", stderr: "" });
  });
  const result1 = await probeGate(code1, GATE, NETWORK, ADDRESS);
  expect(result1.kind).toBe("failure");
  if (result1.kind === "failure") {
    expect(result1.reason).toBe("no_answer");
    expect(result1.message).toBe("no answer in 2 seconds");
  }

  const code0 = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(found(gateReport()));
    }
    return success({ exitCode: 0, stdout: "answers", stderr: "" });
  });
  const result0 = await probeGate(code0, GATE, NETWORK, ADDRESS);
  expect(result0.kind).toBe("success");
});
