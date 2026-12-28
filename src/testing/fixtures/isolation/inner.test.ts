import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("a git repository makes a commit with the isolated home", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-inner-"));
  try {
    const init = Bun.spawn(["git", "init", directory], {
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await init.exited).toBe(0);
    writeFileSync(join(directory, "file.txt"), "content\n");
    const add = Bun.spawn(["git", "-C", directory, "add", "file.txt"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await add.exited).toBe(0);
    const commit = Bun.spawn(
      [
        "git",
        "-C",
        directory,
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "commit",
        "-m",
        "commit in a temporary repository",
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    expect(await commit.exited).toBe(0);
    const reportPath = process.env.ISOLATION_REPORT;
    if (reportPath !== undefined && process.env.MANAMURL_HOME !== undefined) {
      writeFileSync(reportPath, process.env.MANAMURL_HOME);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
