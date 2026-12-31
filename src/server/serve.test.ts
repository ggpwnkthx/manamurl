import { expect, onTestFinished, test } from "bun:test";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Controller, startController } from "../controller/components/start-controller";
import { controllerFiles } from "../controller/data-model/controller-files";
import { readServerContact } from "../controller/data-model/server-contact";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { serveController } from "./serve";
import type { RunningServer } from "./server";

async function makeHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), "manamurl-serve-"));
  onTestFinished(() => rm(home, { recursive: true, force: true }));
  return home;
}

async function startTestController(home: string): Promise<Controller> {
  const started = await startController({
    env: { ...process.env, MANAMURL_HOME: home },
    clock: new TestClock(0),
    ids: new SequenceIdSource(),
  });
  if (started.kind !== "success") {
    throw new Error(started.message);
  }
  return started.value;
}

test("API-35: the token is the same after a restart", async () => {
  const home = await makeHome();
  const first = await startTestController(home);
  let firstServer: RunningServer | undefined;
  let firstToken: string | undefined;
  try {
    const served = await serveController(first, { port: 0 });
    expect(served.kind).toBe("success");
    if (served.kind !== "success") {
      return;
    }
    firstServer = served.value;
    const contact = await readServerContact(controllerFiles(first.directories).serverContact);
    expect(contact.kind).toBe("success");
    if (contact.kind !== "success" || !contact.value.found) {
      return;
    }
    firstToken = contact.value.item.token.reveal();
  } finally {
    if (firstServer !== undefined) {
      await firstServer.stop();
    }
    await first.stop();
  }
  expect(firstToken).toBeDefined();

  const second = await startTestController(home);
  let secondServer: RunningServer | undefined;
  try {
    const served = await serveController(second, { port: 0 });
    expect(served.kind).toBe("success");
    if (served.kind !== "success") {
      return;
    }
    secondServer = served.value;
    const contact = await readServerContact(controllerFiles(second.directories).serverContact);
    expect(contact.kind).toBe("success");
    if (contact.kind !== "success" || !contact.value.found) {
      return;
    }
    expect(contact.value.item.token.reveal()).toBe(firstToken);
    expect(contact.value.item.address).toBe(secondServer.url);
  } finally {
    if (secondServer !== undefined) {
      await secondServer.stop();
    }
    await second.stop();
  }
});

test("CMP-37: a closed server still answers health", async () => {
  const home = await makeHome();
  const controller = await startTestController(home);
  let server: RunningServer | undefined;
  try {
    const path = controllerFiles(controller.directories).serverContact;
    const original = '{"address":"x","token":""}';
    await writeFile(path, original);
    const served = await serveController(controller, { port: 0 });
    expect(served.kind).toBe("success");
    if (served.kind !== "success") {
      return;
    }
    server = served.value;
    const response = await fetch(`${server.url}/health`);
    expect(response.status).toBe(200);
    const after = await readFile(path);
    expect(after.equals(Buffer.from(original))).toBe(true);
  } finally {
    if (server !== undefined) {
      await server.stop();
    }
    await controller.stop();
  }
});

test("DAT-35: the contact file has the mode 0600", async () => {
  const previousUmask = process.umask(0);
  let controller: Controller | undefined;
  let server: RunningServer | undefined;
  try {
    const home = await makeHome();
    controller = await startTestController(home);
    const served = await serveController(controller, { port: 0 });
    expect(served.kind).toBe("success");
    if (served.kind === "success") {
      server = served.value;
      const info = await stat(controllerFiles(controller.directories).serverContact);
      expect(info.mode & 0o777).toBe(0o600);
    }
  } finally {
    if (server !== undefined) {
      await server.stop();
    }
    if (controller !== undefined) {
      await controller.stop();
    }
    process.umask(previousUmask);
  }
});
