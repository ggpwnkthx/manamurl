import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { requestRead } from "../controller/transport/workspace-link";
import { makeLinkPair } from "../testing/link-pair";

test("DGN-46: the supervisor log is only in memory", async () => {
  const pair = await makeLinkPair();
  try {
    const before = (await readdir(pair.runDirectory, { recursive: true })).sort();
    for (let index = 0; index < 100; index += 1) {
      const ping = await requestRead(pair.link, "ping", {}, 1);
      expect(ping.kind).toBe("success");
    }
    const after = (await readdir(pair.runDirectory, { recursive: true })).sort();
    expect(after).toEqual(before);
  } finally {
    await pair.stop();
  }
});

test("DGN-46: the controller reads the newest entries", async () => {
  const pair = await makeLinkPair();
  try {
    const parameterMarker = "private-parameter-marker";
    const failed = await pair.link.request("term.type", {
      terminal: parameterMarker,
      generation: 1,
      text: "",
      submit: false,
    });
    expect(failed.kind).toBe("failure");

    const read = await requestRead(pair.link, "supervisor.log", {}, 1);
    expect(read.kind).toBe("success");
    if (read.kind !== "success") {
      return;
    }
    const text = (read.value as { text: string }).text;
    const lines = text.split("\n").filter((line) => line.trim() !== "");
    const startLines = lines.filter((line) => line.includes('"event":"supervisor.start"'));
    expect(startLines.length).toBe(1);
    const failedLines = lines.filter((line) =>
      line.includes('"event":"supervisor.request_failed"'),
    );
    expect(failedLines.length).toBe(1);
    const failedLine = failedLines[0] ?? "";
    expect(failedLine).toContain("term.type");
    expect(failedLine).not.toContain(parameterMarker);
  } finally {
    await pair.stop();
  }
});
