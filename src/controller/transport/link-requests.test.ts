import { expect, test } from "bun:test";
import { z } from "zod";
import { LINK_CATALOG, type LinkCatalogEntry } from "../../shared/link/catalog";
import { failure, success, unknown } from "../../shared/outcome";
import { realEnvironment } from "../../testing/isolation";
import { TestClock } from "../../testing/test-clock";
import {
  defaultScript,
  type ScriptedAnswer,
  startTestSupervisor,
  type TestSupervisor,
} from "../../testing/test-supervisor";
import { openHostStream } from "./host-command";
import { requestChange, requestRead, WorkspaceLink } from "./workspace-link";

const OP = "a".repeat(32);

function changeCatalog(): Record<string, LinkCatalogEntry> {
  const catalog: Record<string, LinkCatalogEntry> = { ...LINK_CATALOG };
  const entry = catalog["term.close"];
  if (entry === undefined) {
    throw new Error("term.close is missing from the catalog");
  }
  catalog["term.close"] = { ...entry, answer: z.unknown() };
  return catalog;
}

type Running = {
  readonly link: WorkspaceLink;
  readonly supervisor: TestSupervisor;
  readonly clock: TestClock;
  readonly close: () => Promise<void>;
};

async function openLink(answers: Record<string, ScriptedAnswer[]>): Promise<Running> {
  const clock = new TestClock(1000);
  const supervisor = await startTestSupervisor(defaultScript({ answers }));
  let markOpen: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    markOpen = resolve;
  });
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: { ...realEnvironment } }, supervisor.argv),
    clock,
    catalog: changeCatalog(),
    onStatus: (status) => {
      if (status.state === "open") {
        markOpen();
      }
    },
  });
  link.start();
  await opened;
  return {
    link,
    supervisor,
    clock,
    close: async () => {
      link.close();
      await supervisor.stop();
    },
  };
}

test("LNK-17: the controller maps the answers of a change", async () => {
  const running = await openLink({
    "term.close": [
      { ok: { state: "done", result: "closed" } },
      { error: "the terminal is already closed" },
      { ok: { state: "not_known", message: "It is not known if the change occurred." } },
      { ok: 5 },
    ],
  });
  try {
    const done = await requestChange(running.link, "term.close", { terminal: "t1" }, OP);
    expect(done).toEqual(success("closed"));
    const error = await requestChange(running.link, "term.close", { terminal: "t1" }, OP);
    expect(error).toEqual(failure("refused", "the terminal is already closed"));
    const notKnown = await requestChange(running.link, "term.close", { terminal: "t1" }, OP);
    expect(notKnown).toEqual(unknown("no_answer", "It is not known if the change occurred."));
    const badAnswer = await requestChange(running.link, "term.close", { terminal: "t1" }, OP);
    expect(badAnswer).toEqual(
      unknown("bad_answer", "The answer of the change does not have the fields of its operation."),
    );
  } finally {
    await running.close();
  }
});

test("LNK-15: each try of a read has a new request number", async () => {
  const running = await openLink({
    "term.read": [{ silent: true }, { ok: { lines: ["hello"], cut: false } }],
    "term.state": [{ ok: { state: "running", exitCode: null } }],
  });
  try {
    const pending = requestRead(running.link, "term.read", { terminal: "t1" }, 2);
    // The link sends a ping at 30 s; let its answer arrive before advancing the other 30 s.
    running.clock.advance(30000);
    const probe = await running.link.request("term.state", { terminal: "t1" });
    expect(probe.kind).toBe("success");
    running.clock.advance(30000);
    const result = await pending;
    expect(result).toEqual(success({ lines: ["hello"], cut: false }));
    const reads = (await running.supervisor.received()).filter(
      (record) => record.method === "term.read",
    );
    expect(reads).toHaveLength(2);
    expect(reads[0]?.id).not.toBe(reads[1]?.id);
  } finally {
    await running.close();
  }
});

test("LNK-15: an error response to a read is not sent again", async () => {
  const running = await openLink({
    "term.read": [{ error: "no such terminal" }],
  });
  try {
    const result = await requestRead(running.link, "term.read", { terminal: "t1" }, 3);
    expect(result).toEqual(failure("refused", "no such terminal"));
    const reads = (await running.supervisor.received()).filter(
      (record) => record.method === "term.read",
    );
    expect(reads).toHaveLength(1);
  } finally {
    await running.close();
  }
});
