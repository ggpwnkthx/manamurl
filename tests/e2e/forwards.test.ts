import { afterAll, beforeAll, expect, test } from "bun:test";
import { openForward } from "../../src/controller/transport/forward";
import { systemClock } from "../../src/shared/clock";
import type { ForwardChannel, ForwardSocket } from "../../src/shared/forward-channel";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { type LinkedWorkspace, makeLinkedWorkspace } from "../../src/testing/linked-workspace";

const encoder = new TextEncoder();

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  let length = 0;
  for (const chunk of chunks) {
    length += chunk.byteLength;
  }
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return joined;
}

type ClientSocket = {
  readonly socket: ForwardSocket;
  readonly text: () => string;
  readonly ended: Promise<void>;
};

function makeClientSocket(): ClientSocket {
  const chunks: Uint8Array[] = [];
  let resolveEnd: (() => void) | undefined;
  const ended = new Promise<void>((resolve) => {
    resolveEnd = resolve;
  });
  const socket: ForwardSocket = {
    write(data: Uint8Array): boolean {
      chunks.push(data.slice());
      return true;
    },
    end(): void {
      resolveEnd?.();
    },
    reset(): void {},
    pause(): void {},
    resume(): void {},
  };
  return {
    socket,
    text: () => new TextDecoder().decode(concatBytes(chunks)),
    ended,
  };
}

async function waitEnded(ended: Promise<void>, timeoutMs: number): Promise<void> {
  let cancel: (() => void) | undefined;
  try {
    await Promise.race([
      ended,
      new Promise<void>((_, reject) => {
        cancel = systemClock.after(timeoutMs, () => {
          reject(new Error(`the forwarded connection did not end in ${timeoutMs} ms`));
        });
      }),
    ]);
  } finally {
    cancel?.();
  }
}

async function openToServer(
  linked: LinkedWorkspace,
  port: number,
  timeoutMs: number,
): Promise<{ channel: ForwardChannel; socket: ClientSocket }> {
  const deadline = systemClock.now() + timeoutMs;
  for (;;) {
    const client = makeClientSocket();
    const answer = await openForward(linked.link, port, client.socket);
    if (answer.kind === "success") {
      return { channel: answer.value, socket: client };
    }
    if (answer.kind === "failure" && answer.reason === "refused") {
      if (systemClock.now() >= deadline) {
        throw new Error(`the server on port ${port} stayed refused for ${timeoutMs} ms`);
      }
      await new Promise<void>((resolve) => {
        systemClock.after(200, () => resolve());
      });
      continue;
    }
    throw new Error(answer.message);
  }
}

function recordOf(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} is not an object`);
  }
  return value as Record<string, unknown>;
}

function hasHostPort(ports: Record<string, unknown>): boolean {
  for (const value of Object.values(ports)) {
    if (!Array.isArray(value)) {
      continue;
    }
    for (const binding of value) {
      if (
        typeof binding === "object" &&
        binding !== null &&
        !Array.isArray(binding) &&
        typeof (binding as Record<string, unknown>).HostPort === "string" &&
        ((binding as Record<string, unknown>).HostPort as string).length > 0
      ) {
        return true;
      }
    }
  }
  return false;
}

forEachTarget("forwards", (target: E2eTarget) => {
  let linked: LinkedWorkspace | undefined;

  beforeAll(async () => {
    linked = await makeLinkedWorkspace(target);
    await linked.exec([
      "sh",
      "-c",
      "cd /workspace && python3 -m http.server 8000 >/dev/null 2>&1 &",
    ]);
  });

  afterAll(async () => {
    if (linked !== undefined) {
      await linked.cleanup();
    }
  });

  test("TRN-44: a forwarded connection reaches a server in a workspace", async () => {
    if (linked === undefined) {
      throw new Error("the linked workspace is not ready");
    }
    const opened = await openToServer(linked, 8000, 20000);
    opened.channel.fromSocket(encoder.encode("GET / HTTP/1.0\r\n\r\n"));
    await waitEnded(opened.socket.ended, 20000);
    const text = opened.socket.text();
    const firstLine = text.split(/\r?\n/)[0] ?? "";
    expect(firstLine).toContain("200 OK");
    expect(text).toContain("Directory listing for /");

    const inspected = await linked.engine.inspect("container", linked.main);
    if (inspected.kind !== "success") {
      throw new Error(inspected.message);
    }
    expect(inspected.value.found).toBe(true);
    if (!inspected.value.found) {
      throw new Error(`the container ${linked.main} is absent`);
    }
    const report = recordOf(inspected.value.item, "the container report");
    const settings =
      report.NetworkSettings === undefined || report.NetworkSettings === null
        ? {}
        : recordOf(report.NetworkSettings, "the network settings");
    const ports =
      settings.Ports === undefined || settings.Ports === null
        ? {}
        : recordOf(settings.Ports, "the port bindings");
    expect(hasHostPort(ports)).toBe(false);
  });

  test("TRN-44: a port without a server is refused in a workspace", async () => {
    if (linked === undefined) {
      throw new Error("the linked workspace is not ready");
    }
    const client = makeClientSocket();
    const answer = await openForward(linked.link, 8001, client.socket);
    expect(answer.kind).toBe("failure");
    if (answer.kind === "failure") {
      expect(answer.reason).toBe("refused");
    }
  });
});
