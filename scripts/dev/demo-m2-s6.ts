import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openForward } from "../../src/controller/transport/forward";
import type { ByteProcess } from "../../src/controller/transport/host-command";
import {
  type LinkStatus,
  requestChange,
  WorkspaceLink,
} from "../../src/controller/transport/workspace-link";
import { WorkspaceStatus } from "../../src/controller/transport/workspace-status";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import type { ForwardChannel, ForwardSocket } from "../../src/shared/forward-channel";
import { systemIdSource } from "../../src/shared/id-source";
import { encodeFrame, type Frame, FrameReader } from "../../src/shared/link/frames";
import type { Outcome } from "../../src/shared/outcome";
import { newOperationId } from "../../src/shared/records/identifiers";
import type { E2eTarget } from "../../src/testing/e2e-target";
import { type LinkedWorkspace, makeLinkedWorkspace } from "../../src/testing/linked-workspace";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const HTTP_STATUS = 200;
const LINK_TIMEOUT_MS = 20_000;

type DemoState = {
  linked?: LinkedWorkspace;
  secondLink?: WorkspaceLink;
  home?: string;
};

type ClientSocket = {
  readonly socket: ForwardSocket;
  readonly text: () => string;
  readonly ended: Promise<void>;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function outcomeMessage(result: Outcome<unknown, string>): string {
  switch (result.kind) {
    case "success":
      return "";
    case "failure":
      return `${result.reason}: ${result.message}`;
    case "unknown":
      return `${result.cause}: ${result.message}`;
    default:
      return assertNever(result);
  }
}

function fail(step: number, message: string): never {
  throw new Error(`STEP ${step}: ${message}`);
}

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

function timerDelay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, () => resolve());
  });
}

async function waitEnded(ended: Promise<void>, label: string, timeoutMs: number): Promise<void> {
  let cancel: (() => void) | undefined;
  try {
    await Promise.race([
      ended,
      new Promise<void>((_, reject) => {
        cancel = systemClock.after(timeoutMs, () => {
          reject(new Error(`not done in ${timeoutMs} ms: ${label}`));
        });
      }),
    ]);
  } finally {
    cancel?.();
  }
}

async function waitForStatus(
  link: WorkspaceLink,
  predicate: (status: LinkStatus) => boolean,
  label: string,
  timeoutMs: number,
): Promise<LinkStatus> {
  return await new Promise<LinkStatus>((resolve, reject) => {
    let settled = false;
    let remove = (): void => {};
    let cancel: (() => void) | undefined;
    const finish = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      remove();
      cancel?.();
    };
    remove = link.onStatusChange((status) => {
      if (settled || !predicate(status)) {
        return;
      }
      finish();
      resolve(status);
    });
    cancel = systemClock.after(timeoutMs, () => {
      if (settled) {
        return;
      }
      settled = true;
      remove();
      reject(new Error(`not done in ${timeoutMs} ms: ${label}`));
    });
  });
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
    switch (answer.kind) {
      case "success":
        return { channel: answer.value, socket: client };
      case "failure":
        if (answer.reason !== "refused") {
          fail(1, `openForward failed: ${answer.reason}: ${answer.message}`);
        }
        if (systemClock.now() >= deadline) {
          fail(1, `port ${port} stayed refused for ${timeoutMs} ms`);
        }
        await timerDelay(100);
        break;
      case "unknown":
        fail(1, `openForward is not known: ${answer.cause}: ${answer.message}`);
        break;
      default:
        assertNever(answer);
    }
  }
}

async function processList(): Promise<string[]> {
  const child = Bun.spawn(["ps", "-eo", "pid=,args="], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env },
  });
  const [code, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
  if (code !== 0) {
    throw new Error(`ps exited with ${code}`);
  }
  return stdout.split("\n");
}

async function execProcessPids(main: string): Promise<number[]> {
  const expected = `exec -i ${main} /opt/manamurl/bin/manamurl connect`;
  const pids: number[] = [];
  for (const line of await processList()) {
    if (!line.includes(expected)) {
      continue;
    }
    const match = /^\s*(\d+)\s/.exec(line);
    if (match === null || match[1] === undefined) {
      continue;
    }
    const pid = Number(match[1]);
    if (Number.isInteger(pid)) {
      pids.push(pid);
    }
  }
  return pids;
}

async function programPids(linked: LinkedWorkspace, pattern: string): Promise<string[]> {
  const result = await linked.exec(["pgrep", "-f", pattern]);
  if (result.exitCode === 1) {
    return [];
  }
  if (result.exitCode !== 0) {
    throw new Error(`pgrep exited with ${result.exitCode}: ${result.stderr}`);
  }
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function isStateEventFrame(frame: Frame): boolean {
  if (frame.kind !== 0) {
    return false;
  }
  try {
    const message = JSON.parse(decoder.decode(frame.payload)) as {
      t?: unknown;
      e?: unknown;
      d?: { instance?: unknown; revision?: unknown };
    };
    return (
      message.t === "evt" &&
      typeof message.e === "string" &&
      typeof message.d === "object" &&
      message.d !== null &&
      typeof message.d.instance === "string" &&
      typeof message.d.revision === "number"
    );
  } catch (error) {
    void error;
    return false;
  }
}

function wrapDropOneStateEvent(inner: ByteProcess): {
  process: ByteProcess;
  dropped: () => boolean;
} {
  const reader = new FrameReader();
  let dropArmed = true;
  let didDrop = false;
  let bytesHandler: ((bytes: Uint8Array) => void) | undefined;
  let endHandler: ((cause: string) => void) | undefined;
  const pendingBytes: Uint8Array[] = [];
  let pendingEnd: string | undefined;

  const deliverBytes = (bytes: Uint8Array): void => {
    if (bytesHandler === undefined) {
      pendingBytes.push(bytes);
    } else {
      bytesHandler(bytes);
    }
  };

  const deliverEnd = (cause: string): void => {
    if (endHandler === undefined) {
      pendingEnd = cause;
    } else {
      endHandler(cause);
    }
  };

  inner.onBytes((bytes) => {
    const read = reader.push(bytes);
    switch (read.kind) {
      case "failure":
        throw new Error(`the link stream gave a bad frame: ${read.message}`);
      case "success": {
        for (const frame of read.value) {
          if (dropArmed && isStateEventFrame(frame)) {
            dropArmed = false;
            didDrop = true;
            continue;
          }
          const encoded = encodeFrame(frame);
          switch (encoded.kind) {
            case "success":
              deliverBytes(encoded.value);
              break;
            case "failure":
              throw new Error(`the link frame could not be encoded: ${encoded.message}`);
            case "unknown":
              throw new Error("encodeFrame gave an unknown result");
            default:
              assertNever(encoded);
          }
        }
        break;
      }
      case "unknown":
        throw new Error("FrameReader gave an unknown result");
      default:
        assertNever(read);
    }
  });
  inner.onEnd((cause) => {
    deliverEnd(cause);
  });

  return {
    process: {
      write(bytes: Uint8Array): void {
        inner.write(bytes);
      },
      onBytes(run: (bytes: Uint8Array) => void): void {
        bytesHandler = run;
        for (const bytes of pendingBytes.splice(0)) {
          run(bytes);
        }
      },
      onEnd(run: (cause: string) => void): void {
        endHandler = run;
        if (pendingEnd !== undefined) {
          const cause = pendingEnd;
          pendingEnd = undefined;
          run(cause);
        }
      },
      kill(): void {
        inner.kill();
      },
    },
    dropped: () => didDrop,
  };
}

async function waitForPorts(
  link: WorkspaceLink,
  status: WorkspaceStatus,
  port: number,
  timeoutMs: number,
): Promise<number[]> {
  const current = (): number[] | undefined => {
    const ports = status.ports();
    if (!ports.found || !ports.item.includes(port)) {
      return undefined;
    }
    return [...ports.item];
  };
  const immediate = current();
  if (immediate !== undefined) {
    return immediate;
  }
  return await new Promise<number[]>((resolve, reject) => {
    let settled = false;
    let remove = (): void => {};
    let cancel: (() => void) | undefined;
    const finish = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      remove();
      cancel?.();
    };
    remove = link.onStateEvent(() => {
      if (settled) {
        return;
      }
      const ports = current();
      if (ports === undefined) {
        return;
      }
      finish();
      resolve(ports);
    });
    cancel = systemClock.after(timeoutMs, () => {
      if (settled) {
        return;
      }
      settled = true;
      remove();
      reject(new Error(`the port list has no port ${port} in ${timeoutMs} ms`));
    });
  });
}

async function step1(linked: LinkedWorkspace): Promise<void> {
  const started = await linked.exec([
    "sh",
    "-c",
    "cd /workspace && python3 -m http.server 8000 >/dev/null 2>&1 &",
  ]);
  if (started.exitCode !== 0) {
    fail(1, `the HTTP server did not start: ${started.stderr}`);
  }
  const opened = await openToServer(linked, 8000, 20_000);
  opened.channel.fromSocket(encoder.encode("GET / HTTP/1.0\r\n\r\n"));
  await waitEnded(opened.socket.ended, "the HTTP answer", 20_000);
  const firstLine = opened.socket.text().split(/\r?\n/)[0] ?? "";
  if (!firstLine.includes(String(HTTP_STATUS))) {
    fail(1, `the HTTP answer is ${firstLine}`);
  }
  console.log(`HTTP status ${HTTP_STATUS}`);
  console.log("STEP 1 OK: a forwarded connection reaches the server with status 200");
}

async function step2(linked: LinkedWorkspace): Promise<void> {
  const op = newOperationId(systemIdSource, systemClock);
  const params = {
    terminal: "demo-s6-sleep",
    argv: ["sleep", "987654"],
    env: {},
    cwd: "/workspace",
    cols: 80,
    rows: 24,
  };
  const first = await requestChange(linked.link, "term.open", params, op);
  if (first.kind !== "success") {
    fail(2, `the first term.open failed: ${outcomeMessage(first)}`);
  }
  const second = await requestChange(linked.link, "term.open", params, op);
  if (second.kind !== "success") {
    fail(2, `the repeated term.open failed: ${outcomeMessage(second)}`);
  }
  const pids = await programPids(linked, "sleep 987654");
  console.log(`programs started: ${pids.length}`);
  if (pids.length !== 1) {
    fail(2, `the repeated term.open started ${pids.length} programs and not 1`);
  }
  console.log("STEP 2 OK: the repeated term.open started one program");
}

async function step3(linked: LinkedWorkspace): Promise<void> {
  const before = await programPids(linked, "sleep 987654");
  if (before.length !== 1 || before[0] === undefined) {
    fail(3, `expected one program process, saw ${before.join(", ")}`);
  }
  const beforePid = before[0];
  console.log(`program process identifier ${beforePid}`);
  const pids = await execProcessPids(linked.main);
  if (pids.length === 0) {
    fail(3, "the host has no exec -i process of the workspace link");
  }
  let sawDown = false;
  const reopened = waitForStatus(
    linked.link,
    (status) => {
      if (status.state === "down") {
        sawDown = true;
      }
      return sawDown && status.state === "open";
    },
    "the link open after SIGKILL",
    LINK_TIMEOUT_MS,
  );
  for (const pid of pids) {
    process.kill(pid, "SIGKILL");
  }
  await reopened;
  const after = await programPids(linked, "sleep 987654");
  const afterPid = after.length === 1 ? after[0] : after.join(",");
  console.log(`program process identifier ${String(afterPid)}`);
  if (after.length !== 1 || afterPid !== beforePid) {
    fail(3, `the program process identifier changed from ${beforePid} to ${after.join(", ")}`);
  }
  console.log("STEP 3 OK: the program has the same process identifier after the new link");
}

async function step4(linked: LinkedWorkspace): Promise<void> {
  const linkedPath = await linked.exec(["ln", "-s", "/etc/passwd", "/workspace/out"]);
  if (linkedPath.exitCode !== 0) {
    fail(4, `ln -s failed: ${linkedPath.stderr}`);
  }
  const read = await linked.link.request("fs.read", { path: "/workspace/out" });
  switch (read.kind) {
    case "success":
      fail(4, "fs.read of the symbolic link succeeded");
      break;
    case "failure":
      console.log(read.message);
      if (!read.message.startsWith("outside")) {
        fail(4, `the refusal is ${read.message} and not outside`);
      }
      break;
    case "unknown":
      fail(4, `fs.read is not known: ${outcomeMessage(read)}`);
      break;
    default:
      assertNever(read);
  }
  console.log("STEP 4 OK: the symbolic link out of the workspace is refused");
}

async function step5(linked: LinkedWorkspace, state: DemoState): Promise<void> {
  linked.link.close();
  const status = new WorkspaceStatus();
  let dropped: () => boolean = () => false;
  const second = new WorkspaceLink({
    open: () => {
      const wrapped = wrapDropOneStateEvent(
        linked.engine.openStream([
          "exec",
          "-i",
          linked.main,
          "/opt/manamurl/bin/manamurl",
          "connect",
        ]),
      );
      dropped = wrapped.dropped;
      return wrapped.process;
    },
    clock: systemClock,
  });
  state.secondLink = second;
  second.onStatusChange((current) => {
    if (current.state === "open" && current.hello !== undefined) {
      status.baseline(current.hello);
    }
  });
  second.onStateEvent((name, changes) => {
    status.apply(name, changes);
  });
  try {
    const initialOpen = waitForStatus(
      second,
      (current) => current.state === "open",
      "the second link open",
      LINK_TIMEOUT_MS,
    );
    let sawGap = false;
    const reopened = waitForStatus(
      second,
      (current) => {
        if (current.state === "down" && current.cause === "missed_event") {
          sawGap = true;
        }
        return sawGap && current.state === "open";
      },
      "the second link open after a missed event",
      LINK_TIMEOUT_MS,
    );
    second.start();
    await initialOpen;
    const first = await requestChange(
      second,
      "term.open",
      {
        terminal: "demo-gap-a",
        argv: ["sleep", "987655"],
        env: {},
        cwd: "/workspace",
        cols: 80,
        rows: 24,
      },
      newOperationId(systemIdSource, systemClock),
    );
    if (first.kind !== "success") {
      fail(5, `the first term.open on the new link failed: ${outcomeMessage(first)}`);
    }
    await requestChange(
      second,
      "term.open",
      {
        terminal: "demo-gap-b",
        argv: ["sleep", "987656"],
        env: {},
        cwd: "/workspace",
        cols: 80,
        rows: 24,
      },
      newOperationId(systemIdSource, systemClock),
    );
    await reopened;
    if (!dropped()) {
      fail(5, "no state event frame was dropped");
    }
    const ports = await waitForPorts(second, status, 8000, LINK_TIMEOUT_MS);
    console.log("new link opened");
    console.log(`port list complete: ${JSON.stringify(ports)}`);
    console.log("STEP 5 OK: a missed state event opens a new link with the complete port list");
  } finally {
    second.close();
  }
}

async function cleanUp(state: DemoState): Promise<void> {
  if (state.secondLink !== undefined) {
    try {
      state.secondLink.close();
    } catch (error) {
      console.error(`second link cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
  }
  if (state.linked !== undefined) {
    try {
      await state.linked.cleanup();
    } catch (error) {
      console.error(`workspace cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
  }
  if (state.home !== undefined) {
    rmSync(state.home, { recursive: true, force: true });
  }
}

function makeRunId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function main(): Promise<void> {
  const state: DemoState = {};
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s6-"));
  process.env.MANAMURL_HOME = home;
  state.home = home;
  const target: E2eTarget = {
    name: "podman@local",
    engine: {
      kind: "podman",
      program: "podman",
      route: { kind: "local" },
      clock: systemClock,
    },
    home,
    settings: {},
    runId: makeRunId(),
    async cleanup() {},
  };
  let passed = false;
  try {
    const linked = await makeLinkedWorkspace(target);
    state.linked = linked;
    await step1(linked);
    await step2(linked);
    await step3(linked);
    await step4(linked);
    await step5(linked, state);
    console.log("M2-S6 DEMO PASSED");
    passed = true;
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  } finally {
    await cleanUp(state);
    if (!passed && process.exitCode === undefined) {
      process.exitCode = 1;
    }
  }
}

await main();
