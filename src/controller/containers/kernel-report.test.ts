import { expect, test } from "bun:test";
import type { KernelStatus } from "../../shared/kernel-status";
import { failure, success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import type { AuditCheck } from "./audit-report";
import { auditKernel, execKernelReport } from "./kernel-report";

const GOOD_STATUS: KernelStatus = {
  capEff: "0000000000000000",
  capBnd: "0000000000000000",
  noNewPrivs: "1",
  seccomp: "2",
};

function failedChecks(status: KernelStatus): string[] {
  return auditKernel(status)
    .filter((check) => check.state === "fail")
    .map((check) => check.id);
}

test("ISO-37 ISO-38 ISO-39: each value outside the limits is refused", () => {
  const goodChecks = auditKernel(GOOD_STATUS);
  expect(goodChecks.every((check: AuditCheck) => check.state === "ok")).toBe(true);
  expect(goodChecks.map((check) => check.id)).toEqual([
    "kernel-capabilities",
    "kernel-no-new-privileges",
    "kernel-seccomp",
  ]);

  expect(failedChecks({ ...GOOD_STATUS, capEff: "0000000000000001" })).toEqual([
    "kernel-capabilities",
  ]);
  expect(failedChecks({ ...GOOD_STATUS, capBnd: "0000000000000001" })).toEqual([
    "kernel-capabilities",
  ]);
  expect(failedChecks({ ...GOOD_STATUS, capEff: "" })).toEqual(["kernel-capabilities"]);
  expect(failedChecks({ ...GOOD_STATUS, capBnd: "" })).toEqual(["kernel-capabilities"]);
  expect(failedChecks({ ...GOOD_STATUS, noNewPrivs: "0" })).toEqual(["kernel-no-new-privileges"]);
  expect(failedChecks({ ...GOOD_STATUS, seccomp: "0" })).toEqual(["kernel-seccomp"]);
  expect(failedChecks({ ...GOOD_STATUS, seccomp: "1" })).toEqual(["kernel-seccomp"]);
});

test("ISO-35: a status that nobody can read is not known", async () => {
  const expectedArgs = ["exec", "manamurl-test", "cat", "/proc/1/status"];

  const silentEngine = makeRecordingEngine(() => unknown("timeout", "the engine did not answer"));
  const silent = await execKernelReport(silentEngine)("manamurl-test");
  expect(silent).toEqual(unknown("timeout", "the engine did not answer"));
  expect(silentEngine.calls).toEqual([{ method: "run", args: expectedArgs }]);

  const failingEngine = makeRecordingEngine(() =>
    success({ exitCode: 1, stdout: "", stderr: "cat: /proc/1/status: Permission denied" }),
  );
  const failed = await execKernelReport(failingEngine)("manamurl-test");
  expect(failed).toEqual(
    unknown(
      "no_answer",
      "the kernel status could not be read",
      "cat: /proc/1/status: Permission denied",
    ),
  );
  expect(failingEngine.calls).toEqual([{ method: "run", args: expectedArgs }]);

  const badEngine = makeRecordingEngine(() => success({ exitCode: 0, stdout: "x", stderr: "" }));
  const bad = await execKernelReport(badEngine)("manamurl-test");
  expect(bad).toEqual(failure("bad_status", "the kernel status has no CapEff line"));
  expect(badEngine.calls).toEqual([{ method: "run", args: expectedArgs }]);
});
