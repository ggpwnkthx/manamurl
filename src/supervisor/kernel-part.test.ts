import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemIdSource } from "../shared/id-source";
import { LinkSession } from "../shared/link/session";
import { TestClock } from "../testing/test-clock";
import { kernelPart } from "./kernel-part";
import { type Supervisor, startSupervisor } from "./supervisor";

const HELLO_PARAMS = { protocols: [1], supports: [], needs: [] };

function statusText(seccomp: string): string {
  return [
    "CapEff:\t0000000000000000",
    "CapBnd:\t0000000000000000",
    "NoNewPrivs:\t1",
    `Seccomp:\t${seccomp}`,
    "",
  ].join("\n");
}

async function connectClient(
  socketPath: string,
): Promise<{ session: LinkSession; socket: Socket }> {
  const socket = connect({ path: socketPath });
  return new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.once("connect", () => {
      const session = new LinkSession({
        side: "controller",
        send(bytes) {
          socket.write(bytes);
        },
        drop() {
          socket.destroy();
        },
        clock: new TestClock(0),
        handlers: {},
        onEvent() {},
        onData() {},
      });
      socket.on("data", (chunk: Buffer) => {
        session.receive(new Uint8Array(chunk));
      });
      resolve({ session, socket });
    });
  });
}

test("ISO-35 LNK-2: each request reads the kernel status again", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-kernel-part-"));
  const runDirectory = join(parent, "run");
  const socketPath = join(runDirectory, "control.sock");
  const reads: Array<string | { throws: true }> = [
    statusText("2"),
    statusText("0"),
    { throws: true },
    "",
  ];
  let readCount = 0;
  const part = kernelPart(async () => {
    const next = reads[readCount];
    readCount += 1;
    if (next === undefined) {
      throw new Error("the test gave no more reads");
    }
    if (typeof next === "object") {
      throw new Error("the kernel status cannot be read");
    }
    return next;
  });
  let supervisor: Supervisor | undefined;
  let client: { session: LinkSession; socket: Socket } | undefined;

  try {
    const started = await startSupervisor({
      runDirectory,
      clock: new TestClock(0),
      ids: systemIdSource,
      parts: [part],
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    client = await connectClient(socketPath);
    const hello = await client.session.request("hello", HELLO_PARAMS);
    expect(hello.kind).toBe("success");

    const first = await client.session.request("supervisor.report", {});
    expect(first).toEqual({
      kind: "success",
      value: {
        capEff: "0000000000000000",
        capBnd: "0000000000000000",
        noNewPrivs: "1",
        seccomp: "2",
      },
    });

    const second = await client.session.request("supervisor.report", {});
    expect(second).toEqual({
      kind: "success",
      value: {
        capEff: "0000000000000000",
        capBnd: "0000000000000000",
        noNewPrivs: "1",
        seccomp: "0",
      },
    });
    expect(readCount).toBe(2);

    const thrown = await client.session.request("supervisor.report", {});
    expect(thrown.kind).toBe("failure");
    if (thrown.kind === "failure") {
      expect(thrown.message).toBe("the kernel status could not be read");
    }

    const empty = await client.session.request("supervisor.report", {});
    expect(empty.kind).toBe("failure");
    if (empty.kind === "failure") {
      expect(empty.message).toBe("the kernel status has no CapEff line");
    }
    expect(readCount).toBe(4);
  } finally {
    client?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await rm(parent, { recursive: true, force: true });
  }
});
