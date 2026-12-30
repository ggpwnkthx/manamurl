import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ABSENT, failure, found, success, unknown } from "../shared/outcome";
import { TestClock } from "../testing/test-clock";
import { type OperationRecord, openOperationRecord } from "./operation-record";
import { runRecordedChange } from "./run-recorded-change";

const OP = "a".repeat(32);
const OTHER_OP = "b".repeat(32);

function openRecord(): { record: OperationRecord; close: () => void } {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-record-"));
  const clock = new TestClock(1000);
  const opened = openOperationRecord(join(directory, "operations.sqlite"), clock);
  if (opened.kind !== "success") {
    rmSync(directory, { recursive: true, force: true });
    throw new Error(`cannot open the operation record: ${opened.message}`);
  }
  const record = opened.value;
  return {
    record,
    close: () => {
      record.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

test("LNK-17: a repeat gives the recorded result", async () => {
  const { record, close } = openRecord();
  try {
    const request = { op: OP, method: "repo.commit", params: { message: "first" } };
    let runs = 0;
    const act = async () => {
      runs += 1;
      return success(1);
    };
    const first = await runRecordedChange(record, request, async () => success(ABSENT), act);
    const second = await runRecordedChange(record, request, async () => success(ABSENT), act);
    expect(first).toEqual(success({ state: "done", result: 1 }));
    expect(second).toEqual(first);
    expect(runs).toBe(1);

    const failedRequest = { op: OTHER_OP, method: "repo.commit", params: { message: "second" } };
    let failedRuns = 0;
    const failAct = async () => {
      failedRuns += 1;
      return failure("refused", "The commit did not occur.");
    };
    const failedFirst = await runRecordedChange(
      record,
      failedRequest,
      async () => success(ABSENT),
      failAct,
    );
    const failedSecond = await runRecordedChange(
      record,
      failedRequest,
      async () => success(ABSENT),
      failAct,
    );
    expect(failedFirst).toEqual(failure("refused", "The commit did not occur."));
    expect(failedSecond).toEqual(failedFirst);
    expect(failedRuns).toBe(1);
  } finally {
    close();
  }
});

test("LNK-17: two calls at the same time run the change one time", async () => {
  const { record, close } = openRecord();
  try {
    const request = { op: OP, method: "repo.commit", params: { message: "first" } };
    let runs = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let markStarted: () => void = () => {};
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const act = async () => {
      runs += 1;
      markStarted();
      await gate;
      return success(1);
    };
    const firstPromise = runRecordedChange(record, request, async () => success(ABSENT), act);
    await started;
    const secondPromise = runRecordedChange(record, request, async () => success(ABSENT), act);
    release();
    const [first, second] = await Promise.all([firstPromise, secondPromise]);
    expect(runs).toBe(1);
    expect(first).toEqual(success({ state: "done", result: 1 }));
    expect(second).toEqual(first);
  } finally {
    close();
  }
});

test("LNK-17: an open operation with a found effect is done", async () => {
  const { record, close } = openRecord();
  try {
    const request = { op: OP, method: "term.open", params: { terminal: "t1" } };
    const begun = record.begin(request.op, request.method, request.params);
    expect(begun).toEqual(success({ seen: "new" }));
    let examineCalls = 0;
    let actCalls = 0;
    const result = await runRecordedChange(
      record,
      request,
      async () => {
        examineCalls += 1;
        return success(found("t1"));
      },
      async () => {
        actCalls += 1;
        return success("second");
      },
    );
    expect(result).toEqual(success({ state: "done", result: "t1" }));
    expect(examineCalls).toBe(1);
    expect(actCalls).toBe(0);
  } finally {
    close();
  }
});

test("LNK-18: an open operation without evidence does nothing", async () => {
  const { record, close } = openRecord();
  try {
    const request = { op: OP, method: "term.open", params: { terminal: "t1" } };
    const begun = record.begin(request.op, request.method, request.params);
    expect(begun).toEqual(success({ seen: "new" }));
    const outcomes = [
      success(ABSENT),
      failure("refused", "the terminal is gone"),
      unknown("timeout", "no answer"),
    ];
    let actCalls = 0;
    for (const outcome of outcomes) {
      const result = await runRecordedChange(
        record,
        request,
        async () => outcome,
        async () => {
          actCalls += 1;
          return success("second");
        },
      );
      expect(result).toEqual(
        success({ state: "not_known", message: "It is not known if the change occurred." }),
      );
    }
    expect(actCalls).toBe(0);
  } finally {
    close();
  }
});
