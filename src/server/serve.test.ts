import { Database } from "bun:sqlite";
import { expect, onTestFinished, test } from "bun:test";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApiClient } from "../cli/api-client";
import { type Controller, startController } from "../controller/components/start-controller";
import { controllerFiles } from "../controller/data-model/controller-files";
import { readServerContact } from "../controller/data-model/server-contact";
import type { StoreFaults } from "../controller/store/faults";
import { type Outcome, success } from "../shared/outcome";
import { workspaceKind } from "../shared/records/projects";
import { listenOnFreePort } from "../testing/free-port";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { startTestController, type TestController } from "../testing/test-controller";
import { serveController, startAndServe } from "./serve";
import type { RunningServer } from "./server";

function hexIds() {
  let next = 0;
  return {
    randomId(): string {
      next += 1;
      return next.toString(16).padStart(10, "0");
    },
    randomBytes(count: number): Uint8Array {
      const bytes = new Uint8Array(count);
      for (let index = 0; index < count; index++) {
        bytes[index] = index;
      }
      return bytes;
    },
  };
}

async function makeHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), "manamurl-serve-"));
  onTestFinished(() => rm(home, { recursive: true, force: true }));
  return home;
}

function connectionResult(address: string, port: number): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect({ host: address, port });
    socket.once("connect", () => {
      socket.destroy();
      resolve("connected");
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      resolve(error.code ?? "error");
    });
  });
}

async function startPlainController(home: string): Promise<Controller> {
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
  const first = await startPlainController(home);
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

  const second = await startPlainController(home);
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
  const controller = await startPlainController(home);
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
    controller = await startPlainController(home);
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

test("CMP-16: a client reads the state through the server", async () => {
  const home = await makeHome();
  const started = await startTestController({ home, ids: hexIds() });
  let server: RunningServer | undefined;
  try {
    await started.seed();
    const served = await serveController(started.controller, { port: 0 });
    expect(served.kind).toBe("success");
    if (served.kind !== "success") {
      return;
    }
    server = served.value;
    const contact = await readServerContact(
      controllerFiles(started.controller.directories).serverContact,
    );
    expect(contact.kind).toBe("success");
    if (contact.kind !== "success" || !contact.value.found) {
      return;
    }
    const client = createApiClient(
      { address: contact.value.item.address, token: contact.value.item.token },
      started.controller.ids,
      started.controller.clock,
    );
    const state = await client.call("state", {});
    expect(state.kind).toBe("success");
    if (state.kind !== "success") {
      return;
    }
    const value = state.value as { objects: { project: { name: string }[] } };
    expect(value.objects.project[0]?.name).toBe("demo");
  } finally {
    if (server !== undefined) {
      await server.stop();
    }
    await started.stop();
  }
});

test("CMP-41: the seen mark stays after a restart", async () => {
  const home = await makeHome();
  const first = await startTestController({ home, ids: hexIds() });
  let firstServer: RunningServer | undefined;
  let at: number | undefined;
  try {
    const { workspaceId } = await first.seed();
    const served = await serveController(first.controller, { port: 0 });
    expect(served.kind).toBe("success");
    if (served.kind !== "success") {
      return;
    }
    firstServer = served.value;
    const contact = await readServerContact(
      controllerFiles(first.controller.directories).serverContact,
    );
    expect(contact.kind).toBe("success");
    if (contact.kind !== "success" || !contact.value.found) {
      return;
    }
    const client = createApiClient(
      { address: contact.value.item.address, token: contact.value.item.token },
      first.controller.ids,
      first.controller.clock,
    );
    const seen = await client.call("agent.seen", { id: workspaceId, turn: 3 });
    expect(seen.kind).toBe("success");
    if (seen.kind !== "success") {
      return;
    }
    at = (seen.value as { at: number }).at;
    expect(typeof at).toBe("number");
  } finally {
    if (firstServer !== undefined) {
      await firstServer.stop();
    }
    await first.stop();
  }
  expect(at).toBeDefined();

  const second = await startTestController({ home, ids: hexIds() });
  let secondServer: RunningServer | undefined;
  try {
    const served = await serveController(second.controller, { port: 0 });
    expect(served.kind).toBe("success");
    if (served.kind !== "success") {
      return;
    }
    secondServer = served.value;
    const contact = await readServerContact(
      controllerFiles(second.controller.directories).serverContact,
    );
    expect(contact.kind).toBe("success");
    if (contact.kind !== "success" || !contact.value.found) {
      return;
    }
    const client = createApiClient(
      { address: contact.value.item.address, token: contact.value.item.token },
      second.controller.ids,
      second.controller.clock,
    );
    const state = await client.call("state", {});
    expect(state.kind).toBe("success");
    if (state.kind !== "success") {
      return;
    }
    const value = state.value as {
      objects: { seenMark?: { workspaceId: string; turn: number; at: number }[] };
    };
    expect(value.objects.seenMark).toHaveLength(1);
    expect(value.objects.seenMark?.[0]?.turn).toBe(3);
    expect(value.objects.seenMark?.[0]?.at).toBe(at);
  } finally {
    if (secondServer !== undefined) {
      await secondServer.stop();
    }
    await second.stop();
  }
});

test("STO-3: a change that the store refuses gives its cause", async () => {
  const home = await makeHome();
  const faults: StoreFaults = {};
  const started = await startTestController({ home, ids: hexIds(), faults });
  let server: RunningServer | undefined;
  try {
    const { workspaceId } = await started.seed();
    faults.refuseCommit = true;
    const served = await serveController(started.controller, { port: 0 });
    expect(served.kind).toBe("success");
    if (served.kind !== "success") {
      return;
    }
    server = served.value;
    const contact = await readServerContact(
      controllerFiles(started.controller.directories).serverContact,
    );
    expect(contact.kind).toBe("success");
    if (contact.kind !== "success" || !contact.value.found) {
      return;
    }
    const client = createApiClient(
      { address: contact.value.item.address, token: contact.value.item.token },
      started.controller.ids,
      started.controller.clock,
    );
    const seen = await client.call("agent.seen", { id: workspaceId, turn: 1 });
    expect(seen.kind).toBe("failure");
    if (seen.kind !== "failure") {
      return;
    }
    expect(seen.reason).toBe("store-not-writable");
    expect(seen.error?.cause).toContain("disk refused the write");
    const state = await client.call("state", {});
    expect(state.kind).toBe("success");
    if (state.kind !== "success") {
      return;
    }
    const value = state.value as { objects: { seenMark?: unknown[] } };
    expect(value.objects.seenMark).toBeUndefined();
  } finally {
    if (server !== undefined) {
      await server.stop();
    }
    await started.stop();
  }
});

test("STO-13: no request is answered before the start ends", async () => {
  const home = await makeHome();
  const started = await startTestController({ home, ids: hexIds() });
  const free = await listenOnFreePort();
  const port = free.port;
  await free.close();
  let markStartCalled: () => void = () => {};
  const startCalled = new Promise<void>((resolve) => {
    markStartCalled = resolve;
  });
  let releaseStart: (outcome: Outcome<Controller, string>) => void = () => {};
  const startOutcome = new Promise<Outcome<Controller, string>>((resolve) => {
    releaseStart = resolve;
  });
  let serving:
    | Promise<Outcome<{ controller: Controller; server: RunningServer }, string>>
    | undefined;
  let server: RunningServer | undefined;
  try {
    serving = startAndServe(
      () => {
        markStartCalled();
        return startOutcome;
      },
      { port },
    );
    await startCalled;
    expect(await connectionResult("127.0.0.1", port)).toBe("ECONNREFUSED");
    releaseStart(success(started.controller));
    const served = await serving;
    serving = undefined;
    expect(served.kind).toBe("success");
    if (served.kind !== "success") {
      return;
    }
    server = served.value.server;
    const contact = await readServerContact(
      controllerFiles(started.controller.directories).serverContact,
    );
    expect(contact.kind).toBe("success");
    if (contact.kind !== "success" || !contact.value.found) {
      return;
    }
    const client = createApiClient(
      { address: contact.value.item.address, token: contact.value.item.token },
      started.controller.ids,
      started.controller.clock,
    );
    const state = await client.call("state", {});
    expect(state.kind).toBe("success");
  } finally {
    if (serving !== undefined) {
      releaseStart(success(started.controller));
      const served = await serving;
      if (served.kind === "success") {
        await served.value.server.stop();
      }
    }
    if (server !== undefined) {
      await server.stop();
    }
    await started.stop();
  }
});

test("STO-42: a second client is served after an error in one record", async () => {
  const home = await makeHome();
  let first: TestController | undefined;
  try {
    first = await startTestController({ home, ids: hexIds() });
    const seeded = await first.seed();
    const stored = first.controller.store.get(workspaceKind, [seeded.workspaceId]);
    if (!stored.found) {
      throw new Error(`There is no workspace ${seeded.workspaceId}.`);
    }
    const otherId = "wsother1";
    const written = await first.controller.store.put(workspaceKind, {
      ...stored.item,
      id: otherId,
      name: "blue",
    });
    expect(written.kind).toBe("success");
    await first.stop();
    first = undefined;

    const database = new Database(join(home, "state", "store.db"));
    try {
      database
        .query("UPDATE records SET value = ? WHERE kind = ? AND key = ?")
        .run("{", "workspace", JSON.stringify([seeded.workspaceId]));
    } finally {
      database.close();
    }

    const second = await startTestController({ home, ids: hexIds() });
    let server: RunningServer | undefined;
    try {
      const served = await serveController(second.controller, { port: 0 });
      expect(served.kind).toBe("success");
      if (served.kind !== "success") {
        return;
      }
      server = served.value;
      const contact = await readServerContact(
        controllerFiles(second.controller.directories).serverContact,
      );
      expect(contact.kind).toBe("success");
      if (contact.kind !== "success" || !contact.value.found) {
        return;
      }
      const connection = {
        address: contact.value.item.address,
        token: contact.value.item.token,
      };
      const firstClient = createApiClient(
        connection,
        second.controller.ids,
        second.controller.clock,
      );
      const secondClient = createApiClient(
        connection,
        second.controller.ids,
        second.controller.clock,
      );
      const seen = await firstClient.call("agent.seen", { id: seeded.workspaceId, turn: 1 });
      expect(seen.kind).toBe("failure");
      if (seen.kind !== "failure") {
        return;
      }
      expect(seen.reason).toBe("object-not-known");
      const state = await secondClient.call("state", {});
      expect(state.kind).toBe("success");
      if (state.kind !== "success") {
        return;
      }
      const value = state.value as {
        objects: { workspace?: { id: string; name: string }[] };
      };
      expect(value.objects.workspace).toHaveLength(1);
      expect(value.objects.workspace?.[0]?.id).toBe(otherId);
      expect(value.objects.workspace?.[0]?.name).toBe("blue");
    } finally {
      if (server !== undefined) {
        await server.stop();
      }
      await second.stop();
    }
  } finally {
    if (first !== undefined) {
      await first.stop();
    }
  }
});
