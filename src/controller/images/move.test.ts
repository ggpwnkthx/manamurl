import { describe, expect, test } from "bun:test";
import { imageAge, mayMoveWithoutCommand } from "./move";

describe("move", () => {
  test("IMG-33: a workspace with an older image is marked", () => {
    const older = imageAge("a", "b", 5);
    expect(older).toEqual({ known: true, value: "older", at: 5 });

    const current = imageAge("b", "b", 5);
    expect(current).toEqual({ known: true, value: "current", at: 5 });

    const absent = imageAge(undefined, "b", 5);
    expect(absent.known).toBe(false);
  });

  test("IMG-51: no move starts during the work of an agent", () => {
    const input = { newerImages: true, age: { known: true, value: "older", at: 5 } as const };

    const working = mayMoveWithoutCommand({ ...input, activity: "working" });
    expect(working.kind).toBe("failure");
    if (working.kind === "failure") {
      expect(working.reason).toBe("agent_works");
    }

    const waiting = mayMoveWithoutCommand({ ...input, activity: "waiting" });
    expect(waiting.kind).toBe("failure");
    if (waiting.kind === "failure") {
      expect(waiting.reason).toBe("agent_works");
    }

    const notKnownActivity = mayMoveWithoutCommand({ ...input, activity: "not_known" });
    expect(notKnownActivity.kind).toBe("failure");
    if (notKnownActivity.kind === "failure") {
      expect(notKnownActivity.reason).toBe("not_known");
    }

    const idle = mayMoveWithoutCommand({ ...input, activity: "idle" });
    expect(idle.kind).toBe("success");
    if (idle.kind === "success") {
      expect(idle.value).toBe(true);
    }

    const ended = mayMoveWithoutCommand({ ...input, activity: "ended" });
    expect(ended.kind).toBe("success");
    if (ended.kind === "success") {
      expect(ended.value).toBe(true);
    }
  });

  test("IMG-52: a project that does not permit newer images gets no move", () => {
    const result = mayMoveWithoutCommand({
      newerImages: false,
      age: { known: true, value: "older", at: 5 },
      activity: "idle",
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("not_permitted_by_project");
    }
  });
});
