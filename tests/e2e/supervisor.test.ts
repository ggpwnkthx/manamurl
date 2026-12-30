import { afterAll, beforeAll, expect, test } from "bun:test";
import { systemClock } from "../../src/shared/clock";
import { encodeFrame, FrameReader } from "../../src/shared/link/frames";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { realEnvironment } from "../../src/testing/isolation";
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

  test("TRN-29: the command works in the main container", async () => {
    const started = current();
    const live = Bun.spawn(
      [
        target.engine.program,
        "exec",
        "-i",
        "--user",
        "59000:59000",
        started.name,
        "/opt/manamurl/bin/manamurl",
        "connect",
      ],
      {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
        env: { ...process.env, ...realEnvironment },
      },
    );
    try {
      const hello = encodeFrame({
        kind: 0,
        channel: 0,
        payload: new TextEncoder().encode(
          JSON.stringify({
            t: "req",
            id: 1,
            m: "hello",
            p: { protocols: [1], supports: [], needs: [] },
          }),
        ),
      });
      if (hello.kind !== "success") {
        throw new Error(hello.message);
      }
      live.stdin.write(hello.value);
      const reader = live.stdout.getReader();
      const frames = new FrameReader();
      const decoder = new TextDecoder();
      const deadline = systemClock.now() + 10_000;
      let answered = false;
      let cancelTimer: (() => void) | undefined;
      try {
        while (!answered) {
          const remaining = deadline - systemClock.now();
          if (remaining <= 0) {
            break;
          }
          const next = await Promise.race([
            reader.read(),
            live.exited.then(() => "exited" as const),
            new Promise<undefined>((resolve) => {
              cancelTimer = systemClock.after(remaining, () => resolve(undefined));
            }),
          ]);
          cancelTimer?.();
          cancelTimer = undefined;
          if (next === "exited") {
            const stderr = await new Response(live.stderr).text();
            throw new Error(`the exec process ended before an answer: ${stderr.slice(0, 500)}`);
          }
          if (next === undefined || next.done) {
            break;
          }
          const parsed = frames.push(next.value);
          if (parsed.kind !== "success") {
            break;
          }
          for (const frame of parsed.value) {
            if (frame.kind !== 0) {
              continue;
            }
            const message: unknown = JSON.parse(decoder.decode(frame.payload));
            if (
              typeof message === "object" &&
              message !== null &&
              "ok" in message &&
              message.ok === true
            ) {
              answered = true;
            }
          }
        }
      } finally {
        cancelTimer?.();
        reader.releaseLock();
      }
      expect(answered).toBe(true);
    } finally {
      live.kill();
      await live.exited;
    }

    const before = systemClock.now();
    const result = await started.engine.run([
      "run",
      "--rm",
      "--network",
      "none",
      started.images.workspace,
      "/opt/manamurl/bin/manamurl",
      "connect",
    ]);
    const elapsed = systemClock.now() - before;
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.exitCode).toBe(1);
      expect(result.value.stderr).toContain("manamurl: the supervisor does not answer");
    }
    expect(elapsed).toBeGreaterThanOrEqual(15_000);
    expect(elapsed).toBeLessThanOrEqual(25_000);
  }, 40_000);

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
