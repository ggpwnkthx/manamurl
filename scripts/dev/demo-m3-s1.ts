import { mkdtempSync, rmSync, statSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { controllerFiles } from "../../src/controller/data-model/controller-files";
import { readServerContact } from "../../src/controller/data-model/server-contact";
import { serveController } from "../../src/server/serve";
import type { RunningServer } from "../../src/server/server";
import { loginCode } from "../../src/shared/api/login";
import { agentSeen } from "../../src/shared/api/state";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { success } from "../../src/shared/outcome";
import { newShortId } from "../../src/shared/records/identifiers";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../../src/shared/records/projects";

const CLIENT = "demo-m3-s1";
const BASE_COMMIT = "0000000000000000000000000000000000000000";

type DemoState = {
  home: string;
  server: RunningServer | undefined;
  controller: Controller | undefined;
};

type CallOptions = {
  token?: string;
  origin?: string;
  operation?: string;
  client?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJsonObject(text: string): Record<string, unknown> | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  return isRecord(value) ? value : undefined;
}

function hexOf(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += byte.toString(16).padStart(2, "0");
  }
  return text;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function fail(step: number, message: string): never {
  throw new StepError(step, message);
}

class StepError extends Error {
  readonly step: number;

  constructor(step: number, message: string) {
    super(message);
    this.step = step;
  }
}

async function callApi(
  baseUrl: string,
  method: string,
  params: object,
  options: CallOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.token !== undefined) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.origin !== undefined) {
    headers.Origin = options.origin;
  }
  if (options.operation !== undefined) {
    headers["Manamurl-Operation"] = options.operation;
  }
  if (options.client !== undefined) {
    headers["Manamurl-Client"] = options.client;
  }
  return fetch(`${baseUrl}/api/${method}`, {
    method: "POST",
    headers,
    body: JSON.stringify(params),
    proxy: false,
  });
}

async function exchangeCode(baseUrl: string, code: string): Promise<Response> {
  return fetch(`${baseUrl}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
    proxy: false,
  });
}

function websocketHandshakeStatus(port: number, path: string, protocols: string): Promise<number> {
  return new Promise((resolve, reject) => {
    let answer = "";
    let settled = false;
    const socket = connect({ host: "127.0.0.1", port }, () => {
      const lines = [
        `GET ${path} HTTP/1.1`,
        `Host: 127.0.0.1:${port}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
        "Sec-WebSocket-Version: 13",
        `Sec-WebSocket-Protocol: ${protocols}`,
      ];
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    });
    const finish = (force: boolean) => {
      if (settled) {
        return;
      }
      const headerEnd = answer.indexOf("\r\n\r\n");
      if (headerEnd < 0 && !force) {
        return;
      }
      if (headerEnd < 0 && answer.length === 0) {
        settled = true;
        reject(new Error("The WebSocket ended before an answer."));
        return;
      }
      settled = true;
      const headerText = headerEnd < 0 ? answer : answer.slice(0, headerEnd);
      const statusLine = headerText.split("\r\n", 1)[0] ?? "";
      const status = Number(statusLine.split(" ")[1]);
      socket.destroy();
      if (Number.isNaN(status)) {
        reject(new Error("The WebSocket handshake gave no status line."));
        return;
      }
      resolve(status);
    };
    socket.on("data", (chunk) => {
      answer += chunk.toString("latin1");
      finish(false);
    });
    socket.on("end", () => {
      finish(true);
    });
    socket.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

async function openController(home: string): Promise<Controller> {
  const started = await startController({
    env: { ...process.env, MANAMURL_HOME: home },
    clock: systemClock,
    ids: systemIdSource,
  });
  if (started.kind !== "success") {
    throw new Error(started.message);
  }
  return started.value;
}

async function seedController(
  controller: Controller,
): Promise<{ projectId: string; workspaceId: string }> {
  const projectId = newShortId(controller.ids);
  const workspaceId = newShortId(controller.ids);
  const project: ProjectRecord = {
    id: projectId,
    name: "demo",
    source: "/demo",
    settings: {},
    approvedAddresses: [],
  };
  const workspace: WorkspaceRecord = {
    id: workspaceId,
    name: "red",
    projectId,
    hostId: "local",
    state: "stopped",
    role: "independent",
    agentStartMark: "started",
    branch: "main",
    baseCommit: BASE_COMMIT,
    startSettings: {},
    archived: false,
    pinned: false,
    lifecycle: {
      taskPrompt: "",
      attempt: 1,
      adopted: false,
      promptTyped: false,
      stateAt: controller.clock.now(),
    },
  };
  const written = await controller.store.transact<string>((tx) => {
    tx.put(projectKind, project);
    tx.put(workspaceKind, workspace);
    return success(true);
  });
  if (written.kind !== "success") {
    throw new Error(written.message);
  }
  return { projectId, workspaceId };
}

async function cleanUp(state: DemoState): Promise<void> {
  if (state.server !== undefined) {
    const server = state.server;
    state.server = undefined;
    await server.stop().catch(() => undefined);
  }
  if (state.controller !== undefined) {
    const controller = state.controller;
    state.controller = undefined;
    await controller.stop().catch(() => undefined);
  }
  rmSync(state.home, { recursive: true, force: true });
}

async function main(): Promise<number> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m3-s1-"));
  const state: DemoState = { home, server: undefined, controller: undefined };
  let currentStep = 1;
  let token: string | undefined;

  try {
    currentStep = 1;
    const controller = await openController(home);
    state.controller = controller;
    const seeded = await seedController(controller);
    const served = await serveController(controller, { port: 0 });
    if (served.kind !== "success") {
      fail(1, `serveController failed: ${served.message}`);
    }
    const server = served.value;
    state.server = server;

    const health = await fetch(`${server.url}/health`, { proxy: false });
    const healthText = await health.text();
    console.log(`health ${health.status} ${healthText}`);
    if (health.status !== 200 || healthText !== "manamurl") {
      fail(1, `health gave ${health.status} with text ${healthText}`);
    }

    const contactPath = controllerFiles(controller.directories).serverContact;
    const contact = await readServerContact(contactPath);
    if (contact.kind !== "success" || !contact.value.found) {
      fail(1, `the server contact file ${contactPath} could not be read`);
    }
    token = contact.value.item.token.reveal();
    const mode = statSync(contactPath).mode & 0o777;
    const modeText = mode.toString(8).padStart(4, "0");
    console.log(`mode ${modeText}`);
    if (mode !== 0o600) {
      fail(1, `the server contact file has mode ${modeText} and not 0600`);
    }
    console.log("STEP 1 OK: /health answers and the server contact file has mode 0600");

    currentStep = 2;
    const noToken = await callApi(server.url, "state", {});
    await noToken.text();
    const withToken = await callApi(server.url, "state", {}, { token });
    await withToken.text();
    console.log(String(noToken.status));
    console.log(String(withToken.status));
    if (noToken.status !== 401 || withToken.status !== 200) {
      fail(
        2,
        `state without a token gave ${noToken.status} and with the token gave ${withToken.status}`,
      );
    }
    console.log("STEP 2 OK: the state needs the token of the contact file");

    currentStep = 3;
    const wrongSocketStatus = await websocketHandshakeStatus(
      server.port,
      "/ws/none",
      "manamurl, incorrect-token",
    );
    console.log(String(wrongSocketStatus));
    if (wrongSocketStatus !== 401) {
      fail(3, `the WebSocket with an incorrect token gave ${wrongSocketStatus}`);
    }
    console.log("STEP 3 OK: a WebSocket with an incorrect token is refused");

    currentStep = 4;
    const issuedResponse = await callApi(server.url, loginCode.name, {}, { token });
    const issuedStatus = issuedResponse.status;
    const issuedText = await issuedResponse.text();
    const issuedBody = parseJsonObject(issuedText);
    const issuedResult = issuedBody?.result;
    const code =
      issuedStatus === 200 && isRecord(issuedResult) && typeof issuedResult.code === "string"
        ? issuedResult.code
        : undefined;
    if (code === undefined) {
      fail(4, `login.code gave ${issuedStatus} without a sign-in code`);
    }
    const firstExchange = await exchangeCode(server.url, code);
    await firstExchange.text();
    const secondExchange = await exchangeCode(server.url, code);
    await secondExchange.text();
    console.log(String(firstExchange.status));
    console.log(String(secondExchange.status));
    if (firstExchange.status !== 200 || secondExchange.status !== 401) {
      fail(
        4,
        `the first exchange gave ${firstExchange.status} and the second gave ${secondExchange.status}`,
      );
    }
    console.log("STEP 4 OK: a sign-in code is exchanged only once");

    currentStep = 5;
    const foreignOrigin = await callApi(
      server.url,
      "state",
      {},
      { token, origin: "http://evil.example" },
    );
    await foreignOrigin.text();
    console.log(String(foreignOrigin.status));
    if (foreignOrigin.status !== 403) {
      fail(5, `a foreign origin gave ${foreignOrigin.status}`);
    }
    console.log("STEP 5 OK: a foreign origin is refused");

    currentStep = 6;
    const operation = hexOf(systemIdSource.randomBytes(16));
    const seenParams = { id: seeded.workspaceId, turn: 1 };
    const firstSeen = await callApi(server.url, agentSeen.name, seenParams, {
      token,
      operation,
      client: CLIENT,
    });
    const firstSeenText = await firstSeen.text();
    const secondSeen = await callApi(server.url, agentSeen.name, seenParams, {
      token,
      operation,
      client: CLIENT,
    });
    const secondSeenText = await secondSeen.text();
    const firstSeenBody = parseJsonObject(firstSeenText);
    const secondSeenBody = parseJsonObject(secondSeenText);
    const firstResult = firstSeenBody?.result;
    const secondResult = secondSeenBody?.result;
    const equal =
      firstSeen.status === 200 &&
      secondSeen.status === 200 &&
      isRecord(firstResult) &&
      isRecord(secondResult) &&
      typeof firstResult.at === "number" &&
      JSON.stringify(firstResult) === JSON.stringify(secondResult);
    console.log(`equal: ${String(equal)}`);
    if (!equal) {
      fail(
        6,
        `the same operation identifier gave ${firstSeen.status} and ${secondSeen.status} with different results`,
      );
    }
    console.log("STEP 6 OK: the same operation identifier gives the same seen mark");

    currentStep = 7;
    if (state.server !== undefined) {
      const oldServer = state.server;
      state.server = undefined;
      await oldServer.stop();
    }
    const oldController = state.controller;
    state.controller = undefined;
    if (oldController !== undefined) {
      await oldController.stop();
    }
    const restarted = await openController(home);
    state.controller = restarted;
    const restartedServed = await serveController(restarted, { port: 0 });
    if (restartedServed.kind !== "success") {
      fail(7, `the second serveController failed: ${restartedServed.message}`);
    }
    const restartedServer = restartedServed.value;
    state.server = restartedServer;
    const afterRestart = await callApi(restartedServer.url, "state", {}, { token });
    await afterRestart.text();
    console.log(String(afterRestart.status));
    if (afterRestart.status !== 200) {
      fail(7, `state with the old token after a restart gave ${afterRestart.status}`);
    }
    console.log("STEP 7 OK: the old token still works after a restart");

    console.log("M3-S1 DEMO PASSED");
    return 0;
  } catch (error) {
    const step = error instanceof StepError ? error.step : currentStep;
    console.error(`STEP ${step} FAILED: ${errorMessage(error)}`);
    return 1;
  } finally {
    await cleanUp(state);
  }
}

process.exitCode = await main();
