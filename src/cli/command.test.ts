import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import packageJson from "../../package.json";
import { systemClock } from "../shared/clock";
import { systemIdSource } from "../shared/id-source";
import { failure } from "../shared/outcome";
import { runCli } from "../testing/run-cli";
import { runProgram } from "../testing/run-program";
import { type CliContext, COMMANDS, type CommandSpec, parseCommand, runCommand } from "./command";

function makeHome(): string {
  return mkdtempSync(join(tmpdir(), "manamurl-cli-home-"));
}

test("CLI-4: each command shows its syntax and options without the server", async () => {
  for (const spec of COMMANDS) {
    const invocations = [
      [...spec.path, "--help"],
      [...spec.path, "-h"],
      [...spec.path, "help"],
    ];
    for (const arguments_ of invocations) {
      const home = makeHome();
      try {
        const result = await runCli(arguments_, { home });
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain(spec.syntax);
        for (const option of spec.options) {
          expect(result.stdout).toContain(option.name);
        }
        expect(readdirSync(home)).toEqual([]);
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    }
  }
});

test("CLI-5: the version comes without the server", async () => {
  for (const argument of ["--version", "-v"]) {
    const home = makeHome();
    try {
      const result = await runCli([argument], { home });
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toBe(`${packageJson.version}\n`);
      expect(readdirSync(home)).toEqual([]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  }
});

test("CLI-6: an unknown option is named and nothing is done", async () => {
  const result = await runCli(["status", "--froce"]);
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("Unknown option: --froce");
});

test("CLI-6: a surplus argument and a missing value are refused", () => {
  const surplus = parseCommand(["status", "x"]);
  expect(surplus.kind).toBe("failure");
  if (surplus.kind === "failure") {
    expect(surplus.reason).toBe("usage");
    expect(surplus.message).toBe("Too many arguments: x");
  }

  const spec: CommandSpec = {
    path: ["test-name"],
    syntax: "test-name",
    summary: "A command for the test.",
    positionals: { min: 0, max: 0 },
    options: [{ name: "--name", value: "text", help: "A name." }],
    run: async () => ({ kind: "success", data: null, text: "" }),
  };
  COMMANDS.push(spec);
  try {
    const missing = parseCommand(["test-name", "--name"]);
    expect(missing.kind).toBe("failure");
    if (missing.kind === "failure") {
      expect(missing.reason).toBe("usage");
      expect(missing.message).toBe("The option --name needs a value.");
    }
  } finally {
    COMMANDS.splice(COMMANDS.indexOf(spec), 1);
  }
});

function captureStream(): { stream: Writable; text: () => string } {
  let written = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      written += String(chunk);
      callback();
    },
  });
  return { stream, text: () => written };
}

function makeContext(): {
  context: CliContext;
  stdout: () => string;
  stderr: () => string;
} {
  const output = captureStream();
  const errors = captureStream();
  return {
    context: {
      env: {},
      stdin: process.stdin,
      stdout: output.stream,
      stderr: errors.stream,
      cwd: process.cwd(),
      clock: systemClock,
      ids: systemIdSource,
      connect: async () => failure("server-not-started", "The server is not there."),
    },
    stdout: output.text,
    stderr: errors.text,
  };
}

test("CLI-4: each command module can be imported on its own", async () => {
  const directory = resolve(import.meta.dir, "commands");
  const files = readdirSync(directory).filter(
    (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
  );
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const url = pathToFileURL(join(directory, file)).href;
    const result = await runProgram(["bun", "-e", `await import(${JSON.stringify(url)});`]);
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.exitCode).toBe(0);
    }
  }
});

test("CLI-4 CLI-6: --help and help after -- belong to the command", async () => {
  const received: string[][] = [];
  const spec: CommandSpec = {
    path: ["say"],
    syntax: "say <text>",
    summary: "A command for the test.",
    positionals: { min: 1, max: 10 },
    options: [],
    run: async (input) => {
      received.push(input.args);
      return { kind: "success", data: null, text: "said" };
    },
  };
  COMMANDS.push(spec);
  try {
    const cases = [
      { argv: ["say", "red", "--", "ls", "--help"], args: ["red", "ls", "--help"] },
      { argv: ["say", "red", "--", "help"], args: ["red", "help"] },
    ];
    for (const item of cases) {
      const { context, stdout, stderr } = makeContext();
      const code = await runCommand(item.argv, context);
      expect(code).toBe(0);
      expect(stdout()).toBe("said\n");
      expect(stderr()).toBe("");
      expect(received.at(-1)).toEqual(item.args);
    }
  } finally {
    COMMANDS.splice(COMMANDS.indexOf(spec), 1);
  }
});

test("CLI-6: an option without a value and a short unknown option are named", () => {
  const spec: CommandSpec = {
    path: ["test-flags"],
    syntax: "test-flags",
    summary: "A command for the test.",
    positionals: { min: 0, max: 0 },
    options: [{ name: "--all", help: "All of them." }],
    run: async () => ({ kind: "success", data: null, text: "" }),
  };
  COMMANDS.push(spec);
  try {
    const all = parseCommand(["test-flags", "--all=1"]);
    expect(all.kind).toBe("failure");
    if (all.kind === "failure") {
      expect(all.reason).toBe("usage");
      expect(all.message).toBe("The option --all takes no value.");
    }

    const json = parseCommand(["status", "--json=1"]);
    expect(json.kind).toBe("failure");
    if (json.kind === "failure") {
      expect(json.reason).toBe("usage");
      expect(json.message).toBe("The option --json takes no value.");
    }

    const short = parseCommand(["test-flags", "-xy"]);
    expect(short.kind).toBe("failure");
    if (short.kind === "failure") {
      expect(short.reason).toBe("usage");
      expect(short.message).toBe("Unknown option: -x");
    }
  } finally {
    COMMANDS.splice(COMMANDS.indexOf(spec), 1);
  }
});

const waitOutputChild = resolve(
  import.meta.dir,
  "..",
  "testing",
  "fixtures",
  "cli",
  "wait-output-child.ts",
);

async function readSlowly(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    text += decoder.decode(value, { stream: true });
    for (let index = 0; index < 4; index++) {
      await new Promise<void>((resolveReady) => {
        setImmediate(resolveReady);
      });
    }
  }
  return text + decoder.decode();
}

test("CLI-41 CLI-43: a slow pipe receives more than one megabyte", async () => {
  const child = Bun.spawn(["bun", waitOutputChild, "large"], {
    stdout: "pipe",
    stderr: "pipe",
    timeout: 15000,
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    readSlowly(child.stdout),
    readSlowly(child.stderr),
    child.exited,
  ]);
  expect(exitCode).toBe(0);
  expect(stdout).toBe(`${"x".repeat(1024 * 1024)}\n`);
  expect(stderr).toBe(`${"y".repeat(1024 * 1024)}\n`);
});

test("CLI-44: a closed pipe ends without an error text or a hang", async () => {
  const result = await runProgram(
    ["sh", "-c", '"$1" "$2" "$3" | head -1', "sh", "bun", waitOutputChild, "epipe"],
    { timeoutMs: 10000 },
  );
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value.exitCode).toBe(0);
    expect(result.value.stdout).toBe("line\n");
    expect(result.value.stderr).toBe("");
  }
});
