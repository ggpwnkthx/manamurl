import { expect, test } from "bun:test";
import { createConnection } from "node:net";
import { join } from "node:path";
import { FrameReader } from "../../shared/link/frames";
import { success } from "../../shared/outcome";
import type { OwnershipRecord } from "../../shared/ownership";
import { makeLinkPair } from "../../testing/link-pair";
import { WorkspaceLinks } from "../lifecycle/workspace-links";
import type { ByteProcess } from "./host-command";
import { type LinkStatus, WorkspaceLink } from "./workspace-link";

function openSocket(path: string, onWrite?: (bytes: Uint8Array) => void): ByteProcess {
  const socket = createConnection(path);
  const outbox: Uint8Array[] = [];
  let connected = false;
  let bytesHandler: ((bytes: Uint8Array) => void) | undefined;
  let endHandler: ((cause: string) => void) | undefined;
  let pendingEnd: string | undefined;
  let endDelivered = false;
  const pendingBytes: Uint8Array[] = [];

  const deliverBytes = (bytes: Uint8Array): void => {
    if (bytesHandler === undefined) {
      pendingBytes.push(bytes);
    } else {
      bytesHandler(bytes);
    }
  };

  const deliverEnd = (cause: string): void => {
    if (endDelivered) {
      return;
    }
    if (endHandler === undefined) {
      pendingEnd = cause;
      return;
    }
    endDelivered = true;
    endHandler(cause);
  };

  socket.on("connect", () => {
    connected = true;
    for (const chunk of outbox) {
      if (socket.destroyed) {
        break;
      }
      socket.write(chunk);
    }
    outbox.length = 0;
  });
  socket.on("data", (chunk: Buffer) => {
    deliverBytes(new Uint8Array(chunk));
  });
  socket.on("end", () => {
    deliverEnd("the supervisor closed the link");
  });
  socket.on("close", () => {
    deliverEnd("the link connection closed");
  });
  socket.on("error", (error: Error) => {
    deliverEnd(error.message);
  });

  return {
    write(bytes: Uint8Array): void {
      onWrite?.(bytes);
      if (socket.destroyed) {
        return;
      }
      if (connected) {
        socket.write(bytes);
      } else {
        outbox.push(bytes);
      }
    },
    onBytes(run: (bytes: Uint8Array) => void): void {
      bytesHandler = run;
      const queued = pendingBytes.splice(0);
      for (const bytes of queued) {
        run(bytes);
      }
    },
    onEnd(run: (cause: string) => void): void {
      endHandler = run;
      if (pendingEnd !== undefined && !endDelivered) {
        const cause = pendingEnd;
        pendingEnd = undefined;
        endDelivered = true;
        run(cause);
      }
    },
    kill(): void {
      socket.destroy();
      deliverEnd("the link process was stopped");
    },
  };
}

function countHellos(reader: FrameReader, bytes: Uint8Array, counter: { count: number }): void {
  const read = reader.push(bytes);
  if (read.kind !== "success") {
    return;
  }
  const decoder = new TextDecoder();
  for (const frame of read.value) {
    if (frame.kind !== 0) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(decoder.decode(frame.payload));
    } catch {
      continue;
    }
    if (typeof parsed !== "object" || parsed === null) {
      continue;
    }
    const message = parsed as { t?: unknown; m?: unknown };
    if (message.t === "req" && message.m === "hello") {
      counter.count += 1;
    }
  }
}

function waitForStatus(
  link: WorkspaceLink,
  accept: (status: LinkStatus) => boolean,
): Promise<LinkStatus> {
  return new Promise<LinkStatus>((resolve) => {
    const initial = link.status();
    if (accept(initial)) {
      resolve(initial);
      return;
    }
    const unsubscribe = link.onStatusChange((status) => {
      if (accept(status)) {
        unsubscribe();
        resolve(status);
      }
    });
  });
}

const owner: OwnershipRecord = {
  version: 1,
  controllerId: "a".repeat(32),
  controllerName: "the owner of the workspace",
  revision: 1,
  changedAt: 10,
};

const otherControllerId = "b".repeat(32);

test("STO-35: a refused link does not connect again", async () => {
  const pair = await makeLinkPair({ owner });
  try {
    const counter = { count: 0 };
    const reader = new FrameReader();
    const link = new WorkspaceLink({
      clock: pair.clock,
      controllerId: otherControllerId,
      open: () =>
        openSocket(join(pair.runDirectory, "control.sock"), (bytes) => {
          countHellos(reader, bytes, counter);
        }),
    });
    const refused = waitForStatus(link, (status) => status.state === "refused");
    link.start();
    const status = await refused;
    expect(status.state).toBe("refused");
    expect(status.cause).toBe("not_owner");
    expect(counter.count).toBe(1);
    pair.clock.advance(600000);
    expect(counter.count).toBe(1);
    link.close();
  } finally {
    await pair.stop();
  }
});

test("STO-35: the caller gets the owner", async () => {
  const pair = await makeLinkPair({ owner });
  try {
    const links = new WorkspaceLinks({
      clock: pair.clock,
      controllerId: otherControllerId,
      open: () => success(openSocket(join(pair.runDirectory, "control.sock"))),
    });
    const connected = await links.connect("workspace-one");
    expect(connected.kind).toBe("failure");
    if (connected.kind === "failure") {
      expect(connected.reason).toBe("not_owner");
    }
    const refused = links.refusal("workspace-one");
    expect(refused.found).toBe(true);
    if (refused.found) {
      expect(refused.item.owner).toEqual({
        controllerId: owner.controllerId,
        controllerName: owner.controllerName,
      });
      expect(typeof refused.item.ownerConnected).toBe("boolean");
    }
    links.close("workspace-one");
    expect(links.refusal("workspace-one").found).toBe(true);
  } finally {
    await pair.stop();
  }
});
