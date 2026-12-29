import { expect, test } from "bun:test";
import { goodReport } from "../../testing/engine-reports";
import { type AuditCheck, auditReport, type EngineReport, parseReport } from "./audit-report";
import type { ContainerRole } from "./container-spec";

const ROLES: readonly ContainerRole[] = ["workspace", "egress", "engine", "helper"];
const ENGINES = ["podman", "docker"] as const;

function reportOf(raw: unknown): EngineReport {
  const parsed = parseReport(raw);
  if (parsed.kind !== "success") {
    throw new Error(parsed.message);
  }
  return parsed.value;
}

function checkOf(role: ContainerRole, raw: unknown, id: string): AuditCheck {
  const check = auditReport(role, reportOf(raw)).find((entry) => entry.id === id);
  if (check === undefined) {
    throw new Error(`the audit has no check ${id}`);
  }
  return check;
}

test("ISO-25: only the value false for Privileged passes", () => {
  for (const role of ROLES) {
    for (const engine of ENGINES) {
      const check = checkOf(role, goodReport(role, engine), "privileged");
      expect(check.state).toBe("ok");
    }
  }

  const trueReport = { ...goodReport("workspace", "podman"), HostConfig: { Privileged: true } };
  expect(checkOf("workspace", trueReport, "privileged").state).toBe("fail");

  const textReport = { ...goodReport("workspace", "podman"), HostConfig: { Privileged: "false" } };
  expect(checkOf("workspace", textReport, "privileged").state).toBe("fail");

  const absentReport = { ...goodReport("workspace", "podman"), HostConfig: {} };
  const absentCheck = checkOf("workspace", absentReport, "privileged");
  expect(absentCheck.state).toBe("fail");
  expect(absentCheck.found).toBe("absent");
});

test("ISO-26: only the user 59000:59000 passes", () => {
  const good = checkOf("workspace", goodReport("workspace", "podman"), "user");
  expect(good.state).toBe("ok");

  for (const user of ["0:0", "", "59000", undefined]) {
    const raw = {
      ...goodReport("workspace", "podman"),
      Config: user === undefined ? {} : { User: user },
    };
    const check = checkOf("workspace", raw, "user");
    expect(check.state).toBe("fail");
    if (user === undefined) {
      expect(check.found).toBe("absent");
    }
  }

  const withoutHostConfig = {
    Name: "manamurl-workspace-test",
    Config: { User: "59000:59000" },
  };
  const parsed = parseReport(withoutHostConfig);
  expect(parsed.kind).toBe("failure");
  if (parsed.kind === "failure") {
    expect(parsed.reason).toBe("bad_report");
  }
});
