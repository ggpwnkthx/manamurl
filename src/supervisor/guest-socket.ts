import { chmod, unlink } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { failure, type Outcome, success } from "../shared/outcome";

const LISTEN_FAILURE_TEXT = "the supervisor cannot listen on its socket";
const MAX_LINE_BYTES = 1024 * 1024;
const NOT_AVAILABLE_LINE = '{"ok":false,"e":"not available"}\n';

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function reportError(error: unknown): void {
  process.stderr.write(`manamurl supervisor: ${String(error)}\n`);
}

export async function startGuestSocket(
  path: string,
): Promise<Outcome<{ stop(): Promise<void> }, "cannot_listen">> {
  try {
    await unlink(path);
  } catch (error) {
    if (errorCode(error) !== "ENOENT") {
      return failure("cannot_listen", LISTEN_FAILURE_TEXT);
    }
  }

  const sockets = new Set<Socket>();

  const server: Server = createServer((socket) => {
    sockets.add(socket);
    let pending: Uint8Array = new Uint8Array(0);

    socket.on("close", () => {
      sockets.delete(socket);
    });
    socket.on("error", () => {
      socket.destroy();
    });
    socket.on("data", (chunk: Buffer) => {
      if (pending.length === 0) {
        pending = chunk;
      } else {
        const joined = new Uint8Array(pending.length + chunk.length);
        joined.set(pending);
        joined.set(chunk, pending.length);
        pending = joined;
      }
      for (;;) {
        const newline = pending.indexOf(0x0a);
        if (newline === -1) {
          if (pending.length > MAX_LINE_BYTES) {
            socket.destroy();
          }
          return;
        }
        if (newline > MAX_LINE_BYTES) {
          socket.destroy();
          return;
        }
        pending = pending.subarray(newline + 1);
        if (!socket.destroyed) {
          socket.write(NOT_AVAILABLE_LINE);
        }
      }
    });
  });

  const listened = await new Promise<boolean>((resolve) => {
    const onError = () => {
      resolve(false);
    };
    server.once("error", onError);
    server.listen(path, () => {
      server.off("error", onError);
      resolve(true);
    });
  });

  if (!listened) {
    if (server.listening) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
    return failure("cannot_listen", LISTEN_FAILURE_TEXT);
  }

  try {
    await chmod(path, 0o600);
  } catch (error) {
    reportError(error);
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    try {
      await unlink(path);
    } catch (unlinkError) {
      if (errorCode(unlinkError) !== "ENOENT") {
        reportError(unlinkError);
      }
    }
    return failure("cannot_listen", LISTEN_FAILURE_TEXT);
  }

  server.on("error", reportError);

  let stopped = false;
  const stop = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    stopped = true;
    const closed = new Promise<void>((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
    });
    for (const socket of [...sockets]) {
      socket.destroy();
    }
    await closed;
    try {
      await unlink(path);
    } catch (error) {
      if (errorCode(error) !== "ENOENT") {
        reportError(error);
      }
    }
  };

  return success({ stop });
}
