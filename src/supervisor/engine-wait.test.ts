import { expect, test } from "bun:test";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createServer as createNetServer } from "node:net";
import { requestRead } from "../controller/transport/workspace-link";
import { engineWaitAnswer } from "../shared/link/functions";
import { NESTED_ENGINE_ADDRESS } from "../shared/nested-engine";
import { makeLinkPair } from "../testing/link-pair";
import { TestClock } from "../testing/test-clock";
import { waitForEngine } from "./engine-wait";

type WaitResult = Awaited<ReturnType<typeof waitForEngine>>;

function tick(): Promise<void> {
  return new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}

async function settle(): Promise<void> {
  for (let index = 0; index < 5; index += 1) {
    await tick();
  }
}

async function listen(server: Server, host: string, port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

async function closeServer(server: Server): Promise<void> {
  if (!server.listening) {
    return;
  }
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

function addressOf(server: Server): string {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("the test server has no port");
  }
  return `127.0.0.1:${address.port}`;
}

async function unusedAddress(): Promise<string> {
  const server = createNetServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  const port = address !== null && typeof address !== "string" ? address.port : 0;
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  return `127.0.0.1:${port}`;
}

async function waitToEnd(clock: TestClock, address: string): Promise<WaitResult> {
  const pending = waitForEngine(clock, address);
  let done = false;
  let result: WaitResult | undefined;
  void pending.then((value) => {
    done = true;
    result = value;
  });
  for (let elapsed = 0; elapsed <= 45000 && !done; elapsed += 500) {
    await settle();
    if (done) {
      break;
    }
    clock.advance(500);
  }
  if (result === undefined) {
    return await pending;
  }
  return result;
}

function pingServer(
  onRequest: (request: IncomingMessage, response: ServerResponse) => void,
): Server {
  return createServer((request, response) => {
    if (request.url === "/_ping") {
      onRequest(request, response);
      return;
    }
    response.writeHead(404);
    response.end("not found");
  });
}

test("NST-6: the supervisor confirms only an engine that answers", async () => {
  let tries = 0;
  const late = pingServer((_request, response) => {
    tries += 1;
    if (tries <= 3) {
      response.writeHead(503);
      response.end("not ready");
      return;
    }
    response.writeHead(200);
    response.end("OK");
  });
  const failing = pingServer((_request, response) => {
    response.writeHead(500);
    response.end("broken");
  });

  try {
    await listen(late, "127.0.0.1", 0);
    const readyClock = new TestClock(0);
    expect(await waitToEnd(readyClock, addressOf(late))).toEqual({ ready: true });

    await listen(failing, "127.0.0.1", 0);
    const failingClock = new TestClock(0);
    const failedResult = await waitToEnd(failingClock, addressOf(failing));
    expect(failedResult.ready).toBe(false);
    if (!failedResult.ready) {
      expect(failedResult.cause).toBe("status 500");
    }

    const absentClock = new TestClock(0);
    const absentAddress = await unusedAddress();
    expect(await waitToEnd(absentClock, absentAddress)).toEqual({
      ready: false,
      cause: "no connection",
    });
  } finally {
    await closeServer(late);
    await closeServer(failing);
  }
});

test("LNK-14: a request without details gets true or false", async () => {
  const colon = NESTED_ENGINE_ADDRESS.lastIndexOf(":");
  const host = NESTED_ENGINE_ADDRESS.slice(0, colon);
  const port = Number(NESTED_ENGINE_ADDRESS.slice(colon + 1));
  const mock = pingServer((_request, response) => {
    response.writeHead(200);
    response.end("OK");
  });
  let startedMock = false;
  try {
    try {
      await listen(mock, host, port);
      startedMock = true;
    } catch (error) {
      if (
        typeof error !== "object" ||
        error === null ||
        !("code" in error) ||
        error.code !== "EADDRINUSE"
      ) {
        throw error;
      }
    }

    const pair = await makeLinkPair();
    try {
      const withoutDetails = await requestRead(pair.link, "engine.wait", {}, 1);
      expect(withoutDetails).toEqual({ kind: "success", value: true });
      if (withoutDetails.kind !== "success") {
        return;
      }
      expect(engineWaitAnswer(false, withoutDetails.value)).toEqual({
        kind: "success",
        value: { ready: true },
      });

      const withDetails = await requestRead(pair.link, "engine.wait", { details: true }, 1);
      expect(withDetails).toEqual({ kind: "success", value: { ready: true } });
      if (withDetails.kind !== "success") {
        return;
      }
      const rejected = engineWaitAnswer(false, withDetails.value);
      expect(rejected.kind).toBe("unknown");
    } finally {
      await pair.stop();
    }
  } finally {
    if (startedMock) {
      await closeServer(mock);
    }
  }
});
