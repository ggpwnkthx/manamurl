import { expect, test } from "bun:test";
import { requestChange, requestRead } from "../controller/transport/workspace-link";
import { systemClock } from "../shared/clock";
import { newOperationId } from "../shared/records/identifiers";
import { type LinkPair, makeLinkPair } from "../testing/link-pair";
import { SequenceIdSource } from "../testing/test-clock";
import { TerminalOutput } from "./terminal-output";

const decoder = new TextDecoder();
const encoder = new TextEncoder();

test("LNK-25: the queue has a limit and one mark", () => {
  let lagged = 0;
  let writes = 0;
  const output = new TerminalOutput({
    write: () => {
      writes += 1;
      return false;
    },
    lagged: () => {
      lagged += 1;
    },
  });
  const piece = new Uint8Array(65536);
  for (let sent = 0; sent < 3 * 1048576; sent += piece.length) {
    output.push(piece);
  }
  expect(lagged).toBe(1);
  const writesBeforeDrain = writes;
  output.drained();
  expect(writes).toBe(writesBeforeDrain);
});

test("LNK-25: output that waited goes out in its sequence", () => {
  const received: string[] = [];
  let canWrite = false;
  const output = new TerminalOutput({
    write: (bytes) => {
      received.push(decoder.decode(bytes));
      return canWrite;
    },
    lagged: () => {},
  });
  output.push(encoder.encode("a"));
  output.push(encoder.encode("b"));
  output.push(encoder.encode("c"));
  canWrite = true;
  output.drained();
  expect(received).toEqual(["a", "b", "c"]);
});

// A real terminal process needs a real time limit for the wait.
async function waitFor<T>(
  check: () => Promise<T | undefined> | T | undefined,
  what: string,
  timeoutMs = 10000,
): Promise<T> {
  const deadline = systemClock.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value !== undefined) {
      return value;
    }
    if (systemClock.now() >= deadline) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await new Promise<void>((resolve) => {
      systemClock.after(5, resolve);
    });
  }
}

async function openNumbers(pair: LinkPair, terminal: string): Promise<void> {
  const op = newOperationId(new SequenceIdSource(), pair.clock);
  const opened = await requestChange(
    pair.link,
    "term.open",
    {
      terminal,
      argv: ["sh", "-c", "seq 1 2100; cat"],
      env: {},
      cwd: pair.runDirectory,
      cols: 80,
      rows: 24,
    },
    op,
  );
  expect(opened.kind).toBe("success");
}

async function lastNumber(pair: LinkPair, terminal: string): Promise<string | undefined> {
  const read = await requestRead(pair.link, "term.read", { terminal, lines: 5 }, 1);
  if (read.kind !== "success") {
    return undefined;
  }
  const lines = (read.value as { lines: string[] }).lines;
  return lines
    .filter((line) => line.trim() !== "")
    .at(-1)
    ?.trim();
}

test("LNK-27: term.read gives 60 lines by default", async () => {
  const pair = await makeLinkPair();
  try {
    await openNumbers(pair, "numbers");
    await waitFor(
      async () => ((await lastNumber(pair, "numbers")) === "2100" ? true : undefined),
      "the output of seq 1 2100",
    );
    const read = await requestRead(pair.link, "term.read", { terminal: "numbers" }, 1);
    expect(read.kind).toBe("success");
    if (read.kind !== "success") {
      return;
    }
    const value = read.value as { lines: string[]; cut: boolean };
    expect(value.lines.length).toBe(60);
    expect(value.cut).toBe(false);
    const nonEmpty = value.lines.filter((line) => line.trim() !== "");
    expect(nonEmpty.at(-1)?.trim()).toBe("2100");
  } finally {
    await pair.stop();
  }
});

test("LNK-27: a read of 2001 lines is cut and marked", async () => {
  const pair = await makeLinkPair();
  try {
    await openNumbers(pair, "numbers");
    await waitFor(
      async () => ((await lastNumber(pair, "numbers")) === "2100" ? true : undefined),
      "the output of seq 1 2100",
    );
    const cutRead = await requestRead(
      pair.link,
      "term.read",
      { terminal: "numbers", lines: 2001 },
      1,
    );
    expect(cutRead.kind).toBe("success");
    if (cutRead.kind !== "success") {
      return;
    }
    const cutValue = cutRead.value as { lines: string[]; cut: boolean };
    expect(cutValue.lines.length).toBe(2000);
    expect(cutValue.cut).toBe(true);

    const fullRead = await requestRead(
      pair.link,
      "term.read",
      { terminal: "numbers", lines: 2000 },
      1,
    );
    expect(fullRead.kind).toBe("success");
    if (fullRead.kind !== "success") {
      return;
    }
    const fullValue = fullRead.value as { lines: string[]; cut: boolean };
    expect(fullValue.lines.length).toBe(2000);
    expect(fullValue.cut).toBe(false);
  } finally {
    await pair.stop();
  }
});
