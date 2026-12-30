import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { requestChange } from "../controller/transport/workspace-link";
import { systemClock } from "../shared/clock";
import type { TerminalDetails } from "../shared/link/schemas";
import { failure, success } from "../shared/outcome";
import { newOperationId } from "../shared/records/identifiers";
import { makeLinkPair } from "../testing/link-pair";
import { SequenceIdSource } from "../testing/test-clock";
import { type InputTarget, typeInput } from "./terminal-input";

type StandIn = InputTarget & { readonly writes: string[] };

function standIn(accept: (writeNumber: number) => boolean): StandIn {
  const writes: string[] = [];
  return {
    writes,
    isRunning: () => true,
    write(data: string) {
      writes.push(data);
      return accept(writes.length) ? success(true) : failure("closed", "closed");
    },
  };
}

// The terminal is a real child process, so the wait uses the real clock.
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

async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return undefined;
  }
}

test("LNK-22: the answer tells all, a part and none", async () => {
  const accepting = standIn(() => true);
  expect(await typeInput(accepting, "hello", true)).toEqual({
    written: "all",
    submitted: true,
  });
  expect(accepting.writes).toEqual(["hello", "\r"]);

  const refusingSecond = standIn((writeNumber) => writeNumber === 1);
  expect(await typeInput(refusingSecond, "hello", true)).toEqual({
    written: "part",
    submitted: false,
  });
  expect(refusingSecond.writes).toEqual(["hello", "\r"]);

  const refusingAlways = standIn(() => false);
  expect(await typeInput(refusingAlways, "hello", true)).toEqual({
    written: "none",
    submitted: false,
  });
  expect(refusingAlways.writes).toEqual(["hello"]);
});

test("LNK-22: a terminal that ended gets no write", async () => {
  const writes: string[] = [];
  const ended: InputTarget = {
    isRunning: () => false,
    write(data: string) {
      writes.push(data);
      return success(true);
    },
  };
  expect(await typeInput(ended, "hello", true)).toEqual({
    written: "none",
    submitted: false,
  });
  expect(writes).toHaveLength(0);
});

test("LNK-22: term.type writes into a real terminal", async () => {
  const pair = await makeLinkPair();
  const outPath = join(pair.runDirectory, "out.txt");
  try {
    const ids = new SequenceIdSource();
    const nextOp = (): string => {
      pair.clock.advance(1);
      return newOperationId(ids, pair.clock);
    };
    const params = {
      terminal: "writer",
      argv: ["sh", "-c", "cat > out.txt"],
      env: {},
      cwd: pair.runDirectory,
      cols: 80,
      rows: 24,
    };
    const first = await requestChange(pair.link, "term.open", params, nextOp());
    expect(first.kind).toBe("success");
    const closed = await requestChange(pair.link, "term.close", { terminal: "writer" }, nextOp());
    expect(closed.kind).toBe("success");

    const opened = await requestChange(pair.link, "term.open", params, nextOp());
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    const details = opened.value as TerminalDetails;
    expect(details.generation).toBe(2);

    const typed = await pair.link.request("term.type", {
      terminal: "writer",
      generation: details.generation,
      text: "hello",
      submit: true,
    });
    expect(typed.kind).toBe("success");
    if (typed.kind === "success") {
      expect(typed.value).toEqual({ written: "all", submitted: true });
    }
    const text = await waitFor(async () => {
      const content = await readText(outPath);
      return content !== undefined && /^hello\r?\n$/.test(content) ? content : undefined;
    }, "the file with hello and a line end");

    const old = await pair.link.request("term.type", {
      terminal: "writer",
      generation: 1,
      text: "old",
      submit: true,
    });
    expect(old.kind).toBe("failure");
    if (old.kind === "failure") {
      expect(old.reason).toBe("refused");
      expect(old.message).toBe("old_generation: writer");
    }
    expect(await readFile(outPath, "utf8")).toBe(text);

    const marker = await pair.link.request("term.type", {
      terminal: "writer",
      generation: details.generation,
      text: "after",
      submit: true,
    });
    expect(marker.kind).toBe("success");
    const finalText = await waitFor(async () => {
      const content = await readText(outPath);
      return content?.includes("after") ? content : undefined;
    }, "the next input of the terminal");
    expect(finalText).toBe("hello\nafter\n");
  } finally {
    await pair.stop();
  }
});
