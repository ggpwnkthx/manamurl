import { afterAll, beforeAll, expect, test } from "bun:test";
import { systemClock } from "../../src/shared/clock";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

forEachTarget("supervisor", (target: E2eTarget) => {
  let workspace: TestWorkspace | undefined;

  const current = (): TestWorkspace => {
    if (workspace === undefined) {
      throw new Error("the test workspace is not ready");
    }
    return workspace;
  };

  beforeAll(async () => {
    workspace = await makeTestWorkspace(target);
  });

  afterAll(async () => {
    const finished = workspace;
    workspace = undefined;
    if (finished !== undefined) {
      await finished.cleanup();
    }
  });

  test("CMP-8: the sockets are in the main container", async () => {
    const started = current();
    const deadline = systemClock.now() + 10_000;
    let guestCode = 1;
    let controlCode = 1;
    for (;;) {
      guestCode = (await started.exec(["test", "-S", "/run/manamurl/guest.sock"])).exitCode;
      controlCode = (await started.exec(["test", "-S", "/run/manamurl/control.sock"])).exitCode;
      if ((guestCode === 0 && controlCode === 0) || systemClock.now() >= deadline) {
        break;
      }
      await new Promise<void>((resolve) => {
        systemClock.after(100, () => resolve());
      });
    }
    expect(guestCode).toBe(0);
    expect(controlCode).toBe(0);

    const ppid = await started.exec(["ps", "-o", "ppid=", "-C", "manamurl"]);
    expect(ppid.exitCode).toBe(0);
    expect(ppid.stdout.trim()).toBe("1");

    const comm = await started.exec(["cat", "/proc/1/comm"]);
    expect(comm.exitCode).toBe(0);
    expect(comm.stdout.trim()).toBe("tini");
  });

  test("LNK-2: the workspace has no TCP port", async () => {
    const started = current();
    for (const path of ["/proc/net/tcp", "/proc/net/tcp6"]) {
      const result = await started.exec(["cat", path]);
      expect(result.exitCode).toBe(0);
      for (const line of result.stdout.split("\n")) {
        const fields = line.trim().split(/\s+/);
        if (fields.length < 4) {
          continue;
        }
        expect(fields[3]).not.toBe("0A");
      }
    }
  });
});
