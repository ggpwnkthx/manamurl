import { expect, test } from "bun:test";
import { refreshLines } from "./refresh-view";

test("GIT-4: the lines show the cause and the time", () => {
  expect(refreshLines({ refreshedAt: 0, failure: "time limit" }, 125000)).toEqual([
    "commits of the origin: read 2 min ago",
    "last refresh failed: time limit",
    "last successful refresh: 1970-01-01T00:00:00.000Z",
  ]);
});
