import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ByteProcess } from "../controller/transport/host-command";
import { type LinkStatus, WorkspaceLink } from "../controller/transport/workspace-link";
import { Bug } from "../shared/bug";
import { encodeFrame, type Frame, FrameReader } from "../shared/link/frames";
import { failure, type Outcome, success } from "../shared/outcome";
import type { OwnershipRecord } from "../shared/ownership";
import { type Supervisor, startSupervisor } from "../supervisor/supervisor";
import { Terminals } from "../supervisor/terminals";
import { SequenceIdSource, TestClock } from "./test-clock";

const DEFAULT_CUT_AT = 1000;
const OPEN_FAILURE_TEXT = "the link did not open";
const BREAK_CAUSE = "the link was broken for the test";

type FrameFilter = (frame: Frame, to: "controller" | "supervisor") => Frame | undefined;

type ProcessState = {
  current?: { readonly token: object; readonly breakConnection: () => void } | undefined;
};

export type LinkPair = {
  link: WorkspaceLink;
  supervisor: Supervisor;
  terminals: Terminals;
  clock: TestClock;
  runDirectory: string;
  recordPath: string;
  filter(change: FrameFilter): void;
  breakLink(): void;
  stop(): Promise<void>;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function makeLinkPair(options?: { cutAt?: number; owner?: OwnershipRecord }): Promise<
  LinkPair & {
    ownerFile: string;
    connectAs(controllerId: string): Promise<Outcome<WorkspaceLink>>;
  }
> {
  const cutAt = options?.cutAt ?? DEFAULT_CUT_AT;
  if (!Number.isInteger(cutAt) || cutAt < 1) {
    throw new Bug("cutAt must be a positive whole number");
  }

  const runDirectory = await mkdtemp(join(tmpdir(), "manamurl-link-"));
  const recordPath = join(runDirectory, "operations.db");
  const ownerFile = join(runDirectory, "owner.json");
  const clock = new TestClock(0);
  const ids = new SequenceIdSource();
  const terminals = new Terminals({ clock });
  if (options?.owner !== undefined) {
    await writeFile(ownerFile, JSON.stringify(options.owner), { mode: 0o600 });
  }
  const started = await startSupervisor({
    runDirectory,
    clock,
    ids,
    parts: [terminals],
    recordPath,
    ...(options?.owner === undefined
      ? {}
      : {
          ownerFile,
          functions: { supports: ["tcp.confirm", "file.version", "devices"], needs: [] },
        }),
  });
  if (started.kind !== "success") {
    await rm(runDirectory, { recursive: true, force: true });
    throw new Bug(`the test supervisor did not start: ${started.message}`);
  }
  const supervisor = started.value;
  const controlSocketPath = join(runDirectory, "control.sock");

  let filterChange: FrameFilter | undefined;

  const applyFrames = (
    reader: FrameReader,
    bytes: Uint8Array,
    to: "controller" | "supervisor",
    write: (chunk: Uint8Array) => void,
  ): void => {
    const read = reader.push(bytes);
    if (read.kind === "failure") {
      throw new Bug(`the link pair read a bad frame: ${read.message}`);
    }
    if (read.kind === "unknown") {
      throw new Bug("FrameReader gave an unknown result");
    }
    for (const frame of read.value) {
      const filtered = filterChange === undefined ? frame : filterChange(frame, to);
      if (filtered === undefined) {
        continue;
      }
      const encoded = encodeFrame(filtered);
      if (encoded.kind === "failure") {
        throw new Bug(`the link pair could not encode a frame: ${encoded.message}`);
      }
      if (encoded.kind === "unknown") {
        throw new Bug("encodeFrame gave an unknown result");
      }
      for (let offset = 0; offset < encoded.value.length; offset += cutAt) {
        write(encoded.value.slice(offset, offset + cutAt));
      }
    }
  };

  const openProcess = (state: ProcessState): ByteProcess => {
    const socket = createConnection(controlSocketPath);
    const controllerReader = new FrameReader();
    const supervisorReader = new FrameReader();
    const pendingBytes: Uint8Array[] = [];
    const outbox: Uint8Array[] = [];
    let bytesHandler: ((bytes: Uint8Array) => void) | undefined;
    let endHandler: ((cause: string) => void) | undefined;
    let pendingEnd: string | undefined;
    let endDelivered = false;
    let ended = false;
    let connected = false;
    const token = {};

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

    const finishEnd = (cause: string): void => {
      if (ended) {
        return;
      }
      ended = true;
      if (state.current?.token === token) {
        state.current = undefined;
      }
      deliverEnd(cause);
    };

    const writeToSocket = (chunk: Uint8Array): void => {
      if (ended) {
        return;
      }
      if (connected && !socket.destroyed) {
        socket.write(chunk);
      } else {
        outbox.push(chunk);
      }
    };

    state.current = {
      token,
      breakConnection: () => {
        if (ended) {
          return;
        }
        finishEnd(BREAK_CAUSE);
        socket.destroy();
      },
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
      try {
        applyFrames(supervisorReader, new Uint8Array(chunk), "controller", deliverBytes);
      } catch (error) {
        finishEnd(errorText(error));
        socket.destroy();
      }
    });
    socket.on("end", () => {
      finishEnd("the supervisor closed the link");
    });
    socket.on("close", () => {
      finishEnd("the link connection closed");
    });
    socket.on("error", (error) => {
      finishEnd(errorText(error));
    });

    return {
      write(bytes: Uint8Array): void {
        if (ended) {
          return;
        }
        try {
          applyFrames(controllerReader, bytes, "supervisor", writeToSocket);
        } catch (error) {
          finishEnd(errorText(error));
          socket.destroy();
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
        if (!ended) {
          finishEnd("the link process was stopped");
        }
        socket.destroy();
      },
    };
  };

  const createLink = (
    controllerId: string | undefined,
  ): { link: WorkspaceLink; state: ProcessState; opened: Promise<LinkStatus> } => {
    const state: ProcessState = {};
    let resolveOpened: (status: LinkStatus) => void = () => {};
    const opened = new Promise<LinkStatus>((resolve) => {
      resolveOpened = resolve;
    });
    let settled = false;
    const link = new WorkspaceLink({
      open: () => openProcess(state),
      clock,
      ...(controllerId === undefined ? {} : { controllerId }),
      onStatus(status) {
        if (
          !settled &&
          (status.state === "open" || status.state === "refused" || status.state === "down")
        ) {
          settled = true;
          resolveOpened(status);
        }
      },
    });
    return { link, state, opened };
  };

  const initial = createLink(options?.owner?.controllerId);
  const link = initial.link;
  link.start();
  const firstStatus = await initial.opened;
  if (firstStatus.state !== "open") {
    link.close();
    await supervisor.stop();
    await terminals.stop();
    await rm(runDirectory, { recursive: true, force: true });
    throw new Error(firstStatus.cause ?? OPEN_FAILURE_TEXT);
  }

  const extraLinks: WorkspaceLink[] = [];

  return {
    link,
    supervisor,
    terminals,
    clock,
    runDirectory,
    recordPath,
    ownerFile,
    filter(change: FrameFilter): void {
      filterChange = change;
    },
    breakLink(): void {
      initial.state.current?.breakConnection();
    },
    async connectAs(controllerId: string): Promise<Outcome<WorkspaceLink>> {
      const added = createLink(controllerId);
      added.link.start();
      const status = await added.opened;
      if (status.state !== "open") {
        added.link.close();
        return failure("not_open", status.cause ?? OPEN_FAILURE_TEXT);
      }
      extraLinks.push(added.link);
      return success(added.link);
    },
    async stop(): Promise<void> {
      link.close();
      for (const extra of extraLinks) {
        extra.close();
      }
      extraLinks.length = 0;
      await terminals.stop();
      await supervisor.stop();
      await rm(runDirectory, { recursive: true, force: true });
    },
  };
}
