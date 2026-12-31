import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger, type Logger } from "../controller/diagnostics/logger";
import { createSecretRegistry } from "../controller/diagnostics/redact";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { DEFAULT_ADDRESS, DEFAULT_PORT, startServer } from "./server";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

function makeLogger(clock: TestClock): Logger {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-server-"));
  directories.push(directory);
  return createLogger({
    file: join(directory, "controller.log"),
    component: "server",
    clock,
    registry: createSecretRegistry(),
    onLogFailure: () => undefined,
  });
}

function nonLoopbackIpv4Addresses(): string[] {
  const addresses: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    if (entries === undefined) {
      continue;
    }
    for (const entry of entries) {
      if (entry.family === "IPv4" && !entry.address.startsWith("127.")) {
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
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

test("API-1: health answers only the word manamurl without a token", async () => {
  const clock = new TestClock(0);
  const logger = makeLogger(clock);
  const started = await startServer({
    port: 0,
    clock,
    ids: new SequenceIdSource(),
    logger,
  });
  expect(started.kind).toBe("success");
  if (started.kind !== "success") {
    return;
  }
  const running = started.value;
  try {
    const response = await fetch(`${running.url}/health`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain");
    const text = await response.text();
    expect(text).toBe("manamurl");
    expect(text).toHaveLength(8);
  } finally {
    await running.stop();
  }
});

test("API-1 CMP-11: the default is port 4310 on the loopback address", async () => {
  expect(DEFAULT_PORT).toBe(4310);
  expect(DEFAULT_ADDRESS).toBe("127.0.0.1");
  const clock = new TestClock(0);
  const logger = makeLogger(clock);
  const started = await startServer({
    port: 0,
    clock,
    ids: new SequenceIdSource(),
    logger,
  });
  expect(started.kind).toBe("success");
  if (started.kind !== "success") {
    return;
  }
  const running = started.value;
  expect(running.address).toBe("127.0.0.1");
  try {
    for (const address of nonLoopbackIpv4Addresses()) {
      expect(await connectionResult(address, running.port)).toBe("ECONNREFUSED");
    }
  } finally {
    await running.stop();
  }
});

test("CMP-11: an address that is in use is a failure", async () => {
  const clock = new TestClock(0);
  const logger = makeLogger(clock);
  const first = await startServer({
    port: 0,
    clock,
    ids: new SequenceIdSource(),
    logger,
  });
  expect(first.kind).toBe("success");
  if (first.kind !== "success") {
    return;
  }
  const running = first.value;
  try {
    const second = await startServer({
      port: running.port,
      clock,
      ids: new SequenceIdSource(),
      logger,
    });
    expect(second.kind).toBe("failure");
    if (second.kind === "failure") {
      expect(second.reason).toBe("address-in-use");
    }
    const response = await fetch(`${running.url}/health`);
    expect(response.status).toBe(200);
  } finally {
    await running.stop();
  }
});

test("CMP-11 THR-36: an address that is not loopback needs the encrypted route", async () => {
  const clock = new TestClock(0);
  const logger = makeLogger(clock);
  for (const address of ["0.0.0.0", "localhost"]) {
    const result = await startServer({
      address,
      port: 0,
      clock,
      ids: new SequenceIdSource(),
      logger,
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("address-not-permitted");
      expect(result.message).toBe(`The address ${address} is not a loopback address.`);
    }
  }
  const allowed = await startServer({
    address: "0.0.0.0",
    port: 0,
    encryptedRoute: true,
    clock,
    ids: new SequenceIdSource(),
    logger,
  });
  expect(allowed.kind).toBe("success");
  if (allowed.kind === "success") {
    try {
      expect(allowed.value.address).toBe("0.0.0.0");
    } finally {
      await allowed.value.stop();
    }
  }
});
