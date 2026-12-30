import { expect, test } from "bun:test";
import { createServer, type Server, type Socket } from "node:net";
import { failure, success } from "../../shared/outcome";
import { TestClock } from "../../testing/test-clock";
import { runGateCheck } from "./gate-check";
import { startProxy } from "./proxy";

function listenServer(server: Server, host: string, port: number): Promise<void> {
  return new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen({ host, port }, () => {
      server.removeListener("error", rejectListen);
      resolveListen();
    });
  });
}

function closeServer(server: Server, sockets: Set<Socket>): Promise<void> {
  for (const socket of sockets) {
    socket.destroy();
  }
  return new Promise((resolveClose) => {
    server.close(() => resolveClose());
  });
}

test("EGR-52: the check sees a proxy, no proxy and a silent server", async () => {
  const clock = new TestClock(0);
  const printed: string[] = [];
  const proxy = startProxy({
    rules: { mode: "public" },
    resolve: async () => success(["10.0.0.1"]),
    connect: async () => failure("connect_failed", "not connected"),
    log: () => {},
    clock: new TestClock(0),
  });
  const listening = await proxy.listen("127.0.0.2", 3128);
  expect(listening.kind).toBe("success");
  try {
    const answered = await runGateCheck("127.0.0.2", {
      clock,
      print: (line) => printed.push(line),
    });
    expect(answered).toBe(0);
    expect(printed).toEqual(["answers"]);
  } finally {
    await proxy.close();
  }

  const closedPrinted: string[] = [];
  const closed = await runGateCheck("127.0.0.3", {
    clock: new TestClock(0),
    print: (line) => closedPrinted.push(line),
  });
  expect(closed).toBe(1);

  const sockets = new Set<Socket>();
  let accept: (() => void) | undefined;
  const accepted = new Promise<void>((resolveAccept) => {
    accept = resolveAccept;
  });
  const silent = createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("data", () => {});
    accept?.();
  });
  await listenServer(silent, "127.0.0.4", 3128);
  try {
    const silentClock = new TestClock(0);
    const silentPrinted: string[] = [];
    const resultPromise = runGateCheck("127.0.0.4", {
      clock: silentClock,
      print: (line) => silentPrinted.push(line),
    });
    await accepted;
    silentClock.advance(2000);
    expect(await resultPromise).toBe(1);
    expect(silentPrinted).toEqual(["no answer in 2 seconds"]);
  } finally {
    await closeServer(silent, sockets);
  }
});
