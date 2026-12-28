import "../../testing/isolation";
import { expect, test } from "bun:test";
import { WorkspaceName } from "../../shared/records/identifiers";
import { taskNameFrom, uniqueWorkspaceName } from "./names";

test("DAT-4: a suffix keeps the name at 40 characters", () => {
  const text = "a".repeat(40);
  const result = uniqueWorkspaceName(text, new Set([text]));

  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value).toBe(`${"a".repeat(38)}-2`);
    expect(WorkspaceName.safeParse(result.value).success).toBe(true);
  }
});

test("DAT-4: a cut before a suffix leaves no double hyphen", () => {
  const text = `${"a".repeat(37)}-bb`;
  const result = uniqueWorkspaceName(text, new Set([text]));

  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value).toBe(`${"a".repeat(37)}-2`);
  }
});

test("DAT-4: words become a name", () => {
  const first = uniqueWorkspaceName("Fix the  Timer: now!", new Set());
  expect(first.kind).toBe("success");
  if (first.kind === "success") {
    expect(first.value).toBe("fix-the-timer-now");
  }

  const second = uniqueWorkspaceName(
    "Fix the  Timer: now!",
    new Set(["fix-the-timer-now", "fix-the-timer-now-2"]),
  );
  expect(second.kind).toBe("success");
  if (second.kind === "success") {
    expect(second.value).toBe("fix-the-timer-now-3");
  }
});

test("DAT-5: a task name that becomes empty is refused", () => {
  const result = taskNameFrom("!!!");

  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("empty");
  }
});
