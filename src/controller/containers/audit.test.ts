import { expect, test } from "bun:test";
import type { KernelStatus } from "../../shared/kernel-status";
import { failure, found, type Outcome, success, unknown } from "../../shared/outcome";
import { goodReport } from "../../testing/engine-reports";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { TestClock } from "../../testing/test-clock";
import { type AuditResult, createAudit } from "./audit";
import type { KernelReportSource } from "./kernel-report";
import { profileFor } from "./seccomp-profile";
import type { AuditTarget } from "./startup-sequence";

const m: AuditTarget = { name: "m", role: "workspace" };

const GOOD_KERNEL: KernelStatus = {
  capEff: "0000000000000000",
  capBnd: "0000000000000000",
  noNewPrivs: "1",
  seccomp: "2",
};

function ociConfig(mounts: unknown[] = []): string {
  const profile = profileFor("workspace", "x86_64");
  if (profile.kind !== "success") {
    throw new Error(profile.message);
  }
  return JSON.stringify({ linux: { seccomp: profile.value }, mounts });
}

function correctProfileConfig(): string {
  return ociConfig();
}

function workspaceReport(): Record<string, unknown> {
  return { ...goodReport("workspace", "podman"), OCIConfigPath: "/run/config.json" };
}

function goodEngine() {
  return makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(found(workspaceReport()));
    }
    if (call.method === "readHostFile") {
      return success(correctProfileConfig());
    }
    throw new Error(`unexpected engine call ${call.method}`);
  });
}

test("ISO-34: a device mount fails the audit", async () => {
  const engine = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(found(workspaceReport()));
    }
    if (call.method === "readHostFile") {
      return success(
        ociConfig([
          { destination: "/dev/test", type: "bind", source: "/dev/null", options: ["rbind"] },
        ]),
      );
    }
    throw new Error(`unexpected engine call ${call.method}`);
  });
  const recorded: AuditResult[] = [];
  const audit = createAudit({
    engine,
    kernelReport: async () => success(GOOD_KERNEL),
    clock: new TestClock(0),
    record: async (result) => {
      recorded.push(result);
      return success(true);
    },
  });
  const result = await audit([m]);
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("audit_failed");
    expect(result.message).toBe("m: device-mounts");
  }
  expect(recorded).toHaveLength(1);
  const check = recorded[0]?.containers[0]?.checks.find((entry) => entry.id === "device-mounts");
  expect(check?.state).toBe("fail");
  expect(check?.found).toBe("/dev/null /dev/test");
});

test("ISO-36: one kernel value outside the limits fails the audit", async () => {
  const badRecorded: AuditResult[] = [];
  const badAudit = createAudit({
    engine: goodEngine(),
    kernelReport: async () => success({ ...GOOD_KERNEL, capBnd: "0000000000000001" }),
    clock: new TestClock(0),
    record: async (result) => {
      badRecorded.push(result);
      return success(true);
    },
  });
  const badResult = await badAudit([m]);
  expect(badResult.kind).toBe("failure");
  if (badResult.kind === "failure") {
    expect(badResult.reason).toBe("audit_failed");
    expect(badResult.message).toBe("m: kernel-capabilities");
  }
  expect(badRecorded).toHaveLength(1);
  expect(badRecorded[0]?.passed).toBe(false);

  const goodAudit = createAudit({
    engine: goodEngine(),
    kernelReport: async () => success(GOOD_KERNEL),
    clock: new TestClock(0),
    record: async () => success(true),
  });
  const goodResult = await goodAudit([m]);
  expect(goodResult).toEqual(success(true));
});

test("ISO-41: each audit asks for a new kernel report", async () => {
  let auditCalls = 0;
  let kernelCalls = 0;
  const kernelReport: KernelReportSource = async () => {
    kernelCalls += 1;
    expect(auditCalls).toBe(kernelCalls);
    if (kernelCalls === 1) {
      return success(GOOD_KERNEL);
    }
    return success({ ...GOOD_KERNEL, noNewPrivs: "0" });
  };
  const audit = createAudit({
    engine: goodEngine(),
    kernelReport,
    clock: new TestClock(0),
    record: async () => success(true),
  });

  auditCalls += 1;
  const first = await audit([m]);
  expect(first).toEqual(success(true));

  auditCalls += 1;
  const second = await audit([m]);
  expect(second.kind).toBe("failure");
  if (second.kind === "failure") {
    expect(second.reason).toBe("audit_failed");
  }
  expect(kernelCalls).toBe(2);
});

function pendingKernel() {
  let calls = 0;
  const resolvers: ((outcome: Outcome<KernelStatus, string>) => void)[] = [];
  const waiters: { count: number; resolve: () => void }[] = [];
  const kernelReport: KernelReportSource = () =>
    new Promise<Outcome<KernelStatus, string>>((resolve) => {
      calls += 1;
      resolvers.push(resolve);
      for (const waiter of [...waiters]) {
        if (calls >= waiter.count) {
          waiter.resolve();
          waiters.splice(waiters.indexOf(waiter), 1);
        }
      }
    });
  async function waitForCall(count: number): Promise<void> {
    if (calls >= count) {
      return;
    }
    await new Promise<void>((resolve) => {
      waiters.push({ count, resolve });
    });
  }
  function resolve(index: number, outcome: Outcome<KernelStatus, string>): void {
    const entry = resolvers[index];
    if (entry !== undefined) {
      entry(outcome);
    }
  }
  return { kernelReport, waitForCall, resolve };
}

async function flushMicrotasks(): Promise<void> {
  for (let index = 0; index < 20; index++) {
    await Promise.resolve();
  }
}

test("ISO-42: no kernel report in 10 seconds fails the audit", async () => {
  const clock = new TestClock(0);
  const kernel = pendingKernel();
  const recorded: AuditResult[] = [];
  const audit = createAudit({
    engine: goodEngine(),
    kernelReport: kernel.kernelReport,
    clock,
    record: async (result) => {
      recorded.push(result);
      return success(true);
    },
  });

  let firstSettled = false;
  const firstPending = audit([m]).then((result) => {
    firstSettled = true;
    return result;
  });
  await kernel.waitForCall(1);
  clock.advance(9_999);
  await flushMicrotasks();
  expect(firstSettled).toBe(false);
  expect(recorded).toHaveLength(0);

  clock.advance(1);
  const first = await firstPending;
  expect(first.kind).toBe("failure");
  if (first.kind === "failure") {
    expect(first.reason).toBe("audit_failed");
    expect(first.message).toBe("m: kernel-report");
  }
  expect(recorded).toHaveLength(1);
  expect(recorded[0]?.passed).toBe(false);

  kernel.resolve(0, success(GOOD_KERNEL));
  await flushMicrotasks();
  expect(recorded).toHaveLength(1);

  let secondSettled = false;
  const secondPending = audit([m]).then((result) => {
    secondSettled = true;
    return result;
  });
  await kernel.waitForCall(2);
  clock.advance(9_999);
  await flushMicrotasks();
  expect(secondSettled).toBe(false);
  expect(recorded).toHaveLength(1);

  clock.advance(1);
  const second = await secondPending;
  expect(second.kind).toBe("failure");
  if (second.kind === "failure") {
    expect(second.reason).toBe("audit_failed");
    expect(second.message).toBe("m: kernel-report");
  }
  expect(recorded).toHaveLength(2);
  expect(recorded[1]?.passed).toBe(false);

  kernel.resolve(1, success(GOOD_KERNEL));
  await flushMicrotasks();
  expect(recorded).toHaveLength(2);
});

test("ISO-36: an audit without a main container needs its option", async () => {
  const engine = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(
        found({ ...goodReport("egress", "podman"), OCIConfigPath: "/run/config.json" }),
      );
    }
    if (call.method === "readHostFile") {
      const profile = profileFor("egress", "x86_64");
      if (profile.kind !== "success") {
        throw new Error(profile.message);
      }
      return success(JSON.stringify({ linux: { seccomp: profile.value }, mounts: [] }));
    }
    throw new Error(`unexpected engine call ${call.method}`);
  });
  const egress: AuditTarget = { name: "g", role: "egress" };
  const record = async (): Promise<Outcome<true, string>> => success(true);
  const withoutOption = createAudit({
    engine,
    kernelReport: async () => success(GOOD_KERNEL),
    clock: new TestClock(0),
    record,
  });
  const withOption = createAudit({
    engine,
    kernelReport: async () => success(GOOD_KERNEL),
    clock: new TestClock(0),
    record,
    requireWorkspace: false,
  });

  const withoutResult = await withoutOption([egress]);
  expect(withoutResult.kind).toBe("failure");
  if (withoutResult.kind === "failure") {
    expect(withoutResult.reason).toBe("audit_failed");
  }
  expect(await withOption([egress])).toEqual(success(true));

  for (const audit of [withoutOption, withOption]) {
    const emptyResult = await audit([]);
    expect(emptyResult.kind).toBe("failure");
    if (emptyResult.kind === "failure") {
      expect(emptyResult.reason).toBe("audit_failed");
    }
  }
});

test("ISO-36: missing data of each source fails the audit", async () => {
  type Source = "inspect" | "readHostFile" | "kernelReport";
  const sources: readonly Source[] = ["inspect", "readHostFile", "kernelReport"];

  for (const kind of ["unknown", "failure"] as const) {
    for (const source of sources) {
      const outcome: Outcome<never, string> =
        kind === "unknown" ? unknown("timeout", "x") : failure("refused", "x");
      const engine = makeRecordingEngine((call) => {
        if (call.method === "inspect") {
          return source === "inspect" ? outcome : success(found(workspaceReport()));
        }
        if (call.method === "readHostFile") {
          return source === "readHostFile" ? outcome : success(correctProfileConfig());
        }
        throw new Error(`unexpected engine call ${call.method}`);
      });
      const kernelReport: KernelReportSource = async () =>
        source === "kernelReport" ? outcome : success(GOOD_KERNEL);
      const recorded: AuditResult[] = [];
      const audit = createAudit({
        engine,
        kernelReport,
        clock: new TestClock(0),
        record: async (result) => {
          recorded.push(result);
          return success(true);
        },
      });
      const result = await audit([m]);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("audit_failed");
      }
      expect(recorded).toHaveLength(1);
      const entry = recorded[0];
      expect(entry).toBeDefined();
      if (entry !== undefined) {
        expect(entry.passed).toBe(false);
        expect(
          entry.containers.some((container) =>
            container.checks.some((check) => check.found.includes("x")),
          ),
        ).toBe(true);
      }
    }
  }

  const emptyRecorded: AuditResult[] = [];
  const emptyAudit = createAudit({
    engine: goodEngine(),
    kernelReport: async () => success(GOOD_KERNEL),
    clock: new TestClock(0),
    record: async (result) => {
      emptyRecorded.push(result);
      return success(true);
    },
  });
  const emptyResult = await emptyAudit([]);
  expect(emptyResult.kind).toBe("failure");
  if (emptyResult.kind === "failure") {
    expect(emptyResult.reason).toBe("audit_failed");
    expect(emptyResult.message).toBe("the list of containers has no main container");
  }
  expect(emptyRecorded).toHaveLength(1);
  expect(emptyRecorded[0]?.passed).toBe(false);
});
