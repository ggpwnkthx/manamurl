import { expect, onTestFinished, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { systemIdSource } from "../../shared/id-source";
import { ABSENT, failure, found, success } from "../../shared/outcome";
import { controllerIdentityKind } from "../../shared/records/hosts";
import { TestClock } from "../../testing/test-clock";
import { type Controller, startController } from "../components/start-controller";
import { controllerFiles } from "../data-model/controller-files";
import type { ManamurlDirectories } from "../installation/directories";
import {
  decideIdentity,
  type IdentityFile,
  ownIdentity,
  readIdentityFile,
  writeIdentityFile,
} from "./controller-identity";

function directoriesOf(home: string): ManamurlDirectories {
  return {
    config: join(home, "config"),
    state: join(home, "state"),
    data: join(home, "data"),
    controlSockets: join(home, "runtime", "manamurl"),
  };
}

async function temporaryHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), "manamurl-controller-identity-"));
  onTestFinished(() => rm(home, { recursive: true, force: true }));
  return home;
}

async function startAt(home: string): Promise<Controller> {
  const started = await startController({
    env: {
      ...process.env,
      MANAMURL_HOME: home,
      XDG_RUNTIME_DIR: join(home, "runtime"),
    },
    clock: new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678)),
    ids: systemIdSource,
  });
  if (started.kind !== "success") {
    throw new Error(started.message);
  }
  return started.value;
}

function envAt(
  home: string,
  extra: Record<string, string> = {},
): Record<string, string | undefined> {
  return {
    ...process.env,
    MANAMURL_HOME: home,
    XDG_RUNTIME_DIR: join(home, "runtime"),
    ...extra,
  };
}

async function startOutcomeAt(
  home: string,
  extra: Record<string, string> = {},
): Promise<ReturnType<typeof startController>> {
  return startController({
    env: envAt(home, extra),
    clock: new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678)),
    ids: systemIdSource,
  });
}

async function copyHome(from: string, to: string): Promise<void> {
  for (const name of await readdir(from)) {
    await cp(join(from, name), join(to, name), { recursive: true });
  }
}

function isolationEngineLogPath(): string {
  const home = process.env.MANAMURL_HOME;
  if (home === undefined) {
    throw new Error("the test isolation did not set MANAMURL_HOME");
  }
  return join(dirname(home), "engine-calls.log");
}

async function withControllerAt<T>(
  home: string,
  run: (controller: Controller) => Promise<T>,
): Promise<T> {
  const controller = await startAt(home);
  try {
    return await run(controller);
  } finally {
    await controller.stop();
  }
}

test("STO-30: the identifier stays the same after a restart", async () => {
  const homeA = await temporaryHome();
  const homeB = await temporaryHome();

  const firstA = await withControllerAt(
    homeA,
    async (controller) => ownIdentity(controller.store).controllerId,
  );
  const firstB = await withControllerAt(
    homeB,
    async (controller) => ownIdentity(controller.store).controllerId,
  );
  expect(firstA).toMatch(/^[0-9a-f]{32}$/);
  expect(firstB).toMatch(/^[0-9a-f]{32}$/);
  expect(firstA).not.toBe(firstB);

  const secondA = await withControllerAt(
    homeA,
    async (controller) => ownIdentity(controller.store).controllerId,
  );
  const secondB = await withControllerAt(
    homeB,
    async (controller) => ownIdentity(controller.store).controllerId,
  );
  expect(secondA).toBe(firstA);
  expect(secondB).toBe(firstB);
});

test("STO-44: the file has the identifier of the store", async () => {
  const home = await temporaryHome();
  await withControllerAt(home, async (controller) => {
    const identity = ownIdentity(controller.store);
    const stored = controller.store.get(controllerIdentityKind, ["controller"]);
    expect(stored.found).toBe(true);
    if (!stored.found) {
      return;
    }
    expect(stored.item.controllerId).toBe(identity.controllerId);

    const read = await readIdentityFile(controller.directories);
    expect(read.kind).toBe("success");
    if (read.kind !== "success") {
      return;
    }
    expect(read.value.found).toBe(true);
    if (!read.value.found) {
      return;
    }
    expect(read.value.item.controllerId).toBe(identity.controllerId);

    const path = controllerFiles(controller.directories).controllerIdentity;
    const info = await stat(path);
    expect(info.mode & 0o777).toBe(0o600);
  });
});

test("STO-45: a controller without its store keeps its identifier", async () => {
  const home = await temporaryHome();
  let directories: ManamurlDirectories | undefined;
  const first = await withControllerAt(home, async (controller) => {
    directories = controller.directories;
    return ownIdentity(controller.store).controllerId;
  });
  if (directories === undefined) {
    throw new Error("the controller did not give its directories");
  }

  const stateDirectory = directories.state;
  for (const name of await readdir(stateDirectory)) {
    if (name === "store.owner" || name === "store.db" || name.startsWith("store.db-")) {
      await rm(join(stateDirectory, name), { force: true });
    }
  }

  const second = await withControllerAt(home, async (controller) => {
    const identity = ownIdentity(controller.store);
    const stored = controller.store.get(controllerIdentityKind, ["controller"]);
    expect(stored.found).toBe(true);
    if (stored.found) {
      expect(stored.item.controllerId).toBe(first);
    }
    return identity.controllerId;
  });
  expect(second).toBe(first);
});

test("STO-45: a file that is not readable stops the controller", async () => {
  const home = await temporaryHome();
  const directories = directoriesOf(home);
  await mkdir(directories.state, { recursive: true, mode: 0o700 });
  const path = controllerFiles(directories).controllerIdentity;
  await writeFile(path, "{");

  const started = await startController({
    env: {
      ...process.env,
      MANAMURL_HOME: home,
      XDG_RUNTIME_DIR: join(home, "runtime"),
    },
    clock: new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678)),
    ids: systemIdSource,
  });
  if (started.kind === "success") {
    await started.value.stop();
  }
  expect(started.kind).toBe("failure");
  if (started.kind !== "failure") {
    return;
  }
  expect(started.reason).toBe("identity");
  expect(started.message).toContain(path);
  expect(await readFile(path, "utf8")).toBe("{");
});

test("STO-44: a written identity file gives the same values", async () => {
  const home = await temporaryHome();
  const directories = directoriesOf(home);
  await mkdir(directories.state, { recursive: true, mode: 0o700 });

  const absent = await readIdentityFile(directories);
  expect(absent.kind).toBe("success");
  if (absent.kind === "success") {
    expect(absent.value.found).toBe(false);
  }

  const identity: IdentityFile = {
    controllerId: "0123456789abcdef0123456789abcdef",
    machine: "not_known",
    stateDirectory: directories.state,
  };
  const written = await writeIdentityFile(directories, identity);
  expect(written.kind).toBe("success");

  const read = await readIdentityFile(directories);
  expect(read.kind).toBe("success");
  if (read.kind === "success") {
    expect(read.value).toEqual(found(identity));
  }

  const path = controllerFiles(directories).controllerIdentity;
  await writeFile(path, JSON.stringify({ ...identity, extra: true }));
  const extraField = await readIdentityFile(directories);
  expect(extraField.kind).toBe("failure");
  if (extraField.kind === "failure") {
    expect(extraField.reason).toBe("not_readable");
  }

  const generated = "fedcba9876543210fedcba9876543210";
  let newIdCalls = 0;
  const newId = (): string => {
    newIdCalls += 1;
    return generated;
  };
  const other: IdentityFile = {
    ...identity,
    controllerId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  };
  const present = {
    machine: identity.machine,
    stateDirectory: identity.stateDirectory,
  };

  expect(decideIdentity(ABSENT, success(ABSENT), newId, present)).toEqual({
    use: generated,
    writeStore: true,
    writeFile: true,
  });
  expect(newIdCalls).toBe(1);
  expect(decideIdentity(found(other.controllerId), success(ABSENT), newId, present)).toEqual({
    use: other.controllerId,
    writeStore: false,
    writeFile: true,
  });
  expect(decideIdentity(ABSENT, success(found(identity)), newId, present)).toEqual({
    use: identity.controllerId,
    writeStore: true,
    writeFile: false,
  });
  expect(
    decideIdentity(found(identity.controllerId), success(found(identity)), newId, present),
  ).toEqual({
    use: identity.controllerId,
    writeStore: false,
    writeFile: false,
  });

  const callsBeforeFailure = newIdCalls;
  expect(decideIdentity(ABSENT, failure("not_readable", "bad file"), newId, present)).toEqual({
    stop: "file_not_readable",
    cause: "bad file",
  });
  expect(newIdCalls).toBe(callsBeforeFailure);

  expect(
    decideIdentity(found(other.controllerId), success(found(identity)), newId, present),
  ).toEqual({
    stop: "identifiers_differ",
    cause: `${other.controllerId} and ${identity.controllerId}`,
  });
});

test("STO-46 STO-56: a copy in a different directory stops", async () => {
  const homeA = await temporaryHome();
  await withControllerAt(homeA, async () => {});
  const homeB = await temporaryHome();
  await copyHome(homeA, homeB);

  const started = await startOutcomeAt(homeB);
  expect(started.kind).toBe("failure");
  if (started.kind !== "failure") {
    return;
  }
  expect(started.message).toContain("machine move");
  expect(started.message).toContain("new controller identifier");
  expect(existsSync(isolationEngineLogPath())).toBe(false);
});

test("STO-46: a copy on a different machine stops", async () => {
  const homeA = await temporaryHome();
  const identityOfA = await withControllerAt(homeA, async (controller) =>
    relative(homeA, controllerFiles(controller.directories).controllerIdentity),
  );
  const homeB = await temporaryHome();
  await copyHome(homeA, homeB);
  // The file of the copy names the machine of the original. A machine with a value in
  // /etc/machine-id does not read MANAMURL_MACHINE_VALUE, so the test changes the file.
  const identityPath = join(homeB, identityOfA);
  const identity = JSON.parse(await readFile(identityPath, "utf8")) as IdentityFile;
  await writeFile(
    identityPath,
    JSON.stringify({ ...identity, machine: randomBytes(32).toString("hex") }),
  );

  const started = await startOutcomeAt(homeB);
  expect(started.kind).toBe("failure");
  if (started.kind !== "failure") {
    return;
  }
  expect(started.message).toContain("different machine");
});

test("STO-47: two different identifiers stop the controller", async () => {
  const home = await temporaryHome();
  const controller = await startAt(home);
  const originalId = ownIdentity(controller.store).controllerId;
  const directories = controller.directories;
  await controller.stop();

  const identityPath = controllerFiles(directories).controllerIdentity;
  const identity = JSON.parse(await readFile(identityPath, "utf8")) as IdentityFile;
  const otherId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  await writeFile(identityPath, JSON.stringify({ ...identity, controllerId: otherId }));
  const storePath = controllerFiles(directories).store;
  const storeBefore = await readFile(storePath);
  const fileBefore = await readFile(identityPath);

  const started = await startOutcomeAt(home);
  expect(started.kind).toBe("failure");
  if (started.kind !== "failure") {
    return;
  }
  expect(started.message).toContain(originalId);
  expect(started.message).toContain(otherId);
  expect((await readFile(storePath)).equals(storeBefore)).toBe(true);
  expect((await readFile(identityPath)).equals(fileBefore)).toBe(true);
});

test("STO-46: a machine identifier that is not readable stops the controller", async () => {
  const home = await temporaryHome();
  const directories = directoriesOf(home);
  await mkdir(directories.state, { recursive: true, mode: 0o700 });
  const randomPath = join(directories.state, "machine-random");
  await writeFile(randomPath, "x");

  const started = await startOutcomeAt(home);
  expect(started.kind).toBe("failure");
  if (started.kind !== "failure") {
    return;
  }
  expect(started.message).toContain(randomPath);
  expect(existsSync(isolationEngineLogPath())).toBe(false);
});
