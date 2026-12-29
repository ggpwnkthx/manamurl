import { expect, test } from "bun:test";
import { readdirSync, readFileSync, watch } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { z } from "zod";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { TestClock } from "../../testing/test-clock";
import { changeEngine, parseJsonOutput, readEngine, readHostProgram } from "./engine";

const decoder = new TextDecoder();
const controllerRoot = resolve(import.meta.dir, "..");

function waitForCalls(engine: FakeEngine, count: number): Promise<void> {
  return new Promise((resolvePromise, reject) => {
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
      resolvePromise();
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

async function flushEvents(): Promise<void> {
  await new Promise<void>((resolvePromise) => setImmediate(resolvePromise));
}

function listFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(path));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

test("ENG-2: a read has 60 seconds and a change has 120 seconds", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([
      { match: ["version"], answer: { hang: true } },
      { match: ["create"], answer: { hang: true } },
    ]);
    const observed: { argv: readonly string[]; timeLimitMs: number | null }[] = [];

    const readClock = new TestClock(0);
    let readSettled = false;
    const readPromise = readEngine(
      {
        kind: "podman",
        program: engine.program,
        route: { kind: "local" },
        clock: readClock,
        observe: (argv, timeLimitMs) => {
          observed.push({ argv: [...argv], timeLimitMs });
        },
      },
      { args: ["version"] },
    ).then((result) => {
      readSettled = true;
      return result;
    });

    await waitForCalls(engine, 1);
    readClock.advance(59999);
    await flushEvents();
    expect(readSettled).toBe(false);

    readClock.advance(1);
    const readResult = await readPromise;
    expect(readResult.kind).toBe("unknown");
    if (readResult.kind === "unknown") {
      expect(readResult.cause).toBe("timeout");
    }

    const changeClock = new TestClock(0);
    let changeSettled = false;
    const changePromise = changeEngine(
      {
        kind: "podman",
        program: engine.program,
        route: { kind: "local" },
        clock: changeClock,
        observe: (argv, timeLimitMs) => {
          observed.push({ argv: [...argv], timeLimitMs });
        },
      },
      { args: ["create", "x"] },
    ).then((result) => {
      changeSettled = true;
      return result;
    });

    await waitForCalls(engine, 2);
    changeClock.advance(119999);
    await flushEvents();
    expect(changeSettled).toBe(false);

    changeClock.advance(1);
    const changeResult = await changePromise;
    expect(changeResult.kind).toBe("unknown");
    if (changeResult.kind === "unknown") {
      expect(changeResult.cause).toBe("timeout");
    }

    expect(observed).toEqual([
      { argv: [engine.program, "version"], timeLimitMs: 60000 },
      { argv: [engine.program, "create", "x"], timeLimitMs: 120000 },
    ]);
  } finally {
    engine.remove();
  }
});

test("ENG-6: an answer that has no end is not known", async () => {
  const engine = await makeFakeEngine("docker");
  try {
    engine.setRules([{ match: ["inspect", "broken"], answer: { stdout: '{"a":', exitCode: 0 } }]);
    const result = await readEngine(
      {
        kind: "docker",
        program: engine.program,
        route: { kind: "local" },
        clock: new TestClock(0),
      },
      { args: ["inspect", "broken"] },
    );

    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.found).toBe(true);
      if (result.value.found) {
        const parsed = parseJsonOutput(result.value.item, z.object({ a: z.string() }));
        expect(parsed.kind).toBe("unknown");
        if (parsed.kind === "unknown") {
          expect(parsed.cause).toBe("bad_answer");
          expect(parsed.externalText).toBe('{"a":');
        }
      }
    }
  } finally {
    engine.remove();
  }
});

test("ENG-35: no answer and no readable answer are not known", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([{ match: ["ps"], answer: { hang: true } }]);
    const clock = new TestClock(0);
    const hangPromise = readEngine(
      {
        kind: "podman",
        program: engine.program,
        route: { kind: "local" },
        clock,
      },
      { args: ["ps"] },
    );

    await waitForCalls(engine, 1);
    clock.advance(60000);
    const hangResult = await hangPromise;
    expect(hangResult.kind).toBe("unknown");
    if (hangResult.kind === "unknown") {
      expect(hangResult.cause).toBe("timeout");
    }

    const wrongType = parseJsonOutput(
      { exitCode: 0, stdout: new TextEncoder().encode('{"a":123}'), stderr: "" },
      z.object({ a: z.string() }),
    );
    expect(wrongType.kind).toBe("unknown");
    if (wrongType.kind === "unknown") {
      expect(wrongType.cause).toBe("bad_answer");
      expect(wrongType.message).toBe("Answer not readable");
    }
  } finally {
    engine.remove();
  }
});

test("ENG-7 ENG-8: the result has the cause and the text of the engine", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const inUse = 'Error: the container name "x" is already in use';
    engine.setRules([
      { match: ["create"], answer: { stderr: inUse, exitCode: 125 } },
      { match: ["run"], answer: { stderr: "xyz", exitCode: 125 } },
      {
        match: ["inspect", "missing"],
        answer: { stderr: "Error: No such container: missing", exitCode: 125 },
      },
    ]);
    const access = {
      kind: "podman" as const,
      program: engine.program,
      route: { kind: "local" as const },
      clock: new TestClock(0),
    };

    const refused = await changeEngine(access, { args: ["create", "x"] });
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("name_in_use");
      expect(refused.message).toBe("the engine refused the command");
      expect(refused.externalText).toBe(inUse);
    }

    const unknownResult = await changeEngine(access, { args: ["run", "x"] });
    expect(unknownResult.kind).toBe("unknown");
    if (unknownResult.kind === "unknown") {
      expect(unknownResult.cause).toBe("error_text_not_known");
      expect(unknownResult.message).toBe("Error text not known");
      expect(unknownResult.externalText).toBe("xyz");
    }

    const absent = await readEngine(access, { args: ["inspect", "missing"] });
    expect(absent.kind).toBe("success");
    if (absent.kind === "success") {
      expect(absent.value.found).toBe(false);
    }
  } finally {
    engine.remove();
  }
});

test("TRN-1: the controller calls the program of the engine", async () => {
  const engine = await makeFakeEngine("docker");
  try {
    engine.setRules([{ match: ["version"], answer: { stdout: "1.0\n" } }]);
    const result = await readEngine(
      {
        kind: "docker",
        program: engine.program,
        route: { kind: "local" },
        clock: new TestClock(0),
      },
      { args: ["version"] },
    );

    expect(result.kind).toBe("success");
    if (result.kind === "success" && result.value.found) {
      expect(decoder.decode(result.value.item.stdout)).toBe("1.0\n");
    }
    expect(engine.calls().map((call) => call.argv)).toEqual([["version"]]);

    const needles = ["podman" + ".sock", "docker" + ".sock", "unix" + ":"];
    for (const file of listFiles(controllerRoot)) {
      const text = readFileSync(file, "utf8");
      for (const needle of needles) {
        expect({ file: relative(controllerRoot, file), found: text.includes(needle) }).toEqual({
          file: relative(controllerRoot, file),
          found: false,
        });
      }
    }
  } finally {
    engine.remove();
  }
});

test("TRN-61: a command that does not call the engine has the same three results", async () => {
  const clock = new TestClock(0);
  const timeoutPromise = readHostProgram({ kind: "local" }, clock, ["sleep", "1000"], 60000);
  clock.advance(60000);
  const timeout = await timeoutPromise;
  expect(timeout.kind).toBe("unknown");
  if (timeout.kind === "unknown") {
    expect(timeout.cause).toBe("timeout");
  }

  const absent = await readHostProgram(
    { kind: "local" },
    new TestClock(0),
    ["/absent/podman"],
    60000,
  );
  expect(absent.kind).toBe("unknown");
  if (absent.kind === "unknown") {
    expect(absent.cause).toBe("no_engine_program");
  }

  const exitOne = await readHostProgram(
    { kind: "local" },
    new TestClock(0),
    ["sh", "-c", "echo problem >&2; exit 1"],
    60000,
  );
  expect(exitOne.kind).toBe("unknown");
  if (exitOne.kind === "unknown") {
    expect(exitOne.cause).toBe("error_text_not_known");
    expect(exitOne.message).toBe("Error text not known");
    expect(exitOne.externalText).toBe("problem\n");
  }
});
