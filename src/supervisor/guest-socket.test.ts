import { expect, test } from "bun:test";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startGuestSocket } from "./guest-socket";

type Client = {
  readonly socket: Socket;
  nextLine(): Promise<string>;
};

function connectClient(socketPath: string): Promise<Client> {
  const socket = connect({ path: socketPath });
  let buffer = "";
  const received: string[] = [];
  const waiters: ((line: string) => void)[] = [];
  socket.on("data", (chunk: Buffer) => {
    buffer += chunk.toString("utf8");
    for (;;) {
      const newline = buffer.indexOf("\n");
      if (newline === -1) {
        break;
      }
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      const waiter = waiters.shift();
      if (waiter === undefined) {
        received.push(line);
      } else {
        waiter(line);
      }
    }
  });
  return new Promise<Client>((resolve, reject) => {
    socket.once("error", reject);
    socket.once("connect", () => {
      resolve({
        socket,
        nextLine(): Promise<string> {
          const line = received.shift();
          if (line !== undefined) {
            return Promise.resolve(line);
          }
          return new Promise<string>((resolveLine) => {
            waiters.push(resolveLine);
          });
        },
      });
    });
  });
}

test("CMP-8: the guest socket answers and stays open", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-guest-socket-"));
  const socketPath = join(parent, "guest.sock");
  let server: { stop(): Promise<void> } | undefined;
  const clients: Client[] = [];

  try {
    const started = await startGuestSocket(socketPath);
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    server = started.value;

    expect((await stat(socketPath)).mode & 0o777).toBe(0o600);

    const first = await connectClient(socketPath);
    clients.push(first);
    first.socket.write('{"t":"req","id":1,"m":"ping","p":{}}\n');
    first.socket.write('{"t":"req","id":2,"m":"ping","p":{}}\n');
    const expected = '{"ok":false,"e":"not available"}';
    expect(await first.nextLine()).toBe(expected);
    expect(await first.nextLine()).toBe(expected);

    const broken = await connectClient(socketPath);
    clients.push(broken);
    broken.socket.write("half a line");
    broken.socket.destroy();

    const second = await connectClient(socketPath);
    clients.push(second);
    second.socket.write("hello\n");
    expect(await second.nextLine()).toBe(expected);
  } finally {
    for (const client of clients) {
      client.socket.destroy();
    }
    if (server !== undefined) {
      await server.stop();
    }
    await rm(parent, { recursive: true, force: true });
  }
});
