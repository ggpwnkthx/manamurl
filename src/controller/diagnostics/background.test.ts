import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure, success } from "../../shared/outcome";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { runBackgroundTask } from "./background";
import { createLogger, type Logger } from "./logger";
import { createProblems, type Problems } from "./problems";
import { readLogEntries } from "./read-log";
import { createSecretRegistry } from "./redact";

function context(directory: string): {
  logger: Logger;
  problems: Problems;
  ids: SequenceIdSource;
} {
  const clock = new TestClock(1000);
  const logger = createLogger({
    file: join(directory, "controller.log"),
    component: "controller",
    clock,
    registry: createSecretRegistry(),
    onLogFailure: () => {},
  });
  return { logger, problems: createProblems(clock), ids: new SequenceIdSource() };
}

describe("runBackgroundTask", () => {
  test("DGN-41: a failed task is logged and others continue", async () => {
    const directory = mkdtempSync(join(tmpdir(), "manamurl-background-"));
    try {
      const { logger, problems, ids } = context(directory);
      let renewCount = 0;

      await runBackgroundTask({ logger, problems, ids }, "check", async () => {
        throw new Error("boom");
      });
      await runBackgroundTask({ logger, problems, ids }, "renew", async () => {
        renewCount += 1;
        return success(true);
      });

      expect(renewCount).toBe(1);
      const { entries } = readLogEntries(directory, {});
      const failures = entries.filter((entry) => entry.event === "error.outside_request");
      expect(failures).toHaveLength(1);
      expect(failures[0]?.message).toContain("check");
      expect(failures[0]?.cause).toContain("boom");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("DGN-42: ten failed runs tell the person once", async () => {
    const directory = mkdtempSync(join(tmpdir(), "manamurl-background-"));
    try {
      const { logger, problems, ids } = context(directory);
      const events: string[] = [];
      problems.onChange((event) => {
        events.push(event.kind);
      });

      for (let run = 0; run < 10; run++) {
        await runBackgroundTask({ logger, problems, ids }, "check", async () => {
          throw new Error("boom");
        });
      }
      for (let run = 0; run < 10; run++) {
        await runBackgroundTask({ logger, problems, ids }, "renew", async () =>
          failure("refused", "the service refused"),
        );
      }

      expect(events.filter((kind) => kind === "raised")).toHaveLength(2);
      expect(events.filter((kind) => kind === "changed")).toHaveLength(0);
      const present = problems.present();
      const renewal = present.find((problem) => problem.key === "task:renew");
      expect(renewal?.error.cause).toBe("the service refused");
      for (const problem of present) {
        expect(problem.error.next.startsWith('Run "manamurl logs"')).toBe(true);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("DGN-42: a success ends the problem", async () => {
    const directory = mkdtempSync(join(tmpdir(), "manamurl-background-"));
    try {
      const { logger, problems, ids } = context(directory);

      await runBackgroundTask({ logger, problems, ids }, "check", async () => {
        throw new Error("boom");
      });
      expect(problems.present().some((problem) => problem.key === "task:check")).toBe(true);

      await runBackgroundTask({ logger, problems, ids }, "check", async () => success(true));
      expect(problems.present().some((problem) => problem.key === "task:check")).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
