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

  test("TRN-7: the shell route sends one quoted line", async () => {
    const words = ["", "two words", "it's", "$(id)", "a;b", "*", "\\", "line\nbreak"];
    const result = await runHostCommand(
      { kind: "shell", prefix: ["sh", "-c"] },
      { argv: ["printf", "%s\\0", ...words], timeLimitMs: null },
      systemClock,
    );

    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(decoder.decode(result.value.stdout).split("\0").slice(0, -1)).toEqual(words);
    }
  });

  test("ENG-4 ENG-33: exit code 255 of the route is no connection to the host", async () => {
    const result = await runHostCommand(
      {
        kind: "shell",
        prefix: ["sh", "-c", "printf part; echo broken >&2; exit 255", "x"],
      },
      { argv: ["true"], timeLimitMs: null },
      systemClock,
    );

    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("connection_lost");
      expect(result.message).toBe("No connection to the host");
      expect(result.externalText).toBe("broken\n");
    }
  });

  test("ENG-34: exit code 127 of the route is no engine program", async () => {
    const result = await runHostCommand(
      { kind: "shell", prefix: ["sh", "-c"] },
      { argv: ["absent-program-x"], timeLimitMs: null },
      systemClock,
    );

    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("no_engine_program");
      expect(result.message).toBe("No engine program");
    }
  });
});
