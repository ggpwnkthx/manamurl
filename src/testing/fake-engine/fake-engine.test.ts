import { expect, test } from "bun:test";
import { watch } from "node:fs";
import { basename, dirname, isAbsolute } from "node:path";
import { runHostCommand } from "../../controller/transport/host-command";
import { systemClock } from "../../shared/clock";
import { type FakeEngine, makeFakeEngine } from "./fake-engine";

const decoder = new TextDecoder();

function waitForCalls(engine: FakeEngine, count: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (): void => {
      if (done) {
        return;
      }
      done = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      watcher.close();
      resolve();
    };
    const watcher = watch(dirname(engine.program), () => {
      if (engine.calls().length >= count) {
        finish();
      }
    });
    timer = setTimeout(() => {
      if (done) {
        return;
      }
      done = true;
      watcher.close();
      reject(new Error(`The fake engine did not record ${count} calls.`));
    }, 5000);
    if (engine.calls().length >= count) {
      finish();
    }
  });
}

test("the fake engine answers by its rules", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([
      { match: ["ps"], answer: { stdout: "ps output\n", exitCode: 7 } },
      { match: ["twice"], times: 1, answer: { stdout: "first\n" } },
      { match: ["twice"], answer: { stdout: "second\n", exitCode: 3 } },
    ]);

    const ps = await runHostCommand(
      { kind: "local" },
      { argv: [engine.program, "ps"], timeLimitMs: null },
      systemClock,
    );
    expect(ps.kind).toBe("success");
    if (ps.kind === "success") {
      expect(ps.value.exitCode).toBe(7);
      expect(decoder.decode(ps.value.stdout)).toBe("ps output\n");
    }

    const first = await runHostCommand(
      { kind: "local" },
      { argv: [engine.program, "twice"], timeLimitMs: null },
      systemClock,
    );
    expect(first.kind).toBe("success");
    if (first.kind === "success") {
      expect(first.value.exitCode).toBe(0);
      expect(decoder.decode(first.value.stdout)).toBe("first\n");
    }

    const second = await runHostCommand(
      { kind: "local" },
      { argv: [engine.program, "twice"], timeLimitMs: null },
      systemClock,
    );
    expect(second.kind).toBe("success");
    if (second.kind === "success") {
      expect(second.value.exitCode).toBe(3);
      expect(decoder.decode(second.value.stdout)).toBe("second\n");
    }

    const unknown = await runHostCommand(
      { kind: "local" },
      { argv: [engine.program, "unknown"], timeLimitMs: null },
      systemClock,
    );
    expect(unknown.kind).toBe("success");
    if (unknown.kind === "success") {
      expect(unknown.value.exitCode).toBe(99);
      expect(unknown.value.stderr).toContain("fake-engine: no rule for unknown");
    }
  } finally {
    engine.remove();
  }
});

test("the fake engine records each call", async () => {
  const engine = await makeFakeEngine("docker");
  try {
    engine.setRules([
      { match: ["ps"], answer: { stdout: "" } },
      { match: ["run"], answer: { stdout: "" } },
    ]);
    const input = new Uint8Array([0, 1, 2, 255, 104, 105]);

    const first = await runHostCommand(
      { kind: "local" },
      { argv: [engine.program, "ps", "-a"], timeLimitMs: null },
      systemClock,
    );
    expect(first.kind).toBe("success");

    const second = await runHostCommand(
      { kind: "local" },
      { argv: [engine.program, "run", "-i", "x"], stdin: input, timeLimitMs: null },
      systemClock,
    );
    expect(second.kind).toBe("success");

    const calls = engine.calls();
    expect(calls).toHaveLength(2);
    expect(calls[0]?.argv).toEqual(["ps", "-a"]);
    expect(calls[1]?.argv).toEqual(["run", "-i", "x"]);
    expect(calls[1]?.stdin).toBe(Buffer.from(input).toString("base64"));
  } finally {
    engine.remove();
  }
});

test("the fake engine can hang and can cut its output", async () => {
  const engine = await makeFakeEngine("podman");
  let child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
  try {
    engine.setRules([
      { match: ["hang"], answer: { hang: true } },
      { match: ["cut"], answer: { stdout: "abcdefgh", cutStdoutAt: 5 } },
    ]);

    child = Bun.spawn([engine.program, "hang"], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    await waitForCalls(engine, 1);
    expect(child.exitCode).toBeNull();
    child.kill("SIGTERM");
    await child.exited;
    child = undefined;

    const calls = engine.calls();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.argv).toEqual(["hang"]);

    const result = await runHostCommand(
      { kind: "local" },
      { argv: [engine.program, "cut"], timeLimitMs: null },
      systemClock,
    );
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.exitCode).toBe(0);
      expect(decoder.decode(result.value.stdout)).toBe("abcde");
    }
  } finally {
    if (child !== undefined && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
      await child.exited;
    }
    engine.remove();
  }
});

test("the kinds have different program names", async () => {
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    expect(basename(podman.program)).toBe("podman");
    expect(basename(docker.program)).toBe("docker");
    expect(isAbsolute(podman.program)).toBe(true);
    expect(isAbsolute(docker.program)).toBe(true);
  } finally {
    podman.remove();
    docker.remove();
  }
});
