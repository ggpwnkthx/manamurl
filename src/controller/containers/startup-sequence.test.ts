import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import { ABSENT, failure, type Outcome, success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { createAudit } from "./audit";
import { type AuditTarget, runStartup, type StartupStages } from "./startup-sequence";

const m: AuditTarget = { name: "m", role: "workspace" };
const g: AuditTarget = { name: "g", role: "egress" };
const e: AuditTarget = { name: "e", role: "engine" };

function orderedStages(events: string[], withNestedEngine: boolean): StartupStages {
  return {
    create: async () => {
      events.push("create");
      return success([m, g]);
    },
    audit: async (targets) => {
      events.push(`audit ${targets.map((target) => target.name).join(" ")}`);
      return success(true);
    },
    checkout: async () => {
      events.push("checkout");
      return success(true);
    },
    ...(withNestedEngine
      ? {
          startNestedEngine: async () => {
            events.push("engine");
            return success([e]);
          },
        }
      : {}),
    startAgent: async () => {
      events.push("agent");
      return success(true);
    },
  };
}

test("ISO-21 ISO-22: the audits are at their places", async () => {
  const withNested = ["create", "audit m g", "checkout", "engine", "audit m g e", "agent"];
  const withNestedEvents: string[] = [];
  const withNestedResult = await runStartup(orderedStages(withNestedEvents, true));
  expect(withNestedResult.kind).toBe("success");
  expect(withNestedEvents).toEqual(withNested);

  const withoutNested = ["create", "audit m g", "checkout", "agent"];
  const withoutNestedEvents: string[] = [];
  const withoutNestedResult = await runStartup(orderedStages(withoutNestedEvents, false));
  expect(withoutNestedResult.kind).toBe("success");
  expect(withoutNestedEvents).toEqual(withoutNested);
});

test("ISO-23: a failed or unknown audit starts no agent", async () => {
  const cases: {
    auditIndex: number;
    answer: Outcome<true, "audit_failed">;
  }[] = [
    { auditIndex: 1, answer: failure("audit_failed", "x") },
    { auditIndex: 1, answer: unknown("timeout", "x") },
    { auditIndex: 2, answer: failure("audit_failed", "x") },
    { auditIndex: 2, answer: unknown("timeout", "x") },
  ];
  for (const entry of cases) {
    const events: string[] = [];
    let auditCalls = 0;
    const stages: StartupStages = {
      create: async () => {
        events.push("create");
        return success([m, g]);
      },
      audit: async (targets) => {
        auditCalls += 1;
        events.push(`audit ${targets.map((target) => target.name).join(" ")}`);
        if (auditCalls === entry.auditIndex) {
          return entry.answer;
        }
        return success(true);
      },
      checkout: async () => {
        events.push("checkout");
        return success(true);
      },
      startNestedEngine: async () => {
        events.push("engine");
        return success([e]);
      },
      startAgent: async () => {
        events.push("agent");
        return success(true);
      },
    };
    const result = await runStartup(stages);
    expect(result).toEqual(entry.answer);
    expect(events).not.toContain("agent");
    if (entry.auditIndex === 1) {
      expect(events).not.toContain("checkout");
      expect(events).not.toContain("engine");
    }
  }
});

test("ISO-24: an absent container fails the audit", async () => {
  for (const target of [m, g]) {
    const engine = makeRecordingEngine((call) => {
      if (
        call.method === "inspect" &&
        call.args[0] === "container" &&
        call.args[1] === target.name
      ) {
        return success(ABSENT);
      }
      return failure("unexpected", "unexpected engine call");
    });
    const audit = createAudit({
      engine,
      kernelReport: async () =>
        success({
          capEff: "0000000000000000",
          capBnd: "0000000000000000",
          noNewPrivs: "1",
          seccomp: "2",
        }),
      clock: systemClock,
      record: async () => success(true),
    });
    const result = await audit([target]);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("audit_failed");
    }
    expect(engine.calls).toHaveLength(1);
  }

  let auditCalled = false;
  let agentCalled = false;
  const result = await runStartup({
    create: async () => success([]),
    audit: async () => {
      auditCalled = true;
      return success(true);
    },
    checkout: async () => success(true),
    startAgent: async () => {
      agentCalled = true;
      return success(true);
    },
  });
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("audit_failed");
  }
  expect(auditCalled).toBe(false);
  expect(agentCalled).toBe(false);
});
