import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import type { KernelStatus } from "../../shared/kernel-status";
import { realEnvironment } from "../../testing/isolation";
import { TestClock } from "../../testing/test-clock";
import {
  defaultScript,
  type SupervisorScript,
  startTestSupervisor,
  type TestSupervisor,
} from "../../testing/test-supervisor";
import { openHostStream } from "./host-command";
import { requestSupervisorReport } from "./supervisor-report";
import { type LinkStatus, WorkspaceLink } from "./workspace-link";

const INSTANCE = "a".repeat(32);

const STATUS: KernelStatus = {
  capEff: "0000000000000000",
  capBnd: "0000000000000000",
  noNewPrivs: "1",
  seccomp: "2",
};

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

async function withOpenLink(
  script: SupervisorScript,
  run: (link: WorkspaceLink, clock: TestClock) => Promise<void>,
): Promise<void> {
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

test("LNK-43: a report before the request is not used", async () => {
  const script = defaultScript({
    answers: {
      hello: [
        {
          ok: {
            protocol: 1,
            instance: INSTANCE,
            revision: 0,
            supports: [],
            needs: [],
            kernel: STATUS,
          },
        },
      ],
      "supervisor.report": [{ silent: true }],
    },
  });
  await withOpenLink(script, async (link, clock) => {
    const pending = requestSupervisorReport(link);
    clock.advance(10_000);
    const result = await withTimeout(pending, 5000, "the silent report");
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("timeout");
    }
  });
});

test("LNK-43: only the answer to the request is used", async () => {
  const script = defaultScript({
    answers: {
      "supervisor.report": [
        { afterMs: 11_000, ok: { ...STATUS, capEff: "0" } },
        { ok: { ...STATUS, capEff: "1" } },
      ],
    },
  });
  await withOpenLink(script, async (link, clock) => {
    const first = requestSupervisorReport(link);
    clock.advance(10_000);
    const firstResult = await withTimeout(first, 5000, "the first report");
    expect(firstResult.kind).toBe("unknown");

    const second = await withTimeout(requestSupervisorReport(link), 5000, "the second report");
    expect(second.kind).toBe("success");
    if (second.kind === "success") {
      expect(second.value.capEff).toBe("1");
    }
  });
});
