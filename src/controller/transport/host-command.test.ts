import { describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { systemClock } from "../../shared/clock";
import { runHostCommand } from "./host-command";

const decoder = new TextDecoder();

describe("host-command", () => {
  test("TRN-4: a command for the local host starts directly on this machine", async () => {
    const result = await runHostCommand(
      { kind: "local" },
      {
        argv: ["sh", "-c", "echo out; echo err >&2; exit 3"],
        timeLimitMs: null,
      },
      systemClock,
    );

    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.exitCode).toBe(3);
      expect(decoder.decode(result.value.stdout)).toBe("out\n");
      expect(result.value.stderr).toBe("err\n");
    }

    const parent = await runHostCommand(
      { kind: "local" },
      { argv: ["sh", "-c", "echo $PPID"], timeLimitMs: null },
      systemClock,
    );

    expect(parent.kind).toBe("success");
    if (parent.kind === "success") {
      expect(Number(decoder.decode(parent.value.stdout).trim())).toBe(process.pid);
    }
  });

  test("ENG-34: a program that is absent gives not known", async () => {
    const result = await runHostCommand(
      { kind: "local" },
      { argv: ["/absent/podman", "version"], timeLimitMs: null },
      systemClock,
    );

    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("no_engine_program");
      expect(result.message).toBe("No engine program");
    }
  });

  test("TRN-4: the input goes to the program unchanged", async () => {
    const input = randomBytes(1024 * 1024);
    const result = await runHostCommand(
      { kind: "local" },
      { argv: ["cat"], stdin: input, timeLimitMs: null },
      systemClock,
    );

    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.exitCode).toBe(0);
      expect(result.value.stdout).toEqual(input);
    }

    const earlyClose = await runHostCommand(
      { kind: "local" },
      {
        argv: ["sh", "-c", "echo out; echo err >&2; exit 3"],
        stdin: input,
        timeLimitMs: null,
      },
      systemClock,
    );

    expect(earlyClose.kind).toBe("success");
    if (earlyClose.kind === "success") {
      expect(earlyClose.value.exitCode).toBe(3);
      expect(decoder.decode(earlyClose.value.stdout)).toBe("out\n");
      expect(earlyClose.value.stderr).toBe("err\n");
    }
  });
});
