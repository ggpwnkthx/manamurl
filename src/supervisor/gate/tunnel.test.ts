import { afterEach, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { request as httpRequest } from "node:http";
import {
  connect as connectNet,
  createServer as createNetServer,
  type Server as NetServer,
  type Socket,
} from "node:net";
import { connect as connectTls, createServer as createTlsServer, type TLSSocket } from "node:tls";
import { failure, type Outcome, success } from "../../shared/outcome";
import { makeTestAuthority, makeTestCertificate } from "../../testing/certificates";
import { TestClock } from "../../testing/test-clock";
import { startProxy } from "./proxy";

const CONNECT_REQUEST = "CONNECT example.test:443 HTTP/1.1\r\nHost: example.test:443\r\n\r\n";

type Cleanup = () => void | Promise<void>;
const cleanups: Cleanup[] = [];

function addCleanup(cleanup: Cleanup): void {
  cleanups.push(cleanup);
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup !== undefined) {
      await cleanup();
    }
  }
});

function yieldTurn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function listenServer(server: NetServer): Promise<number> {
  const sockets = new Set<Socket>();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => {
      sockets.delete(socket);
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  addCleanup(async () => {
    for (const socket of sockets) {
      socket.destroy();
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("the test server has no port");
  }
  return address.port;
}

function connectLocal(port: number, allowHalfOpen = true): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connectNet({ host: "127.0.0.1", port, allowHalfOpen });
    const onConnect = () => {
      socket.off("error", onError);
      resolve(socket);
    };
    const onError = (error: Error) => {
      socket.off("connect", onConnect);
      reject(error);
    };
    socket.once("connect", onConnect);
    socket.once("error", onError);
  });
}

async function startTestProxy(
  connect: (address: string, port: number) => Promise<Outcome<Socket>>,
): Promise<{ port: number }> {
  const proxy = startProxy({
    rules: { mode: "public" },
    resolve: async () => success(["1.1.1.1"]),
    connect,
    log: () => {},
    clock: new TestClock(1000),
  });
  const listening = await proxy.listen("127.0.0.1", 0);
  if (listening.kind !== "success") {
    throw new Error("the test proxy did not listen");
  }
  addCleanup(async () => {
    await proxy.close();
  });
  return { port: listening.value.port };
}

class SocketRead {
  private readonly chunks: Buffer[] = [];
  private readonly waiters: (() => void)[] = [];
  private readonly socket: Socket;
  private endedFlag = false;
  private closedFlag = false;
  private failure: Error | undefined;

  constructor(socket: Socket) {
    this.socket = socket;
    socket.on("data", (chunk: Buffer) => {
      this.chunks.push(Buffer.from(chunk));
      this.wake();
    });
    socket.once("end", () => {
      this.endedFlag = true;
      this.wake();
    });
    socket.once("close", () => {
      this.closedFlag = true;
      this.wake();
    });
    socket.once("error", (error: Error) => {
      this.failure = error;
      this.wake();
    });
  }

  bytes(): Buffer {
    return Buffer.concat(this.chunks);
  }

  get ended(): boolean {
    return this.endedFlag;
  }

  private wake(): void {
    const waiting = this.waiters.splice(0);
    for (const wake of waiting) {
      wake();
    }
  }

  nextChange(): Promise<void> {
    return new Promise((resolve) => {
      this.waiters.push(resolve);
    });
  }

  async waitFor(condition: () => boolean, description: string): Promise<void> {
    while (!condition()) {
      if (this.failure !== undefined) {
        throw this.failure;
      }
      if (this.endedFlag || this.closedFlag) {
        throw new Error(`the socket ended before ${description}`);
      }
      await this.nextChange();
    }
  }

  destroy(): void {
    this.socket.destroy();
  }
}

function headOf(bytes: Buffer): string | undefined {
  const end = bytes.indexOf("\r\n\r\n");
  if (end === -1) {
    return undefined;
  }
  return bytes.subarray(0, end + 4).toString("utf8");
}

async function waitForHead(read: SocketRead): Promise<string> {
  await read.waitFor(() => headOf(read.bytes()) !== undefined, "the response head");
  const head = headOf(read.bytes());
  if (head === undefined) {
    throw new Error("the response head is absent");
  }
  return head;
}

function openTlsTunnel(
  proxyPort: number,
  tlsPort: number,
  authorityPem: string,
): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1",
      port: proxyPort,
      method: "CONNECT",
      path: `localhost:${tlsPort}`,
      headers: { host: `localhost:${tlsPort}` },
    });
    request.once("error", reject);
    request.once("connect", (response, socket, head) => {
      if (response.statusCode !== 200) {
        socket.destroy();
        reject(new Error(`the proxy answered ${response.statusCode ?? 0}`));
        return;
      }
      if (head.length > 0) {
        socket.unshift(head);
      }
      const tlsSocket = connectTls({
        socket,
        host: "localhost",
        servername: "localhost",
        ca: authorityPem,
      });
      const onError = (error: Error) => {
        reject(error);
      };
      tlsSocket.once("error", onError);
      tlsSocket.once("secureConnect", () => {
        tlsSocket.off("error", onError);
        resolve(tlsSocket);
      });
    });
    request.end();
  });
}

test("EGR-36: 200 comes only after the destination accepted", async () => {
  const destinationServer = createNetServer({ allowHalfOpen: true }, (socket) => {
    socket.on("error", () => {});
  });
  const destinationPort = await listenServer(destinationServer);

  let resolveConnect: ((outcome: Outcome<Socket>) => void) | undefined;
  let signalConnect: (() => void) | undefined;
  const connectStarted = new Promise<void>((resolve) => {
    signalConnect = resolve;
  });
  const { port } = await startTestProxy(
    (_address, _port) =>
      new Promise<Outcome<Socket>>((resolve) => {
        resolveConnect = resolve;
        signalConnect?.();
      }),
  );

  const client = await connectLocal(port);
  const read = new SocketRead(client);
  addCleanup(() => read.destroy());
  client.write(CONNECT_REQUEST);
  await connectStarted;
  await yieldTurn();
  await yieldTurn();
  expect(read.bytes().length).toBe(0);

  const remote = await connectLocal(destinationPort);
  if (resolveConnect === undefined) {
    throw new Error("the proxy did not call connect");
  }
  resolveConnect(success(remote));

  const head = await waitForHead(read);
  expect(head.split("\r\n")[0]).toBe("HTTP/1.1 200 Connection Established");

  const { port: failingPort } = await startTestProxy(async () => failure("refused", "x"));
  const failingClient = await connectLocal(failingPort);
  const failingRead = new SocketRead(failingClient);
  addCleanup(() => failingRead.destroy());
  failingClient.write(CONNECT_REQUEST);
  const failingHead = await waitForHead(failingRead);
  expect(failingHead.split("\r\n")[0]).toBe("HTTP/1.1 502 Bad Gateway");
});

test("EGR-37: encrypted data passes unchanged", async () => {
  const authority = await makeTestAuthority();
  const certificate = await makeTestCertificate(authority, "localhost");
  const clientPayload = randomBytes(5 * 1024 * 1024);
  const serverPayload = randomBytes(5 * 1024 * 1024);

  const serverHash = createHash("sha256");
  let serverBytes = 0;
  let resolveServerDone: (() => void) | undefined;
  let rejectServerDone: ((error: Error) => void) | undefined;
  const serverDone = new Promise<void>((resolve, reject) => {
    resolveServerDone = resolve;
    rejectServerDone = reject;
  });

  const tlsServer = createTlsServer(
    {
      allowHalfOpen: true,
      key: certificate.key,
      cert: certificate.certificate,
    },
    (socket) => {
      socket.on("data", (chunk: Buffer) => {
        serverHash.update(chunk);
        serverBytes += chunk.length;
      });
      socket.once("error", (error: Error) => {
        rejectServerDone?.(error);
      });
      socket.once("end", () => {
        resolveServerDone?.();
      });
      socket.end(serverPayload);
    },
  );
  const tlsPort = await listenServer(tlsServer);

  const { port: proxyPort } = await startTestProxy(async () => {
    const socket = await connectLocal(tlsPort);
    return success(socket);
  });

  const tlsSocket = await openTlsTunnel(proxyPort, tlsPort, certificate.authorityPem);
  addCleanup(() => {
    tlsSocket.destroy();
  });

  const clientHash = createHash("sha256");
  let clientBytes = 0;
  let resolveClientEnd: (() => void) | undefined;
  let rejectClientEnd: ((error: Error) => void) | undefined;
  const clientEnded = new Promise<void>((resolve, reject) => {
    resolveClientEnd = resolve;
    rejectClientEnd = reject;
  });
  tlsSocket.on("data", (chunk: Buffer) => {
    clientHash.update(chunk);
    clientBytes += chunk.length;
  });
  tlsSocket.once("error", (error: Error) => {
    rejectClientEnd?.(error);
  });
  tlsSocket.once("end", () => {
    resolveClientEnd?.();
  });
  tlsSocket.end(clientPayload);

  await Promise.all([serverDone, clientEnded]);
  expect(clientBytes).toBe(serverPayload.length);
  expect(serverBytes).toBe(clientPayload.length);
  expect(clientHash.digest("hex")).toBe(createHash("sha256").update(serverPayload).digest("hex"));
  expect(serverHash.digest("hex")).toBe(createHash("sha256").update(clientPayload).digest("hex"));
});

test("EGR-37: one closed direction keeps the other open", async () => {
  const reply = randomBytes(1000);
  let signalServerEnd: (() => void) | undefined;
  const serverSawEnd = new Promise<void>((resolve) => {
    signalServerEnd = resolve;
  });
  const destinationServer = createNetServer({ allowHalfOpen: true }, (socket) => {
    socket.on("error", () => {});
    socket.on("data", () => {});
    socket.once("end", () => {
      signalServerEnd?.();
      socket.end(reply);
    });
  });
  const destinationPort = await listenServer(destinationServer);

  const { port: proxyPort } = await startTestProxy(async () => {
    const socket = await connectLocal(destinationPort);
    return success(socket);
  });

  const client = await connectLocal(proxyPort);
  const read = new SocketRead(client);
  addCleanup(() => read.destroy());
  client.write(CONNECT_REQUEST);
  const head = await waitForHead(read);
  expect(head.split("\r\n")[0]).toBe("HTTP/1.1 200 Connection Established");
  const headEnd = read.bytes().indexOf("\r\n\r\n") + 4;

  client.end();
  await serverSawEnd;
  await read.waitFor(() => read.ended, "the end after 1000 bytes");
  const body = read.bytes().subarray(headEnd);
  expect(body.length).toBe(1000);
  expect(body.equals(reply)).toBe(true);
});
