import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import type { KernelStatus } from "../../shared/kernel-status";
import { failure, success, unknown } from "../../shared/outcome";
import { realEnvironment } from "../../testing/isolation";
import { TestClock } from "../../testing/test-clock";
import {
  defaultScript,
  type ScriptedAnswer,
  type SupervisorScript,
  startTestSupervisor,
  type TestSupervisor,
} from "../../testing/test-supervisor";
import { openHostStream } from "../transport/host-command";
import { type LinkStatus, WorkspaceLink } from "../transport/workspace-link";
import type { AuditCheck } from "./audit-report";
import { auditKernel, linkKernelReport } from "./kernel-report";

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

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cancel = systemClock.after(ms, () => {
      reject(new Error(`${label} did not finish in ${ms} ms`));
    });
    promise.then(
      (value) => {
        cancel();
        resolve(value);
      },
      (error: unknown) => {
        cancel();
        reject(error);
      },
    );
  });
}

type Scripted = {
  readonly answer: ScriptedAnswer;
  run(link: WorkspaceLink, clock: TestClock): Promise<void>;
};

async function withOpenLink(script: SupervisorScript, run: Scripted["run"]): Promise<void> {
  const clock = new TestClock(0);
  const supervisor: TestSupervisor = await startTestSupervisor(script);
  let resolveOpen: ((status: LinkStatus) => void) | undefined;
  const opened = new Promise<LinkStatus>((resolve) => {
    resolveOpen = resolve;
  });
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
    clock,
    onStatus(status) {
      if (status.state === "open") {
        resolveOpen?.(status);
      }
    },
  });
  try {
    link.start();
    await withTimeout(opened, 5000, "the open link");
    await run(link, clock);
  } finally {
    link.close();
    await supervisor.stop();
  }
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
  const answers: readonly ScriptedAnswer[] = [{ silent: true }, { exit: 1 }, { raw: "00000004" }];
  for (const answer of answers) {
    const script = defaultScript({ answers: { "supervisor.report": [answer] } });
    await withOpenLink(script, async (link, clock) => {
      const report = linkKernelReport(link);
      const pending = report("manamurl-test");
      if ("silent" in answer) {
        clock.advance(10_000);
      }
      const result = await withTimeout(pending, 5000, "the unreadable kernel report");
      expect(result.kind).toBe("unknown");
    });
  }
});

test("ISO-35 LNK-3: the audit gets the data of the catalog or fails", async () => {
  await withOpenLink(defaultScript(), async (link, clock) => {
    const result = await linkKernelReport(link)("manamurl-test");
    expect(result).toEqual(success(GOOD_STATUS));
    expect(clock.now()).toBe(0);
  });

  const missingCapBnd = defaultScript({
    answers: {
      "supervisor.report": [
        {
          ok: {
            capEff: "0000000000000000",
            noNewPrivs: "1",
            seccomp: "2",
          },
        },
      ],
    },
  });
  await withOpenLink(missingCapBnd, async (link) => {
    const result = await linkKernelReport(link)("manamurl-test");
    expect(result).toEqual(
      unknown("bad_answer", "the answer does not have the fields of its operation"),
    );
  });

  const refused = defaultScript({ answers: { "supervisor.report": [{ error: "x" }] } });
  await withOpenLink(refused, async (link) => {
    const result = await linkKernelReport(link)("manamurl-test");
    expect(result).toEqual(failure("refused", "x"));
  });

  const silent = defaultScript({ answers: { "supervisor.report": [{ silent: true }] } });
  await withOpenLink(silent, async (link, clock) => {
    const pending = linkKernelReport(link)("manamurl-test");
    clock.advance(10_000);
    const result = await withTimeout(pending, 5000, "the silent kernel report");
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("timeout");
    }
  });
});
