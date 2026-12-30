import { expect, onTestFinished, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemIdSource } from "../../shared/id-source";
import { TestClock } from "../../testing/test-clock";
import { startController } from "../components/start-controller";
import { machineIdentifier, readMachineValue } from "./machine-id";

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-machine-id-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

function randomMachineValue(): string {
  return randomBytes(16).toString("hex");
}

async function allFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await allFiles(full)));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

test("STO-46: the same machine gives the same identifier", async () => {
  const directory = await temporaryDirectory();
  const stateDir = join(directory, "state");
  await mkdir(stateDir);
  const machineValue = randomMachineValue();
  const absentPath = join(directory, "no-machine-id");
  const readValue = () => readMachineValue({ MANAMURL_MACHINE_VALUE: machineValue }, absentPath);

  const first = await machineIdentifier({ stateDir, ids: systemIdSource, readValue });
  expect(first.kind).toBe("success");
  if (first.kind !== "success") {
    return;
  }
  expect(first.value).toMatch(/^[0-9a-f]{64}$/);

  const second = await machineIdentifier({ stateDir, ids: systemIdSource, readValue });
  expect(second.kind).toBe("success");
  if (second.kind !== "success") {
    return;
  }
  expect(second.value).toBe(first.value);

  const info = await stat(join(stateDir, "machine-random"));
  expect(info.mode & 0o777).toBe(0o600);
});

test("STO-46: a copied state directory on a different machine gives a different identifier", async () => {
  const directory = await temporaryDirectory();
  const firstState = join(directory, "first");
  const secondState = join(directory, "second");
  await mkdir(firstState);
  await mkdir(secondState);
  const firstMachine = randomMachineValue();
  const secondMachine = randomMachineValue();
  const absentPath = join(directory, "no-machine-id");

  const first = await machineIdentifier({
    stateDir: firstState,
    ids: systemIdSource,
    readValue: () => readMachineValue({ MANAMURL_MACHINE_VALUE: firstMachine }, absentPath),
  });
  expect(first.kind).toBe("success");
  if (first.kind !== "success") {
    return;
  }
  await copyFile(join(firstState, "machine-random"), join(secondState, "machine-random"));

  const second = await machineIdentifier({
    stateDir: secondState,
    ids: systemIdSource,
    readValue: () => readMachineValue({ MANAMURL_MACHINE_VALUE: secondMachine }, absentPath),
  });
  expect(second.kind).toBe("success");
  if (second.kind !== "success") {
    return;
  }
  expect(second.value).not.toBe(first.value);
});

test("STO-46: an unreadable machine value stops the start", async () => {
  const directory = await temporaryDirectory();
  const absentPath = join(directory, "absent");
  const emptyPath = join(directory, "empty");
  const shortPath = join(directory, "short");
  const unreadablePath = join(directory, "unreadable");
  await writeFile(emptyPath, "");
  await writeFile(shortPath, "0123456789abcdef");
  await mkdir(unreadablePath);

  const paths = [absentPath, unreadablePath, emptyPath, shortPath];
  for (const [index, path] of paths.entries()) {
    const read = await readMachineValue({}, path);
    expect(read.kind).toBe("failure");
    if (read.kind === "failure") {
      expect(read.reason).toBe("no_machine_value");
    }
    const stateDir = join(directory, `state-${index}`);
    await mkdir(stateDir);
    const identifier = await machineIdentifier({
      stateDir,
      ids: systemIdSource,
      readValue: () => readMachineValue({}, path),
    });
    expect(identifier.kind).toBe("failure");
    if (identifier.kind === "failure") {
      expect(identifier.reason).toBe("no_machine_value");
    }
    const entries = await readdir(stateDir);
    expect(entries).not.toContain("machine-random");
  }

  const defaultRead = await readMachineValue({});
  if (defaultRead.kind === "failure") {
    const home = join(directory, "home");
    const started = await startController({
      env: { MANAMURL_HOME: home },
      clock: new TestClock(1000),
      ids: systemIdSource,
    });
    expect(started.kind).toBe("failure");
    if (started.kind === "failure") {
      expect(started.message).toContain("Manamurl cannot read the machine value");
      expect(started.message).toContain("MANAMURL_MACHINE_VALUE");
    }
    const stateEntries = await readdir(join(home, "state")).catch(() => []);
    expect(stateEntries).not.toContain("machine-random");
  }
});

test("STO-46: the machine value is not in a file or a message", async () => {
  const directory = await temporaryDirectory();
  const home = join(directory, "home");
  const machineValue = randomMachineValue();
  const env = {
    ...process.env,
    MANAMURL_HOME: home,
    MANAMURL_MACHINE_VALUE: machineValue,
  };
  const actual = await readMachineValue(env);
  expect(actual.kind).toBe("success");
  const valueInUse = actual.kind === "success" ? actual.value.reveal() : machineValue;

  const started = await startController({
    env,
    clock: new TestClock(1000),
    ids: systemIdSource,
  });
  expect(started.kind).toBe("success");
  if (started.kind === "success") {
    await started.value.stop();
  }

  const needle = Buffer.from(valueInUse, "utf8");
  for (const file of await allFiles(home)) {
    const contents = await readFile(file);
    expect(contents.includes(needle)).toBe(false);
  }

  const short = "0123456789abcdef";
  const invalid = await readMachineValue(
    { MANAMURL_MACHINE_VALUE: short },
    join(directory, "absent"),
  );
  expect(invalid.kind).toBe("failure");
  if (invalid.kind === "failure") {
    expect(invalid.message).not.toContain(short);
  }
});
