import { expect, test } from "bun:test";
import { makeError, renderError } from "../../shared/errors/error-message";
import { success, unknown } from "../../shared/outcome";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { startController } from "../components/start-controller";
import { readLogEntries } from "./read-log";
import { containerOutput, nameOf, reportError, unexpectedError } from "./request-errors";

test("DGN-4: the request identifier of an error is in the log", async () => {
  const clock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
  const started = await startController({
    env: { ...process.env },
    clock,
    ids: new SequenceIdSource(),
  });
  expect(started.kind).toBe("success");
  if (started.kind !== "success") {
    return;
  }
  const controller = started.value;
  const body = makeError({
    code: "host-no-answer",
    outcome: "failure",
    what: "The host did not answer.",
    cause: { known: true, text: "The host gave no answer." },
    next: "Check the host.",
    request: "7f3a9c",
  });
  try {
    expect(reportError(controller.logger, body)).toEqual(body);
    const { entries } = readLogEntries(controller.directories.state, { request: "7f3a9c" });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.code).toBe("host-no-answer");
  } finally {
    await controller.stop();
  }
});

test("DGN-20: an error names the workspace by its name", async () => {
  const clock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
  const started = await startController({
    env: { ...process.env },
    clock,
    ids: new SequenceIdSource(),
  });
  expect(started.kind).toBe("success");
  if (started.kind !== "success") {
    return;
  }
  const controller = started.value;
  try {
    const record: WorkspaceRecord = {
      id: "cccccccccc",
      name: "fix-timer",
      projectId: "bbbbbbbbbb",
      hostId: "aaaaaaaaaa",
      state: "running",
      role: "independent",
      agentStartMark: "none",
      branch: "main",
      baseCommit: "abc123",
      startSettings: {},
      archived: false,
      pinned: false,
    };
    const put = await controller.store.put(workspaceKind, record);
    expect(put.kind).toBe("success");
    expect(nameOf(controller.store, "workspace", "cccccccccc")).toBe('"fix-timer"');
    expect(nameOf(controller.store, "workspace", "dddddddddd")).toBe("workspace dddddddddd");
  } finally {
    await controller.stop();
  }
});

test("DGN-23: an unexpected error shows no stack and no path", async () => {
  const clock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
  const started = await startController({
    env: { ...process.env },
    clock,
    ids: new SequenceIdSource(),
  });
  expect(started.kind).toBe("success");
  if (started.kind !== "success") {
    return;
  }
  const controller = started.value;
  try {
    const body = unexpectedError(
      controller.logger,
      "8c4a1e",
      "The request failed.",
      new Error("boom"),
    );
    const rendered = renderError(body);
    expect(rendered).not.toContain("boom");
    expect(rendered).not.toContain(".ts");
    expect(rendered).not.toContain("    at ");

    const { entries } = readLogEntries(controller.directories.state, { request: "8c4a1e" });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.cause).toContain("boom");
    expect(entries[0]?.cause).toContain("    at ");
  } finally {
    await controller.stop();
  }
});

test("DGN-15: an output without an answer is not known", async () => {
  const withoutAnswer = await containerOutput(async () =>
    unknown("timeout", "no answer in 10 seconds"),
  );
  expect(withoutAnswer).toEqual({ known: false, cause: "no answer in 10 seconds" });

  const empty = await containerOutput(async () => success(""));
  expect(empty.known).toBe(true);
  if (empty.known) {
    expect(empty.text.raw).toBe("");
    expect(empty.text.source).toBe("agent");
  }
});

test("DGN-16: a second controller names the cause of its failed start", async () => {
  const env = { ...process.env };
  const clock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
  const first = await startController({ env, clock, ids: new SequenceIdSource() });
  expect(first.kind).toBe("success");
  if (first.kind !== "success") {
    return;
  }
  try {
    const second = await startController({ env, clock, ids: new SequenceIdSource() });
    expect(second.kind).toBe("failure");
    if (second.kind !== "failure") {
      return;
    }
    const lines = second.message.split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe("The controller did not start.");
    expect(lines[1]?.startsWith("Cause: The store is in use by process")).toBe(true);
    expect(lines[2]).toBe("Next step: Stop the other controller, then start this one again.");
    expect(lines[3]).toMatch(/^Code: store-not-writable\. Request: [0-9a-f]{6}\.$/);
  } finally {
    await first.value.stop();
  }
});
