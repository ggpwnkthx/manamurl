import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import packageJson from "../../package.json";
import { runCli } from "../testing/run-cli";
import { COMMANDS, type CommandSpec, parseCommand } from "./command";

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
