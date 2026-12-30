import { expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { requestChange } from "../controller/transport/workspace-link";
import { newOperationId } from "../shared/records/identifiers";
import { makeLinkPair } from "../testing/link-pair";
import { SequenceIdSource } from "../testing/test-clock";
import { type Supervisor, startSupervisor } from "./supervisor";

test("CMP-35: hello gives the name of the last rename", async () => {
  const pair = await makeLinkPair();
  let restarted: Supervisor | undefined;
  try {
    const op = newOperationId(new SequenceIdSource(), pair.clock);
    const renamed = await requestChange(pair.link, "rename", { name: "shop-fix" }, op);
    expect(renamed).toEqual({ kind: "success", value: { name: "shop-fix" } });
    const next = await pair.connectAs("second-controller");
    expect(next.kind).toBe("success");
    if (next.kind !== "success") {
      return;
    }
    expect(next.value.status().hello).toHaveProperty("name", "shop-fix");
    next.value.close();

    pair.link.close();
    await pair.supervisor.stop();
    await pair.terminals.stop();
    const started = await startSupervisor({
      runDirectory: pair.runDirectory,
      clock: pair.clock,
      ids: new SequenceIdSource(),
      parts: [],
      recordPath: pair.recordPath,
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    restarted = started.value;
    const after = await pair.connectAs("third-controller");
    expect(after.kind).toBe("success");
    if (after.kind !== "success") {
      return;
    }
    expect(after.value.status().hello).toHaveProperty("name", "shop-fix");
  } finally {
    if (restarted !== undefined) {
      await restarted.stop();
    }
    await pair.stop();
  }
});

test("CMP-35: a name that is not correct is refused", async () => {
  const pair = await makeLinkPair();
  try {
    const op = newOperationId(new SequenceIdSource(), pair.clock);
    const rejected = await requestChange(pair.link, "rename", { name: "a--b" }, op);
    expect(rejected.kind).toBe("failure");
    if (rejected.kind === "failure") {
      expect(rejected.reason).toBe("refused");
      expect(rejected.message).toBe("bad parameters: rename");
    }
    const unnamed = await pair.connectAs("second-controller");
    expect(unnamed.kind).toBe("success");
    if (unnamed.kind !== "success") {
      return;
    }
    expect(unnamed.value.status().hello).not.toHaveProperty("name");

    await writeFile(join(dirname(pair.recordPath), "workspace-name"), "a--b", { mode: 0o600 });
    const fromFile = await pair.connectAs("third-controller");
    expect(fromFile.kind).toBe("success");
    if (fromFile.kind !== "success") {
      return;
    }
    expect(fromFile.value.status().hello).not.toHaveProperty("name");
  } finally {
    await pair.stop();
  }
});
