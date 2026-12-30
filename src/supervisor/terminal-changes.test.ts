import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { requestChange } from "../controller/transport/workspace-link";
import { newOperationId } from "../shared/records/identifiers";
import { makeLinkPair } from "../testing/link-pair";
import { SequenceIdSource } from "../testing/test-clock";
import { openOperationRecord } from "./operation-record";

async function waitFor<T>(check: () => T | undefined, what: string): Promise<T> {
  const deadline = Date.now() + 10000;
  for (;;) {
    const value = check();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() >= deadline) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await Bun.sleep(5);
  }
}

test("LNK-17: a repeat of term.open after a lost answer starts one program", async () => {
  const pair = await makeLinkPair();
  const logPath = join(pair.runDirectory, "open.log");
  const params = {
    terminal: "repeat-open",
    argv: ["sh", "-c", `echo started >> ${JSON.stringify(logPath)}; sleep 60`],
    env: {},
    cwd: pair.runDirectory,
    cols: 80,
    rows: 24,
  };
  const op = newOperationId(new SequenceIdSource(), pair.clock);
  const decoder = new TextDecoder();
  let dropped = false;
  pair.filter((frame, to) => {
    if (dropped || to !== "controller" || frame.kind !== 0) {
      return frame;
    }
    try {
      const message = JSON.parse(decoder.decode(frame.payload)) as { t?: unknown };
      if (message.t === "res") {
        dropped = true;
        return undefined;
      }
    } catch {
      return frame;
    }
    return frame;
  });
  try {
    const first = requestChange(pair.link, "term.open", params, op);
    await waitFor(() => (dropped ? true : undefined), "the dropped answer");
    pair.breakLink();
    pair.clock.advance(500);
    const lost = await first;
    expect(lost.kind).toBe("unknown");
    await waitFor(() => (pair.link.status().state === "open" ? true : undefined), "the new link");
    const repeated = await requestChange(pair.link, "term.open", params, op);
    expect(repeated.kind).toBe("success");
    const text = await readFile(logPath, "utf8");
    expect(text.split("\n").filter((line) => line.length > 0)).toHaveLength(1);
    expect(pair.terminals.list()).toHaveLength(1);
  } finally {
    await pair.stop();
  }
});

test("LNK-17: a repeat of term.close gives the recorded result", async () => {
  const pair = await makeLinkPair();
  const signalPath = join(pair.runDirectory, "signal.log");
  const readyPath = join(pair.runDirectory, "ready");
  const script = [
    `trap 'echo HUP >> ${JSON.stringify(signalPath)}; exit 7' HUP`,
    `echo ready > ${JSON.stringify(readyPath)}`,
    "while :; do sleep 0.05; done",
  ].join("; ");
  const ids = new SequenceIdSource();
  const openOp = newOperationId(ids, pair.clock);
  try {
    const opened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "closer",
        argv: ["sh", "-c", script],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      openOp,
    );
    expect(opened.kind).toBe("success");
    await waitFor(() => (existsSync(readyPath) ? true : undefined), "the terminal program");
    pair.clock.advance(1);
    const closeOp = newOperationId(ids, pair.clock);
    const first = await requestChange(pair.link, "term.close", { terminal: "closer" }, closeOp);
    const second = await requestChange(pair.link, "term.close", { terminal: "closer" }, closeOp);
    expect(first.kind).toBe("success");
    expect(second).toEqual(first);
    if (first.kind === "success") {
      expect(first.value).toBe(7);
    }
    const signals = (await readFile(signalPath, "utf8"))
      .split("\n")
      .filter((line) => line.length > 0);
    expect(signals).toEqual(["HUP"]);
  } finally {
    await pair.stop();
  }
});

test("LNK-18: a repeat without evidence starts nothing", async () => {
  const pair = await makeLinkPair();
  const logPath = join(pair.runDirectory, "should-not-start.log");
  const params = {
    terminal: "missing-binding",
    argv: ["sh", "-c", `echo bad >> ${JSON.stringify(logPath)}; sleep 60`],
    env: {},
    cwd: pair.runDirectory,
    cols: 80,
    rows: 24,
  };
  const op = newOperationId(new SequenceIdSource(), pair.clock);
  const opened = openOperationRecord(pair.recordPath, pair.clock);
  expect(opened.kind).toBe("success");
  if (opened.kind === "success") {
    const begun = opened.value.begin(op, "term.open", { ...params, op });
    expect(begun.kind).toBe("success");
    if (begun.kind === "success") {
      expect(begun.value).toEqual({ seen: "new" });
    }
    opened.value.close();
  }
  try {
    const result = await requestChange(pair.link, "term.open", params, op);
    expect(result.kind).toBe("unknown");
    expect(pair.terminals.list()).toEqual([]);
    expect(existsSync(logPath)).toBe(false);
  } finally {
    await pair.stop();
  }
});
