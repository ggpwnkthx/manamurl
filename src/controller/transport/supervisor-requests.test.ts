import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { Bug } from "../../shared/bug";
import { systemClock } from "../../shared/clock";
import { systemIdSource } from "../../shared/id-source";
import { LINK_CATALOG, type LinkCatalogEntry } from "../../shared/link/catalog";
import { success } from "../../shared/outcome";
import { requestController, startSupervisor } from "../../supervisor/supervisor";
import { realEnvironment } from "../../testing/isolation";
import {
  defaultScript,
  startTestSupervisor,
  type TestSupervisor,
} from "../../testing/test-supervisor";
import type { HostEngine } from "../containers/host-engine";
import type { ByteProcess } from "./host-command";
import {
  notAvailable,
  registerSupervisorRequests,
  requestHandlerOf,
  type SupervisorRequestHandler,
} from "./supervisor-requests";
import { workspaceLink } from "./workspace-link";

const agentStatusCatalog: Record<string, LinkCatalogEntry> = {
  ...LINK_CATALOG,
  "agent.status": {
    sender: "supervisor",
    seconds: 60,
    repeat: "read",
    params: z.object({ workspaceId: z.string().optional() }),
    answer: z.string(),
  },
};

function engineWithOpen(open: () => ByteProcess): HostEngine {
  return {
    facts: {
      engine: "podman",
      version: "5.0.0",
      architecture: "x86_64",
      seccomp: "yes",
      appArmor: "yes",
    },
    read() {
      throw new Bug("this test engine does not run commands");
    },
    change() {
      throw new Bug("this test engine does not run commands");
    },
    run() {
      throw new Bug("this test engine does not run commands");
    },
    inspect() {
      throw new Bug("this test engine does not run commands");
    },
    readHostFile() {
      throw new Bug("this test engine does not read host files");
    },
    openStream() {
      return open();
    },
  };
}

function socketProcess(socketPath: string): ByteProcess {
  const socket = createConnection(socketPath);
  const byteHandlers: Array<(bytes: Uint8Array) => void> = [];
  const endHandlers: Array<(cause: string) => void> = [];
  let ended = false;
  const end = (cause: string): void => {
    if (ended) {
      return;
    }
    ended = true;
    for (const run of endHandlers) {
      run(cause);
    }
  };
  socket.on("data", (chunk: Buffer) => {
    for (const run of byteHandlers) {
      run(new Uint8Array(chunk));
    }
  });
  socket.on("end", () => end("the supervisor socket ended"));
  socket.on("close", () => end("the supervisor socket closed"));
  socket.on("error", (error: Error) => end(`the supervisor socket failed: ${error.message}`));
  return {
    write(bytes) {
      socket.write(Buffer.from(bytes));
    },
    onBytes(run) {
      byteHandlers.push(run);
    },
    onEnd(run) {
      endHandlers.push(run);
    },
    kill() {
      socket.destroy();
    },
  };
}

function childProcess(argv: string[]): ByteProcess {
  const child = Bun.spawn(argv, {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...realEnvironment },
  });
  const stderrText = new Response(child.stderr).text();
  const byteHandlers: Array<(bytes: Uint8Array) => void> = [];
  const endHandlers: Array<(cause: string) => void> = [];
  let ended = false;
  const end = (cause: string): void => {
    if (ended) {
      return;
    }
    ended = true;
    for (const run of endHandlers) {
      run(cause);
    }
  };
  void (async () => {
    const reader = child.stdout.getReader();
    while (true) {
      const read = await reader.read();
      if (read.done) {
        break;
      }
      if (read.value !== undefined) {
        for (const run of byteHandlers) {
          run(read.value);
        }
      }
    }
  })();
  void child.exited.then(async (code) => {
    const text = await stderrText;
    end(
      code === 0 ? "the test supervisor ended" : `the test supervisor ended with ${code}: ${text}`,
    );
  });
  return {
    write(bytes) {
      child.stdin.write(bytes);
      void child.stdin.flush();
    },
    onBytes(run) {
      byteHandlers.push(run);
    },
    onEnd(run) {
      endHandlers.push(run);
    },
    kill() {
      child.kill();
    },
  };
}

async function waitForCondition(
  condition: () => Promise<boolean>,
  label: string,
  timeoutMs: number,
): Promise<void> {
  const deadline = systemClock.now() + timeoutMs;
  for (;;) {
    if (await condition()) {
      return;
    }
    if (systemClock.now() >= deadline) {
      throw new Error(`not done in ${timeoutMs} ms: ${label}`);
    }
    await new Promise<void>((resolve) => {
      systemClock.after(10, () => resolve());
    });
  }
}

function waitForOpen(link: ReturnType<typeof workspaceLink>): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const deadline = systemClock.now() + 5_000;
    const check = (): void => {
      const status = link.status();
      if (status.state === "open") {
        resolve();
        return;
      }
      if (status.state === "refused" || status.state === "closed") {
        reject(new Error(`the link did not open: ${status.cause ?? status.state}`));
        return;
      }
      if (systemClock.now() >= deadline) {
        reject(new Error(`the link did not open: ${status.state}`));
        return;
      }
      systemClock.after(10, check);
    };
    check();
  });
}

test("CMP-19: each end answers a request of the other end", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-supervisor-requests-"));
  const started = await startSupervisor({
    runDirectory: directory,
    clock: systemClock,
    ids: systemIdSource,
    parts: [],
    catalog: agentStatusCatalog,
  });
  if (started.kind !== "success") {
    rmSync(directory, { recursive: true, force: true });
    throw new Error(started.message);
  }
  const supervisor = started.value;
  const calls: Array<{ workspaceId: string; method: string; params: unknown }> = [];
  const handle: SupervisorRequestHandler = async (workspaceId, method, params) => {
    calls.push({ workspaceId, method, params });
    return success("the agent status");
  };
  const link = workspaceLink(
    engineWithOpen(() => socketProcess(join(directory, "control.sock"))),
    "main",
    "aaaaaa",
    { clock: systemClock, catalog: agentStatusCatalog, handle },
  );
  try {
    link.start();
    await waitForOpen(link);
    const pingPromise = link.request("ping", {});
    const statusPromise = requestController(supervisor, "agent.status", {});
    const [ping, status] = await Promise.all([pingPromise, statusPromise]);
    expect(ping.kind).toBe("success");
    if (ping.kind === "success") {
      expect(ping.value).toBe("pong");
    }
    expect(status.kind).toBe("success");
    if (status.kind === "success") {
      expect(status.value).toBe("the agent status");
    }
    expect(calls).toEqual([{ workspaceId: "aaaaaa", method: "agent.status", params: {} }]);
  } finally {
    link.close();
    await supervisor.stop();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("TRN-36: other supervisor requests are refused", async () => {
  const supervisor = await startTestSupervisor(defaultScript());
  let handleCalls = 0;
  const handle: SupervisorRequestHandler = async () => {
    handleCalls += 1;
    return success(null);
  };
  const link = workspaceLink(
    engineWithOpen(() => childProcess(supervisor.argv)),
    "main",
    "aaaaaa",
    { clock: systemClock, handle },
  );
  try {
    link.start();
    await waitForOpen(link);
    const names = ["workspace.remove", "ping", "agent.", "agent.nothing"];
    for (const name of names) {
      await supervisor.send({ request: name, params: {} });
    }
    await waitForCondition(
      async () => (await supervisor.answers()).length >= names.length,
      "four answers from the controller",
      5_000,
    );
    const answers = await supervisor.answers();
    expect(answers).toHaveLength(names.length);
    for (let index = 0; index < names.length; index++) {
      const answer = answers[index] as { ok?: unknown; e?: unknown };
      expect(answer.ok).toBe(false);
      expect(answer.e).toBe(`not permitted: ${names[index]}`);
    }
    expect(handleCalls).toBe(0);
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("TRN-36: a workspace cannot name a different workspace", async () => {
  const supervisor: TestSupervisor = await startTestSupervisor(defaultScript());
  const calls: Array<{ workspaceId: string; method: string; params: unknown }> = [];
  const handle: SupervisorRequestHandler = async (workspaceId, method, params) => {
    calls.push({ workspaceId, method, params });
    return success("the status");
  };
  const link = workspaceLink(
    engineWithOpen(() => childProcess(supervisor.argv)),
    "main",
    "aaaaaa",
    { clock: systemClock, catalog: agentStatusCatalog, handle },
  );
  try {
    link.start();
    await waitForOpen(link);
    await supervisor.send({
      request: "agent.status",
      params: { workspaceId: "bbbbbb" },
    });
    await waitForCondition(async () => calls.length >= 1, "the handle call", 5_000);
    expect(calls[0]?.workspaceId).toBe("aaaaaa");
    expect(calls[0]?.method).toBe("agent.status");
    expect(calls[0]?.params).toEqual({ workspaceId: "bbbbbb" });
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("CMP-19: the handler with the longest prefix answers", async () => {
  const controller = {};
  const first: SupervisorRequestHandler = async (_workspaceId, method) =>
    success(`first:${method}`);
  const second: SupervisorRequestHandler = async () => success("second");
  registerSupervisorRequests(controller, "agent.", first);
  registerSupervisorRequests(controller, "agent.publish", second);
  expect(() => registerSupervisorRequests(controller, "agent.", first)).toThrow(Bug);
  const handler = requestHandlerOf(controller);
  const publish = await handler("aaaaaa", "agent.publish", {});
  expect(publish.kind).toBe("success");
  if (publish.kind === "success") {
    expect(publish.value).toBe("second");
  }
  const status = await handler("aaaaaa", "agent.status", {});
  expect(status.kind).toBe("success");
  if (status.kind === "success") {
    expect(status.value).toBe("first:agent.status");
  }
  const device = await handler("aaaaaa", "device.open", {});
  expect(device.kind).toBe("failure");
  if (device.kind === "failure") {
    expect(device.reason).toBe("not_ready");
    expect(device.message).toBe("This operation is not available.");
  }
  const other = {};
  const otherHandler = requestHandlerOf(other);
  const otherAgent = await otherHandler("aaaaaa", "agent.status", {});
  expect(otherAgent.kind).toBe("failure");
  if (otherAgent.kind === "failure") {
    expect(otherAgent.reason).toBe("not_ready");
  }
  const otherDevice = await otherHandler("aaaaaa", "device.open", {});
  expect(otherDevice.kind).toBe("failure");
  if (otherDevice.kind === "failure") {
    expect(otherDevice.reason).toBe("not_ready");
  }
  const direct = await notAvailable("aaaaaa", "agent.status", {});
  expect(direct).toEqual({
    kind: "failure",
    reason: "not_ready",
    message: "This operation is not available.",
  });
});
